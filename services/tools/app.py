"""
Echelon tool service: one route per tool, CPU only, models loaded on first use.

    services/tools/.venv/Scripts/python -m uvicorn app:app --app-dir services/tools --port 8765

Every route takes a local file path (the service runs next to the watcher) and returns what the
tool saw, with the tool's version. A tool that cannot run answers 503 with the reason, and the
planner records that step as not checked. Nothing here decides a verdict.
"""
from __future__ import annotations

import json
import os
import subprocess
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = HERE / ".models"
os.environ.setdefault("HF_HOME", str(MODELS / "hf"))

import numpy as np  # noqa: E402
from fastapi import FastAPI, HTTPException  # noqa: E402
from pydantic import BaseModel  # noqa: E402

EXIFTOOL = os.environ.get("EXIFTOOL", str(MODELS / "bin" / "exiftool-13.67_64" / "exiftool.exe"))
TESSERACT = os.environ.get("TESSERACT", r"C:\Program Files\Tesseract-OCR\tesseract.exe")
TESSDATA = os.environ.get("TESSDATA_PREFIX", str(MODELS / "tessdata"))
LOCK = json.loads((HERE / "models.lock.json").read_text(encoding="utf-8"))

app = FastAPI(title="Echelon tools", version="0.1.0")
_lock = threading.Lock()
_loaded: dict[str, object] = {}


class PathIn(BaseModel):
    path: str


def _file(p: str) -> Path:
    f = Path(p)
    if not f.is_file():
        raise HTTPException(404, f"no such file: {p}")
    return f


VIDEO = {".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"}
_stills: dict[str, Path] = {}


def still(f: Path) -> Path:
    """A video is looked at through one keyframe a second in (black and blank frames come with the finale's keyframe picker)."""
    if f.suffix.lower() not in VIDEO:
        return f
    key = str(f)
    if key not in _stills:
        import hashlib
        import tempfile

        out = Path(tempfile.gettempdir()) / f"echelon-still-{hashlib.sha1(key.encode()).hexdigest()[:16]}.png"
        r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", "1", "-i", key, "-frames:v", "1", str(out)], capture_output=True, timeout=60)
        if r.returncode != 0 or not out.exists():
            raise HTTPException(503, f"No keyframe could be read from the video: {r.stderr.decode('utf-8', 'replace')[:200]}")
        _stills[key] = out
    return _stills[key]


def _load(name: str, make):
    with _lock:
        if name not in _loaded:
            _loaded[name] = make()
        return _loaded[name]


# ── CLIP (near-duplicate search and the AI-image head share one encoder) ──
def _clip():
    import open_clip
    import torch

    spec = LOCK["clip"]
    model, _, preprocess = open_clip.create_model_and_transforms(spec["arch"], pretrained=spec["pretrained"], cache_dir=str(MODELS / "clip"))
    model.eval()
    torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
    return model, preprocess


def clip_embed(path: Path) -> np.ndarray:
    import torch
    from PIL import Image

    model, preprocess = _load("clip", _clip)
    with Image.open(path) as im:
        x = preprocess(im.convert("RGB")).unsqueeze(0)
    with torch.no_grad():
        v = model.encode_image(x)[0].float().numpy()
    return v / (np.linalg.norm(v) + 1e-9)


class Index:
    """One FAISS inner-product index per namespace (a feed): everything the agent has seen."""

    def __init__(self):
        import faiss

        self.faiss = faiss
        self.spaces: dict[str, tuple[object, list[str]]] = {}

    def search_add(self, ns: str, item: str, v: np.ndarray, k: int, add: bool):
        if ns not in self.spaces:
            self.spaces[ns] = (self.faiss.IndexFlatIP(v.shape[0]), [])
        idx, ids = self.spaces[ns]
        hits = []
        if idx.ntotal:
            d, i = idx.search(v[None, :].astype("float32"), min(k, idx.ntotal))
            hits = [{"id": ids[j], "cosine": round(float(s), 4)} for s, j in zip(d[0], i[0]) if j >= 0 and ids[j] != item]
        if add and item not in ids:
            idx.add(v[None, :].astype("float32"))
            ids.append(item)
        return hits


class NearIn(PathIn):
    namespace: str
    id: str
    k: int = 5
    add: bool = True


@app.post("/near_duplicate")
def near_duplicate(q: NearIn):
    f = _file(q.path)
    t0 = time.perf_counter()
    v = clip_embed(still(f))
    index: Index = _load("index", Index)
    hits = index.search_add(q.namespace, q.id, v, q.k, q.add)
    return {"tool": "near_duplicate", "version": LOCK["clip"]["version"], "matches": hits, "ms": round((time.perf_counter() - t0) * 1000)}


# ── AI-image probe: a logistic head on frozen CLIP features (services/tools/train_ai_head.py) ──
def _head():
    h = json.loads((HERE / "heads" / "ai_image_head.json").read_text(encoding="utf-8"))
    return np.array(h["w"], dtype=np.float32), float(h["b"]), h["calibration"], h["version"]


@app.post("/ai_image")
def ai_image(q: PathIn):
    f = _file(q.path)
    if not (HERE / "heads" / "ai_image_head.json").exists():
        raise HTTPException(503, "The AI-image head is not trained yet (run train_ai_head.py).")
    t0 = time.perf_counter()
    w, b, cal, version = _load("ai_head", _head)
    z = float(clip_embed(still(f)) @ w + b)
    # Platt scaling fitted on held-out generators, so the probability means what it says.
    p = 1 / (1 + np.exp(-(cal["a"] * z + cal["c"])))
    return {"tool": "ai_image", "version": version, "p_ai": round(float(p), 4), "ms": round((time.perf_counter() - t0) * 1000)}


# ── OCR: Tesseract, English and Hindi ──
@app.post("/ocr")
def ocr(q: PathIn):
    f = _file(q.path)
    if not Path(TESSERACT).exists():
        raise HTTPException(503, "Tesseract is not installed.")
    t0 = time.perf_counter()
    out = subprocess.run([TESSERACT, str(still(f)), "stdout", "-l", "eng+hin", "--tessdata-dir", TESSDATA, "-c", "tessedit_create_tsv=1"], capture_output=True, timeout=60)
    if out.returncode != 0:
        raise HTTPException(500, out.stderr.decode("utf-8", "replace")[:300])
    words, confs = [], []
    for line in out.stdout.decode("utf-8", "replace").splitlines()[1:]:
        cols = line.split("\t")
        if len(cols) == 12 and cols[11].strip() and float(cols[10]) >= 0:
            words.append((int(cols[2]), int(cols[3]), int(cols[4]), cols[11].strip()))
            confs.append(float(cols[10]))
    # Rebuild lines in reading order: block, paragraph, line.
    text, last = [], None
    for blk, par, ln, w in words:
        key = (blk, par, ln)
        text.append(("\n" if last and key != last else " " if last else "") + w)
        last = key
    return {"tool": "ocr", "version": LOCK["tesseract"]["version"], "text": "".join(text).strip(), "words": len(words), "confidence": round(float(np.mean(confs)), 1) if confs else 0, "ms": round((time.perf_counter() - t0) * 1000)}


# ── Metadata and C2PA ──
KEEP = ["Make", "Model", "Software", "DateTimeOriginal", "CreateDate", "ModifyDate", "GPSPosition", "ImageWidth", "ImageHeight", "Duration", "HandlerVendorID", "Encoder", "CreatorTool", "History", "JUMDLabel"]


@app.post("/metadata")
def metadata(q: PathIn):
    f = _file(q.path)
    t0 = time.perf_counter()
    exif = {}
    if Path(EXIFTOOL).exists():
        out = subprocess.run([EXIFTOOL, "-j", "-n", *[f"-{k}" for k in KEEP], str(f)], capture_output=True, timeout=30)
        if out.returncode == 0:
            exif = {k: v for k, v in json.loads(out.stdout.decode("utf-8", "replace"))[0].items() if k != "SourceFile"}
    c2pa_out = {"present": False}
    try:
        import c2pa

        with c2pa.Reader(str(f)) as r:
            store = json.loads(r.json())
        active = store.get("manifests", {}).get(store.get("active_manifest"), {})
        c2pa_out = {
            "present": True,
            "claimGenerator": active.get("claim_generator"),
            "actions": [a.get("action") for x in active.get("assertions", []) if x.get("label", "").startswith("c2pa.actions") for a in x.get("data", {}).get("actions", [])],
            "valid": not store.get("validation_status"),
        }
    except Exception as e:  # no manifest is the usual case, not an error
        msg = str(e)
        c2pa_out = {"present": False, "note": None if "ManifestNotFound" in msg or "JumbfNotFound" in msg or "not found" in msg.lower() else msg[:200]}
    return {"tool": "metadata", "version": f"exiftool {LOCK['exiftool']['version']} · c2pa {LOCK['c2pa']['version']}", "exif": exif, "c2pa": c2pa_out, "ms": round((time.perf_counter() - t0) * 1000)}


# ── Transcript: faster-whisper small, int8 on CPU ──
def _whisper():
    from faster_whisper import WhisperModel

    spec = LOCK["whisper"]
    return WhisperModel(spec["repo"], device="cpu", compute_type="int8", download_root=str(MODELS / "whisper"))


@app.post("/transcript")
def transcript(q: PathIn):
    f = _file(q.path)
    t0 = time.perf_counter()
    model = _load("whisper", _whisper)
    segments, info = model.transcribe(str(f), beam_size=1, vad_filter=True)
    segs = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip(), "noSpeech": round(s.no_speech_prob, 3)} for s in segments]
    speech = [s for s in segs if s["noSpeech"] < 0.6]
    return {
        "tool": "transcript",
        "version": LOCK["whisper"]["version"],
        "lang": info.language,
        "langProbability": round(info.language_probability, 3),
        "text": " ".join(s["text"] for s in speech).strip(),
        "segments": segs,
        "ms": round((time.perf_counter() - t0) * 1000),
    }


@app.get("/health")
def health():
    return {
        "ok": True,
        "tools": {
            "near_duplicate": True,
            "ai_image": (HERE / "heads" / "ai_image_head.json").exists(),
            "ocr": Path(TESSERACT).exists(),
            "metadata": Path(EXIFTOOL).exists(),
            "transcript": True,
            "synthetic_voice": False,
            "face_swap": False,
            "lip_sync": False,
        },
        "notYet": {"synthetic_voice": "finale (F1)", "face_swap": "finale (F1)", "lip_sync": "finale (F1)"},
        "loaded": sorted(_loaded),
        "lock": LOCK,
    }

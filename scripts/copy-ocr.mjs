/**
 * Puts the text reader's own files under public/ocr, so reading the words in an uploaded image happens in the
 * browser with nothing fetched from another site. Runs before `dev` and `build`; the copies are not committed.
 */
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
const out = join(root, "public", "ocr");
mkdirSync(out, { recursive: true });

const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  // One of these is used, whichever the browser can run fastest.
  ...["", "-simd", "-relaxedsimd"].map((v) => [`tesseract.js-core/tesseract-core${v}-lstm.wasm.js`, `tesseract-core${v}-lstm.wasm.js`]),
  ...["eng", "hin"].map((l) => [`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `${l}.traineddata.gz`]),
];
const size = (p) => statSync(p, { throwIfNoEntry: false })?.size;
for (const [from, to] of files) {
  const [a, b] = [join(modules, from), join(out, to)];
  if (size(a) !== size(b)) copyFileSync(a, b);
}

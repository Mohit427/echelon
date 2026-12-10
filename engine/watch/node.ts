/**
 * Node-only feed sources and storage for the watch loop. Never imported by the browser.
 *   fileTailSource  a JSON Lines or CSV file that grows: reads only the bytes added since last time
 *   folderSource    a folder of media with a sidecar CSV: picks up files and rows as they appear
 *   fileStateStore  keeps the loop's cursor and coverage in a JSON file, so a restart resumes
 */
import fs from "node:fs";
import path from "node:path";
import { adaptFeed, applyMapping, guessMapping, readMediaFolder } from "../feed/adapter";
import type { FeedMapping } from "../feed/schema";
import type { StateStore, WatchSource, WatchState } from "./loop";

/**
 * Tails a JSON Lines or CSV file. The cursor is the byte offset of the first unread line (and,
 * for CSV, the header line), so items are read once even across restarts. A partly written
 * last line waits for the next read. A whole-JSON file cannot be tailed: it is re-read and the
 * loop drops items it has seen.
 */
export function fileTailSource(file: string, opts: { mapping?: FeedMapping } = {}): WatchSource {
  const name = path.basename(file);
  const isCsv = /\.csv$/i.test(file);
  const isJsonl = /\.(jsonl|ndjson)$/i.test(file);
  let mapping = opts.mapping;
  return {
    name: `file:${name}`,
    async read(cursor) {
      if (!isCsv && !isJsonl) {
        const { items, guess } = adaptFeed(fs.readFileSync(file, "utf8"), name, mapping);
        mapping ??= guess.mapping;
        return { items, cursor: String(items.length), backlog: 0 };
      }
      const c = cursor ? (JSON.parse(cursor) as { offset: number; header: string | null }) : { offset: 0, header: null as string | null };
      const size = fs.statSync(file).size;
      if (size < c.offset) c.offset = 0; // the file was replaced: start again (seen items are still dropped)
      const buf = Buffer.alloc(size - c.offset);
      const fd = fs.openSync(file, "r");
      try {
        fs.readSync(fd, buf, 0, buf.length, c.offset);
      } finally {
        fs.closeSync(fd);
      }
      const text = buf.toString("utf8");
      // Only whole lines. (A CSV field with a newline inside quotes is read once its closing quote arrives.)
      let end = text.lastIndexOf("\n") + 1;
      if (isCsv) while (end > 0 && (text.slice(0, end).match(/"/g)?.length ?? 0) % 2 === 1) end = text.lastIndexOf("\n", end - 2) + 1;
      let chunk = text.slice(0, end);
      let header = c.header;
      if (isCsv && header === null && chunk) {
        const nl = chunk.indexOf("\n") + 1;
        header = chunk.slice(0, nl).replace(/\r?\n$/, "");
        chunk = chunk.slice(nl);
      }
      const offset = c.offset + Buffer.byteLength(text.slice(0, end), "utf8");
      if (!chunk.trim()) return { items: [], cursor: JSON.stringify({ offset, header }), backlog: 0 };
      const src = isCsv ? `${header}\n${chunk}` : chunk;
      const { items, guess } = adaptFeed(src, name, mapping);
      mapping ??= guess.mapping;
      return { items, cursor: JSON.stringify({ offset, header }), backlog: 0 };
    },
  };
}

/** Watches a folder of media with a sidecar CSV (or JSON) next to the files. */
export function folderSource(dir: string, opts: { mapping?: FeedMapping; sidecar?: string } = {}): WatchSource {
  let mapping = opts.mapping;
  return {
    name: `folder:${path.basename(dir)}`,
    async read() {
      const files = fs.readdirSync(dir);
      const sidecarName = opts.sidecar ?? files.find((f) => /\.(csv|json|jsonl)$/i.test(f)) ?? null;
      const sidecar = sidecarName ? { src: fs.readFileSync(path.join(dir, sidecarName), "utf8"), name: sidecarName } : null;
      const { records } = readMediaFolder(files, sidecar);
      mapping ??= guessMapping(records, path.basename(dir)).mapping;
      const { items } = applyMapping(records, mapping, { mediaBase: dir.replace(/\\/g, "/") });
      return { items, cursor: String(items.length), backlog: 0 };
    },
  };
}

export function fileStateStore(file: string): StateStore {
  return {
    async load(source) {
      try {
        const all = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, WatchState>;
        return all[source] ?? null;
      } catch {
        return null;
      }
    },
    async save(state) {
      let all: Record<string, WatchState> = {};
      try {
        all = JSON.parse(fs.readFileSync(file, "utf8"));
      } catch {
        /* first save */
      }
      all[state.source] = state;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(all));
      fs.renameSync(tmp, file);
    },
  };
}

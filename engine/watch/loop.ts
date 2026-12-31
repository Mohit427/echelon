/**
 * The watch loop: reads new items from a feed source every few seconds, with a cursor
 * that survives restarts, so no item is missed or checked twice. Nobody starts a check:
 * once the loop is started it keeps reading until it is stopped. Every item read is
 * counted in coverage, whether or not anything was found in it.
 *
 * Pure TypeScript with injectable timers and storage: it runs in the browser worker
 * (replay clock, uploads), in Node (file tail, folder watch) and in tests.
 */
import type { Platform } from "../contracts/post";
import type { FeedItem, FeedItemType } from "../feed/schema";

export interface SourceRead {
  items: FeedItem[];
  /** Where to read from next time. Opaque to the loop; saved with its state. */
  cursor: string | null;
  /** Items the source already holds but did not hand over this time (over the per-read limit). */
  backlog: number;
  /** Feed time the source has reached (epoch ms), e.g. the replay clock. Defaults to the newest item's time. */
  now?: number;
  /** True when the source will never have more (a finished replay). A live source never says done. */
  done?: boolean;
}

export interface WatchSource {
  /** Shown in coverage, and the key the cursor is saved under. */
  name: string;
  read(cursor: string | null, max: number): Promise<SourceRead>;
}

/** What the host did with a batch of new items. */
export interface SinkResult {
  /** Ids of items that went through the quick screen (fingerprints, clustering). Normally all of them. */
  screened: string[];
}

export type Sink = (items: FeedItem[], feedNow: number) => Promise<SinkResult> | SinkResult;

export interface Flag {
  storyId: string;
  /** Feed time of the story's first post. */
  firstPostT: number;
  /** Feed time of the check that first flagged it. */
  flaggedT: number;
  /** Feed time someone first reported it, from the answer key, when the feed has one; otherwise null. */
  reportedT: number | null;
  label: string;
}

export interface CoverageCounts {
  seen: number;
  byPlatform: Record<Platform, number>;
  byType: Record<FeedItemType, number>;
  screened: number;
  /** Items in stories the agents verified. */
  deepChecked: number;
  backlog: number;
  /** Items handed over twice by a source and ignored the second time. */
  duplicates: number;
  flags: Flag[];
  /**
   * Items set aside because the host failed on them again and again (GIVE_UP_AFTER times in a
   * batch, then once more on their own): read and counted, never screened, kept here with the error
   * so a person can look. Absent in states saved before the limit existed.
   */
  setAside?: { id: string; reason: string }[];
  /** Feed time the loop has read up to. */
  feedNow: number | null;
  ticks: number;
}

export interface WatchState {
  source: string;
  cursor: string | null;
  seen: string[];
  /** Ids of items in stories the agents verified. */
  deep: string[];
  coverage: CoverageCounts;
  done: boolean;
}

/** Where the loop keeps its state between runs: IndexedDB in the browser, a JSON file in Node. */
export interface StateStore {
  load(source: string): Promise<WatchState | null>;
  save(state: WatchState): Promise<void>;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function emptyCoverage(): CoverageCounts {
  return {
    seen: 0,
    byPlatform: { chirp: 0, relay: 0, reel: 0 },
    byType: { text: 0, image: 0, video: 0, audio: 0, forward: 0 },
    screened: 0,
    deepChecked: 0,
    backlog: 0,
    duplicates: 0,
    flags: [],
    feedNow: null,
    ticks: 0,
  };
}

export interface TickResult {
  read: number;
  fresh: number;
  backlog: number;
  done: boolean;
}

/** A batch that fails this many times in a row is retried item by item, and items that still fail are set aside. */
export const GIVE_UP_AFTER = 3;

export class WatchLoop {
  /** Failed attempts per item id, in this run. */
  private failures = new Map<string, number>();
  private seen = new Set<string>();
  /** Items handed to the sink and not yet done with: seen only once the sink returns. */
  private pending = new Set<string>();
  private deep = new Set<string>();
  private cursor: string | null = null;
  private cov = emptyCoverage();
  private handle: unknown = null;
  private busy: Promise<TickResult> | null = null;
  private finished = false;
  running = false;

  constructor(
    readonly source: WatchSource,
    private sink: Sink,
    private opts: { intervalMs?: number; maxPerRead?: number; store?: StateStore; timers?: Timers; onTick?: (r: TickResult, loop: WatchLoop) => void } = {},
  ) {}

  /** Pick up where a previous run stopped, if the store has its state. */
  async restore(): Promise<boolean> {
    const s = await this.opts.store?.load(this.source.name);
    if (!s) return false;
    this.cursor = s.cursor;
    this.seen = new Set(s.seen);
    this.deep = new Set(s.deep);
    this.cov = s.coverage;
    this.finished = s.done;
    return true;
  }

  get done() {
    return this.finished;
  }

  /** Read once. Calls never overlap: a tick that starts while another runs waits for it and returns its result. */
  tick(): Promise<TickResult> {
    this.busy ??= this.readOnce().finally(() => (this.busy = null));
    return this.busy;
  }

  private async readOnce(): Promise<TickResult> {
    const r = await this.source.read(this.cursor, this.opts.maxPerRead ?? 500);
    const fresh: FeedItem[] = [];
    for (const it of r.items) {
      if (this.seen.has(it.id) || this.pending.has(it.id)) {
        this.cov.duplicates++;
        continue;
      }
      this.pending.add(it.id);
      fresh.push(it);
    }
    const newest = fresh.reduce((m, it) => Math.max(m, Date.parse(it.t)), this.cov.feedNow ?? -Infinity);
    const feedNow = r.now ?? (Number.isFinite(newest) ? newest : Date.now());
    if (fresh.length) {
      let screened: string[];
      try {
        screened = (await this.sink(fresh, feedNow)).screened;
      } catch (e) {
        for (const it of fresh) this.failures.set(it.id, (this.failures.get(it.id) ?? 0) + 1);
        if (Math.max(...fresh.map((it) => this.failures.get(it.id)!)) < GIVE_UP_AFTER) {
          // Not seen, and the cursor stays put: the next read hands the same items over again.
          for (const it of fresh) this.pending.delete(it.id);
          throw e;
        }
        // The same batch keeps failing: hand the items over one at a time, so one bad item cannot
        // stall the feed for ever. Those that fail alone too are set aside, read but not screened.
        screened = [];
        for (const it of fresh) {
          try {
            screened.push(...(await this.sink([it], feedNow)).screened);
          } catch (err) {
            (this.cov.setAside ??= []).push({ id: it.id, reason: err instanceof Error ? err.message : String(err) });
          }
          this.failures.delete(it.id);
        }
      }
      for (const it of fresh) {
        this.pending.delete(it.id);
        this.seen.add(it.id);
      }
      this.cov.screened += screened.length;
      for (const it of fresh) {
        this.cov.seen++;
        this.cov.byPlatform[it.platform]++;
        this.cov.byType[it.type]++;
      }
    }
    // The cursor moves only after the sink has the items, so a crash re-reads rather than skips.
    this.cursor = r.cursor;
    this.cov.backlog = r.backlog;
    this.cov.feedNow = feedNow;
    this.cov.ticks++;
    this.finished = Boolean(r.done);
    await this.persist();
    const res = { read: r.items.length, fresh: fresh.length, backlog: r.backlog, done: this.finished };
    this.opts.onTick?.(res, this);
    return res;
  }

  private persist() {
    return this.opts.store?.save({ source: this.source.name, cursor: this.cursor, seen: [...this.seen], deep: [...this.deep], coverage: this.cov, done: this.finished }) ?? Promise.resolve();
  }

  /** Start reading every intervalMs until stopped. A source with a backlog is read again at once. */
  start() {
    if (this.running) return;
    this.running = true;
    const timers = this.opts.timers ?? realTimers;
    const loop = async () => {
      if (!this.running) return;
      let next = this.opts.intervalMs ?? 2000;
      try {
        const r = await this.tick();
        if (r.backlog > 0) next = 0;
      } catch {
        // A source that fails (offline endpoint, file being written) is tried again next time.
      }
      if (this.running) this.handle = timers.set(loop, next);
    };
    this.handle = timers.set(loop, 0);
  }

  stop() {
    this.running = false;
    if (this.handle !== null) (this.opts.timers ?? realTimers).clear(this.handle);
    this.handle = null;
  }

  /** The host says these items were in a story the agents verified. Counted once per item. */
  markDeepChecked(ids: string[]) {
    const fresh = ids.filter((id) => (this.seen.has(id) || this.pending.has(id)) && !this.deep.has(id));
    for (const id of fresh) this.deep.add(id);
    this.cov.deepChecked = this.deep.size;
  }

  /** The host says a story was first flagged. Kept once per story; the earliest flag wins. */
  recordFlag(f: Flag) {
    const i = this.cov.flags.findIndex((x) => x.storyId === f.storyId);
    if (i === -1) this.cov.flags.push(f);
    else if (f.flaggedT < this.cov.flags[i].flaggedT) this.cov.flags[i] = f;
  }

  coverage(): CoverageCounts {
    return structuredClone(this.cov);
  }
}

export interface CoverageSummary {
  seen: number;
  byPlatform: Record<Platform, number>;
  byType: Record<FeedItemType, number>;
  /** Share of seen items that went through the quick screen. */
  screenedShare: number;
  /** Share of seen items that were in a story the agents verified. */
  deepShare: number;
  backlog: number;
  /** Items set aside after failing again and again (see GIVE_UP_AFTER). */
  setAside: number;
  flagged: number;
  /** Median minutes from a story's first post to its first flag, over flagged stories; null with none. */
  medianMinutesToFlag: number | null;
  meanMinutesToFlag: number | null;
  /** Of flagged stories with a known report time, how many were flagged before the first report. Null when the feed has no report times. */
  beforeReport: { flaggedFirst: number; withReportTime: number } | null;
}

export function summarizeCoverage(c: CoverageCounts): CoverageSummary {
  const mins = c.flags.map((f) => (f.flaggedT - f.firstPostT) / 60_000).sort((a, b) => a - b);
  const median = mins.length ? (mins.length % 2 ? mins[(mins.length - 1) / 2] : (mins[mins.length / 2 - 1] + mins[mins.length / 2]) / 2) : null;
  const withReport = c.flags.filter((f) => f.reportedT !== null);
  return {
    seen: c.seen,
    byPlatform: c.byPlatform,
    byType: c.byType,
    screenedShare: c.seen ? c.screened / c.seen : 0,
    deepShare: c.seen ? c.deepChecked / c.seen : 0,
    backlog: c.backlog,
    setAside: c.setAside?.length ?? 0,
    flagged: c.flags.length,
    medianMinutesToFlag: median,
    meanMinutesToFlag: mins.length ? mins.reduce((a, b) => a + b, 0) / mins.length : null,
    beforeReport: withReport.length ? { flaggedFirst: withReport.filter((f) => f.flaggedT < f.reportedT!).length, withReportTime: withReport.length } : null,
  };
}

"use client";
import { useEffect, useRef } from "react";
import { getEngine, proxy } from "./engineClient";
import { ALERT_LIMIT, FEED_LIMIT, SIM_MINUTES_PER_SECOND, useWarRoom, type JoinPulse } from "./store";

const TICK_MS = 160;
const PULSE_TTL = 1200;

/**
 * Boots the engine worker once, then drives the simulated clock: every tick it
 * advances simulated time by speed x elapsed and asks the worker to ingest up to it.
 * Ticks never overlap, so a slow machine simply takes bigger steps.
 */
export function useSimulation() {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const engine = getEngine();
    const store = useWarRoom;
    let alive = true;
    let timer = 0;

    (async () => {
      store.setState({ phase: "loading" });
      try {
        const meta = await engine.load(
          proxy((p) => store.setState((s) => ({ boot: [...s.boot, p].slice(-8) }))),
        );
        if (!alive) return;
        store.setState({
          phase: "ready",
          simStart: meta.simStart,
          simEnd: meta.simEnd,
          now: meta.simStart,
          totalPosts: meta.totalPosts,
          accounts: new Map(meta.accounts.map((a) => [a.id, a])),
          placeholderSrcs: new Set(meta.placeholderSrcs),
        });
      } catch (e) {
        store.setState({ phase: "error", error: e instanceof Error ? e.message : String(e) });
        return;
      }

      let last = performance.now();
      const loop = async () => {
        if (!alive) return;
        const s = store.getState();
        const wall = performance.now();
        const dt = wall - last;
        last = wall;
        if (s.playing && !s.done) {
          const target = Math.min(s.simEnd, s.now + (dt / 1000) * s.speed * SIM_MINUTES_PER_SECOND * 60_000);
          const r = await engine.tick(target);
          if (!alive) return;
          const pulses: JoinPulse[] = r.feed
            .filter((f) => f.active)
            .slice(-24)
            .map((f) => ({ id: f.post.id, narrativeId: f.narrativeId, platform: f.post.platform, at: performance.now() }));
          store.setState((st) => ({
            now: target,
            ingested: r.ingested,
            done: r.done || target >= st.simEnd,
            feed: r.feed.length ? [...r.feed.slice().reverse(), ...st.feed].slice(0, FEED_LIMIT) : st.feed,
            alerts: r.alerts.length ? [...r.alerts.slice().reverse(), ...st.alerts].slice(0, ALERT_LIMIT) : st.alerts,
            narratives: r.narratives,
            candidates: r.candidates,
            pulses: [...st.pulses.filter((p) => wall - p.at < PULSE_TTL), ...pulses],
          }));
        }
        timer = window.setTimeout(loop, TICK_MS);
      };
      loop();
    })();

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  // Fetch full narrative detail (with lineage) when the selection changes.
  const selectedId = useWarRoom((s) => s.selectedId);
  const ingested = useWarRoom((s) => s.ingested);
  const bucket = Math.floor(ingested / 25);
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    getEngine()
      .narrative(selectedId)
      .then((n) => {
        if (!cancelled) useWarRoom.setState({ selected: n });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, bucket]);
}

export async function replay() {
  await getEngine().reset();
  const s = useWarRoom.getState();
  useWarRoom.setState({
    now: s.simStart,
    ingested: 0,
    done: false,
    playing: true,
    feed: [],
    alerts: [],
    narratives: [],
    candidates: 0,
    pulses: [],
    selectedId: null,
    selected: null,
  });
}

"use client";
import { useCallback, useEffect, useRef } from "react";

/** The main checkpoints: the place on the scene's timeline to stop at, and the section it is in. */
const STOPS = [
  { s: 0, id: "top", name: "The rumour" },
  { s: 8, id: "agents", name: "Five agents" },
  { s: 15, id: "verdict", name: "The verdict" },
  { s: 17.26, id: "inside", name: "Inside the vault" },
  { s: 23, id: "city", name: "The city" },
];
const LAST = STOPS.length - 1;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (q: number) => q * q * q * (q * (6 * q - 15) + 10);

/** Each text block's scroll position (when it is centred) and its place on the timeline. */
const blocks = () =>
  [...document.querySelectorAll<HTMLElement>(".vault [data-s]")].map((el) => {
    const r = el.getBoundingClientRect();
    return { y: r.top + window.scrollY + r.height / 2 - window.innerHeight / 2, s: Number(el.dataset.s) };
  });

/** Reads one measure off the other: scroll position to place on the timeline, or back. */
function convert(from: "y" | "s", to: "y" | "s", value: number) {
  const map = blocks();
  let i = 0;
  while (i < map.length - 2 && map[i + 1][from] < value) i++;
  const [a, b] = [map[i], map[i + 1]];
  return a[to] + (b[to] - a[to]) * clamp((value - a[from]) / (b[from] - a[from]));
}

/** The first block of a section, late enough on the timeline that its answer is showing. */
function arrive(id: string): number | null {
  const el = document.querySelector<HTMLElement>(`.vault #${CSS.escape(id)} [data-s]`);
  if (!el) return null;
  const answer = el.querySelector<HTMLElement>("[data-a]");
  return answer ? Math.max(Number(el.dataset.s), Number(answer.dataset.a)) + 0.1 : Number(el.dataset.s);
}

/** A line of dots on the right edge. A light rides along it as you scroll; a click flies to that part. */
export function Guide() {
  const nav = useRef<HTMLElement>(null);
  const flight = useRef(0);

  const fly = useCallback((event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey" | "preventDefault">, s: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    cancelAnimationFrame(flight.current);
    // The name has done its job; it would only cover the text there.
    nav.current!.setAttribute("data-quiet", "");
    const from = window.scrollY;
    const to = Math.max(0, convert("s", "y", s));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return window.scrollTo(0, to);
    const ms = Math.min(2600, Math.max(700, (Math.abs(to - from) / window.innerHeight) * 110));
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const q = clamp((now - start) / ms);
      window.scrollTo(0, from + (to - from) * ease(q));
      if (q < 1) flight.current = requestAnimationFrame(step);
    };
    flight.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    const el = nav.current!;
    const links = [...el.querySelectorAll("a")];
    let raf = 0;
    const show = () => {
      raf = 0;
      const s = convert("y", "s", window.scrollY);
      const i = Math.max(
        0,
        Math.min(
          LAST - 1,
          STOPS.findLastIndex((stop) => stop.s <= s),
        ),
      );
      const at = (i + clamp((s - STOPS[i].s) / (STOPS[i + 1].s - STOPS[i].s))) / LAST;
      el.style.setProperty("--at", at.toFixed(4));
      links.forEach((a, k) => {
        a.toggleAttribute("data-past", k / LAST <= at + 0.001);
        if (k === Math.round(at * LAST)) a.setAttribute("aria-current", "step");
        else a.removeAttribute("aria-current");
      });
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(show);
    };
    // The reader's own scrolling always wins over a flight.
    const stop = () => cancelAnimationFrame(flight.current);
    // The header's links, and a link from the app to one part, stop where that part can be read. The browser
    // alone would stop at the top of the section, with its text still below the screen.
    const jump = (e: MouseEvent) => {
      const id = (e.target as Element).closest?.<HTMLAnchorElement>(".vault header a[href^='#']")?.hash.slice(1);
      const s = id ? arrive(id) : null;
      if (id && s !== null) {
        fly(e, s);
        if (e.defaultPrevented) history.replaceState(history.state, "", `#${id}`);
      }
    };
    document.addEventListener("click", jump);
    const s = location.hash.length > 1 ? arrive(decodeURIComponent(location.hash.slice(1))) : null;
    const landing = s === null ? 0 : window.setTimeout(() => window.scrollTo(0, Math.max(0, convert("s", "y", s))), 60);
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    for (const e of ["wheel", "touchstart", "keydown"]) window.addEventListener(e, stop, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(landing);
      document.removeEventListener("click", jump);
      stop();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      for (const e of ["wheel", "touchstart", "keydown"]) window.removeEventListener(e, stop);
    };
  }, [fly]);

  const speak = () => nav.current!.removeAttribute("data-quiet");

  return (
    <nav ref={nav} className="v-dots" aria-label="Parts of this page">
      <i className="v-dots-lit" aria-hidden="true" />
      <i className="v-dots-light" aria-hidden="true" />
      {STOPS.map(({ s, id, name }, k) => (
        <a
          key={id}
          href={`#${id}`}
          aria-label={name}
          style={{ top: `${(k / LAST) * 100}%` }}
          onClick={(e) => fly(e, s)}
          onPointerEnter={speak}
          onFocus={speak}
        >
          <span aria-hidden="true">{name}</span>
        </a>
      ))}
    </nav>
  );
}

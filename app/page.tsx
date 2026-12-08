/* eslint-disable @next/next/no-img-element -- static seed images of known size */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Post } from "@/engine/contracts";
import type { Journey } from "@/engine/lineage/journey";
import { DemoPreview } from "@/components/landing/DemoPreview";
import { StepArt } from "@/components/landing/StepArt";
import { Terrain } from "@/components/landing/Terrain";
import showcase from "@/data/showcase.json";

const demo = showcase as unknown as {
  storyId: string;
  journey: Journey;
  posts: Post[];
  metrics: { precision: number; recall: number; posts: number; stories: number };
};
const pct = (x: number) => `${(x * 100).toFixed(x === 1 ? 0 : 1)}%`;
const hindi = demo.posts.find((p) => p.lang === "hi")!;
const english = demo.posts.find((p) => p.text.startsWith("Orrin Market completely"))!;

function Cta({ href, children, ghost }: { href: string; children: React.ReactNode; ghost?: boolean }) {
  return ghost ? (
    <Link
      href={href}
      className="inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-medium text-text ring-1 ring-line-strong transition-colors hover:bg-ink-800"
    >
      {children}
    </Link>
  ) : (
    <Link
      href={href}
      className="group inline-flex h-12 items-center gap-2 rounded-full bg-acid px-6 text-[15px] font-semibold text-void shadow-[0_10px_40px_-12px_var(--acid)] transition-[filter,transform] hover:brightness-110 active:translate-y-px"
    >
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

const STEPS = [
  { n: 1, title: "Read every app", body: "Posts, forwards and short videos from Chirp, Relay and Reel, in English and Hindi." },
  { n: 2, title: "Group by story", body: "Meaning, image fingerprints and named places decide which posts tell the same story." },
  { n: 3, title: "Trace patient zero", body: "Each post is linked to the earlier post it most likely came from, and every change is named." },
  { n: 4, title: "Check it once", body: "A story is verified once and every copy inherits the result. Verification agents are being built now." },
] as const;

const H2 = "display-tight text-[clamp(2.25rem,4.6vw,4rem)] font-semibold tracking-[-0.03em] text-text";

export default function Home() {
  const m = demo.metrics;
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-line/60 bg-void/80 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-[1320px] items-center gap-8 px-6 lg:px-10" aria-label="Main">
          <Link href="/" className="font-display text-[19px] font-semibold tracking-[0.04em] text-text">
            ECHELON
          </Link>
          <div className="ml-auto hidden items-center gap-7 text-[14px] text-dim md:flex">
            <a href="#how" className="hover:text-text">
              How it works
            </a>
            <a href="#demo" className="hover:text-text">
              Demo
            </a>
            <a href="#results" className="hover:text-text">
              Results
            </a>
            <a href="#capabilities" className="hover:text-text">
              Capabilities
            </a>
          </div>
          <Link
            href="/war-room"
            className="ml-auto inline-flex h-9 items-center rounded-full bg-acid px-4 text-[14px] font-semibold text-void hover:brightness-110 md:ml-0"
          >
            Open the War Room
          </Link>
        </nav>
      </header>

      <main>
        {/* The headline splits around the terrain, where many posts converge into one story. */}
        <section className="relative isolate min-h-[100svh] overflow-hidden" aria-labelledby="hero-h">
          <div
            className="absolute inset-0 -z-20"
            style={{ background: "radial-gradient(60% 45% at 50% 70%, color-mix(in oklab, var(--acid) 14%, transparent), transparent 70%)" }}
            aria-hidden
          />
          <Terrain className="absolute inset-0 -z-10" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-56 bg-gradient-to-t from-void via-void/80 to-transparent" aria-hidden />

          <div className="mx-auto flex min-h-[100svh] max-w-[1320px] flex-col px-6 pb-10 pt-28 lg:px-10">
            <h1 id="hero-h" className="display-tight flex flex-1 flex-col justify-between text-[clamp(2.75rem,min(7.2vw,11.5vh),6rem)] font-semibold tracking-[-0.03em]">
              <span className="block text-text">
                Other tools
                <br />
                check posts.
              </span>
              <span className="block self-end text-right text-acid">
                Echelon tracks
                <br />
                stories.
              </span>
            </h1>
            <div className="mt-10 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
              <div className="max-w-[46ch]">
                <p className="text-[17px] leading-relaxed text-text/85">
                  A false claim rarely travels as one post. Echelon follows it across apps and languages, finds where it started and every way it
                  was changed, so it only has to be checked once.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Cta href="/war-room">Open the War Room</Cta>
                  <Cta href="#how" ghost>
                    How it works
                  </Cta>
                </div>
              </div>
              <p className="flex items-center gap-2.5 text-[13px] text-dim">
                <span className="size-2 rounded-full bg-acid" aria-hidden />
                Working demo: {m.posts.toLocaleString("en-IN")} posts in, {m.stories} stories out. No sign-up.
              </p>
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-[1320px] scroll-mt-16 px-6 py-28 lg:px-10" aria-labelledby="how-h">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-end">
            <h2 id="how-h" className={H2}>
              One story,
              <br />
              many disguises.
            </h2>
            <p className="max-w-[54ch] text-[17px] leading-relaxed text-dim lg:justify-self-end">
              A rumour gets reposted, cropped, translated and recaptioned until it looks like dozens of separate posts. Fact-checking them one at a time
              never ends. Echelon puts the pieces back together first.
            </p>
          </div>
          <ol className="mt-16 grid gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.n} className="flex flex-col bg-void p-7">
                <span className="font-mono text-[13px] text-acid tabular">{s.n}</span>
                <div className="my-6">
                  <StepArt step={s.n} />
                </div>
                <h3 className="font-display text-[20px] font-medium text-text">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-dim">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="demo" className="scroll-mt-16 border-y border-line bg-ink-900/50" aria-labelledby="demo-h">
          <div className="mx-auto grid max-w-[1320px] gap-14 px-6 py-28 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-10">
            <div>
              <h2 id="demo-h" className={H2}>
                Watch a rumour
                <br />
                grow a disguise.
              </h2>
              <p className="mt-6 max-w-[48ch] text-[17px] leading-relaxed text-dim">
                This is a story from the demo feed, exactly as Echelon traced it. A photo of waterlogging at Orrin Market was cropped and recaptioned
                as &ldquo;completely underwater&rdquo;, translated into Hindi, then stamped <span className="text-text">DAM BURST</span>.
              </p>
              <p className="mt-4 max-w-[48ch] text-[15px] leading-relaxed text-faint">Press replay to watch it spread, or drag across the chart.</p>
              <div className="mt-8">
                <Cta href={`/war-room?story=${demo.storyId}`}>Open this story</Cta>
              </div>
            </div>
            <DemoPreview journey={demo.journey} posts={demo.posts} />
          </div>
        </section>

        <section id="results" className="mx-auto max-w-[1320px] scroll-mt-16 px-6 py-28 lg:px-10" aria-labelledby="results-h">
          <h2 id="results-h" className={H2}>
            Measured, not claimed.
          </h2>
          <dl className="mt-14 grid gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [pct(m.precision), "of posts Echelon grouped together really were the same story"],
              [pct(m.recall), "of each planted story's posts were found and grouped together"],
              ["3 of 3", "rumours that mutated were traced back to the true patient zero"],
              ["< 15 min", "to flag each of the 4 coordinated campaigns, in simulated time"],
            ].map(([n, label], i) => (
              <div key={label} className={i > 0 ? "lg:border-l lg:border-line lg:pl-8" : ""}>
                <dt className="font-display text-[clamp(2.75rem,5vw,4.5rem)] font-semibold leading-none tracking-[-0.03em] text-acid tabular">{n}</dt>
                <dd className="mt-4 max-w-[26ch] text-[15px] leading-relaxed text-dim">{label}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-14 max-w-[80ch] border-t border-line pt-6 text-[13px] leading-relaxed text-faint">
            Measured against the answer key of Echelon&apos;s own simulated feed: {m.posts.toLocaleString("en-IN")} posts, {m.stories} planted stories,
            the rest everyday chatter. The feed is generated from templates, so read these as best-case numbers; a harder, reworded test set is next.
          </p>
        </section>

        <section id="capabilities" className="mx-auto max-w-[1320px] scroll-mt-16 px-6 pb-28 lg:px-10" aria-labelledby="cap-h">
          <h2 id="cap-h" className={`${H2} max-w-[16ch]`}>
            Built to follow a story anywhere.
          </h2>
          <div className="mt-14 grid gap-4 lg:grid-cols-6">
            <div className="rounded-2xl bg-ink-900 p-7 ring-1 ring-line lg:col-span-4 lg:row-span-2">
              <h3 className="font-display text-[24px] font-medium text-text">Recognises a photo in disguise</h3>
              <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-dim">
                Perceptual fingerprints match an image after it is cropped, re-saved or stamped with text, so every version lands in the same story.
              </p>
              <div className="mt-8 grid grid-cols-3 gap-3">
                {(
                  [
                    ["/media/seed/flood.jpg", "Original", 960, 720],
                    ["/media/seed/flood-crop.jpg", "Cropped", 595, 562],
                    ["/media/seed/flood-crop-overlay.jpg", "Stamped", 595, 562],
                  ] as const
                ).map(([src, label, w, h]) => (
                  <figure key={src} className="m-0">
                    <img src={src} alt="" width={w} height={h} loading="lazy" className="aspect-square w-full rounded-lg object-cover ring-1 ring-line" />
                    <figcaption className="mt-2 flex items-center justify-between text-[13px] text-dim">
                      {label}
                      <span className="text-[12px] text-acid">same photo</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-ink-900 p-7 ring-1 ring-line lg:col-span-2">
              <h3 className="font-display text-[20px] font-medium text-text">English and Hindi, one story</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-dim">Matched by meaning, not by shared words.</p>
              <div className="mt-5 space-y-2 text-[14px] leading-snug">
                <p className="rounded-lg bg-void px-3 py-2.5 text-text ring-1 ring-line">{english.text}</p>
                <p lang="hi" className="rounded-lg bg-void px-3 py-2.5 text-text ring-1 ring-line">
                  {hindi.text}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-ink-900 p-7 ring-1 ring-line lg:col-span-2">
              <h3 className="font-display text-[20px] font-medium text-text">Runs in your browser</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-dim">
                Our own engine reads the demo feed in a background thread on your machine. No account, no server, and no hosted AI deciding anything.
              </p>
            </div>

            <div className="flex flex-col gap-6 rounded-2xl p-7 ring-1 ring-inset ring-line lg:col-span-6 lg:flex-row lg:items-center">
              <h3 className="font-display text-[20px] font-medium text-text lg:w-[14ch] lg:shrink-0">Being built next</h3>
              <ul className="grid flex-1 gap-4 text-[15px] leading-relaxed text-dim sm:grid-cols-3">
                <li>
                  <span className="text-text">Coordination detection.</span> New accounts posting the same claim within minutes.
                </li>
                <li>
                  <span className="text-text">Deepfake and AI-image checks.</span> Several detectors, each shown as evidence.
                </li>
                <li>
                  <span className="text-text">Verdicts you can read.</span> Plain reasons in English and Hindi, including what wasn&apos;t checked.
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section className="relative isolate overflow-hidden border-t border-line" aria-labelledby="end-h">
          <div
            className="absolute inset-0 -z-10"
            style={{ background: "radial-gradient(50% 80% at 50% 100%, color-mix(in oklab, var(--acid) 12%, transparent), transparent 70%)" }}
            aria-hidden
          />
          <div className="mx-auto flex max-w-[1320px] flex-col items-start gap-8 px-6 py-28 lg:flex-row lg:items-end lg:justify-between lg:px-10">
            <h2 id="end-h" className="display-tight max-w-[14ch] text-[clamp(2.5rem,5.5vw,5rem)] font-semibold tracking-[-0.03em] text-text">
              See the story behind the posts.
            </h2>
            <Cta href="/war-room">Open the War Room</Cta>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-3 px-6 py-8 text-[13px] text-faint md:flex-row md:items-center md:justify-between lg:px-10">
          <p>Echelon · Shaastra 2027 × CyberPeace Foundation hackathon prototype</p>
          <p>Every app, place, person and post in the demo is fictional. Photos are public domain.</p>
        </div>
      </footer>
    </>
  );
}

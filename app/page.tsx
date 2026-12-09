/* eslint-disable @next/next/no-img-element -- static seed images of known size */
import { ArrowRight, Bot, Fingerprint, Languages, Network, ScanSearch, ShieldCheck } from "lucide-react";
import type { Post } from "@/engine/contracts";
import type { Journey } from "@/engine/lineage/journey";
import { TerminalField } from "@/components/fx/Backdrops";
import { Decrypt } from "@/components/fx/Decrypt";
import { LandingFx } from "@/components/fx/LandingFx";
import { Marquee } from "@/components/fx/Marquee";
import { NearView } from "@/components/fx/NearView";
import { Words } from "@/components/fx/Words";
import { WarpLink } from "@/components/fx/WarpLink";
import { DemoPreview } from "@/components/landing/DemoPreview";
import { ScrollStory, type StoryFrame } from "@/components/landing/ScrollStory";
import { StepArt } from "@/components/landing/StepArt";
import { Terrain } from "@/components/landing/Terrain";
import CountUp from "@/components/reactbits/CountUp";
import ElectricBorder from "@/components/reactbits/ElectricBorder";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import showcase from "@/data/showcase.json";
import timelineEval from "@/data/timeline-eval.json";
import verdictEval from "@/data/verdict-eval.json";
import calibration from "@/data/judge-calibration.json";

const demo = showcase as unknown as {
  storyId: string;
  journey: Journey;
  posts: Post[];
  metrics: { precision: number; recall: number; posts: number; stories: number };
};
const hindi = demo.posts.find((p) => p.lang === "hi")!;
const english = demo.posts.find((p) => p.text.startsWith("Boats capsized"))!;

// The scroll story: the Old Port rumour's real versions, in the order Echelon traced them.
const byId = new Map(demo.posts.map((p) => [p.id, p]));
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const changeSteps = demo.journey.steps.filter((s) => s.via.kind === "origin" || s.via.kind === "change");
const NOTES = [
  "The port office posts a photo of its boats tied up safely: all 40 came back early because the sea turned rough. Good news, nothing more.",
  "Someone crops the photo and rewrites the caption. The same 40 boats are now 40 missing fishermen, and the port is \u201chiding it\u201d.",
  "A red LIVE banner is stamped on the cropped photo and it spreads as a video on Reel, as if a rescue were being filmed.",
  "The fake banner travels on in Hindi on Relay, looking like a separate, independent report.",
];
const TITLES = ["The real photo", "Cropped and recaptioned", "Stamped LIVE", "Translated"];
const frames: StoryFrame[] = changeSteps.slice(0, 4).map((s, i) => {
  const p = byId.get(s.firstPostId)!;
  return {
    title: TITLES[i],
    note: NOTES[i],
    platform: s.platform,
    clock: clock(p.createdAt),
    lang: p.lang,
    text: p.text,
    // A Reel clip is built from a still photo; show that photo rather than the letterboxed poster.
    image: p.media[0].type === "video" ? p.media[0].src.replace("/reel-", "/").replace(/\.mp4$/, ".jpg") : p.media[0].src,
    changes: s.via.kind === "change" ? (s.via.labels.filter((l) => ["crop", "recaption", "translation", "overlay"].includes(l)) as StoryFrame["changes"]) : [],
  };
});
const floodRow = verdictEval.rows.find((r) => r.narrative === demo.storyId)!;
const storyVerdict = {
  label: "Manipulated media",
  confidence: floodRow.probability > 0.99 ? "OVER 99%" : `${Math.round(floodRow.probability * 100)}%`,
  // The engine's own top reasons, trimmed of their caveats in brackets for the poster.
  reasons: (floodRow.reasons ?? []).slice(0, 2).map((r) => r.replace(/\s*\([^)]*\)\.?$/, "")),
};
const campaigns = timelineEval.rows.filter((r) => r.truth === "coordinated_campaign");
const slowestCampaign = Math.max(...campaigns.map((r) => r.flaggedMin ?? Infinity));
const genuineFlagged = timelineEval.rows.filter((r) => r.truth === "likely_authentic" && r.flaggedMin !== null).length;

function Cta({ href, children, ghost }: { href: string; children: React.ReactNode; ghost?: boolean }) {
  return ghost ? (
    <a
      href={href}
      data-cursor-label="SCROLL"
      className="cursor-target inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-medium text-text ring-1 ring-line-strong transition-colors hover:bg-ink-800"
    >
      {children}
    </a>
  ) : (
    <WarpLink
      href={href}
      className="group inline-flex h-12 items-center gap-2 rounded-full bg-acid px-6 text-[15px] font-semibold text-void shadow-[0_10px_40px_-12px_var(--acid)] hover:brightness-110"
    >
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </WarpLink>
  );
}

const STEPS = [
  { n: 1, title: "Read every app", body: "Posts, forwards and short videos from Chirp, Relay and Reel, in English and Hindi." },
  { n: 2, title: "Group by story", body: "Meaning, image fingerprints and named places decide which posts tell the same story." },
  { n: 3, title: "Trace patient zero", body: "Each post is linked to the earlier post it most likely came from, and every change is named." },
  { n: 4, title: "Check it once", body: "Five agents gather evidence, our judge weighs it, and every copy inherits the verdict." },
] as const;

const AGENTS = [
  { Icon: ScanSearch, name: "Media Forensics", does: "Edits between versions, compression maps, metadata" },
  { Icon: Fingerprint, name: "Provenance", does: "Finds the original photo in the archive" },
  { Icon: ShieldCheck, name: "Claim Check", does: "Matches the claim against published fact-checks" },
  { Icon: Bot, name: "Source Reputation", does: "Who started it, and how old their accounts are" },
  { Icon: Network, name: "Coordination", does: "Six signs that accounts are acting together" },
];

const H2 = "display-tight text-[clamp(2.25rem,4.6vw,4rem)] font-semibold tracking-[-0.03em] text-text";

export default function Home() {
  const m = demo.metrics;
  return (
    <LandingFx>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-line/60 bg-void/92">
        <nav className="mx-auto flex h-16 max-w-[1320px] items-center gap-8 px-6 lg:px-10" aria-label="Main">
          <a href="#top" className="cursor-target font-display text-[19px] font-semibold tracking-[0.04em] text-text" data-cursor-label="TOP">
            ECHELON
          </a>
          <div className="ml-auto hidden items-center gap-6 text-[14px] text-dim xl:flex">
            {[
              ["#how", "How it works"],
              ["#story", "A story, traced"],
              ["#results", "Results"],
              ["#capabilities", "Capabilities"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="cursor-target hover:text-text" data-cursor-label="JUMP">
                {label}
              </a>
            ))}
          </div>
          <div className="ml-auto hidden items-center gap-1 rounded-full p-1 text-[14px] ring-1 ring-line md:flex xl:ml-0" aria-label="The four tabs">
            {[
              ["/war-room", "Briefing"],
              ["/case", "Case File"],
              ["/mutate", "Try to fool it"],
              ["/forwarder", "Play the Forwarder"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="cursor-target rounded-full px-3 py-1.5 text-dim transition-colors hover:bg-ink-800 hover:text-text" data-cursor-label="OPEN">
                {label}
              </a>
            ))}
          </div>
          <WarpLink href="/war-room" className="ml-auto inline-flex h-9 items-center rounded-full bg-acid px-4 text-[14px] font-semibold text-void hover:brightness-110 md:ml-0">
            Open the War Room
          </WarpLink>
        </nav>
      </header>

      <main id="top">
        {/* Hero: the terrain is the feed; the headline resolves out of noise once. */}
        <section data-hud="01 · OVERVIEW" className="relative isolate min-h-[100svh] overflow-hidden" aria-labelledby="hero-h">
          <div
            className="absolute inset-0 -z-20"
            style={{ background: "radial-gradient(60% 45% at 50% 70%, color-mix(in oklab, var(--acid) 14%, transparent), transparent 70%)" }}
            aria-hidden
          />
          <NearView className="absolute inset-0 -z-10" margin="40% 0px">
            <Terrain className="absolute inset-0" />
          </NearView>
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(0deg,transparent_0_3px,rgba(0,0,0,0.22)_3px_4px)]" aria-hidden />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-56 bg-gradient-to-t from-void via-void/80 to-transparent" aria-hidden />

          <div className="mx-auto flex min-h-[100svh] max-w-[1320px] flex-col px-6 pb-10 pt-28 lg:px-10">
            <h1 id="hero-h" className="display-tight flex flex-1 flex-col justify-between text-[clamp(2.75rem,min(7.2vw,11.5vh),6rem)] font-semibold tracking-[-0.03em]">
              <span className="block text-text">
                <Decrypt text="Other tools" speed={28} />
                <br />
                <Decrypt text="check posts." speed={28} />
              </span>
              <span className="block self-end text-right text-acid [text-shadow:0_0_40px_color-mix(in_oklab,var(--acid)_45%,transparent)]">
                <Decrypt text="Echelon tracks" speed={34} />
                <br />
                <Decrypt text="stories." speed={34} />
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
                  <Cta href="#story" ghost>
                    Watch one story
                  </Cta>
                </div>
              </div>
              {/* Live readout of the demo feed, counted from the real numbers. */}
              <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line/70 font-mono text-[12px] ring-1 ring-line">
                {[
                  [m.posts, "POSTS READ"],
                  [m.stories, "STORIES"],
                  [campaigns.length, "CAMPAIGNS"],
                ].map(([n, label]) => (
                  <div key={label} className="bg-void/80 px-4 py-3">
                    <dt className="text-faint">{label}</dt>
                    <dd className="mt-1 text-[22px] text-acid tabular">
                      <CountUp to={Number(n)} duration={1.6} separator="," trigger="view" />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <section id="how" data-hud="02 · HOW IT WORKS" className="mx-auto max-w-[1320px] scroll-mt-16 px-6 py-28 lg:px-10" aria-labelledby="how-h">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-end">
            <h2 id="how-h" className={H2}>
              <Words lines={["One story,", "many disguises."]} />
            </h2>
            <p className="max-w-[54ch] text-[17px] leading-relaxed text-dim lg:justify-self-end">
              A rumour gets reposted, cropped, translated and recaptioned until it looks like dozens of separate posts. Fact-checking them one at a time
              never ends. Echelon puts the pieces back together first.
            </p>
          </div>
          <ol className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.n} data-rise className="cursor-target" data-cursor-label={`STEP ${s.n}`}>
                <SpotlightCard spotlightColor="rgba(180, 255, 57, 0.22)" intensity={0.22} spotlightSize={280} className="flex h-full flex-col rounded-2xl p-7">
                  <span className="font-mono text-[13px] text-acid tabular">{s.n}</span>
                  <div className="my-6">
                    <StepArt step={s.n} />
                  </div>
                  <h3 className="font-display text-[20px] font-medium text-text">{s.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-dim">{s.body}</p>
                </SpotlightCard>
              </li>
            ))}
          </ol>
        </section>

        {/* The ways a rumour changes, pushed along by the scroll. */}
        <Marquee items={["Cropped", "Recaptioned", "Stamped LIVE", "Translated", "Forwarded", "Reposted", "Re-uploaded"]} className="border-t border-line" />

        {/* The authored moment: scroll one rumour through its disguises. */}
        <section id="story" data-hud="03 · ONE STORY, TRACED" className="scroll-mt-16 border-y border-line bg-ink-900/40" aria-labelledby="story-h">
          <div className="mx-auto max-w-[1320px] px-6 pt-28 lg:px-10">
            <h2 id="story-h" className={H2}>
              <Words lines={["Forty boats came home.", "The internet lost them."]} />
            </h2>
            <p className="mt-6 max-w-[58ch] text-[17px] leading-relaxed text-dim">
              A story from the demo feed, exactly as Echelon traced it: a calm harbour photo turned into a tragedy in about an hour. Scroll, and
              each version replaces the last.
            </p>
          </div>
          <ScrollStory frames={frames} verdict={storyVerdict} />
          <div className="mx-auto grid max-w-[1320px] gap-12 px-6 pb-28 pt-16 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-10">
            <div>
              <h3 className="font-display text-[clamp(1.6rem,2.4vw,2.25rem)] font-semibold leading-tight text-text">Now drag through it yourself.</h3>
              <p className="mt-4 max-w-[44ch] text-[16px] leading-relaxed text-dim">The same story, spreading across the three apps over the morning. Press replay or drag across the chart.</p>
              <div className="mt-8">
                <Cta href={`/war-room?story=${demo.storyId}`}>Open this story</Cta>
              </div>
            </div>
            <DemoPreview journey={demo.journey} posts={demo.posts} />
          </div>
        </section>

        <section id="results" data-hud="04 · RESULTS" className="mx-auto max-w-[1320px] scroll-mt-16 px-6 py-28 lg:px-10" aria-labelledby="results-h">
          <h2 id="results-h" className={H2}>
            <Words lines={["Measured, not claimed."]} />
          </h2>
          <dl className="mt-14 grid gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { to: m.precision * 100, decimals: m.precision === 1 ? 0 : 1, suffix: "%", label: "of posts Echelon grouped together really were the same story" },
              { to: m.recall * 100, decimals: 1, suffix: "%", label: "of each planted story's posts were found and grouped together" },
              {
                to: verdictEval.correct,
                suffix: ` of ${verdictEval.total}`,
                label: `stories given the right verdict. It abstained on the other ${verdictEval.abstained} and was wrong on ${verdictEval.wrongWhenDeciding}.`,
              },
              {
                to: slowestCampaign,
                prefix: "T+",
                suffix: " min",
                label: `to flag every coordinated campaign, judging only the posts that existed then. Genuine stories flagged: ${genuineFlagged}.`,
              },
            ].map((s, i) => (
              <div key={s.label} data-rise className={i > 0 ? "lg:border-l lg:border-line lg:pl-8" : ""}>
                <dt className="font-display text-[clamp(2.75rem,5vw,4.5rem)] font-semibold leading-none tracking-[-0.03em] text-acid tabular [text-shadow:0_0_32px_color-mix(in_oklab,var(--acid)_35%,transparent)]">
                  <CountUp to={s.to} decimals={s.decimals ?? 0} prefix={s.prefix} suffix={s.suffix} duration={1.8} trigger="view" />
                </dt>
                <dd className="mt-4 max-w-[28ch] text-[15px] leading-relaxed text-dim">{s.label}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-14 max-w-[80ch] border-t border-line pt-6 text-[13px] leading-relaxed text-faint">
            Measured against the answer key of Echelon&apos;s own simulated feed: {m.posts.toLocaleString("en-IN")} posts, {m.stories} planted stories,
            the rest everyday chatter. The feed is generated from templates, so read these as best-case numbers. The judge&apos;s weights were trained on{" "}
            {calibration.trainedOn.checks.toLocaleString("en-IN")} checks across {calibration.trainedOn.mornings} simulated mornings. On mornings it never saw, its
            probabilities were off by {(calibration.heldOutMornings.ece * 100).toFixed(1)} points on average. On kinds of story it never saw, that rose to{" "}
            {(calibration.heldOutStories.ece * 100).toFixed(0)} points, mostly AI-made images, which no check can see yet.
          </p>
        </section>

        <section id="capabilities" data-hud="05 · CAPABILITIES" className="mx-auto max-w-[1320px] scroll-mt-16 px-6 pb-28 lg:px-10" aria-labelledby="cap-h">
          <h2 id="cap-h" className={`${H2} max-w-[16ch]`}>
            <Words lines={["Built to follow", "a story anywhere."]} />
          </h2>
          <div className="mt-14 grid gap-4 lg:grid-cols-6">
            <ElectricBorder color="#b4ff39" speed={0.6} chaos={0.6} thickness={1.5} borderRadius={16} className="lg:col-span-4 lg:row-span-2">
              <div className="h-full rounded-2xl bg-ink-900 p-7">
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
                    <figure key={src} className="cursor-target m-0 overflow-hidden" data-cursor-label="MATCH">
                      <img src={src} alt="" width={w} height={h} loading="lazy" className="aspect-square w-full scale-110 rounded-lg object-cover ring-1 ring-line" data-parallax="0.06" />
                      <figcaption className="mt-2 flex items-center justify-between text-[13px] text-dim">
                        {label}
                        <span className="font-mono text-[12px] text-acid">same photo</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            </ElectricBorder>

            <div data-rise className="rounded-2xl bg-ink-900 p-7 ring-1 ring-line lg:col-span-2">
              <Languages className="size-5 text-acid" aria-hidden />
              <h3 className="mt-4 font-display text-[20px] font-medium text-text">English and Hindi, one story</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-dim">Matched by meaning, not by shared words.</p>
              <div className="mt-5 space-y-2 text-[14px] leading-snug">
                <p className="rounded-lg bg-void px-3 py-2.5 text-text ring-1 ring-line">{english.text}</p>
                <p lang="hi" className="rounded-lg bg-void px-3 py-2.5 text-text ring-1 ring-line">
                  {hindi.text}
                </p>
              </div>
            </div>

            <div data-rise className="rounded-2xl bg-ink-900 p-7 ring-1 ring-line lg:col-span-2">
              <h3 className="font-display text-[20px] font-medium text-text">Runs in your browser</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-dim">
                Our engine reads the demo feed in a background thread on your machine. No account, and no hosted AI deciding anything: language
                models only reword or transcribe, and only when you ask.
              </p>
            </div>

            <div data-rise className="rounded-2xl p-7 ring-1 ring-inset ring-line lg:col-span-6">
              <h3 className="font-display text-[20px] font-medium text-text">Five agents, one judge</h3>
              <ul className="mt-6 grid gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-2 lg:grid-cols-5">
                {AGENTS.map(({ Icon, name, does }) => (
                  <li key={name} className="cursor-target bg-void p-5" data-cursor-label="AGENT">
                    <Icon className="size-5 text-violet-text" aria-hidden />
                    <p className="mt-3 text-[15px] font-medium text-text">{name}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-dim">{does}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-[13px] text-faint">
                A check that cannot run says &ldquo;Not checked&rdquo; and counts for nothing. The AI-image detector is one of them until its model is trained.
              </p>
            </div>
          </div>
        </section>

        <section data-hud="06 · YOUR TURN" className="relative isolate overflow-hidden border-t border-line" aria-labelledby="end-h">
          <NearView className="absolute inset-0 -z-10">
            <TerminalField className="absolute inset-0 opacity-70" brightness={0.55} />
          </NearView>
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_90%_at_30%_60%,var(--void)_20%,transparent_75%)]" aria-hidden />
          <div className="mx-auto flex min-h-[70svh] max-w-[1320px] flex-col items-start justify-end gap-8 px-6 py-28 lg:flex-row lg:items-end lg:justify-between lg:px-10">
            <h2 id="end-h" className="display-tight max-w-[14ch] text-[clamp(2.75rem,6vw,5.5rem)] font-semibold tracking-[-0.03em] text-text">
              <Decrypt text="See the story behind the posts." speed={24} />
            </h2>
            <Cta href="/case">Open the Case File</Cta>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-3 px-6 py-8 text-[13px] text-faint md:flex-row md:items-center md:justify-between lg:px-10">
          <p>Echelon · Shaastra 2027 × CyberPeace Foundation hackathon prototype</p>
          <p>Every app, place, person and post in the demo is fictional. Photos are public domain.</p>
        </div>
      </footer>
    </LandingFx>
  );
}

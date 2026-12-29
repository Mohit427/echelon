import Link from "next/link";
import type { ReactNode } from "react";
import { Guide } from "@/components/vault/Guide";
import { Vault } from "@/components/vault/Vault";
import { vaultFonts } from "@/components/vault/fonts";
import "@/components/vault/vault.css";
import story from "@/data/vault-story.json";
import verdictEval from "@/data/verdict-eval.json";

/*
 * The landing page: The Vault. One real case from the demo feed, the 72-hour
 * blackout rumour, worked out lock by lock as you scroll. All meaning is in this
 * HTML; the 3D scene behind it (components/vault) shows it.
 *
 * Every number is computed: data/vault-story.json (npm run data:vault) and
 * data/verdict-eval.json (npm run eval:verdicts).
 */

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
const accounts = story.accountAges.length;
const newAccounts = story.accountAges.filter((days) => days < 30).length;
const notRun = story.checksRan.filter((ran) => !ran).length;
const sure = story.verdict.probability > 0.99 ? "Over 99%" : `${Math.round(story.verdict.probability * 100)}%`;
const wrong = verdictEval.wrongWhenDeciding;
const results = verdictEval.rows.map((r) => r.abstained);

/** A headline over the scene. `s` is the scene's place on its timeline when the block is centred. */
function Beat({
  s,
  right,
  narrow,
  className = "",
  children,
}: {
  s: number;
  right?: boolean;
  narrow?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-s={s} className={["v-b", right && "v-right", className].filter(Boolean).join(" ")}>
      <div className={narrow ? "v-narrow" : undefined}>{children}</div>
    </div>
  );
}

/** A question that stays in view while the scene solves it. The answer appears at `at`. */
function Lock({
  s,
  at,
  ask,
  who,
  right,
  tall,
  answer,
  children,
}: {
  s: number;
  at: number;
  ask: string;
  answer: string;
  who?: string;
  right?: boolean;
  tall?: boolean;
  children?: ReactNode;
}) {
  return (
    <div data-s={s} className={["v-b v-lock", right && "v-right", tall && "v-tall"].filter(Boolean).join(" ")}>
      <div>
        <h3>{ask}</h3>
        <p className="v-ans" data-a={at}>
          {answer}
        </p>
        {who && <p className="v-who">{who}</p>}
        {children}
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className={`vault ${vaultFonts}`}>
      <a href="#main" className="v-skip">
        Skip to the content
      </a>
      <Vault results={results} sure={sure} />

      <header>
        <a className="v-name" href="#top">
          Echelon
        </a>
        <nav className="contents" aria-label="Main">
          <a className="v-in" href="#story">
            The story
          </a>
          <a className="v-in" href="#agents">
            The five agents
          </a>
          <a className="v-in" href="#results">
            Results
          </a>
          <Link className="v-btn" href="/war-room">
            Start watching
          </Link>
        </nav>
      </header>

      <Guide />

      <main id="main" tabIndex={-1}>
        <section id="top">
          <Beat s={0}>
            <h1>Other tools check posts. Echelon tracks stories.</h1>
            <p className="v-lead">Follow a lie to its source. Check it once.</p>
            <div className="v-acts">
              <Link className="v-btn" href="/war-room">
                Start watching
              </Link>
              <Link className="v-txt" href="/attack">
                Attack the city
              </Link>
            </div>
          </Beat>
        </section>

        <section id="story">
          <Beat s={1}>
            <h2>Tonight, the whole city goes dark.</h2>
            <p className="v-lead">That’s what every phone in Velmora says.</p>
          </Beat>
          <div data-s={2} className="v-b" aria-hidden="true" />
          <Lock s={5} at={5.3} right tall ask="Four different posts?" answer="No. One story, reworded and translated." />
          <Beat s={7} right narrow>
            <h2>Everyone forwards it. Who checks?</h2>
          </Beat>
        </section>

        <section id="agents">
          <Beat s={8}>
            <h2>Five agents, one judge.</h2>
          </Beat>
          <Lock s={9} at={9.08} ask="Was the picture edited?" answer="No. Every copy is the same card." who="Media Forensics" />
          <Lock s={10} at={10.08} ask="Has it been seen before?" answer="No match in the archive. The picture can’t settle it." who="Provenance" />
          <Lock s={11} at={11.08} ask="So is it true?" answer="No. The power company planned two hours, in one ward." who="Claim Check" />
          <Lock
            s={12}
            at={12.08}
            ask="Who is spreading it?"
            answer={`${accounts} accounts. ${newAccounts} are less than a month old.`}
            who="Source Reputation"
          />
          <Lock s={13} at={13.08} ask="Are they acting alone?" answer="No. They post in waves, within minutes of each other." who="Coordination" />
          <Lock
            s={14}
            at={14.14}
            ask="How sure is the judge?"
            answer={`${sure}. ${WORDS[notRun] ?? notRun} checks didn’t run, so they count for nothing.`}
            who="The judge"
          />
        </section>

        <section id="verdict">
          <Beat s={15} right>
            <h2>There was no blackout.</h2>
            <p className="v-lead">One coordinated group pushed the story. Echelon flagged it {story.flaggedMin} minutes in.</p>
          </Beat>
          <div data-s={16} className="v-b v-gap" aria-hidden="true" />
        </section>

        <section id="inside">
          <Lock
            s={17}
            at={17.12}
            ask="Where did it start?"
            answer={`${story.parents.length} versions, all traced back to one first post.`}
            who="The family tree"
          />
          <Lock s={18} at={18.2} right ask={`Check all ${story.posts} posts?`} answer="No. Check it once, and every copy gets the verdict." />
          <Lock
            s={20}
            at={20}
            right
            ask="Where does it run?"
            answer="In your browser, with no account. What you give it to check, words included, is sent to Google and Sightengine."
          />
        </section>

        <section id="results">
          <Lock
            s={21}
            at={21}
            ask="How often is it right?"
            answer={`${verdictEval.correct} of ${verdictEval.total} stories, and ${wrong === 0 ? "none" : wrong} wrong. It held back on the other ${verdictEval.abstained}.`}
          >
          </Lock>
        </section>

        <section id="city">
          <Beat s={23} className="v-far">
            <h2>The lights never went out.</h2>
            <div className="v-acts">
              <Link className="v-btn" href="/city">
                Open Live city
              </Link>
            </div>
          </Beat>
        </section>

        <section id="end">
          <Beat s={24}>
            <h2>See the story behind the posts.</h2>
            <div className="v-acts">
              <Link className="v-btn" href="/case">
                Open the Case File
              </Link>
            </div>
            <footer>
              <nav aria-label="The tabs">
                <Link href="/war-room">Briefing</Link>
                <Link href="/case">Case File</Link>
                <Link href="/mutate">Try to fool it</Link>
                <Link href="/city">Live city</Link>
                <Link href="/attack">Attack the city</Link>
              </nav>
              <p>Echelon · Shaastra 2027 × CyberPeace Foundation hackathon prototype</p>
              <p>Every app, place, person and post in the demo is fictional.</p>
            </footer>
          </Beat>
        </section>
      </main>
    </div>
  );
}

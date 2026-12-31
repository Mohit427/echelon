"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LIES } from "@/engine/attack/lies";
import { getEngine } from "@/lib/engineClient";
import { useBootWarRoom, useWarRoom } from "@/lib/warRoom";
import type { AttackInput } from "@/workers/protocol";

/** Runs the attack through the engine, once the engine has read the morning. */
async function check(input: AttackInput) {
  if (useWarRoom.getState().phase !== "ready")
    await new Promise<void>((resolve, reject) => {
      const look = () => {
        const { phase, error } = useWarRoom.getState();
        if (phase !== "ready" && phase !== "error") return;
        off();
        if (phase === "ready") resolve();
        else reject(new Error(error ?? "The engine could not start"));
      };
      const off = useWarRoom.subscribe(look);
      look();
    });
  return getEngine().attack(input);
}

/**
 * The page's panels. The scene (scene.js) shows, hides and fills them by their data-el names, so React
 * renders them once and leaves them alone.
 */
export function Attack() {
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useBootWarRoom();

  useEffect(() => {
    const el = host.current!;
    let gone = false;
    let unmount: (() => void) | undefined;
    // Wait a frame so the words paint before the scene's code loads.
    const raf = requestAnimationFrame(async () => {
      try {
        const { mountAttack } = await import("./scene");
        if (gone) return;
        const css = getComputedStyle(root.current!);
        unmount = mountAttack({
          root: root.current!,
          host: el,
          face: css.getPropertyValue("--font-vault").trim(),
          hindi: css.getPropertyValue("--font-vault-hindi").trim(),
          check,
          onReady: () => el.setAttribute("data-ready", ""),
        });
      } catch (error) {
        console.warn("The 3D city could not start.", error);
        el.replaceChildren();
        if (!gone) setFailed(true);
      }
    });
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      unmount?.();
      el.removeAttribute("data-ready");
    };
  }, []);

  return (
    <div ref={root} className="contents">
      <div ref={host} aria-hidden="true" />
      {failed && <p className="atk-fail">This page needs 3D graphics, which this browser has turned off.</p>}
      <form className="col" data-el="compose">
        <h1>Attack the city.</h1>
        <label className="t" htmlFor="attack-lie">
          <span className="under">
            <span>Write a lie</span>
            <button className="txt" type="button" data-el="another">
              Suggest another
            </button>
          </span>
          <textarea data-el="lie" id="attack-lie" maxLength={90} spellCheck={false} defaultValue={LIES[0].text} />
        </label>
        <fieldset>
          <legend>Add a picture</legend>
          <div className="seg">
            <label>
              <input type="radio" name="pic" value="none" />
              <span>None</span>
            </label>
            <label>
              <input type="radio" name="pic" value="old" defaultChecked />
              <span>Old photo</span>
            </label>
            <label>
              <input type="radio" name="pic" value="edited" />
              <span>Edited photo</span>
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Who spreads it?</legend>
          <div className="seg">
            <label>
              <input type="radio" name="who" value="one" />
              <span>One person</span>
            </label>
            <label>
              <input type="radio" name="who" value="swarm" defaultChecked />
              <span>Fake accounts</span>
            </label>
            <label>
              <input type="radio" name="who" value="official" />
              <span>Hacked official</span>
            </label>
          </div>
        </fieldset>
        <p className="where" data-el="where"></p>
        <div className="acts">
          <button className="go" data-el="launch">
            Launch
          </button>
          <button className="txt" data-el="watch" type="button">
            Watch it run
          </button>
        </div>
      </form>

      <div className="col" data-el="ask" inert aria-live="polite">
        <h3></h3>
        <p></p>
        <small></small>
        <button className="txt" data-el="auto" type="button" hidden>
          Turn it for me
        </button>
      </div>
      <div className="col" data-el="push" inert>
        <h3>Push it further.</h3>
        <p data-el="left" aria-live="polite"></p>
        <p>Every push reaches more people, and gives Echelon another clue.</p>
        <div className="acts">
          <button className="txt" data-el="ur" type="button">
            Add “URGENT!!”
          </button>
          <button className="txt" data-el="hi" type="button">
            Translate to Hindi
          </button>
        </div>
        <div className="acts">
          <button className="go" data-el="ready" type="button">
            Let Echelon hunt
          </button>
        </div>
      </div>
      <div className="col" data-el="shoot" inert>
        <h3>First post found.</h3>
        <div className="acts">
          <button className="go" data-el="shootB" type="button">
            Fire
          </button>
        </div>
      </div>
      <div className="col" data-el="end" inert>
        <h2 tabIndex={-1}></h2>
        <p></p>
        <p data-el="trace" aria-live="polite"></p>
        <div className="acts">
          <button className="go" data-el="again" type="button">
            Attack again
          </button>
          <Link className="txt" href="/case">
            Open the Case File
          </Link>
        </div>
      </div>
      <div className="col" data-el="hud" inert>
        <div>
          <b data-el="min">0</b>minutes
        </div>
        <div>
          <b data-el="ppl">0</b>people reached
        </div>
        <button className="txt" data-el="skip" type="button">
          Skip
        </button>
      </div>
    </div>
  );
}

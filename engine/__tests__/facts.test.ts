import { describe, expect, it } from "vitest";
import { coordinationScore } from "../coordination/score";
import { officialDenial, contradiction, contentStems } from "../claims/contradiction";
import { factChange, readFacts } from "../claims/facts";
import { readScam } from "../claims/scam";
import type { Account } from "../contracts";
import type { EnginePost } from "../narratives/features";
import { ep } from "./helpers";

/** Wording and places here are the tests' own; none comes from a feed Echelon is scored on. */
const FIRE = "Norvale Fire Brigade: two workers hurt in a blaze at Tannery Row warehouse. Everyone is out.";
const ROAD = "Norvale Transport: Heron Bridge closed on 4 March from 9 pm to 6 am for painting.";

describe("changed facts", () => {
  it.each([
    ["a toll many times larger", "45 workers killed in blaze at Tannery Row warehouse, they are hiding it", FIRE, "people", true],
    ["a toll a little larger may be an update", "three workers hurt in the blaze at Tannery Row warehouse", FIRE, "people", false],
    ["hurt became dead", "workers dead in a blaze at Tannery Row warehouse", FIRE, "outcome", false],
    ["another date", "Heron Bridge closed on 14 March from 9 pm to 6 am for painting", ROAD, "date", true],
    ["a day stretched to a fortnight", "Heron Bridge closed 4 to 18 March for painting, says Norvale Transport", ROAD, "date", true],
    ["another hour", "Heron Bridge closed on 4 March from 5 pm to 6 am for painting", ROAD, "clock", true],
    ["another place", "Swan Bridge closed on 4 March from 9 pm to 6 am for painting", ROAD, "place", false],
    ["Hindi digits and names of months", "हेरॉन पुल 14 मार्च को रंगाई के लिए बंद रहेगा", "हेरॉन पुल 4 मार्च को रंगाई के लिए बंद रहेगा", "date", false],
  ])("%s", (_n, post, report, kind, clear) => {
    const c = factChange(post, [report], true);
    expect(c?.kind).toBe(kind);
    if (/[a-z]/.test(post)) expect(c?.clear).toBe(clear);
  });

  it.each([
    ["the same facts in other words", "Blaze at Tannery Row warehouse, 2 workers hurt but everyone is out", FIRE],
    ["fewer facts", "Heron Bridge closed on 4 March for painting", ROAD],
    ["naming the source", "Bridge painting on 4 March from 9 pm to 6 am, closed, says Norvale Transport", ROAD],
    ["a detail of one's own", "Stuck near Heron Bridge since 7 pm, 40 cars ahead of me", ROAD],
    ["another story", "Norvale Rovers beat Eastmere 3 nil at Heron Park", ROAD],
    ["a figure the authority itself raised", "5 workers hurt in blaze at Tannery Row warehouse", FIRE],
  ])("no change: %s", (n, post, report) => {
    const reports = n.startsWith("a figure") ? [report, "Norvale Fire Brigade: update, five workers hurt in the Tannery Row warehouse blaze."] : [report];
    expect(factChange(post, reports, true)).toBeNull();
  });

  it("never treats an unverified first post as settled", () => {
    expect(factChange("45 workers killed in blaze at Tannery Row warehouse", ["two workers hurt in a blaze at Tannery Row warehouse"], false)?.clear).toBe(false);
  });

  it("does not read web addresses as numbers", () => {
    expect(readFacts("Details at city24.example/7").amount.size).toBe(0);
  });
});

describe("known scams", () => {
  it.each([
    ["Lucky draw! You won a scooter. Pay Rs 250 processing fee today only", "advance_fee"],
    ["Your power will be disconnected tonight. Update KYC on this link now", "credentials"],
    ["Garlic juice cures diabetes in seven days, no need for medicine", "miracle_cure"],
  ])("%s", (t, kind) => expect(readScam(t)?.kind).toBe(kind));
  it.each([
    "Railway recruitment opens Monday. Application fee Rs 500, exam in May.",
    "Beware: anyone asking you to pay a Rs 250 processing fee for a lucky draw prize today only is a scammer",
    "Drink plenty of water while you recover from dengue and see a doctor",
    "The bank branch on Mill Road will be closed on Friday. Use your card at any ATM.",
    "Garlic tea is lovely in winter",
  ])("leaves alone: %s", (t) => expect(readScam(t)).toBeNull());
});

describe("Hindi denials", () => {
  it("keeps Hindi words whole", () => expect([...contentStems("नगर निगम का नोटिस")]).toContain("निगम"));
  it.each(["नगर निगम ने ऐसा कोई आदेश जारी नहीं किया है", "यह दावा निराधार है", "पानी सुरक्षित है", "Yeh khabar jhooti hai"])("%s", (t) => expect(officialDenial(t)).not.toBeNull());
  it("does not take a complaint for a denial", () => expect(officialDenial("दुकानें तोड़ देंगे, कोई नोटिस नहीं!")).toBeNull());
  const st = (postId: string, text: string, x = 1) => ({ postId, text, embedding: Float32Array.from([x, Math.sqrt(1 - x * x)]) });
  it("matches a Hindi denial to its claim, and not by the speaker's name alone", () => {
    const denial = { ...st("o", "नगर निगम: पुल गिरने की खबर झूठी है। यातायात सामान्य है।"), handle: "nigam" };
    expect(contradiction([st("c", "नदी वाला पुल गिरने से रास्ता जाम, सबको बताओ")], [denial])?.kind).toBe("refuted");
    expect(contradiction([st("c", "नगर निगम सोमवार से टैक्स बढ़ाएगा")], [denial])).toBeNull();
  });
  it("matches across languages only inside one story", () => {
    const denial = { ...st("o", "पुल गिरने की खबर झूठी है"), handle: "nigam" };
    const claim = [st("c", "The river bridge has collapsed, avoid the area", 0.9)];
    expect(contradiction(claim, [denial])).toBeNull();
    expect(contradiction(claim, [denial], new Set(), new Set(["o"]))?.kind).toBe("refuted");
  });
});

describe("a copy in another script", () => {
  const report = ["Harbour Office: ferry stops on 4 March for repairs, one day only."];
  it("is compared by its date, and never on its own clear", () => expect(factChange("फेरी 4 से 20 मार्च तक बंद", report, true)).toMatchObject({ kind: "date", clear: false }));
  it("says nothing when the date is the same or missing", () => {
    expect(factChange("फेरी 4 मार्च को बंद", report, true)).toBeNull();
    expect(factChange("फेरी बंद है, सबको बताओ", report, true)).toBeNull();
  });
});

describe("a campaign needs a second sign", () => {
  const T = Date.parse("2026-12-07T00:30:00Z");
  const burst = (ageDays: (i: number) => number) => {
    const accounts = new Map<string, Account>();
    const posts: EnginePost[] = Array.from({ length: 9 }, (_, i) => {
      const p = ep({ text: "What a goal, Norvale are through to the final!", axis: 1, minute: 0, id: `b${i}` });
      p.t += i * 20_000;
      p.post.createdAt = new Date(p.t).toISOString();
      p.post.authorId = `a${i}`;
      accounts.set(`a${i}`, { id: `a${i}`, platform: "chirp", handle: `h${i}`, displayName: `h${i}`, createdAt: new Date(T - ageDays(i) * 86_400_000).toISOString(), followers: 10, postsTotal: 0, verified: false, bio: "" });
      return p;
    });
    return coordinationScore(posts, accounts, T);
  };
  it("old accounts posting one event at once have none", () => {
    const r = burst((i) => 400 + i * 97);
    expect(r.score).toBeGreaterThan(0.5);
    expect(r.secondSign).toBeNull();
  });
  it("accounts made in one week have one", () => expect(burst((i) => 5 + (i % 4)).secondSign).toMatch(/same week/));
});

/**
 * Names read from the words themselves, for feeds about places the gazetteer has never heard
 * of (any feed but our own seed). A name is a run of capitalised words ("Fenmoor Bay",
 * "Marrowick Water Trust") or one capitalised word inside a sentence ("... in Marrowick").
 * Words that start a sentence, shouting in capitals, and common capitalised words (days,
 * months, "Breaking", "Official") are not names. Devanagari has no capitals, so Hindi posts
 * get names only from the gazetteer; their meaning vector still places them.
 */

const NOT_NAMES = new Set(
  (
    "i a an the this that these those it its is are was were be been am do did does has have had will would can could should may might must shall " +
    "and or but if so because then than when where what who why how which while after before since until about above below from into onto upon with without " +
    "at by for in of on to up down out over under again just also only very not no yes ok okay please thanks thank hi hello hey dear " +
    "my your our their his her we you they he she me us them mine yours ours " +
    "breaking urgent alert update official notice news live watch video photo pic look see listen forward forwarded share fwd fyi rt pls " +
    "today tonight tomorrow yesterday morning evening night now soon " +
    "monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun " +
    "january february march april june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec " +
    "dr prof mr mrs ms sir madam st " +
    "god lol omg wow anyone everyone someone nobody all every each some many any more most other another such same own " +
    "boil caught leaked confirmed shameful disgusting finally anybody wait wish happy pray stay keep stop avoid tree tram " +
    // Common words that open a sentence and are not names.
    "even saw went heard met visited called told says said got made new big giant huge free best lovely clip doctor voice screenshot " +
    "boats flood just really still already never always maybe here there went came took sorry careful plan stock rise how did"
  ).split(/\s+/),
);

/** Connectors that may sit inside a name: "Bank of Marrowick", "Isle of Fenmoor". */
const JOINERS = new Set(["of", "de", "da", "del", "and", "&"]);

const isCap = (w: string) => /^[A-Z][a-zA-Z'’.-]*$/.test(w) && !/^[A-Z]{2,}$/.test(w.replace(/['’.-]/g, ""));
const clean = (w: string) => w.replace(/['’]s$/i, "").replace(/[.'’-]+$/, "");

export function nameSpans(text: string): string[] {
  const out = new Set<string>();
  // Sentences: split on . ! ? : and line breaks, so each sentence's first word can be told apart.
  for (const sentence of text.split(/[.!?:;\n]+|\s[-–—]\s/)) {
    // A comma ends a name ("at Lantern Market, Marrowick Harbour Authority" is two).
    sentence.split(/[,()]/).forEach((clause, ci) => {
      const words = clause.split(/[\s()"“”[\]/]+/).filter(Boolean);
      let run: string[] = [];
      let runStart = 0;
      const flush = () => {
        // Trailing joiners and leading or trailing non-names fall off the run.
        while (run.length && JOINERS.has(run[run.length - 1].toLowerCase())) run.pop();
        while (run.length && NOT_NAMES.has(clean(run[0]).toLowerCase())) {
          run.shift();
          runStart++;
        }
        while (run.length && NOT_NAMES.has(clean(run[run.length - 1]).toLowerCase())) run.pop();
        const ws = run.map(clean).filter(Boolean);
        // One word that opens the sentence is just a capitalised first word.
        if (ws.length >= 2 || (ws.length === 1 && (runStart > 0 || ci > 0) && ws[0].length > 2)) out.add(ws.join(" "));
        run = [];
      };
      words.forEach((raw, i) => {
        const w = raw.replace(/^[^A-Za-z]+/, "");
        if (w && isCap(w) && !/n['’]t$/i.test(w)) {
          if (!run.length) runStart = i;
          run.push(w);
        } else if (run.length === 1 && JOINERS.has(w.toLowerCase()) && i + 1 < words.length && isCap(words[i + 1].replace(/^[^A-Za-z]+/, ""))) run.push(w.toLowerCase());
        else flush();
      });
      flush();
    });
  }
  return [...out];
}

/** Entity ids for the names in a text: `name:` plus the lower-case name, hyphenated. */
export function autoEntities(text: string): string[] {
  return nameSpans(text).map((n) => `name:${n.toLowerCase().replace(/\s+/g, "-")}`);
}

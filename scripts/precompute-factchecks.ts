/**
 * Embeds the simulation's fact-check archive with the same model and settings as
 * the seed feed, and links each article's entities, into public/data/factchecks.json.
 */
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "@huggingface/transformers";
import { EntityLinker } from "../engine/narratives/entities";
import { FACT_CHECKS } from "../simulator/factchecks";
import { GAZETTEER } from "../simulator/world";
import { ROOT } from "./lib/load";

const EMBED_MODEL = "Xenova/multilingual-e5-small";

async function main() {
  const extractor = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  const linker = new EntityLinker(GAZETTEER);
  const out = await extractor(FACT_CHECKS.map((f) => "query: " + f.claim), { pooling: "mean", normalize: true });
  const dim = out.dims[1];
  const data = out.data as Float32Array;
  const records = FACT_CHECKS.map((f, i) => ({
    ...f,
    entities: linker.link(f.claim + " " + f.summary),
    embedding: Array.from(data.slice(i * dim, (i + 1) * dim), (x) => Math.round(x * 1e4) / 1e4),
  }));
  fs.writeFileSync(path.join(ROOT, "public/data/factchecks.json"), JSON.stringify({ model: EMBED_MODEL, dim, records }));
  console.log(`factchecks: ${records.length} records, ${dim}-d`);
}
main();

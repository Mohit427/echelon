// Run with `npx tsx scripts/build-test-vectors.ts`: meaning vectors of the two sample CSVs, so the clustering test runs without the model.
import fs from "node:fs";
import { pipeline } from "@huggingface/transformers";
import { parseBatch } from "../lib/batch";
import { quantizeInt8 } from "../engine/util/quant";
async function main() {
  const ex = await pipeline("feature-extraction", "Xenova/multilingual-e5-small", { dtype: "q8" });
  const texts: string[] = [];
  for (const f of ["coordinated-campaign.csv", "genuine-news.csv"])
    for (const r of parseBatch(fs.readFileSync("public/samples/" + f, "utf8"), f).rows) if (!texts.includes(r.text)) texts.push(r.text);
  const flat = new Float32Array(texts.length * 384);
  for (const [i, t] of texts.entries()) flat.set((await ex("query: " + t, { pooling: "mean", normalize: true })).data as Float32Array, i * 384);
  const { data, scale } = quantizeInt8(flat);
  fs.writeFileSync("engine/__tests__/fixtures/sample-vectors.json", JSON.stringify({ model: "Xenova/multilingual-e5-small (q8), query: prefix", dim: 384, scale, texts, data: Buffer.from(data.buffer).toString("base64") }));
  console.log(texts.length, scale);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

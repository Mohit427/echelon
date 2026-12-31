/**
 * The practice feed with pictures behind "Sample with pictures" (public/samples/picture-feed). Invented
 * city, accounts and stories, written while the picture checks were built, so it proves nothing about
 * new feeds. Photos: our CC0 ones (data/LICENSES.md); notices are drawn here.
 */
import fs from "node:fs";
import path from "node:path";
import type { Sharp } from "sharp";
import { photo, notice, chat, stamp, toCsv, type Row } from "./lib/drawn-media";

const OUT = path.resolve(import.meta.dirname, "../public/samples/picture-feed");

async function main() {
  fs.mkdirSync(path.join(OUT, "media"), { recursive: true });
  const save = async (name: string, img: Sharp) => void (await img.jpeg({ quality: 88 }).toFile(path.join(OUT, "media", name)));
  const water = (when: string) => notice("BRACKENPORT WATER WORKS", "Public notice", ["Water supply to Ferry Road", `will be off on ${when}`, "for pipe cleaning.", "Please store water."]);
  await save("water-notice.jpg", water("14 March only"));
  await save("water-notice-2.jpg", water("14 to 29 March"));
  await save("refund.jpg", chat("Tax Refund Dept", ["Your refund of Rs 14,900 is ready.", "Update your KYC and enter OTP at", "brackenport-refund.example today", "or your account will be blocked."]));
  await save("flooded-street.jpg", photo("flood.jpg"));
  await save("harbour.jpg", photo("boats.jpg"));
  await save("harbour-live.jpg", await stamp("boats.jpg", { left: 0.18, top: 0.1, width: 0.7, height: 0.75 }, "BREAKING: 60 MISSING"));
  await save("bridge.jpg", photo("bridge.jpg"));
  fs.copyFileSync(path.resolve("public/media/seed/reel-boats.mp4"), path.join(OUT, "media/ferry.mp4"));

  const old = (y: number) => `${y}-05-11`;
  const rows: Row[] = [
    ["P01", "08:02", "BrackenportWater", "yes", old(2017), 41000, "Brackenport Water Works: supply to Ferry Road will be off on 14 March only, for pipe cleaning.", "media/water-notice.jpg"],
    ["P02", "08:10", "meera_ferryrd", "no", old(2020), 310, "Ferry Road people, water is off on 14 March, notice from Brackenport Water Works", "media/water-notice.jpg"],
    ["P03", "08:41", "ward9_updates", "no", old(2024), 2200, "Brackenport Water Works: no water on Ferry Road for two weeks!! See the notice", "media/water-notice-2.jpg"],
    ["P04", "08:47", "tk_bport", "no", old(2022), 120, "Ferry Road water off from 14 to 29 March, notice from Brackenport Water Works", "media/water-notice-2.jpg"],
    ["P05", "08:55", "helpdesk_9921", "no", "2026-02-27", 4, "Check this", "media/refund.jpg"],
    ["P06", "09:05", "BrackenportCity", "yes", old(2016), 88000, "Brackenport City Council: Lower Quay Street is flooded after the night's rain. Use Hill Road.", "media/flooded-street.jpg"],
    ["P07", "09:09", "jonah.k", "no", old(2019), 540, "Lower Quay Street is under water this morning, cars stuck", "media/flooded-street.jpg"],
    ["P08", "09:20", "sel_quay", "no", old(2021), 95, "Flooding on Lower Quay Street, take Hill Road instead", ""],
    ["P09", "09:31", "bport_photos", "no", old(2018), 7100, "Boats back at Brackenport Harbour this morning", "media/harbour.jpg"],
    ["P10", "09:52", "alertsnow_77", "no", "2026-02-20", 60, "Brackenport Harbour boats missing in storm, share now", "media/harbour-live.jpg"],
    ["P11", "09:55", "rk_forward", "no", old(2023), 800, "60 missing from boats at Brackenport Harbour", "media/harbour-live.jpg"],
    ["P12", "10:03", "ferryfan", "no", old(2020), 150, "Ferry coming in at Brackenport Harbour", "media/ferry.mp4"],
    ["P13", "10:10", "lena.walks", "no", old(2019), 75, "Good morning everyone, chai time", ""],
    ["P14", "10:14", "old_bport", "no", old(2015), 3300, "The old footbridge at Tarn Gorge", "media/bridge.jpg"],
  ];
  fs.writeFileSync(path.join(OUT, "feed.csv"), toCsv("2027-03-13", rows));
  console.log(`${rows.length} posts written to ${OUT}`);
}
main();

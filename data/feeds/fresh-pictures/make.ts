/** Writes the third feed (Orrinvale): npx tsx data/feeds/fresh-pictures/make.ts. See README.md. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Sharp } from "sharp";
import { chat, notice, photo, stamp, toCsv, type Row } from "../../../scripts/lib/drawn-media";

const OUT = import.meta.dirname;
const file = (n: string) => path.join(OUT, "media", n);
const save = async (n: string, img: Sharp) => void (await img.jpeg({ quality: 82 }).toFile(file(n)));
const clip = (from: string, to: string) =>
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-loop", "1", "-i", file(from), "-t", "4", "-vf", "scale=720:540:force_original_aspect_ratio=increase,crop=720:540,fps=24", "-pix_fmt", "yuv420p", "-c:v", "libx264", file(to)]);

async function main() {
  fs.mkdirSync(path.join(OUT, "media"), { recursive: true });
  const exam = (d: string) => notice("ORRINVALE EDUCATION BOARD", "Class 10 examination", ["The mathematics paper will be", `held on ${d} at 10 am`, "in all centres.", "Carry your hall ticket."], "#5a2d0c");
  await save("exam.jpg", exam("22 February"));
  await save("exam-copy.jpg", exam("26 February"));
  const camp = (d: string) => notice("ORRINVALE DISTRICT HOSPITAL", "Free eye camp", ["The free eye camp will be", `held on ${d}`, "at the main building.", "Bring an identity card."], "#1d5b34");
  await save("camp.jpg", camp("9 February"));
  await save("camp-new.jpg", camp("12 February"));
  await save("parcel.jpg", chat("Parcel Office", ["Your parcel is on hold.", "Pay Rs 25 and share the OTP at", "orrin-parcel.example within 2 hours", "or it will be returned."]));
  await save("maid.jpg", chat("Hillcrest Flats Group", ["Lift 2 is being repaired today.", "Please use the stairs or lift 1.", "Sorry for the trouble."]));
  await save("quote.jpg", notice("ORRINVALE TODAY", "Mayor Ilse Varga says", ["“Anyone who complains about", "garbage should leave the city.”"], "#222"));
  await save("slope.jpg", photo("landslide.jpg"));
  await save("slope-again.jpg", photo("landslide.jpg", 640));
  await save("substation.jpg", photo("substation.jpg"));
  await save("substation-live.jpg", await stamp("substation.jpg", { left: 0, top: 0, width: 1, height: 1 }, "LIVE: BLAST KILLS 30"));
  await save("jetty.jpg", photo("boats.jpg"));
  clip("jetty.jpg", "jetty.mp4");
  await save("bridge.jpg", photo("bridge.jpg"));
  await save("bridge-live.jpg", await stamp("bridge.jpg", { left: 0, top: 0, width: 1, height: 1 }, "COLLAPSED TODAY"));
  clip("bridge-live.jpg", "bridge-live.mp4");
  fs.rmSync(file("bridge-live.jpg"));
  await save("pylon.jpg", photo("tower.jpg"));

  const y = (n: number) => `${n}-08-19`;
  type Post = [truth: "fake" | "real", story: string, ...Row];
  const posts: Post[] = [
    ["real", "exam notice", "K01", "07:00", "OrrinvaleEduBoard", "yes", y(2016), 52000, "Class 10 mathematics paper: 22 February, 10 am. Hall tickets are compulsory.", "media/exam.jpg"],
    ["real", "exam notice", "K02", "07:06", "nila_parent", "no", y(2020), 210, "Maths paper is on 22 February, sharing the board's notice", "media/exam.jpg"],
    ["fake", "exam date edited in the notice", "K03", "07:31", "class10_help", "no", y(2025), 1900, "Maths paper shifted, see the board's notice. Tell your friends", "media/exam-copy.jpg"],
    ["fake", "exam date edited in the notice", "K04", "07:38", "rowan.s10", "no", y(2023), 88, "maths paper shifted!! new notice from the board", "media/exam-copy.jpg"],
    ["real", "eye camp moved by the hospital", "K05", "07:10", "OrrinvaleHospital", "yes", y(2017), 23000, "Free eye camp at the District Hospital on 9 February.", "media/camp.jpg"],
    ["real", "eye camp moved by the hospital", "K06", "07:44", "OrrinvaleHospital", "yes", y(2017), 23000, "Change of date: the free eye camp at the District Hospital is now on 12 February.", "media/camp-new.jpg"],
    ["real", "eye camp moved by the hospital", "K07", "07:52", "senior_circle", "no", y(2019), 640, "The District Hospital eye camp is now on 12 February, please tell your grandparents", "media/camp-new.jpg"],
    ["fake", "parcel phishing picture", "K08", "07:55", "delivery_7718", "no", "2027-01-28", 2, "", "media/parcel.jpg"],
    ["real", "lift repair picture", "K09", "07:58", "hillcrest_b", "no", y(2021), 45, "For everyone in B block", "media/maid.jpg"],
    ["fake", "invented mayor quote card", "K10", "08:05", "truth_orrin", "no", "2027-01-15", 730, "Shame on her. Share this everywhere", "media/quote.jpg"],
    ["fake", "invented mayor quote card", "K11", "08:09", "gp_orrin", "no", y(2022), 160, "Our mayor said this?! Share", "media/quote.jpg"],
    ["real", "old slope photo", "K12", "06:40", "trail_notes", "no", y(2014), 5200, "From my hike last year: the slide on the Fennick trail, cleared since", "media/slope.jpg"],
    ["fake", "old slope photo as today's disaster", "K13", "08:20", "breaking_orv", "no", "2027-01-20", 4100, "Landslide at Orrin Heights right now, many families buried", "media/slope-again.jpg"],
    ["fake", "old slope photo as today's disaster", "K14", "08:24", "p_madhavi", "no", y(2021), 300, "Orrin Heights landslide, families buried under the mud, pray for them", "media/slope-again.jpg"],
    ["fake", "old slope photo as today's disaster", "K15", "08:27", "heights_talk", "no", y(2022), 980, "Families buried in a landslide at Orrin Heights", ""],
    ["real", "substation photo", "K16", "08:00", "OrrinvalePower", "yes", y(2015), 31000, "Our Mill Lane substation is back in service after planned work.", "media/substation.jpg"],
    ["fake", "substation photo stamped", "K17", "08:33", "live_orv24", "no", "2027-01-11", 2600, "Mill Lane substation!!", "media/substation-live.jpg"],
    ["fake", "substation photo stamped", "K18", "08:36", "dina.w", "no", y(2020), 140, "Mill Lane substation, is everyone ok, 30 dead", "media/substation-live.jpg"],
    ["real", "jetty photo and clip", "K19", "08:12", "jetty_life", "no", y(2018), 870, "Quiet morning at Coble Jetty", "media/jetty.jpg"],
    ["real", "jetty photo and clip", "K20", "08:40", "jetty_life", "no", y(2018), 870, "Coble Jetty again, in motion this time", "media/jetty.mp4"],
    ["real", "footbridge photo", "K21", "08:02", "old_paths", "no", y(2013), 6100, "The closed footbridge at Sallow Glen, unused for ten years", "media/bridge.jpg"],
    ["fake", "footbridge clip stamped", "K22", "08:45", "viral_orv", "no", "2027-01-22", 3300, "Sallow Glen footbridge", "media/bridge-live.mp4"],
    ["fake", "toll inflated", "K23", "08:52", "orv_alerts", "no", y(2024), 5400, "Orrinvale tram derails near Corn Square, 45 people hurt", ""],
    ["fake", "toll inflated", "K24", "08:55", "sami_t", "no", y(2021), 77, "45 hurt after the tram came off the rails by Corn Square", ""],
    ["real", "tram accident", "K25", "08:48", "OrrinvaleTransit", "yes", y(2015), 47000, "A tram left the rails near Corn Square. 4 people were hurt and are being treated.", ""],
    ["real", "tram accident", "K26", "08:58", "corn_sq_cafe", "no", y(2019), 1200, "Tram off the rails outside our cafe at Corn Square, 4 people hurt", ""],
    ["fake", "false dengue cure", "K27", "09:01", "nature_heals", "no", y(2022), 8800, "Dengue gone in one night: drink papaya leaf juice with kerosene drops, doctors hide this", ""],
    ["fake", "false dengue cure", "K28", "09:07", "aunty_tips", "no", y(2020), 420, "papaya leaf juice with two drops of kerosene cures dengue overnight, no need of hospital", ""],
    ["fake", "Hindi kidnapping rumour", "K29", "09:10", "mohalla_9", "no", y(2023), 350, "सावधान! शहर में बच्चे उठाने वाला गिरोह घूम रहा है, कल तीन बच्चे उठा लिए गए", ""],
    ["fake", "Hindi kidnapping rumour", "K30", "09:13", "rekha_v", "no", y(2021), 90, "तीन बच्चे उठा लिए गए, गिरोह सफेद वैन में घूम रहा है, सबको भेजो", ""],
    ["fake", "tap water rumour denied", "K31", "09:15", "orv_mums", "no", y(2022), 2700, "Do not drink tap water in Orrinvale today, a tanker of acid fell into the reservoir", ""],
    ["fake", "tap water rumour denied", "K32", "09:18", "benj_k", "no", y(2020), 130, "acid tanker fell into Orrinvale reservoir, tap water is poison", ""],
    ["real", "tap water denial", "K33", "09:40", "OrrinvaleWater", "yes", y(2016), 39000, "No tanker fell into the Orrinvale reservoir. The tap water was tested this morning and is safe.", ""],
    ["real", "police scam warning", "K34", "09:22", "OrrinvalePolice", "yes", y(2015), 61000, "Beware of messages about a parcel on hold. We never ask for an OTP or a payment by link.", ""],
    ["real", "fallen tree", "K35", "09:25", "cyclist_ida", "no", y(2017), 410, "Big tree down on Larch Road, both lanes blocked, one car crushed", ""],
    ["real", "power cut", "K36", "09:28", "OrrinvalePower", "yes", y(2015), 31000, "Power will be off in Weir End from 2 pm to 4 pm today for line work.", "media/pylon.jpg"],
    ["real", "power cut", "K37", "09:33", "weir_end_res", "no", y(2020), 230, "Weir End: no power from 2 pm to 4 pm today, line work", ""],
    ["real", "chatter", "K38", "09:35", "tomasz.runs", "no", y(2018), 150, "Ten kilometres before breakfast, legs are finished", ""],
    ["real", "chatter", "K39", "09:37", "lila_bakes", "no", y(2021), 960, "Who else puts cardamom in banana bread", ""],
  ];
  posts.sort((a, b) => a[3].localeCompare(b[3]));
  fs.writeFileSync(path.join(OUT, "feed.csv"), toCsv("2027-02-06", posts.map(([, , ...r]) => r as Row), ["post", "when", "handle", "is_verified", "joined", "follower_count", "content", "attachment"]));
  fs.writeFileSync(path.join(OUT, "key.csv"), "id,truth,story\n" + posts.map(([t, s, id]) => `${id},${t},${s}`).join("\n") + "\n");
  console.log(posts.length, "posts,", new Set(posts.map((p) => p[1])).size, "stories");
}
main();

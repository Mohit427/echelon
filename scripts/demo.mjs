/**
 * Starts the production build for a live demo on this computer and opens it in the browser.
 *
 *   npm run demo              starts on http://localhost:3230
 *   npm run demo -- --fresh   builds again first
 *
 * Keys are read from .env.local here, or from the file named in ECHELON_ENV. It works without keys too:
 * the outside checks then say that they did not run. If the server stops, it is started again.
 * A few example claims are checked once at the start, so they answer at once later, even if the
 * internet drops. Close the window, or press Ctrl+C, to stop.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.PORT ?? "3230";
const URL_ = `http://localhost:${PORT}`;
const NEXT = path.join(ROOT, "node_modules/next/dist/bin/next");
const WARM = [
  "The Great Wall of China is clearly visible from the Moon with the naked eye.",
  "Manmohan Singh died in December 2024.",
  "Manmohan Singh died in December 2023.",
];

const say = (s) => console.log(`  ${s}`);
const env = [process.env.ECHELON_ENV, path.join(ROOT, ".env.local")].find((f) => f && fs.existsSync(f));

/** "echelon", "other" or null: what answers on the port now. */
async function onPort() {
  try {
    const res = await fetch(URL_, { signal: AbortSignal.timeout(5000) });
    return (await res.text()).includes("Echelon") ? "echelon" : "other";
  } catch (e) {
    return e.name === "TimeoutError" ? "other" : null;
  }
}

function open() {
  if (process.env.NO_OPEN) return;
  if (process.platform === "win32") spawn("cmd", ["/c", "start", "", URL_], { stdio: "ignore", windowsHide: true });
  else spawn(process.platform === "darwin" ? "open" : "xdg-open", [URL_], { stdio: "ignore" }).on("error", () => {});
}

/** On Windows, asks the computer not to sleep while this window is open. */
function keepAwake() {
  if (process.platform !== "win32") return;
  const ps = `$t = Add-Type -PassThru -Name W -Namespace E -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; while (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) { [void]$t::SetThreadExecutionState(3); Start-Sleep 30 }`;
  spawn("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore", windowsHide: true }).on("error", () => {});
}

async function warm() {
  for (const text of WARM) {
    try {
      const res = await fetch(`${URL_}/api/inspect/text`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(60_000) });
      const verdict = (await res.json()).claims?.[0]?.verdict;
      say(verdict ? `Example claim ready (${verdict}): ${text}` : `Example claim not checked (no internet, no key or the free limit): ${text}`);
    } catch {
      say(`Example claim not checked: ${text}`);
    }
  }
}

console.log("\n  ECHELON demo\n");
const already = await onPort();
if (already === "echelon") {
  say(`Echelon is already running at ${URL_}`);
  open();
  process.exit(0);
}
if (already === "other") {
  say(`Another program is using port ${PORT}. Close it, then start this again.`);
  process.exit(1);
}

if (process.argv.includes("--fresh") || !fs.existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  say("Building Echelon. This needs the internet and takes a few minutes.");
  spawnSync(process.execPath, [path.join(ROOT, "scripts/copy-ocr.mjs")], { cwd: ROOT, stdio: "inherit" });
  const built = spawnSync(process.execPath, [NEXT, "build"], { cwd: ROOT, stdio: "inherit" });
  if (built.status !== 0) process.exit(built.status ?? 1);
}
say(env ? "Keys found: the outside checks are on." : "No keys found: claim and face-swap checks will say they did not run.");
say(fs.existsSync(path.join(ROOT, "public/models/Xenova")) ? "Meaning model is on this computer." : "Meaning model will download in the browser the first time.");

let stopping = false;
let server;
const recent = [];
function start() {
  server = spawn(process.execPath, [...(env ? [`--env-file=${env}`] : []), NEXT, "start", "-p", PORT], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
  server.on("exit", () => {
    if (stopping) return;
    recent.push(Date.now());
    if (recent.filter((t) => Date.now() - t < 60_000).length > 3) {
      say("The server keeps stopping. Read the message above, then start this again.");
      process.exit(1);
    }
    say("The server stopped. Starting it again.");
    setTimeout(start, 1000);
  });
}
function stop() {
  stopping = true;
  server?.kill();
  process.exit(0);
}
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, stop);

start();
for (let i = 0; i < 60 && (await onPort()) !== "echelon"; i++) await new Promise((r) => setTimeout(r, 500));
if ((await onPort()) !== "echelon") {
  say("The server did not start within a minute. Close this window and try again.");
  stop();
}
keepAwake();
say(`Ready at ${URL_}`);
open();
await warm();
console.log("\n  Keep this window open during the demo. Close it to stop Echelon.\n");

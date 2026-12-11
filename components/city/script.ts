/**
 * The running order of the Live city: one app at a time, three people chatting about one thing, then
 * a post that starts going round, then the check. The chats only set the scene and are written here;
 * the post that goes round is a real post from the simulated feed, and the agents check it live.
 */
import type { Platform } from "@/engine/contracts";

export interface Chat {
  name: string;
  text: string;
}

export interface Round {
  platform: Platform;
  /** The version of a story that goes round: the id of its first post in the seed feed. */
  versionId: string;
  topic: string;
  chats: [Chat, Chat, Chat];
}

export const ROUNDS: Round[] = [
  {
    platform: "chirp",
    versionId: "P-0089",
    topic: "Tap water in Kastrel Bay",
    chats: [
      { name: "Meera N.", text: "Is it just me, or does the tap water in Kastrel Bay smell odd this morning?" },
      { name: "Arjun P.", text: "A bit cloudy here too. Maybe they are working on the pipes?" },
      { name: "Sana K.", text: "Haven't seen any notice yet. I'm filling bottles just in case." },
    ],
  },
  {
    platform: "relay",
    versionId: "P-0785",
    topic: "Fishing boats at Old Port",
    chats: [
      { name: "Ravi M.", text: "Sea looks rough off Old Port today. Did the boats go out?" },
      { name: "Fatima S.", text: "My uncle's boat left before sunrise. Waiting to hear from him." },
      { name: "Joseph D.", text: "Anyone near the harbour who can tell us what's happening?" },
    ],
  },
  {
    platform: "reel",
    versionId: "P-0884",
    topic: "Kastrel Bay Bridge",
    chats: [
      { name: "Neha R.", text: "Heavy wind near Kastrel Bay Bridge right now." },
      { name: "Imran A.", text: "I cross it at six every day. Is it safe in this weather?" },
      { name: "Divya T.", text: "Traffic is crawling on the approach road, no idea why." },
    ],
  },
  {
    platform: "chirp",
    versionId: "P-0035",
    topic: "The Coastal Cup final",
    chats: [
      { name: "Kabir S.", text: "Final starts soon. Mariners, please don't break my heart." },
      { name: "Anika V.", text: "Watching from the tea stall, the whole street is here." },
      { name: "Rohan B.", text: "88th minute and I can't sit down." },
    ],
  },
  {
    platform: "relay",
    versionId: "P-0526",
    topic: "School closure for rain",
    chats: [
      { name: "Lakshmi G.", text: "This rain isn't stopping. Will schools open tomorrow?" },
      { name: "Peter J.", text: "My daughter has a test on Friday, hoping for some clarity." },
      { name: "Zoya H.", text: "Wait for the Corporation's notice before planning anything." },
    ],
  },
  {
    platform: "reel",
    versionId: "P-1332",
    topic: "Velmora Metro",
    chats: [
      { name: "Vikram C.", text: "Metro was packed today. Something about service changes?" },
      { name: "Asha L.", text: "I heard people at the station talking about fares." },
      { name: "Nikhil F.", text: "If it shuts, my commute is two hours by bus." },
    ],
  },
];

/** What happens inside a round, and how long each moment stays on screen (ms). */
export const BEATS = [2200, 2200, 2200, 3200, 2800, 1800, 1800, 1800, 1800, 9000] as const;
export const BEAT = { post: 3, shares: 4, checks: 5, verdict: 9 } as const;

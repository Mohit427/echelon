/**
 * What an image file says about itself, read in the browser. A positive marker (an AI tool's own
 * label, content credentials naming a generator) is strong evidence; missing metadata proves
 * nothing, since chat apps and social sites strip it.
 */
export interface MetadataReading {
  /** The file carries an AI marker written by the tool that made it. */
  aiMarker: string | null;
  /** Content credentials (C2PA) are present. */
  contentCredentials: boolean;
  camera: string | null;
  software: string | null;
  taken: string | null;
  /** Nothing readable at all (typical after a forward). */
  stripped: boolean;
}

const MARKERS: [RegExp, string][] = [
  [/trainedAlgorithmicMedia/, "The file labels itself as made by an AI model (IPTC digital source type)"],
  [/compositeWithTrainedAlgorithmicMedia/, "The file labels itself as edited with an AI model (IPTC digital source type)"],
  [/Negative prompt:|"sampler_name"|Steps: \d+, Sampler:/, "The file carries a Stable Diffusion prompt and settings"],
  [/Made with Google AI|SynthID/i, "The file carries Google's AI-made label"],
  [/(?:DALL[·.-]?E|OpenAI|ChatGPT|Midjourney|Firefly|Imagen|Flux)/, "The file names an AI image tool"],
];

export async function readMetadata(file: Blob): Promise<MetadataReading> {
  // Markers live in the header blocks; the first 512 KB is plenty and keeps this fast.
  const head = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
  const latin = new TextDecoder("latin1").decode(head);
  let aiMarker: string | null = null;
  for (const [re, label] of MARKERS)
    if (re.test(latin)) {
      aiMarker = label;
      break;
    }
  const contentCredentials = /c2pa|jumb/.test(latin);
  let camera: string | null = null;
  let software: string | null = null;
  let taken: string | null = null;
  try {
    const exifr = (await import("exifr")).default;
    const x = (await exifr.parse(file, ["Make", "Model", "Software", "DateTimeOriginal"])) as Record<string, unknown> | undefined;
    if (x) {
      camera = [x.Make, x.Model].filter(Boolean).join(" ") || null;
      software = typeof x.Software === "string" ? x.Software : null;
      taken = x.DateTimeOriginal instanceof Date ? x.DateTimeOriginal.toISOString() : null;
    }
  } catch {
    /* unreadable metadata is the same as none */
  }
  return { aiMarker, contentCredentials, camera, software, taken, stripped: !aiMarker && !contentCredentials && !camera && !software && !taken };
}

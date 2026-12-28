/** Places on the scene's timeline that have a still image; each text block shows the nearest one. */
export const STILLS = [0, 1, 3, 5.6, 7, 8, 9.2, 10.2, 11.2, 12.2, 13.2, 14.35, 15, 16, 17.26, 18.36, 20.15, 21.2, 23, 24];

export const stillSrc = (at: number, shape: "land" | "port") => `/vault/s${String(at).replace(".", "-")}-${shape}.jpg`;

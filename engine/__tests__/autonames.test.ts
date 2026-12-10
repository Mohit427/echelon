import { describe, expect, it } from "vitest";
import { autoEntities, nameSpans } from "../narratives/autonames";

describe("names read from the words", () => {
  it("finds multi-word names anywhere and single names inside a sentence", () => {
    expect(nameSpans("URGENT: Marrowick Water Trust found poison in the Fenmoor Bay supply. Share!")).toEqual(["Marrowick Water Trust", "Fenmoor Bay"]);
    expect(nameSpans("Rain again? Marrowick weather is wild.")).toEqual([]); // opens its sentence
    expect(nameSpans("Pray for Marrowick, the street is flooded")).toEqual(["Marrowick"]);
    expect(nameSpans("Even Dr Ilsa Varrow at Marrowick City Hospital confirms it")).toEqual(["Ilsa Varrow", "Marrowick City Hospital"]);
    expect(nameSpans("Bank of Quillon raises rates")).toEqual(["Bank of Quillon"]);
  });
  it("ignores shouting, days, months, and capitalised words that start a sentence", () => {
    expect(nameSpans("BREAKING: Eastline Power cuts supply on Monday in December!!")).toEqual(["Eastline Power"]);
    expect(nameSpans("Watch: the video. Tram stuck. Leaked memo today.")).toEqual([]);
    expect(nameSpans("No power in Brisk Hill for 5 days.")).toEqual(["Brisk Hill"]);
  });
  it("strips possessives and makes stable ids, and finds nothing in Hindi", () => {
    expect(autoEntities("Saw Quillon Rail's statement about Amber Wharf")).toEqual(["name:quillon-rail", "name:amber-wharf"]);
    expect(autoEntities("मैरोविक जल ट्रस्ट को ज़हर मिला")).toEqual([]);
  });
});

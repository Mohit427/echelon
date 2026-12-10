import { describe, expect, it } from "vitest";
import { calibration, confusion, median, rates, type Scored } from "../eval/detection";

const s = (truth: Scored["truth"], predicted: Scored["predicted"], p: number | null = null): Scored => ({ truth, predicted, p });

describe("detection metrics", () => {
  it("counts precision, recall, false alarms on real items and abstentions", () => {
    const xs = [s("fake", "fake"), s("fake", "needs_human"), s("misleading", "misleading"), s("fake", "unchecked"), s("real", "fake"), s("real", "looks_real"), s("real", "unchecked"), s("real", "needs_human")];
    expect(rates(xs)).toMatchObject({ items: 8, positives: 4, real: 4, flagged: 3, truePositives: 2, falsePositives: 1, abstained: 2, precision: 2 / 3, recall: 0.5, falseAlarmRate: 0.25, abstainRate: 0.25 });
    expect(rates([s("real", "looks_real")])).toMatchObject({ precision: null, recall: null, falseAlarmRate: 0 });
  });
  it("builds a confusion matrix with unchecked as its own column", () => {
    const m = confusion([s("fake", "fake"), s("real", "unchecked"), s("misleading", "needs_human")]);
    expect(m.fake.fake).toBe(1);
    expect(m.looks_real.unchecked).toBe(1);
    expect(m.misleading.needs_human).toBe(1);
  });
  it("measures calibration only over verified items", () => {
    const c = calibration([s("fake", "fake", 0.9), s("real", "looks_real", 0.1), s("real", "unchecked", null)], 2);
    expect(c.n).toBe(2);
    expect(c.ece).toBeCloseTo(0.1);
    expect(c.table[1]).toMatchObject({ n: 1, observed: 1 });
    expect(median([5, 1, 3])).toBe(3);
    expect(median([])).toBeNull();
  });
});

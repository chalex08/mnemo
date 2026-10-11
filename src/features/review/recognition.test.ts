import { describe, expect, it } from "vitest";

import { RECOGNITION_SLOW_MS, recognitionRating } from "./recognition";

describe("recognitionRating", () => {
  it("rates wrong answers 'again' regardless of speed", () => {
    expect(recognitionRating(false, 1_000)).toBe("again");
    expect(recognitionRating(false, 60_000)).toBe("again");
  });

  it("rates fast correct answers 'good'", () => {
    expect(recognitionRating(true, 0)).toBe("good");
    expect(recognitionRating(true, 5_000)).toBe("good");
    expect(recognitionRating(true, RECOGNITION_SLOW_MS)).toBe("good");
  });

  it("rates slow correct answers 'hard'", () => {
    expect(RECOGNITION_SLOW_MS).toBe(20_000);
    expect(recognitionRating(true, RECOGNITION_SLOW_MS + 1)).toBe("hard");
    expect(recognitionRating(true, 90_000)).toBe("hard");
    expect(recognitionRating(true, Number.NaN)).toBe("hard");
  });
});

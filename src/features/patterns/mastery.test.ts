import { describe, expect, it } from "vitest";
import { applyRating, newCardFields } from "@/lib/srs/core";
import { isMature, MATURE_INTERVAL_DAYS, masteryLevel } from "./mastery";

describe("masteryLevel", () => {
  it("maps FSRS state and interval to a level", () => {
    expect(masteryLevel(null)).toBe("none");
    expect(masteryLevel({ state: 0, scheduledDays: 0 })).toBe("learning");
    expect(masteryLevel({ state: 1, scheduledDays: 0 })).toBe("learning");
    expect(masteryLevel({ state: 3, scheduledDays: 30 })).toBe("learning");
    expect(masteryLevel({ state: 2, scheduledDays: MATURE_INTERVAL_DAYS - 1 })).toBe("reviewing");
    expect(masteryLevel({ state: 2, scheduledDays: MATURE_INTERVAL_DAYS })).toBe("mastered");
  });

  it("isMature needs the review state and a 21+ day interval", () => {
    expect(isMature(undefined)).toBe(false);
    expect(isMature({ state: 3, scheduledDays: 40 })).toBe(false);
    expect(isMature({ state: 2, scheduledDays: 21 })).toBe(true);
  });

  it("a card becomes mature after a few on-time perfect drills, and a lapse drops it", () => {
    let now = new Date("2026-01-01T00:00:00Z");
    let card = newCardFields(now);
    let reviews = 0;
    while (!isMature(card) && reviews < 20) {
      card = applyRating(card, "good", now);
      reviews++;
      now = new Date(card.due.getTime() + 1000);
    }
    expect(isMature(card)).toBe(true);
    expect(reviews).toBeGreaterThanOrEqual(3);
    expect(reviews).toBeLessThanOrEqual(8);
    expect(masteryLevel(applyRating(card, "again", now))).toBe("learning");
  });
});

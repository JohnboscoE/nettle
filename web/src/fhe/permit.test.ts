import { describe, expect, it } from "vitest";
import { DAY, permitWindow } from "./permit";

const NOW = 1_798_011_640; // chain time on 2026-12-23

describe("permitWindow", () => {
  it("is a plain one-day permit from the local clock when no chain time is known", () => {
    expect(permitWindow(NOW)).toEqual({ start: NOW, days: 1 });
  });
  it("covers real time when the local clock is 28.5 h slow (the 2026-12-23 failure)", () => {
    const local = NOW - 102_573;
    const { start, days } = permitWindow(local, NOW);
    expect(start).toBeLessThanOrEqual(local); // the SDK refuses a start after the local clock
    expect(start + days * DAY).toBeGreaterThan(NOW + DAY - 61); // still valid a day after real time
  });
  it("never starts after the chain when the local clock is fast", () => {
    const { start, days } = permitWindow(NOW + 3 * 3600, NOW);
    expect(start).toBeLessThanOrEqual(NOW);
    expect(days).toBe(2);
  });
  it("stays within the SDK's 365-day limit", () => {
    expect(permitWindow(NOW - 900 * DAY, NOW).days).toBe(365);
  });
});

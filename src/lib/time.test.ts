import { describe, expect, it } from "vitest";
import { businessNight, isEarly, isLate, lockAt, nightTime, weekOf } from "./time";

describe("time", () => {
  it("puts anything before 06:00 on the previous night", () => {
    // 20:59Z = Sun 11 Oct 03:59 in Bangkok → still Saturday's night
    expect(businessNight(new Date("2026-10-10T20:59:00Z"))).toBe("2026-10-10");
    // 23:00Z = Sun 11 Oct 06:00 → Sunday's night
    expect(businessNight(new Date("2026-10-10T23:00:00Z"))).toBe("2026-10-11");
  });
  it("maps after-midnight times to the same night", () => {
    expect(nightTime("2026-10-10", "03:30").toISOString()).toBe("2026-10-10T20:30:00.000Z");
    expect(nightTime("2026-10-10", "22:30").toISOString()).toBe("2026-10-10T15:30:00.000Z");
  });
  it("flags late and early", () => {
    expect(isLate(new Date("2026-10-10T15:46:00Z"), "2026-10-10", "22:30")).toBe(true);
    expect(isLate(new Date("2026-10-10T15:45:00Z"), "2026-10-10", "22:30")).toBe(false);
    expect(isEarly(new Date("2026-10-10T15:50:00Z"), "2026-10-10", "03:30")).toBe(true);
  });
  it("locks at 04:00 or check-out + 30m", () => {
    expect(lockAt("2026-10-10", "03:30").toISOString()).toBe("2026-10-10T21:00:00.000Z");
    expect(lockAt("2026-10-10", "04:00").toISOString()).toBe("2026-10-10T21:30:00.000Z");
  });
  it("runs weeks Monday to Sunday", () => {
    expect(weekOf("2026-10-10")).toEqual({ start: "2026-10-05", end: "2026-10-11" });
    expect(weekOf("2026-10-11")).toEqual({ start: "2026-10-05", end: "2026-10-11" });
  });
});

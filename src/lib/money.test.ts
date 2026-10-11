import { describe, expect, it } from "vitest";
import { followersFull, followersShort, followersTyping, parseFollowers } from "./money";

describe("followers", () => {
  it("keeps the exact count and refuses short forms", () => {
    expect(parseFollowers("88,213")).toBe(88213);
    expect(parseFollowers(" 1 250 000 ")).toBe(1250000);
    expect(parseFollowers("")).toBeNull();
    expect(() => parseFollowers("88K")).toThrow();
    expect(() => parseFollowers("88.2")).toThrow();
  });

  it("shows short with one decimal, full in inputs", () => {
    expect(followersShort(88213)).toBe("88.2K");
    expect(followersShort(1250000)).toBe("1.3M");
    expect(followersShort(950)).toBe("950");
    expect(followersFull(88213)).toBe("88,213");
    expect(followersTyping("88213x")).toBe("88,213");
  });
});

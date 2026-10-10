import { describe, expect, it } from "vitest";
import { parseCsv } from "../import-sheets";
import { normalizeHandle } from "../../src/lib/handles";

describe("sheet import", () => {
  it("parses quoted CSV with commas and newlines", () => {
    const rows = parseCsv('Nickname,IG,Remarks\nMint,@Mint.ss,"likes, quotes ""x"""\nBam,https://instagram.com/bambeauty/,"two\nlines"\n');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ Nickname: "Mint", IG: "@Mint.ss", Remarks: 'likes, quotes "x"' });
    expect(rows[1].Remarks).toBe("two\nlines");
  });
  it("normalises handles so repeats across tabs merge", () => {
    expect(normalizeHandle("@Mint.ss")).toBe("mint.ss");
    expect(normalizeHandle("https://www.instagram.com/Mint.ss/?hl=en")).toBe("mint.ss");
    expect(normalizeHandle(" mint.ss ")).toBe("mint.ss");
  });
});

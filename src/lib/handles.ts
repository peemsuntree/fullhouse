/** IG handle: unique, lowercase, no @ or URL. "@Mint.ss" / "instagram.com/mint.ss/" → "mint.ss" */
export function normalizeHandle(input: string): string {
  let h = input.trim().toLowerCase();
  h = h.replace(/^https?:\/\//, "").replace(/^(www\.)?instagram\.com\//, "");
  h = h.split(/[/?#]/)[0];
  h = h.replace(/^@+/, "");
  return h.replace(/[^a-z0-9._]/g, "");
}
export function isValidHandle(h: string): boolean {
  return /^[a-z0-9._]{1,30}$/.test(h);
}

/** Shared KOL constants (client + server safe). */
export const BANKS: { code: string; th: string; en: string }[] = [
  { code: "KBANK", th: "กสิกรไทย", en: "Kasikorn" },
  { code: "SCB", th: "ไทยพาณิชย์", en: "SCB" },
  { code: "BBL", th: "กรุงเทพ", en: "Bangkok Bank" },
  { code: "KTB", th: "กรุงไทย", en: "Krungthai" },
  { code: "BAY", th: "กรุงศรีอยุธยา", en: "Krungsri" },
  { code: "TTB", th: "ทหารไทยธนชาต", en: "ttb" },
  { code: "GSB", th: "ออมสิน", en: "GSB" },
  { code: "UOB", th: "ยูโอบี", en: "UOB" },
  { code: "CIMB", th: "ซีไอเอ็มบี", en: "CIMB Thai" },
  { code: "KKP", th: "เกียรตินาคินภัทร", en: "KKP" },
  { code: "LHB", th: "แลนด์ แอนด์ เฮ้าส์", en: "LH Bank" },
  { code: "TISCO", th: "ทิสโก้", en: "TISCO" },
  { code: "BAAC", th: "ธ.ก.ส.", en: "BAAC" },
];

export function bankLabel(code: string | null | undefined, lang: "th" | "en") {
  if (!code) return "—";
  const b = BANKS.find((x) => x.code === code);
  return b ? (lang === "th" ? b.th : b.en) : code;
}

export const KOL_TYPES = ["Model", "Influencer", "DJ", "Creator", "Other"];

export const AREAS = ["Thonglor", "Ekkamai", "Phrom Phong", "Sukhumvit 11", "Sathorn", "Silom", "RCA", "Ari"];

/** Mon..Sun for "nights you're usually free" chips. */
export const WEEK_DAYS: { en: string; th: string }[] = [
  { en: "Mon", th: "จ." },
  { en: "Tue", th: "อ." },
  { en: "Wed", th: "พ." },
  { en: "Thu", th: "พฤ." },
  { en: "Fri", th: "ศ." },
  { en: "Sat", th: "ส." },
  { en: "Sun", th: "อา." },
];

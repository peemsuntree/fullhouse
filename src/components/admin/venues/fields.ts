/** Venue profile fields (F7) — rendered by VenueSectionForm, parsed by updateVenue. */
export type FieldKind = "text" | "textarea" | "int" | "money" | "date" | "time" | "select" | "bool" | "days";

export type VenueField = {
  key: VenueKey;
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
  wide?: boolean;
};

export type VenueKey =
  | "name"
  | "legalName"
  | "legalNameTh"
  | "taxId"
  | "branch"
  | "address"
  | "area"
  | "type"
  | "groupName"
  | "capacity"
  | "igHandle"
  | "mapsUrl"
  | "lineGroup"
  | "notes"
  | "openNights"
  | "defaultCheckIn"
  | "defaultCheckOut"
  | "picUserId"
  | "weeklyBudget"
  | "unspentPolicy"
  | "billingMode"
  | "termsDays"
  | "withholdsWht"
  | "contractStart"
  | "contractEnd"
  | "nextAction"
  | "nextActionDate"
  | "stage";

export const STAGES = [
  { value: "lead", label: "Lead" },
  { value: "contacted", label: "Contacted" },
  { value: "meeting", label: "Meeting" },
  { value: "proposal", label: "Proposal" },
  { value: "negotiation", label: "Negotiation" },
  { value: "trial", label: "Trial" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "lost", label: "Lost" },
];
export const STAGE_TOP: Record<string, string> = {
  lead: "#CFC7C1",
  contacted: "#CFC7C1",
  meeting: "#CFC7C1",
  proposal: "#CFC7C1",
  negotiation: "#CFC7C1",
  trial: "#F2B544",
  active: "#1F9D55",
  paused: "#8A817D",
  lost: "#D6121F",
};
export const BILLING = [
  { value: "after_week", label: "After the week" },
  { value: "prepaid_weekly", label: "Prepaid weekly budget" },
  { value: "per_night", label: "Per night" },
];
export const UNSPENT = [
  { value: "refund", label: "Refund" },
  { value: "carry_over", label: "Carry over" },
  { value: "keep", label: "Keep" },
];
export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const SECTIONS: Record<"details" | "operations" | "terms", VenueField[]> = {
  details: [
    { key: "name", label: "Venue name", kind: "text", required: true },
    { key: "legalName", label: "Legal name (EN)", kind: "text", hint: "Needed before invoicing" },
    { key: "legalNameTh", label: "Legal name (TH)", kind: "text", hint: "ชื่อนิติบุคคล — needed before invoicing" },
    { key: "taxId", label: "Tax ID", kind: "text", hint: "13 digits" },
    { key: "branch", label: "Branch", kind: "text", hint: "สำนักงานใหญ่ or 00001" },
    { key: "address", label: "Registered address", kind: "textarea", wide: true },
    { key: "area", label: "Area", kind: "text" },
    { key: "type", label: "Type", kind: "text", hint: "Bar, club, rooftop…" },
    { key: "groupName", label: "Group", kind: "text" },
    { key: "capacity", label: "Capacity", kind: "int" },
    { key: "igHandle", label: "Instagram", kind: "text" },
    { key: "mapsUrl", label: "Google Maps URL", kind: "text" },
    { key: "notes", label: "Notes", kind: "textarea", wide: true },
  ],
  operations: [
    { key: "openNights", label: "Open nights", kind: "days", wide: true },
    { key: "defaultCheckIn", label: "Default check-in", kind: "time" },
    { key: "defaultCheckOut", label: "Default check-out", kind: "time" },
    { key: "picUserId", label: "PIC", kind: "select" },
    { key: "lineGroup", label: "LINE group", kind: "text" },
    { key: "weeklyBudget", label: "Weekly budget (฿)", kind: "money", hint: "Empty = no budget" },
    { key: "unspentPolicy", label: "Unspent budget", kind: "select", options: UNSPENT },
  ],
  terms: [
    { key: "billingMode", label: "Billing", kind: "select", options: BILLING },
    { key: "termsDays", label: "Payment terms (days)", kind: "int" },
    { key: "withholdsWht", label: "Venue withholds 3%", kind: "bool" },
    { key: "contractStart", label: "Contract start", kind: "date" },
    { key: "contractEnd", label: "Contract end", kind: "date" },
    { key: "nextAction", label: "Next action", kind: "text" },
    { key: "nextActionDate", label: "Next action date", kind: "date" },
  ],
};

export const ALL_FIELDS: VenueField[] = [...SECTIONS.details, ...SECTIONS.operations, ...SECTIONS.terms, { key: "stage", label: "Stage", kind: "select", options: STAGES }];

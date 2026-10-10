/** Shared shapes for the front of house app (H1–H5). Plain data — safe to pass to client components. */

export type DoorState = "waiting" | "inside" | "out" | "no_show" | "no_entry";

export type NoEntryReason = "face" | "dress" | "drunk" | "id" | "other";

export type DoorGuest = {
  id: string;
  nickname: string;
  kind: "KOL" | "F&F";
  ig: string | null;
  pax: number;
  state: DoorState;
  /** "22:24" Bangkok, or null */
  inAt: string | null;
  outAt: string | null;
  late: boolean;
  early: boolean;
  /** PIC and the door recorded different results → Full House reviews */
  disputed: boolean;
  /** the venue side recorded a mark → the door can Undo it */
  venueMarked: boolean;
  /** the result came from the PIC, not the door */
  byPic: boolean;
  noEntryReason: NoEntryReason | null;
  photo: string | null;
};

export type DoorNight = {
  night: string;
  venueName: string;
  checkIn: string;
  checkOut: string;
  locked: boolean;
  pic: { name: string; phone: string | null } | null;
};

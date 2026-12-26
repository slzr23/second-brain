import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { OWNER_UID } from "../lib/params";
import { eventsOfDay, normalizeCalendarUrl, parisDay, type AgendaEvent } from "./events";

/**
 * The day's programme, read from the secret iCal address of a Google calendar.
 * That address gives read access to the whole calendar, so it lives in `private/`
 * (nobody reads it, not even the app) and only these functions ever fetch it.
 */
const MAX_BYTES = 8 * 1024 * 1024;
const CACHE_MS = 2 * 60_000;

const privateRef = (uid: string) => getFirestore().collection("private").doc(`agenda_${uid}`);
/** What the app may know: linked or not. */
const connectionRef = (uid: string) => getFirestore().collection("users").doc(uid).collection("agenda").doc("connection");

function requireOwner(req: CallableRequest): string {
  const owner = OWNER_UID.value();
  if (!owner || req.auth?.uid !== owner) throw new HttpsError("permission-denied", "Réservé au propriétaire");
  return owner;
}

async function download(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: "error" });
  if (!res.ok) throw new HttpsError("failed-precondition", `Google refuse cette adresse (${res.status}). Vérifie que c'est bien l'adresse secrète au format iCal.`);
  const body = await res.text();
  if (body.length > MAX_BYTES) throw new HttpsError("failed-precondition", "Cet agenda est trop gros pour être lu.");
  if (!body.includes("BEGIN:VCALENDAR")) throw new HttpsError("failed-precondition", "Cette adresse ne renvoie pas un agenda.");
  return body;
}

let cache: { uid: string; at: number; ics: string } | null = null;

/** Links the calendar: checks the address really gives a calendar, then keeps it server side. */
export const agendaLink = onCall(async (req) => {
  const uid = requireOwner(req);
  const url = normalizeCalendarUrl(String(req.data?.url ?? ""));
  if (!url) throw new HttpsError("invalid-argument", "Colle l'adresse secrète au format iCal de ton agenda Google (elle se termine par .ics).");
  const ics = await download(url);
  await privateRef(uid).set({ url, updatedAt: FieldValue.serverTimestamp() });
  await connectionRef(uid).set({ linkedAt: FieldValue.serverTimestamp() });
  cache = { uid, at: Date.now(), ics };
  const today = await eventsOfDay(ics, parisDay(new Date()));
  return { today: today.length };
});

export const agendaUnlink = onCall(async (req) => {
  const uid = requireOwner(req);
  await privateRef(uid).delete();
  await connectionRef(uid).delete();
  cache = null;
  return { ok: true };
});

/** Today's events, Paris time. */
export const agendaToday = onCall<void, Promise<{ day: string; events: AgendaEvent[] }>>(async (req) => {
  const uid = requireOwner(req);
  const saved = await privateRef(uid).get();
  const url = saved.get("url") as string | undefined;
  if (!url) throw new HttpsError("failed-precondition", "Aucun agenda relié");
  let ics = cache && cache.uid === uid && Date.now() - cache.at < CACHE_MS ? cache.ics : null;
  if (!ics) {
    try {
      ics = await download(url);
    } catch (error) {
      logger.warn("agenda download failed", { message: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    cache = { uid, at: Date.now(), ics };
  }
  const day = parisDay(new Date());
  return { day, events: await eventsOfDay(ics, day) };
});

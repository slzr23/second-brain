import { TIME_ZONE } from "../lib/week";
import { STRAVA_EXERCISE } from "../sport/exercises";

export interface StoredSet {
  exercise: string;
  side: "left" | "right" | null;
  reps: number | null;
  seconds: number | null;
  weightKg: number | null;
  /** When the set ended, in ms; missing on the first sessions stored. */
  at?: number | null;
}

/** Seconds between UTC and Paris at that moment: 3600 in winter, 7200 in summer. */
export function parisOffset(date: Date): number {
  const name = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, timeZoneName: "longOffset" }).formatToParts(date).find((p) => p.type === "timeZoneName")?.value ?? "";
  const m = name.match(/([+-])(\d{2}):(\d{2})/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 3600 + Number(m[3]) * 60) : 0;
}

/**
 * Strava's "JSON - Strength Training" file. Left and right are separate sets: that is
 * the work really done, and Strava has no field for the side.
 */
export function strengthFile(start: Date, durationS: number, sets: StoredSet[]) {
  const known = sets.filter((s) => STRAVA_EXERCISE[s.exercise]);
  if (!known.length) throw new Error("Aucune série à envoyer");
  return {
    version: "1.0",
    start_time: start.toISOString(),
    utc_offset: parisOffset(start),
    elapsed_time: Math.max(1, Math.round(durationS)),
    creator: { name: "Second cerveau" },
    sets: known.map((s) => ({
      exercise_type: STRAVA_EXERCISE[s.exercise],
      ...(s.reps ? { repetitions: Math.round(s.reps) } : {}),
      ...(s.seconds ? { duration: Math.round(s.seconds) } : {}),
      ...(s.weightKg ? { weight: s.weightKg } : {}),
      ...(s.at ? { start_time: new Date(Math.max(start.getTime(), s.at - (s.seconds ?? 30) * 1000)).toISOString() } : {}),
    })),
  };
}

export interface UploadStatus {
  id_str?: string;
  id?: number;
  error?: string | null;
  status?: string;
  activity_id?: number | null;
}

export type UploadResult = { state: "done"; activityId: string } | { state: "pending" } | { state: "failed"; error: string };

/** What an answer means: done, still running, or refused. A duplicate is a success already recorded. */
export function readUpload(u: UploadStatus): UploadResult {
  if (u.activity_id) return { state: "done", activityId: String(u.activity_id) };
  if (!u.error) return { state: "pending" };
  // "x.json duplicate of activity 123", or the same with a link: … /activities/123
  const duplicate = /duplicate of/i.test(u.error) ? u.error.match(/(?:activity |activities\/)(\d+)/i) : null;
  return duplicate ? { state: "done", activityId: duplicate[1] } : { state: "failed", error: u.error.replace(/<[^>]+>/g, "").slice(0, 300) };
}

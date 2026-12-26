import type { Activity, PlannedSession } from "../data/types";
import { isRun } from "../data/types";
import { formatClock, formatDuration, formatPace } from "./format";
import { kindOf, repetitions, type Heart, type Rep } from "./training";

/**
 * Reads the training plan written in the calendar ("🔑 Seuil 3 × 8 min", "15 min EF +
 * gammes", "FC sous 150"…) and scores each session against it. No AI: the plan is
 * written the same way every time. What cannot be read is left out of the score,
 * never guessed.
 */
export interface Target {
  kind: "easy" | "long" | "quality" | "race" | "strength";
  /** Total expected, in minutes, as a range ("20-25 min"). */
  minutes: [number, number] | null;
  /** s/km of the easy part, fastest first. */
  pace: [number, number] | null;
  /** Ceiling of the easy part, in bpm. */
  hrMax: number | null;
  reps: { count: number; s: number | null; m: number | null; pace: [number, number] | null; restS: number | null; hrMax: number | null } | null;
  /** Free fartlek: minutes of accelerations, not to be run faster than `floor`. */
  free: { minutes: number; floor: number | null } | null;
  warmUpMin: number | null;
  coolDownMin: number | null;
  /** "Plan Semi", 4, 14. */
  block: string | null;
  week: number | null;
  weeks: number | null;
  key: boolean;
}

const PACE = "(\\d):(\\d{2})(?:\\s*(?:-|–|à|et)\\s*(\\d):(\\d{2}))?";
const sec = (m: string, s: string) => Number(m) * 60 + Number(s);
function readPace(text: string): [number, number] | null {
  const m = text.match(new RegExp(`${PACE}\\s*\\/\\s*km`)) ?? text.match(new RegExp(`${PACE}(?=\\s*,\\s*FC)`));
  if (!m) return null;
  const a = sec(m[1], m[2]);
  const b = m[3] ? sec(m[3], m[4]) : a;
  return [Math.min(a, b), Math.max(a, b)];
}
/** "1h05" → 65, "20-25 min" → [20, 25]. */
function readMinutes(text: string): [number, number] | null {
  const h = text.match(/(?<![\d:])(\d)\s*h\s*(\d{2})?(?!\d)/);
  if (h) {
    const v = Number(h[1]) * 60 + Number(h[2] ?? 0);
    return [v, v];
  }
  const m = text.match(/(?<![\d:×x]\s?)(\d{1,3})(?:\s*-\s*(\d{1,3}))?\s*(?:min|mn)\b/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
}

const STRENGTH = /💪|\brenfo\b|haut du corps/iu;
const RUNNING = /🏃|⚡|🔑|🎯|🏁|🩺|footing|fartlek|seuil|vma|vo2|sortie longue|fractionn/iu;
/** Short extras that do not make a session a workout. */
const EXTRAS = /lignes? droites?|c[ôo]tes|accélérations? progressives?|foulées|gammes/i;

const cache = new WeakMap<PlannedSession, Target | null>();
/** Null when the event is not a training session. */
export function readPlan(p: PlannedSession): Target | null {
  if (cache.has(p)) return cache.get(p)!;
  const target = parse(p.title, p.description ?? "");
  cache.set(p, target);
  return target;
}

function parse(title: string, description: string): Target | null {
  const strength = STRENGTH.test(title);
  const inPlan = /^(plan|bloc|prépa)\b/i.test(description);
  if (!strength && !RUNNING.test(title)) return null;
  if (!strength && !inPlan && !/[🏃⚡🔑🎯🏁🩺]/u.test(title)) return null;

  const head = description.split("\n", 1)[0];
  const week = head.match(/\bsem(?:aine)?\.?\s*(\d+)(?:\s*\/\s*(\d+))?/i);
  const base: Target = {
    kind: "easy",
    minutes: null,
    pace: null,
    hrMax: null,
    reps: null,
    free: null,
    warmUpMin: null,
    coolDownMin: null,
    block: inPlan ? (head.match(/^(.+?)\s+[–-]\s+/)?.[1] ?? null) : null,
    week: week ? Number(week[1]) : null,
    weeks: week?.[2] ? Number(week[2]) : null,
    key: /séance clé|⭐|🔑/iu.test(title + head),
  };
  if (strength) return { ...base, kind: "strength", minutes: readMinutes(title) };
  if (/🏁|\bdossard\b/u.test(title)) return { ...base, kind: "race" };

  const lines = description
    .split("\n")
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean);
  const body = lines.join("\n");

  // Work: "3 × 8 min à 4:05/km, récup 2 min", "8 × (1 min à environ 3:50/km / 1 min en trottinant)".
  const work = /(\d+)\s*[×x]\s*\(?\s*(\d+(?:[.,]\d+)?)\s*(min|km|m|s)\b(.*)/i;
  // A footing that only mentions the next workout is still a footing.
  const quality = /⚡|🔑|🎯|fartlek|seuil|vma|vo2|allure|fractionn|\d\s*[×x]\s*\d/iu.test(title);
  const isWork = (l: string) => quality && work.test(l) && !EXTRAS.test(l) && !/^-/.test(l);
  const at = lines.findIndex(isWork);
  const found = (at >= 0 ? lines[at] : EXTRAS.test(title) || !quality ? "" : title).match(work);
  const free = body.match(/(\d+)\s*min\s+de\s+fartlek/i);
  // "puis 15 min à 4:15-4:20/km": one block at the end of a long run.
  const tail = body.match(new RegExp(`puis\\s+(\\d+)\\s*min\\s+à\\s+(${PACE}\\s*\\/\\s*km)`, "i"));

  const caps = [...body.matchAll(/(?:FC|dépasses|dépasse pas|sous)\D{0,40}?(1\d{2})(?:\s*-\s*(1\d{2}))?/gi)].map((m) => Number(m[2] ?? m[1]));
  const easyCap = caps.filter((c) => c < 160);
  const hardCap = caps.filter((c) => c >= 160);

  if (found || free || tail) {
    const minutesOf = (l: string | undefined) => (l ? readMinutes(l) : null);
    const before = found && at > 0 ? lines.slice(0, at) : lines;
    const warm = minutesOf(before.find((l) => /échauffement|EF|facile/i.test(l) && !/retour au calme/i.test(l) && readMinutes(l)));
    const cool = minutesOf(lines.find((l, i) => (at < 0 || i > at) && (/retour au calme/i.test(l) || (at >= 0 && /^\d+(?:-\d+)?\s*min\b.*\bEF\b/i.test(l))) && readMinutes(l)));

    if (tail && !found) {
      const easy = readMinutes(lines[0] ?? "") ?? [0, 0];
      const block = Number(tail[1]);
      const pace = readPace(tail[2]);
      return {
        ...base,
        kind: "quality",
        minutes: [easy[0] + block, easy[1] + block],
        pace: readPace(lines[0] ?? ""),
        hrMax: easyCap[0] ?? null,
        reps: { count: 1, s: block * 60, m: null, pace, restS: null, hrMax: hardCap.length ? Math.max(...hardCap) : null },
        warmUpMin: easy[0],
      };
    }
    let reps: Target["reps"] = null;
    if (found) {
      const size = Number(found[2].replace(",", "."));
      const unit = found[3].toLowerCase();
      const s = unit === "min" ? size * 60 : unit === "s" ? size : null;
      const m = unit === "km" ? size * 1000 : unit === "m" ? size : null;
      const rest = found[4].match(/(?:récup\w*|\/)\s*(\d+)\s*(min|s)\b\s*(\d{1,2})?/i);
      reps = {
        count: Number(found[1]),
        s,
        m,
        pace: readPace(found[4]),
        restS: rest ? (rest[2].toLowerCase() === "min" ? Number(rest[1]) * 60 + Number(rest[3] ?? 0) : Number(rest[1])) : null,
        hrMax: hardCap.length ? Math.max(...hardCap) : null,
      };
    }
    const each = reps ? (reps.s ?? (reps.m && reps.pace ? (reps.m / 1000) * ((reps.pace[0] + reps.pace[1]) / 2) : null)) : null;
    const main = free ? Number(free[1]) : reps && each ? (reps.count * each + (reps.count - 1) * (reps.restS ?? 0)) / 60 : null;
    const floor = body.match(/plus vite que\s+(\d):(\d{2})/i);
    const total = readMinutes(title.replace(work, ""));
    return {
      ...base,
      kind: "quality",
      minutes: total ?? (main && warm ? [Math.round(warm[0] + main + (cool?.[0] ?? 10)), Math.round(warm[1] + main + (cool?.[1] ?? 10))] : null),
      pace: null,
      hrMax: null,
      reps,
      free: free ? { minutes: Number(free[1]), floor: floor ? sec(floor[1], floor[2]) : null } : null,
      warmUpMin: warm?.[0] ?? null,
      coolDownMin: cool?.[0] ?? null,
    };
  }

  const first = lines.find((l) => readMinutes(l)) ?? "";
  const minutes = readMinutes(first) ?? readMinutes(title);
  return {
    ...base,
    kind: /sortie longue/i.test(title) || (minutes && minutes[1] >= 65) ? "long" : "easy",
    minutes,
    // The pace of the strides is not the pace of the run.
    pace: body
      .split(/\n|, puis | \+ /)
      .filter((part) => !EXTRAS.test(part))
      .reduce<[number, number] | null>((pace, part) => pace ?? readPace(part), null),
    hrMax: easyCap[0] ?? null,
  };
}

/* ------------------------------ Matching ------------------------------ */

export interface Match {
  planned: PlannedSession;
  target: Target;
  /** Other easy runs of the same day: a session done in two goes, or its warm-up recorded apart. */
  extra: Activity[];
  /** Set on those other runs: the activity that carries the session. */
  partOf?: string;
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const dayGap = (a: Date, b: Date) => Math.round((midnight(a) - midnight(b)) / 86_400_000);

/**
 * Planned session behind each activity. A workout is only matched to a planned workout
 * and a footing to a planned footing, within three days: when two sessions are swapped,
 * each lands on the one it replaces. A planned workout done as an easy run is the one
 * case matched across kinds, since that is a session cut short.
 */
export function matchPlan(plan: PlannedSession[], activities: Activity[], h: Heart): Map<string, Match> {
  const out = new Map<string, Match>();
  const taken = new Set<string>();
  const sessions = plan
    .flatMap((planned) => {
      const target = readPlan(planned);
      return target ? [{ planned, target }] : [];
    })
    .sort((a, b) => a.planned.start.getTime() - b.planned.start.getTime());
  const work = (a: Activity) => ["intervals", "tempo"].includes(kindOf(a, h));
  const same = (t: Target, a: Activity) => {
    if (t.kind === "strength") return kindOf(a, h) === "strength";
    if (!isRun(a)) return false;
    if (t.kind === "race") return kindOf(a, h) === "race";
    if (t.kind === "quality") return work(a);
    return !work(a) && kindOf(a, h) !== "race";
  };
  const asEasy = (t: Target, a: Activity) => t.kind === "quality" && isRun(a) && !work(a) && kindOf(a, h) !== "race";
  const matched = (planned: PlannedSession) => [...out.values()].some((m) => m.planned === planned);
  const sameDay = (planned: PlannedSession) => sessions.filter((s) => s.target.kind !== "strength" && dayGap(s.planned.start, planned.start) === 0).length;

  const attempt = (gap: number, fits: (t: Target, a: Activity) => boolean) => {
    for (const { planned, target } of sessions) {
      if (matched(planned)) continue;
      const wanted = target.minutes ? target.minutes[0] * 60 : 0;
      const candidates = activities
        .filter((a) => !taken.has(a.id) && fits(target, a) && Math.abs(dayGap(a.date, planned.start)) === gap)
        // Further away than the day itself, only a run of about the right length counts.
        .filter((a) => gap === 0 || target.kind === "strength" || target.kind === "race" || !wanted || (a.durationS > wanted * 0.6 && a.durationS < wanted * 1.7))
        .sort((a, b) => b.durationS - a.durationS);
      const best = candidates[0];
      if (!best) continue;
      taken.add(best.id);
      // Two sessions planned that day: the second run is one of them, not an extra.
      const split = gap === 0 && ["easy", "long"].includes(target.kind) && sameDay(planned) === 1;
      const extra = split ? candidates.slice(1) : [];
      extra.forEach((a) => taken.add(a.id));
      out.set(best.id, { planned, target, extra });
      for (const a of extra) out.set(a.id, { planned, target, extra: [], partOf: best.id });
    }
  };
  for (const gap of [0, 1, 2, 3]) attempt(gap, same);
  attempt(0, asEasy);
  return out;
}

/* ------------------------------ Score ------------------------------ */

export interface Criterion {
  name: string;
  /** 0 to 1. */
  value: number;
  weight: number;
  text: string;
}

export interface Score {
  /** Out of 10, one decimal. */
  total: number;
  verdict: string;
  criteria: Criterion[];
}

const THE: Record<string, string> = {
  FC: "la FC",
  Durée: "la durée",
  Allure: "l'allure",
  Allures: "les allures",
  Structure: "la structure",
  Récupérations: "les récupérations",
  Échauffement: "l'échauffement",
  "Échauffement, retour au calme": "l'échauffement et le retour au calme",
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** 1 inside [low, high], falling to 0 at `span` beyond. */
const within = (v: number, low: number, high: number, span: number) => clamp(1 - Math.max(low - v, v - high, 0) / span);
const paceText = ([a, b]: [number, number]) => (a === b ? formatPace(a) : `${formatPace(a)}-${formatPace(b)}`);
const minutesText = ([a, b]: [number, number]) => (a === b ? formatDuration(a * 60) : `${a}-${b} min`);

/** Share of time above a ceiling; null without heart rate. */
export function shareAbove(a: Activity, cap: number): number | null {
  if (a.hrHist) {
    const all = Object.entries(a.hrHist);
    const total = all.reduce((s, [, v]) => s + v, 0);
    // A 5 bpm step counts for the part of it above the ceiling.
    const above = all.reduce((s, [k, v]) => s + v * clamp((Number(k) + 5 - cap) / 5), 0);
    return total ? above / total : null;
  }
  const laps = a.laps.filter((l) => l.hr);
  if (laps.length > 1) return laps.filter((l) => l.hr! > cap).reduce((s, l) => s + l.s, 0) / laps.reduce((s, l) => s + l.s, 0);
  return a.avgHr ? (a.avgHr > cap ? 1 : a.avgHr > cap - 5 ? 0.3 : 0) : null;
}

export type RepState = "good" | "close" | "off";
/** GPS is no more precise than this over a repetition, in s/km. */
const tolerance = (r: Rep) => (r.s >= 300 ? 3 : 5);
export function repState(r: Rep, pace: [number, number] | null): RepState | null {
  if (!pace) return null;
  const gap = Math.max(pace[0] - r.pace, r.pace - pace[1], 0);
  return gap <= tolerance(r) ? "good" : gap <= tolerance(r) + 5 ? "close" : "off";
}

/** Null for a race, strength work, or a plan with nothing measurable. */
export function scoreSession(a: Activity, { target: t, extra, partOf }: Match): Score | null {
  if (partOf || t.kind === "race" || t.kind === "strength") return null;
  const criteria: Criterion[] = [];
  const minutes = (a.durationS + extra.reduce((s, x) => s + x.durationS, 0)) / 60;
  // Stopping because it hurts is a good decision, not a missed session.
  const stopped = (a.feeling?.pain ?? 0) > 3 && t.minutes !== null && minutes < t.minutes[0] * 0.9;

  const volume = (weight: number) => {
    if (!t.minutes || stopped) return;
    const [low, high] = t.minutes;
    criteria.push({
      name: "Durée",
      weight,
      value: within(minutes, low * 0.9, high * 1.1, Math.max(high * 0.35, 20)),
      text: `${formatDuration(minutes * 60)} pour ${minutesText(t.minutes)} prévues${extra.length ? `, en ${extra.length + 1} fois` : ""}`,
    });
  };

  if (t.kind === "easy" || t.kind === "long") {
    const above = t.hrMax ? shareAbove(a, t.hrMax) : null;
    if (above !== null) {
      criteria.push({
        name: "FC",
        weight: 5,
        // A few minutes above on a hill do not matter.
        value: clamp(1 - (above - 0.1) / 0.5),
        text: above < 0.02 ? `Toujours sous ${t.hrMax} bpm` : `${Math.round(above * 100)} % du temps au-dessus de ${t.hrMax} bpm`,
      });
    }
    volume(3);
    if (t.pace && a.paceSecKm) {
      const [low, high] = t.pace;
      criteria.push({
        name: "Allure",
        weight: 2,
        // Too slow costs less than too fast: the heart rate already tells the effort.
        value: a.paceSecKm < low ? clamp(1 - Math.max(0, low - 5 - a.paceSecKm) / 35) : clamp(1 - Math.max(0, a.paceSecKm - high - 5) / 90),
        text: `${formatPace(a.paceSecKm)} /km pour ${paceText(t.pace)} prévus`,
      });
    }
  } else {
    const reps = repetitions(a.laps);
    const wanted = t.reps;
    if (wanted && !stopped) {
      const size = (r: Rep) => (wanted.s ? r.s / wanted.s : wanted.m ? r.m / wanted.m : 1);
      const right = reps.filter((r) => Math.abs(size(r) - 1) <= 0.25).length;
      const label = `${wanted.count} × ${wanted.m ? (wanted.m >= 1000 ? `${(wanted.m / 1000).toLocaleString("fr-FR")} km` : `${wanted.m} m`) : wanted.s! % 60 === 0 ? `${wanted.s! / 60} min` : `${wanted.s} s`}`;
      criteria.push({
        name: "Structure",
        weight: 2,
        value: clamp(Math.min(right, wanted.count) / wanted.count - Math.max(0, reps.length - wanted.count) / wanted.count),
        text:
          right === wanted.count && reps.length === wanted.count
            ? `${label}, comme prévu`
            : `${reps.length} bloc${reps.length > 1 ? "s" : ""} rapide${reps.length > 1 ? "s" : ""} pour ${label}`,
      });
    }
    if (t.free && !stopped) {
      criteria.push({ name: "Structure", weight: 2, value: clamp(reps.length / 5), text: `${reps.length} accélération${reps.length > 1 ? "s" : ""}` });
    }
    const pace: [number, number] | null = wanted?.pace ?? (t.free?.floor ? [t.free.floor, 420] : null);
    if (pace && reps.length) {
      const good = reps.map((r) => within(r.pace, pace[0] - tolerance(r), pace[1] + tolerance(r), 12));
      const rushed = reps.length > 1 && reps[0].pace < pace[0] - tolerance(reps[0]);
      const inside = reps.filter((r) => repState(r, pace) === "good").length;
      criteria.push({
        name: "Allures",
        weight: 3,
        value: clamp(good.reduce((s, v) => s + v, 0) / reps.length - (rushed ? 0.15 : 0)),
        text: `${inside} bloc${inside > 1 ? "s" : ""} sur ${reps.length} ${t.free ? `pas plus vite que ${formatPace(pace[0])}` : `dans l'allure visée (${paceText(pace)})`}${rushed ? ", premier trop rapide" : ""}`,
      });
    }
    const peaks = reps.filter((r) => r.max);
    if (wanted?.hrMax && peaks.length) {
      const under = peaks.filter((r) => r.max! <= wanted.hrMax! + 2).length;
      const over = Math.max(...peaks.map((r) => r.max!)) - wanted.hrMax;
      criteria.push({
        name: "FC",
        weight: 2,
        value: peaks.reduce((s, r) => s + clamp(1 - Math.max(0, r.max! - wanted.hrMax! - 2) / 15), 0) / peaks.length,
        text: under === peaks.length ? `Sous ${wanted.hrMax} bpm à chaque bloc` : `Jusqu'à ${over} bpm au-dessus des ${wanted.hrMax} prévus`,
      });
    }
    const rests = reps.flatMap((r) => (r.restS ? [r.restS] : []));
    if (wanted?.restS && rests.length) {
      const mean = rests.reduce((s, v) => s + v, 0) / rests.length;
      criteria.push({
        name: "Récupérations",
        weight: 1,
        value: within(mean, wanted.restS * 0.85, wanted.restS * 1.2, wanted.restS * 0.6),
        text: `${formatClock(mean)} en moyenne pour ${formatClock(wanted.restS)}`,
      });
    }
    if (reps.length && t.warmUpMin) {
      const apart = (test: (x: Activity) => boolean) => extra.filter(test).reduce((s, x) => s + x.durationS, 0) / 60;
      const warm = (reps[0].endS - reps[0].s) / 60 + apart((x) => x.date < a.date);
      const end = a.laps.reduce((s, l) => s + Math.max(l.e, l.s), 0);
      const cool = (end - reps[reps.length - 1].endS) / 60 + apart((x) => x.date > a.date);
      const coolWanted = t.coolDownMin ?? 0;
      criteria.push({
        name: coolWanted ? "Échauffement, retour au calme" : "Échauffement",
        weight: 1,
        value: clamp(warm / (t.warmUpMin * 0.85)) * (coolWanted ? 0.6 : 1) + (coolWanted ? clamp(cool / (coolWanted * 0.7)) * 0.4 : 0),
        text: `${Math.round(warm)} min pour ${t.warmUpMin}${coolWanted ? `, puis ${Math.round(cool)} min pour ${coolWanted}` : ""}`,
      });
    }
    volume(1);
  }

  // The duration alone says too little to give a mark.
  const weight = criteria.reduce((s, c) => s + c.weight, 0);
  if (criteria.length < 2) return null;
  const total = Math.round((criteria.reduce((s, c) => s + c.value * c.weight, 0) / weight) * 100) / 10;
  // What cost the most points.
  const worst = [...criteria].sort((x, y) => (1 - y.value) * y.weight - (1 - x.value) * x.weight)[0];
  const lost = ((1 - worst.value) * worst.weight * 10) / weight;
  const verdict = stopped
    ? "Écourtée pour une gêne : bonne décision."
    : total >= 8.5
      ? "Séance respectée."
      : `${total >= 5 ? "Dans l'esprit" : "Loin de ce qui était prévu"}.${lost >= 0.8 ? ` À revoir : ${THE[worst.name] ?? worst.name.toLowerCase()}` : ""}.`;
  return { total, verdict, criteria };
}

/* ------------------------------ Around today ------------------------------ */

/** Sessions still to come, soonest first. */
export function upcoming(plan: PlannedSession[], matches: Map<string, Match>, now = new Date()) {
  const done = new Set([...matches.values()].map((m) => m.planned.id));
  return plan
    .flatMap((planned) => {
      const target = readPlan(planned);
      return target && !done.has(planned.id) && midnight(planned.start) >= midnight(now) ? [{ planned, target }] : [];
    })
    .sort((a, b) => a.planned.start.getTime() - b.planned.start.getTime());
}

export interface Adherence {
  done: number;
  planned: number;
  /** Mean of the scores, out of 10. */
  score: number | null;
  scored: number;
  /** The criterion that costs the most, and its average out of 10. */
  weakest: { name: string; value: number } | null;
}

/** Runs done against runs planned between two dates, and how well. */
export function adherence(plan: PlannedSession[], matches: Map<string, Match>, activities: Activity[], from: Date, to: Date): Adherence | null {
  const wanted = plan.filter((p) => p.start >= from && p.start < to && !["strength", undefined].includes(readPlan(p)?.kind));
  if (!wanted.length) return null;
  const ids = new Set(wanted.map((p) => p.id));
  const done = [...matches].filter(([, m]) => ids.has(m.planned.id) && !m.partOf);
  const byId = new Map(activities.map((a) => [a.id, a]));
  const scores = done.flatMap(([id, m]) => {
    const a = byId.get(id);
    return (a && scoreSession(a, m)) || [];
  });
  const lost = new Map<string, { value: number; n: number; cost: number }>();
  for (const s of scores)
    for (const c of s.criteria) {
      const e = lost.get(c.name) ?? { value: 0, n: 0, cost: 0 };
      lost.set(c.name, { value: e.value + c.value, n: e.n + 1, cost: e.cost + (1 - c.value) * c.weight });
    }
  const weakest = [...lost].sort((x, y) => y[1].cost - x[1].cost)[0];
  return {
    done: done.length,
    planned: wanted.length,
    score: scores.length ? Math.round((scores.reduce((s, x) => s + x.total, 0) / scores.length) * 10) / 10 : null,
    scored: scores.length,
    weakest: weakest && scores.length >= 3 && weakest[1].value / weakest[1].n < 0.8 ? { name: weakest[0], value: Math.round((weakest[1].value / weakest[1].n) * 100) / 10 } : null,
  };
}

/** One line: "40 min · 5:45-6:15 /km · FC sous 150". */
export function describeTarget(t: Target): string {
  const reps =
    t.reps &&
    `${t.reps.count > 1 ? `${t.reps.count} × ` : ""}${t.reps.m ? (t.reps.m >= 1000 ? `${(t.reps.m / 1000).toLocaleString("fr-FR")} km` : `${t.reps.m} m`) : formatDuration(t.reps.s ?? 0)}${t.reps.pace ? ` à ${paceText(t.reps.pace)}` : ""}`;
  return [reps, t.free && `${t.free.minutes} min de fartlek`, t.minutes && minutesText(t.minutes), t.pace && `${paceText(t.pace)} /km`, t.hrMax && `FC sous ${t.hrMax}`]
    .filter(Boolean)
    .join(" · ");
}

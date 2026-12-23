import { CalendarCheck } from "@phosphor-icons/react";
import { useMemo } from "react";
import { Ring } from "../../components/Ring";
import { useData } from "../../data/context";
import type { Activity } from "../../data/types";
import { formatTime } from "../../lib/format";
import { adherence, describeTarget, matchPlan, repState, scoreSession, upcoming, type Match, type RepState, type Target } from "../../lib/plan";
import { weekStart } from "../../lib/sport";
import { repetitions, type Rep } from "../../lib/training";
import { useHeart } from "./shared";

export function usePlan() {
  const { plan, activities } = useData();
  const h = useHeart();
  const matches = useMemo(() => matchPlan(plan, activities, h), [plan, activities, h]);
  return { plan, matches };
}

/** Without the emojis and the shoes: "🔑 Seuil 3 × 8 min · 👟 Route" → "Seuil 3 × 8 min". */
export const planTitle = (title: string) =>
  title
    .replace(/\s*·\s*👟.*$/u, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .trim();
const shoes = (title: string) => title.match(/👟\s*(.+)$/u)?.[1].trim() ?? null;

const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
function when(date: Date): string {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(new Date())) / 86_400_000);
  return `${days === 0 ? "Aujourd'hui" : days === 1 ? "Demain" : weekday.format(date).replace(/^./, (c) => c.toUpperCase())}, ${formatTime(date)}`;
}

/** The next run of the plan, with its instructions, and where the week stands. */
export function NextSession() {
  const { activities } = useData();
  const { plan, matches } = usePlan();
  const next = upcoming(plan, matches).find((u) => u.target.kind !== "strength");
  if (!next) return null;
  const { planned, target } = next;
  const monday = weekStart(new Date());
  const week = adherence(plan, matches, activities, monday, new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7));
  const text = (planned.description ?? "")
    .split("\n")
    .slice(target.block ? 1 : 0)
    .join("\n")
    .trim();
  const pair = shoes(planned.title);
  return (
    <div className="card">
      <p className="card-title">Prochaine séance · {when(planned.start)}</p>
      <p className="shape-title">{planTitle(planned.title)}</p>
      <p className="secondary" style={{ fontSize: 15, marginTop: 2 }}>
        {describeTarget(target)}
        {pair && ` · ${pair}`}
      </p>
      {text && (
        <details className="instructions">
          <summary>Consignes</summary>
          <p>{text}</p>
        </details>
      )}
      {(target.block || week) && (
        <p className="hint" style={{ margin: "10px 0 0" }}>
          {[
            target.block && `${target.block}${target.week !== null ? `, semaine ${target.week}${target.weeks ? ` sur ${target.weeks}` : ""}` : ""}`,
            week && `${week.done} sortie${week.done > 1 ? "s" : ""} faite${week.done > 1 ? "s" : ""} sur ${week.planned} cette semaine`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

/** The last 28 days against the plan. */
export function PlanTrend() {
  const { activities } = useData();
  const { plan, matches } = usePlan();
  const now = new Date();
  const a = useMemo(
    () => adherence(plan, matches, activities, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 28), new Date(now.getFullYear(), now.getMonth(), now.getDate())),
    [plan, matches, activities],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return null;
  return (
    <section className="section">
      <div className="section-header">
        <h2>Respect du plan</h2>
        <span className="secondary">28 jours</span>
      </div>
      <div className="card">
        <div className="hero-row">
          <div>
            <p className="shape-title">
              {a.done} sortie{a.done > 1 ? "s" : ""} sur {a.planned}
            </p>
            <p className="secondary" style={{ fontSize: 15, marginTop: 4 }}>
              {a.score === null
                ? "Pas encore de séance notée."
                : a.weakest
                  ? `Ce qui te coûte le plus : ${a.weakest.name === "FC" ? "la FC trop haute" : a.weakest.name.toLowerCase()} (${a.weakest.value.toLocaleString("fr-FR")}/10).`
                  : `Note moyenne sur ${a.scored} séance${a.scored > 1 ? "s" : ""}, sans point faible net.`}
            </p>
          </div>
          {a.score !== null && <Ring progress={a.score / 10} text={a.score.toLocaleString("fr-FR")} label={`Note moyenne : ${a.score} sur 10`} />}
        </div>
      </div>
    </section>
  );
}

type Block = { min: number; kind: "easy" | "work" | "rest"; state?: RepState | null };

function plannedBlocks(t: Target): Block[] {
  if (!t.reps) return [];
  const { count, s, m, pace, restS } = t.reps;
  const work = (s ?? (m && pace ? (m / 1000) * ((pace[0] + pace[1]) / 2) : 0)) / 60;
  if (!work) return [];
  return [
    ...(t.warmUpMin ? [{ min: t.warmUpMin, kind: "easy" as const }] : []),
    ...Array.from({ length: count }, (_, i): Block[] => [{ min: work, kind: "work" }, ...(i < count - 1 ? [{ min: (restS ?? 60) / 60, kind: "rest" as const }] : [])]).flat(),
    ...(t.coolDownMin ? [{ min: t.coolDownMin, kind: "easy" as const }] : []),
  ];
}

function doneBlocks(a: Activity, reps: Rep[], t: Target): Block[] {
  const end = a.laps.reduce((s, l) => s + Math.max(l.e, l.s), 0);
  const last = reps[reps.length - 1];
  return [
    { min: (reps[0].endS - reps[0].s) / 60, kind: "easy" },
    ...reps.flatMap((r): Block[] => [{ min: r.s / 60, kind: "work", state: repState(r, t.reps!.pace) }, ...(r.restS ? [{ min: r.restS / 60, kind: "rest" as const }] : [])]),
    { min: (end - last.endS) / 60, kind: "easy" },
  ];
}

/** Planned blocks above, what was run below, on the same scale. */
function Frieze({ a, t }: { a: Activity; t: Target }) {
  const reps = repetitions(a.laps);
  const planned = plannedBlocks(t);
  if (!planned.length || !reps.length) return null;
  const done = doneBlocks(a, reps, t);
  const sum = (b: Block[]) => b.reduce((s, x) => s + x.min, 0);
  const scale = Math.max(sum(planned), sum(done));
  const row = (name: string, blocks: Block[]) => (
    <div className="frieze-row">
      <span>{name}</span>
      <div style={{ width: `${(sum(blocks) / scale) * 100}%` }}>
        {blocks.map((b, i) => (
          <i key={i} className={`${b.kind}${b.state ? ` ${b.state}` : ""}`} style={{ flexGrow: b.min }} />
        ))}
      </div>
    </div>
  );
  return (
    <div className="frieze" role="img" aria-label={`Prévu : ${Math.round(sum(planned))} min. Réalisé : ${Math.round(sum(done))} min.`}>
      {row("Prévu", planned)}
      {row("Réalisé", done)}
      <p className="frieze-legend">
        <i className="good" /> dans l'allure <i className="close" /> proche <i className="off" /> à côté
      </p>
    </div>
  );
}

/** The session against what the plan asked for. */
export function ScoreCard({ a, match }: { a: Activity; match: Match }) {
  const score = scoreSession(a, match);
  const { planned, target } = match;
  // Only what cost points is spelled out; the rest folds into one line.
  const missed = score?.criteria.filter((c) => c.value < 0.85) ?? [];
  if (match.partOf)
    return (
      <p className="hint" style={{ margin: "0 4px 12px" }}>
        Suite de ta séance du jour : comptée avec elle.
      </p>
    );
  if (target.kind === "race") return null;
  return (
    <div className="card">
      <div className="hero-row">
        <div>
          <p className="card-title">
            <CalendarCheck size={16} weight="fill" aria-hidden style={{ verticalAlign: "-2px" }} /> Prévu : {planTitle(planned.title)}
          </p>
          <p className="shape-title">{score ? score.verdict : describeTarget(target)}</p>
        </div>
        {score && <Ring progress={score.total / 10} text={score.total.toLocaleString("fr-FR")} label={`Note : ${score.total} sur 10`} />}
      </div>
      {target.kind === "quality" && <Frieze a={a} t={target} />}
      {score && missed.length > 0 && (
        <ul className="criteria">
          {missed.map((c) => (
            <li key={c.name}>
              <span>
                <b>{c.name}</b>
                <span className="num">{Math.round(c.value * 10)}/10</span>
              </span>
              <span className="criterion-bar" aria-hidden>
                <i style={{ width: `${Math.max(3, c.value * 100)}%` }} />
              </span>
              <span className="secondary">{c.text}</span>
            </li>
          ))}
        </ul>
      )}
      {score && missed.length < score.criteria.length && (
        <details className="instructions">
          <summary>
            Respecté : {score.criteria.length - missed.length} critères sur {score.criteria.length}
          </summary>
          <p>
            {score.criteria
              .filter((c) => !missed.includes(c))
              .map((c) => `${c.name} : ${c.text.replace(/^./, (l) => l.toLowerCase())}`)
              .join("\n")}
          </p>
        </details>
      )}
    </div>
  );
}

/** Whether the plan covers that day, so "hors plan" means something. */
export function planCovers(plan: { start: Date }[], date: Date): boolean {
  return plan.some((p) => Math.abs(p.start.getTime() - date.getTime()) < 5 * 86_400_000);
}

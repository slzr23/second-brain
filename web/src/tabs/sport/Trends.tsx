import { BatteryCharging, Bed, Flag, Heartbeat, Moon, type Icon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { PaceChart, VolumeBars, type VolumePoint } from "../../charts/sport";
import { Segmented } from "../../components/Segmented";
import { useData } from "../../data/context";
import { formatClock, formatDuration, formatPace, formatShortDay } from "../../lib/format";
import { useRoute } from "../../lib/route";
import {
  byMonth,
  byWeek,
  DISTANCE_LABEL,
  DISTANCES,
  healthLinks,
  intensity,
  loadBalance,
  paceSeries,
  paceTrend,
  predict,
  recentBests,
  restingTrend,
  ZONE_NAMES,
  zoneBounds,
  type Bucket,
  type Comparison,
  type Distance,
} from "../../lib/training";
import { MonthCard, PaceVerdict } from "./Home";
import { PlanTrend } from "./Plan";
import { SportSwitch, useHeart } from "./shared";

const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "numeric" });
const longDay = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });
const month = new Intl.DateTimeFormat("fr-FR", { month: "short" });
const monthYear = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

function Progression() {
  const { activities } = useData();
  const h = useHeart();
  const trend = useMemo(() => paceTrend(activities, h), [activities, h]);
  const points = useMemo(() => paceSeries(activities, h).filter((p) => Date.now() - p.date.getTime() < 200 * 86_400_000), [activities, h]);
  return (
    <section className="section" style={{ marginTop: 0 }}>
      <div className="section-header">
        <h2>Allure</h2>
      </div>
      <div className="card">
        {trend && points.length > 1 ? (
          <>
            <p className="card-title">Footing à {trend.hr} bpm</p>
            <p className="hero-value num">
              {formatPace(trend.now)}
              <span className="unit">/km</span>
            </p>
            <PaceVerdict diff={trend.diff} />
            <PaceChart points={points} />
            {trend.tempDiff !== null && trend.diff !== null && Math.abs(trend.tempDiff) >= 5 && (
              <p className="hint" style={{ margin: "10px 0 0" }}>
                {trend.tempDiff < 0 ? "−" : "+"}
                {Math.abs(trend.tempDiff)} °C vs avant
              </p>
            )}
          </>
        ) : (
          <p className="empty">Pas assez de footings avec FC.</p>
        )}
        <MonthCard bare />
      </div>
    </section>
  );
}

const MEASURES = [
  { id: "km", label: "Km" },
  { id: "sessions", label: "Séances" },
  { id: "load", label: "Charge" },
] as const;
type Measure = (typeof MEASURES)[number]["id"];

function Volume() {
  const { activities } = useData();
  const h = useHeart();
  const [unit, setUnit] = useState<"week" | "month">("week");
  const [measure, setMeasure] = useState<Measure>("km");
  const buckets = useMemo(() => (unit === "week" ? byWeek(activities, h, 12) : byMonth(activities, h, 12)), [activities, h, unit]);
  const text = (b: Bucket) => (measure === "km" ? `${Math.round(b.km)} km` : measure === "sessions" ? `${b.sessions} séance${b.sessions > 1 ? "s" : ""}` : `charge ${b.load}`);
  const data: VolumePoint[] = buckets.map((b) => ({
    label: unit === "week" ? dayMonth.format(b.start) : month.format(b.start).replace(".", ""),
    title: unit === "week" ? `Semaine du ${longDay.format(b.start)}` : monthYear.format(b.start),
    value: b[measure],
    text: text(b),
  }));
  const past = buckets.slice(0, -1);
  const average = past.reduce((s, b) => s + b[measure], 0) / past.length;
  return (
    <section className="section">
      <div className="section-header">
        <h2>Volume</h2>
        <span className="secondary">
          {Math.round(average)} {measure === "km" ? "km" : measure === "sessions" ? "séances" : ""} en moyenne
        </span>
      </div>
      <div className="card">
        <Segmented
          id="volume-unit"
          label="Période"
          options={[
            { id: "week", label: "Par semaine" },
            { id: "month", label: "Par mois" },
          ]}
          value={unit}
          onChange={setUnit}
        />
        <div className="filter-chips" role="group" aria-label="Mesure" style={{ margin: "12px 0 0", padding: 0 }}>
          {MEASURES.map((m) => (
            <button key={m.id} className="filter-chip" aria-pressed={measure === m.id} onClick={() => setMeasure(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <VolumeBars data={data} />
        {measure === "load" && (
          <p className="hint" style={{ margin: "10px 0 0" }}>
            Charge : 60 ≈ footing 45 min · 120 ≈ 10 km.
          </p>
        )}
      </div>
    </section>
  );
}

const BALANCE = {
  low: "Légère",
  ok: "Normale",
  high: "En hausse",
  risk: "Trop haute · alléger",
} as const;

function Load() {
  const { activities } = useData();
  const h = useHeart();
  const balance = useMemo(() => loadBalance(activities, h), [activities, h]);
  const mix = useMemo(() => intensity(activities, h), [activities, h]);
  if (!balance && !mix) return null;
  const bounds = zoneBounds(h);
  return (
    <section className="section">
      <div className="section-header">
        <h2>Charge</h2>
        <span className="secondary">28 jours</span>
      </div>
      <div className="card">
        {balance && (
          <>
            <p className="card-title">7 jours</p>
            <p className="shape-title">{BALANCE[balance.state]}</p>
            <div className="gauge" role="img" aria-label={`Charge 7 jours : ${Math.round(balance.ratio * 100)} % de l'habitude`}>
              <i className="gauge-ok" />
              <b style={{ left: `${Math.min(100, (balance.ratio / 2) * 100)}%` }} />
            </div>
            <div className="gauge-labels" aria-hidden>
              <span>légère</span>
              <span>normale</span>
              <span>double</span>
            </div>
          </>
        )}
        {mix && (
          <div className={balance ? "divided" : undefined}>
            <p className="card-title">Zones</p>
            <p className="shape-title">{Math.round(mix.easy * 100)} % en endurance</p>
            <div className="stack" role="img" aria-label={mix.zones.map((s, i) => `Z${i + 1} ${Math.round((s / mix.total) * 100)} %`).join(", ")}>
              {mix.zones.map((s, i) => s > 0 && <span key={i} className={`z${i + 1}`} style={{ flexGrow: s / mix.total }} />)}
            </div>
            <p className="secondary" style={{ fontSize: 15, marginTop: 8 }}>
              Cible 80 %{mix.easy < 0.75 && ` · footings sous ${bounds[2]} bpm`}
            </p>
            <details className="instructions">
              <summary>Temps par zone</summary>
              <ul className="legend">
                {mix.zones.map((s, i) => (
                  <li key={i} className={`z${i + 1}`}>
                    <span className="dot" />
                    <span>
                      {ZONE_NAMES[i]} <span className="secondary">{i === 4 ? `${bounds[4]} et plus` : i === 0 ? `sous ${bounds[1]}` : `${bounds[i]}-${bounds[i + 1] - 1}`}</span>
                    </span>
                    <span className="num">{formatDuration(s)}</span>
                    <span className="pct num">{Math.round((s / mix.total) * 100)} %</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}
      </div>
    </section>
  );
}

function Races() {
  const { activities, profile } = useData();
  const { navigate } = useRoute();
  const efforts = useMemo(() => recentBests(activities, profile), [activities, profile]);
  const goal = profile?.goal ?? null;
  const days = goal ? Math.ceil((new Date(`${goal.date}T09:00`).getTime() - Date.now()) / 86_400_000) : 0;
  const expected = goal ? predict(efforts, DISTANCES[goal.distance]) : null;
  const margin = goal && expected ? Math.round(goal.targetS - expected.s) : null;
  return (
    <section className="section">
      <div className="section-header">
        <h2>Course</h2>
        <button className="link" onClick={() => navigate({ tab: "sport", path: ["profil"] })}>
          {goal ? "Modifier" : "Mon profil"}
        </button>
      </div>
      {goal && days >= 0 ? (
        <div className="card">
          <p className="card-title">
            {goal.name} · {days === 0 ? "aujourd'hui" : `J-${days}`}
          </p>
          {expected && margin !== null ? (
            <>
              <p className="hero-value num">{formatClock(expected.s)}</p>
              <p className={`verdict ${margin >= 0 ? "good" : "bad"}`}>
                {margin >= 0 ? `−${formatClock(margin)}` : `+${formatClock(-margin)}`} <span>objectif {formatClock(goal.targetS)}</span>
              </p>
              <p className="hint" style={{ margin: "8px 0 0" }}>
                Base {DISTANCE_LABEL[expected.from.distance].toLowerCase()} {formatClock(expected.from.s)} ({expected.from.official ? "officiel" : "montre"}) ·{" "}
                {formatPace(goal.targetS / (DISTANCES[goal.distance] / 1000))} /km
              </p>
            </>
          ) : (
            <p className="empty">Pas de 5 ou 10 km récent.</p>
          )}
        </div>
      ) : (
        <button className="card tap-card" onClick={() => navigate({ tab: "sport", path: ["profil"] })}>
          <p className="shape-title">Ajouter une course</p>
        </button>
      )}
      {efforts.length > 0 && (
        <ul className="list" style={{ marginTop: 12 }}>
          {(Object.keys(DISTANCES) as Distance[]).map((d) => {
            const best = efforts.find((e) => e.distance === d);
            const guess = predict(
              efforts.filter((e) => e.distance !== d),
              DISTANCES[d],
            );
            if (!best && !guess) return null;
            return (
              <li key={d} className="list-row">
                <span className="avatar tone-sport" aria-hidden>
                  <Flag size={20} weight="fill" />
                </span>
                <span className="list-row-body">
                  <span className="list-row-title">{DISTANCE_LABEL[d]}</span>
                  <span className="list-row-sub">{best ? `${best.official ? "officiel" : "montre"}, ${formatShortDay(best.date)}` : "pas de chrono récent"}</span>
                </span>
                <span className="value-stack">
                  <span className="list-row-value num">{best ? formatClock(best.s) : "–"}</span>
                  {guess && (!best || guess.s < best.s - 10) && <span className="list-row-sub num">possible {formatClock(guess.s)}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">« Officiel 42:10 » dans la description Strava remplace le temps montre.</p>
    </section>
  );
}

const signed = (n: number, digits = 0) => `${n < 0 ? "−" : "+"}${Math.abs(n).toLocaleString("fr-FR", { maximumFractionDigits: digits })}`;

/** What the body says about training. A link with no clear effect is not shown at all. */
function Health() {
  const { activities, health } = useData();
  const h = useHeart();
  const links = useMemo(() => healthLinks(activities, health, h), [activities, health, h]);
  const rest = useMemo(() => restingTrend(health), [health]);
  const line = (c: Comparison | null, clear: (c: Comparison) => string) => (c?.clear ? clear(c) : null);
  const rows: { icon: Icon; tone: string; title: string | null; sub: string }[] = [
    {
      icon: Heartbeat,
      tone: "var(--red)",
      title: rest ? (Math.abs(rest.diff) < 2 ? `FC repos ${rest.now} bpm` : `FC repos ${rest.now} bpm (${signed(rest.diff)})`) : null,
      sub: rest ? (rest.diff >= 3 ? "Fatigue possible" : rest.diff <= -2 ? "Récupération en hausse" : "Stable sur 4 semaines") : "",
    },
    {
      icon: Moon,
      tone: "var(--indigo)",
      title: line(links.sleepOnPace, (c) => `Nuit de 7 h+ : ${Math.round(Math.abs(c.diff))} s/km ${c.diff < 0 ? "plus vite" : "plus lent"}`),
      sub: links.sleepOnPace ? `${links.sleepOnPace.nA} bonnes nuits · ${links.sleepOnPace.nB} courtes` : "",
    },
    {
      icon: Bed,
      tone: "var(--blue)",
      title: line(links.eveningOnSleep, (c) => `Séance après 20 h : ${signed(Math.round(c.diff))} min de sommeil`),
      sub: links.eveningOnSleep ? `${links.eveningOnSleep.nA} soirs · ${links.eveningOnSleep.nB} autres` : "",
    },
    {
      icon: BatteryCharging,
      tone: "var(--green)",
      title: line(links.loadOnRest, (c) => `Lendemain de grosse séance : FC repos ${signed(c.diff, 1)} bpm`),
      sub: links.loadOnRest ? `${links.loadOnRest.nA} lendemains · ${links.loadOnRest.nB} autres` : "",
    },
  ];
  const known = rows.filter((r) => r.title);
  if (!known.length) return null;
  return (
    <section className="section">
      <div className="section-header">
        <h2>Récupération</h2>
      </div>
      <ul className="list">
        {known.map((r) => (
          <li key={r.title} className="list-row alert-row">
            <span className="avatar" style={{ ["--tone" as string]: r.tone }} aria-hidden>
              <r.icon size={20} weight="fill" />
            </span>
            <span className="list-row-body">
              <span className="list-row-title">{r.title}</span>
              <span className="list-row-sub">{r.sub}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Trends() {
  return (
    <>
      <SportSwitch value="tendances" />
      <Progression />
      <Volume />
      <Load />
      <PlanTrend />
      <Races />
      <Health />
    </>
  );
}

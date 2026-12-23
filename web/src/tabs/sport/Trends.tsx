import { BatteryCharging, Bed, Flag, Gauge, Heartbeat, Moon, type Icon } from "@phosphor-icons/react";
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
        <h2>Progression</h2>
      </div>
      <div className="card">
        {trend && points.length > 1 ? (
          <>
            <p className="card-title">Allure en footing, ramenée à {trend.hr} bpm</p>
            <p className="hero-value num">
              {formatPace(trend.now)}
              <span className="unit">/km</span>
            </p>
            <PaceVerdict diff={trend.diff} />
            <PaceChart points={points} />
            <p className="hint" style={{ margin: "10px 0 0" }}>
              Plus la courbe monte, plus tu cours vite pour le même effort. Un point par footing, la ligne suit tes 4 dernières semaines.
              {trend.tempDiff !== null && trend.diff !== null && Math.abs(trend.tempDiff) >= 5
                ? ` Il fait ${Math.abs(trend.tempDiff)} °C de ${trend.tempDiff < 0 ? "moins qu'avant, ce qui aide aussi" : "plus qu'avant, ce qui ralentit"}.`
                : ""}
            </p>
          </>
        ) : (
          <p className="empty">Il faut quelques footings avec la fréquence cardiaque pour tracer ta progression.</p>
        )}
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
            La charge pèse chaque minute selon ta fréquence cardiaque : environ 60 pour un footing de 45 min, 120 pour un 10 km de course.
          </p>
        )}
      </div>
    </section>
  );
}

const BALANCE = {
  low: { title: "Semaine légère", text: "Bien pour récupérer. Si ça dure, tu perds un peu de forme." },
  ok: { title: "Charge bien dosée", text: "Tu restes proche de ton habitude : c'est là qu'on progresse sans se blesser." },
  high: { title: "Tu montes en charge", text: "Plus que ton habitude récente. Garde la semaine prochaine au même niveau." },
  risk: { title: "Trop, trop vite", text: "Bien plus que ton habitude, et une de tes plus grosses semaines. Allège les prochains jours." },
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
        <h2>Équilibre</h2>
        <span className="secondary">28 jours</span>
      </div>
      {balance && (
        <div className="card">
          <p className="card-title">Tes 7 derniers jours</p>
          <p className="shape-title">{BALANCE[balance.state].title}</p>
          <div className="gauge" role="img" aria-label={`Charge des 7 derniers jours : ${Math.round(balance.ratio * 100)} % de ton habitude`}>
            <i className="gauge-ok" />
            <b style={{ left: `${Math.min(100, (balance.ratio / 2) * 100)}%` }} />
          </div>
          <div className="gauge-labels" aria-hidden>
            <span>légère</span>
            <span>habituelle</span>
            <span>double</span>
          </div>
          <p className="secondary" style={{ fontSize: 15, marginTop: 8 }}>
            {BALANCE[balance.state].text}
          </p>
        </div>
      )}
      {mix && (
        <div className="card">
          <p className="card-title">Répartition de tes courses</p>
          <p className="shape-title">{Math.round(mix.easy * 100)} % en endurance</p>
          <div className="stack" role="img" aria-label={mix.zones.map((s, i) => `Z${i + 1} ${Math.round((s / mix.total) * 100)} %`).join(", ")}>
            {mix.zones.map((s, i) => s > 0 && <span key={i} className={`z${i + 1}`} style={{ flexGrow: s / mix.total }} />)}
          </div>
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
          <p className="hint" style={{ margin: "10px 0 0" }}>
            {mix.easy >= 0.75
              ? "Tu es proche des 80 % d'endurance souvent conseillés."
              : `Vise plutôt 80 % en endurance : tes footings montent souvent au-dessus de ${bounds[2]} bpm.`}
          </p>
        </div>
      )}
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
        <h2>Objectif et chronos</h2>
        <button className="link" onClick={() => navigate({ tab: "sport", path: ["profil"] })}>
          {goal ? "Modifier" : "Mon profil"}
        </button>
      </div>
      {goal && days >= 0 ? (
        <div className="card">
          <p className="card-title">
            {goal.name} · {days === 0 ? "aujourd'hui" : `dans ${days} jours`}
          </p>
          {expected && margin !== null ? (
            <>
              <p className="hero-value num">{formatClock(expected.s)}</p>
              <p className={`verdict ${margin >= 0 ? "good" : "bad"}`}>
                {margin >= 0 ? `${formatClock(margin)} sous ton objectif` : `${formatClock(-margin)} de trop pour ton objectif`} <span>de {formatClock(goal.targetS)}</span>
              </p>
              <p className="hint" style={{ margin: "8px 0 0" }}>
                Estimé depuis ton {DISTANCE_LABEL[expected.from.distance].toLowerCase()} en {formatClock(expected.from.s)} (
                {expected.from.official ? "temps officiel" : "temps de la montre"}), si tu fais les sorties longues qui vont avec. Allure à tenir :{" "}
                {formatPace(goal.targetS / (DISTANCES[goal.distance] / 1000))} /km.
              </p>
            </>
          ) : (
            <p className="empty">Il me faut un 5 km ou un 10 km récent pour estimer ton chrono.</p>
          )}
        </div>
      ) : (
        <button className="card tap-card" onClick={() => navigate({ tab: "sport", path: ["profil"] })}>
          <p className="shape-title">Ajoute ta prochaine course</p>
          <p className="secondary" style={{ fontSize: 15 }}>
            Je te dirai si tu es dans les temps, d'après tes chronos récents.
          </p>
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
      <p className="hint">
        Meilleurs temps des 5 derniers mois. « Possible » vient de tes autres distances. Écris « Officiel 42:10 » dans la description Strava d'une course pour que l'app préfère ce
        temps à celui de la montre.
      </p>
    </section>
  );
}

const minutes = (m: number) => `${Math.round(Math.abs(m))} min`;

function Health() {
  const { activities, health } = useData();
  const h = useHeart();
  const links = useMemo(() => healthLinks(activities, health, h), [activities, health, h]);
  const rest = useMemo(() => restingTrend(health), [health]);
  const line = (c: Comparison | null, clear: (c: Comparison) => string, none: string) => (c ? (c.clear ? clear(c) : none) : null);
  const rows: { icon: Icon; tone: string; title: string | null; sub: string }[] = [
    {
      icon: Heartbeat,
      tone: "var(--red)",
      title: rest
        ? Math.abs(rest.diff) < 2
          ? `FC au repos stable, à ${rest.now} bpm`
          : `FC au repos à ${rest.now} bpm, ${Math.abs(rest.diff)} de ${rest.diff < 0 ? "moins" : "plus"} que d'habitude`
        : null,
      sub: rest
        ? rest.diff >= 3
          ? "Signe de fatigue ou de maladie qui couve."
          : rest.diff <= -2
            ? "Bon signe : tu récupères ou tu progresses."
            : "Comparé aux 4 semaines d'avant."
        : "FC au repos, sur 7 jours",
    },
    {
      icon: Moon,
      tone: "var(--indigo)",
      title: line(
        links.sleepOnPace,
        (c) => `Après 7 h de sommeil, tu cours ${Math.round(Math.abs(c.diff))} s/km plus ${c.diff < 0 ? "vite" : "lentement"} à FC égale`,
        "Ton sommeil ne change pas nettement ton allure",
      ),
      sub: links.sleepOnPace
        ? `${links.sleepOnPace.nA} footings après une bonne nuit, ${links.sleepOnPace.nB} après une courte`
        : `Sommeil et allure : ${links.matchedRuns} footing${links.matchedRuns > 1 ? "s" : ""} avec la nuit d'avant`,
    },
    {
      icon: Bed,
      tone: "var(--blue)",
      title: line(
        links.eveningOnSleep,
        (c) => `Une séance finie après 20 h te coûte ${c.diff < 0 ? `${minutes(c.diff)} de sommeil` : "rien : tu dors même plus"}`,
        "Courir le soir ne change pas nettement ton sommeil",
      ),
      sub: links.eveningOnSleep
        ? `${links.eveningOnSleep.nA} nuits après une séance du soir, ${links.eveningOnSleep.nB} autres`
        : `Séances du soir et sommeil : ${links.nights} nuit${links.nights > 1 ? "s" : ""}`,
    },
    {
      icon: BatteryCharging,
      tone: "var(--green)",
      title: line(
        links.loadOnRest,
        (c) =>
          `Le lendemain d'une grosse séance, ta FC au repos ${c.diff > 0 ? "monte" : "baisse"} de ${Math.abs(c.diff).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} bpm`,
        "Tes grosses séances ne se voient pas nettement sur ta FC au repos du lendemain",
      ),
      sub: links.loadOnRest ? `${links.loadOnRest.nA} lendemains de grosse séance, ${links.loadOnRest.nB} autres matins` : "Récupération : FC au repos du lendemain",
    },
  ];
  const known = rows.filter((r) => r.title);
  const waiting = rows.filter((r) => !r.title);
  return (
    <section className="section">
      <div className="section-header">
        <h2>Santé et entraînement</h2>
      </div>
      {known.length > 0 && (
        <ul className="list">
          {known.map((r) => (
            <li key={r.sub} className="list-row alert-row">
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
      )}
      {waiting.length > 0 && (
        <div className="card" style={{ marginTop: known.length ? 12 : 0 }}>
          <p className="card-title">En attente de données</p>
          {waiting.map((r) => (
            <p key={r.sub} className="waiting">
              <Gauge size={16} aria-hidden /> {r.sub}
            </p>
          ))}
          <p className="hint" style={{ margin: "6px 0 0" }}>
            Il faut au moins 4 cas de chaque côté pour comparer.
          </p>
        </div>
      )}
      <p className="hint">
        Je n'affiche un écart que s'il dépasse nettement tes variations habituelles. Deux choses qui vont ensemble : l'une n'est pas forcément la cause de l'autre.
      </p>
    </section>
  );
}

export function Trends() {
  return (
    <>
      <SportSwitch value="tendances" />
      <Progression />
      <section className="section">
        <MonthCard />
      </section>
      <Volume />
      <Load />
      <PlanTrend />
      <Races />
      <Health />
    </>
  );
}

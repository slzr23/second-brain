import NumberFlow from "@number-flow/react";
import { ArrowRight, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { useMemo } from "react";
import { PaceChart } from "../../charts/sport";
import { WeekBars } from "../../charts/WeekBars";
import { Hydration } from "../../components/Hydration";
import { Ring } from "../../components/Ring";
import { Sleep } from "../../components/Sleep";
import { useData } from "../../data/context";
import { formatDuration, formatPace } from "../../lib/format";
import { useRoute } from "../../lib/route";
import { weekFromActivities } from "../../lib/sport";
import { findings, monthComparison, paceSeries, paceTrend, readiness } from "../../lib/training";
import { ActivityRow, Delta, SportSwitch, useHeart } from "./shared";
import { NextSession } from "./Plan";
import { StrengthCard } from "./Strength";

const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Last night, resting heart rate and recent load, in one line of advice. */
function Today() {
  const { activities, health } = useData();
  const h = useHeart();
  const r = readiness(activities, health, h);
  if (!r) return null;
  return (
    <div className={`card shape shape-${r.level}`}>
      <p className="card-title">Ta forme ce matin</p>
      <p className="shape-title">{r.title}</p>
      <ul className="shape-reasons">
        {r.reasons.map((x) => (
          <li key={x.text}>
            {x.good ? <CheckCircle size={18} weight="fill" className="ok" aria-hidden /> : <WarningCircle size={18} weight="fill" className="ko" aria-hidden />}
            {x.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Week() {
  const { activities } = useData();
  const week = weekFromActivities(activities);
  if (!week) {
    return (
      <div className="card">
        <p className="card-title">Cette semaine</p>
        <p className="empty">Ton bilan apparaîtra après ta première sortie synchronisée depuis Strava.</p>
      </div>
    );
  }
  return (
    <div className="card">
      <div className="hero-row">
        <div>
          <p className="card-title">Cette semaine</p>
          <p className="hero-value">
            <NumberFlow value={week.volumeKm} locales="fr-FR" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
            <span className="unit">km</span>
          </p>
          <p className="secondary" style={{ fontSize: 15 }}>
            {week.goalKm} km en moyenne sur 4 semaines
          </p>
        </div>
        {week.goalKm > 0 && <Ring progress={week.volumeKm / week.goalKm} label={`${Math.round((week.volumeKm / week.goalKm) * 100)} % de ta moyenne`} />}
      </div>
      <WeekBars km={week.byDayKm} />
    </div>
  );
}

/** This month against last month, stopped at the same day so the comparison is fair. */
export function MonthCard() {
  const { activities } = useData();
  const h = useHeart();
  const { current, previousToDate, previous } = useMemo(() => monthComparison(activities, h), [activities, h]);
  const now = new Date();
  const last = monthName.format(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  return (
    <div className="card">
      <p className="card-title">
        {capitalize(monthName.format(now))}, comparé au {now.getDate()} {last}
      </p>
      <div className="stats month-stats">
        <div>
          <p className="stat-label">Séances</p>
          <p className="stat-value">{current.sessions}</p>
          <Delta value={current.sessions - previousToDate.sessions} />
        </div>
        <div>
          <p className="stat-label">Course</p>
          <p className="stat-value">
            {Math.round(current.km)}
            <small>km</small>
          </p>
          <Delta value={current.km - previousToDate.km} unit=" km" />
        </div>
        <div>
          <p className="stat-label">Temps</p>
          <p className="stat-value">{formatDuration(current.durationS)}</p>
          <Delta value={(current.durationS - previousToDate.durationS) / 60} unit=" min" />
        </div>
      </div>
      <p className="hint" style={{ margin: "12px 0 0" }}>
        {capitalize(last)} en entier : {previous.sessions} séance{previous.sessions > 1 ? "s" : ""}, {Math.round(previous.km)} km.
      </p>
    </div>
  );
}

function Progress() {
  const { activities } = useData();
  const h = useHeart();
  const { navigate } = useRoute();
  const trend = useMemo(() => paceTrend(activities, h), [activities, h]);
  const points = useMemo(() => paceSeries(activities, h).filter((p) => Date.now() - p.date.getTime() < 120 * 86_400_000), [activities, h]);
  if (!trend) return null;
  return (
    <button className="card tap-card" onClick={() => navigate({ tab: "sport", path: ["tendances"] })}>
      <p className="card-title">Ton allure à {trend.hr} bpm</p>
      <p className="hero-value num">
        {formatPace(trend.now)}
        <span className="unit">/km</span>
      </p>
      <PaceVerdict diff={trend.diff} />
      {points.length > 3 && <PaceChart points={points} height={90} bare />}
      <span className="card-link">
        Voir les tendances <ArrowRight size={16} weight="bold" aria-hidden />
      </span>
    </button>
  );
}

export function PaceVerdict({ diff }: { diff: number | null }) {
  if (diff === null)
    return (
      <p className="secondary" style={{ fontSize: 15 }}>
        Encore quelques footings avec FC pour mesurer ta progression.
      </p>
    );
  if (Math.abs(diff) < 5)
    return (
      <p className="secondary" style={{ fontSize: 15 }}>
        Stable par rapport aux 6 semaines d'avant.
      </p>
    );
  return (
    <p className={`verdict ${diff < 0 ? "good" : "bad"}`}>
      {Math.abs(diff)} s/km plus {diff < 0 ? "rapide" : "lent"} <span>que les 6 semaines d'avant</span>
    </p>
  );
}

function Latest() {
  const { activities, health } = useData();
  const h = useHeart();
  const { navigate } = useRoute();
  const latest = activities.slice(0, 3);
  const lesson = useMemo(() => (latest[0] ? findings(latest[0], activities, health, h)[0] : undefined), [activities, health, h]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="section">
      <div className="section-header">
        <h2>Dernières séances</h2>
        {activities.length > 3 && (
          <button className="link" onClick={() => navigate({ tab: "sport", path: ["seances"] })}>
            Tout voir
          </button>
        )}
      </div>
      {latest.length === 0 ? (
        <div className="card">
          <p className="empty">Aucune sortie pour l'instant. Importe ton historique Strava avec le bouton +.</p>
        </div>
      ) : (
        <>
          <ul className="list">
            {latest.map((a) => (
              <ActivityRow key={a.id} a={a} h={h} />
            ))}
          </ul>
          {lesson && <p className="hint">Dernière séance : {lesson.text}</p>}
        </>
      )}
    </section>
  );
}

export function Home() {
  return (
    <>
      <SportSwitch value="resume" />
      <Today />
      <NextSession />
      <Week />
      <Progress />
      <MonthCard />
      <Latest />
      <StrengthCard />
      <Sleep />
      <Hydration />
    </>
  );
}

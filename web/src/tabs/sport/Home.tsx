import NumberFlow from "@number-flow/react";
import { CaretRight, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { WeekBars } from "../../charts/WeekBars";
import { Hydration } from "../../components/Hydration";
import { Ring } from "../../components/Ring";
import { Sleep } from "../../components/Sleep";
import { useData } from "../../data/context";
import { formatDuration, formatPace } from "../../lib/format";
import { useRoute } from "../../lib/route";
import { weekFromActivities } from "../../lib/sport";
import { monthComparison, paceTrend, readiness } from "../../lib/training";
import { ActivityRow, Delta, SportSwitch, useHeart } from "./shared";
import { NextBody, useNext, useWeekPlan } from "./Plan";
import { StrengthCard } from "./Strength";

const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Form this morning and the next session, in one card. */
export function Today({ empty }: { empty?: string }) {
  const { activities, health } = useData();
  const h = useHeart();
  const r = readiness(activities, health, h);
  const next = useNext();
  if (!r && !next) {
    return empty ? (
      <div className="card">
        <p className="empty">{empty}</p>
      </div>
    ) : null;
  }
  return (
    <div className={r ? `card shape shape-${r.level}` : "card"}>
      {r && (
        <>
          <p className="card-title">Ta forme ce matin</p>
          <p className="shape-title">{r.title}</p>
          <ul className="shape-chips">
            {r.reasons.map((x) => (
              <li key={x.text} className={x.good ? "ok" : "ko"}>
                {x.good ? <CheckCircle size={16} weight="fill" aria-hidden /> : <WarningCircle size={16} weight="fill" aria-hidden />}
                {x.text}
              </li>
            ))}
          </ul>
        </>
      )}
      {next && <NextBody next={next} divided={!!r} />}
    </div>
  );
}

/** The week in km, the runs done of those planned, and where the pace stands. */
function Week() {
  const { activities } = useData();
  const h = useHeart();
  const { navigate } = useRoute();
  const week = weekFromActivities(activities);
  const planned = useWeekPlan();
  const trend = useMemo(() => paceTrend(activities, h), [activities, h]);
  if (!week) {
    return (
      <div className="card">
        <p className="card-title">Cette semaine</p>
        <p className="empty">Ton bilan apparaîtra après ta première sortie synchronisée depuis Strava.</p>
      </div>
    );
  }
  const diff = trend?.diff ?? null;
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
            {week.goalKm} km en moyenne{planned ? ` · ${planned.done} sortie${planned.done > 1 ? "s" : ""} sur ${planned.planned} prévues` : ""}
          </p>
        </div>
        {week.goalKm > 0 && <Ring progress={week.volumeKm / week.goalKm} label={`${Math.round((week.volumeKm / week.goalKm) * 100)} % de ta moyenne`} />}
      </div>
      <WeekBars km={week.byDayKm} />
      {trend && (
        <button className="pace-line" onClick={() => navigate({ tab: "sport", path: ["tendances"] })}>
          <span>Allure à {trend.hr} bpm</span>
          <b className="num">{formatPace(trend.now)} /km</b>
          {diff !== null && Math.abs(diff) >= 5 && (
            <span className={diff < 0 ? "good" : "bad"}>
              {Math.abs(diff)} s {diff < 0 ? "plus vite" : "plus lent"}
            </span>
          )}
          <CaretRight size={14} weight="bold" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** This month against last month, stopped at the same day so the comparison is fair. */
export function MonthCard({ bare = false }: { bare?: boolean }) {
  const { activities } = useData();
  const h = useHeart();
  const { current, previousToDate, previous } = useMemo(() => monthComparison(activities, h), [activities, h]);
  const now = new Date();
  const last = monthName.format(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  return (
    <div className={bare ? "month-bare" : "card"}>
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
  const { activities } = useData();
  const h = useHeart();
  const { navigate } = useRoute();
  const latest = activities.slice(0, 3);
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
        <ul className="list">
          {latest.map((a) => (
            <ActivityRow key={a.id} a={a} h={h} />
          ))}
        </ul>
      )}
    </section>
  );
}

const dayStamp = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hours = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;

/** Last night and today's water in two numbers; the week's detail opens below. */
function HealthCard() {
  const { health, hydration } = useData();
  const [open, setOpen] = useState(false);
  const night = health.find((d) => d.sleep)?.sleep ?? null;
  const restingHr = health.find((d) => d.restingHr)?.restingHr ?? null;
  const water = hydration.find((d) => d.day === dayStamp(new Date()))?.ml ?? null;
  if (!night && restingHr === null && !hydration.length) return null;
  return (
    <section className="section">
      <div className="section-header">
        <h2>Santé</h2>
        <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Masquer" : "Détail"}
        </button>
      </div>
      <div className="card">
        <div className="stats health-stats">
          {night && (
            <div>
              <p className="stat-label">Sommeil</p>
              <p className="stat-value">{hours(night.asleepMin)}</p>
            </div>
          )}
          {restingHr !== null && (
            <div>
              <p className="stat-label">FC au repos</p>
              <p className="stat-value">
                {restingHr}
                <small>bpm</small>
              </p>
            </div>
          )}
          {hydration.length > 0 && (
            <div>
              <p className="stat-label">Eau aujourd'hui</p>
              <p className="stat-value">
                {((water ?? 0) / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                <small>L</small>
              </p>
            </div>
          )}
        </div>
      </div>
      {open && (
        <>
          <Sleep />
          <Hydration />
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
      <Week />
      <Latest />
      <StrengthCard />
      <HealthCard />
    </>
  );
}

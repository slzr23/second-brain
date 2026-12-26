import { CheckCircle, Info, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SessionCurve, type CurvePoint } from "../../charts/sport";
import { useData } from "../../data/context";
import { isRun, type Activity, type Streams } from "../../data/types";
import { formatClock, formatDuration, formatKm, formatPace, formatShortDay, formatTime } from "../../lib/format";
import { useRoute } from "../../lib/route";
import { summarizeSets } from "../../lib/strength";
import {
  dayKey,
  findings,
  keyPace,
  kindOf,
  load,
  paceAtReference,
  recoveries,
  referenceHr,
  repetitions,
  similarSessions,
  timeInZones,
  titleOf,
  ZONE_NAMES,
  zoneBounds,
  type Finding,
  type Heart,
} from "../../lib/training";
import { RouteMap } from "../../components/RouteMap";
import { Segmented } from "../../components/Segmented";
import { planCovers, ScoreCard, usePlan } from "./Plan";
import { SendCard } from "./Send";
import { kindName, KIND_TONE, useHeart, useOpenSession } from "./shared";

const longDay = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ICON: Record<Finding["tone"], typeof Info> = { good: CheckCircle, warn: WarningCircle, info: Info };

/** 30 s sliding averages, so that the pace curve can be read. */
function curves(s: Streams): CurvePoint[] {
  const smooth = (a: number[], i: number) => {
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0 && s.t[i] - s.t[j] <= 15; j--) ((sum += a[j]), n++);
    for (let j = i + 1; j < a.length && s.t[j] - s.t[i] <= 15; j++) ((sum += a[j]), n++);
    return sum / n;
  };
  return s.t.map((t, i) => {
    const v = s.v.length ? smooth(s.v, i) : 0;
    return {
      t: t / 60,
      hr: s.hr.length && s.hr[i] > 40 ? s.hr[i] : null,
      // Slower than 12 min/km is standing still.
      pace: v > 1.4 ? 1000 / v : null,
      cad: s.cad.length && s.cad[i] > 100 ? s.cad[i] : null,
    };
  });
}

function Laps({ a, h, streams }: { a: Activity; h: Heart; streams: Streams | null }) {
  const kind = kindOf(a, h);
  const quality = kind === "intervals" || kind === "tempo";
  const reps = quality ? repetitions(a.laps) : [];
  if (reps.length > 0) {
    const drops = streams ? recoveries(reps, streams) : [];
    const some = drops.some((d) => d !== null);
    return (
      <section className="section">
        <div className="section-header">
          <h2>{reps.length > 1 ? "Répétitions" : "Bloc rapide"}</h2>
          <span className="secondary num">{formatPace(keyPace(a, h)!.pace)} /km en moyenne</span>
        </div>
        <div className="card">
          <table className="reps">
            <thead>
              <tr>
                <th>N°</th>
                <th>Distance</th>
                <th>Allure</th>
                <th>FC</th>
                {some && <th>Récup*</th>}
              </tr>
            </thead>
            <tbody>
              {reps.map((r, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{r.m >= 1000 ? `${(r.m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km` : `${r.m} m`}</td>
                  <td>
                    <b>{formatPace(r.pace)}</b>
                  </td>
                  <td>
                    {r.hr ?? "–"}
                    {r.max && <span className="secondary"> max {r.max}</span>}
                  </td>
                  {some && <td>{drops[i] === null ? "–" : `−${drops[i]}`}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {some && (
            <p className="hint" style={{ margin: "10px 0 0" }}>
              * Battements perdus dans la minute qui suit. S'ils diminuent au fil de la séance, la fatigue s'installe.
            </p>
          )}
        </div>
      </section>
    );
  }
  const laps = a.laps.filter((l) => l.m >= 200);
  if (laps.length < 2) return null;
  const paces = laps.map((l) => l.s / (l.m / 1000));
  const [fast, slow] = [Math.min(...paces), Math.max(...paces)];
  return (
    <section className="section">
      <div className="section-header">
        <h2>Tour par tour</h2>
      </div>
      <div className="card">
        <ul className="splits">
          {laps.map((l, i) => (
            <li key={i}>
              <span className="num secondary">{l.m === 1000 ? i + 1 : (l.m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</span>
              <span className="num">{formatPace(paces[i])}</span>
              <span className="split-bar" aria-hidden>
                <i style={{ width: `${35 + 65 * (slow === fast ? 1 : (slow - paces[i]) / (slow - fast))}%` }} />
              </span>
              <span className="num secondary">{l.hr ?? ""}</span>
            </li>
          ))}
        </ul>
        <p className="hint" style={{ margin: "8px 0 0" }}>
          Km, allure, et FC moyenne. Plus la barre est longue, plus tu vas vite.
        </p>
      </div>
    </section>
  );
}

/** Comparable sessions with their pace: footings at equal heart rate, the rest on the pace of the work. */
function comparable(a: Activity, activities: Activity[], h: Heart) {
  const easy = ["easy", "long"].includes(kindOf(a, h));
  const value = (x: Activity) => (easy ? paceAtReference(x, h) : (keyPace(x, h)?.pace ?? null));
  const mine = value(a);
  const rows = similarSessions(a, activities, h, 5).flatMap((o) => (value(o) ? [{ o, pace: value(o)! }] : []));
  return { easy, mine, rows: mine ? rows : [] };
}

function Similar({ a, h }: { a: Activity; h: Heart }) {
  const { activities } = useData();
  const open = useOpenSession();
  const { easy, mine, rows } = useMemo(() => comparable(a, activities, h), [a, activities, h]);
  if (!mine || !rows.length) return null;
  return (
    <section className="section">
      <div className="section-header">
        <h2>Séances comparables</h2>
        <span className="secondary">{easy ? `à ${referenceHr(h)} bpm` : "allure rapide"}</span>
      </div>
      <ul className="list">
        <li className="list-row">
          <span className="list-row-body">
            <span className="list-row-title">Cette séance</span>
            <span className="list-row-sub">{keyPace(a, h)?.hr ? `FC ${keyPace(a, h)!.hr}` : ""}</span>
          </span>
          <span className="list-row-value num">{formatPace(mine)} /km</span>
        </li>
        {rows.map(({ o, pace }) => {
          const gap = Math.round(mine - pace);
          return (
            <li key={o.id}>
              <button className="list-row link-row" onClick={() => open(o.id)}>
                <span className="list-row-body">
                  <span className="list-row-title">{capitalize(formatShortDay(o.date))}</span>
                  <span className="list-row-sub">
                    {[titleOf(o, h), keyPace(o, h)?.hr ? `FC ${keyPace(o, h)!.hr}` : null, o.temperatureC !== null ? `${o.temperatureC} °C` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="value-stack">
                  <span className="list-row-value num">{formatPace(pace)}</span>
                  <span className={`list-row-sub num ${Math.abs(gap) < 5 ? "" : gap < 0 ? "good" : "bad"}`}>
                    {Math.abs(gap) < 5 ? "pareil" : `${Math.abs(gap)} s ${gap < 0 ? "de mieux" : "de moins bien"}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!easy && <p className="hint">Regarde aussi la FC : la même allure avec moins de battements, c'est un progrès.</p>}
    </section>
  );
}

function Scale({ label, value, onChange, tone }: { label: string; value: number | null; onChange: (v: number) => void; tone: string }) {
  return (
    <div className="scale" style={{ ["--tone" as string]: tone }}>
      <p>
        {label} <b className="num">{value === null ? "" : `${value}/10`}</b>
      </p>
      <div role="radiogroup" aria-label={label}>
        {Array.from({ length: 11 }, (_, i) => (
          <button key={i} role="radio" aria-checked={value === i} onClick={() => onChange(i)}>
            {i}
          </button>
        ))}
      </div>
    </div>
  );
}
export { Scale };

function FeelingCard({ a }: { a: Activity }) {
  const { saveFeeling } = useData();
  const feeling = a.feeling ?? { effort: null, pain: null };
  const save = (next: Partial<typeof feeling>) => saveFeeling(a.id, { ...feeling, ...next }).catch((e: Error) => toast.error(`Non enregistré : ${e.message}`));
  return (
    <section className="section">
      <div className="section-header">
        <h2>Ton ressenti</h2>
      </div>
      <div className="card">
        <Scale label="Effort" value={feeling.effort} onChange={(effort) => save({ effort })} tone="var(--sport)" />
        <Scale label="Gêne ou douleur" value={feeling.pain} onChange={(pain) => save({ pain })} tone="var(--orange)" />
      </div>
    </section>
  );
}

export function Session({ id }: { id: string }) {
  const { activities, health, loadStreams, deleteActivity } = useData();
  const { route, navigate } = useRoute();
  const h = useHeart();
  const a = activities.find((x) => x.id === id);
  const [streams, setStreams] = useState<Partial<Streams> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [part, setPart] = useState<string>("bilan");
  useEffect(() => {
    let live = true;
    setStreams(null);
    if (id.startsWith("strava_"))
      loadStreams(id)
        .then((s) => live && setStreams(s))
        .catch(() => {});
    return () => {
      live = false;
    };
    // The loader is recreated on every data change: only the session matters.
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const full = streams?.t?.length ? (streams as Streams) : null;
  const data = useMemo(() => (full ? curves(full) : []), [full]);
  const { plan, matches } = usePlan();
  const bounds = useMemo(() => zoneBounds(h), [h]);
  const starts = useMemo(() => (a && ["intervals", "tempo"].includes(kindOf(a, h)) ? repetitions(a.laps).map((r) => ({ startS: r.endS - r.s })) : []), [a, h]);
  if (!a) return <p className="empty">Séance introuvable.</p>;

  const kind = kindOf(a, h);
  const run = isRun(a);
  const lessons = findings(a, activities, health, h).slice(0, 4);
  const zones = timeInZones(a, h);
  const zoneTotal = zones?.reduce((x, y) => x + y, 0) ?? 0;
  const reps = kind === "intervals" || kind === "tempo" ? repetitions(a.laps) : [];
  const bands = reps.map((r): [number, number] => [(r.endS - r.s) / 60, r.endS / 60]);
  const match = matches.get(a.id);
  const morning = health.find((d) => d.day === dayKey(a.date));
  const stats: { label: string; value: string; unit?: string }[] = [
    ...(a.distanceM > 0 ? [{ label: "Distance", value: formatKm(a.distanceM), unit: "km" }] : []),
    { label: "Durée", value: formatClock(a.durationS) },
    ...(run && a.paceSecKm ? [{ label: "Allure", value: formatPace(a.paceSecKm), unit: "/km" }] : []),
    ...(a.avgHr ? [{ label: "FC moyenne", value: String(a.avgHr), unit: "bpm" }] : []),
    ...(a.maxHr ? [{ label: "FC max", value: String(a.maxHr), unit: "bpm" }] : []),
    { label: "Charge", value: String(load(a, h)) },
    ...(run && a.cadence ? [{ label: "Cadence", value: String(Math.round(a.cadence)), unit: "pas/min" }] : []),
    ...(a.driftPct !== null && !reps.length && kind !== "race" ? [{ label: "Dérive", value: a.driftPct.toLocaleString("fr-FR"), unit: "%" }] : []),
    ...(a.elevationM ? [{ label: "Dénivelé", value: String(a.elevationM), unit: "m" }] : []),
  ];

  const remove = async () => {
    if (!confirming) return setConfirming(true);
    try {
      await deleteActivity(a.id);
      navigate({ tab: "sport", path: route.path.slice(0, -2) });
      toast.success("Séance supprimée");
    } catch (e) {
      toast.error(`Non supprimée : ${(e as Error).message}`);
    }
  };

  const hasDetail = data.length > 0 || !!streams?.poly || (!!zones && zoneTotal > 0);
  const hasContext = !!(morning && (morning.sleep || morning.restingHr)) || comparable(a, activities, h).rows.length > 0;
  const parts = [{ id: "bilan", label: "Bilan" }, ...(hasDetail ? [{ id: "detail", label: "Détail" }] : []), ...(hasContext ? [{ id: "contexte", label: "Contexte" }] : [])];
  const shown = parts.some((p) => p.id === part) ? part : "bilan";

  return (
    <div className="column-all">
      <p className="session-meta">
        <span className="pill" style={{ ["--tone" as string]: KIND_TONE[kind] }}>
          {kindName(a, kind)}
        </span>
        {run && !match && kind !== "race" && planCovers(plan, a.date) && <span className="pill">Séance libre</span>}
        <span className="secondary">
          {capitalize(longDay.format(a.date))}, {formatTime(a.date)}
          {a.temperatureC !== null && ` · ${a.temperatureC} °C`}
        </span>
      </p>
      {a.strength && <SendCard a={a} />}
      {a.description && <p className="session-note">« {a.description} »</p>}

      {parts.length > 1 && (
        <div className="session-switch">
          <Segmented id="session-part" label="Partie de la séance" options={parts} value={shown} onChange={setPart} />
        </div>
      )}

      <div className="session-panels">
        <div className="panel" data-on={shown === "bilan"}>
          {match && <ScoreCard a={a} match={match} />}

          {lessons.length > 0 && (
            <div className="card">
              <p className="card-title">À retenir</p>
              <ul className="lessons">
                {lessons.slice(0, 3).map((f) => {
                  const FindingIcon = ICON[f.tone];
                  return (
                    <li key={f.text} className={f.tone}>
                      <FindingIcon size={20} weight="fill" aria-hidden />
                      <span>{f.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="card">
            <div className="stats session-stats">
              {stats.map((s) => (
                <div key={s.label}>
                  <p className="stat-label">{s.label}</p>
                  <p className="stat-value">
                    {s.value}
                    {s.unit && <small>{s.unit}</small>}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {a.strength && (
            <section className="section">
              <div className="section-header">
                <h2>Exercices</h2>
                <span className="secondary">{a.strength.sets.length} séries</span>
              </div>
              <ul className="list">
                {summarizeSets(a.strength.sets).map((e) => (
                  <li key={e.id} className="list-row">
                    <span className="list-row-body">
                      <span className="list-row-title">{e.name}</span>
                      <span className="list-row-sub">{e.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Laps a={a} h={h} streams={full} />
          <FeelingCard a={a} />
        </div>

        {hasDetail && (
          <div className="panel" data-on={shown === "detail"}>
            {data.length > 0 && (
              <section className="section" style={{ marginTop: 0 }}>
                <div className="section-header">
                  <h2>Courbes</h2>
                </div>
                <div className="card">
                  {run && (
                    <>
                      <p className="curve-title">Allure</p>
                      <SessionCurve data={data} field="pace" color="var(--blue)" bands={bands} reversed format={(v) => `${formatPace(v)} /km`} />
                    </>
                  )}
                  <p className="curve-title">Fréquence cardiaque</p>
                  <SessionCurve data={data} field="hr" color="var(--red)" bands={bands} format={(v) => `${Math.round(v)} bpm`} />
                  <p className="hint" style={{ margin: "8px 0 0" }}>
                    Glisse ton doigt sur une courbe pour lire les deux au même moment.{bands.length > 0 && " Les bandes grises sont tes blocs rapides."}
                  </p>
                </div>
              </section>
            )}

            {streams?.poly && <RouteMap streams={streams} zoneBounds={bounds} reps={starts} />}

            {zones && zoneTotal > 0 && (
              <section className="section">
                <div className="section-header">
                  <h2>Zones cardiaques</h2>
                </div>
                <div className="card">
                  <div className="stack" style={{ marginTop: 4 }} role="img" aria-label={zones.map((s, i) => `${ZONE_NAMES[i]} ${Math.round((s / zoneTotal) * 100)} %`).join(", ")}>
                    {zones.map((s, i) => s > 0 && <span key={i} className={`z${i + 1}`} style={{ flexGrow: s / zoneTotal }} />)}
                  </div>
                  <ul className="legend">
                    {zones.map(
                      (s, i) =>
                        s > 0 && (
                          <li key={i} className={`z${i + 1}`}>
                            <span className="dot" />
                            <span>{ZONE_NAMES[i]}</span>
                            <span className="num">{formatDuration(s)}</span>
                            <span className="pct num">{Math.round((s / zoneTotal) * 100)} %</span>
                          </li>
                        ),
                    )}
                  </ul>
                  {!h.known && <p className="hint">Zones estimées depuis tes données. Pour des zones justes, renseigne ta FC max et ta FC au repos dans ton profil.</p>}
                </div>
              </section>
            )}
          </div>
        )}

        {hasContext && (
          <div className="panel" data-on={shown === "contexte"}>
            <Similar a={a} h={h} />

            {morning && (morning.sleep || morning.restingHr) && (
              <section className="section">
                <div className="section-header">
                  <h2>Ta santé ce matin-là</h2>
                </div>
                <div className="card">
                  <div className="stats" style={{ marginTop: 0 }}>
                    {morning.sleep && (
                      <div>
                        <p className="stat-label">Sommeil</p>
                        <p className="stat-value">{formatDuration(morning.sleep.asleepMin * 60)}</p>
                      </div>
                    )}
                    {morning.sleep && morning.sleep.deepMin > 0 && (
                      <div>
                        <p className="stat-label">Profond</p>
                        <p className="stat-value">{formatDuration(morning.sleep.deepMin * 60)}</p>
                      </div>
                    )}
                    {morning.restingHr && (
                      <div>
                        <p className="stat-label">FC au repos</p>
                        <p className="stat-value">
                          {morning.restingHr}
                          <small>bpm</small>
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {a.id.startsWith("app_") && (
        <button className="danger" style={{ marginTop: 20 }} onClick={remove}>
          {confirming ? "Confirmer la suppression" : "Supprimer cette séance"}
        </button>
      )}
      {run && !a.laps.length && !streams && <p className="hint">Tours et courbes absents : cette séance a été importée sans son détail.</p>}
    </div>
  );
}

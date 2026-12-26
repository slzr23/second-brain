import { ArrowRight, Barbell, Check, Minus, Pause, Play, PlayCircle, Plus, SkipForward, X } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useData } from "../../data/context";
import type { StrengthSet } from "../../data/types";
import { formatClock, formatDuration } from "../../lib/format";
import {
  drawing,
  EXERCISES,
  GENTLE,
  isStarting,
  PAIN_LIMIT,
  sessionById,
  sessionOfTheDay,
  SESSIONS,
  stepsOf,
  summarizeSets,
  type GuidedSession,
  type Step,
} from "../../lib/strength";
import { Scale } from "./Session";

/** The session in progress survives closing the app. */
interface Progress {
  session: GuidedSession["id"];
  start: number;
  index: number;
  steps: Step[];
  sets: StrengthSet[];
}
const KEY = "strength-current";
function stored(): Progress | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as Progress | null;
    // Left open for more than half a day: forgotten, not in progress.
    return p && sessionById(p.session) && Array.isArray(p.steps) && Date.now() - p.start < 12 * 3_600_000 ? p : null;
  } catch {
    return null;
  }
}
function store(p: Progress | null) {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the session simply does not survive a reload.
  }
}

/** The state of a guided session, and the screens that go with it (what is coming, the player). */
function useRunner() {
  const { activities } = useData();
  const [progress, setProgress] = useState<Progress | null>(stored);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<GuidedSession | null>(null);
  const done = useMemo(() => activities.filter((a) => a.strength), [activities]);

  const begin = (session: GuidedSession) => {
    const own = done.filter((a) => a.strength!.session === session.id);
    const first = own.length ? own[own.length - 1].date : null;
    const next: Progress = { session: session.id, start: Date.now(), index: 0, steps: stepsOf(session, isStarting(first)), sets: [] };
    store(next);
    setProgress(next);
    setAsking(null);
    setOpen(true);
  };

  const screens = (
    <>
      {asking && <Before session={asking} onStart={begin} onClose={() => setAsking(null)} />}
      {open && progress && (
        <Player
          progress={progress}
          onChange={(p) => {
            store(p);
            setProgress(p);
          }}
          onClose={() => setOpen(false)}
          onEnd={() => {
            store(null);
            setProgress(null);
            setOpen(false);
          }}
        />
      )}
    </>
  );
  /** Opens the one in progress, or asks about the given one. */
  const launch = (session: GuidedSession) => (progress ? setOpen(true) : setAsking(session));
  return { progress, setProgress, setOpen, launch, screens };
}

/** True once the morning mobility was done today. */
export function useMobilityDone(): boolean {
  const { activities } = useData();
  const today = new Date().toDateString();
  return activities.some((a) => a.strength?.session === "matin" && a.date.toDateString() === today);
}

/** The mobility session, as one line to tick off on the home page. */
export function MobilityRow() {
  const { progress, launch, screens } = useRunner();
  const session = sessionById("matin")!;
  const done = useMobilityDone();
  return (
    <>
      <button className={`task-row${done ? " is-done" : ""}`} onClick={() => launch(session)} disabled={done}>
        <span className="tick" data-done={done} aria-hidden>
          {done && <Check size={14} weight="bold" />}
        </span>
        <span className="task-text">
          {progress?.session === "matin" ? "Reprendre la mobilité" : "Mobilité du matin"}
          <small>{session.minutes} min</small>
        </span>
      </button>
      {screens}
    </>
  );
}

export function StrengthCard() {
  const { progress, setProgress, setOpen, launch, screens } = useRunner();
  const today = sessionOfTheDay();

  return (
    <section className="section">
      <div className="section-header">
        <h2>Mobilité et renfo</h2>
      </div>
      {progress && (
        <div className="card resume">
          <button className="resume-main" onClick={() => setOpen(true)}>
            <PlayCircle size={34} weight="fill" aria-hidden />
            <span>
              <b>Reprendre {sessionById(progress.session)!.name}</b>
              <span className="secondary">
                {progress.sets.length} série{progress.sets.length > 1 ? "s" : ""} faite{progress.sets.length > 1 ? "s" : ""}
              </span>
            </span>
          </button>
          <button
            className="resume-stop"
            onClick={() => {
              // Straight to the end: save what was done, or drop it.
              const ended = { ...progress, index: progress.steps.length };
              store(ended);
              setProgress(ended);
              setOpen(true);
            }}
          >
            Arrêter là
          </button>
        </div>
      )}
      <div className="tiles">
        {[today, ...SESSIONS.filter((s) => s !== today)].map((s) => (
          <button key={s.id} className={s === today ? "tile today" : "tile"} onClick={() => launch(s)}>
            <Barbell size={22} weight="fill" aria-hidden />
            <b>{s.name}</b>
            <span>{s.minutes} min</span>
          </button>
        ))}
      </div>
      {screens}
    </section>
  );
}

/** Full screen above the whole app, tab bar included. */
function Screen({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  return createPortal(
    <div className="player" data-section="sport" role="dialog" aria-modal="true">
      {children}
    </div>,
    document.body,
  );
}

/** What is coming, and how it feels today: above 3/10, something gentler is offered. */
function Before({ session, onStart, onClose }: { session: GuidedSession; onStart: (s: GuidedSession) => void; onClose: () => void }) {
  const [pain, setPain] = useState<number | null>(null);
  const gentle = pain !== null && pain > PAIN_LIMIT && session.id !== "matin";
  return (
    <Screen>
      <header className="player-head">
        <button onClick={onClose} aria-label="Fermer">
          <X size={24} weight="bold" />
        </button>
        <b>{session.name}</b>
        <span className="secondary">{session.minutes} min</span>
      </header>
      <div className="player-body">
        <ul className="list">
          {session.exercises.map((id) => (
            <li key={id} className="list-row">
              <Drawing id={id} small />
              <span className="list-row-body">
                <span className="list-row-title">{EXERCISES[id].name}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="card" style={{ marginTop: 16 }}>
          <Scale label="Une gêne aujourd'hui ?" value={pain} onChange={setPain} tone="var(--orange)" />
        </div>
        {gentle && (
          <p className="hint warn">
            Au-dessus de {PAIN_LIMIT}/10, fais plutôt le renfo doux : un seul exercice tenu, sans choc. Si la gêne dure, montre-la à un médecin ou un kiné.
          </p>
        )}
      </div>
      <footer className="player-foot">
        {gentle ? (
          <>
            <button className="primary" onClick={() => onStart(GENTLE)}>
              Faire le renfo doux
            </button>
            <button className="quiet" onClick={() => onStart(session)}>
              Garder {session.name}
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => onStart(session)}>
            Commencer
          </button>
        )}
      </footer>
    </Screen>
  );
}

function Drawing({ id, small = false }: { id: string; small?: boolean }) {
  // Built only from constants of lib/strength.ts.
  return (
    <svg
      className={small ? "figure small" : "figure"}
      viewBox="0 -26 160 136"
      role="img"
      aria-label={EXERCISES[id].name}
      dangerouslySetInnerHTML={{ __html: drawing(EXERCISES[id]) }}
    />
  );
}

function Stepper({ label, value, unit, step, min = 0, onChange }: { label: string; value: number; unit?: string; step: number; min?: number; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <span className="stat-label">{label}</span>
      <div>
        <button onClick={() => onChange(Math.max(min, value - step))} aria-label={`Moins : ${label}`}>
          <Minus size={20} weight="bold" />
        </button>
        <b className="num">
          {value.toLocaleString("fr-FR")}
          {unit && <small>{unit}</small>}
        </b>
        <button onClick={() => onChange(value + step)} aria-label={`Plus : ${label}`}>
          <Plus size={20} weight="bold" />
        </button>
      </div>
    </div>
  );
}

/** Seconds left until `until`, refreshed while it runs. Based on the clock, so a locked phone does not slow it down. */
function useCountdown(until: number | null, onZero: () => void) {
  const [, tick] = useState(0);
  const zero = useRef(onZero);
  zero.current = onZero;
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      if (Date.now() >= until) {
        clearInterval(timer);
        zero.current();
      } else tick((n) => n + 1);
    }, 200);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? null : Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

let audio: AudioContext | null = null;
/** iOS only allows sound once a tap has opened it. */
function openSound() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null;
  }
}
function beep() {
  if (!audio) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.25, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.5);
}

const SIDE = { left: "gauche", right: "droit" } as const;

function Player({ progress, onChange, onClose, onEnd }: { progress: Progress; onChange: (p: Progress) => void; onClose: () => void; onEnd: () => void }) {
  const { activities, saveStrength, stravaConnected, sendToStrava } = useData();
  const session = sessionById(progress.session)!;
  const step: Step | undefined = progress.steps[progress.index];
  const exercise = step ? EXERCISES[step.exercise] : null;
  const [rest, setRest] = useState<number | null>(null);
  const [hold, setHold] = useState<number | null>(null);
  const [pain, setPain] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [quitting, setQuitting] = useState(false);

  // Weight and repetitions start from the last set done, here or in an earlier session.
  const lastOf = (id: string) => [...progress.sets].reverse().find((s) => s.exercise === id) ?? activities.flatMap((a) => a.strength?.sets ?? []).find((s) => s.exercise === id);
  const [reps, setReps] = useState(step?.reps ?? 0);
  const [weight, setWeight] = useState(0);
  useEffect(() => {
    if (!step) return;
    setReps(step.reps ?? 0);
    setWeight(lastOf(step.exercise)?.weightKg ?? 0);
    setHold(null);
  }, [progress.index]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps the screen on during the session, where the phone allows it.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = () => {
      if (document.visibilityState === "visible")
        navigator.wakeLock
          ?.request("screen")
          .then((l) => (lock = l))
          .catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, []);

  const complete = (seconds: number | null) => {
    if (!step) return;
    openSound();
    const set: StrengthSet = {
      exercise: step.exercise,
      side: step.side,
      reps: step.reps === null ? null : reps,
      seconds,
      weightKg: exercise?.weighted && weight > 0 ? weight : null,
      at: Date.now(),
    };
    onChange({ ...progress, sets: [...progress.sets, set], index: progress.index + 1 });
    setHold(null);
    if (step.restS > 0) setRest(Date.now() + step.restS * 1000);
  };
  const restLeft = useCountdown(rest, () => {
    beep();
    setRest(null);
  });
  const holdLeft = useCountdown(hold, () => {
    beep();
    complete(step?.seconds ?? null);
  });
  const skip = () => {
    // The next step of another exercise; in a circuit, simply the next one.
    let next = progress.index + 1;
    while (next < progress.steps.length && progress.steps[next].exercise === step?.exercise) next++;
    setRest(null);
    onChange({ ...progress, index: next });
  };
  const save = async () => {
    setSaving(true);
    try {
      const saved = saveStrength({
        name: session.name,
        start: new Date(progress.start),
        durationS: Math.round((Date.now() - progress.start) / 1000),
        log: { session: session.id, sets: progress.sets },
        pain,
      });
      // Without network the write waits for ever: say so rather than spin. Trying again writes the same document.
      const id = await Promise.race([saved, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("pas de réseau")), 12_000))]);
      onEnd();
      if (!stravaConnected) return void toast.success(`${session.name} enregistré`);
      // The session is safe: sending goes on in the background.
      toast.promise(sendToStrava(id), {
        loading: "Envoi sur Strava…",
        success: `${session.name} envoyé sur Strava`,
        error: (e: Error) => `Enregistré ici, pas sur Strava : ${e.message}. Réessaie depuis la séance.`,
      });
    } catch (e) {
      setSaving(false);
      toast.error(`Non enregistré : ${(e as Error).message}. Ta séance est gardée, réessaie.`);
    }
  };

  const head = (
    <>
      <header className="player-head">
        <button onClick={onClose} aria-label="Réduire">
          <X size={24} weight="bold" />
        </button>
        <b>{session.name}</b>
        {step ? (
          <button className="skip" onClick={skip}>
            Passer <SkipForward size={16} weight="fill" aria-hidden />
          </button>
        ) : (
          <span />
        )}
      </header>
      <div className="player-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.steps.length} aria-valuenow={progress.index}>
        <span style={{ width: `${(progress.index / progress.steps.length) * 100}%` }} />
      </div>
    </>
  );

  if (!step || !exercise) {
    return (
      <Screen>
        {head}
        <div className="player-body">
          <p className="player-title">{progress.sets.length ? "Séance terminée" : "Rien de fait pour l'instant"}</p>
          <p className="secondary" style={{ marginBottom: 16 }}>
            {formatDuration((Date.now() - progress.start) / 1000)} · {progress.sets.length} séries
          </p>
          {progress.sets.length > 0 && (
            <>
              <ul className="list">
                {summarizeSets(progress.sets).map((e) => (
                  <li key={e.id} className="list-row">
                    <span className="list-row-body">
                      <span className="list-row-title">{e.name}</span>
                      <span className="list-row-sub">{e.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="card" style={{ marginTop: 16 }}>
                <Scale label="Gêne pendant la séance" value={pain} onChange={setPain} tone="var(--orange)" />
              </div>
            </>
          )}
        </div>
        <footer className="player-foot">
          {progress.sets.length > 0 && (
            <button className="primary" disabled={saving} onClick={save}>
              {saving ? "Enregistrement…" : stravaConnected ? "Terminer et envoyer sur Strava" : "Terminer"}
            </button>
          )}
          <button className="quiet" onClick={() => (quitting ? onEnd() : setQuitting(true))}>
            {quitting ? "Confirmer : tout effacer" : "Abandonner la séance"}
          </button>
        </footer>
      </Screen>
    );
  }

  const doing = `Série ${step.set} sur ${step.sets}${step.side ? ` · côté ${SIDE[step.side]}` : ""}`;
  if (restLeft !== null) {
    return (
      <Screen>
        {head}
        <div className="player-body rest">
          <p className="secondary">Récupère</p>
          <p className="rest-clock num">{formatClock(restLeft)}</p>
          <p className="secondary">Ensuite</p>
          <p className="player-title">{exercise.name}</p>
          <p className="secondary">{doing}</p>
          <Drawing id={exercise.id} />
        </div>
        <footer className="player-foot">
          <button className="primary" onClick={() => setRest(null)}>
            Continuer <ArrowRight size={20} weight="bold" aria-hidden />
          </button>
        </footer>
      </Screen>
    );
  }

  return (
    <Screen>
      {head}
      <div className="player-body">
        <Drawing id={exercise.id} />
        <p className="player-title">{exercise.name}</p>
        <p className="secondary">{doing}</p>
        {step.seconds !== null ? (
          <p className="rest-clock num">{formatClock(holdLeft ?? step.seconds)}</p>
        ) : (
          <div className="steppers">
            <Stepper label="Répétitions" value={reps} step={1} min={1} onChange={setReps} />
            {exercise.weighted && <Stepper label="Charge" value={weight} unit="kg" step={1} onChange={setWeight} />}
          </div>
        )}
        <ol className="how">
          {exercise.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <div className="card cue">
          <p>
            <b>À sentir</b> {exercise.feel}
          </p>
          <p>
            <b>À éviter</b> {exercise.avoid}
          </p>
        </div>
        <a className="video" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(exercise.search)}`} target="_blank" rel="noreferrer">
          <PlayCircle size={20} weight="fill" aria-hidden /> Voir en vidéo
        </a>
      </div>
      <footer className="player-foot">
        {step.seconds !== null ? (
          <button
            className="primary"
            onClick={() => {
              openSound();
              if (hold === null) setHold(Date.now() + step.seconds! * 1000);
              // Stopped early: what was really held counts.
              else complete(Math.max(1, step.seconds! - (holdLeft ?? 0)));
            }}
          >
            {hold === null ? <Play size={20} weight="fill" aria-hidden /> : <Pause size={20} weight="fill" aria-hidden />}
            {hold === null ? "Lancer le chrono" : "Arrêter ici"}
          </button>
        ) : (
          <button className="primary" onClick={() => complete(null)}>
            <Check size={20} weight="bold" aria-hidden /> Série faite
          </button>
        )}
      </footer>
    </Screen>
  );
}

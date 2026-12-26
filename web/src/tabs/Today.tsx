import { CaretRight, Gear, MapPin, PersonSimpleRun, Plus, Warning, X } from "@phosphor-icons/react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AgendaSheet } from "../components/AgendaSheet";
import { useData } from "../data/context";
import { isRun, type AgendaEvent, type Task } from "../data/types";
import { alerts, payPeriods, recurringSpending, runway, summarize } from "../lib/budget";
import { useCapture } from "../lib/capture";
import { formatTime } from "../lib/format";
import { useRoute } from "../lib/route";
import { MobilityRow, useMobilityDone } from "./sport/Strength";
import { planTitle } from "./sport/Plan";

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** A round tick, filled once done. */
function Tick({ done }: { done: boolean }) {
  return (
    <span className="tick" data-done={done} aria-hidden>
      {done && (
        <svg viewBox="0 0 12 12" width="12" height="12">
          <path d="M2.5 6.5l2.2 2.2L9.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** What gets done before anything else: the mobility, then the dream, while it is still there. */
function Morning() {
  const { entries } = useData();
  const { open } = useCapture();
  const mobilityDone = useMobilityDone();
  const skipKey = `dream-skip-${dayKey()}`;
  const [skipped, setSkipped] = useState(() => {
    try {
      return localStorage.getItem(skipKey) === "1";
    } catch {
      return false;
    }
  });
  const now = new Date();
  const dreamDone = entries.some((e) => e.kind === "dream" && sameDay(e.createdAt, now));
  // A dream is for the morning: after noon the question is dropped, not left to nag.
  const askDream = !dreamDone && !skipped && now.getHours() < 12;
  if (mobilityDone && !askDream && !dreamDone) return null;

  return (
    <section className="section">
      <div className="section-header">
        <h2>Ce matin</h2>
      </div>
      <ul className="checklist card">
        <li>
          <MobilityRow />
        </li>
        {(askDream || dreamDone) && (
          <li className="with-side">
            <button className={`task-row${dreamDone ? " is-done" : ""}`} onClick={() => open("dream")} disabled={dreamDone}>
              <Tick done={dreamDone} />
              <span className="task-text">Noter mon rêve</span>
            </button>
            {askDream && (
              <button
                className="side-action"
                onClick={() => {
                  try {
                    localStorage.setItem(skipKey, "1");
                  } catch {
                    // Private mode: it comes back on the next visit, that is all.
                  }
                  setSkipped(true);
                }}
              >
                Pas de rêve
              </button>
            )}
          </li>
        )}
      </ul>
    </section>
  );
}

interface Line {
  key: string;
  /** Null for all-day events. */
  at: Date | null;
  end: Date | null;
  title: string;
  place: string | null;
  run: boolean;
  done: boolean;
}

/** Today's events, kept for the next visit so the page never opens empty. */
function useAgenda(linked: boolean) {
  const { loadAgenda } = useData();
  const [events, setEvents] = useState<AgendaEvent[] | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("agenda-today") ?? "null") as { day: string; events: AgendaEvent[] } | null;
      if (!saved || saved.day !== dayKey()) return null;
      return saved.events.map((e) => ({ ...e, start: e.start ? new Date(e.start) : null, end: e.end ? new Date(e.end) : null }));
    } catch {
      return null;
    }
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!linked) {
      setEvents(null);
      return;
    }
    let alive = true;
    let last = 0;
    const refresh = () => {
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      loadAgenda().then(
        (list) => {
          if (!alive) return;
          setEvents(list);
          setFailed(false);
          try {
            localStorage.setItem("agenda-today", JSON.stringify({ day: dayKey(), events: list }));
          } catch {
            // Not kept: the next visit simply waits for the server.
          }
        },
        () => alive && setFailed(true),
      );
    };
    refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [linked, loadAgenda]);

  return { events, failed };
}

/** The day, in order: what the calendar holds, and the run of the plan if it is not already in it. */
function Programme() {
  const { agendaLinked, plan, activities } = useData();
  const [sheet, setSheet] = useState(false);
  const { events, failed } = useAgenda(agendaLinked);
  const now = new Date();

  const lines = useMemo<Line[]>(() => {
    const out: Line[] = (events ?? []).map((e) => ({ key: e.id, at: e.start, end: e.end, title: e.title, place: e.location, run: false, done: false }));
    const ran = activities.some((a) => isRun(a) && sameDay(a.date, new Date()));
    for (const p of plan) {
      if (!sameDay(p.start, new Date())) continue;
      const title = planTitle(p.title);
      // A training session often sits in the calendar too: shown once.
      if (out.some((l) => l.at && Math.abs(l.at.getTime() - p.start.getTime()) < 10 * 60_000)) continue;
      out.push({ key: p.id, at: p.start, end: null, title, place: null, run: true, done: ran });
    }
    return out.sort((a, b) => (a.at ? a.at.getTime() : -1) - (b.at ? b.at.getTime() : -1));
  }, [events, plan, activities]);

  return (
    <section className="section">
      <div className="section-header">
        <h2>Programme</h2>
        <button className="link icon-link" onClick={() => setSheet(true)} aria-label="Régler l'agenda">
          <Gear size={20} aria-hidden />
        </button>
      </div>
      {!agendaLinked && lines.length === 0 ? (
        <button className="card connect-card" onClick={() => setSheet(true)}>
          <span>
            <b>Relier ton agenda</b>
            <span className="secondary">Ton programme du jour apparaît ici.</span>
          </span>
          <CaretRight size={16} weight="bold" aria-hidden />
        </button>
      ) : (
        <ul className="checklist card agenda">
          {lines.map((l) => {
            const past = l.at !== null && (l.end ?? new Date(l.at.getTime() + 30 * 60_000)) < now;
            return (
              <li key={l.key} className={past || l.done ? "past" : ""}>
                <span className="when num">{l.at ? formatTime(l.at) : "Journée"}</span>
                <span className="task-text">
                  {l.run && <PersonSimpleRun size={16} weight="fill" className="run-icon" aria-hidden />}
                  {l.title}
                  {l.place && (
                    <small>
                      <MapPin size={12} aria-hidden /> {l.place}
                    </small>
                  )}
                </span>
              </li>
            );
          })}
          {lines.length === 0 && (
            <li className="empty-row">
              {events === null && !failed ? "Chargement…" : failed && events === null ? "Agenda indisponible pour l'instant." : "Rien de prévu aujourd'hui."}
            </li>
          )}
        </ul>
      )}
      <AgendaSheet open={sheet} onOpenChange={setSheet} />
    </section>
  );
}

/** Open tasks, then the ones ticked off today; a new one is a line away. */
function Tasks() {
  const { tasks, addTask, setTaskDone, deleteTask } = useData();
  const [text, setText] = useState("");
  const now = new Date();
  const shown = tasks
    .filter((t) => !t.done || (t.doneAt !== null && sameDay(t.doneAt, now)))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.done ? (b.doneAt?.getTime() ?? 0) - (a.doneAt?.getTime() ?? 0) : a.createdAt.getTime() - b.createdAt.getTime()));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    try {
      await addTask(value);
    } catch {
      setText(value);
      toast.error("La tâche n'a pas pu être ajoutée.");
    }
  }
  const tick = (t: Task) => setTaskDone(t.id, !t.done).catch(() => toast.error("Impossible de modifier la tâche."));

  return (
    <section className="section">
      <div className="section-header">
        <h2>Tâches</h2>
      </div>
      <ul className="checklist card">
        {shown.map((t) => (
          <li key={t.id} className={`with-side${t.done ? " past" : ""}`}>
            <button className="task-row" onClick={() => tick(t)}>
              <Tick done={t.done} />
              <span className="task-text">{t.text}</span>
            </button>
            <button className="side-icon" onClick={() => deleteTask(t.id).catch(() => toast.error("Suppression impossible."))} aria-label={`Supprimer « ${t.text} »`}>
              <X size={16} aria-hidden />
            </button>
          </li>
        ))}
        <li>
          <form className="task-add" onSubmit={submit}>
            <Plus size={18} weight="bold" aria-hidden />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ajouter une tâche" aria-label="Nouvelle tâche" enterKeyHint="done" maxLength={300} />
          </form>
        </li>
      </ul>
    </section>
  );
}

/** Shown only when something is wrong today: a coming overdraft, a double charge. */
function MoneyAlert() {
  const { transactions, holdings } = useData();
  const { navigate } = useRoute();
  const watch = useMemo(() => {
    const now = new Date();
    const periods = payPeriods(transactions, 2, now);
    const current = summarize(transactions, periods[periods.length - 1]);
    const recurring = recurringSpending(transactions, now);
    const run = runway(holdings, transactions, recurring, current.period, now);
    return alerts(transactions, recurring, run, now).filter((a) => a.kind === "overdraft" || a.kind === "duplicate");
  }, [transactions, holdings]);
  if (!watch.length) return null;
  return (
    <section className="section">
      <ul className="checklist card">
        {watch.slice(0, 2).map((a) => (
          <li key={a.title}>
            <button className="task-row alert-row" onClick={() => navigate({ tab: "finance", path: [] })}>
              <Warning size={20} weight="fill" aria-hidden />
              <span className="task-text">{a.title}</span>
              <CaretRight size={14} weight="bold" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The page to open on waking up: what to do before anything else, the day's programme,
 * the tasks. Short on purpose; the detail lives in each tab.
 */
export function Today() {
  return (
    <>
      <Morning />
      <Programme />
      <Tasks />
      <MoneyAlert />
    </>
  );
}

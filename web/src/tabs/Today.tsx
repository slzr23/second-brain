import { CaretRight, CheckCircle, Copy, Warning } from "@phosphor-icons/react";
import { useMemo } from "react";
import { useData } from "../data/context";
import { isSpending, type Entry } from "../data/types";
import { alerts, CURRENT_ACCOUNT, inCurrentAccount, payPeriods, recurringSpending, runway, summarize } from "../lib/budget";
import { formatDayHeading, formatEuros } from "../lib/format";
import { useRoute } from "../lib/route";
import { isRun } from "../data/types";
import { Today as SportToday } from "./sport/Home";
import { ActivityRow, useHeart } from "./sport/shared";

const DAY = 86_400_000;
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The run done today, if any, else the form and the next session. */
function SportBlock() {
  const { activities } = useData();
  const h = useHeart();
  const { navigate } = useRoute();
  const done = activities.filter((a) => isRun(a) && sameDay(a.date, new Date()));
  return (
    <section className="section">
      <div className="section-header">
        <h2>Sport</h2>
        <button className="link" onClick={() => navigate({ tab: "sport", path: [] })}>
          Tout voir
        </button>
      </div>
      {done.length > 0 && (
        <ul className="list">
          {done.map((a) => (
            <ActivityRow key={a.id} a={a} h={h} />
          ))}
        </ul>
      )}
      <SportToday empty="Pas de séance prévue." />
    </section>
  );
}

/** What is left until payday, and only what needs a decision today. */
function MoneyBlock() {
  const { transactions, holdings } = useData();
  const { navigate } = useRoute();
  const now = new Date();
  const m = useMemo(() => {
    const periods = payPeriods(transactions, 2, now);
    const current = summarize(transactions, periods[periods.length - 1]);
    const recurring = recurringSpending(transactions, now);
    const run = runway(holdings, transactions, recurring, current.period, now);
    // The yearly fee tally is not for today; an overdraft or a double charge is.
    const watch = alerts(transactions, recurring, run, now).filter((a) => a.kind === "overdraft" || a.kind === "duplicate");
    const toSort = transactions.filter((t) => inCurrentAccount(t) && isSpending(t) && t.necessity === null).length;
    return { current, run, watch, toSort };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, holdings]);

  if (!transactions.length && !holdings.some((h) => h.group === CURRENT_ACCOUNT)) return null;
  const { run, current, watch, toSort } = m;
  const left = run.leftCents;
  const items = [
    ...watch.map((a) => ({ key: a.title, icon: a.kind === "duplicate" ? Copy : Warning, text: a.title, bad: true })),
    ...(toSort > 0 ? [{ key: "sort", icon: Warning, text: `${toSort} dépense${toSort > 1 ? "s" : ""} à classer`, bad: false }] : []),
  ].slice(0, 3);

  return (
    <section className="section">
      <div className="section-header">
        <h2>Argent</h2>
        <button className="link" onClick={() => navigate({ tab: "finance", path: [] })}>
          Tout voir
        </button>
      </div>
      <div className="card">
        <p className="card-title">{left !== null ? "Il te reste avant la paie" : "Dépensé ce mois-ci"}</p>
        <p className={`hero-value${left !== null && left < 0 ? " negative" : ""}`}>{formatEuros(left ?? current.spentCents)}</p>
        {left !== null && (
          <p className="secondary" style={{ fontSize: 15 }}>
            Paie dans {run.daysToPayday} jour{run.daysToPayday > 1 ? "s" : ""}
            {run.upcomingCents > 0 ? `, ${formatEuros(run.upcomingCents)} de prélèvements encore prévus` : ""}.
          </p>
        )}
        {items.length > 0 ? (
          <ul className="today-todo divided">
            {items.map((i) => (
              <li key={i.key} className={i.bad ? "ko" : ""}>
                <button onClick={() => navigate({ tab: "finance", path: [] })}>
                  <i.icon size={18} weight="fill" aria-hidden />
                  {i.text}
                  <CaretRight size={14} weight="bold" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="today-ok divided">
            <CheckCircle size={18} weight="fill" aria-hidden /> Rien à régler.
          </p>
        )}
      </div>
    </section>
  );
}

/** One older entry a day, the same all day: notes are written to be read again. */
export function noteToReread(entries: Entry[], now = new Date()): Entry | null {
  const old = entries.filter((e) => now.getTime() - e.createdAt.getTime() > 7 * DAY);
  const pool = old.length ? old : entries;
  if (!pool.length) return null;
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / DAY);
  return pool[day % pool.length];
}

function ThoughtBlock() {
  const { entries } = useData();
  const { navigate } = useRoute();
  const e = useMemo(() => noteToReread(entries), [entries]);
  if (!e) return null;
  return (
    <section className="section">
      <div className="section-header">
        <h2>À relire</h2>
        <button className="link" onClick={() => navigate({ tab: "pensees", path: [] })}>
          Journal
        </button>
      </div>
      <article className={`card entry-card tone-${e.kind}`}>
        <p className="entry-meta">
          <span className="kind">{e.kind === "dream" ? "Rêve" : "Note"}</span>
          <time>{formatDayHeading(e.createdAt)}</time>
        </p>
        <p className="entry-text today-clamp">{e.text}</p>
      </article>
    </section>
  );
}

/**
 * The page to open in the morning: what to run, what is left to spend, one note to read again.
 * It shows what asks for a decision, nothing else; the detail is one tap away in each tab.
 */
export function Today() {
  return (
    <>
      <SportBlock />
      <MoneyBlock />
      <ThoughtBlock />
    </>
  );
}

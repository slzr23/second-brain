import { useMemo, useState } from "react";
import { useData } from "../../data/context";
import { KIND_LABEL, kindOf, totals, type Kind } from "../../lib/training";
import type { Activity } from "../../data/types";
import { ActivityRow, KIND_TONE, SportSwitch, useHeart } from "./shared";

const monthYear = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const PAGE = 30;
const ORDER: Kind[] = ["easy", "long", "intervals", "tempo", "race", "strength", "steady", "other"];

/** Every session, month by month, filtered by kind. */
export function Sessions() {
  const { activities } = useData();
  const h = useHeart();
  const [kind, setKind] = useState<Kind | null>(null);
  const [shown, setShown] = useState(PAGE);
  const present = useMemo(() => new Set(activities.map((a) => kindOf(a, h))), [activities, h]);
  const list = useMemo(() => (kind ? activities.filter((a) => kindOf(a, h) === kind) : activities), [activities, h, kind]);

  const months = new Map<string, Activity[]>();
  for (const a of list.slice(0, shown)) {
    const key = capitalize(monthYear.format(a.date));
    months.set(key, [...(months.get(key) ?? []), a]);
  }
  return (
    <>
      <SportSwitch value="seances" />
      <div className="filter-chips" role="group" aria-label="Type de séance">
        <button className="filter-chip" aria-pressed={kind === null} onClick={() => setKind(null)}>
          Toutes
        </button>
        {ORDER.filter((k) => present.has(k)).map((k) => (
          <button key={k} className="filter-chip" style={{ ["--tone" as string]: KIND_TONE[k] }} aria-pressed={kind === k} onClick={() => setKind(k)}>
            <i />
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      {[...months].map(([name, items]) => {
        // Totals of the whole month, not only of the rows already shown.
        const whole = totals(
          list.filter((a) => capitalize(monthYear.format(a.date)) === name),
          h,
        );
        return (
          <section key={name} className="section" style={{ marginTop: 20 }}>
            <div className="section-header">
              <h2>{name}</h2>
              <span className="secondary">
                {whole.sessions} séance{whole.sessions > 1 ? "s" : ""}
                {whole.km > 0 && ` · ${Math.round(whole.km)} km`}
              </span>
            </div>
            <ul className="list">
              {items.map((a) => (
                <ActivityRow key={a.id} a={a} h={h} />
              ))}
            </ul>
          </section>
        );
      })}
      {list.length === 0 && (
        <div className="card">
          <p className="empty">Aucune séance pour l'instant.</p>
        </div>
      )}
      {shown < list.length && (
        <button className="card more-button" style={{ marginTop: 12 }} onClick={() => setShown((n) => n + PAGE)}>
          Afficher plus
        </button>
      )}
    </>
  );
}

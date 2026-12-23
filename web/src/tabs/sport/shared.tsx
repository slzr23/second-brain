import {
  Barbell,
  Basketball,
  Bicycle,
  CaretRight,
  PersonSimpleHike,
  PersonSimpleRun,
  PersonSimpleSki,
  PersonSimpleWalk,
  SoccerBall,
  SwimmingPool,
  TennisBall,
  Volleyball,
  type Icon,
} from "@phosphor-icons/react";
import { useMemo } from "react";
import { Segmented } from "../../components/Segmented";
import { useData } from "../../data/context";
import { isRun, type Activity } from "../../data/types";
import { formatDuration, formatPace, formatShortDay } from "../../lib/format";
import { useRoute } from "../../lib/route";
import { sportLabel } from "../../lib/sport";
import { heart, KIND_LABEL, kindOf, titleOf, type Heart, type Kind } from "../../lib/training";

const SPORT_ICONS: Record<string, Icon> = {
  Run: PersonSimpleRun,
  TrailRun: PersonSimpleRun,
  VirtualRun: PersonSimpleRun,
  Ride: Bicycle,
  VirtualRide: Bicycle,
  Swim: SwimmingPool,
  Hike: PersonSimpleHike,
  Walk: PersonSimpleWalk,
  Soccer: SoccerBall,
  Padel: TennisBall,
  Tennis: TennisBall,
  Basketball,
  Volleyball,
  AlpineSki: PersonSimpleSki,
  Workout: Barbell,
  WeightTraining: Barbell,
};

/** One colour per kind of session, always next to its name. */
export const KIND_TONE: Record<Kind, string> = {
  race: "var(--purple)",
  intervals: "var(--red)",
  tempo: "var(--orange)",
  steady: "var(--orange)",
  long: "var(--blue)",
  easy: "var(--green)",
  strength: "var(--indigo)",
  other: "var(--teal)",
};
export const kindName = (a: Activity, kind: Kind) => (kind === "other" ? sportLabel(a.sport) : KIND_LABEL[kind]);

export function useHeart(): Heart {
  const { profile, activities, health } = useData();
  return useMemo(() => heart(profile, activities, health), [profile, activities, health]);
}

const PARTS = [
  { id: "resume", label: "Résumé" },
  { id: "tendances", label: "Tendances" },
  { id: "seances", label: "Séances" },
] as const;

export function SportSwitch({ value }: { value: (typeof PARTS)[number]["id"] }) {
  const { navigate } = useRoute();
  return (
    <div className="finance-switch">
      <Segmented id="sport-part" label="Partie" options={PARTS} value={value} onChange={(v) => navigate({ tab: "sport", path: v === "resume" ? [] : [v] })} />
    </div>
  );
}

export function SportAvatar({ a, h }: { a: Activity; h: Heart }) {
  const SportIcon = SPORT_ICONS[a.sport] ?? Barbell;
  return (
    <span className="avatar" style={{ ["--tone" as string]: KIND_TONE[kindOf(a, h)] }} aria-hidden>
      <SportIcon size={22} weight="fill" />
    </span>
  );
}

/** Opens a session on top of the current page, so that "back" returns here. */
export function useOpenSession() {
  const { route, navigate } = useRoute();
  return (id: string) => navigate({ tab: "sport", path: [...route.path, "seance", id] });
}

/** "Aujourd'hui", "Hier", "lun. 21 déc.": no time, the row is narrow. */
function shortWhen(date: Date): string {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(new Date()) - midnight(date)) / 86_400_000);
  return days === 0 ? "aujourd'hui" : days === 1 ? "hier" : formatShortDay(date);
}

export function ActivityRow({ a, h }: { a: Activity; h: Heart }) {
  const open = useOpenSession();
  const kind = kindOf(a, h);
  const title = titleOf(a, h);
  const name = kindName(a, kind);
  return (
    <li>
      <button className="list-row link-row activity-row" onClick={() => open(a.id)}>
        <SportAvatar a={a} h={h} />
        <span className="list-row-body">
          <span className="list-row-title">{title}</span>
          <span className="list-row-sub">
            {title === name ? "" : `${name} · `}
            {title === name ? shortWhen(a.date).replace(/^./, (c) => c.toUpperCase()) : shortWhen(a.date)}
          </span>
        </span>
        <span className="value-stack">
          <span className="list-row-value num">
            {a.distanceM > 1000 && isRun(a)
              ? `${(a.distanceM / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
              : formatDuration(a.durationS)}
          </span>
          {isRun(a) && a.paceSecKm > 0 && <span className="list-row-sub num">{formatPace(a.paceSecKm)} /km</span>}
        </span>
        <CaretRight size={16} weight="bold" className="chevron" aria-hidden />
      </button>
    </li>
  );
}

/** "+2" / "−3 km", grey: more is not always better. */
export function Delta({ value, unit = "", digits = 0 }: { value: number; unit?: string; digits?: number }) {
  const shown = Math.round(value * 10 ** digits) / 10 ** digits;
  return <span className="delta num">{shown === 0 ? "=" : `${shown > 0 ? "+" : "−"}${Math.abs(shown).toLocaleString("fr-FR")}${unit}`}</span>;
}

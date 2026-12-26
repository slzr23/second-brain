import ical from "node-ical";

/** One line of the day's programme. Times are ISO instants; all-day events carry none. */
export interface AgendaEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: string | null;
  end: string | null;
  location: string | null;
}

const PARIS = "Europe/Paris";
const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: PARIS,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** "YYYY-MM-DD" of an instant, on Paris time. */
export function parisDay(date: Date): string {
  const p = Object.fromEntries(parts.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Minutes Paris is ahead of UTC at that instant (60 in winter, 120 in summer). */
function offsetMinutes(date: Date): number {
  const p = Object.fromEntries(parts.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000) / 60_000;
}

/** The instants a Paris day starts and ends at. */
export function parisDayRange(day: string): { from: Date; to: Date } {
  const [y, m, d] = day.split("-").map(Number);
  const at = (dd: number) => {
    const guess = Date.UTC(y, m - 1, dd);
    return new Date(guess - offsetMinutes(new Date(guess)) * 60_000);
  };
  return { from: at(d), to: at(d + 1) };
}

/** An all-day date as written in the file: the library builds it at local midnight, so read it back locally. */
const dateOnly = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

interface Raw {
  uid?: string;
  summary?: unknown;
  location?: unknown;
  status?: string;
  start: Date;
  end?: Date;
  datetype?: string;
}

const text = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" && "val" in v ? String((v as { val: unknown }).val) : "");

/** The events of one Paris day, from the text of an .ics file, recurring ones expanded, in time order. */
export async function eventsOfDay(ics: string, day: string): Promise<AgendaEvent[]> {
  const data = await ical.async.parseICS(ics);
  const { from, to } = parisDayRange(day);
  const out: AgendaEvent[] = [];

  const push = (e: Raw, key: string) => {
    if (e.status === "CANCELLED" || !e.start) return;
    const title = text(e.summary).trim() || "(sans titre)";
    const location = text(e.location).trim() || null;
    if (e.datetype === "date") {
      // An all-day event lasts until the day before its (exclusive) end.
      const first = dateOnly(e.start);
      const last = e.end ? addDays(dateOnly(e.end), -1) : first;
      if (first <= day && day <= (last < first ? first : last)) out.push({ id: key, title, allDay: true, start: null, end: null, location });
      return;
    }
    const end = e.end ?? e.start;
    const overlaps = e.start < to && (end > from || e.start >= from);
    if (overlaps) out.push({ id: key, title, allDay: false, start: e.start.toISOString(), end: end.toISOString(), location });
  };

  for (const [key, e] of Object.entries(data)) {
    if (!e || e.type !== "VEVENT") continue;
    const ev = e as unknown as Raw & { rrule?: unknown };
    if (ev.rrule) {
      for (const occ of ical.expandRecurringEvent(e as never, {
        from: new Date(from.getTime() - 86_400_000),
        to: new Date(to.getTime() + 86_400_000),
        includeOverrides: true,
        excludeExdates: true,
      })) {
        const o = occ as unknown as Raw & { isFullDay?: boolean };
        push({ ...o, datetype: o.isFullDay ? "date" : o.datetype }, `${key}@${o.start.toISOString()}`);
      }
    } else {
      push(ev, key);
    }
  }

  return out.sort((a, b) => (Number(a.allDay) === Number(b.allDay) ? (a.start ?? "").localeCompare(b.start ?? "") : a.allDay ? -1 : 1));
}

/** What a user pastes is "webcal://…" or "https://calendar.google.com/…/basic.ics". */
export function normalizeCalendarUrl(input: string): string | null {
  const raw = input.trim().replace(/^webcal:\/\//i, "https://");
  try {
    const url = new URL(raw);
    // Only Google's secret address: this is fetched from the server, so it must not point anywhere else.
    if (url.protocol !== "https:" || url.hostname !== "calendar.google.com" || !/\.ics$/i.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

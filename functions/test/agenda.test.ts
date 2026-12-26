import { describe, expect, it } from "vitest";
import { eventsOfDay, normalizeCalendarUrl, parisDayRange } from "../src/agenda/events";

const TZ = `BEGIN:VTIMEZONE
TZID:Europe/Paris
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
END:VTIMEZONE`;
const cal = (...events: string[]) => `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//test//EN\n${TZ}\n${events.map((e) => `BEGIN:VEVENT\n${e}\nEND:VEVENT`).join("\n")}\nEND:VCALENDAR`;
const hours = (e: { start: string | null }) => (e.start ? new Date(e.start).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }) : null);

describe("day range", () => {
  it("follows winter and summer time", () => {
    expect(parisDayRange("2026-12-26").from.toISOString()).toBe("2026-12-25T23:00:00.000Z");
    expect(parisDayRange("2026-07-14").from.toISOString()).toBe("2026-07-13T22:00:00.000Z");
    expect(parisDayRange("2026-10-25").to.getTime() - parisDayRange("2026-10-25").from.getTime()).toBe(25 * 3_600_000);
  });
});

describe("eventsOfDay", () => {
  it("lists the day's events in order, with all-day ones first", async () => {
    const ics = cal(
      "UID:a\nDTSTART;TZID=Europe/Paris:20261226T140000\nDTEND;TZID=Europe/Paris:20261226T150000\nSUMMARY:Après-midi",
      "UID:b\nDTSTART;TZID=Europe/Paris:20261226T090000\nDTEND;TZID=Europe/Paris:20261226T093000\nSUMMARY:Matin",
      "UID:c\nDTSTART;VALUE=DATE:20261226\nDTEND;VALUE=DATE:20261227\nSUMMARY:Toute la journée",
      "UID:d\nDTSTART;TZID=Europe/Paris:20261227T090000\nDTEND;TZID=Europe/Paris:20261227T100000\nSUMMARY:Demain",
    );
    const day = await eventsOfDay(ics, "2026-12-26");
    expect(day.map((e) => e.title)).toEqual(["Toute la journée", "Matin", "Après-midi"]);
    expect(day.map(hours)).toEqual([null, "09:00", "14:00"]);
  });

  it("expands weekly events, honours exceptions and moved occurrences", async () => {
    const ics = cal(
      "UID:w\nDTSTART;TZID=Europe/Paris:20261207T090000\nDTEND;TZID=Europe/Paris:20261207T100000\nRRULE:FREQ=WEEKLY;BYDAY=MO,SA\nEXDATE;TZID=Europe/Paris:20261219T090000\nSUMMARY:Point",
      "UID:w\nRECURRENCE-ID;TZID=Europe/Paris:20261226T090000\nDTSTART;TZID=Europe/Paris:20261226T140000\nDTEND;TZID=Europe/Paris:20261226T150000\nSUMMARY:Point décalé",
    );
    expect((await eventsOfDay(ics, "2026-12-26")).map((e) => [e.title, hours(e)])).toEqual([["Point décalé", "14:00"]]);
    expect(await eventsOfDay(ics, "2026-12-19")).toEqual([]); // skipped that day
    expect((await eventsOfDay(ics, "2026-12-14")).map(hours)).toEqual(["09:00"]);
    expect(await eventsOfDay(ics, "2026-12-15")).toEqual([]);
  });

  it("keeps the wall-clock time across the change to summer time", async () => {
    const ics = cal("UID:s\nDTSTART;TZID=Europe/Paris:20260316T090000\nDTEND;TZID=Europe/Paris:20260316T100000\nRRULE:FREQ=WEEKLY;BYDAY=MO\nSUMMARY:Lundi");
    expect((await eventsOfDay(ics, "2026-03-23")).map(hours)).toEqual(["09:00"]);
    expect((await eventsOfDay(ics, "2026-04-06")).map(hours)).toEqual(["09:00"]);
  });

  it("shows a multi-day event on each of its days, and drops cancelled ones", async () => {
    const ics = cal(
      "UID:t\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20261227\nSUMMARY:Voyage",
      "UID:x\nDTSTART;TZID=Europe/Paris:20261226T090000\nDTEND;TZID=Europe/Paris:20261226T100000\nSTATUS:CANCELLED\nSUMMARY:Annulé",
    );
    expect((await eventsOfDay(ics, "2026-12-26")).map((e) => e.title)).toEqual(["Voyage"]);
    expect(await eventsOfDay(ics, "2026-12-27")).toEqual([]);
  });

  it("puts an event given in UTC on the right Paris day", async () => {
    const ics = cal("UID:u\nDTSTART:20261226T233000Z\nDTEND:20261227T003000Z\nSUMMARY:Nuit");
    expect((await eventsOfDay(ics, "2026-12-27")).map(hours)).toEqual(["00:30"]);
    expect(await eventsOfDay(ics, "2026-12-26")).toEqual([]);
  });
});

describe("normalizeCalendarUrl", () => {
  it("accepts only Google's secret .ics address", () => {
    expect(normalizeCalendarUrl("webcal://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics")).toBe(
      "https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics",
    );
    expect(normalizeCalendarUrl("https://evil.example/basic.ics")).toBeNull();
    expect(normalizeCalendarUrl("http://calendar.google.com/a/basic.ics")).toBeNull();
    expect(normalizeCalendarUrl("https://calendar.google.com/calendar/u/0/r")).toBeNull();
    expect(normalizeCalendarUrl("pas une adresse")).toBeNull();
  });
});

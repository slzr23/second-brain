import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  getDoc,
  getDocs,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import { withoutEmpty } from "../../../functions/src/sport/detail";
import { db, functions } from "../lib/firebase";
import { DataContext } from "./context";
import { mergeHistory } from "../import/history";
import type { DaySnapshot } from "../lib/finance";
import {
  accountHoldingId,
  isRun,
  trackerFor,
  type Activity,
  type AthleteProfile,
  type BankStatus,
  type DataSource,
  type DreamReport,
  type Entry,
  type HealthDay,
  type HydrationDay,
  type Holding,
  type HoldingInput,
  type PlannedSession,
  type Streams,
  type Task,
  type Transaction,
  type WeekStats,
} from "./types";

const toDate = (value: unknown) => (value instanceof Timestamp ? value.toDate() : new Date());

/** Live subscription to users/{uid}/{name}, newest first. `items` is null until the first snapshot. */
/**
 * Live subscription to users/{uid}/{name}, newest first: the `max` latest, or with
 * `sinceMonths`, everything from that many months back (spending comparisons need it).
 */
function useLiveCollection<T>(uid: string, name: string, field: string, map: (id: string, d: DocumentData) => T, max = 100, sinceMonths?: number) {
  const [items, setItems] = useState<T[] | null>(null);
  useEffect(() => {
    const now = new Date();
    const since = sinceMonths ? new Date(now.getFullYear(), now.getMonth() - sinceMonths, 1) : null;
    const ref = collection(db, "users", uid, name);
    const q = since ? query(ref, where(field, ">=", Timestamp.fromDate(since)), orderBy(field, "desc")) : query(ref, orderBy(field, "desc"), limit(max));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => map(d.id, d.data()))));
  }, [uid, name, field, map, max, sinceMonths]); // `map` is a module-level function, so it never changes.
  return items;
}

const mapEntry = (id: string, d: DocumentData): Entry => ({
  id,
  kind: d.kind,
  text: d.text,
  tags: d.tags ?? [],
  createdAt: toDate(d.createdAt),
});

const mapTask = (id: string, d: DocumentData): Task => ({
  id,
  text: d.text,
  done: d.done === true,
  createdAt: toDate(d.createdAt),
  doneAt: d.doneAt ? toDate(d.doneAt) : null,
});

const mapTransaction = (id: string, d: DocumentData): Transaction => ({
  id,
  amountCents: d.amountCents,
  date: toDate(d.date),
  label: d.label,
  merchant: d.merchant ?? null,
  necessity: d.necessity ?? null,
  source: d.source,
  account: d.account ?? null,
  transfer: d.transfer ?? null,
  bankCategory: d.bankCategory ?? null,
  category: d.category ?? null,
  categorySource: d.categorySource ?? null,
  oneOff: typeof d.oneOff === "boolean" ? d.oneOff : null,
  suggestedNecessity: d.suggestedNecessity ?? null,
});

const mapActivity = (id: string, d: DocumentData): Activity => ({
  id,
  name: d.name ?? "Course",
  sport: d.sport ?? "Run",
  date: toDate(d.date),
  distanceM: d.distanceM ?? 0,
  durationS: d.durationS ?? 0,
  elevationM: d.elevationM ?? null,
  avgHr: d.avgHr ?? null,
  maxHr: d.maxHr ?? null,
  paceSecKm: d.paceSecKm ?? 0,
  relativeEffort: d.relativeEffort ?? null,
  report: d.report ?? null,
  // Older imports hold one leg's count for runs.
  cadence: d.cadence ? (isRun({ sport: d.sport ?? "Run" }) && d.cadence < 120 ? d.cadence * 2 : d.cadence) : null,
  temperatureC: d.temperatureC ?? null,
  tags: d.tags ?? [],
  description: d.description ?? null,
  location: d.location ?? null,
  laps: d.laps ?? [],
  best: d.best ?? {},
  hrHist: d.hrHist ?? null,
  driftPct: d.driftPct ?? null,
  feeling: d.feeling ?? null,
  strength: d.strength ?? null,
  sending: d.source === "app" && d.strava?.state ? { state: d.strava.state, error: d.strava.error ?? null } : null,
});

const mapPlanned = (id: string, d: DocumentData): PlannedSession => ({ id, title: d.title ?? "", description: d.description ?? null, start: toDate(d.start) });

const mapProfile = (d: DocumentData): AthleteProfile => ({ maxHr: d.maxHr ?? null, restHr: d.restHr ?? null, goal: d.goal ?? null, records: d.records ?? {} });

const mapBank = (d: DocumentData): BankStatus => ({
  aspsp: d.aspsp ?? "",
  validUntil: toDate(d.validUntil),
  accounts: (d.accounts ?? []).map((a: { account: string }) => a.account),
  lastSyncedAt: d.lastSyncedAt ? toDate(d.lastSyncedAt) : null,
  added: d.lastResult?.added ?? null,
  status: d.status ?? "active",
  lastError: d.lastError ?? null,
});

const mapHealth = (id: string, d: DocumentData): HealthDay => ({
  day: d.day ?? id,
  sleep: d.sleep ? { ...d.sleep, start: toDate(d.sleep.start), end: toDate(d.sleep.end) } : null,
  restingHr: d.restingHr ?? null,
});

const mapHydration = (id: string, d: DocumentData): HydrationDay => ({ day: d.day ?? id, ml: d.ml ?? 0 });

const mapSnapshot = (_id: string, d: DocumentData): DaySnapshot => ({ day: d.day, byGroup: d.byGroup ?? {} });

const mapReport = (_id: string, d: DocumentData): DreamReport => ({
  weekId: d.weekId,
  summary: d.summary,
  themes: d.themes ?? [],
});

const mapHolding = (id: string, d: DocumentData): Holding => ({
  id,
  group: d.group,
  name: d.name,
  units: d.units,
  unitPrice: d.unitPrice,
  priceDate: d.priceDate instanceof Timestamp ? d.priceDate.toDate() : null,
  priceSource: d.priceSource ?? "manual",
  tracker: d.tracker ?? null,
  history: d.history ?? [],
  investedCents: d.investedCents ?? null,
});

/** A typed price becomes the new base: the evening refresh anchors it on that day's quote. */
const holdingDoc = ({ trackerSymbol, ...input }: HoldingInput) => ({
  ...input,
  priceDate: serverTimestamp(),
  priceSource: "manual",
  tracker: trackerFor(trackerSymbol, input.unitPrice),
});

export function FirestoreDataProvider({ uid, ownerName, weekId, children }: { uid: string; ownerName: string | null; weekId: string; children: ReactNode }) {
  const entries = useLiveCollection(uid, "entries", "createdAt", mapEntry);
  const tasks = useLiveCollection(uid, "tasks", "createdAt", mapTask, 200);
  const [agendaLinked, setAgendaLinked] = useState(false);
  useEffect(() => onSnapshot(doc(db, "users", uid, "agenda", "connection"), (snap) => setAgendaLinked(snap.exists())), [uid]);
  // The whole history (a few thousand small documents): yearly bars and daily balances need it.
  const transactions = useLiveCollection(uid, "transactions", "date", mapTransaction, 0, 120);
  const netWorthDays = useLiveCollection(uid, "netWorth", "day", mapSnapshot, 400);
  const hydration = useLiveCollection(uid, "hydration", "day", mapHydration, 31);
  const health = useLiveCollection(uid, "health", "day", mapHealth, 400);
  // The whole history (a few hundred documents): weekly averages and records need it.
  const activities = useLiveCollection(uid, "activities", "date", mapActivity, 1000);
  const plan = useLiveCollection(uid, "plan", "start", mapPlanned, 400);
  const [stravaConnected, setStravaConnected] = useState(false);
  useEffect(() => onSnapshot(doc(db, "users", uid, "strava", "connection"), (snap) => setStravaConnected(snap.exists())), [uid]);
  const reports = useLiveCollection(uid, "dreamReports", "weekId", mapReport, 1);
  const holdings = useLiveCollection(uid, "holdings", "group", mapHolding);
  const [week, setWeek] = useState<WeekStats | null>(null);
  const [bank, setBank] = useState<BankStatus | null>(null);
  const [profile, setProfile] = useState<AthleteProfile | null>(null);
  useEffect(() => onSnapshot(doc(db, "users", uid, "profile", "athlete"), (snap) => setProfile(snap.exists() ? mapProfile(snap.data()) : null)), [uid]);
  useEffect(() => onSnapshot(doc(db, "users", uid, "bank", "connection"), (snap) => setBank(snap.exists() ? mapBank(snap.data()) : null)), [uid]);

  useEffect(() => onSnapshot(doc(db, "users", uid, "weeklyStats", weekId), (snap) => setWeek(snap.exists() ? ({ goalKm: 40, ...snap.data() } as WeekStats) : null)), [uid, weekId]);

  const value = useMemo<DataSource>(
    () => ({
      loading: entries === null || transactions === null || activities === null,
      entries: entries ?? [],
      dreamReport: reports?.[0] ?? null,
      transactions: transactions ?? [],
      activities: activities ?? [],
      week,
      holdings: holdings ?? [],
      netWorthDays: netWorthDays ?? [],
      hydration: hydration ?? [],
      health: health ?? [],
      profile,
      async saveProfile(next) {
        await setDoc(doc(db, "users", uid, "profile", "athlete"), { ...next, updatedAt: serverTimestamp() });
      },
      async loadStreams(id) {
        const snap = await getDoc(doc(db, "users", uid, "activityStreams", id));
        return snap.exists() ? (snap.data() as Partial<Streams>) : null;
      },
      plan: plan ?? [],
      async importPlan(items) {
        const batch = writeBatch(db);
        for (const { id, start, ...p } of items) batch.set(doc(db, "users", uid, "plan", id), { ...p, start: Timestamp.fromDate(start), updatedAt: serverTimestamp() });
        await batch.commit();
      },
      stravaConnected,
      async connectStrava() {
        const { data } = await httpsCallable<void, { url: string }>(functions, "stravaConnect")();
        window.location.href = data.url;
      },
      async sendToStrava(id) {
        const { data } = await httpsCallable<{ id: string }, { id: string }>(functions, "stravaSend", { timeout: 95_000 })({ id });
        return data.id;
      },
      async saveFeeling(id, feeling) {
        await updateDoc(doc(db, "users", uid, "activities", id), { feeling });
      },
      async saveStrength({ name, start, durationS, log, pain }) {
        const id = `app_${start.getTime()}`;
        await setDoc(doc(db, "users", uid, "activities", id), {
          source: "app",
          name,
          sport: "WeightTraining",
          date: Timestamp.fromDate(start),
          distanceM: 0,
          durationS,
          paceSecKm: 0,
          strength: log,
          feeling: { effort: null, pain },
          createdAt: serverTimestamp(),
        });
        return id;
      },
      async deleteActivity(id) {
        await deleteDoc(doc(db, "users", uid, "activities", id));
      },
      bank,
      async connectBank() {
        const { data } = await httpsCallable<void, { url: string }>(functions, "bankConnect")();
        window.location.href = data.url;
      },
      async syncBank() {
        const { data } = await httpsCallable<void, { added: number }>(functions, "bankSyncNow")();
        return data.added;
      },
      tasks: tasks ?? [],
      async addTask(text) {
        await addDoc(collection(db, "users", uid, "tasks"), { text, done: false, doneAt: null, createdAt: serverTimestamp() });
      },
      async setTaskDone(id, done) {
        await updateDoc(doc(db, "users", uid, "tasks", id), { done, doneAt: done ? serverTimestamp() : null });
      },
      async deleteTask(id) {
        await deleteDoc(doc(db, "users", uid, "tasks", id));
      },
      agendaLinked,
      async linkAgenda(url) {
        const { data } = await httpsCallable<{ url: string }, { today: number }>(functions, "agendaLink", { timeout: 30_000 })({ url });
        return data.today;
      },
      async unlinkAgenda() {
        await httpsCallable(functions, "agendaUnlink")();
      },
      async loadAgenda() {
        const { data } = await httpsCallable<void, { events: { id: string; title: string; allDay: boolean; start: string | null; end: string | null; location: string | null }[] }>(
          functions,
          "agendaToday",
          { timeout: 30_000 },
        )();
        return data.events.map((e) => ({ ...e, start: e.start ? new Date(e.start) : null, end: e.end ? new Date(e.end) : null }));
      },
      async addEntry(kind, text) {
        await addDoc(collection(db, "users", uid, "entries"), {
          kind,
          text,
          tags: [],
          source: "web",
          createdAt: serverTimestamp(),
          weekId,
          analyzed: false,
        });
      },
      async addTransaction({ amountCents, label, necessity }) {
        await addDoc(collection(db, "users", uid, "transactions"), {
          amountCents,
          currency: "EUR",
          date: serverTimestamp(),
          label,
          merchant: null,
          necessity,
          source: "manual",
          card: null,
          bankTxId: null,
          matchedTo: null,
          createdAt: serverTimestamp(),
        });
      },
      async tagTransaction(id, necessity) {
        await updateDoc(doc(db, "users", uid, "transactions", id), { necessity });
      },
      async setCategory(id, category) {
        await updateDoc(doc(db, "users", uid, "transactions", id), { category, categorySource: "me" });
      },
      async setOneOff(id, oneOff) {
        await updateDoc(doc(db, "users", uid, "transactions", id), { oneOff });
      },
      async deleteTransaction(id) {
        await deleteDoc(doc(db, "users", uid, "transactions", id));
      },
      async classifyNow() {
        const { data } = await httpsCallable<void, { lines: number }>(functions, "classifyNow", { timeout: 540_000 })();
        return data.lines;
      },
      async saveHolding(id, input) {
        // merge keeps fields the form does not edit, such as a bank account's history.
        if (id) await setDoc(doc(db, "users", uid, "holdings", id), holdingDoc(input), { merge: true });
        else await addDoc(collection(db, "users", uid, "holdings"), holdingDoc(input));
      },
      async deleteHolding(id) {
        await deleteDoc(doc(db, "users", uid, "holdings", id));
      },
      ownerName,
      async accountMovements(account) {
        const snap = await getDocs(query(collection(db, "users", uid, "transactions"), where("account", "==", account)));
        return snap.docs.map((d) => ({ date: toDate(d.get("date")), amountCents: d.get("amountCents") as number }));
      },
      async deleteAccount(name) {
        const lines = await getDocs(query(collection(db, "users", uid, "transactions"), where("account", "==", name)));
        const own = await getDocs(query(collection(db, "users", uid, "holdings"), where("group", "==", name)));
        const refs = [...lines.docs, ...own.docs].map((d) => d.ref);
        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
          await batch.commit();
        }
      },
      async existingTransactionIds(account) {
        const snap = await getDocs(query(collection(db, "users", uid, "transactions"), where("account", "==", account)));
        return new Set(snap.docs.map((d) => d.id));
      },
      async importTransactions(items, onProgress, replaces = []) {
        const col = collection(db, "users", uid, "transactions");
        // App entries taken over by bank lines are deleted alongside the first lines,
        // in the same batches, so a payment is never counted twice even if the import
        // stops halfway. Batches hold at most 500 writes: 200 lines plus 200 deletions.
        const pending = [...replaces];
        for (let i = 0; i < items.length; i += 200) {
          const batch = writeBatch(db);
          for (const { id, date, ...item } of items.slice(i, i + 200)) {
            batch.set(doc(col, id), { ...item, date: Timestamp.fromDate(date), currency: "EUR", merchant: null, source: "bank", createdAt: serverTimestamp() });
          }
          for (const id of pending.splice(0, 200)) batch.delete(doc(col, id));
          await batch.commit();
          onProgress?.(Math.min(i + 200, items.length));
        }
      },
      async importActivities(items, onProgress) {
        // Up to two writes per activity, and a batch holds 500.
        for (let i = 0; i < items.length; i += 200) {
          const batch = writeBatch(db);
          for (const { id, date, streams, ...item } of items.slice(i, i + 200)) {
            const known = activities?.some((a) => a.id === id);
            const data = { ...(known ? withoutEmpty(item) : item), date: Timestamp.fromDate(date), importedAt: serverTimestamp() };
            // mergeFields: what is not in the file stays (a report, how it felt, details already stored).
            batch.set(doc(db, "users", uid, "activities", id), data, { mergeFields: Object.keys(data) });
            if (streams) batch.set(doc(db, "users", uid, "activityStreams", id), streams, { merge: true });
          }
          await batch.commit();
          onProgress?.(Math.min(i + 200, items.length));
        }
      },
      async saveAccountBalance(account, balanceCents, history) {
        const id = accountHoldingId(account);
        const previous = holdings?.find((h) => h.id === id)?.history ?? [];
        await setDoc(doc(db, "users", uid, "holdings", id), {
          group: account,
          name: account,
          units: 1,
          unitPrice: balanceCents / 100,
          priceDate: serverTimestamp(),
          priceSource: "manual",
          tracker: null,
          history: mergeHistory(previous, history),
          investedCents: null,
        });
      },
      async saveComputedHolding(id, { trackerSymbol, ...h }) {
        await setDoc(doc(db, "users", uid, "holdings", id), {
          ...h,
          priceDate: serverTimestamp(),
          priceSource: "manual",
          tracker: trackerFor(trackerSymbol, h.unitPrice),
        });
      },
    }),
    [
      uid,
      ownerName,
      weekId,
      entries,
      tasks,
      agendaLinked,
      transactions,
      activities,
      reports,
      week,
      holdings,
      netWorthDays,
      hydration,
      health,
      bank,
      profile,
      plan,
      stravaConnected,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

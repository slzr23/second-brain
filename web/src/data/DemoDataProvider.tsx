import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DataContext } from "./context";
import {
  demoActivities,
  demoAgenda,
  demoDreamReport,
  demoEntries,
  demoHealth,
  demoHoldings,
  demoHydration,
  demoPlan,
  demoProfile,
  demoStreams,
  keepDemoStreams,
  demoTasks,
  demoTransactions,
} from "./demo";
import { mergeHistory } from "../import/history";
import { accountHoldingId, trackerFor, type DataSource, type Entry, type Holding, type Task, type Transaction } from "./types";

/** In-memory data, so the demo is interactive without touching Firebase. */
export function DemoDataProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState(demoEntries);
  const [transactions, setTransactions] = useState(demoTransactions);
  const [holdings, setHoldings] = useState(demoHoldings);
  const [activities, setActivities] = useState(demoActivities);
  const [profile, setProfile] = useState(demoProfile);
  const [plan, setPlan] = useState(demoPlan);
  const [stravaConnected, setStravaConnected] = useState(false);
  const [tasks, setTasks] = useState<Task[]>(() => demoTasks());
  const [agendaLinked, setAgendaLinked] = useState(true);
  // A short fake load, so the demo also shows the loading state.
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 700);
    return () => clearTimeout(timer);
  }, []);

  const value = useMemo<DataSource>(
    () => ({
      loading,
      entries,
      dreamReport: demoDreamReport,
      transactions,
      activities,
      week: null,
      holdings,
      netWorthDays: [],
      hydration: demoHydration,
      health: demoHealth,
      bank: {
        aspsp: "Caisse d'Epargne",
        validUntil: new Date(Date.now() + 160 * 86_400_000),
        accounts: ["Compte courant", "Livret A"],
        lastSyncedAt: new Date(Date.now() - 5 * 3_600_000),
        added: 3,
        status: "active",
        lastError: null,
      },
      profile,
      async saveProfile(next) {
        setProfile(next);
      },
      async loadStreams(id) {
        return demoStreams(id);
      },
      plan,
      async importPlan(items) {
        setPlan((list) => [...list.filter((p) => !items.some((i) => i.id === p.id)), ...items]);
      },
      stravaConnected,
      async connectStrava() {
        setStravaConnected(true);
      },
      async sendToStrava(id) {
        await new Promise((r) => setTimeout(r, 1200));
        const next = id.replace("app_", "strava_");
        setActivities((list) => list.map((a) => (a.id === id ? { ...a, id: next } : a)));
        return next;
      },
      async saveFeeling(id, feeling) {
        setActivities((list) => list.map((a) => (a.id === id ? { ...a, feeling } : a)));
      },
      async saveStrength({ name, start, durationS, log, pain }) {
        const id = `app_${start.getTime()}`;
        setActivities((list) => [
          {
            id,
            name,
            sport: "WeightTraining",
            date: start,
            distanceM: 0,
            durationS,
            elevationM: null,
            avgHr: null,
            maxHr: null,
            paceSecKm: 0,
            relativeEffort: null,
            report: null,
            cadence: null,
            temperatureC: null,
            tags: [],
            description: null,
            location: null,
            laps: [],
            best: {},
            hrHist: null,
            driftPct: null,
            feeling: { effort: null, pain },
            strength: log,
            sending: null,
          },
          ...list,
        ]);
        return id;
      },
      async deleteActivity(id) {
        setActivities((list) => list.filter((a) => a.id !== id));
      },
      async connectBank() {},
      async syncBank() {
        return 0;
      },
      tasks,
      async addTask(text) {
        setTasks((list) => [{ id: crypto.randomUUID(), text, done: false, createdAt: new Date(), doneAt: null }, ...list]);
      },
      async setTaskDone(id, done) {
        setTasks((list) => list.map((t) => (t.id === id ? { ...t, done, doneAt: done ? new Date() : null } : t)));
      },
      async deleteTask(id) {
        setTasks((list) => list.filter((t) => t.id !== id));
      },
      agendaLinked,
      async linkAgenda() {
        setAgendaLinked(true);
        return demoAgenda().length;
      },
      async unlinkAgenda() {
        setAgendaLinked(false);
      },
      async loadAgenda() {
        return demoAgenda();
      },
      async addEntry(kind, text) {
        const entry: Entry = { id: crypto.randomUUID(), kind, text, tags: [], createdAt: new Date() };
        setEntries((list) => [entry, ...list]);
      },
      async addTransaction({ amountCents, label, necessity }) {
        const t: Transaction = {
          id: crypto.randomUUID(),
          amountCents,
          label,
          necessity,
          date: new Date(),
          merchant: null,
          source: "manual",
          account: null,
          transfer: null,
          bankCategory: null,
          category: null,
          categorySource: null,
          suggestedNecessity: null,
        };
        setTransactions((list) => [t, ...list]);
      },
      async tagTransaction(id, necessity) {
        setTransactions((list) => list.map((t) => (t.id === id ? { ...t, necessity } : t)));
      },
      async setCategory(id, category) {
        setTransactions((list) => list.map((t) => (t.id === id ? { ...t, category, categorySource: "me" } : t)));
      },
      async setOneOff(id, oneOff) {
        setTransactions((list) => list.map((t) => (t.id === id ? { ...t, oneOff } : t)));
      },
      async deleteTransaction(id) {
        setTransactions((list) => list.filter((t) => t.id !== id));
      },
      async classifyNow() {
        return 0;
      },
      async saveHolding(id, { trackerSymbol, ...input }) {
        const next: Holding = {
          id: id ?? crypto.randomUUID(),
          ...input,
          priceDate: new Date(),
          priceSource: "manual",
          tracker: trackerFor(trackerSymbol, input.unitPrice),
          history: holdings.find((h) => h.id === id)?.history ?? [],
          investedCents: holdings.find((h) => h.id === id)?.investedCents ?? null,
        };
        setHoldings((list) => (id ? list.map((h) => (h.id === id ? next : h)) : [...list, next]));
      },
      async deleteHolding(id) {
        setHoldings((list) => list.filter((h) => h.id !== id));
      },
      ownerName: "Camille Martin",
      async accountMovements(account) {
        return transactions.filter((t) => t.account === account).map((t) => ({ date: t.date, amountCents: t.amountCents }));
      },
      async deleteAccount(name) {
        setHoldings((list) => list.filter((h) => h.group !== name));
        setTransactions((list) => list.filter((t) => t.account !== name));
      },
      async existingTransactionIds(account) {
        return new Set(transactions.filter((t) => t.account === account).map((t) => t.id));
      },
      async importTransactions(items, onProgress, replaces = []) {
        const added: Transaction[] = items.map((i) => ({ ...i, merchant: null, source: "bank", category: null, categorySource: null, suggestedNecessity: null }));
        setTransactions((list) => [...list.filter((t) => !replaces.includes(t.id)), ...added].sort((a, b) => b.date.getTime() - a.date.getTime()));
        onProgress?.(items.length);
      },
      async importActivities(items, onProgress) {
        setActivities((list) => {
          const byId = new Map(list.map((a) => [a.id, a]));
          for (const { streams, ...a } of items) {
            if (streams) keepDemoStreams(a.id, streams);
            const old = byId.get(a.id);
            byId.set(a.id, { laps: [], best: {}, hrHist: null, driftPct: null, temperatureC: null, report: null, feeling: null, strength: null, sending: null, ...old, ...a });
          }
          return [...byId.values()].sort((a, b) => b.date.getTime() - a.date.getTime());
        });
        onProgress?.(items.length);
      },
      async saveAccountBalance(account, balanceCents, history) {
        const id = accountHoldingId(account);
        setHoldings((list) => {
          const previous = list.find((h) => h.id === id);
          const next: Holding = {
            id,
            group: account,
            name: account,
            units: 1,
            unitPrice: balanceCents / 100,
            priceDate: new Date(),
            priceSource: "manual",
            tracker: null,
            history: mergeHistory(previous?.history ?? [], history),
            investedCents: null,
          };
          return previous ? list.map((h) => (h.id === id ? next : h)) : [...list, next];
        });
      },
      async saveComputedHolding(id, { trackerSymbol, ...h }) {
        const next: Holding = { id, ...h, priceDate: new Date(), priceSource: "manual", tracker: trackerFor(trackerSymbol, h.unitPrice) };
        setHoldings((list) => (list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? next : x)) : [...list, next]));
      },
    }),
    [loading, entries, tasks, agendaLinked, transactions, holdings, activities, profile, plan, stravaConnected],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

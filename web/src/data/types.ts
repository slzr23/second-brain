import type { BalancePoint } from "../import/history";
import type { ImportedTransaction } from "../import/types";
import type { DaySnapshot } from "../lib/finance";
import type { ActivityDetail, Lap, Streams } from "../../../functions/src/sport/detail";

export type { Lap, Streams };

/** Client-side shapes of the Firestore documents (see README > Modèle de données). */

export type EntryKind = "dream" | "note";

export interface Entry {
  id: string;
  kind: EntryKind;
  text: string;
  tags: string[];
  createdAt: Date;
}

export interface DreamReport {
  weekId: string;
  summary: string;
  themes: { name: string; count: number }[];
}

/** Where the money went. Kept in step with functions/src/finance/categories.ts. */
export const CATEGORIES = ["courses", "sorties", "transport", "logement", "abonnements", "sante", "shopping", "loisirs", "voyages", "autres"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  courses: "Courses",
  sorties: "Sorties",
  transport: "Transport",
  logement: "Logement et factures",
  abonnements: "Abonnements",
  sante: "Santé",
  shopping: "Shopping",
  loisirs: "Loisirs et sport",
  voyages: "Voyages",
  autres: "Autres",
};

export const NECESSITIES = ["essentiel", "social", "superflu"] as const;
export type Necessity = (typeof NECESSITIES)[number];
export const NECESSITY_LABEL: Record<Necessity, string> = {
  essentiel: "Essentiel",
  social: "Social",
  superflu: "Superflu",
};

export interface Transaction {
  id: string;
  /** Signed: negative for money going out. */
  amountCents: number;
  date: Date;
  label: string;
  merchant: string | null;
  necessity: Necessity | null;
  source: "manual" | "apple_pay" | "bank";
  /** Bank account it comes from, for imported lines ("Compte courant"). */
  account: string | null;
  /** Money moved between your own accounts: never counted as spending or income. */
  transfer: "savings" | "internal" | null;
  bankCategory: string | null;
  /** Set by your own past choices, a keyword rule or Claude; "me" when you changed it. */
  category: Category | null;
  categorySource: "memory" | "rule" | "claude" | "me" | null;
  /** Claude's (or your habit's) proposal, waiting for a swipe to become the necessity. */
  suggestedNecessity: Necessity | null;
  /**
   * Outside the monthly budget (a loan, a gift, a one-off purchase): true or false
   * when you said so, null to let the app guess (lib/budget.ts, `oneOffTest`).
   */
  oneOff?: boolean | null;
}

/** Spending and income ignore money that only moves between your own accounts. */
export const isSpending = (t: Transaction) => t.amountCents < 0 && !t.transfer && t.oneOff !== true;
export const isIncome = (t: Transaction) => t.amountCents > 0 && !t.transfer;

export interface NewTransaction {
  amountCents: number;
  label: string;
  necessity: Necessity | null;
}

/** A market quote a holding can follow (Yahoo Finance symbols). */
export const TRACKERS = [
  { symbol: "AIR.PA", label: "Action Airbus" },
  { symbol: "BTC-EUR", label: "Bitcoin" },
  { symbol: "ETH-EUR", label: "Ether" },
] as const;

/**
 * Crypto quoted in euros: the unit price is the quote itself. Other trackers (a fund
 * following a share) keep their own price and only move with the quote's variation.
 */
export const isDirectTracker = (symbol: string) => /-EUR$/.test(symbol);

export const trackerFor = (symbol: string | null, unitPrice: number) =>
  symbol ? { symbol, baseUnitPrice: unitPrice, baseQuote: isDirectTracker(symbol) ? unitPrice : null } : null;

/** A savings account or an investment line: Livret A, a PEE fund, some bitcoin… */
export interface Holding {
  id: string;
  /** Where it is held: "PEE Amundi", "Crypto", "Livret A"… */
  group: string;
  name: string;
  /** 1 for a plain balance (then unitPrice is the balance). */
  units: number;
  /** Euros per unit. */
  unitPrice: number;
  priceDate: Date | null;
  priceSource: "manual" | "auto";
  tracker: { symbol: string; baseUnitPrice: number; baseQuote: number | null } | null;
  /** Imported accounts and crypto: end-of-month values rebuilt from the history. */
  history: BalancePoint[];
  /** Euros put in minus taken out, when known: shows the gain. */
  investedCents: number | null;
}

/** A holding computed by an import (a crypto platform, a bank account). */
export interface ComputedHolding {
  group: string;
  name: string;
  units: number;
  unitPrice: number;
  trackerSymbol: string | null;
  investedCents: number | null;
  history: BalancePoint[];
}

/** Id of the holding that carries a bank account's balance ("Livret A" → "account_livret-a"). */
export const accountHoldingId = (account: string) =>
  `account_${account
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

export interface HoldingInput {
  group: string;
  name: string;
  units: number;
  unitPrice: number;
  trackerSymbol: string | null;
}

export const holdingValueCents = (h: Pick<Holding, "units" | "unitPrice">) => Math.round(h.units * h.unitPrice * 100);

export interface Activity {
  id: string;
  name: string;
  /** Strava sport type: "Run", "TrailRun", "Ride", "Swim", "Soccer"… */
  sport: string;
  date: Date;
  distanceM: number;
  /** Moving time. */
  durationS: number;
  elevationM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** Seconds per km (0 when there is no distance). */
  paceSecKm: number;
  /** Strava's heart-rate based effort score. */
  relativeEffort: number | null;
  report: { summary: string } | null;
  /** Steps per minute for runs. */
  cadence: number | null;
  temperatureC: number | null;
  /** Strava's: "Race", "Workout", "LongRun"… */
  tags: string[];
  description: string | null;
  location: string | null;
  laps: Lap[];
  /** Fastest "1k", "5k", "10k", "half" within the session, in seconds. */
  best: Record<string, number>;
  /** Seconds per 5 bpm step. */
  hrHist: Record<string, number> | null;
  driftPct: number | null;
  /** How it felt, typed in the app. */
  feeling: Feeling | null;
  /** Guided strength or mobility session done in the app. */
  strength: StrengthLog | null;
  /** Sending to Strava, for a session done in the app and not there yet. */
  sending: { state: "sending" | "error"; error: string | null } | null;
}

/** A training session written in the calendar, as it stands there: lib/plan.ts reads it. */
export interface PlannedSession {
  id: string;
  title: string;
  description: string | null;
  start: Date;
}

export interface Feeling {
  /** 0 to 10. */
  effort: number | null;
  /** Discomfort, 0 to 10, on whatever area you are watching. */
  pain: number | null;
}

export interface StrengthSet {
  /** Id of the exercise in lib/strength.ts. */
  exercise: string;
  side: "left" | "right" | null;
  reps: number | null;
  seconds: number | null;
  weightKg: number | null;
  /** When it ended, in ms. */
  at?: number;
}

export interface StrengthLog {
  session: string;
  sets: StrengthSet[];
}

/** Private, in Firestore only: users/{uid}/profile/athlete. */
export interface AthleteProfile {
  maxHr: number | null;
  restHr: number | null;
  goal: { name: string; /** "YYYY-MM-DD" */ date: string; distance: "5k" | "10k" | "half"; targetS: number } | null;
  /** Official times, preferred to the watch's. */
  records: Partial<Record<"5k" | "10k" | "half", { s: number; date: string }>>;
}

export interface HydrationDay {
  /** "YYYY-MM-DD", Paris time. */
  day: string;
  ml: number;
}

/** Nightly bank sync (Enable Banking), as the functions last left it. */
export interface BankStatus {
  /** Bank name as Enable Banking knows it. */
  aspsp: string;
  /** End of the consent: the bank must be reconnected before. */
  validUntil: Date;
  accounts: string[];
  lastSyncedAt: Date | null;
  /** Lines added by the last sync. */
  added: number | null;
  status: "active" | "expired" | "error";
  lastError: string | null;
}

/** One morning from the Apple Health shortcut (users/{uid}/health/{day}). */
export interface HealthDay {
  /** "YYYY-MM-DD" of the morning you woke up, Paris time. */
  day: string;
  sleep: {
    start: Date;
    end: Date;
    asleepMin: number;
    deepMin: number;
    remMin: number;
    coreMin: number;
    awakeMin: number;
  } | null;
  restingHr: number | null;
}

export const isRun = (a: Pick<Activity, "sport">) => ["Run", "TrailRun", "VirtualRun"].includes(a.sport);

/** An activity read from an export, before it is stored. */
export type ImportedActivity = Omit<Activity, "report" | "feeling" | "strength" | "sending" | keyof ActivityDetail | "temperatureC"> &
  // Only what the export holds: an import without details must not erase those already stored.
  Partial<ActivityDetail & { temperatureC: number; streams: Partial<Streams> }> & {
    source: "strava";
    elapsedS: number;
    calories: number | null;
  };

export interface WeekStats {
  volumeKm: number;
  goalKm: number;
  runs: number;
  durationS: number;
  avgRestHr: number | null;
  /** Kilometres run each day, Monday first. */
  byDayKm: number[];
  /** Seconds spent in Z1…Z5. */
  timeInZones: number[];
}

export interface Task {
  id: string;
  text: string;
  done: boolean;
  createdAt: Date;
  doneAt: Date | null;
}

/** One line of the day's programme, read from the calendar by a function. */
export interface AgendaEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: Date | null;
  end: Date | null;
  location: string | null;
}

export interface DataSource {
  loading: boolean;
  entries: Entry[];
  dreamReport: DreamReport | null;
  transactions: Transaction[];
  activities: Activity[];
  week: WeekStats | null;
  holdings: Holding[];
  /** Evening values per account, stored by the server, newest first. */
  netWorthDays: DaySnapshot[];
  /** Water drunk per day (latest first), sent from the iPhone. */
  hydration: HydrationDay[];
  /** Nights and resting heart rate, latest first. */
  health: HealthDay[];
  /** Heart rates, goal and official times; null until typed. */
  profile: AthleteProfile | null;
  saveProfile(profile: AthleteProfile): Promise<void>;
  /** Training sessions of the calendar, kept up to date by the evening routine. */
  plan: PlannedSession[];
  importPlan(items: PlannedSession[]): Promise<void>;
  /** True once the app may send strength sessions to Strava. */
  stravaConnected: boolean;
  /** Opens Strava's consent page (leaves the app, comes back on the profile). */
  connectStrava(): Promise<void>;
  /** Sends a strength session done in the app; returns its new id. */
  sendToStrava(id: string): Promise<string>;
  /** Curves of one session; null when they were never sent. */
  loadStreams(id: string): Promise<Partial<Streams> | null>;
  saveFeeling(id: string, feeling: Feeling): Promise<void>;
  /** Stores a guided session among the activities; returns its id. */
  saveStrength(session: { name: string; start: Date; durationS: number; log: StrengthLog; pain: number | null }): Promise<string>;
  deleteActivity(id: string): Promise<void>;
  /** Null until a bank is connected. */
  bank: BankStatus | null;
  /** Opens the bank's consent page (leaves the app, comes back on /#finance). */
  connectBank(): Promise<void>;
  /** Fetches the new bank lines now; returns how many were added. */
  syncBank(): Promise<number>;
  addEntry(kind: EntryKind, text: string): Promise<void>;
  /** Open tasks, then those ticked off today (older ones are kept but not shown). */
  tasks: Task[];
  addTask(text: string): Promise<void>;
  setTaskDone(id: string, done: boolean): Promise<void>;
  deleteTask(id: string): Promise<void>;
  /** True once a calendar address is linked (the address itself stays on the server). */
  agendaLinked: boolean;
  /** Checks the secret iCal address and keeps it; returns how many events it holds today. */
  linkAgenda(url: string): Promise<number>;
  unlinkAgenda(): Promise<void>;
  /** Today's events, Paris time. */
  loadAgenda(): Promise<AgendaEvent[]>;
  addTransaction(transaction: NewTransaction): Promise<void>;
  tagTransaction(id: string, necessity: Necessity): Promise<void>;
  /** Your own choice of category: it also becomes the rule for that merchant. */
  setCategory(id: string, category: Category): Promise<void>;
  /** In or out of the monthly budget; null gives the choice back to the app. */
  setOneOff(id: string, oneOff: boolean | null): Promise<void>;
  /** Removes a movement for good: a duplicate, a test line… */
  deleteTransaction(id: string): Promise<void>;
  /** Sorts every expense still unsorted (memory, rules, then Claude); returns how many lines got a proposal. */
  classifyNow(): Promise<number>;
  /** Creates the holding when `id` is null. */
  saveHolding(id: string | null, input: HoldingInput): Promise<void>;
  /** First and last name of the account holder, used to spot transfers to yourself. */
  ownerName: string | null;
  /** Ids of the lines already stored for this account, to import only new ones. */
  existingTransactionIds(account: string): Promise<Set<string>>;
  /** `replaces`: app entries (Apple Pay, typed expenses) that these bank lines take over, deleted in the same write. */
  importTransactions(items: ImportedTransaction[], onProgress?: (done: number) => void, replaces?: string[]): Promise<void>;
  /** Creates or refreshes activities under their Strava id; a report already written is kept. */
  importActivities(items: ImportedActivity[], onProgress?: (done: number) => void): Promise<void>;
  /** Stores a bank account's balance and its history in Patrimoine. */
  saveAccountBalance(account: string, balanceCents: number, history: BalancePoint[]): Promise<void>;
  /** Every stored movement of a bank account (not only the recent ones), to rebuild its balance history. */
  accountMovements(account: string): Promise<{ date: Date; amountCents: number }[]>;
  /** Creates or replaces a holding computed by an import, under a stable id. */
  saveComputedHolding(id: string, holding: ComputedHolding): Promise<void>;
  deleteHolding(id: string): Promise<void>;
  /** Removes an account everywhere: its lines in Patrimoine and its imported movements. */
  deleteAccount(name: string): Promise<void>;
}

import { FileArrowUp, X } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { useData } from "../data/context";
import { parseImportFile, summarize, type ImportedTransaction, type ImportSummary } from "../import";
import { cryptoPositions, type CryptoPosition, type CryptoTrade } from "../import/crypto";
import { monthlyBalances } from "../import/history";
import { summarizeActivities, type ActivitySummary } from "../import/strava";
import { matchAppEntries, mergeAppEntry } from "../import/reconcile";
import type { ImportedActivity, PlannedSession, Transaction } from "../data/types";
import { sportLabel } from "../lib/sport";
import { formatEuros } from "../lib/format";

const ACCOUNTS = ["Compte courant", "Livret A", "Livret Jeune"];
const ASSET_NAMES: Record<string, string> = {
  BTC: "Bitcoin",
  ETH: "Ether",
  SOL: "Solana",
  USDT: "Tether",
  ENA: "Ethena",
};
const count = new Intl.NumberFormat("fr-FR");
const fileKey = (f: File) => `${f.name}:${f.size}`;
const coins = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 8 });
const day = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

type State =
  | { step: "pick" }
  | { step: "reading" }
  | {
      step: "bank";
      format: string;
      items: ImportedTransaction[];
      summary: ImportSummary;
      /** New bank line id → the same payment already entered in the app. */
      matches: Map<string, Transaction>;
    }
  | {
      step: "crypto";
      format: string;
      positions: CryptoPosition[];
      coverage: { platform: string; from: Date; to: Date; count: number }[];
    }
  | { step: "activities"; items: ImportedActivity[]; plan: PlannedSession[]; summary: ActivitySummary }
  | { step: "writing"; done: number; total: number }
  | { step: "error"; message: string };

/**
 * Import exports from the bank (they become movements) or from a crypto platform
 * (they become holdings). Several files can be picked at once: Bitstack gives one per year.
 */
export function ImportSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { ownerName, existingTransactionIds, importTransactions, importActivities, importPlan, activities, transactions, saveAccountBalance, saveComputedHolding } = useData();
  const [balance, setBalance] = useState("");
  const [account, setAccount] = useState(ACCOUNTS[0]);
  const [files, setFiles] = useState<File[]>([]);
  const [includeWallet, setIncludeWallet] = useState(true);
  const [state, setState] = useState<State>({ step: "pick" });
  const [dragging, setDragging] = useState(false);
  // Files add up, so they can also be picked one at a time (some file dialogs
  // don't handle several at once).
  const addFiles = (picked: FileList | null) => {
    const fresh = [...(picked ?? [])];
    if (fresh.length) setFiles((all) => [...all.filter((f) => !fresh.some((n) => fileKey(n) === fileKey(f))), ...fresh]);
  };
  // Read through a ref: the data source changes on every snapshot (including the
  // ones caused by the import itself), which must not restart the preview.
  const data = useRef({ ownerName, existingTransactionIds, transactions, activityIds: activities.map((a) => a.id) });
  const guessed = useRef(false);
  data.current = { ownerName, existingTransactionIds, transactions, activityIds: activities.map((a) => a.id) };

  useEffect(() => {
    if (!open) {
      setFiles([]);
      setBalance("");
      setAccount(ACCOUNTS[0]);
      guessed.current = false;
      setState({ step: "pick" });
    }
  }, [open]);

  // Bank line ids depend on the account, so the preview is rebuilt when either changes.
  useEffect(() => {
    if (files.length === 0 || !account.trim()) return;
    let cancelled = false;
    setState({ step: "reading" });
    (async () => {
      try {
        const ctx = {
          account: account.trim(),
          ownerName: data.current.ownerName,
        };
        const parsed = await Promise.all(files.map(async (f) => parseImportFile(await f.arrayBuffer(), ctx)));
        const kinds = new Set(parsed.map((p) => p.kind));
        if (kinds.size > 1) throw new Error("Importe les relevés bancaires, les exports crypto et l'historique Strava séparément.");
        const format = parsed[0].format;

        if (parsed[0].kind === "activities") {
          const items = [...new Map(parsed.flatMap((p) => (p.kind === "activities" ? p.activities : [])).map((a) => [a.id, a])).values()];
          if (!cancelled) setState({ step: "activities", items, plan: parsed.flatMap((p) => (p.kind === "activities" ? p.plan : [])), summary: summarizeActivities(items, new Set(data.current.activityIds)) });
        } else if (parsed[0].kind === "bank") {
          // First file of this account: guess it from the content (a savings account only
          // moves money to and from your own accounts, plus yearly interest).
          const first = parsed[0].items;
          const savingsLike = first.length > 0 && first.filter((t) => t.transfer || /int[eé]r[eê]ts/i.test(t.label)).length / first.length > 0.9;
          if (savingsLike && account === ACCOUNTS[0] && !guessed.current) {
            guessed.current = true;
            setAccount("Livret A");
            return;
          }
          const items = parsed.flatMap((p) => (p.kind === "bank" ? p.items : []));
          const existing = await data.current.existingTransactionIds(ctx.account);
          const summary = summarize(items, existing);
          if (!cancelled) setState({ step: "bank", format, items, summary, matches: matchAppEntries(summary.fresh, data.current.transactions) });
        } else {
          const trades: CryptoTrade[] = parsed.flatMap((p) => (p.kind === "crypto" ? p.trades : []));
          const positions = cryptoPositions(trades).filter((p) => p.walletUnits > 0 || p.platforms.some((pl) => pl.units > 0));
          const formats = [...new Set(parsed.map((p) => p.format))].join(" et ");
          // What each platform's files cover, so a missing year stands out.
          const coverage = [...new Set(trades.map((t) => t.platform))].map((platform) => {
            const own = [...new Map(trades.filter((t) => t.platform === platform).map((t) => [t.id, t])).values()];
            const times = own.map((t) => t.date.getTime());
            return {
              platform,
              from: new Date(Math.min(...times)),
              to: new Date(Math.max(...times)),
              count: own.length,
            };
          });
          if (!cancelled) setState({ step: "crypto", format: formats, positions, coverage });
        }
      } catch (error) {
        if (!cancelled) setState({ step: "error", message: (error as Error).message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files, account]);

  const balanceCents = balance.trim() ? Math.round(Number(balance.replace(/[\s  ]/g, "").replace(",", ".")) * 100) : null;
  const balanceValid = balanceCents === null || Number.isFinite(balanceCents);

  async function runBank() {
    if (state.step !== "bank" || !balanceValid) return;
    const name = account.trim();
    const { matches } = state;
    // Lines that take over an app entry go first, in the same batches as its deletion.
    const items = [...state.summary.fresh]
      .sort((a, b) => Number(matches.has(b.id)) - Number(matches.has(a.id)))
      .map((item) => (matches.has(item.id) ? mergeAppEntry(item, matches.get(item.id)!) : item));
    const all = state.items;
    setState({ step: "writing", done: 0, total: items.length });
    try {
      if (items.length)
        await importTransactions(
          items,
          (done) => setState({ step: "writing", done, total: items.length }),
          [...matches.values()].map((t) => t.id),
        );
      // The whole file (not only the new lines) rebuilds the balance history.
      if (balanceCents !== null) await saveAccountBalance(name, balanceCents, monthlyBalances(all, balanceCents));
      toast.success(items.length ? `${count.format(items.length)} opérations importées dans ${name}` : `Solde de ${name} mis à jour`);
      onOpenChange(false);
    } catch (error) {
      console.error(error);
      setState({
        step: "error",
        message: `L'import s'est interrompu (${(error as Error).message}). Relance-le : les opérations déjà écrites ne seront pas dupliquées.`,
      });
    }
  }

  async function runActivities() {
    if (state.step !== "activities") return;
    const { items, plan } = state;
    setState({ step: "writing", done: 0, total: items.length });
    try {
      if (plan.length) await importPlan(plan);
      await importActivities(items, (done) => setState({ step: "writing", done, total: items.length }));
      toast.success(`${count.format(items.length)} activités Strava importées`);
      onOpenChange(false);
    } catch (error) {
      console.error(error);
      setState({ step: "error", message: `L'import s'est interrompu (${(error as Error).message}). Relance-le : rien ne sera dupliqué.` });
    }
  }

  async function runCrypto() {
    if (state.step !== "crypto") return;
    const { positions } = state;
    setState({ step: "writing", done: 0, total: positions.length });
    try {
      for (const p of positions) {
        const name = ASSET_NAMES[p.asset] ?? p.asset;
        const price = p.lastPrice ?? 0;
        for (const platform of p.platforms) {
          if (platform.units <= 0) continue;
          await saveComputedHolding(`crypto_${slug(platform.platform)}_${slug(p.asset)}`, {
            group: "Crypto",
            name: `${name} (${platform.platform})`,
            units: platform.units,
            unitPrice: price,
            trackerSymbol: `${p.asset}-EUR`,
            investedCents: platform.investedCents,
            history: platform.history,
          });
        }
        if (includeWallet && p.walletUnits > 0) {
          await saveComputedHolding(`crypto_wallet_${slug(p.asset)}`, {
            group: "Crypto",
            name: `${name} (wallet)`,
            units: p.walletUnits,
            unitPrice: price,
            trackerSymbol: `${p.asset}-EUR`,
            investedCents: null,
            history: p.walletHistory,
          });
        }
      }
      toast.success(`Crypto ${state.format} ajoutée au patrimoine`);
      onOpenChange(false);
    } catch {
      setState({
        step: "error",
        message: "L'enregistrement a échoué. Vérifie ta connexion et réessaie.",
      });
    }
  }

  const s = state.step === "bank" ? state.summary : null;
  const fileLabel = files.length === 0 ? "Choisir ou déposer des fichiers" : "Ajouter un autre fichier";

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet sheet-tall" data-section="finance">
          <div className="sheet-handle" aria-hidden />
          <div className="sheet-head">
            <Drawer.Title asChild>
              <h2>Importer</h2>
            </Drawer.Title>
            <Drawer.Close type="button">Annuler</Drawer.Close>
          </div>
          <Drawer.Description className="sr-only">Importe un relevé bancaire ou un export crypto au format CSV.</Drawer.Description>

          <div className="sheet-body">
            <label
              className={dragging ? "file-pick dragging" : "file-pick"}
              style={{ marginTop: 0 }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <FileArrowUp size={24} weight="duotone" aria-hidden />
              <span>{fileLabel}</span>
              <input
                type="file"
                multiple
                accept=".csv,.json"
                className="sr-only"
                onChange={(e) => {
                  addFiles(e.target.files);
                  // Lets the same file be picked again after removing it.
                  e.target.value = "";
                }}
              />
            </label>
            {files.length > 0 && (
              <ul className="file-list">
                {files.map((f) => (
                  <li key={fileKey(f)}>
                    <span>{f.name}</span>
                    <button type="button" aria-label={`Retirer ${f.name}`} onClick={() => setFiles((all) => all.filter((x) => fileKey(x) !== fileKey(f)))}>
                      <X size={16} weight="bold" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {state.step === "pick" && (
              <p className="hint">
                Relevé Caisse d'Épargne, historique Bitstack ou relevé crypto Revolut, ou historique Strava (.json). Tu peux en ajouter plusieurs, un par un ou d'un coup.
              </p>
            )}
            {state.step === "reading" && <p className="hint">Lecture…</p>}
            {state.step === "error" && (
              <p className="error" style={{ marginTop: 12 }}>
                {state.message}
              </p>
            )}

            {state.step === "bank" && (
              <>
                <p className="field-label">Compte</p>
                <div className="chips wrap" role="radiogroup" aria-label="Compte">
                  {ACCOUNTS.map((a) => (
                    <button key={a} type="button" role="radio" className="chip tone-income" aria-checked={account === a} onClick={() => setAccount(a)}>
                      {a}
                    </button>
                  ))}
                </div>
                <input
                  className="field"
                  style={{ marginTop: 10 }}
                  aria-label="Nom du compte"
                  placeholder="Autre compte"
                  value={ACCOUNTS.includes(account) ? "" : account}
                  onChange={(e) => setAccount(e.target.value || ACCOUNTS[0])}
                />
                <label className="field-row" style={{ marginTop: 12, borderRadius: 14 }}>
                  <span>Solde actuel</span>
                  <input
                    inputMode="decimal"
                    placeholder="facultatif"
                    aria-label="Solde actuel du compte, en euros"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value.replace(/[^\d.,-]/g, ""))}
                  />
                  <span className="secondary">€</span>
                </label>
                <p className={balanceCents === null ? "hint warn" : "hint"}>
                  {balanceCents === null
                    ? "Sans le solde actuel, ce compte n'apparaîtra pas dans Patrimoine (tu pourras l'ajouter plus tard)."
                    : "Le compte apparaîtra dans Patrimoine avec son évolution mois par mois."}
                </p>
              </>
            )}

            {s && (
              <div className="form-group">
                <div className="field-row">
                  <span>Période</span>
                  <span className="value">{s.from && s.to ? `${day.format(s.from)} au ${day.format(s.to)}` : "–"}</span>
                </div>
                <div className="field-row">
                  <span>Opérations</span>
                  <span className="value num">{count.format(s.total)}</span>
                </div>
                {s.alreadyThere > 0 && (
                  <div className="field-row">
                    <span>Déjà importées</span>
                    <span className="value num">{count.format(s.alreadyThere)}</span>
                  </div>
                )}
                <div className="field-row">
                  <span>Virements entre tes comptes</span>
                  <span className="value num">{count.format(s.transfers)}</span>
                </div>
                <div className="field-row">
                  <span>Dépenses déjà classées</span>
                  <span className="value num">{count.format(s.sorted)}</span>
                </div>
                <div className="field-row">
                  <span>Dépenses à classer</span>
                  <span className="value num">{count.format(s.unsorted)}</span>
                </div>
                {state.step === "bank" && state.matches.size > 0 && (
                  <div className="field-row">
                    <span>Déjà saisies dans l'app (fusionnées)</span>
                    <span className="value num">{count.format(state.matches.size)}</span>
                  </div>
                )}
              </div>
            )}

            {state.step === "crypto" && (
              <div className="form-group">
                {state.coverage.map((c) => (
                  <div className="field-row" key={c.platform}>
                    <span>{c.platform}</span>
                    <span className="value">
                      {day.format(c.from)} au {day.format(c.to)}, {count.format(c.count)} op.
                    </span>
                  </div>
                ))}
                {state.positions.flatMap((p) => [
                  ...p.platforms
                    .filter((pl) => pl.units > 0)
                    .map((pl) => (
                      <div className="field-row" key={`${p.asset}-${pl.platform}`}>
                        <span>
                          {ASSET_NAMES[p.asset] ?? p.asset} <span className="secondary">{pl.platform}</span>
                        </span>
                        <span className="value num">
                          {coins.format(pl.units)} {p.asset}
                        </span>
                      </div>
                    )),
                  p.walletUnits > 0 ? (
                    <div className="field-row" key={`${p.asset}-wallet`}>
                      <span>
                        {ASSET_NAMES[p.asset] ?? p.asset} <span className="secondary">wallet</span>
                      </span>
                      <span className="value num">
                        {coins.format(p.walletUnits)} {p.asset}
                      </span>
                    </div>
                  ) : null,
                ])}
                <div className="field-row">
                  <span>Investi net</span>
                  <span className="value num">
                    {formatEuros(state.positions.reduce((sum, p) => sum + p.platforms.reduce((s2, pl) => s2 + pl.investedCents, 0), 0))}
                  </span>
                </div>
              </div>
            )}
            {state.step === "crypto" && state.positions.some((p) => p.walletUnits > 0) && (
              <>
                <div className="chips wrap" role="radiogroup" aria-label="Wallet" style={{ marginTop: 12 }}>
                  <button type="button" role="radio" className="chip tone-income" aria-checked={includeWallet} onClick={() => setIncludeWallet(true)}>
                    Compter le wallet
                  </button>
                  <button type="button" role="radio" className="chip tone-neutral" aria-checked={!includeWallet} onClick={() => setIncludeWallet(false)}>
                    Plateformes seulement
                  </button>
                </div>
                <p className="hint">
                  Les cryptos retirées vers ton wallet sont toujours à toi, sauf si tu les as dépensées depuis. Importe toutes tes plateformes ensemble : ce qui
                  passe par ton wallet d'une plateforme à l'autre n'est alors compté qu'une fois.
                </p>
              </>
            )}

            {state.step === "activities" && (
              <div className="form-group">
                <div className="field-row">
                  <span>Période</span>
                  <span className="value">{state.summary.from && state.summary.to ? `${day.format(state.summary.from)} au ${day.format(state.summary.to)}` : "–"}</span>
                </div>
                <div className="field-row">
                  <span>Courses</span>
                  <span className="value num">
                    {count.format(state.summary.runs)} · {count.format(state.summary.runKm)} km
                  </span>
                </div>
                {state.summary.others.length > 0 && (
                  <div className="field-row">
                    <span>Autres sports</span>
                    <span className="value">{state.summary.others.map(([sport, n]) => `${sportLabel(sport)} ${n}`).join(", ")}</span>
                  </div>
                )}
                <div className="field-row">
                  <span>Avec fréquence cardiaque</span>
                  <span className="value num">{count.format(state.summary.withHr)}</span>
                </div>
                {state.plan.length > 0 && (
                  <div className="field-row">
                    <span>Séances du plan</span>
                    <span className="value num">{count.format(state.plan.length)}</span>
                  </div>
                )}
                {state.summary.fresh < state.summary.total && (
                  <div className="field-row">
                    <span>Déjà importées</span>
                    <span className="value num">{count.format(state.summary.total - state.summary.fresh)}</span>
                  </div>
                )}
              </div>
            )}

            {state.step === "writing" ? (
              <button className="primary" disabled>
                Import… {count.format(state.done)} / {count.format(state.total)}
              </button>
            ) : state.step === "activities" ? (
              <button className="primary" onClick={runActivities}>
                {state.summary.fresh === state.summary.total
                  ? `Importer ${count.format(state.summary.total)} activités`
                  : `Importer ${count.format(state.summary.fresh)} nouvelles, mettre à jour ${count.format(state.summary.total - state.summary.fresh)}`}
              </button>
            ) : state.step === "crypto" ? (
              <button className="primary" onClick={runCrypto}>
                Ajouter au patrimoine
              </button>
            ) : (
              <button className="primary" disabled={!s || !balanceValid || (s.fresh.length === 0 && balanceCents === null)} onClick={runBank}>
                {!s
                  ? "Importer"
                  : s.fresh.length > 0
                    ? `Importer ${count.format(s.fresh.length)} opérations`
                    : balanceCents !== null
                      ? "Mettre à jour le solde"
                      : "Tout est déjà importé"}
              </button>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Segmented } from "../../components/Segmented";
import { useData } from "../../data/context";
import { formatClock } from "../../lib/format";
import { useRoute } from "../../lib/route";
import { DISTANCE_LABEL, DISTANCES, referenceHr, ZONE_NAMES, zoneBounds, type Distance } from "../../lib/training";
import { StravaLink } from "./Send";
import { useHeart } from "./shared";

/** "1:30:00", "1h30", "42:10" → seconds. */
export function parseTime(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s/g, "");
  const hours = t.match(/^(\d{1,2})h(\d{1,2})?(?:[:m'](\d{1,2}))?$/);
  if (hours) return Number(hours[1]) * 3600 + Number(hours[2] ?? 0) * 60 + Number(hours[3] ?? 0);
  const parts = t.split(":").map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) return null;
  return parts.reduce((s, n) => s * 60 + n, 0);
}

/** Heart rates and next race. Kept in Firestore only, never in the repository. */
export function Profile() {
  const { profile, saveProfile } = useData();
  const { navigate } = useRoute();
  const h = useHeart();
  const [max, setMax] = useState(profile?.maxHr ? String(profile.maxHr) : "");
  const [rest, setRest] = useState(profile?.restHr ? String(profile.restHr) : "");
  const [name, setName] = useState(profile?.goal?.name ?? "");
  const [date, setDate] = useState(profile?.goal?.date ?? "");
  const [distance, setDistance] = useState<Distance>(profile?.goal?.distance ?? "half");
  const [target, setTarget] = useState(profile?.goal ? formatClock(profile.goal.targetS) : "");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const number = (text: string, low: number, high: number) => {
      if (!text.trim()) return null;
      const n = Math.round(Number(text));
      return n >= low && n <= high ? n : undefined;
    };
    const [maxHr, restHr] = [number(max, 140, 230), number(rest, 30, 100)];
    if (maxHr === undefined || restHr === undefined) return toast.error("Vérifie tes fréquences cardiaques.");
    const targetS = parseTime(target);
    const wantsGoal = name.trim() || date || target.trim();
    if (wantsGoal && (!name.trim() || !date || !targetS)) return toast.error("Pour l'objectif, il faut le nom, la date et le temps visé (par exemple 1:30:00).");
    try {
      await saveProfile({ maxHr, restHr, goal: wantsGoal ? { name: name.trim(), date, distance, targetS: targetS! } : null, records: profile?.records ?? {} });
      toast.success("Profil enregistré");
      navigate({ tab: "sport", path: ["tendances"] });
    } catch (error) {
      toast.error(`Non enregistré : ${(error as Error).message}`);
    }
  };

  const bounds = zoneBounds(h);
  return (
    <form onSubmit={submit} className="profile">
      <section className="section" style={{ marginTop: 12 }}>
        <div className="section-header">
          <h2>Fréquence cardiaque</h2>
        </div>
        <div className="form-group">
          <label className="field-row">
            <span>FC max</span>
            <input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} placeholder={`${h.max} (estimée)`} />
          </label>
          <label className="field-row">
            <span>FC au repos</span>
            <input inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} placeholder={`${h.rest} (estimée)`} />
          </label>
        </div>
        <p className="hint">
          Zones actuelles : {ZONE_NAMES.map((z, i) => `${z} ${i === 4 ? `dès ${bounds[4]}` : `${bounds[i]}-${bounds[i + 1] - 1}`}`).join(", ")}. Tes footings sont comparés à{" "}
          {referenceHr(h)} bpm.
        </p>
      </section>
      <section className="section">
        <div className="section-header">
          <h2>Prochaine course</h2>
        </div>
        <Segmented
          id="goal-distance"
          label="Distance"
          options={(Object.keys(DISTANCES) as Distance[]).map((d) => ({ id: d, label: DISTANCE_LABEL[d] }))}
          value={distance}
          onChange={setDistance}
        />
        <div className="form-group">
          <label className="field-row">
            <span>Nom</span>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Semi de…" />
          </label>
          <label className="field-row">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field-row">
            <span>Temps visé</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="1:30:00" />
          </label>
        </div>
      </section>
      <button className="primary" type="submit">
        Enregistrer
      </button>
      <StravaLink />
    </form>
  );
}

import { CheckCircle, PaperPlaneTilt, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { useData } from "../../data/context";
import type { Activity } from "../../data/types";
import { useRoute } from "../../lib/route";

/** Connects Strava, only to send the strength sessions there. */
export function StravaLink() {
  const { stravaConnected, connectStrava } = useData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await connectStrava();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="section">
      <div className="section-header">
        <h2>Strava</h2>
      </div>
      <div className="card">
        {stravaConnected ? (
          <p className="send-state ok">
            <CheckCircle size={20} weight="fill" aria-hidden /> Connecté : tes séances de renfo partent sur Strava quand tu les termines.
          </p>
        ) : (
          <>
            <p className="secondary" style={{ fontSize: 15 }}>
              Pour envoyer tes séances de renfo sur Strava. L'app peut seulement ajouter des activités.
            </p>
            <button type="button" className="send-button" disabled={busy} onClick={connect}>
              {busy ? "Connexion…" : "Connecter Strava"}
            </button>
          </>
        )}
        {error && <p className="hint warn">{error}</p>}
      </div>
    </section>
  );
}

/** Where a strength session stands: on Strava, to send, or to try again. */
export function SendCard({ a }: { a: Activity }) {
  const { stravaConnected, sendToStrava } = useData();
  const { route, navigate } = useRoute();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (a.id.startsWith("strava_")) {
    return (
      <p className="send-state ok" style={{ margin: "0 4px 12px" }}>
        <CheckCircle size={18} weight="fill" aria-hidden /> Sur Strava
      </p>
    );
  }
  if (!stravaConnected) {
    return (
      <button className="card more-button" style={{ marginBottom: 12 }} onClick={() => navigate({ tab: "sport", path: ["profil"] })}>
        Connecter Strava pour l'envoyer
      </button>
    );
  }
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const id = await sendToStrava(a.id);
      navigate({ tab: "sport", path: [...route.path.slice(0, -1), id] });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const problem = error ?? (a.sending?.state === "error" ? a.sending.error : null);
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      {problem && (
        <p className="send-state ko">
          <WarningCircle size={18} weight="fill" aria-hidden /> Pas encore sur Strava : {problem}
        </p>
      )}
      <button className="send-button" disabled={busy} onClick={send} style={{ marginTop: problem ? 10 : 0 }}>
        <PaperPlaneTilt size={18} weight="fill" aria-hidden /> {busy ? "Envoi…" : problem ? "Réessayer" : "Envoyer sur Strava"}
      </button>
    </div>
  );
}

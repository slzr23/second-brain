import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { useData } from "../data/context";

/** Links or unlinks the Google calendar the home page reads its programme from. */
export function AgendaSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { agendaLinked, linkAgenda, unlinkAgenda } = useData();
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setUrl("");
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!url.trim() || saving) return;
    setSaving(true);
    try {
      const today = await linkAgenda(url.trim());
      toast.success(today ? `Agenda relié : ${today} événement${today > 1 ? "s" : ""} aujourd'hui` : "Agenda relié : rien de prévu aujourd'hui");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Impossible de lire cet agenda.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet">
          <div className="sheet-handle" aria-hidden />
          <div className="sheet-head">
            <span />
            <Drawer.Title asChild>
              <h2>Agenda</h2>
            </Drawer.Title>
            <Drawer.Close type="button">Fermer</Drawer.Close>
          </div>
          <Drawer.Description className="sr-only">Relie ton agenda Google pour voir ton programme du jour.</Drawer.Description>
          {agendaLinked ? (
            <div>
              <p className="hint" style={{ marginTop: 0 }}>
                Ton agenda est relié. Le programme du jour se met à jour tout seul.
              </p>
              <button
                className="primary danger"
                onClick={async () => {
                  await unlinkAgenda();
                  toast.success("Agenda retiré");
                  onOpenChange(false);
                }}
              >
                Retirer le lien
              </button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <ol className="hint steps">
                <li>Dans Google Agenda sur ordinateur : Paramètres, puis ton agenda.</li>
                <li>Section « Intégrer l'agenda » : copie l'adresse secrète au format iCal.</li>
                <li>Colle-la ici. Elle reste sur le serveur, l'app ne la relit jamais.</li>
              </ol>
              <input
                className="field"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="https://calendar.google.com/…/basic.ics"
                aria-label="Adresse secrète iCal"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                autoFocus
              />
              <button className="primary" disabled={!url.trim() || saving}>
                {saving ? "Vérification…" : "Relier"}
              </button>
            </form>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

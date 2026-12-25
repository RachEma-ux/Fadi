/**
 * « Sauvegarder projet JSON » : l'archive est reçue en entier et contrôlée avant d'être enregistrée. Coupée en route, elle
 * ne laisse aucun fichier, et l'écran le dit tant que la sauvegarde n'a pas été relancée.
 */
import { useState } from "react";
import { ApiError, api } from "../../lib/api";

function enregistrer(blob: Blob, nom: string): void {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function SaveProjectButton({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false);
  const [pourcent, setPourcent] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function sauvegarder() {
    setBusy(true);
    setPourcent(null);
    setErreur(null);
    try {
      const { blob, nom } = await api.getProjectArchive(projectId, setPourcent);
      enregistrer(blob, nom);
    } catch (err) {
      setErreur((err instanceof ApiError ? err.serverMessage : null) ?? "La sauvegarde n’a pas pu être préparée : aucun fichier n’a été enregistré. Relancez-la.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="button-secondary" disabled={busy} onClick={() => void sauvegarder()}>
        {busy ? (pourcent === null ? "Préparation de l’archive…" : `Archive reçue à ${pourcent} %`) : "Sauvegarder projet JSON"}
      </button>
      {erreur && <p role="alert" className="h7-error" style={{ order: 1, flexBasis: "100%", margin: 0 }}>{erreur}</p>}
    </>
  );
}

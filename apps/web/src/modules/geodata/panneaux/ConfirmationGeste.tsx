/**
 * B7 · second temps d'un geste d'administration : ce qu'il va changer, le motif écrit, puis la confirmation. Le bouton
 * reste fermé tant que le motif est trop court ; « Ne rien changer » abandonne sans rien envoyer.
 */
import { useState, type ReactNode } from "react";
import { MOTIF_MAX, motifValable } from "../administration-versions-ops";
import { IconeTabler } from "./IconeTabler";

export interface ProprietesConfirmation {
  readonly titre: string; readonly effets: readonly string[]; readonly danger: boolean;
  /** Rappel de ce qui a été choisi, entre les effets et le motif. */
  readonly children?: ReactNode;
  readonly motif: string; readonly envoi: boolean; readonly refus: readonly string[];
  readonly onMotif: (m: string) => void; readonly onConfirmer: () => void; readonly onAbandon: () => void;
}

export function ConfirmationGeste(p: ProprietesConfirmation) {
  return (
    <div className="gd-administration-confirmation" role="group" aria-label={p.titre} data-gd-confirmation
      onKeyDown={(e) => { if (e.key === "Escape" && !p.envoi) { e.stopPropagation(); p.onAbandon(); } }}>
      <ul data-gd-effet>{p.effets.map((t) => <li key={t}>{t}</li>)}</ul>
      {p.children}
      <label>Motif (obligatoire)
        <textarea value={p.motif} maxLength={MOTIF_MAX} autoFocus onChange={(e) => p.onMotif(e.target.value)} data-gd-motif />
      </label>
      <p className="gd-discret">Écrivez au moins 10 caractères. Le motif est gardé dans le journal avec votre compte et la date.</p>
      {p.refus.length > 0 && <ul role="alert" className="gd-alerte">{p.refus.map((m) => <li key={m}>{m}</li>)}</ul>}
      <div className="gd-actions">
        <button type="button" className={p.danger ? "gd-danger" : undefined} disabled={p.envoi || motifValable(p.motif) === null} onClick={p.onConfirmer} data-gd-confirmer>
          <IconeTabler nom="check" /> {p.titre}</button>
        <button type="button" disabled={p.envoi} onClick={p.onAbandon} data-gd-abandonner><IconeTabler nom="x" /> Ne rien changer</button>
      </div>
    </div>
  );
}

export const texteErreur = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Second temps d'un geste : saisie du motif, envoi, refus affiché sur place. */
export function GesteConfirme(p: {
  readonly titre: string; readonly effets: readonly string[]; readonly danger: boolean; readonly motifsDuRefus?: (e: unknown) => readonly string[];
  readonly envoyer: (motif: string) => Promise<void>; readonly onAbandon: () => void; readonly children?: ReactNode;
}) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<readonly string[]>([]);
  const confirmer = async () => {
    const m = motifValable(motif);
    if (m === null || envoi) return;
    setEnvoi(true); setRefus([]);
    try { await p.envoyer(m); } catch (e) { setRefus(p.motifsDuRefus?.(e) ?? [texteErreur(e)]); } finally { setEnvoi(false); }
  };
  return <ConfirmationGeste titre={p.titre} effets={p.effets} danger={p.danger} motif={motif} envoi={envoi} refus={refus} onMotif={setMotif}
    onConfirmer={() => void confirmer()} onAbandon={p.onAbandon}>{p.children}</ConfirmationGeste>;
}

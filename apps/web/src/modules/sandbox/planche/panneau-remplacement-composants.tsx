import { useState } from "react";
import type { DemandeRemplacementComposants, Id, Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

export function refusRemplacementComposants(motif: string | undefined): string {
  switch (motif) {
    case "pas-composant": return t("planche.composants.remplacement.pas-composant");
    case "aucun-remplace": return t("planche.composants.remplacement.aucun-remplace");
    case "remplacement-verrou": return t("planche.composants.remplacement.verrou");
    case "remplacement-cycle": return t("planche.composants.remplacement.cycle");
    case "remplacement-introuvable": return t("planche.composants.remplacement.introuvable");
    case "remplacement-chevauchement": return t("planche.composants.remplacement.chevauchement");
    case "remplacement-baie": return t("planche.composants.remplacement.baie");
    case "remplacement-raccord": return t("planche.composants.remplacement.raccord");
    case "remplacement-limite": return t("planche.composants.remplacement.limite");
    default: return t("planche.composants.remplacement.refus");
  }
}

type Portee = "selection" | "source";
export type ChoixRemplacementComposants = { readonly destination: Id; readonly portee: Portee; readonly source: Id };
export type ApercuRemplacementComposants =
  | { readonly ok: false; readonly message: string }
  | { readonly ok: true; readonly demande: DemandeRemplacementComposants; readonly modele: Modele;
      readonly feuille: Id; readonly nombre: number; readonly signatureSelection: string };

export function PanneauRemplacementComposants({ composants, onPreparer, onConfirmer }: {
  composants: readonly { id: Id; nom: string }[];
  onPreparer: (choix: ChoixRemplacementComposants) => ApercuRemplacementComposants;
  onConfirmer: (apercu: Extract<ApercuRemplacementComposants, { ok: true }>) => string;
}) {
  const [choix, setChoix] = useState<ChoixRemplacementComposants>({ destination: "", portee: "selection", source: "" });
  const [apercu, setApercu] = useState<ApercuRemplacementComposants | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const choisir = (partiel: Partial<ChoixRemplacementComposants>) => {
    setChoix((avant) => ({ ...avant, ...partiel }));
    setApercu(null);
    setNote(null);
  };
  const destinations = composants.filter((d) => choix.portee === "selection" || d.id !== choix.source);
  const pret = destinations.some((d) => d.id === choix.destination)
    && (choix.portee === "selection" || composants.some((d) => d.id === choix.source));
  return (
    <details data-planche-remplacement-composants>
      <summary>{t("planche.composants.remplacement.titre")}</summary>
      <div className="planche-creation">
        <label>
          {t("planche.composants.remplacement.portee")}
          <select value={choix.portee} onChange={(e) => choisir({ portee: e.target.value === "source" ? "source" : "selection" })}>
            <option value="selection">{t("planche.composants.remplacement.selection")}</option>
            <option value="source">{t("planche.composants.remplacement.toutes")}</option>
          </select>
        </label>
        {choix.portee === "source" && (
          <label>
            {t("planche.composants.remplacement.source")}
            <select value={choix.source} onChange={(e) => choisir({ source: e.target.value, ...(choix.destination === e.target.value ? { destination: "" } : {}) })}>
              <option value="">{t("planche.composants.remplacement.choisir")}</option>
              {composants.map((d) => <option key={d.id} value={d.id} translate="no">{d.nom}</option>)}
            </select>
          </label>
        )}
        <label>
          {t("planche.composants.remplacement.destination")}
          <select value={destinations.some((d) => d.id === choix.destination) ? choix.destination : ""} onChange={(e) => choisir({ destination: e.target.value })}>
            <option value="">{t("planche.composants.remplacement.choisir")}</option>
            {destinations.map((d) => <option key={d.id} value={d.id} translate="no">{d.nom}</option>)}
          </select>
        </label>
        <button type="button" disabled={!pret} onClick={() => {
          setNote(null);
          setApercu(onPreparer(choix));
        }}>{t("planche.composants.remplacement.apercu")}</button>
        <div role="status" aria-live="polite">
          {note ?? (apercu?.ok ? t("planche.composants.remplacement.nombre", { nombre: String(apercu.nombre) }) : apercu?.message)}
        </div>
        {pret && apercu?.ok && (
          <div>
            <button type="button" onClick={() => {
              setNote(onConfirmer(apercu));
              setApercu(null);
            }}>{t("planche.composants.remplacement.confirmer")}</button>{" "}
            <button type="button" onClick={() => setApercu(null)}>{t("planche.composants.remplacement.annuler")}</button>
          </div>
        )}
      </div>
    </details>
  );
}

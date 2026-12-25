/** (DC-1) Liste de choix d'une option : une ligne « libellé, valeur » par choix. Une valeur vide vaut le libellé. */
import { useState } from "react";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

export interface Choix {
  readonly libelle: string;
  readonly valeur: string;
}
/** Limite de la relecture d'une Planche (`estComposantDynamique`). */
const CHOIX_MAX = 50;

/** Ce qui s'enregistre : les lignes sans libellé ni valeur tombent, l'un vaut l'autre quand il manque. */
export const choixSaisis = (lignes: readonly Choix[]): Choix[] =>
  lignes.map((c) => ({ libelle: c.libelle.trim() || c.valeur.trim(), valeur: c.valeur.trim() || c.libelle.trim() })).filter((c) => c.libelle !== "");

export function ChoixDynamique({ nom, choix, valider }: { nom: string; choix: readonly Choix[]; valider: (choix: Choix[]) => void }) {
  const [ajout, setAjout] = useState(false);
  const lignes: readonly Choix[] = ajout ? [...choix, { libelle: "", valeur: "" }] : choix;
  const neuve = (k: number): boolean => k >= choix.length;
  const poser = (k: number, c: Choix | null) => {
    const suite = choixSaisis(c ? lignes.map((x, i) => (i === k ? c : x)) : lignes.filter((_, i) => i !== k));
    if (neuve(k)) setAjout(false);
    if (JSON.stringify(suite) !== JSON.stringify(choix)) valider(suite);
  };
  // La ligne neuve ne s'enregistre qu'en la quittant : passer du libellé à la valeur garde la case et le curseur.
  const quitter = (k: number, ligne: HTMLElement, vers: EventTarget | null) => {
    if (vers instanceof Node && ligne.contains(vers)) return;
    const [libelle = "", valeur = ""] = [...ligne.querySelectorAll("input")].map((x) => x.value);
    if (libelle.trim() || valeur.trim()) poser(k, { libelle, valeur });
  };
  const champ = (k: number, cle: "libelle" | "valeur") => (
    <input
      key={`${cle}:${lignes[k]![cle]}`}
      defaultValue={lignes[k]![cle]}
      maxLength={cle === "libelle" ? 80 : 500}
      autoFocus={neuve(k) && cle === "libelle"}
      placeholder={t(`planche.dynamique.choix.${cle}`)}
      aria-label={t(`planche.dynamique.choix.${cle}-rang`, { n: String(k + 1) })}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        if (!neuve(k) && e.target.value.trim() !== lignes[k]![cle]) poser(k, { ...lignes[k]!, [cle]: e.target.value });
      }}
      data-planche-dynamique-choix={cle}
    />
  );
  return (
    <div className="planche-dynamique-choix" role="group" aria-label={t("planche.dynamique.choix")} data-planche-dynamique-liste={nom}>
      <span>{t("planche.dynamique.choix")}</span>
      {lignes.map((_, k) => (
        <div key={k} className="planche-dynamique-ligne" onBlur={neuve(k) ? (e) => quitter(k, e.currentTarget, e.relatedTarget) : undefined}>
          {champ(k, "libelle")}
          {champ(k, "valeur")}
          <button type="button" onClick={() => poser(k, null)} aria-label={t("planche.dynamique.choix.retirer", { n: String(k + 1) })} title={t("planche.dynamique.choix.retirer", { n: String(k + 1) })}><IconeSandbox nom="fermer" /></button>
        </div>
      ))}
      <button type="button" disabled={ajout || choix.length >= CHOIX_MAX} onClick={() => setAjout(true)} data-planche-dynamique-choix-ajouter>{t("planche.dynamique.choix.ajouter")}</button>
    </div>
  );
}

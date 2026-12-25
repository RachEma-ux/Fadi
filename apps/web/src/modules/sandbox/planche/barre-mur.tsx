/**
 * Barre d'options de l'outil Mur (cas 4 du catalogue des extensions, étape 4 : D4-F5-003 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/etape-4-murs.png`) : nom de l'outil et son raccourci, épaisseur,
 * hauteur, côté de référence (axe, nu intérieur, nu extérieur) et « Murs depuis les arêtes ». Une épaisseur ou une
 * hauteur non positive est signalée et bloque la pose. Lot C1, étape 7 (D4-F5-027, maquette `c1-etape-7b-couches.png`) :
 * champ « Couches » (nom facultatif et épaisseur, de gauche à droite) ; saisies, l'épaisseur est leur somme, lue. Suite C1,
 * point 2 (D4-F5-004, maquette `c1-suite-2b-remplacer-type.png`) : champ « Type » (sans type, ou un type de la Planche).
 */
import { REFERENCES_MUR, entreeOutil, outilParId, type ReferenceMur } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_MUR, type Disponibilite, type IdCommandeMur } from "./commandes-objets";
import { afficherRaccourci, nomOutil } from "./outils-planche";
import { MentionElement } from "./barre-baie";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
/** Somme des couches, au centième de millimètre, virgule décimale. */
const formaterSomme = (v: number): string => String(Math.round(v * 1e5) / 1e5).replace(".", ",");

export function BarreMur({
  saisie,
  onSaisie,
  valide,
  reference,
  onReference,
  lecture,
  disponibilite,
  executer,
  note,
  mention = null,
  somme = null,
  couchesInvalides = false,
  types = [],
  onType,
}: {
  saisie: { readonly epaisseur: string; readonly hauteur: string; readonly couches: string; readonly type: string };
  onSaisie: (s: { epaisseur: string; hauteur: string; couches: string; type: string }) => void;
  /** (Cas 4, suite C1, point 2 : D4-F5-004) Types de murs de la Planche ; un type choisi remplit couches et épaisseur. */
  types?: readonly { readonly id: string; readonly nom: string }[];
  onType?: (id: string) => void;
  valide: boolean;
  /** Somme des couches saisies (m), affichée à la place de l'épaisseur ; `null` sans couche. */
  somme?: number | null;
  /** Couches saisies illisibles. */
  couchesInvalides?: boolean;
  reference: ReferenceMur;
  onReference: (r: ReferenceMur) => void;
  lecture: boolean;
  disponibilite: (id: IdCommandeMur) => Disponibilite;
  executer: (id: IdCommandeMur) => void;
  note: string | null;
  /** (Bibliothèque d'éléments) Élément posé, nommé tant que ses valeurs n'ont pas été changées à la main. */
  mention?: string | null;
}) {
  const outil = entreeOutil("mur");
  const champ = (c: "epaisseur" | "hauteur") => {
    const lue = c === "epaisseur" && somme !== null;
    return (
      <label className="planche-mur-champ">
        <span>{t(`planche.mur.${c}`)}</span>
        <input value={lue ? formaterSomme(somme) : saisie[c]} inputMode="decimal" disabled={lecture || lue} readOnly={lue} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-mur-champ={c} />
        <span aria-hidden="true">m</span>
        {lue && <span className="planche-mur-somme" data-planche-mur-somme>{t("planche.mur.somme")}</span>}
      </label>
    );
  };
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.mur.barre")} data-planche-options data-planche-mur-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("mur")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      {champ("epaisseur")}
      {champ("hauteur")}
      <span className="planche-option" role="group" aria-label={t("planche.option.mur.reference")} data-planche-option="reference">
        <span className="planche-option-nom" aria-hidden="true">{t("planche.option.mur.reference")}</span>
        {REFERENCES_MUR.map((r) => (
          <button key={r} type="button" aria-pressed={reference === r} title={`${t(`planche.option.mur.reference.${r}`)} (${afficherRaccourci("Ctrl")})`} onClick={() => onReference(r)} data-planche-option-valeur={`reference:${r}`}>
            {t(`planche.option.mur.reference.${r}`)}
          </button>
        ))}
      </span>
      <label className="planche-mur-champ">
        <span>{t("planche.types-murs.type")}</span>
        <select value={saisie.type} disabled={lecture || !onType} onKeyDown={arreter} onChange={(e) => onType?.(e.target.value)} data-planche-mur-champ="type">
          <option value="">{t("planche.types-murs.sans-type")}</option>
          {types.map((x) => (
            <option key={x.id} value={x.id} translate="no">{x.nom}</option>
          ))}
        </select>
      </label>
      <label className="planche-mur-champ planche-mur-champ-couches">
        <span>{t("planche.mur.couches")}</span>
        <input value={saisie.couches} placeholder={t("planche.mur.couches.aide")} disabled={lecture} aria-invalid={couchesInvalides} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, couches: e.target.value })} data-planche-mur-champ="couches" />
      </label>
      {COMMANDES_MUR.map((c) => {
        const d = disponibilite(c.id);
        return (
          <button key={c.id} type="button" className="planche-mur-commande" disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(c.id)} data-planche-commande={c.id}>
            <Pictogramme picto={c.picto} /> {`${t(c.court)} (${afficherRaccourci(c.raccourci)})`}
          </button>
        );
      })}
      {!valide && <span className="planche-mur-erreur" role="alert" data-planche-mur-erreur>{t(couchesInvalides ? "planche.mur.motif.couches" : "planche.mur.motif.parametres")}</span>}
      <MentionElement texte={mention} />
      {note && <span className="planche-mur-note" role="status" data-planche-mur-note>{note}</span>}
    </div>
  );
}

import { chiffrer, lignesChiffrables, surfaceAncienneRegle, type AffectationChiffrage, type CoefficientChiffrage, type EstimationChiffrage, type LigneChiffrable, type PorteeChiffrage, type PosteChiffre, type PrixChiffrage } from "./chiffrage.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { modeleDeVariante, variantesDuModele } from "./variantes.js";

type Comparaison = { readonly montant: string | null; readonly motif: "couverture" | "calcul" | null };
// Identité native : ne rapproche jamais ce qui porte simplement un même nom ou index.
function indexCouverture(lignes: readonly LigneChiffrable[]) {
  const cles = new Map<string, LigneChiffrable>(), ids = new Map<string, string>();
  for (const l of lignes) {
    const chemins = l.chemins.map(p => JSON.stringify(p)).sort();
    if (!chemins.length || l.chemins.some(p => !p.length) || new Set(chemins).size !== chemins.length) return null;
    // Une variante ne réutilise pas un prix si elle a recouvert les mêmes objets par une autre catégorie.
    const cle = JSON.stringify([l.origine, chemins, ...(l.classement ? [
      l.classement.categorie, l.classement.code, l.classement.lot, l.classement.horsQuantite,
    ] : [])]);
    if (cles.has(cle) || ids.has(l.id)) return null;
    cles.set(cle, l); ids.set(l.id, cle);
  }
  return { cles, ids };
}

export function coutVarianteChiffrage(
  reference: readonly LigneChiffrable[], cible: readonly LigneChiffrable[] | null,
  prix: readonly PrixChiffrage[], affectations: readonly AffectationChiffrage[], coefficient: CoefficientChiffrage | null,
): Comparaison {
  const refus = { montant: null, motif: "couverture" } as const;
  if (!cible || !reference.length || reference.length !== cible.length || affectations.length !== reference.length) return refus;
  const a = indexCouverture(reference), b = indexCouverture(cible);
  if (!a || !b || new Set(affectations.map(l => l.id)).size !== a.ids.size) return refus;
  const adaptees: AffectationChiffrage[] = [];
  for (const choix of affectations) {
    const cle = a.ids.get(choix.id);
    const l = cle === undefined ? undefined : b.cles.get(cle);
    if (!l?.grandeurs.some(g => g.unite === choix.unite)) return refus;
    adaptees.push({ ...choix, id: l.id });
  }
  const r = chiffrer(cible, prix, adaptees, coefficient);
  return r && r.total !== null && r.nombre > 0 && r.evalues === r.nombre
    ? { montant: r.total, motif: null } : { montant: null, motif: "calcul" };
}

/** Un estimatif publié, avec la ligne source de chaque poste, et les prix de son bordereau. */
export interface ReferenceComparaison {
  readonly portee: PorteeChiffrage; readonly calcul: Omit<EstimationChiffrage, "postes">;
  readonly postes: readonly { readonly ligne: string; readonly poste: PosteChiffre }[]; readonly prix: readonly PrixChiffrage[];
}
export type ColonneComparaison = Comparaison & { readonly variante: Id | null };
const COLONNES_MAX = 24;
/**
 * Coût de chaque variante au prix d'un estimatif publié. Il n'est évalué que si l'estimatif se recalcule à l'identique
 * et couvre toutes les lignes ; trop de variantes : aucune colonne, jamais une liste raccourcie.
 */
export function comparerEstimatif(modele: Modele, reference: ReferenceComparaison, limite?: number): readonly ColonneComparaison[] {
  const variantes: (Id | null)[] = [null, ...variantesDuModele(modele).map(v => v.id)];
  if (variantes.length > COLONNES_MAX) return [];
  const lignes = lignesChiffrables(modele, reference.portee, limite);
  const affectations = reference.postes.map(({ ligne, poste }) => ({ id: ligne, unite: poste.unite, code: poste.code, lot: poste.lot, libellePartage: poste.libelle }));
  const { coefficient } = reference.calcul;
  const recalcule = lignes && chiffrer(lignes, reference.prix, affectations, coefficient);
  const valide = recalcule && recalcule.total !== null && recalcule.nombre === recalcule.evalues && recalcule.nombre === lignes.length &&
    memeValeur(recalcule, { ...reference.calcul, postes: reference.postes.map(l => l.poste) });
  return variantes.map(variante => ({
    variante, ...(valide ? coutVarianteChiffrage(lignes, lignesChiffrables(modeleDeVariante(modele, variante), reference.portee, limite), reference.prix, affectations, coefficient)
      : { montant: null, motif: "couverture" as const }),
  }));
}
/** Égalité de deux valeurs JSON, quel que soit l'ordre des clés (la base ne le garde pas). */
function memeValeur(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return a === b;
  const x = Object.entries(a), y = b as Record<string, unknown>;
  return Array.isArray(a) === Array.isArray(b) && x.length === Object.keys(y).length && x.every(([k, v]) => Object.hasOwn(y, k) && memeValeur(v, y[k]));
}

type PublicationCsv = {
  readonly id: string; readonly portee: PorteeChiffrage; readonly bordereau: string; readonly empreinteBordereau: string;
  readonly devise: string; readonly date: string; readonly calcul: EstimationChiffrage;
  /** Règle de surface de la publication ; absente avant les surfaces par définition. */
  readonly regleSurface?: number;
};
// Les champs décimaux et les champs texte restent distincts ; seul un texte pouvant être lu comme une formule est neutralisé.
export const celluleTexteCsvChiffrage = (champ: string) => /^[\s\u0000-\u001f\uFEFF]*[=+\-@＝＋－＠]/u.test(champ) || /^[\t\r\n]/.test(champ) ? "'" + champ : champ;
const decimalCsv = (v: string | null) => v?.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;
const ligne = (champs: readonly (string | null)[]) => champs.map(c => '"' + (c ?? "").replaceAll('"', '""') + '"').join(";");
const entete = ["schema", "estimatif", "bordereau_revision", "bordereau_sha256", "date_source", "devise", "portee", "ordre",
  "origine", "libelle", "lot", "unite", "quantite", "code", "prix_unitaire", "source_prix", "montant", "motif_non_evalue",
  "coefficient", "motif_coefficient", "sous_total_evalue", "total_evalue", "couverture_evalues", "couverture_nombre", "etat_total"];
/**
 * Export projet d'une publication : jamais d'identifiant de Planche, de variante ou de source native privée. Un
 * estimatif classé n'exporte que ce que son lecteur voit à l'écran : la colonne de l'empreinte du bordereau reste vide.
 */
export function csvChiffragePublication(x: PublicationCsv): string {
  const c = x.calcul;
  const regle = surfaceAncienneRegle(x.portee, x.regleSurface, c.postes) ? "_regle_surface_anterieure" : "";
  return [ligne(entete), ...c.postes.map((p, i) => ligne([
    "fadi.chiffrage/1", x.id, x.bordereau, x.portee === "metre-classe" ? null : x.empreinteBordereau, x.date, x.devise, x.portee, String(i + 1),
    p.genre, celluleTexteCsvChiffrage(p.libelle), celluleTexteCsvChiffrage(p.lot), celluleTexteCsvChiffrage(p.unite), decimalCsv(p.quantite), p.code === null ? null : celluleTexteCsvChiffrage(p.code),
    decimalCsv(p.prixUnitaire), p.sourcePrix === null ? null : celluleTexteCsvChiffrage(p.sourcePrix), decimalCsv(p.montant), p.motifsQuantite?.length ? p.motifsQuantite.join(" / ") : p.motif,
    decimalCsv(c.coefficient?.valeur ?? null), c.coefficient ? celluleTexteCsvChiffrage(c.coefficient.motif) : null,
    decimalCsv(c.sousTotal), decimalCsv(c.total), String(c.evalues), String(c.nombre), (c.evalues === 0 ? "non_evalue" : c.evalues < c.nombre ? "partiel" : "complet") + regle,
  ]))].join("\r\n") + "\r\n";
}

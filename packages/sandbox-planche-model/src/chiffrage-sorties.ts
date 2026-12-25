import { chiffrer, surfaceAncienneRegle, type AffectationChiffrage, type CoefficientChiffrage, type EstimationChiffrage, type LigneChiffrable, type PorteeChiffrage, type PrixChiffrage } from "./chiffrage.js";

type Comparaison = { readonly montant: string | null; readonly motif: "couverture" | "calcul" | "regle-surface" | null };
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

type PublicationCsv = {
  readonly id: string; readonly portee: PorteeChiffrage; readonly bordereau: string; readonly empreinteBordereau: string;
  readonly devise: string; readonly date: string; readonly calcul: EstimationChiffrage;
  /** Règle de surface de la publication ; absente avant les surfaces par définition. */
  readonly regleSurface?: number;
  /** Seuil des baies de la publication (m²) ; `null` = toutes déduites ; absent avant la surface des murs. */
  readonly seuilBaies?: number | null;
};
// Les champs décimaux et les champs texte restent distincts ; seul un texte pouvant être lu comme une formule est neutralisé.
export const celluleTexteCsvChiffrage = (champ: string) => /^[\s\u0000-\u001f\uFEFF]*[=+\-@＝＋－＠]/u.test(champ) || /^[\t\r\n]/.test(champ) ? "'" + champ : champ;
const decimalCsv = (v: string | null) => v?.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;
const ligne = (champs: readonly (string | null)[]) => champs.map(c => '"' + (c ?? "").replaceAll('"', '""') + '"').join(";");
const entete = ["schema", "estimatif", "bordereau_revision", "bordereau_sha256", "date_source", "devise", "portee", "ordre",
  "origine", "libelle", "lot", "unite", "quantite", "code", "prix_unitaire", "source_prix", "montant", "motif_non_evalue",
  "coefficient", "motif_coefficient", "sous_total_evalue", "total_evalue", "couverture_evalues", "couverture_nombre", "etat_total", "seuil_baies_m2", "murs_recouverts", "surface_en_commun_m2", "murs_longueur_deduite_de_la_forme", "murs_coin_partage", "surface_coins_comptee_une_fois_m2"];
/** Export projet d'une publication : jamais d'identifiant de Planche, de variante ou de source native privée. */
export function csvChiffragePublication(x: PublicationCsv): string {
  const c = x.calcul;
  const regle = surfaceAncienneRegle(x.portee, x.regleSurface, c.postes) ? "_regle_surface_anterieure" : "";
  return [ligne(entete), ...c.postes.map((p, i) => ligne([
    "fadi.chiffrage/1", x.id, x.bordereau, x.empreinteBordereau, x.date, x.devise, x.portee, String(i + 1),
    p.genre, celluleTexteCsvChiffrage(p.libelle), celluleTexteCsvChiffrage(p.lot), celluleTexteCsvChiffrage(p.unite), decimalCsv(p.quantite), p.code === null ? null : celluleTexteCsvChiffrage(p.code),
    decimalCsv(p.prixUnitaire), p.sourcePrix === null ? null : celluleTexteCsvChiffrage(p.sourcePrix), decimalCsv(p.montant), p.motifsQuantite?.length ? p.motifsQuantite.join(" / ") : p.motif,
    decimalCsv(c.coefficient?.valeur ?? null), c.coefficient ? celluleTexteCsvChiffrage(c.coefficient.motif) : null,
    decimalCsv(c.sousTotal), decimalCsv(c.total), String(c.evalues), String(c.nombre), (c.evalues === 0 ? "non_evalue" : c.evalues < c.nombre ? "partiel" : "complet") + regle,
    x.seuilBaies === undefined ? null : x.seuilBaies === null ? "aucun" : String(x.seuilBaies),
    p.mursRecouverts ? String(p.mursRecouverts.nombre) : null, p.mursRecouverts ? decimalCsv(p.mursRecouverts.surface) : null, p.mursSansTrace ? String(p.mursSansTrace) : null,
    p.mursCoins ? String(p.mursCoins.nombre) : null, p.mursCoins ? decimalCsv(p.mursCoins.surface) : null,
  ]))].join("\r\n") + "\r\n";
}

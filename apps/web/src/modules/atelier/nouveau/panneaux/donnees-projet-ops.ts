/**
 * O60 / O61 — logique pure des outils « Importer un catalogue sourcé » et « Famille de pièces » (sans React ni DOM).
 * Aucune valeur n'est fournie par Fadi : un catalogue vient du fichier du projet (D-180), une famille des paramètres
 * saisis ; ce module ne fait que lire, classer les refus et les écrire en clair.
 */
import { estNomParametre, evaluerFamille, validerCatalogueCsv, type DomaineCatalogue, type EcartCellule, type ModeleAtelier, type ParamsFamille, type RapportCatalogueCsv } from "@parcours/atelier-model";

/** Domaines proposés à l'écran (libellés d'interface ; l'identifiant est celui de l'ontologie). */
export const LIBELLES_DOMAINE: Readonly<Record<DomaineCatalogue, string>> = { structure: "Structure", timber: "Bois", sheetmetal: "Tôle", mep: "Réseaux" };

/** Nom en clair d'une colonne de catalogue (libellé d'interface) ; une colonne inconnue garde son nom. */
const LIBELLES_COLONNE: Readonly<Record<string, string>> = {
  designation: "Désignation", forme: "Forme", hauteur_mm: "Hauteur (mm)", largeur_mm: "Largeur (mm)", epaisseur_ame_mm: "Épaisseur d'âme (mm)",
  epaisseur_aile_mm: "Épaisseur d'aile (mm)", masse_kg_m: "Masse linéique (kg/m)", essence: "Essence", classe_resistance: "Classe de résistance",
  type: "Type", materiau: "Matériau", epaisseur_mm: "Épaisseur (mm)", rayon_interieur_mm: "Rayon intérieur (mm)", facteur_k: "Facteur K",
  angle_deg: "Angle (°)", deduction_pli_mm: "Déduction de pli (mm)", diametre_exterieur_mm: "Diamètre extérieur (mm)", diametre_nominal: "Diamètre nominal",
  fluide: "Fluide", source: "Source", edition: "Édition (date)", page: "Page",
};
export const libelleColonne = (c: string): string => LIBELLES_COLONNE[c] ?? c;

/** Lecture d'un fichier choisi : le rapport du validateur, ou le défaut de l'en-tête dit en clair. */
export type LectureCatalogue = { etat: "lu"; rapport: RapportCatalogueCsv } | { etat: "entete"; colonne: string | null; fichierVide: boolean };

export function lireCatalogue(texte: string): LectureCatalogue {
  try {
    return { etat: "lu", rapport: validerCatalogueCsv(texte) };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    const col = /« ([^»]+) »/.exec(m)?.[1]?.trim() ?? null;
    return { etat: "entete", colonne: col, fichierVide: /Fichier vide/.test(m) };
  }
}

/** Au plus 20 refus montrés, le total à part. */
export const REFUS_MONTRES = 20;

/** Un écart en morceaux : textes d'interface (traduits) et valeur du fichier (jamais traduite). */
export type MorceauEcart = { texte: string } | { valeur: string };
export function ecartEnClair(e: EcartCellule): MorceauEcart[] {
  if (e.nature === "vide") return [{ texte: libelleColonne(e.colonne) }, { texte: "vide" }];
  if (e.nature === "pas-un-nombre") return [{ texte: libelleColonne(e.colonne) }, { texte: ":" }, { valeur: `« ${e.brut} »` }, { texte: "n'est pas un nombre" }];
  return [{ valeur: String(e.trouvees) }, { texte: "cellules au lieu de" }, { valeur: String(e.attendues) }];
}

/** Catalogues sourcés du projet, par nom. */
export function cataloguesDuProjet(etat: ModeleAtelier) {
  return Object.values(etat.definitions).filter((d) => d.classe === ("catalogue" as typeof d.classe)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

// ——— Familles (O61) ———

export interface ParametreSaisi { nom: string; expression: string; unite: string }
export interface TailleSaisie { nom: string; valeurs: Record<string, string> }
export interface FamilleSaisie { nom: string; parametres: ParametreSaisi[]; tailles: TailleSaisie[]; active: string | null }

/** Motif d'un refus de famille, dit sans terme technique (morceaux traduits, noms saisis à part). */
export type MotifFamille =
  | { code: "nom-famille" }
  | { code: "nom-parametre"; nom: string }
  | { code: "double"; nom: string }
  | { code: "formule-vide"; nom: string }
  | { code: "taille-sans-nom" }
  | { code: "taille-double"; nom: string }
  | { code: "valeur"; taille: string; parametre: string; brut: string }
  | { code: "boucle"; chemin: string }
  | { code: "inconnu"; parametre: string; cite: string }
  | { code: "division"; parametre: string }
  | { code: "illisible"; parametre: string };

const nombre = (t: string): number | null => {
  const s = t.trim().replace(/\s/g, "").replace(",", ".");
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
};

/** Paramètres de la commande `famille.definir`, ou le premier motif de refus. */
export function construireFamille(f: FamilleSaisie): { ok: true; params: ParamsFamille } | { ok: false; motif: MotifFamille } {
  if (!f.nom.trim()) return { ok: false, motif: { code: "nom-famille" } };
  const parametres: ParamsFamille["parametres"] = {};
  for (const p of f.parametres) {
    const nom = p.nom.trim();
    if (!estNomParametre(nom)) return { ok: false, motif: { code: "nom-parametre", nom } };
    if (nom in parametres) return { ok: false, motif: { code: "double", nom } };
    if (!p.expression.trim()) return { ok: false, motif: { code: "formule-vide", nom } };
    parametres[nom] = { expression: p.expression.trim().replace(/(\d),(\d)/g, "$1.$2"), unite: p.unite.trim() || null };
  }
  const configurations: ParamsFamille["configurations"] = {};
  for (const t of f.tailles) {
    const nom = t.nom.trim();
    if (!nom) return { ok: false, motif: { code: "taille-sans-nom" } };
    if (nom in configurations) return { ok: false, motif: { code: "taille-double", nom } };
    const out: Record<string, number> = {};
    for (const [k, brut] of Object.entries(t.valeurs)) {
      if (!brut.trim() || !(k in parametres)) continue;
      const n = nombre(brut);
      if (n === null) return { ok: false, motif: { code: "valeur", taille: nom, parametre: k, brut } };
      out[k] = n;
    }
    configurations[nom] = out;
  }
  const active = f.active && f.active in configurations ? f.active : null;
  const params: ParamsFamille = { parametres, configurations, active };
  for (const c of [null, ...Object.keys(configurations)]) {
    try {
      evaluerFamille(params, c);
    } catch (e) {
      return { ok: false, motif: classerErreur(e instanceof Error ? e.message : String(e), parametres) };
    }
  }
  return { ok: true, params };
}

/** Message du modèle → motif en clair ; le paramètre est retrouvé par sa formule. */
export function classerErreur(message: string, parametres: ParamsFamille["parametres"]): MotifFamille {
  const boucle = /cycle d'expressions : (.*)$/.exec(message);
  if (boucle) return { code: "boucle", chemin: boucle[1]!.trim() };
  const expr = /« (.*?) » :/.exec(message)?.[1];
  const parametre = Object.entries(parametres).find(([, p]) => p.expression === expr)?.[0] ?? /^(\w+) : résultat non fini/.exec(message)?.[1] ?? "";
  const inconnu = /variable inconnue « ([^»]+) »/.exec(message);
  if (inconnu) return { code: "inconnu", parametre, cite: inconnu[1]! };
  if (/division par zéro|non fini/.test(message)) return { code: "division", parametre };
  return { code: "illisible", parametre };
}

/** Valeurs de chaque taille (saisies ou calculées), `null` si la famille ne s'évalue pas. */
export function valeursDesTailles(params: ParamsFamille | null): Record<string, Record<string, number>> | null {
  if (!params) return null;
  try {
    return Object.fromEntries(Object.keys(params.configurations).map((c) => [c, evaluerFamille(params, c)]));
  } catch {
    return null;
  }
}

/** Saisie d'une famille enregistrée (pour la reprendre). */
export function saisieDepuis(nom: string, p: ParamsFamille): FamilleSaisie {
  return {
    nom,
    parametres: Object.entries(p.parametres).map(([n, q]) => ({ nom: n, expression: q.expression, unite: q.unite ?? "" })),
    tailles: Object.entries(p.configurations).map(([t, v]) => ({ nom: t, valeurs: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).replace(".", ",")])) })),
    active: p.active,
  };
}

export function famillesDuProjet(etat: ModeleAtelier) {
  return Object.values(etat.definitions).filter((d) => d.classe === ("famille" as typeof d.classe)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/**
 * Ce que change un autre choix de taille active : dans le modèle, aucune pièce posée ne lit une famille ; seules les
 * règles qui visent la famille sont rejugées. Le nombre de pièces est donc compté (0 aujourd'hui) et dit tel quel.
 */
export function effetsTailleActive(etat: ModeleAtelier, familleId: string): { pieces: number; regles: number } {
  const regles = Object.values(etat.definitions).filter((d) => d.classe === ("regle" as typeof d.classe) && (d.params as { familleId?: string | null }).familleId === familleId).length;
  const pieces = Object.values(etat.objets).filter((o) => (o.params as { familleId?: string | null }).familleId === familleId).length;
  return { pieces, regles };
}

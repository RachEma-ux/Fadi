/**
 * O60 / O61 — logique pure des outils « Importer un catalogue sourcé » et « Famille de pièces » (sans React ni DOM).
 * Aucune valeur n'est fournie par Fadi : un catalogue vient du fichier du projet (D-180), une famille des paramètres
 * saisis ; ce module ne fait que lire, classer les refus et les écrire en clair.
 */
import {
  deplacementSuiviFamille, DIMENSIONS_FAMILLE, estNomParametre, etatPieceFamille, evaluerFamille, facteurVersMetre, geometrieDeFamille, piecesDeFamille, validerCatalogueCsv,
  type DimensionFamille, type DomaineCatalogue, type EcartCellule, type LienFamille, type ModeleAtelier, type Occurrence, type ParamsFamille, type RapportCatalogueCsv,
} from "@parcours/atelier-model";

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

/** Motif d'un refus du modèle, sans le préfixe technique éventuel. */
const motifDe = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^[\w.[\]]+ : (?=[a-zé])/u, "");

/** État de la famille après enregistrement (nouveaux paramètres, version suivante), pour prévoir ce qui suivra. */
function etatApres(etat: ModeleAtelier, familleId: string, params: ParamsFamille): ModeleAtelier {
  const d = etat.definitions[familleId];
  if (!d) return etat;
  return { ...etat, definitions: { ...etat.definitions, [familleId]: { ...d, params: params as unknown as Record<string, unknown>, version: d.version + 1 } } };
}

/** Une pièce qui ne peut pas suivre sa famille, avec son motif. */
export interface PieceBloquee { id: string; nom: string; motif: string }

/**
 * Ce que change l'enregistrement d'une famille : les pièces qui suivront réellement après confirmation (même calcul
 * que `pieceMecanique.suivreFamille`), celles qui ne pourront pas suivre (motif), et les règles rejugées.
 */
/** Pièce qui se déplacerait en suivant sa famille : son poteau a bougé depuis la pose (relecture du 25.12.2026). */
export interface PieceDeplacee { id: string; nom: string; distance: number }

/** Seuil (m) sous lequel un écart de position n'est pas un déplacement (arrondi du maillage). */
const SEUIL_DEPLACEMENT = 0.001;

export function effetsTailleActive(etat: ModeleAtelier, familleId: string, params?: ParamsFamille): { pieces: number; suivront: string[]; bloquees: PieceBloquee[]; deplacees: PieceDeplacee[]; regles: number } {
  const regles = Object.values(etat.definitions).filter((d) => d.classe === ("regle" as typeof d.classe) && (d.params as { familleId?: string | null }).familleId === familleId).length;
  const apres = params ? etatApres(etat, familleId, params) : etat;
  const suivront: string[] = [];
  const bloquees: PieceBloquee[] = [];
  const deplacees: PieceDeplacee[] = [];
  for (const p of piecesDeFamille(apres, familleId)) {
    const e = etatPieceFamille(apres, p);
    if (e.etat === "a-jour") continue;
    if (e.etat === "bloquee") { bloquees.push({ id: p.id, nom: p.params.nom, motif: e.motif ?? "" }); continue; }
    try {
      geometrieDeFamille(apres, p.params.sourceId ?? "", p.params.famille!.id, p.params.famille!.liens);
      suivront.push(p.id);
      const d = deplacementSuiviFamille(apres, p);
      if (d !== null && d > SEUIL_DEPLACEMENT) deplacees.push({ id: p.id, nom: p.params.nom, distance: d });
    }
    catch (err) { bloquees.push({ id: p.id, nom: p.params.nom, motif: motifDe(err) }); }
  }
  return { pieces: suivront.length + bloquees.length, suivront, bloquees, deplacees, regles };
}

/** Pièces posées depuis une famille et leur état (à jour, en retard, ne peut pas suivre). */
export function piecesDeLaFamille(etat: ModeleAtelier, familleId: string) {
  const prevision = effetsTailleActive(etat, familleId);
  const motifs = new Map(prevision.bloquees.map((b) => [b.id, b.motif]));
  const lignes = piecesDeFamille(etat, familleId).map((p) => ({
    id: p.id, nom: p.params.nom, taille: p.params.famille?.taille ?? null,
    etat: motifs.has(p.id) ? ("bloquee" as const) : prevision.suivront.includes(p.id) ? ("en-retard" as const) : ("a-jour" as const),
    motif: motifs.get(p.id) ?? null,
  }));
  return { lignes, suivront: prevision.suivront, deplacees: prevision.deplacees };
}

/** Libellés d'interface des dimensions d'un poteau. */
export const LIBELLES_DIMENSION: Readonly<Record<DimensionFamille, string>> = { largeur: "Largeur", profondeur: "Profondeur", hauteur: "Hauteur", epaisseurProfil: "Épaisseur de profil" };

/** Poteau sélectionné pour une pose de famille, ou ce qui manque. */
export type SourcePose = { etat: "ok"; poteau: Occurrence<"poteau"> } | { etat: "aucune" } | { etat: "plusieurs"; n: number } | { etat: "autre" };
export function sourcePose(etat: ModeleAtelier, selection: readonly string[]): SourcePose {
  const objets = selection.map((id) => etat.objets[id]).filter((o) => !!o);
  if (!objets.length) return { etat: "aucune" };
  if (objets.length > 1) return { etat: "plusieurs", n: objets.length };
  const o = objets[0]!;
  return o.classe === "poteau" ? { etat: "ok", poteau: o as Occurrence<"poteau"> } : { etat: "autre" };
}

/** Dimensions proposées pour ce poteau (l'épaisseur seulement pour un profilé à parois). */
export const dimensionsDuPoteau = (poteau: Occurrence<"poteau">): DimensionFamille[] =>
  DIMENSIONS_FAMILLE.filter((d) => d !== "epaisseurProfil" || poteau.params.epaisseurProfil !== undefined);

/** Paramètres de la famille qui ont une unité de longueur (seuls liables à une dimension). */
export const parametresLongueur = (f: ParamsFamille): { nom: string; unite: string }[] =>
  Object.entries(f.parametres).filter(([, p]) => facteurVersMetre(p.unite) !== null).map(([nom, p]) => ({ nom, unite: p.unite! }));

/** Une ligne de l'aperçu de pose : valeur prise dans la famille ou gardée du poteau, ou motif du refus. */
export interface LigneApercu { dimension: DimensionFamille; parametre: string | null; metres: number | null; valeur: number | null; unite: string | null; motif: string | null }

/**
 * Aperçu de la pose, ligne par ligne : une dimension liée prend la valeur de la taille active (convertie en mètres),
 * une dimension sans lien garde celle du poteau ; une valeur nulle ou négative est refusée avec son motif. `motif`
 * global : refus du modèle (même calcul que la commande).
 */
export function apercuPose(etat: ModeleAtelier, poteau: Occurrence<"poteau">, familleId: string, liens: LienFamille["liens"]): { lignes: LigneApercu[]; motif: string | null } {
  const def = etat.definitions[familleId];
  const f = def?.params as unknown as ParamsFamille | undefined;
  let valeurs: Record<string, number> | null = null;
  try { valeurs = f ? evaluerFamille(f) : null; } catch { valeurs = null; }
  const lignes = dimensionsDuPoteau(poteau).map((d): LigneApercu => {
    const nom = liens[d] ?? null;
    const actuelle = (poteau.params as unknown as Record<string, { value: number } | null | undefined>)[d]?.value ?? null;
    if (!nom || !f) return { dimension: d, parametre: null, metres: actuelle, valeur: null, unite: null, motif: null };
    const p = f.parametres[nom];
    const k = facteurVersMetre(p?.unite ?? null);
    const v = valeurs?.[nom];
    if (!p || k === null || v === undefined) return { dimension: d, parametre: nom, metres: null, valeur: null, unite: p?.unite ?? null, motif: "paramètre sans unité de longueur" };
    if (!(v > 0)) return { dimension: d, parametre: nom, metres: null, valeur: v, unite: p.unite, motif: "une dimension doit être positive" };
    return { dimension: d, parametre: nom, metres: Math.round(v * k * 1e9) / 1e9, valeur: v, unite: p.unite, motif: null };
  });
  let motif: string | null = null;
  if (!Object.keys(liens).length) motif = "aucune dimension liée";
  else { try { geometrieDeFamille(etat, poteau.id, familleId, liens); } catch (e) { motif = motifDe(e); } }
  return { lignes, motif };
}

/** Motif du modèle → phrase d'interface fixe (traduisible) et paramètre cité, s'il y en a un. */
export function motifPieceEnClair(m: string): { texte: string; parametre: string | null } {
  const parametre = /« ([^»]+) »/.exec(m)?.[1]?.trim() ?? null;
  const regles: [RegExp, string][] = [
    [/doit être positive/, "une dimension doit être positive (valeur nulle ou négative refusée)"],
    [/pas d'unité de longueur|sans unité de longueur/, "le paramètre n'a pas d'unité de longueur (mm, cm ou m)"],
    [/absent de la famille/, "le paramètre n'existe plus dans la famille"],
    [/source disparue/, "son poteau a été supprimé"],
    [/se pose depuis un poteau/, "une pièce de famille se pose depuis un poteau"],
    [/famille inconnue|famille a disparu/, "sa famille a été supprimée"],
    [/épaisseur sans objet/, "ce poteau n'a pas de profil à parois : l'épaisseur est sans objet"],
    [/pas de hauteur/, "le poteau n'a pas de hauteur : liez-la à un paramètre"],
    [/aucune dimension liée/, "aucune dimension n'est liée à un paramètre"],
  ];
  const r = regles.find(([re]) => re.test(m));
  return r ? { texte: r[1], parametre: /source disparue|famille inconnue|famille a disparu|aucune dimension/.test(m) ? null : parametre } : { texte: m, parametre: null };
}

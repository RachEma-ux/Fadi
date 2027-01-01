/** F11.4 : données saisies, pas de catalogue ni de quantités persistées. */
import { ANNOTATIONS_VIDES, type AnnotationsMutables } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import type { MotifSurface } from "./surface-definition.js";
import { BUDGET_METRE_CLASSE, inventorierOccurrencesMetrees, type MesureOccurrenceClassee, type PorteeMetre } from "./metres.js";
import { entitesCachees } from "./variantes-vue.js";

export const MAX_AFFECTATIONS_METRE_CLASSE = 10_000;

export type UniteMetreClasse = "u" | "m" | "m²" | "m³";
export interface CategorieMetreClasse {
  readonly id: Id;
  readonly lot: string;
  readonly codeOuvrage: string;
  readonly libelle: string;
  readonly unite: UniteMetreClasse;
  readonly couleur?: string;
}
export type CritereMetreClasse = "nom-egal" | "nom-contient" | "balise" | "matiere" | "genre";
export interface RegleMetreClasse {
  readonly id: Id;
  readonly categorieId: Id;
  readonly critere: CritereMetreClasse;
  readonly valeur: string;
  readonly active: boolean;
}
export interface AffectationMetreClasse {
  /** L’ancien chemin est conservé pour le détachement, jamais pour une nouvelle occurrence. */
  readonly orpheline?: true;
  readonly chemin: readonly Id[];
  readonly categorieId: Id;
}
export interface ClassementMetre {
  readonly version: 1;
  readonly categories: readonly CategorieMetreClasse[];
  readonly regles: readonly RegleMetreClasse[];
  readonly affectations: readonly AffectationMetreClasse[];
}

const VIDE: ClassementMetre = Object.freeze({
  version: 1, categories: Object.freeze([]), regles: Object.freeze([]), affectations: Object.freeze([]),
});
const objet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max && v.trim().length > 0 && !/[\x00-\x1f\x7f]/u.test(v);
const identifiant = (v: unknown): v is Id => texte(v, 128) && v === v.trim() &&
  v !== "__proto__" && v !== "constructor" && v !== "prototype";
const ferme = (v: Record<string, unknown>, cles: readonly string[]): boolean =>
  Object.keys(v).every((k) => cles.includes(k));
const normaliser = (v: string): string => v.normalize("NFKC").trim().toLowerCase();

export function estClassementMetre(v: unknown): v is ClassementMetre {
  if (!objet(v) || v.version !== 1 || !ferme(v, ["version", "categories", "regles", "affectations"])) return false;
  if (!Array.isArray(v.categories) || v.categories.length > 500 ||
      !Array.isArray(v.regles) || v.regles.length > 500 ||
      !Array.isArray(v.affectations) || v.affectations.length > MAX_AFFECTATIONS_METRE_CLASSE) return false;
  const ids = new Set<Id>();
  const codes = new Set<string>();
  for (const c of v.categories) {
    if (!objet(c) || !ferme(c, ["id", "lot", "codeOuvrage", "libelle", "unite", "couleur"]) ||
        !identifiant(c.id) || !texte(c.lot, 80) || !texte(c.codeOuvrage, 80) || !texte(c.libelle, 160) ||
        !["u", "m", "m²", "m³"].includes(c.unite as string) ||
        (c.couleur !== undefined && (typeof c.couleur !== "string" || !/^#[0-9a-f]{6}$/i.test(c.couleur)))) return false;
    const code = JSON.stringify([normaliser(c.lot), normaliser(c.codeOuvrage)]);
    if (ids.has(c.id) || codes.has(code)) return false;
    ids.add(c.id); codes.add(code);
  }
  const regles = new Set<Id>();
  for (const r of v.regles) {
    if (!objet(r) || !ferme(r, ["id", "categorieId", "critere", "valeur", "active"]) ||
        !identifiant(r.id) || regles.has(r.id) || !identifiant(r.categorieId) || !ids.has(r.categorieId) ||
        !["nom-egal", "nom-contient", "balise", "matiere", "genre"].includes(r.critere as string) ||
        !texte(r.valeur, 160) || ((r.critere === "balise" || r.critere === "matiere") && !identifiant(r.valeur)) ||
        typeof r.active !== "boolean") return false;
    regles.add(r.id);
  }
  const chemins = new Set<string>();
  for (const a of v.affectations) {
    if (!objet(a) || !ferme(a, ["chemin", "categorieId", "orpheline"]) || (a.orpheline !== undefined && a.orpheline !== true) ||
        !Array.isArray(a.chemin) || a.chemin.length < 1 || a.chemin.length > 32 ||
        !Array.from(a.chemin).every(identifiant) || !identifiant(a.categorieId) || !ids.has(a.categorieId)) return false;
    const cle = JSON.stringify(a.chemin);
    if (chemins.has(cle)) return false;
    chemins.add(cle);
  }
  return true;
}

export function classementMetre(m: Modele): ClassementMetre {
  return m.annotations?.classementMetre ?? VIDE;
}

/** Remplacement atomique du seul sous-bloc. Un orphelin identifié reste traçable à la réouverture. */
export function ecrireClassementMetre(m: Modele, valeur: unknown): Modele | null {
  if (!estClassementMetre(valeur)) return null;
  if (JSON.stringify(valeur) === JSON.stringify(classementMetre(m))) return m;
  const classement = Object.freeze({
    version: 1 as const,
    categories: Object.freeze(valeur.categories.map(c => Object.freeze({ ...c }))),
    regles: Object.freeze(valeur.regles.map(r => Object.freeze({ ...r }))),
    affectations: Object.freeze(valeur.affectations.map(a => Object.freeze({ ...a, chemin: Object.freeze([...a.chemin]) }))),
  });
  return { ...m, annotations: { ...(m.annotations ?? ANNOTATIONS_VIDES), classementMetre: classement } };
}

/**
 * Reporte le chemin racine d'une occurrence native remplacée dans la même opération. `avant` : le dessin d'avant
 * l'opération. Retirer l'ancienne occurrence marque son lien orphelin ; cette marque-là tombe avec le report. Un lien
 * déjà orphelin avant l'opération le reste : il ne désignait pas l'ouvrage remplacé.
 */
export function reporterClassementOccurrence(annotations: AnnotationsMutables, avant: Modele, ancienne: Id, nouvelle: Id): void {
  const classement = annotations.classementMetre;
  if (!classement || ancienne === nouvelle) return;
  const correspond = ({ chemin }: AffectationMetreClasse, id: Id) => chemin.length === 1 && chemin[0] === id;
  const rang = classement.affectations.findIndex(affectation => correspond(affectation, ancienne));
  if (rang < 0 || classement.affectations.some(affectation => correspond(affectation, nouvelle))) return;
  if (classementMetre(avant).affectations.some(affectation => affectation.orpheline && correspond(affectation, ancienne))) return;
  const affectations = [...classement.affectations];
  const { orpheline: _marque, ...lien } = affectations[rang]!;
  affectations[rang] = Object.freeze({ ...lien, chemin: Object.freeze([nouvelle]) });
  annotations.classementMetre = Object.freeze({ ...classement, affectations: Object.freeze(affectations) });
}

const cleChemin = (c: readonly Id[]): string => JSON.stringify(c);
function correspond(o: MesureOccurrenceClassee, r: RegleMetreClasse, recherche: string): boolean {
  switch (r.critere) {
    case "nom-egal": return normaliser(o.nom) === recherche;
    case "nom-contient": return normaliser(o.nom).includes(recherche);
    case "balise": return o.balise === r.valeur;
    case "matiere": return o.matiere === r.valeur;
    case "genre": return o.genreMetier === r.valeur;
  }
}

export type ApercuReglesMetre =
  | { readonly ok: false; readonly motif: "budget_metres_depasse" | "profondeur_metres_depassee" }
  | {
    readonly ok: true;
    /** Référence locale d'une révision immuable : jamais un jeton accepté du navigateur par le serveur. */
    readonly source: Modele;
    readonly portee: PorteeMetre;
    readonly propositions: readonly AffectationMetreClasse[];
    readonly conflits: readonly { readonly chemin: readonly Id[]; readonly categories: readonly Id[] }[];
  };

/** Proposer ne modifie rien. Plusieurs règles vers une même catégorie n'entrent pas en conflit. */
export function preparerReglesMetre(m: Modele, portee: PorteeMetre): ApercuReglesMetre {
  const inv = inventorierOccurrencesMetrees(m, portee);
  if (!inv.ok) return inv;
  const d = classementMetre(m);
  const fixes = new Set(d.affectations.filter(a => !a.orpheline).map(a => cleChemin(a.chemin)));
  const actives = d.regles.filter(r => r.active).map(r => ({ r, recherche: normaliser(r.valeur) }));
  if (actives.length * inv.objets.length > 200_000) return { ok: false, motif: "budget_metres_depasse" };
  const propositions: AffectationMetreClasse[] = [];
  const conflits: { chemin: readonly Id[]; categories: readonly Id[] }[] = [];
  for (const o of inv.objets) {
    if (fixes.has(cleChemin(o.chemin))) continue;
    const c = [...new Set(actives.filter(({ r, recherche }) => correspond(o, r, recherche)).map(({ r }) => r.categorieId))];
    if (c.length > 1) conflits.push({ chemin: o.chemin, categories: c });
    else if (c[0]) propositions.push({ chemin: o.chemin, categorieId: c[0] });
  }
  return { ok: true, source: m, portee, propositions, conflits };
}

export function confirmerReglesMetre(m: Modele, apercu: ApercuReglesMetre): Modele | null {
  if (!apercu.ok || apercu.source !== m) return null;
  const verifie = preparerReglesMetre(m, apercu.portee);
  if (!verifie.ok || JSON.stringify(verifie.propositions) !== JSON.stringify(apercu.propositions)) return null;
  const d = classementMetre(m);
  const reprises = new Set(verifie.propositions.map(a => cleChemin(a.chemin)));
  const conservees = d.affectations.filter(a => !a.orpheline || !reprises.has(cleChemin(a.chemin)));
  return ecrireClassementMetre(m, { ...d, affectations: [...conservees, ...verifie.propositions] });
}

/** Édition explicite sur des chemins encore présents dans la portée. L'annulation utilise le résultat natif. */
export function affecterMetreClasse(m: Modele, chemins: readonly (readonly Id[])[], categorieId: Id | null): Modele | null {
  const d = classementMetre(m);
  if (categorieId !== null && !d.categories.some(c => c.id === categorieId)) return null;
  if (chemins.length > MAX_AFFECTATIONS_METRE_CLASSE) return null;
  const inv = inventorierOccurrencesMetrees(m, { portee: "tout" });
  if (!inv.ok) return null;
  const existants = new Set(inv.objets.map(o => cleChemin(o.chemin)));
  const selection = new Set(chemins.map(cleChemin));
  if ([...selection].some(k => !existants.has(k))) return null;
  const affectations = d.affectations.filter(a => !selection.has(cleChemin(a.chemin)));
  if (categorieId !== null) {
    for (const chemin of chemins) {
      if (selection.delete(cleChemin(chemin))) affectations.push({ chemin, categorieId });
    }
  }
  return ecrireClassementMetre(m, { ...d, affectations });
}

export function supprimerCategorieMetre(m: Modele, id: Id, detacher: boolean): Modele | null {
  const d = classementMetre(m);
  const liee = d.regles.some(r => r.categorieId === id) || d.affectations.some(a => a.categorieId === id);
  if (liee && !detacher) return null;
  return ecrireClassementMetre(m, {
    ...d, categories: d.categories.filter(c => c.id !== id),
    regles: d.regles.filter(r => r.categorieId !== id),
    affectations: d.affectations.filter(a => a.categorieId !== id),
  });
}

export type MotifQuantiteClassee = "chevauchement" | "non-solide" | "grandeur-absente" |
  MotifSurface | "surface-mur-non-qualifiee" | "provenance-non-prouvee" | "orientation-incoherente" | "relation-coques-non-qualifiee";
export interface QuantiteMetreClasse {
  readonly chemin: readonly Id[];
  readonly unite: UniteMetreClasse;
  readonly quantite: number | null;
  readonly motif?: MotifQuantiteClassee;
  /** En m² : somme de toutes les faces, pour information ; jamais reliée à un prix. */
  readonly toutesFaces?: number;
  /** En m² : la surface est calculée sur un objet importé d'IFC. Son identité prouve l'origine, pas la justesse. */
  readonly surImport?: true;
}
const UNITES: readonly UniteMetreClasse[] = ["u", "m", "m²", "m³"];
const estMurIfc = (classe: string | undefined) => classe !== undefined && /^IfcWall/.test(classe);
/** Surface d'un objet selon sa définition : jamais la somme de ses faces. */
export function surfaceClassee(o: MesureOccurrenceClassee): { readonly quantite: number | null; readonly motif?: MotifQuantiteClassee; readonly surImport?: true } {
  if (o.surfaceMurNonQualifiee || estMurIfc(o.importeIfc)) return { quantite: null, motif: "surface-mur-non-qualifiee" };
  if (!o.nombreFaces) return { quantite: null, motif: "grandeur-absente" };
  const s = o.surfaceDefinie;
  if (s.surface === null) return { quantite: null, motif: s.motif };
  // L'identité IFC atteste l'origine de l'objet importé ; un groupe sans origine reste sans surface.
  if (o.importeIfc) return { quantite: s.surface, surImport: true };
  return o.provenanceNonProuvee ? { quantite: null, motif: "provenance-non-prouvee" } : { quantite: s.surface };
}
function quantite(o: MesureOccurrenceClassee, unite: UniteMetreClasse, chevauche: boolean): QuantiteMetreClasse {
  if (chevauche) return { chemin: o.chemin, unite, quantite: null, motif: "chevauchement" };
  if (unite === "m²") return { chemin: o.chemin, unite, ...surfaceClassee(o), ...(o.nombreFaces ? { toutesFaces: o.faces } : {}) };
  if (unite === "m³" && o.orientationIncoherente) return { chemin: o.chemin, unite, quantite: null, motif: "orientation-incoherente" };
  if (unite === "m³" && o.relationCoquesNonQualifiee) return { chemin: o.chemin, unite, quantite: null, motif: "relation-coques-non-qualifiee" };
  const q = unite === "u" ? 1 : unite === "m" ? (o.aAretes ? o.aretes : null)
    : o.volume;
  const valide = q !== null && Number.isFinite(q) && q >= 0;
  return valide ? { chemin: o.chemin, unite, quantite: q }
      : { chemin: o.chemin, unite, quantite: null, motif: unite === "m³" && o.nombreFaces > 0 && o.motifVolume ? "non-solide" : "grandeur-absente" };
}

/** Une occurrence seule, hors de tout classement : sa quantité, ou pourquoi elle n'est pas évaluée. */
export const quantiteOccurrence = (o: MesureOccurrenceClassee, unite: UniteMetreClasse): QuantiteMetreClasse => quantite(o, unite, false);

/** Addition décimale de la représentation canonique JS, sans arrondir chaque occurrence. */
function sommeDecimale(qs: readonly number[]): string | null {
  if (!qs.length) return null;
  const parts = qs.map(v => {
    const [mantisse = "0", exposant = "0"] = v.toString().split("e");
    const [a = "0", b = ""] = mantisse.split(".");
    return { n: BigInt(a + b), e: Number(exposant) - b.length };
  });
  const e = Math.min(0, ...parts.map(p => p.e));
  const v = parts.reduce((s, p) => s + p.n * 10n ** BigInt(p.e - e), 0n).toString();
  if (e === 0) return v;
  const chiffres = v.padStart(1 - e, "0");
  return (chiffres.slice(0, e) + "." + chiffres.slice(e)).replace(/\.?0+$/, "");
}
export interface CouvertureMetreClasse {
  readonly unite: UniteMetreClasse;
  readonly quantite: string | null;
  readonly evalues: number;
  readonly objets: number;
}
function couverture(unite: UniteMetreClasse, objets: readonly QuantiteMetreClasse[]): CouvertureMetreClasse {
  const qs = objets.flatMap(o => o.quantite === null ? [] : [o.quantite]);
  return { unite, quantite: sommeDecimale(qs), evalues: qs.length, objets: objets.length };
}
export interface LigneMetreClasse {
  readonly categorie: CategorieMetreClasse;
  readonly objets: readonly QuantiteMetreClasse[];
  readonly couverture: CouvertureMetreClasse;
}
export type RapportMetreClasse =
  | { readonly ok: false; readonly motif: "budget_metres_depasse" | "profondeur_metres_depassee" }
  | {
    readonly ok: true;
    readonly lots: readonly { readonly lot: string; readonly lignes: readonly LigneMetreClasse[]; readonly sousTotaux: readonly CouvertureMetreClasse[] }[];
    readonly nonClasses: { readonly chemins: readonly (readonly Id[])[]; readonly parUnite: readonly CouvertureMetreClasse[];
      /** Objets non classés sans surface, comptés par motif ; absent quand il n'y en a pas. */
      readonly sansSurface?: readonly { readonly motif: MotifQuantiteClassee; readonly n: number }[] };
    readonly orphelins: readonly (readonly Id[])[];
    readonly geometrieNue: boolean;
  };
const ordre = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

/** Rapport pur, à partager entre écran, CSV et adaptateur serveur. */
export function calculerMetreClasse(m: Modele, portee: PorteeMetre, limite: number = BUDGET_METRE_CLASSE): RapportMetreClasse {
  const inv = inventorierOccurrencesMetrees(m, portee, limite);
  if (!inv.ok) return inv;
  const d = classementMetre(m);
  const categories = new Map(d.categories.map(c => [c.id, c]));
  const affectations = new Map(d.affectations.filter(a => !a.orpheline).map(a => [cleChemin(a.chemin), a.categorieId]));
  // La sélection filtre le rendu, pas les conflits du classement persistant.
  const global = portee.portee === "tout" ? inv : inventorierOccurrencesMetrees(m, { portee: "tout" }, limite);
  if (!global.ok) return global;
  const objets = new Map(inv.objets.map(o => [cleChemin(o.chemin), o]));
  const objetsGlobaux = portee.portee === "tout" ? objets : new Map(global.objets.map(o => [cleChemin(o.chemin), o]));
  const enConflit = new Set<string>();
  const sousUnClasse = new Set<string>();
  const contientClasse = new Set<string>();
  for (const [cle, o] of objetsGlobaux) {
    const classe = affectations.has(cle);
    for (let i = 1; i < o.chemin.length; i++) {
      const parent = cleChemin(o.chemin.slice(0, i));
      if (classe) contientClasse.add(parent);
      if (!objetsGlobaux.has(parent) || !affectations.has(parent)) continue;
      sousUnClasse.add(cle);
      if (classe) { enConflit.add(cle); enConflit.add(parent); }
    }
  }
  const cachees = entitesCachees(m);
  const parCategorie = new Map<Id, QuantiteMetreClasse[]>();
  const nonClasses: MesureOccurrenceClassee[] = [];
  for (const [cle, o] of objets) {
    const id = affectations.get(cle);
    const c = id ? categories.get(id) : undefined;
    if (!c) {
      // Ne pas compter en « non classés » la géométrie déjà mesurée par son parent classé.
      if (!sousUnClasse.has(cle)) nonClasses.push(o);
      continue;
    }
    const ligne = parCategorie.get(c.id) ?? [];
    ligne.push(quantite(o, c.unite, enConflit.has(cle)));
    parCategorie.set(c.id, ligne);
  }
  const parLot = new Map<string, { lot: string; lignes: LigneMetreClasse[] }>();
  const tries = [...d.categories].sort((a, b) =>
    ordre(normaliser(a.lot), normaliser(b.lot)) || ordre(normaliser(a.codeOuvrage), normaliser(b.codeOuvrage)));
  for (const categorie of tries) {
    const cle = normaliser(categorie.lot);
    const lot = parLot.get(cle) ?? { lot: categorie.lot.trim(), lignes: [] };
    const ligne = (parCategorie.get(categorie.id) ?? []).sort((a,b) => ordre(cleChemin(a.chemin), cleChemin(b.chemin)));
    lot.lignes.push({ categorie, objets: ligne, couverture: couverture(categorie.unite, ligne) });
    parLot.set(cle, lot);
  }
  const lots = [...parLot.values()].map(l => ({ ...l, sousTotaux: UNITES.flatMap(unite => {
    const lignes = l.lignes.filter(c => c.categorie.unite === unite);
    return lignes.length ? [couverture(unite, lignes.flatMap(c => c.objets))] : [];
  }) }));
  const NC = new Set(nonClasses.map(o => cleChemin(o.chemin)));
  const racinesNC = nonClasses.filter(o => !o.chemin.some((_id, i) => i > 0 && NC.has(cleChemin(o.chemin.slice(0, i)))));
  const parUnite = UNITES.flatMap(u => {
    const mesures = (u === "u" ? nonClasses : racinesNC).map(o => quantite(o, u, u !== "u" && contientClasse.has(cleChemin(o.chemin))));
    return mesures.some(o => o.quantite !== null) ? [couverture(u, mesures)] : [];
  });
  const parMotif = new Map<MotifQuantiteClassee, number>();
  for (const o of racinesNC) {
    if (o.nombreFaces === 0 || contientClasse.has(cleChemin(o.chemin))) continue;
    const { motif } = surfaceClassee(o);
    if (motif) parMotif.set(motif, (parMotif.get(motif) ?? 0) + 1);
  }
  const sansSurface = [...parMotif].map(([motif, n]) => ({ motif, n }));
  return {
    ok: true, lots, nonClasses: { chemins: nonClasses.map(o => o.chemin), parUnite, ...(sansSurface.length ? { sansSurface } : {}) },
    // Un objet d'une autre variante est classé, pas disparu.
    orphelins: portee.portee === "tout" ? d.affectations.filter(a => a.orpheline || (!objets.has(cleChemin(a.chemin)) && !cachees.has(a.chemin[0]!))).map(a => a.chemin) : [],
    geometrieNue: inv.geometrieNue,
  };
}

/**
 * Gestion des matières du modèle (famille F12 « Matières, textures », lot 1 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot1*.png`, validées par Roch le 29.11.2026, point 31).
 * Pur : ni React, ni DOM.
 *
 * - emploi de chaque matière : faces dont le recto ou le verso la porte, objets (groupes, composants) peints de
 *   l'extérieur ; une définition de composant est comptée une fois, quel que soit le nombre de ses occurrences ;
 * - recherche et tri des matières (par nom ou par emploi) ;
 * - modifier une matière (nom, couleur, hachure de coupe, opacité) : les faces la suivent, rien d'autre ne change ;
 * - remplacer une matière par une autre (ou la matière par défaut) dans toute la Planche ou dans la sélection : rectos,
 *   versos et objets ; un composant posé plusieurs fois est changé dans sa définition, donc partout (décision de Roch) ;
 *   la matière remplacée reste dans la liste ;
 * - supprimer une matière : ses faces et ses objets sont reportés sur la matière choisie (par défaut la matière par
 *   défaut), puis la matière est retirée ;
 * - éléments de la matière dans un contexte (faces et objets), pour « Sélectionner ses faces ».
 *
 * Chaque opération rend un nouveau modèle : un seul pas d'historique. Aucune matière n'est fournie par Fadi.
 */
import type { CoucheMur, Materiau } from "./annotations.js";
import { annotationsDe } from "./annotations.js";
import { isolerGroupesEdition, nombreInstances, type Contexte, type Face, type Id, type Modele, type Occurrence } from "./geometrie-libre.js";
import { filtrerEntitesSelectionnables } from "./outils/selection.js";
import { texteRecherche } from "./catalogue-outils.js";
import { cleImageTexture } from "./textures.js";
import { poserSurfaceMatiere, type SurfaceMatiere } from "./surface-matiere.js";

/** Longueur maximale d'un nom de matière (même borne que le protocole des extensions). */
export const NOM_MATIERE_MAX = 80;
export const OPACITE_MATIERE_MIN = 0.05;
const COULEUR = /^#[0-9a-fA-F]{6}$/;

export interface EmploiMatiere {
  /** Faces dont le recto ou le verso porte la matière (une face n'est comptée qu'une fois). */
  readonly faces: number;
  /** Objets (occurrences de groupes ou de composants) peints de l'extérieur avec la matière. */
  readonly objets: number;
  /** (F12, lot 1d) Couches de types de murs, et de murs sans type, qui portent la matière. */
  readonly couches: number;
}

/** (F12, lot 1d) Couches qui comptent : celles des types, et celles des murs sans type (un mur typé reprend son type). */
function couchesComptees(m: Modele): readonly CoucheMur[] {
  const a = m.annotations;
  return [...Object.values(a?.typesMurs ?? {}).flatMap((t) => t.couches), ...Object.values(a?.murs ?? {}).filter((w) => !w.type).flatMap((w) => w.couches ?? [])];
}

const contextes = (m: Modele): { readonly definition: Id | undefined; readonly c: Contexte }[] => [
  { definition: undefined, c: m.racine },
  ...Object.values(m.definitions).map((d) => ({ definition: d.id, c: d.contenu })),
];

/** Emploi de chaque matière du modèle ; la clé `""` compte les faces sans matière (matière par défaut). */
export function emploiMatieres(m: Modele): Readonly<Record<string, EmploiMatiere>> {
  const r: Record<string, { faces: number; objets: number; couches: number }> = {};
  const de = (id: string) => (Object.hasOwn(r, id) ? r[id]! : (r[id] = { faces: 0, objets: 0, couches: 0 }));
  for (const id of Object.keys(annotationsDe(m.annotations).materiaux)) de(id);
  de("");
  for (const { c } of contextes(m)) {
    for (const f of Object.values(c.faces)) {
      if (f.materiauRecto === undefined && f.materiauVerso === undefined) de("").faces++;
      if (f.materiauRecto !== undefined) de(f.materiauRecto).faces++;
      if (f.materiauVerso !== undefined && f.materiauVerso !== f.materiauRecto) de(f.materiauVerso).faces++;
    }
    for (const o of Object.values(c.occurrences)) if (o.materiau !== undefined) de(o.materiau).objets++;
  }
  for (const c of couchesComptees(m)) if (c.materiau !== undefined) de(c.materiau).couches++;
  return r;
}

export type TriMatieres = "nom" | "emploi";

/** Matières du modèle filtrées par la recherche (nom, sans accents ni casse) et triées ; à égalité, par nom. */
export function listerMatieres(m: Modele, recherche: string, tri: TriMatieres): readonly Materiau[] {
  const emploi = emploiMatieres(m);
  const q = texteRecherche(recherche);
  const total = (id: string) => (emploi[id]?.faces ?? 0) + (emploi[id]?.objets ?? 0);
  const parNom = (a: Materiau, b: Materiau) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }) || a.id.localeCompare(b.id);
  return Object.values(annotationsDe(m.annotations).materiaux)
    .filter((x) => q === "" || texteRecherche(x.nom).includes(q))
    .sort((a, b) => (tri === "emploi" ? total(b.id) - total(a.id) || parNom(a, b) : parNom(a, b)));
}

export type ErreurMatiere = "absente" | "nom" | "nom-pris" | "couleur" | "motif" | "opacite" | "surface" | "meme" | "report";

export interface ChampsMatiere {
  readonly nom: string;
  readonly couleur: string;
  /** Motif de hachure de coupe (`annotations.motifs`) ; `null` = aplat gris. */
  readonly motif: Id | null;
  /** Opacité de 0,05 à 1 ; 1 = opaque. */
  readonly opacite: number;
  /** (FAB-176) Rugosité et relief ; `null` les retire, absent = inchangés. */
  readonly surface?: SurfaceMatiere | null;
}

export type ResultatMatiere = { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurMatiere };

const avecMateriaux = (m: Modele, materiaux: Record<Id, Materiau>): Modele => ({ ...m, annotations: { ...annotationsDe(m.annotations), materiaux } });

/** Modifie nom, couleur, hachure de coupe et opacité d'une matière ; les faces et objets qui la portent la suivent. */
export function modifierMatiere(m: Modele, id: Id, v: ChampsMatiere): ResultatMatiere {
  const a = annotationsDe(m.annotations);
  const ancienne = a.materiaux[id];
  if (!ancienne) return { ok: false, erreur: "absente" };
  const nom = v.nom.trim();
  if (nom.length === 0 || nom.length > NOM_MATIERE_MAX) return { ok: false, erreur: "nom" };
  if (Object.values(a.materiaux).some((x) => x.id !== id && x.nom.trim().toLowerCase() === nom.toLowerCase())) return { ok: false, erreur: "nom-pris" };
  if (!COULEUR.test(v.couleur)) return { ok: false, erreur: "couleur" };
  if (v.motif !== null && !a.motifs?.[v.motif]) return { ok: false, erreur: "motif" };
  if (!(Number.isFinite(v.opacite) && v.opacite >= OPACITE_MATIERE_MIN && v.opacite <= 1)) return { ok: false, erreur: "opacite" };
  const { motif: _m, opacite: _o, ...reste } = ancienne;
  const nouvelle: Materiau = { ...reste, nom, couleur: v.couleur.toLowerCase(), ...(v.motif !== null ? { motif: v.motif } : {}), ...(v.opacite < 1 ? { opacite: v.opacite } : {}) };
  const modele = avecMateriaux(m, { ...a.materiaux, [id]: nouvelle });
  if (v.surface === undefined) return { ok: true, modele };
  const avecSurface = poserSurfaceMatiere(modele, id, v.surface);
  return avecSurface ? { ok: true, modele: avecSurface } : { ok: false, erreur: "surface" };
}

export interface BilanRemplacement {
  readonly rectos: number;
  readonly versos: number;
  readonly objets: number;
  /** (F12, lot 1d) Couches de types de murs et de murs sans type (remplacement sur toute la Planche seulement). */
  readonly couches: number;
  /** Définitions de composants touchées et posées plusieurs fois (elles changent partout). */
  readonly definitionsPartagees: number;
  /** Nombre total d'occurrences de ces définitions. */
  readonly occurrencesPartagees: number;
}

/** Portée d'un remplacement : toute la Planche, ou des éléments (faces, objets) d'un contexte. */
export type PorteeRemplacement = { readonly genre: "planche" } | { readonly genre: "selection"; readonly dans: Id | undefined; readonly chemin?: readonly Id[]; readonly ids: readonly Id[] };

function definitionDe(m: Modele, dans: Id | undefined): Id | undefined {
  if (dans === undefined) return undefined;
  for (const { c } of contextes(m)) {
    const o = c.occurrences[dans];
    if (o) return o.definition;
  }
  return undefined;
}

/** Calcule le remplacement sans l'écrire : nouveau modèle et bilan. `vers` null = matière par défaut. */
function calculerRemplacement(source: Modele, de: Id, vers: Id | null, portee: PorteeRemplacement): { readonly modele: Modele; readonly bilan: BilanRemplacement } {
  const ids = portee.genre === "selection" ? new Set(portee.ids) : null;
  const dans = portee.genre === "selection" ? portee.dans : undefined;
  const definition = definitionDe(source, dans);
  const c = dans === undefined ? source.racine : definition === undefined ? undefined : source.definitions[definition]?.contenu;
  const aRemplacer = ids ? (c ? elementsPortantMatiere(c, de).some((id) => ids.has(id)) : false) : true;
  // Pas de copie ni de changement d'identifiants pour une sélection qui ne porte pas la matière.
  const m = aRemplacer && dans !== undefined && portee.genre === "selection"
    ? isolerGroupesEdition(source, dans, portee.chemin) : source;
  const cible = ids ? { definition: definitionDe(m, dans), ids } : null;
  let rectos = 0;
  let versos = 0;
  let objets = 0;
  const touchees = new Set<Id>();
  const changer = (c: Contexte, definition: Id | undefined): Contexte => {
    if (!aRemplacer || (cible && cible.definition !== definition)) return c;
    const dedans = (id: Id) => !cible || cible.ids.has(id);
    let faces: Record<Id, Face> | null = null;
    let occs: Record<Id, Occurrence> | null = null;
    for (const f of Object.values(c.faces)) {
      if (!dedans(f.id)) continue;
      const r = f.materiauRecto === de;
      const v = f.materiauVerso === de;
      if (!r && !v) continue;
      if (r) rectos++;
      if (v) versos++;
      const { materiauRecto, materiauVerso, ...reste } = f;
      const recto = r ? vers : materiauRecto ?? null;
      const verso = v ? vers : materiauVerso ?? null;
      (faces ??= { ...c.faces })[f.id] = { ...reste, ...(recto ? { materiauRecto: recto } : {}), ...(verso ? { materiauVerso: verso } : {}) };
      if (definition !== undefined) touchees.add(definition);
    }
    for (const o of Object.values(c.occurrences)) {
      if (!dedans(o.id) || o.materiau !== de) continue;
      objets++;
      const { materiau: _ancien, ...reste } = o;
      (occs ??= { ...c.occurrences })[o.id] = vers ? { ...reste, materiau: vers } : reste;
      if (definition !== undefined) touchees.add(definition);
    }
    return faces || occs ? { ...c, ...(faces ? { faces } : {}), ...(occs ? { occurrences: occs } : {}) } : c;
  };
  const racine = changer(m.racine, undefined);
  let definitions = m.definitions;
  for (const d of Object.values(m.definitions)) {
    const contenu = changer(d.contenu, d.id);
    if (contenu !== d.contenu) definitions = { ...definitions, [d.id]: { ...d, contenu } };
  }
  let definitionsPartagees = 0;
  let occurrencesPartagees = 0;
  for (const d of touchees) {
    const n = nombreInstances(m, d);
    if (n > 1) {
      definitionsPartagees++;
      occurrencesPartagees += n;
    }
  }
  const modele0 = racine === m.racine && definitions === m.definitions ? m : { ...m, racine, definitions };
  // (F12, lot 1d) Sur toute la Planche, la matière des couches suit aussi : types de murs et murs (les groupes des
  // couches, peints de l'extérieur, sont des objets comptés plus haut ; la signature d'un mur ignore cette peinture).
  const r = portee.genre === "planche" ? remplacerDansCouches(modele0, de, vers) : { modele: modele0, couches: 0 };
  return { modele: r.modele, bilan: { rectos, versos, objets, couches: r.couches, definitionsPartagees, occurrencesPartagees } };
}

function remplacerDansCouches(m: Modele, de: Id, vers: Id | null): { readonly modele: Modele; readonly couches: number } {
  const couches = couchesComptees(m).filter((c) => c.materiau === de).length;
  const a = m.annotations;
  const porte = (l: readonly CoucheMur[] | undefined) => !!l?.some((c) => c.materiau === de);
  if (!a || (!Object.values(a.typesMurs ?? {}).some((t) => porte(t.couches)) && !Object.values(a.murs ?? {}).some((w) => porte(w.couches)))) return { modele: m, couches };
  const changer = (l: readonly CoucheMur[]): CoucheMur[] =>
    l.map((c) => {
      if (c.materiau !== de) return c;
      const { materiau: _ancienne, ...reste } = c;
      return vers ? { ...reste, materiau: vers } : reste;
    });
  const typesMurs = a.typesMurs && Object.fromEntries(Object.entries(a.typesMurs).map(([id, t]) => [id, porte(t.couches) ? { ...t, couches: changer(t.couches) } : t]));
  const murs = a.murs && Object.fromEntries(Object.entries(a.murs).map(([id, w]) => [id, porte(w.couches) ? { ...w, couches: changer(w.couches!) } : w]));
  return { modele: { ...m, annotations: { ...a, ...(typesMurs ? { typesMurs } : {}), ...(murs ? { murs } : {}) } }, couches };
}

/** Bilan d'un remplacement, montré avant de l'appliquer. */
export function bilanRemplacement(m: Modele, de: Id, portee: PorteeRemplacement = { genre: "planche" }): BilanRemplacement {
  return calculerRemplacement(m, de, null, portee).bilan;
}

/** Remplace la matière `de` par `vers` (null = matière par défaut) ; `de` reste dans la liste des matières. */
export function remplacerMatiere(m: Modele, de: Id, vers: Id | null, portee: PorteeRemplacement = { genre: "planche" }): (ResultatMatiere & { readonly ok: false }) | { readonly ok: true; readonly modele: Modele; readonly bilan: BilanRemplacement } {
  const a = annotationsDe(m.annotations);
  if (!a.materiaux[de] || (vers !== null && !a.materiaux[vers])) return { ok: false, erreur: "absente" };
  if (vers === de) return { ok: false, erreur: "meme" };
  return { ok: true, ...calculerRemplacement(m, de, vers, portee) };
}

/** Supprime une matière ; ses faces et ses objets passent à `report` (null = matière par défaut). Un seul pas. */
export function supprimerMatiere(m: Modele, id: Id, report: Id | null): ResultatMatiere {
  const a = annotationsDe(m.annotations);
  if (!a.materiaux[id]) return { ok: false, erreur: "absente" };
  if (report === id || (report !== null && !a.materiaux[report])) return { ok: false, erreur: "report" };
  const { modele } = calculerRemplacement(m, id, report, { genre: "planche" });
  const { [id]: _retiree, ...materiaux } = annotationsDe(modele.annotations).materiaux;
  const sans = avecMateriaux(modele, materiaux);
  // (F12, lot 5a) L'image d'une texture que plus aucune matière n'emploie quitte la Planche.
  const textures = sans.annotations?.textures;
  if (!textures || !_retiree?.texture) return { ok: true, modele: sans };
  const employees = new Set(Object.values(materiaux).flatMap((x) => (x.texture ? [cleImageTexture(x.texture.empreinte)] : [])));
  const gardees = Object.fromEntries(Object.entries(textures).filter(([k]) => employees.has(k)));
  const { textures: _t, ...reste } = sans.annotations!;
  return { ok: true, modele: { ...sans, annotations: Object.keys(gardees).length ? { ...reste, textures: gardees } : reste } };
}

/** Candidats de matière avant de limiter la sélection à la géométrie visible et sélectionnable. */
function elementsPortantMatiere(c: Contexte, id: Id): Id[] {
  return [
    ...Object.values(c.faces).filter((f) => f.materiauRecto === id || f.materiauVerso === id).map((f) => f.id),
    ...Object.values(c.occurrences).filter((o) => o.materiau === id).map((o) => o.id),
  ];
}

/** Faces (recto ou verso) et objets sélectionnables du contexte `dans` qui portent la matière. */
export function elementsDeMatiere(m: Modele, id: Id, dans?: Id): readonly Id[] {
  const definition = definitionDe(m, dans);
  const c = dans === undefined ? m.racine : definition === undefined ? undefined : m.definitions[definition]?.contenu;
  return c ? filtrerEntitesSelectionnables(m, elementsPortantMatiere(c, id), dans) : [];
}

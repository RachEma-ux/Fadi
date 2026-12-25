/**
 * Types de murs en couches de la Planche (cas 4 du catalogue des extensions, suite du lot C1, point 2 : D4-F5-004,
 * D4-F5-123, D4-R-001 ; maquettes `cas-4/maquettes/c1-suite-2a-types-murs.png` et `c1-suite-2b-remplacer-type.png`).
 * Pur : ni React, ni DOM.
 *
 * Un type (`annotations.typesMurs`, préfixe « y ») est un nom et des couches de gauche à droite (sens du tracé) ; son
 * épaisseur est la somme des couches, jamais saisie. Aucun type n'est fourni par Fadi : chacun est saisi, ou repris d'un
 * mur posé. Un mur porte son type (`Mur.type`) et en reprend les couches :
 * - changer les couches d'un type reconstruit tous les murs du type en un pas ; chacun garde son axe et son côté de
 *   référence ; un mur modifié à la main n'est pas reconstruit, il est rendu dans la liste `nonReconstruits` ;
 * - remplacer le type d'un ou plusieurs murs garde axe, côté de référence, baies, niveau et repère ; les raccords sont
 *   recalculés ; tout ou rien : un mur qui ne peut pas être reconstruit refuse le remplacement entier ;
 * - un type utilisé par un mur ne se supprime pas.
 */
import type { CoucheMur, Mur } from "./annotations.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";
import { COUCHES_MUR_MAX, couchesValides, modifierCouchesMur, mursDuModele, murIntact, verrouMur } from "./murs.js";

export interface TypeMur {
  readonly id: Id;
  readonly nom: string;
  /** Couches de gauche à droite (1 à 12) ; l'épaisseur du type est leur somme. */
  readonly couches: readonly CoucheMur[];
}

/** Longueur maximale d'un nom de type (tient dans une ligne du panneau). */
export const NOM_TYPE_MUR_MAX = 60;

export type ErreurTypeMur = "nom" | "nom-pris" | "couches" | "absent" | "utilise" | "mur-absent" | "modifie" | "mur-verrouille" | "percement";
export type ResultatTypeMur = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurTypeMur; readonly murs?: readonly Id[] };

const arrondi = (v: number): number => Math.round(v * 1e9) / 1e9;
export const epaisseurType = (t: Pick<TypeMur, "couches">): number => arrondi(t.couches.reduce((s, c) => s + c.epaisseur, 0));

/** Type reçu (document, delta) : jamais cru sur parole. */
export function estTypeMur(id: Id, v: unknown): v is TypeMur {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const t = v as Record<string, unknown>;
  return (
    t["id"] === id &&
    typeof t["nom"] === "string" &&
    t["nom"].trim() !== "" &&
    t["nom"].length <= NOM_TYPE_MUR_MAX &&
    Array.isArray(t["couches"]) &&
    t["couches"].every((c: unknown) => typeof c === "object" && c !== null && !Array.isArray(c) && Object.keys(c).every((k) => k === "nom" || k === "epaisseur" || k === "materiau")) &&
    couchesValides(t["couches"] as CoucheMur[], epaisseurType({ couches: t["couches"] as CoucheMur[] }))
  );
}

/** Couche copiée champ à champ (la matière, facultative, seulement si elle est donnée : F12, lot 1d). */
export const copieCouche = (c: CoucheMur): CoucheMur => ({ nom: c.nom, epaisseur: c.epaisseur, ...(c.materiau ? { materiau: c.materiau } : {}) });

/** Types de la Planche, par nom. */
export function typesMursTries(m: Modele): TypeMur[] {
  return Object.values(m.annotations?.typesMurs ?? {}).sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

/** Murs (posés) d'un type. */
export function mursDuType(m: Modele, type: Id): Mur[] {
  return mursDuModele(m).filter((w) => w.type === type);
}

function controler(m: Modele, nom: string, couches: readonly CoucheMur[], sauf?: Id): ErreurTypeMur | null {
  const n = nom.trim();
  if (n === "" || n.length > NOM_TYPE_MUR_MAX) return "nom";
  if (typesMursTries(m).some((t) => t.id !== sauf && t.nom.trim().toLocaleLowerCase("fr") === n.toLocaleLowerCase("fr"))) return "nom-pris";
  if (couches.length < 1 || couches.length > COUCHES_MUR_MAX || !couchesValides(couches, epaisseurType({ couches }))) return "couches";
  return null;
}

/** Crée un type (un pas d'historique à l'appelant). */
export function creerTypeMur(m: Modele, nom: string, couches: readonly CoucheMur[]): ResultatTypeMur {
  const e = controler(m, nom, couches);
  if (e) return { ok: false, erreur: e };
  let id = "";
  const modele = modifierAnnotations(m, (a, nouvelId) => {
    id = nouvelId("y");
    a.typesMurs[id] = { id, nom: nom.trim(), couches: couches.map((c) => copieCouche(c)) };
  }).modele;
  return { ok: true, modele, id };
}

/** Couches d'un mur posé : les siennes, sinon une seule couche sans nom de son épaisseur. */
export function couchesDuMur(w: Pick<Mur, "couches" | "epaisseur">): CoucheMur[] {
  return w.couches?.length ? w.couches.map((c) => ({ ...c })) : [{ nom: null, epaisseur: w.epaisseur }];
}

/**
 * Crée un type depuis un mur posé et l'y rattache, en un pas. Couches : celles du mur, ou celles saisies dans l'éditeur
 * (reprises du mur puis changées) ; changées, le mur est reconstruit avec elles (refusé s'il a été modifié à la main).
 */
export function typeDepuisMur(m: Modele, murId: Id, nom: string, couches?: readonly CoucheMur[]): ResultatTypeMur {
  const w = m.annotations?.murs?.[murId];
  if (!w || !m.racine.occurrences[w.occurrence]) return { ok: false, erreur: "mur-absent" };
  if (verrouMur(m, w)) return { ok: false, erreur: "mur-verrouille", murs: [murId] };
  const voulues = couches ?? couchesDuMur(w);
  const r = creerTypeMur(m, nom, voulues);
  if (!r.ok) return r;
  if (JSON.stringify(voulues.map((c) => copieCouche(c))) !== JSON.stringify(couchesDuMur(w))) {
    const a = appliquerAuMur(r.modele, murId, r.modele.annotations!.typesMurs![r.id]!);
    return a.ok ? { ok: true, modele: a.modele, id: r.id } : { ok: false, erreur: a.erreur, murs: [murId] };
  }
  const modele = modifierAnnotations(r.modele, (a) => {
    a.murs[murId] = { ...a.murs[murId]!, type: r.id };
  }).modele;
  return { ok: true, modele, id: r.id };
}

/** Duplique un type sous un nom libre (« … (copie) », « … (copie 2) »…). */
export function dupliquerTypeMur(m: Modele, id: Id): ResultatTypeMur {
  const t = m.annotations?.typesMurs?.[id];
  if (!t) return { ok: false, erreur: "absent" };
  const pris = new Set(typesMursTries(m).map((x) => x.nom.toLocaleLowerCase("fr")));
  let nom = `${t.nom} (copie)`;
  for (let k = 2; pris.has(nom.toLocaleLowerCase("fr")); k++) nom = `${t.nom} (copie ${k})`;
  return creerTypeMur(m, nom.slice(0, NOM_TYPE_MUR_MAX), t.couches);
}

/** Supprime un type qu'aucun mur n'utilise. */
export function supprimerTypeMur(m: Modele, id: Id): ResultatTypeMur {
  if (!m.annotations?.typesMurs?.[id]) return { ok: false, erreur: "absent" };
  const murs = mursDuType(m, id);
  if (murs.length) return { ok: false, erreur: "utilise", murs: murs.map((w) => w.id) };
  const modele = modifierAnnotations(m, (a) => {
    delete a.typesMurs[id];
  }).modele;
  return { ok: true, modele, id };
}

/** Pose les couches d'un type sur un mur et le rattache au type (mur et voisins reconstruits). */
function appliquerAuMur(m: Modele, murId: Id, t: TypeMur): { ok: true; modele: Modele } | { ok: false; erreur: ErreurTypeMur } {
  const r = modifierCouchesMur(m, murId, t.couches);
  if (!r.ok) return { ok: false, erreur: r.erreur === "modifie" || r.erreur === "mur-verrouille" ? r.erreur : r.erreur === "absent" ? "mur-absent" : r.erreur === "percement" ? "percement" : "couches" };
  const modele = modifierAnnotations(r.modele, (a) => {
    a.murs[murId] = { ...a.murs[murId]!, type: t.id };
  }).modele;
  return { ok: true, modele };
}

/**
 * Change le nom et / ou les couches d'un type ; des couches changées reconstruisent tous les murs intacts du type, en un
 * pas. Les murs verrouillés ou modifiés à la main gardent leurs anciennes couches et sont rendus dans `nonReconstruits`.
 */
export function modifierTypeMur(m: Modele, id: Id, changement: { readonly nom?: string; readonly couches?: readonly CoucheMur[] }): (ResultatTypeMur & { readonly ok: true; readonly nonReconstruits: readonly Id[]; readonly reconstruits: readonly Id[] }) | (ResultatTypeMur & { readonly ok: false }) {
  const t = m.annotations?.typesMurs?.[id];
  if (!t) return { ok: false, erreur: "absent" };
  const suite: TypeMur = { id, nom: (changement.nom ?? t.nom).trim(), couches: (changement.couches ?? t.couches).map((c) => copieCouche(c)) };
  const e = controler(m, suite.nom, suite.couches, id);
  if (e) return { ok: false, erreur: e };
  let modele = modifierAnnotations(m, (a) => {
    a.typesMurs[id] = suite;
  }).modele;
  const memesCouches = JSON.stringify(suite.couches) === JSON.stringify(t.couches);
  const reconstruits: Id[] = [];
  const nonReconstruits: Id[] = [];
  if (!memesCouches) {
    // Un mur reconstruit régénère ses voisins (nouvelle occurrence, nouvelle signature) : « modifié à la main » se juge sur
    // l'état d'avant le geste, et chaque mur est relu dans le modèle courant avant d'être reconstruit.
    const modifies = new Set(mursDuType(m, id).filter((w) => verrouMur(m, w) !== null || !murIntact(m, w)).map((w) => w.id));
    for (const murId of mursDuType(m, id).map((w) => w.id)) {
      const w = modele.annotations?.murs?.[murId];
      if (!w || modifies.has(murId) || !murIntact(modele, w)) {
        nonReconstruits.push(murId);
        continue;
      }
      const r = appliquerAuMur(modele, w.id, suite);
      if (r.ok) {
        modele = r.modele;
        reconstruits.push(w.id);
      } else nonReconstruits.push(w.id);
    }
  }
  return { ok: true, modele, id, reconstruits, nonReconstruits };
}

/**
 * Remplace le type d'un ou plusieurs murs (un pas) : axe, côté de référence, baies, niveau et repère gardés, raccords
 * recalculés. Tout ou rien : le premier mur qui ne peut pas être reconstruit refuse le tout (`murs` : le mur en cause).
 */
export function remplacerTypeMurs(m: Modele, murs: readonly Id[], type: Id): ResultatTypeMur {
  const t = m.annotations?.typesMurs?.[type];
  if (!t) return { ok: false, erreur: "absent" };
  if (!murs.length) return { ok: false, erreur: "mur-absent" };
  let modele = m;
  for (const id of murs) {
    const r = appliquerAuMur(modele, id, t);
    if (!r.ok) return { ok: false, erreur: r.erreur, murs: [id] };
    modele = r.modele;
  }
  return { ok: true, modele, id: type };
}

/** Le mur a-t-il encore les couches de son type ? (`null` : sans type, ou type absent). */
export function murConformeAuType(m: Modele, w: Mur): boolean | null {
  const t = w.type ? m.annotations?.typesMurs?.[w.type] : undefined;
  if (!t) return null;
  return JSON.stringify(couchesDuMur(w)) === JSON.stringify(t.couches.map((c) => copieCouche(c)));
}

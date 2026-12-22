import { candidatGlobalIdStep, enumDe, lireStep, refDe, refsDe, texteDe, type EntiteIfcStep, type FichierStep } from "./ifc-step.js";
import { sha256Hex } from "./empreinte.js";
import { composer, identifierOccurrencesIfc, inverserMatrice, type Id, type IdentiteIfc, type Matrice4, type Modele } from "./geometrie-libre.js";

/** Identités STEP conservées par valeur. Aucun numéro de ligne ne traverse un export. */
export interface LienBaieIfc {
  readonly ouverture: string;
  readonly remplissage: string;
  readonly percement: string;
  readonly mur: string;
}
export interface BaieLueIfc {
  readonly globalId: string;
  readonly classe: "IfcDoor" | "IfcWindow";
  readonly niveau: string | null;
  readonly altitude: number | null;
  readonly largeur: number | null;
  readonly hauteur: number | null;
  readonly lien: LienBaieIfc | null;
  readonly motif: string | null;
}

/** Pose de la baie et de son mur au moment de l'import : le lien et les cotes ne valent que pour elle. */
export interface PoseBaieIfc {
  readonly transformation: Matrice4;
  readonly empreinte: string;
  /** Position de la baie dans le repère du mur, et géométrie du mur ; null si l'hôte n'est pas importé. */
  readonly mur: { readonly relation: Matrice4; readonly empreinte: string } | null;
}
export interface BaiePoseeIfc extends BaieLueIfc {
  readonly pose?: PoseBaieIfc;
}
export interface PerteBaieIfc {
  readonly baie: string;
  readonly motif: "lien-non-concordant" | "position-modifiee" | "mur-modifie" | "dimensions-modifiees" | "identite-reservee" | "produit-non-ecrit";
}

const guid = (v: unknown): v is string => typeof v === "string" && /^[0-3][0-9A-Za-z_$]{21}$/.test(v);
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Seules les unités SI explicitement rattachées au projet font foi. */
export function echelleDeclaree(entites: EntiteIfcStep[], f: FichierStep): number | null {
  const projets = entites.filter(e => e.type === "IFCPROJECT");
  if (projets.length !== 1) return null;
  const unite = f.entites.get(refDe(projets[0]?.args[8]) ?? -1);
  if (unite?.type !== "IFCUNITASSIGNMENT") return null;
  const longueurs = refsDe(unite.args[0]).map(i => f.entites.get(i)).filter(u => enumDe(u?.args[1]) === "LENGTHUNIT");
  const u = longueurs[0];
  if (longueurs.length !== 1 || u?.type !== "IFCSIUNIT" || enumDe(u.args[3]) !== "METRE") return null;
  if (u.args[2] === null) return 1;
  return new Map([["MILLI", 0.001], ["CENTI", 0.01], ["DECI", 0.1]]).get(enumDe(u.args[2]) ?? "") ?? null;
}

export function releverBaiesIfc(f: FichierStep): Map<number, BaieLueIfc> {
  const resultat = new Map<number, BaieLueIfc>();
  const entites = [...f.entites.values()];
  const baies = entites.filter(e => e.type === "IFCDOOR" || e.type === "IFCWINDOW");
  if (!baies.length) return resultat;
  const facteur = echelleDeclaree(entites, f);
  const gids = new Set<string>();
  const doubles = new Set(f.ambiguites?.globalIds);
  const niveaux = new Map<number, EntiteIfcStep>();
  const remplissages = new Map<number, EntiteIfcStep>();
  const ouvertures = new Map<number, EntiteIfcStep>();
  const percements = new Map<number, EntiteIfcStep>();
  const ambigus = new Set<number>();
  function indexer(index: Map<number, EntiteIfcStep>, id: number | null, r: EntiteIfcStep) {
    if (id === null) return;
    if (index.has(id)) ambigus.add(id);
    index.set(id, r);
  }
  for (const e of entites) {
    const g = candidatGlobalIdStep(e);
    if (g && gids.has(g)) doubles.add(g);
    if (g) gids.add(g);
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      for (const id of refsDe(e.args[4])) indexer(niveaux, id, e);
    } else if (e.type === "IFCRELFILLSELEMENT") {
      indexer(remplissages, refDe(e.args[5]), e);
      indexer(ouvertures, refDe(e.args[4]), e);
    } else if (e.type === "IFCRELVOIDSELEMENT") indexer(percements, refDe(e.args[5]), e);
  }
  const cible = (r: EntiteIfcStep | undefined, i: number) => f.entites.get(refDe(r?.args[i]) ?? -1);
  const identite = (e?: EntiteIfcStep) => {
    const g = texteDe(e?.args[0]);
    return guid(g) && !doubles.has(g) ? g : null;
  };
  const mesure = (x: unknown) => facteur && positive(x) && positive(x * facteur) ? x * facteur : null;
  for (const b of baies) {
    const r = remplissages.get(b.id);
    const o = cible(r, 4);
    const v = o && percements.get(o.id);
    const m = cible(v, 4);
    const n = cible(niveaux.get(b.id), 5);
    const z = n?.args[9];
    const altitude = facteur && typeof z === "number" && Number.isFinite(z * facteur) ? z * facteur : null;
    const niveau = n?.type === "IFCBUILDINGSTOREY" ? identite(n) : null;
    const ouverture = identite(o), remplissage = identite(r), percement = identite(v), mur = identite(m);
    let motif: string | null = null;
    if (f.definitionsRepetees?.size || [b, o, m].some(e => e && ambigus.has(e.id))) motif = "lien-ambigu";
    else if (!identite(b)) motif = "identite-baie-invalide";
    else if (!remplissage || !ouverture || o?.type !== "IFCOPENINGELEMENT") motif = "ouverture-non-attestee";
    else if (!percement || !mur || !m || !["IFCWALL", "IFCWALLSTANDARDCASE"].includes(m.type)) motif = "mur-non-atteste";
    else if (!niveau || altitude === null || cible(niveaux.get(m.id), 5) !== n) motif = "niveau-non-concordant";
    resultat.set(b.id, {
      globalId: texteDe(b.args[0]) ?? "", classe: b.type === "IFCDOOR" ? "IfcDoor" : "IfcWindow",
      niveau, altitude, hauteur: mesure(b.args[8]), largeur: mesure(b.args[9]), motif,
      lien: !motif && ouverture && remplissage && percement && mur ? { ouverture, remplissage, percement, mur } : null,
    });
  }
  return resultat;
}

/** Comparaison indépendante du fichier réémis avec le relevé source. */
export function qualifierBaiesIfc(contenu: string, attendues: readonly BaieLueIfc[]) {
  const lues = [...releverBaiesIfc(lireStep(contenu)).values()];
  const ids = new Set<string>();
  const doubles = new Set<string>();
  for (const b of attendues) {
    if (ids.has(b.globalId)) doubles.add(b.globalId);
    ids.add(b.globalId);
  }
  const parId = new Map<string, BaieLueIfc>();
  const surplus: BaieLueIfc[] = [];
  for (const b of lues) {
    if (parId.has(b.globalId)) doubles.add(b.globalId);
    if (!ids.has(b.globalId) || parId.has(b.globalId)) surplus.push(b);
    parId.set(b.globalId, b);
  }
  const lignes = attendues.map(source => {
    const b = parId.get(source.globalId);
    const a = source.lien, l = b?.lien;
    let motif = source.motif;
    if (!b) motif = "baie-absente";
    else if (doubles.has(source.globalId)) motif = "baie-dupliquee";
    else if (b.motif) motif = b.motif;
    else if (source.classe !== b.classe) motif = "classe-discordante";
    else if (!a || !l || a.mur !== l.mur || a.ouverture !== l.ouverture || a.remplissage !== l.remplissage
      || a.percement !== l.percement) motif = "hote-discordant";
    else if (b.altitude !== source.altitude || b.niveau !== source.niveau) motif = "niveau-discordant";
    return { globalId: source.globalId, classe: source.classe, motif,
      largeur: !motif && b?.largeur === source.largeur ? source.largeur : null,
      hauteur: !motif && b?.hauteur === source.hauteur ? source.hauteur : null };
  });
  return { lignes, surplus };
}

/** Géométrie propre d'une définition (points, nombre de faces, contenu imbriqué), sans matière, nom ni verrou. */
function empreinteGeometrie(m: Modele, definition: Id, profondeur = 0): string | null {
  const c = m.definitions[definition]?.contenu;
  if (!c || profondeur > 32) return null;
  const points = Object.values(c.sommets).map(({ position: p }) => `${p.x},${p.y},${p.z}`).sort();
  const enfants: string[] = [];
  for (const o of Object.values(c.occurrences)) {
    const e = empreinteGeometrie(m, o.definition, profondeur + 1);
    if (e === null) return null;
    enfants.push(`${o.transformation.join(",")}:${e}`);
  }
  return sha256Hex(JSON.stringify([points, Object.keys(c.faces).length, enfants.sort()]));
}
/** Contour écrit à partir du même sommet quel que soit son point de départ ; son sens, lui, compte. */
function contourCanonique(points: readonly string[]): string {
  let premier: string | null = null;
  for (let i = 0; i < points.length; i++) {
    if (points.some((p) => p < points[i]!)) continue;
    const tourne = [...points.slice(i), ...points.slice(0, i)].join(";");
    if (premier === null || tourne < premier) premier = tourne;
  }
  return premier ?? "";
}

/**
 * Forme d'une définition : contours et trous de chaque face, arêtes et contenu imbriqué, par leurs points. Deux découpages
 * différents des mêmes points n'ont pas la même empreinte ; les identifiants internes n'y entrent pas. Rend `null` si un
 * contour cite un sommet absent.
 */
function empreinteTopologique(m: Modele, definition: Id, profondeur = 0): string | null {
  const c = m.definitions[definition]?.contenu;
  if (!c || profondeur > 32) return null;
  let complete = true;
  const point = (id: Id) => {
    const p = c.sommets[id]?.position;
    if (!p) complete = false;
    return p ? `${p.x},${p.y},${p.z}` : "";
  };
  const contour = (ids: readonly Id[]) => contourCanonique(ids.map(point));
  const points = Object.keys(c.sommets).map(point).sort();
  const faces = Object.values(c.faces).map((f) => [contour(f.exterieur), ...f.trous.map(contour).sort()].join("|")).sort();
  const aretes = Object.values(c.aretes).map((a) => [point(a.a), point(a.b)].sort().join(";")).sort();
  const enfants: string[] = [];
  for (const o of Object.values(c.occurrences)) {
    const e = empreinteTopologique(m, o.definition, profondeur + 1);
    if (e === null) return null;
    enfants.push(`${o.transformation.join(",")}:${e}`);
  }
  return complete ? sha256Hex(JSON.stringify([points, faces, aretes, enfants.sort()])) : null;
}

const memoriser = (calculer: (definition: Id) => string | null) => {
  const connues = new Map<Id, string | null>();
  return (definition: Id): string | null => {
    let e = connues.get(definition);
    if (e === undefined) connues.set(definition, e = calculer(definition));
    return e;
  };
};
/** Empreintes mémorisées par définition, le temps d'un import ou d'un export (un mur porte plusieurs baies). */
export const empreintesDe = (m: Modele) => memoriser((definition) => empreinteGeometrie(m, definition));
/** Même mémoire pour l'empreinte qui suit aussi le découpage des faces. */
export const empreintesTopologiquesDe = (m: Modele) => memoriser((definition) => empreinteTopologique(m, definition));
export const estMatrice = (v: unknown): v is Matrice4 => Array.isArray(v) && v.length === 16 && v.every(Number.isFinite);
/** Tolérance de recomposition des matrices (m, ou sans unité pour la partie linéaire) : bruit flottant seulement. */
const TOLERANCE = 1e-6;
export const memeMatrice = (a: Matrice4 | null, b: unknown) => !!a && estMatrice(b) && a.every((x, i) => Math.abs(x - b[i]!) <= TOLERANCE);
const relationAuMur = (mur: Matrice4, baie: Matrice4) => {
  const inverse = inverserMatrice(mur);
  return inverse && composer(inverse, baie);
};
/** Déplacement, rotation ou miroir depuis l'import : les longueurs sont conservées. */
export function longueursConservees(avant: Matrice4, apres: Matrice4): boolean {
  const inverse = inverserMatrice(avant);
  if (!inverse) return false;
  const d = composer(apres, inverse);
  for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) {
    const produit = d[i]! * d[j]! + d[4 + i]! * d[4 + j]! + d[8 + i]! * d[8 + j]!;
    if (Math.abs(produit - (i === j ? 1 : 0)) > TOLERANCE) return false;
  }
  return true;
}

/** À l'import : note la pose qui rend valables le lien et les cotes lus. Rien n'est noté pour une baie sans lien. */
export function scellerBaies(m: Modele, poses: readonly Id[]): Modele {
  const parGuid = new Map<string, Id>();
  for (const id of poses) {
    const g = m.racine.occurrences[id]?.ifc?.globalId;
    if (g) parGuid.set(g, id);
  }
  const identites: Record<Id, IdentiteIfc> = {};
  const empreinteDe = empreintesDe(m);
  for (const id of poses) {
    const o = m.racine.occurrences[id];
    const baie = o?.ifc?.baie;
    if (!o?.ifc || !baie?.lien) continue;
    const empreinte = empreinteDe(o.definition);
    if (empreinte === null) continue;
    const hote = m.racine.occurrences[parGuid.get(baie.lien.mur) ?? ""];
    const relation = hote && relationAuMur(hote.transformation, o.transformation);
    const empreinteMur = hote ? empreinteDe(hote.definition) : null;
    identites[id] = { ...o.ifc, baie: { ...baie, pose: { transformation: o.transformation, empreinte,
      mur: relation && empreinteMur ? { relation, empreinte: empreinteMur } : null } } };
  }
  return Object.keys(identites).length ? identifierOccurrencesIfc(m, identites).modele : m;
}

export interface BaieAReemettre {
  readonly baie: BaiePoseeIfc;
  /** Mur hôte encore attesté ; null si le lien ne vaut plus. */
  readonly hote: Id | null;
  /** Largeur et hauteur encore attestées. */
  readonly cotes: boolean;
}

/**
 * Ce qui reste attesté d'une baie importée. Le lien exige un hôte unique, encore présent, à l'étage de la baie, et une
 * position relative et une géométrie inchangées ; les cotes, une géométrie inchangée et une pose qui garde les
 * longueurs. Rien n'est recalculé : ce qui ne vaut plus n'est pas réécrit et figure dans `pertes`.
 */
export function baiesAReemettre(m: Modele, classes: (id: string) => { classe: string }) {
  const baies = new Map<Id, BaieAReemettre>();
  const pertes: PerteBaieIfc[] = [];
  const empreinteDe = empreintesDe(m);
  const occurrences = Object.values(m.racine.occurrences);
  const ids = new Map<string, string>();
  const doubles = new Set<string>();
  const relations = new Set<string>();
  for (const o of occurrences) {
    const lien = o.ifc?.baie?.lien;
    if (lien) for (const id of [lien.ouverture, lien.remplissage, lien.percement]) {
      if (relations.has(id)) doubles.add(id);
      relations.add(id);
    }
    if (!o.ifc) continue;
    const g = o.ifc.globalId;
    if (ids.has(g)) doubles.add(g);
    ids.set(g, o.id);
  }
  for (const o of occurrences) {
    const b = o.ifc?.baie;
    if (!b?.lien) continue;
    const perdre = (motif: PerteBaieIfc["motif"]) => pertes.push({ baie: o.ifc!.globalId, motif });
    if (b.motif !== null || !guid(b.globalId) || b.globalId !== o.ifc?.globalId || classes(o.id).classe !== b.classe
      || !["IfcDoor", "IfcWindow"].includes(b.classe) || doubles.has(b.globalId)) {
      perdre("lien-non-concordant");
      continue;
    }
    const pose = b.pose;
    const intacte = !!pose && empreinteDe(o.definition) === pose.empreinte;
    const cotes = intacte && estMatrice(pose.transformation) && longueursConservees(pose.transformation, o.transformation);
    if (!cotes) perdre("dimensions-modifiees");
    const { mur, ouverture, remplissage, percement } = b.lien;
    const idHote = ids.get(mur);
    const hote = idHote ? m.racine.occurrences[idHote] : undefined;
    const liens = [ouverture, remplissage, percement];
    let motif: PerteBaieIfc["motif"] | null = null;
    if (!hote || doubles.has(mur) || classes(hote.id).classe !== "IfcWall" || !o.niveau
      || hote.niveau !== o.niveau || m.annotations?.niveaux?.[o.niveau]?.altitude !== b.altitude
      || new Set(liens).size !== 3 || liens.some(g => !guid(g) || ids.has(g) || doubles.has(g))) motif = "lien-non-concordant";
    else if (!pose?.mur || empreinteDe(hote.definition) !== pose.mur.empreinte) motif = "mur-modifie";
    else if (!intacte || !memeMatrice(relationAuMur(hote.transformation, o.transformation), pose.mur.relation)) motif = "position-modifiee";
    if (motif) perdre(motif);
    if (cotes || !motif) baies.set(o.id, { baie: b, hote: motif ? null : hote!.id, cotes });
  }
  return { baies, pertes };
}

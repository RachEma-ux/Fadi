/**
 * F08.10 · Assemblages bois de la Planche : tenon-mortaise, mi-bois, tourillons, queue d'aronde.
 *
 * L'assemblage est enregistré dans la définition de chacune de ses deux pièces (`donnees["bois-assemblages"]`), en
 * coordonnées locales. La géométrie est toujours recalculée : boîte d'origine depuis les cotes de la pièce, perçages de
 * quincaillerie rejoués, puis usinages par le moteur booléen injecté. Un assemblage peut donc être modifié ou retiré.
 * Une pièce retouchée à la main ne correspond plus à ce recalcul : elle est refusée, jamais écrasée.
 */
import {
  type Contexte, type Definition, type Id, type Matrice4, type Modele, type Occurrence, IDENTITE, appliquer, composer, contexte, creerGroupeDepuisFaces, facesDeBase,
  inverserMatrice, nombreInstances, nombreOccurrences, poserContenuAssemble, rendreUnique,
} from "./geometrie-libre.js";
import { type AjoutDebitBois, type BoiteBois, type CalculAssemblageBois, type MotifAssemblageBois, type ParametresAssemblageBois, type RefusAssemblageBois, type TypeAssemblageBois, type PartAssemblageBois, type UsinageBois, CLE_ASSEMBLAGES_BOIS, FORMAT_ASSEMBLAGES_BOIS, TOL_CONTACT, calculerAssemblageBois, champsRequis, partsAssemblages } from "./assemblages-bois-calcul.js";
import { type Maillage, facesDuMaillage, maillageDuSolide, volumeDuMaillage } from "./maillage.js";
import type { AdaptateurBooleens } from "./outils/machine.js";
import { analyserBoite } from "./panneaux-bois.js";
import { creuserPercages } from "./quincaillerie-percages-natif.js";
import type { MontageBois } from "./quincaillerie-percages-bois.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

/** Messages des refus (l'interface traduit par la clé `planche.assemblageBois.erreur.<motif>`). */
export const MOTIFS_ASSEMBLAGE_BOIS: Readonly<Record<MotifAssemblageBois, string>> = {
  moteur: "Le moteur de calcul des volumes n'est pas chargé. Réessayez dans un instant.",
  selection: "Choisissez deux pièces de bois : des profilés ou des panneaux.",
  "meme-piece": "Choisissez deux pièces différentes.",
  verrouille: "Une des pièces est verrouillée. Déverrouillez-la d'abord.",
  echelle: "Une des pièces est mise à l'échelle : ses cotes ne sont plus celles de sa géométrie.",
  recoupee: "Une des pièces a déjà été coupée par un profil : elle ne peut pas être recalculée.",
  section: "Une des pièces n'a pas une section rectangulaire pleine et des bouts droits.",
  geometrie: "La géométrie d'une des pièces a été modifiée à la main : elle ne peut pas être recalculée.",
  valeurs: "Saisissez toutes les cotes et tous les jeux.",
  contact: "Le bout de la première pièce ne touche aucune face de la seconde. Inversez les pièces ou mettez-les en contact.",
  croisement: "Les deux pièces ne se croisent pas.",
  emboites: "Une des pièces est entièrement dans l'épaisseur de l'autre : inversez les pièces ou décalez-les.",
  paire: "Choisissez deux profilés ou deux panneaux.",
  "hors-piece": "L'usinage sort de la seconde pièce. Réduisez les cotes, le jeu ou le décalage.",
  tenon: "Le tenon sort de la section de sa pièce. Réduisez l'épaisseur, la largeur ou le décalage.",
  fond: "L'usinage perce la pièce avec son jeu en fond. Réduisez la profondeur ou le jeu.",
  profondeur: "L'entaille coupe toute la hauteur d'une des pièces. Réduisez la profondeur.",
  chevauche: "L'usinage touche un perçage ou un autre assemblage de la même pièce.",
  inconnu: "Cet assemblage n'existe plus.",
  entraxe: "Les tourillons se touchent : l'entraxe doit dépasser le diamètre.",
  partage: "La profondeur dans la première pièce doit être plus petite que la longueur du tourillon.",
  panneaux: "La queue d'aronde relie deux panneaux.",
  coin: "Mettez les deux panneaux en angle : le bout de l'un contre la face de l'autre, au ras de son extrémité.",
  largeurs: "Les deux panneaux doivent avoir la même largeur et être alignés.",
  queues: "Les queues ne tiennent pas dans la largeur. Réduisez leur nombre, leur largeur, l'angle ou le jeu.",
  mince: "Il ne resterait que {mesure} mm de bois à côté de l'usinage : gardez-en plus de 0,1 mm.",
  solide: "Cet usinage ne laisse pas deux pièces pleines : le bois le plus fin ferait {mesure} mm. Changez les cotes ou le jeu.",
  jeu: "Le jeu doit rester plus petit que la pièce logée : moins de {mesure} mm.",
};

/** Refus en clair, avec sa mesure en millimètres (au centième, virgule décimale comme les autres messages du modèle). */
export const texteRefusAssemblage = (r: RefusAssemblageBois): string =>
  MOTIFS_ASSEMBLAGE_BOIS[r.motif].replace("{mesure}", String(Math.round((r.mesure ?? 0) * 1e5) / 100).replace(".", ","));

const refus = (motif: MotifAssemblageBois, mesure?: number): RefusAssemblageBois => ({ ok: false, motif, ...(mesure === undefined ? {} : { mesure }) });
/** Écart de volume admis entre deux calculs de la même matière (m³) : dix millimètres cubes. */
const TOL_VOLUME = 1e-8;

/** Le dessin porte au moins un assemblage : le moteur est utile avant une suppression. */
export const aDesAssemblagesBois = (m: Modele): boolean => Object.values(m.definitions).some((d) => !!d.donnees?.[CLE_ASSEMBLAGES_BOIS]);

// ————————————————————————————————————————————————————————————— Recalcul

const VIDE: Contexte = { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} } as Contexte;
const seule = (d: Definition): Modele => ({ racine: { ...VIDE, occurrences: { x: { id: "x", definition: d.id, transformation: IDENTITE } } }, definitions: { [d.id]: d }, prochainId: 1 });

/** Prisme convexe fermé, faces vers l'extérieur. */
export function maillageUsinage(u: UsinageBois): Maillage {
  const n = u.contour.length;
  let nn = v3(0, 0, 0);
  for (let i = 1; i + 1 < n; i++) nn = add(nn, cross(sub(u.contour[i]!, u.contour[0]!), sub(u.contour[i + 1]!, u.contour[0]!)));
  const bas = dot(nn, u.vecteur) >= 0 ? u.contour : [...u.contour].reverse();
  const pts = [...bas, ...bas.map((p) => add(p, u.vecteur))];
  const triangles: number[] = [];
  const faces: number[] = [];
  const tri = (a: number, b: number, c: number, f: number): void => void (triangles.push(a, b, c), faces.push(f));
  for (let i = 1; i + 1 < n; i++) (tri(0, i + 1, i, 0), tri(n, n + i, n + i + 1, 1));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(i, j, n + j, 2 + i);
    tri(i, n + j, n + i, 2 + i);
  }
  return { positions: pts.flatMap((p) => [p.x, p.y, p.z]), triangles, facesParTriangle: faces };
}

const vol = (x: Maillage): number => (x.triangles.length ? Math.abs(volumeDuMaillage(x)) : 0);

interface Brute {
  readonly boite: BoiteBois;
  readonly brut: Maillage;
  readonly perce: Maillage;
}
/** Boîte d'origine d'une pièce et son maillage avec ses perçages de quincaillerie, sans aucun assemblage. */
function brute(m: Modele, d: Definition): Brute | RefusAssemblageBois {
  const base = facesDeBase(m, d.id);
  if (!base) return refus("selection");
  const g = creerGroupeDepuisFaces({ racine: VIDE, definitions: {}, prochainId: 1 }, base, { nom: "x" });
  const corps = analyserBoite(g.modele.definitions[g.definition]!.contenu);
  if (!corps) return refus("section");
  const R = d.panneau?.repere ?? IDENTITE;
  const o = appliquer(R, v3(0, 0, 0));
  const reperes = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)].map((p) => normalize(sub(appliquer(R, p), o)));
  const aretes = reperes.map((r) => [...corps.aretes].sort((x, y) => Math.abs(dot(normalize(y), r)) - Math.abs(dot(normalize(x), r)))[0] as Vec3);
  // Une section tournée autour de son axe garde ses propres directions : les trois arêtes doivent rester distinctes.
  const restantes = corps.aretes.filter((x) => x !== aretes[0]);
  const [X, Y, Z] = new Set(aretes).size === 3 ? (aretes as [Vec3, Vec3, Vec3]) : [aretes[0]!, restantes[0]!, restantes[1]!];
  const boite: BoiteBois = {
    genre: d.panneau ? "panneau" : "profil",
    centre: add(corps.coin, scale(add(add(X, Y), Z), 0.5)),
    axes: [normalize(X), normalize(Y), normalize(Z)],
    cotes: [len(X), len(Y), len(Z)],
  };
  const brut = maillageDuSolide(g.modele, g.occurrence, null);
  const percages = d.donnees?.["bois-percages"];
  if (!percages || !d.panneau) return { boite, brut, perce: brut };
  if (percages.format !== "bois-percages/1" || !Array.isArray(percages.montages)) return refus("geometrie");
  const creuse = creuserPercages(g.modele, g.occurrence, d.panneau, (percages.montages as MontageBois[]).flatMap((x) => x.percages));
  return creuse.ok ? { boite, brut, perce: maillageDuSolide(creuse.modele, g.occurrence, null) } : refus("geometrie");
}

/** Matière ajoutée d'abord, retirée ensuite : l'ordre de saisie des assemblages ne change pas la pièce. */
function usiner(depart: Maillage, usinages: readonly UsinageBois[], moteur: AdaptateurBooleens): Maillage {
  let r = depart;
  for (const u of usinages) if (u.op === "+") r = moteur.union(r, maillageUsinage(u));
  for (const u of usinages) if (u.op === "-") r = moteur.difference(r, maillageUsinage(u));
  return r;
}

interface Piece extends Brute {
  readonly parts: readonly PartAssemblageBois[];
  /** Matière recalculée avec les assemblages enregistrés, vérifiée égale à la géométrie du dessin. */
  readonly actuel: Maillage;
}
/** Lit une pièce et prouve que le recalcul redonne sa géométrie actuelle. */
function lire(m: Modele, def: Id, moteur: AdaptateurBooleens): Piece | RefusAssemblageBois {
  const d = m.definitions[def];
  if (!d?.piece && !d?.panneau) return refus("selection");
  const parts = partsAssemblages(d);
  if (!parts) return refus("geometrie");
  if ((d.piece?.coupesProfil ?? 0) > parts.length) return refus("recoupee");
  const b = brute(m, d);
  if ("ok" in b) return b;
  const actuel = usiner(b.perce, parts.flatMap((p) => p.usinages), moteur);
  return memeSolide(d, actuel, moteur) ? { ...b, parts, actuel } : refus("geometrie");
}

/** La pièce dessinée est un solide, et sa matière est celle attendue. */
function memeSolide(d: Definition, attendu: Maillage, moteur: AdaptateurBooleens): boolean {
  let dessin: Maillage;
  try {
    dessin = maillageDuSolide(seule(d), "x", null);
  } catch {
    return false;
  }
  return vol(moteur.difference(dessin, attendu)) + vol(moteur.difference(attendu, dessin)) <= TOL_VOLUME;
}

interface Ecriture {
  readonly ok: true;
  readonly modele: Modele;
  /** Matière de la pièce écrite, en repère local. */
  readonly solide: Maillage;
}
/**
 * Écrit la pièce avec ses nouveaux assemblages : géométrie recalculée et données, ensemble. Rien n'est accepté sans preuve
 * que la pièce écrite est un solide qui se relit : sinon ni Modifier ni Retirer ne marcheraient ensuite. `restant` : le bois
 * le plus fin laissé par l'usinage, cité par le refus.
 */
function ecrire(m: Modele, def: Id, piece: Piece, parts: readonly PartAssemblageBois[], moteur: AdaptateurBooleens, restant = 0): Ecriture | RefusAssemblageBois {
  const autres = piece.parts.filter((p) => !parts.some((q) => q.id === p.id));
  const gardees = parts.filter((p) => piece.parts.includes(p));
  const nouvelles = parts.filter((p) => !gardees.includes(p));
  const avant = autres.length || nouvelles.length < parts.length ? usiner(piece.perce, gardees.flatMap((p) => p.usinages), moteur) : piece.perce;
  // Un nouvel usinage ne doit rencontrer ni perçage, ni mortaise, ni tenon déjà là ; un nouveau tenon non plus.
  for (const u of nouvelles.flatMap((p) => p.usinages)) {
    const outil = maillageUsinage(u);
    if (Math.abs(vol(moteur.intersection(avant, outil)) - vol(moteur.intersection(piece.brut, outil))) > TOL_VOLUME) return refus("chevauche");
  }
  const reste = parts.length ? usiner(piece.perce, parts.flatMap((p) => p.usinages), moteur) : piece.perce;
  if (vol(reste) < TOL_VOLUME) return refus("profondeur");
  const { [CLE_ASSEMBLAGES_BOIS]: _avant, ...donnees } = m.definitions[def]!.donnees ?? {};
  void _avant;
  // Faces réunies par plan : un tenon au ras prolonge la face de sa pièce, sans arête à moitié partagée.
  const { facesParTriangle: _faces, ...parPlan } = reste;
  void _faces;
  const modele = poserContenuAssemble(m, def, facesDuMaillage(parPlan).faces, m.definitions[def]!.piece ? parts.length : 0,
    parts.length ? { ...donnees, [CLE_ASSEMBLAGES_BOIS]: { format: FORMAT_ASSEMBLAGES_BOIS, assemblages: parts } } : donnees).modele;
  return memeSolide(modele.definitions[def]!, reste, moteur) ? { ok: true, modele, solide: reste } : refus("solide", restant);
}

/** Les deux pièces posées l'une par rapport à l'autre se pénètrent (au-delà de la tolérance de contact). */
function sePenetrent(a: Maillage, b: Maillage, rel: Matrice4, A: BoiteBois, moteur: AdaptateurBooleens): boolean {
  const pose: Maillage = { ...b, positions: Array.from({ length: b.positions.length / 3 }, (_, i) => appliquer(rel, v3(b.positions[3 * i]!, b.positions[3 * i + 1]!, b.positions[3 * i + 2]!))).flatMap((p) => [p.x, p.y, p.z]) };
  const [petit, moyen] = [...A.cotes].sort((x, y) => x - y) as [number, number];
  return vol(moteur.intersection(a, pose)) > TOL_VOLUME + TOL_CONTACT * petit * moyen;
}

// ————————————————————————————————————————————————————————————— Deux pièces

const col = (T: Matrice4, j: number): Vec3 => v3(T[j] ?? 0, T[4 + j] ?? 0, T[8 + j] ?? 0);
function rigide(T: Matrice4): boolean {
  const c = [col(T, 0), col(T, 1), col(T, 2)] as const;
  return c.every((v) => Math.abs(len(v) - 1) <= 1e-6) && Math.abs(dot(c[0], c[1])) <= 1e-6 && Math.abs(dot(c[0], c[2])) <= 1e-6 && Math.abs(dot(c[1], c[2])) <= 1e-6;
}
const deplacerUsinage = (T: Matrice4, u: UsinageBois): UsinageBois => {
  const o = appliquer(T, v3(0, 0, 0));
  return { op: u.op, contour: u.contour.map((p) => appliquer(T, p)), vecteur: sub(appliquer(T, u.vecteur), o) };
};
const deplacerBoite = (T: Matrice4, b: BoiteBois): BoiteBois => {
  const o = appliquer(T, v3(0, 0, 0));
  return { ...b, centre: appliquer(T, b.centre), axes: b.axes.map((a) => normalize(sub(appliquer(T, a), o))) as unknown as BoiteBois["axes"] };
};

function pieceBois(m: Modele, o: Occurrence | undefined): Definition | RefusAssemblageBois {
  const d = o ? m.definitions[o.definition] : undefined;
  if (!o || (!d?.piece && !d?.panneau)) return refus("selection");
  if (o.verrouille) return refus("verrouille");
  if (!rigide(o.transformation)) return refus("echelle");
  const parts = partsAssemblages(d);
  return (d.piece?.coupesProfil ?? 0) > (parts?.length ?? 0) ? refus("recoupee") : d;
}

export type ApercuAssemblageBois = (CalculAssemblageBois & { readonly boites: readonly [BoiteBois, BoiteBois] }) | RefusAssemblageBois;

/** Calcul sans moteur : usinages des deux pièces dans le repère du contexte, pour l'aperçu et les contrôles. */
export function apercuAssemblageBois(m: Modele, a: Id, b: Id, type: TypeAssemblageBois, p: ParametresAssemblageBois, dans?: Id): ApercuAssemblageBois {
  if (a === b) return refus("meme-piece");
  const c = contexte(m, dans).occurrences;
  const boites: BoiteBois[] = [];
  for (const id of [a, b]) {
    const d = pieceBois(m, c[id]);
    if ("ok" in d) return d;
    const x = brute(m, d);
    if ("ok" in x) return x;
    boites.push(deplacerBoite(c[id]!.transformation, x.boite));
  }
  const [A, B] = boites as [BoiteBois, BoiteBois];
  const r = calculerAssemblageBois(type, A, B, p);
  return r.ok ? { ...r, boites: [A, B] } : r;
}

export type ResultatAssemblageBois = { readonly ok: true; readonly modele: Modele; readonly id: Id } | RefusAssemblageBois;

/** Les deux parts à enregistrer, chacune dans le repère de sa pièce ; `rel` : pose de la seconde dans la première. */
function parts(id: Id, type: TypeAssemblageBois, p: ParametresAssemblageBois, A: BoiteBois, B: BoiteBois, rel: Matrice4): { readonly ok: true; readonly deux: readonly [PartAssemblageBois, PartAssemblageBois]; readonly restant: number } | RefusAssemblageBois {
  const inv = inverserMatrice(rel);
  if (!inv) return refus("echelle");
  const k = calculerAssemblageBois(type, A, deplacerBoite(rel, B), p);
  if (!k.ok) return k;
  const parametres = Object.fromEntries(champsRequis(type, p).map((c) => [c.cle, p[c.cle] as number]));
  return { ok: true, restant: k.restant, deux: [
    { id, type, role: "a", parametres, relatif: rel, usinages: k.a, ...(k.ajout ? { ajout: k.ajout } : {}) },
    { id, type, role: "b", parametres, relatif: inv, usinages: k.b.map((u) => deplacerUsinage(inv, u)) },
  ] };
}

/** Assemble deux pièces du même contexte en un pas. Une pièce partagée est d'abord rendue unique. */
export function assemblerBois(m: Modele, a: Id, b: Id, type: TypeAssemblageBois, p: ParametresAssemblageBois, moteur: AdaptateurBooleens | undefined, dans?: Id): ResultatAssemblageBois {
  const vue = apercuAssemblageBois(m, a, b, type, p, dans);
  if (!vue.ok) return vue;
  if (!moteur) return refus("moteur");
  let x = m;
  if (dans !== undefined && nombreOccurrences(x, contexteDefinition(x, dans)) > 1) x = rendreUnique(x, dans).modele;
  for (const id of [a, b]) if (nombreOccurrences(x, contexte(x, dans).occurrences[id]!.definition) > 1) x = rendreUnique(x, id).modele;
  const oa = contexte(x, dans).occurrences[a]!;
  const ob = contexte(x, dans).occurrences[b]!;
  const pa = lire(x, oa.definition, moteur);
  if ("ok" in pa) return pa;
  const pb = lire(x, ob.definition, moteur);
  if ("ok" in pb) return pb;
  const inv = inverserMatrice(oa.transformation);
  if (!inv) return refus("echelle");
  const id = `ab${x.prochainId}`;
  const rel = composer(inv, ob.transformation);
  const k = parts(id, type, p, pa.boite, pb.boite, rel);
  if (!k.ok) return k;
  x = { ...x, prochainId: x.prochainId + 1 };
  const y = ecrire(x, oa.definition, pa, [...pa.parts, k.deux[0]], moteur, k.restant);
  if (!y.ok) return y;
  const z = ecrire(y.modele, ob.definition, pb, [...pb.parts, k.deux[1]], moteur, k.restant);
  if (!z.ok) return z;
  // Un tenon ou une queue déjà là peut entrer dans l'autre pièce : l'assemblage est refusé.
  return sePenetrent(y.solide, z.solide, rel, pa.boite, moteur) ? refus("chevauche") : { ok: true, modele: z.modele, id };
}

function contexteDefinition(m: Modele, occ: Id): Id {
  for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)]) if (c.occurrences[occ]) return c.occurrences[occ]!.definition;
  return "";
}

/** Définitions de cet assemblage-là, et leur part : une copie rendue unique a le sien, ses pièces n'y sont pas. */
function porteurs(m: Modele, id: Id): { readonly def: Id; readonly part: PartAssemblageBois }[] {
  const x = assemblagesBois(m).find((a) => a.id === id);
  return x ? [...x.a, ...x.b].map((def) => ({ def, part: partsAssemblages(m.definitions[def])!.find((p) => p.id === idEnregistre(id))! })) : [];
}
/** Identifiant écrit dans les pièces : une copie séparée garde celui de l'original, suivi de sa première pièce. */
const idEnregistre = (id: Id): Id => id.split("~")[0]!;
const occurrencesDe = (m: Modele, def: Id): Occurrence[] => [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].flatMap((c) => Object.values(c.occurrences).filter((o) => o.definition === def));

/** Change les cotes d'un assemblage : ses deux pièces, et toutes leurs copies, sont recalculées en un pas. */
export function modifierAssemblageBois(m: Modele, id: Id, p: ParametresAssemblageBois, moteur: AdaptateurBooleens | undefined): ResultatAssemblageBois {
  const l = porteurs(m, id);
  const a = l.find((x) => x.part.role === "a");
  const b = l.find((x) => x.part.role === "b");
  if (!a || !b) return refus("inconnu");
  if (!moteur) return refus("moteur");
  const lues = new Map<Id, Piece>();
  for (const { def } of l) {
    if (occurrencesDe(m, def).some((o) => o.verrouille)) return refus("verrouille");
    const piece = lire(m, def, moteur);
    if ("ok" in piece) return piece;
    lues.set(def, piece);
  }
  const [A, B] = [lues.get(a.def)!.boite, lues.get(b.def)!.boite];
  const k = parts(a.part.id, a.part.type, p, A, B, a.part.relatif);
  if (!k.ok) return k;
  const solides = new Map<Id, Maillage>();
  let x = m;
  for (const { def, part } of l) {
    const piece = lues.get(def)!;
    const y = ecrire(x, def, piece, piece.parts.map((q) => (q.id === part.id ? k.deux[part.role === "a" ? 0 : 1] : q)), moteur, k.restant);
    if (!y.ok) return y;
    solides.set(def, y.solide);
    x = y.modele;
  }
  if (sePenetrent(solides.get(a.def)!, solides.get(b.def)!, a.part.relatif, A, moteur)) return refus("chevauche");
  return { ok: true, modele: x, id };
}

/** Retire un assemblage : les deux pièces, et leurs copies, retrouvent leur matière. */
export function retirerAssemblageBois(m: Modele, id: Id, moteur: AdaptateurBooleens | undefined): ResultatAssemblageBois {
  const l = porteurs(m, id);
  if (!l.length) return refus("inconnu");
  if (!moteur) return refus("moteur");
  let x = m;
  for (const { def, part } of l) {
    if (occurrencesDe(m, def).some((o) => o.verrouille)) return refus("verrouille");
    const piece = lire(x, def, moteur);
    if ("ok" in piece) return piece;
    const y = ecrire(x, def, piece, piece.parts.filter((q) => q.id !== part.id), moteur);
    if (!y.ok) return y;
    x = y.modele;
  }
  return { ok: true, modele: x, id };
}

// ————————————————————————————————————————————————————————————— Liste et suppression

export interface AssemblageBois {
  readonly id: Id;
  readonly type: TypeAssemblageBois;
  readonly parametres: Readonly<Record<string, number>>;
  readonly ajout?: AjoutDebitBois;
  /** Définitions des pièces de chaque rôle. */
  readonly a: readonly Id[];
  readonly b: readonly Id[];
  /** Nombre de fois où l'assemblage est présent dans le dessin. */
  readonly nombre: number;
  /** Pièces usinées sans leur vis-à-vis (copie d'une seule des deux pièces). */
  readonly seules: number;
  /** Une paire n'est plus en place : une des pièces a été déplacée. */
  readonly deplace: boolean;
  /** Une paire du dessin, pour la sélection. */
  readonly paires: readonly (readonly [Id, Id])[];
}

/**
 * Assemblages présents dans le dessin, dans l'ordre de création. Des pièces copiées partagent leur assemblage tant qu'une
 * pièce commune les relie ; une copie dont les deux pièces sont devenues uniques forme un assemblage à part (identifiant
 * suivi de « ~ » et de sa première pièce).
 */
export function assemblagesBois(m: Modele): AssemblageBois[] {
  const parId = new Map<Id, { def: Id; part: PartAssemblageBois }[]>();
  for (const d of Object.values(m.definitions)) {
    const l = partsAssemblages(d) ?? [];
    if (l.length && nombreInstances(m, d.id) > 0) for (const part of l) parId.set(part.id, [...(parId.get(part.id) ?? []), { def: d.id, part }]);
  }
  const sortie: AssemblageBois[] = [];
  for (const [id, l] of parId) {
    const role = new Map(l.map((x) => [x.def, x.part]));
    const paires: { readonly a: Occurrence; readonly b: Occurrence; readonly enPlace: boolean }[] = [];
    for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)]) {
      const occ = Object.values(c.occurrences);
      const libres = occ.filter((o) => role.get(o.definition)?.role === "b");
      const seulesA: Occurrence[] = [];
      for (const o of occ) {
        const part = role.get(o.definition);
        if (part?.role !== "a") continue;
        const vise = composer(o.transformation, part.relatif);
        const i = libres.findIndex((x) => x.transformation.every((v, k) => Math.abs(v - (vise[k] ?? 0)) <= 1e-5));
        if (i < 0) seulesA.push(o);
        else paires.push({ a: o, b: libres.splice(i, 1)[0]!, enPlace: true });
      }
      // Restent des pièces des deux rôles, mais hors de leur position d'assemblage.
      for (const a of seulesA) {
        const b = libres.shift();
        if (!b) break;
        paires.push({ a, b, enPlace: false });
      }
    }
    // Pièces reliées par au moins une paire : un même assemblage.
    const groupe = new Map(l.map((x) => [x.def, x.def]));
    const tete = (d: Id): Id => { let r = d; while (groupe.get(r) !== r) r = groupe.get(r)!; return r; };
    for (const { a, b } of paires) groupe.set(tete(b.definition), tete(a.definition));
    const groupes = new Map<Id, typeof l>();
    for (const x of l) groupes.set(tete(x.def), [...(groupes.get(tete(x.def)) ?? []), x]);
    [...groupes.values()].forEach((g, rang) => {
      const defs = (r: "a" | "b"): Id[] => g.filter((x) => x.part.role === r).map((x) => x.def);
      const [a, b] = [defs("a"), defs("b")];
      const compte = (ids: readonly Id[]): number => ids.reduce((s, d) => s + nombreInstances(m, d), 0);
      const [na, nb] = [compte(a), compte(b)];
      const siennes = paires.filter((x) => a.includes(x.a.definition));
      const { type, parametres, ajout } = (g.find((x) => x.part.role === "a") ?? g[0]!).part;
      sortie.push({
        id: rang ? `${id}~${g[0]!.def}` : id, type, parametres, ...(ajout ? { ajout } : {}), a, b, nombre: Math.min(na, nb), seules: Math.abs(na - nb),
        deplace: siennes.some((x) => !x.enPlace), paires: siennes.map((x) => [x.a.id, x.b.id] as const),
      });
    });
  }
  const numero = (id: Id): number => Number(idEnregistre(id).slice(2));
  return sortie.sort((x, y) => numero(x.id) - numero(y.id));
}

export interface SuiteSuppressionBois {
  readonly modele: Modele;
  /** Assemblages retirés parce qu'une de leurs deux pièces n'existe plus. */
  readonly retires: readonly Id[];
  /** Assemblages restés sur la pièce : elle ne peut pas être recalculée. */
  readonly gardes: readonly Id[];
}
/**
 * Après une suppression : un assemblage qui a perdu toutes les pièces d'un rôle est retiré de l'autre pièce, qui
 * retrouve sa matière. Un assemblage déjà orphelin avant la suppression n'est pas touché.
 */
export function suivreSuppressionBois(avant: Modele, apres: Modele, moteur: AdaptateurBooleens | undefined): SuiteSuppressionBois {
  // Repérés par leurs pièces : l'identifiant d'une copie séparée peut changer quand l'original disparaît.
  const complets = new Map(assemblagesBois(avant).filter((x) => x.a.length && x.b.length).flatMap((x) => [...x.a, ...x.b].map((d) => [`${idEnregistre(x.id)}|${d}`, x.id] as const)));
  const retires: Id[] = [];
  const gardes: Id[] = [];
  let modele = apres;
  for (const x of assemblagesBois(apres)) {
    const nom = [...x.a, ...x.b].map((d) => complets.get(`${idEnregistre(x.id)}|${d}`)).find((n) => n !== undefined);
    if (nom === undefined || (x.a.length && x.b.length)) continue;
    let y: Modele | null = modele;
    for (const def of [...x.a, ...x.b]) {
      const piece: Piece | RefusAssemblageBois = moteur && y && !occurrencesDe(y, def).some((o) => o.verrouille) ? lire(y, def, moteur) : refus("moteur");
      if ("ok" in piece || !y || !moteur) { y = null; break; }
      const z = ecrire(y, def, piece, piece.parts.filter((q) => q.id !== idEnregistre(x.id)), moteur);
      y = z.ok ? z.modele : null;
    }
    if (y) (modele = y, retires.push(nom));
    else gardes.push(nom);
  }
  return { modele, retires, gardes };
}

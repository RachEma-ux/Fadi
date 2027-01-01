/**
 * Import de la Planche dans Studio (lot IP-1b, `planche-studio/1`) : une Planche enregistrée sur le compte devient une
 * liste de commandes Studio existantes, un bilan de ce qui est repris, converti ou absent, et rien d'autre. Les quatre
 * domaines de Studio lisent le même document : une seule conversion les sert tous.
 *
 * L'API est le seul endroit qui connaît les deux modèles : ni Studio ni la Planche n'importe l'autre (tests
 * d'indépendance). Pur : ni base, ni réseau, ni DOM.
 *
 * Règles :
 * - rien n'est inventé : une donnée absente de la Planche reste absente ; une donnée non reprise est **comptée** ;
 * - « repris » se prouve : le volume et l'encombrement de chaque mur, dalle, poteau et poutre sont recalculés par Studio et
 *   comparés à ceux de la Planche ; un écart range l'objet dans « converti », avec l'écart mesuré ;
 * - la Planche raccourcit un mur dans ses raccords, Studio non : l'axe envoyé est celui du corps réellement construit ;
 * - un volume fermé sans équivalent devient un **ouvrage** (IP-4a) : volume exact, nom, classe et type déclarés, compté à
 *   part ; une forme ouverte reste un maillage exact, sans quantités ;
 * - chaque objet de la Planche est compté **une seule fois** : repris, converti ou laissé (`CODES_OBJETS`) ;
 * - rien de ce qui décrit le site ne passe (`sansSite`) : seuls entrent les objets dont **toutes** les données sont
 *   connues et sans position (liste blanche), à toute profondeur de groupe ; terrain, limite, voisinage, gabarit et toute
 *   donnée inconnue restent dans la Planche, comptés ; ni l'Emplacement, ni le point de base, ni les surfaces libres. Un objet redessiné à la main ne porte plus de marque : il est copié, et l'interface le dit avant l'import ;
 * - un volume calculé à partir du terrain (union, coque, composant remplacé…) peut ne plus porter aucune trace. Si le
 *   dessin contient ou a contenu un site importé (`aContenuSite`), seul part d'office ce qui est prouvé bâtiment
 *   (`prouveOuvrage`). Tout le reste, volume, local, scène ou niveau inutilisé, est rendu à part (`aVerifier`) : une
 *   seule fonction en décide, à la sortie, pour tous les genres de commandes (`trier`, `GENRES_COMMANDES`) ;
 * - un dessin posé en coordonnées géographiques est refusé, car ses nombres révèlent sa position.
 */
import {
  applyStudioCommands, newStudioDocument, STUDIO_ECART_SURFACE_LOCAL, STUDIO_LIMITS, STUDIO_LIMITES_OUVRAGES, STUDIO_LIMITES_SCENES, studioMesh3d, studioSuperpositions, studioSurfaceLocal, studioVolumeSubdivision, surfaceNetteDalle,
  type StudioCommand, type StudioCorpsFerme, type StudioDocument, type StudioOuvrage, type StudioPoint, type StudioSurfaceSubdivision,
} from "@parcours/atelier-model";
import {
  choixClasseIfc, donneesIfcDe, CLE_DONNEES_IFC, CLE_FACES_COUPE, CLE_GRILLE_NIVEAUX_FACES, CLE_ORIGINE_OBJETS, objetsDuSiteDesignes, originesLibres, originesObjet, pireMotif, aContenuSite, objetsDesFiches, prouveOuvrage, type MotifOrigine, maillagesPlanche, mesurerLocal, locauxTries, niveauxTries, omisExport, modeleCompte, positionsFace, solDuLocal,
  type Contexte, type Id, type MaillagePlanche, type Modele, type Mur, type Occurrence, type Vec3,
} from "@parcours/sandbox-planche-model";
import { degrouperImportsIfc } from "./planche-groupes-ifc.js";

export const CONVERTISSEUR_PLANCHE = "planche-studio/1" as const;
/** Au-delà, le dessin est posé en coordonnées géographiques (borne technique, pas une valeur métier) : import refusé. */
export const COORDONNEE_LOCALE_MAX = 10_000;
/** Écarts admis pour dire « repris » : 0,1 mm d'encombrement et un dix-millième du volume. */
const TOL_LONGUEUR = 1e-4, TOL_VOLUME = 1e-4;

/** Ligne du bilan : code stable (libellé par l'interface), nombre, écart de volume mesuré (m³) et noms des objets s'il y en a. */
export interface LigneBilanPlanche { code: string; nombre: number; ecart?: number; noms?: string[] }
export interface BilanPlanche { repris: LigneBilanPlanche[]; converti: LigneBilanPlanche[]; absent: LigneBilanPlanche[] }
/**
 * Éléments d'un dessin qui contient, ou a contenu, un site importé, que rien ne prouve être du bâtiment : ils n'entrent
 * que si la personne les coche. `volumes` : combien sont des volumes ; `objets` et `bilan` : ce que la case ajoute.
 * `elements` : les mêmes commandes, élément par élément, pour la mise à jour (IP-2) ; elles ne sortent pas de l'API.
 */
export interface ElementsAVerifier { nombre: number; volumes: number; objets: number; noms: string[]; commandes: StudioCommand[]; bilan: BilanPlanche; elements: { commandes: StudioCommand[]; compte: boolean; nom?: string }[] }
export type RefusPlanche = "vide" | "position" | "limites";
export type ConversionPlanche =
  | { statut: "pret"; noms: Record<string, string>; commandes: StudioCommand[]; objets: number; bilan: BilanPlanche; aVerifier?: ElementsAVerifier }
  | { statut: "refuse"; motif: RefusPlanche };

type Triplet = [number, number, number];
interface Maillage { sommets: Vec3[]; faces: Triplet[] }

const net = (v: number): number => { const r = Math.round(v * 1e9) / 1e9; return Object.is(r, -0) ? 0 : r; };
const plan = (p: { x: number; y: number }): StudioPoint => ({ x: net(p.x), y: net(p.y) });

class Compte {
  private readonly lignes = new Map<string, LigneBilanPlanche>();
  ajouter(code: string, nombre = 1, ecart?: number): void {
    if (nombre <= 0) return;
    const l = this.lignes.get(code) ?? { code, nombre: 0 };
    l.nombre += nombre;
    if (ecart !== undefined) l.ecart = (l.ecart ?? 0) + Math.abs(ecart);
    this.lignes.set(code, l);
  }
  nommer(code: string, nom: string): void { this.ajouter(code); const l = this.lignes.get(code)!; if (nom) l.noms = [...(l.noms ?? []), nom]; }
  liste(): LigneBilanPlanche[] { return [...this.lignes.values()]; }
}

/**
 * **Tous** les genres de commandes que cet import produit, et ce qui les fait partir d'office quand le dessin a contenu un
 * site : `ouvrage` si l'objet est prouvé bâtiment ; `contenant` si un élément qui part s'en sert ; `suite` avec l'objet
 * qu'elle complète ; `jamais`. Un genre absent d'ici ne part jamais d'office, et un essai échoue.
 */
export const GENRES_COMMANDES: Readonly<Record<string, "ouvrage" | "contenant" | "suite" | "jamais">> = {
  "studio.niveau.definir": "contenant", "studio.calque.creer": "contenant",
  "studio.architecture.mur": "ouvrage", "studio.architecture.ouverture": "ouvrage", "studio.structure.element": "ouvrage", "studio.subdivision.creer": "ouvrage",
  "studio.apparence.definir": "suite",
  "studio.dessin.polyligne": "jamais", "studio.scene.creer": "jamais",
};
/** Un élément de la Planche prêt à sortir : ses commandes, sa preuve, son nom et ses lignes de bilan. */
interface Element { commandes: StudioCommand[]; prouve?: boolean; nom?: string; lignes: [section: keyof BilanPlanche, code: string, ecart?: number][] }
const idsDe = (c: StudioCommand): string[] => { const p = c.params as { id?: unknown; layerId?: unknown; niveauId?: unknown }; return [p.id, p.layerId, p.niveauId].filter((x): x is string => typeof x === "string"); };
const cibleDe = (c: StudioCommand): string => String((c.params as { target?: { id?: unknown } }).target?.id);
/** Seul endroit qui décide ce qui part d'office, pour tous les genres. Sans site, tout part. */
function trier(elements: readonly Element[], site: boolean): { office: Element[]; aVerifier: Element[] } {
  if (!site) return { office: [...elements], aVerifier: [] };
  const genre = (c: StudioCommand) => GENRES_COMMANDES[c.toolId], partent = new Set(elements.filter((e) => e.prouve === true && e.commandes.every((c) => genre(c) === "ouvrage")));
  const servis = new Set([...partent].flatMap((e) => e.commandes.flatMap(idsDe)));
  const part = (e: Element) => partent.has(e) || (e.commandes.length > 0 && e.commandes.every((c) => (genre(c) === "contenant" ? e.commandes.some((x) => idsDe(x).some((x) => servis.has(x))) : genre(c) === "suite" && servis.has(cibleDe(c)))));
  return { office: elements.filter(part), aVerifier: elements.filter((e) => !part(e)) };
}
/** Commandes dans l'ordre que Studio attend : niveaux, calques, puis le reste dans l'ordre de la conversion. */
const ranger = (l: readonly Element[]): StudioCommand[] => {
  const c = l.flatMap((e) => e.commandes), rang = (t: string) => c.filter((x) => x.toolId === t);
  return [...rang("studio.niveau.definir"), ...rang("studio.calque.creer"), ...c.filter((x) => GENRES_COMMANDES[x.toolId] !== "contenant")];
};
const HORS_OBJETS = new Set(["studio.niveau.definir", "studio.calque.creer", "studio.apparence.definir", "studio.scene.creer"]);
export const compterObjets = (l: readonly StudioCommand[]): number => l.filter((c) => !HORS_OBJETS.has(c.toolId)).length;

/** Sommets confondus au micromètre réunis, triangles dégénérés retirés. */
function souder(g: MaillagePlanche): Maillage {
  const index = new Map<string, number>(), sommets: Vec3[] = [], renvoi: number[] = [];
  for (let i = 0; i < g.positions.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => net(Math.round(g.positions[i + k]! * 1e6) / 1e6)) as Triplet;
    const cle = `${x},${y},${z}`;
    let n = index.get(cle);
    if (n === undefined) { n = sommets.length; index.set(cle, n); sommets.push({ x, y, z }); }
    renvoi.push(n);
  }
  const faces: Triplet[] = [];
  for (let i = 0; i < g.triangles.length; i += 3) {
    const t = [0, 1, 2].map((k) => renvoi[g.triangles[i + k]!]!) as Triplet;
    if (new Set(t).size === 3) faces.push(t);
  }
  return { sommets, faces };
}

/**
 * Studio exige une variété orientée. Deux faces ne partagent leurs sommets que par une arête parcourue exactement une
 * fois dans chaque sens ; partout ailleurs (parois de deux vides qui se touchent) les sommets sont dédoublés sur place.
 * La forme ne bouge pas.
 */
function recoudre({ sommets, faces }: Maillage): Maillage {
  const aretes = new Map<string, number[]>();
  faces.forEach((t, q) => { for (let k = 0; k < 3; k++) { const c = `${t[k]}>${t[(k + 1) % 3]}`; const l = aretes.get(c); if (l) l.push(q * 3 + k); else aretes.set(c, [q * 3 + k]); } });
  const parent = Array.from({ length: faces.length * 3 }, (_, i) => i);
  const racine = (x: number): number => { let r = x; while (parent[r] !== r) r = parent[r]!; while (parent[x] !== r) { const s = parent[x]!; parent[x] = r; x = s; } return r; };
  const suivant = (c: number) => c - (c % 3) + ((c % 3) + 1) % 3;
  for (const [cle, l] of aretes) {
    const [a, b] = cle.split(">");
    const inverse = aretes.get(`${b}>${a}`);
    if (l.length !== 1 || inverse?.length !== 1) continue;
    parent[racine(l[0]!)] = racine(suivant(inverse[0]!));
    parent[racine(suivant(l[0]!))] = racine(inverse[0]!);
  }
  const rang = new Map<number, number>(), sortie: Vec3[] = [];
  const nouvelles = faces.map((t, q) => t.map((v, k) => {
    const r = racine(q * 3 + k);
    let n = rang.get(r);
    if (n === undefined) { n = sortie.length; rang.set(r, n); sortie.push(sommets[v]!); }
    return n;
  }) as Triplet);
  return { sommets: sortie, faces: nouvelles };
}

interface Mesure { volume: number; min: Triplet; max: Triplet }
/** Volume signé (autour du premier sommet, sans perte de précision loin de l'origine) et encombrement. */
function mesurer(sommets: readonly Vec3[], faces: readonly (readonly number[])[]): Mesure {
  const min: Triplet = [Infinity, Infinity, Infinity], max: Triplet = [-Infinity, -Infinity, -Infinity];
  const o = sommets[0] ?? { x: 0, y: 0, z: 0 };
  let volume = 0;
  for (const f of faces) {
    const [a, b, c] = f.map((i) => { const p = sommets[i]!; return [p.x - o.x, p.y - o.y, p.z - o.z] as Triplet; }) as [Triplet, Triplet, Triplet];
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (const i of f) { const p = sommets[i]!; [p.x, p.y, p.z].forEach((v, k) => { min[k] = Math.min(min[k]!, v); max[k] = Math.max(max[k]!, v); }); }
  }
  return { volume, min, max };
}
const memeVolume = (a: Mesure, b: Mesure): boolean => Math.abs(a.volume - b.volume) <= Math.max(1e-6, Math.abs(a.volume) * TOL_VOLUME);
const identiques = (a: Mesure, b: Mesure): boolean =>
  memeVolume(a, b) && a.min.every((v, k) => Math.abs(v - b.min[k]!) <= TOL_LONGUEUR) && a.max.every((v, k) => Math.abs(v - b.max[k]!) <= TOL_LONGUEUR);

const aire = (r: readonly Vec3[]): number => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]!; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

/** Matières effectives des faces visibles d'un objet (recto, sinon celle héritée), avec leur aire dans la définition. */
function matieresDe(m: Modele, c: Contexte, herite: Id | undefined, aires: Map<Id | undefined, number>, profondeur = 0): void {
  if (profondeur > 32) return;
  for (const o of Object.values(c.occurrences)) {
    const d = m.definitions[o.definition];
    if (d && !o.masquee) matieresDe(m, d.contenu, o.materiau ?? herite, aires, profondeur + 1);
  }
  for (const f of Object.values(c.faces)) {
    if (f.masquee) continue;
    const { exterieur } = positionsFace(c, f);
    let x = 0, y = 0, z = 0;
    exterieur.forEach((a, i) => { const b = exterieur[(i + 1) % exterieur.length]!; x += (a.y - b.y) * (a.z + b.z); y += (a.z - b.z) * (a.x + b.x); z += (a.x - b.x) * (a.y + b.y); });
    const id = f.materiauRecto ?? herite;
    aires.set(id, (aires.get(id) ?? 0) + Math.hypot(x, y, z) / 2);
  }
}

/**
 * Axe du corps construit : celui du mur, ramené aux deux bouts réels du volume (raccords de la Planche). Un bout coupé
 * en biais dans un angle finit à mi-chemin de ses deux faces : l'axe s'y arrête, le volume est le même (`biais`).
 */
function axeDuCorps(w: Mur, corps: Maillage): { axe: Vec3[]; decalage: number; biais: boolean } | null {
  const [a, b] = w.axe;
  if (w.axe.length !== 2 || w.ferme || !a || !b) return { axe: [...w.axe], decalage: 0, biais: false };
  const l = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  const points = corps.sommets.map((p) => ({ t: (p.x - a.x) * ux + (p.y - a.y) * uy, n: (p.y - a.y) * ux - (p.x - a.x) * uy }));
  const n0 = Math.min(...points.map((p) => p.n)), n1 = Math.max(...points.map((p) => p.n));
  // Un corps plus épais ou plus haut que le mur de la fiche a reçu autre chose : aucun axe ne se tire de lui.
  const zs = corps.sommets.map((p) => p.z);
  if (n1 - n0 > w.epaisseur + 1e-3 || Math.max(Math.abs(n0), Math.abs(n1)) > w.epaisseur + 1e-3 || (!w.profilToiture && Math.max(...zs) - Math.min(...zs) > w.hauteur + 1e-3)) return null;
  const face = (n: number) => { const t = points.filter((p) => Math.abs(p.n - n) < 1e-5).map((p) => p.t); return [Math.min(...t), Math.max(...t)] as const; };
  const [d0, d1] = face(n0), [g0, g1] = face(n1), t0 = (d0 + g0) / 2, t1 = (d1 + g1) / 2;
  if (!(t1 - t0 > 1e-6)) return { axe: [a, b], decalage: 0, biais: false };
  return { biais: Math.abs(d0 - g0) > TOL_LONGUEUR || Math.abs(d1 - g1) > TOL_LONGUEUR, axe: [{ x: a.x + ux * t0, y: a.y + uy * t0, z: a.z }, { x: a.x + ux * t1, y: a.y + uy * t1, z: a.z }], decalage: t0 };
}

/** Prisme droit à base rectangulaire horizontale : la section et la hauteur d'un poteau, sinon null. */
function sectionPoteau({ sommets }: Maillage): { position: StudioPoint; rotation: number; width: number; depth: number; height: number; base: number } | null {
  if (sommets.length !== 8) return null;
  const z0 = Math.min(...sommets.map((s) => s.z)), z1 = Math.max(...sommets.map((s) => s.z));
  const bas = sommets.filter((s) => Math.abs(s.z - z0) < 1e-6), haut = sommets.filter((s) => Math.abs(s.z - z1) < 1e-6);
  if (bas.length !== 4 || haut.length !== 4 || !bas.every((p) => haut.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 2e-6))) return null;
  const c = { x: bas.reduce((s, p) => s + p.x, 0) / 4, y: bas.reduce((s, p) => s + p.y, 0) / 4 };
  bas.sort((p, q) => Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(q.y - c.y, q.x - c.x));
  const [p, q, r] = bas as [Vec3, Vec3, Vec3];
  const ux = q.x - p.x, uy = q.y - p.y, vx = r.x - q.x, vy = r.y - q.y, width = Math.hypot(ux, uy), depth = Math.hypot(vx, vy);
  if (Math.abs(ux * vx + uy * vy) > 1e-5 * width * depth) return null;
  let rotation = Math.atan2(uy, ux);
  if (rotation < 0) rotation += 2 * Math.PI;
  return { position: plan(c), rotation: net(rotation % (2 * Math.PI)), width: net(width), depth: net(depth), height: net(z1 - z0), base: net(z0) };
}

/**
 * Prisme droit de direction horizontale ou verticale `u` : contour de son bout de départ (sens trigonométrique vu du bout
 * d'arrivée, sommets alignés retirés) et cotes de ses deux bouts le long de `u` ; null si le corps est autre chose.
 * Les sommets sont arrondis au micromètre : `ARRONDI` couvre l'écart de deux points arrondis sur un axe quelconque.
 */
const ARRONDI = 4e-6;
function prismeDroit({ sommets, faces }: Maillage, u: Vec3): { contour: Vec3[]; t0: number; t1: number } | null {
  const le = (p: Vec3) => p.x * u.x + p.y * u.y + p.z * u.z, ts = sommets.map(le), t0 = Math.min(...ts), t1 = Math.max(...ts), h = t1 - t0;
  const depart = new Set(sommets.flatMap((_, i) => (ts[i]! - t0 < ARRONDI ? [i] : [])));
  if (!(h > 2 * ARRONDI) || depart.size * 2 !== sommets.length || ts.some((t) => t - t0 >= ARRONDI && t1 - t >= ARRONDI)) return null;
  const arrivee = sommets.filter((_, i) => !depart.has(i));
  if ([...depart].some((i) => { const p = sommets[i]!; return !arrivee.some((q) => Math.hypot(q.x - p.x - u.x * h, q.y - p.y - u.y * h, q.z - p.z - u.z * h) < ARRONDI); })) return null;
  // Bord du bout de départ : un seul anneau, sans vide.
  const aretes = new Set(faces.filter((f) => f.every((i) => depart.has(i))).flatMap((f) => f.map((a, k) => `${a}>${f[(k + 1) % 3]}`)));
  const suite = new Map<number, number>();
  for (const e of aretes) { const [a, b] = e.split(">").map(Number) as [number, number]; if (aretes.has(`${b}>${a}`)) continue; if (suite.has(b)) return null; suite.set(b, a); }
  const premier = suite.keys().next().value;
  if (premier === undefined) return null;
  const tour = [premier];
  for (let i = suite.get(premier); i !== premier; i = suite.get(i)) { if (i === undefined || tour.length > suite.size) return null; tour.push(i); }
  if (tour.length !== suite.size || tour.length !== depart.size) return null;
  const contour = tour.map((i) => sommets[i]!).filter((p, k, l) => {
    const a = l[(k + l.length - 1) % l.length]!, b = l[(k + 1) % l.length]!, v = [p.x - a.x, p.y - a.y, p.z - a.z] as const, w = [b.x - p.x, b.y - p.y, b.z - p.z] as const;
    return Math.hypot(v[1] * w[2] - v[2] * w[1], v[2] * w[0] - v[0] * w[2], v[0] * w[1] - v[1] * w[0]) > ARRONDI * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  });
  return contour.length < 3 ? null : { contour, t0, t1 };
}
/** Contour ramené au milieu de son encombrement : section saisie, ses deux dimensions et ce milieu. */
function sectionContour(points: readonly StudioPoint[]) {
  const x = points.map((p) => p.x), y = points.map((p) => p.y), milieu = { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2 };
  const locaux = points.map((p) => plan({ x: p.x - milieu.x, y: p.y - milieu.y })), lx = locaux.map((p) => p.x), ly = locaux.map((p) => p.y);
  return { section: { type: "contour" as const, points: locaux }, largeur: Math.max(...lx) - Math.min(...lx), hauteur: Math.max(...ly) - Math.min(...ly), milieu };
}
/**
 * Axe horizontal d'un corps qui a deux bouts, à partir d'une direction approchée : du milieu d'un bout au milieu de
 * l'autre. Un petit triangle arrondi au micromètre ne donne sa direction qu'à quelques millièmes près.
 */
function axeHorizontal(sommets: readonly Vec3[], u: Vec3): Vec3 | null {
  const ts = sommets.map((p) => p.x * u.x + p.y * u.y), m = (Math.min(...ts) + Math.max(...ts)) / 2, d = { x: 0, y: 0, n: 0 }, a = { x: 0, y: 0, n: 0 };
  sommets.forEach((p, i) => { const c = ts[i]! < m ? d : a; c.x += p.x; c.y += p.y; c.n++; });
  if (!d.n || d.n !== a.n) return null;
  const x = a.x / a.n - d.x / d.n, y = a.y / a.n - d.y / d.n, l = Math.hypot(x, y);
  return l ? { x: net12(x / l), y: net12(y / l), z: 0 } : null;
}
const net12 = (v: number): number => { const r = Math.round(v * 1e12) / 1e12; return Object.is(r, -0) ? 0 : r; };
/**
 * Poteau ou poutre dont le corps est un prisme droit à section non rectangulaire (X-419) : la section est le contour
 * dessiné. Un rond y est un polygone ; il reste ce polygone, car rien dans le dessin ne dit que c'est un cercle.
 */
function poteauContour(corps: Maillage) {
  const p = prismeDroit(corps, { x: 0, y: 0, z: 1 });
  if (!p) return null;
  const c = sectionContour(p.contour);
  return { position: plan(c.milieu), rotation: 0, width: c.largeur, depth: c.hauteur, height: net(p.t1 - p.t0), base: net(p.t0), section: c.section };
}
function poutreContour(corps: Maillage) {
  const vues = new Set<string>();
  for (const f of corps.faces) {
    const [a, b, c] = f.map((i) => corps.sommets[i]!) as [Vec3, Vec3, Vec3];
    const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), l = Math.hypot(nx, ny, nz);
    if (!l || Math.abs(nz) > 1e-2 * l) continue;
    const axe = axeHorizontal(corps.sommets, { x: nx / l, y: ny / l, z: 0 });
    if (!axe) continue;
    // Une seule fois par direction, d'un sens constant : la même Planche rend la même poutre.
    const s = axe.x > 1e-9 || (Math.abs(axe.x) <= 1e-9 && axe.y > 0) ? 1 : -1, u = { x: s * axe.x, y: s * axe.y, z: 0 }, cle = `${u.x.toFixed(6)} ${u.y.toFixed(6)}`;
    if (vues.has(cle)) continue;
    vues.add(cle);
    const p = prismeDroit(corps, u);
    // Un pavé a trois directions possibles : aucune n'est choisie, il reste un ouvrage.
    if (!p || p.contour.length === 4 && rectangleDroit(p.contour)) continue;
    // Vue depuis le début de l'axe : x vers la droite, y vers le haut.
    const d = sectionContour(p.contour.map((q) => ({ x: q.x * u.y - q.y * u.x, y: q.z })));
    const bout = (t: number) => plan({ x: u.x * t + u.y * d.milieu.x, y: u.y * t - u.x * d.milieu.x });
    return { start: bout(p.t0), end: bout(p.t1), width: d.largeur, height: d.hauteur, base: net(d.milieu.y - d.hauteur / 2), section: d.section };
  }
  return null;
}
const rectangleDroit = (c: readonly Vec3[]): boolean => c.every((p, i) => { const a = c[(i + 3) % 4]!, b = c[(i + 1) % 4]!; return Math.abs((p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) + (p.z - a.z) * (b.z - p.z)) < ARRONDI * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); });

/**
 * **Liste blanche** des données attachées à un objet qui passe : les seules connues pour ne rien dire de la position.
 * Une donnée absente de cette liste, même future, laisse l'objet dans la Planche (`objets-inconnus`).
 * La donnée `ifc` ne suffit pas : la classe et les contenants lus dans le fichier décident (`motifOrigine`, `objets-ifc`).
 */
const DONNEES_ADMISES: ReadonlySet<string> = new Set([
  CLE_DONNEES_IFC, CLE_ORIGINE_OBJETS, CLE_GRILLE_NIVEAUX_FACES, CLE_FACES_COUPE,
  "bois", "bois-assemblages", "bois-percages", "controles", "coordination-structure", "escaliers", "fabrication", "parois", "plans", "surfaces-programme", "surfaces-reglementaires", "toitures", "trame-axes",
]);
/** Champs connus d'un objet et de sa définition : un champ ajouté au modèle de la Planche se décide ici (typage exhaustif). */
const CHAMPS_OBJET: Record<keyof Occurrence, true> = {
  id: true, definition: true, transformation: true, materiau: true, balise: true, nom: true, donnees: true, masquee: true, verrouille: true, repere: true, niveau: true,
  statut: true, horsAccrochage: true, ifc: true, ouverture: true, copieDe: true,
};
const CHAMPS_DEFINITION: Record<keyof Modele["definitions"][Id], true> = {
  id: true, nom: true, genre: true, contenu: true, description: true, provenanceMetre: true, donnees: true, collerA: true, decouperOuverture: true, faceCamera: true, piece: true,
  dynamique: true, composantAgence: true, volumeCompose: true, classeIfc: true, proprietesIfc: true, panneau: true, classifications: true, calepinage: true,
};
/**
 * Classe lue dans le fichier IFC d'où vient l'objet, quand personne ne l'a choisie à la main ; un palier garde son type.
 * Une classe que Studio ne lit pas reste non déclarée : elle n'est ni remplacée ni devinée.
 */
function classeDuFichier(m: Modele, o: Occurrence): string | null {
  const d = donneesIfcDe(m, o), piece = o.ifc?.escalier && "type" in o.ifc.escalier ? o.ifc.escalier.type : null;
  const classe = o.ifc?.classe ?? d?.classe;
  if (!classe || classe.length > STUDIO_LIMITES_OUVRAGES.classe || !/^Ifc[A-Z][A-Za-z0-9]*$/.test(classe)) return null;
  return classe === "IfcSlab" && (piece === "LANDING" || d?.predefini === "LANDING") ? choixClasseIfc({ classe, predefini: "LANDING" }) : classe;
}
type Motif = MotifOrigine | "inconnu" | null;
/** Numéro de création d'un objet (« o350 » : 350) ; illisible : NaN. */
const numeroId = (id: string): number => Number(/^[a-z]+(\d+)$/.exec(id)?.[1] ?? NaN);
const objetDe = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** L'objet (ou sa définition) garde une trace d'un fichier IFC. */
const vientDIfc = (o: Occurrence | null, d: Modele["definitions"][Id] | undefined): boolean => !!o?.ifc || !!o?.donnees?.[CLE_DONNEES_IFC] || !!d?.donnees?.[CLE_DONNEES_IFC];

/**
 * La Planche réduite aux objets dont toutes les données sont connues et sans position, à toute profondeur ; les objets
 * du site et ceux à donnée inconnue sont comptés à part ; un groupe qui n'avait rien d'autre disparaît.
 */
export function sansSite(m: Modele): { modele: Modele; site: number; ifc: number; anciens: number; inconnus: number } {
  const designes = objetsDuSiteDesignes(m);
  const natifs = new Set(Object.values(m.annotations ?? {}).flatMap((f) => Object.values(objetDe(f)).flatMap((x) => { const o = objetDe(x)["occurrence"]; return typeof o === "string" ? [o] : []; })));
  const traits = (d: Modele["definitions"][Id] | undefined) => !!d && Object.keys(d.contenu.faces).length + Object.keys(d.contenu.aretes).length > 0;
  const portent = new Map<Id, boolean>();
  /** Groupe qui contient, à toute profondeur, un objet venu d'un fichier IFC. */
  const contientIfc = (id: Id): boolean => {
    const deja = portent.get(id);
    if (deja !== undefined) return deja;
    portent.set(id, false);
    const r = Object.values(m.definitions[id]?.contenu.occurrences ?? {}).some((o) => vientDIfc(o, m.definitions[o.definition]) || contientIfc(o.definition));
    portent.set(id, r);
    return r;
  };
  // Groupes de rangement d'un import et tout ce qu'ils posent : une forme sans trace y vient d'un objet éclaté.
  const rangement = new Set<Id>(), suivre = (id: Id): void => {
    if (rangement.has(id)) return;
    rangement.add(id);
    for (const o of Object.values(m.definitions[id]?.contenu.occurrences ?? {})) if (!vientDIfc(o, m.definitions[o.definition])) suivre(o.definition);
  };
  for (const [id, d] of Object.entries(m.definitions)) if (!vientDIfc(null, d) && contientIfc(id)) suivre(id);
  // Un import IFC antérieur a pu poser des objets sans aucune trace (GlobalId illisible) : tout objet sans trace créé avant
  // la fin de cet import est tenu pour inconnu ; un ouvrage de la Planche ou un objet dessiné ensuite ne l'est pas.
  const finAncien = Math.max(-1, ...Object.values(m.annotations?.correspondances ?? {}).filter((c) => c.format === "ifc" && !c.origines).map((c) => { const n = numeroId(c.id); return Number.isNaN(n) ? Infinity : n; }));
  const motifDe = (o: Occurrence): Motif => {
    const d = m.definitions[o.definition], cles = [...Object.keys(o.donnees ?? {}), ...Object.keys(d?.donnees ?? {})];
    const origines = originesObjet(o, d, designes);
    const motif = pireMotif([...origines, ...(traits(d) ? originesLibres(m, d) : [])]);
    if (motif) return motif;
    if (!origines.length && !natifs.has(o.id) && traits(d)) {
      if (rangement.has(o.definition)) return "ifc";
      if (finAncien >= 0 && !(numeroId(o.id) > finAncien)) return "ancien";
    }
    const connus = cles.every((k) => DONNEES_ADMISES.has(k)) && Object.keys(o).every((k) => Object.hasOwn(CHAMPS_OBJET, k)) && Object.keys(d ?? {}).every((k) => Object.hasOwn(CHAMPS_DEFINITION, k));
    return connus ? null : "inconnu";
  };
  const n = { site: 0, ifc: 0, ancien: 0, inconnu: 0 };
  const vides = new Set<Id>();
  const purger = (c: Contexte): Contexte => {
    const gardees = Object.entries(c.occurrences).filter(([, o]) => { const x = motifDe(o); if (x) n[x]++; return x === null && !vides.has(o.definition); });
    return gardees.length === Object.keys(c.occurrences).length ? c : { ...c, occurrences: Object.fromEntries(gardees) };
  };
  // Le contenu d'abord : une définition vidée de tout retire aussi les objets qui la posent.
  const definitions: Record<Id, Modele["definitions"][Id]> = {}, vues = new Set<Id>();
  const visiter = (id: Id): void => {
    const d = m.definitions[id];
    if (!d || vues.has(id)) return;
    vues.add(id);
    for (const o of Object.values(d.contenu.occurrences)) if (!motifDe(o)) visiter(o.definition);
    const contenu = purger(d.contenu);
    definitions[id] = contenu === d.contenu ? d : { ...d, contenu };
    if (contenu !== d.contenu && ![contenu.occurrences, contenu.faces, contenu.aretes].some((x) => Object.keys(x).length)) vides.add(id);
  };
  for (const o of Object.values(m.racine.occurrences)) if (!motifDe(o)) visiter(o.definition);
  const racine = purger(m.racine);
  // Une définition que plus rien ne pose (celle du terrain) sort aussi : ses traits seraient comptés.
  return { modele: n.site || n.ifc || n.ancien || n.inconnu ? { ...m, racine, definitions } : m, site: n.site, ifc: n.ifc, anciens: n.ancien, inconnus: n.inconnu };
}

/** Codes du bilan qui comptent des **objets** de la Planche ; chaque objet visible de la racine relève d'un seul, ou de `aVerifier`. */
export const CODES_OBJETS = {
  repris: ["murs", "dalles", "poteaux", "poutres", "ouvrages"],
  converti: ["angles-murs", "murs-ecart", "dalles-ecart", "poteaux-ecart", "poutres-ecart", "ouvrages-dalles", "formes-escaliers", "formes-toitures", "formes-lineaires", "formes-plaques", "formes-revetements", "formes-dalles", "formes-autres"],
  absent: ["formes-refusees", "objets-traits", "objets-masques", "objets-site", "objets-ifc", "objets-ifc-anciens", "objets-inconnus"],
} as const;

const FAMILLES_LUES = new Set(["materiaux", "scenes", "reglages", "niveaux", "locaux", "murs", "dalles", "guides", "cotes", "textes"]);
const nombreDe = (v: unknown): number => (v === null || v === undefined ? 0 : Array.isArray(v) ? v.length : typeof v === "object" ? Object.keys(v).length : 1);
/** Familles qui portent une position ou le contexte du site : nommées ensemble, jamais détaillées. */
const FAMILLES_UNIQUES = new Set(["repere", "enveloppe", "planDeVol", "parcoursVisite", "presentation", "exigencesBim", "zonesThermiques", "classementMetre", "schemasParametriques"]);

/**
 * Conversion d'une Planche lue (`lireModelePlanche`). `marque` : fin des identifiants Studio, tirée de l'identifiant de
 * la Planche (leur début, seul montré par les panneaux de Studio, distingue les ouvrages) ; deux conversions de la même Planche rendent les mêmes identifiants (mise à jour, lot IP-2).
 */
export function convertirPlanche(lue: Modele, marque: string): ConversionPlanche {
  // Seules la base et la variante active partent dans Studio, comme dans les quantités et les exports.
  lue = modeleCompte(lue);
  const r = convertir(lue, marque, true);
  if (r.statut !== "refuse" || r.motif !== "limites") return r;
  // Trop d'objets pour une étude : le reste du dessin passe, l'import IFC reste groupé, et le bilan le dit.
  const groupee = convertir(lue, marque, false);
  return groupee.statut === "pret" ? groupee : r;
}

function convertir(lue: Modele, marque: string, ouvrirGroupes: boolean): ConversionPlanche {
  const { modele: purge, site, ifc, anciens, inconnus } = sansSite(lue);
  // Après le retrait du site, jamais avant : un groupe ne s'ouvre que sur ce qui a le droit de passer.
  const ouverts = degrouperImportsIfc(purge), m = ouvrirGroupes ? ouverts.modele : purge;
  const an = m.annotations;
  const maillages = maillagesPlanche(m);
  const objetsMailles = maillages.filter((g) => g.id !== "racine" && g.triangles.length);
  if (!objetsMailles.length && !nombreDe(an?.locaux) && !nombreDe(an?.scenes)) return { statut: "refuse", motif: "vide" };
  const loin = (x: number, y: number) => Math.abs(x) > COORDONNEE_LOCALE_MAX || Math.abs(y) > COORDONNEE_LOCALE_MAX;
  if (maillages.some((g) => g.positions.some((_, i) => i % 3 === 0 && loin(g.positions[i]!, g.positions[i + 1]!)))
    || Object.values(an?.scenes ?? {}).some((s) => loin(s.position.x, s.position.y) || loin(s.cible.x, s.cible.y))) return { statut: "refuse", motif: "position" };

  const repris = new Compte(), converti = new Compte(), absent = new Compte();
  const id = (x: string) => `${x}-${marque}`;
  const elements: Element[] = [], contenants: StudioCommand[] = [];
  const calqueNiveau = (n: Id) => id(`calque-${n}`);
  const connus = new Set<Id>();
  for (const n of niveauxTries(m)) {
    connus.add(n.id);
    const l: StudioCommand[] = [
      { toolId: "studio.niveau.definir", params: { id: id(n.id), nom: n.nom, cote: net(n.altitude) } },
      { toolId: "studio.calque.creer", params: { id: calqueNiveau(n.id), name: n.nom.slice(0, STUDIO_LIMITS.layerName), visible: true, locked: false } },
    ];
    contenants.push(...l);
    elements.push({ commandes: l, nom: n.nom.trim(), lignes: [["repris", "niveaux"]] });
  }
  const lieu = (o: Occurrence | undefined) => (o?.niveau && connus.has(o.niveau) ? { layerId: calqueNiveau(o.niveau), niveauId: id(o.niveau) } : {});
  const vierge = newStudioDocument("conversion"), socle = contenants.length ? applyStudioCommands(vierge, contenants) : vierge;
  /** Commandes acceptées par le modèle Studio, et le document qui les porte ; null : refusées, rien n'est ajouté. */
  const essayer = (l: StudioCommand[]): StudioDocument | null => { try { return applyStudioCommands(socle, l); } catch { return null; } };
  const mesureStudio = (doc: StudioDocument, cible: string): Mesure | null => {
    const g = (studioMesh3d(doc).architecture ?? []).find((x) => x.id === cible);
    return g ? mesurer(g.vertices, g.triangles) : null;
  };

  const occurrences = m.racine.occurrences;
  const parOccurrence = new Map(objetsMailles.map((g) => [g.id as Id, g]));
  const poses = new Map<Id, string>();
  const fiches = objetsDesFiches(m), prouve = (o: Occurrence | undefined) => !!o && prouveOuvrage(m, ouverts.origines.get(o.id) ?? o, fiches);
  const nomDe = (o: Occurrence | undefined) => (o?.nom ?? m.definitions[o?.definition ?? ""]?.nom ?? "").trim();
  /** Objet typé : retenu s'il est accepté ; « repris » si Studio le reconstruit à l'identique, sinon « converti ». */
  const typer = (occ: Id, cible: string, l: StudioCommand[], code: string, o: { biais?: boolean; reference?: Mesure; lignes?: Element["lignes"] } = {}): boolean => {
    const g = parOccurrence.get(occ), doc = g ? essayer(l) : null, s = doc ? mesureStudio(doc, cible) : null;
    if (!g || !s) return false;
    const corps = souder(g), p = o.reference ?? mesurer(corps.sommets, corps.faces);
    poses.set(occ, cible);
    elements.push({ commandes: l, prouve: prouve(occurrences[occ]), nom: nomDe(occurrences[occ]), lignes: [o.biais && memeVolume(p, s) ? ["converti", "angles-murs"] : identiques(p, s) ? ["repris", code] : ["converti", `${code}-ecart`, s.volume - p.volume], ...(o.lignes ?? [])] });
    return true;
  };

  const JUSTIFICATION = { axe: "center", interieur: "right", exterieur: "left" } as const;
  for (const w of Object.values(an?.murs ?? {})) {
    const g = parOccurrence.get(w.occurrence);
    if (!g || !w.axe.length) continue;
    const corps = axeDuCorps(w, souder(g));
    // Le corps passe alors en forme, tel qu'il est dessiné.
    if (!corps) { absent.ajouter("baies-mur-forme", w.baies?.length ?? 0); continue; }
    const { axe, decalage, biais } = corps, o = occurrences[w.occurrence], cible = id(w.id), baies = w.baies ?? [];
    const points = axe.map(plan);
    if (w.ferme && points.length > 2) points.push({ ...points[0]! });
    const pose = typer(w.occurrence, cible, [
      { toolId: "studio.architecture.mur", params: { id: cible, type: "wall", ...lieu(o), axis: points, thickness: w.epaisseur, height: w.hauteur, base: net(w.axe[0]!.z), justification: JUSTIFICATION[w.reference] } },
      ...baies.map((b): StudioCommand => ({ toolId: "studio.architecture.ouverture", params: { id: id(`${w.id}-${b.id}`), type: "opening", hostId: cible, position: net(b.distance - decalage), width: b.largeur, height: b.hauteur, sill: b.allege, ...(b.genre === "porte" || b.genre === "fenetre" ? { kind: b.genre } : { kind: "baie" as const }) } })),
    ], "murs", { biais, lignes: baies.map((b) => ["repris", b.genre === "porte" ? "portes" : b.genre === "fenetre" ? "fenetres" : "baies"]) });
    if (!pose) absent.ajouter("baies-mur-forme", baies.length);
    absent.ajouter("sens-ouverture", baies.length);
    if (w.couches?.length) absent.ajouter("couches-mur");
  }
  // Vides qui se touchent : réunis quand la surface nette reste un contour simple ; sinon la dalle passe en forme.
  const dallesEnForme = new Set<Id>();
  for (const d of Object.values(an?.dalles ?? {})) {
    const nette = surfaceNetteDalle(d.contour.map(plan), d.tremies.map((t) => t.map(plan)));
    if (nette.motif) { dallesEnForme.add(d.occurrence); continue; }
    const [contour, ...vides] = nette.reunis ? nette.anneaux : [d.contour.map(plan), ...d.tremies.map((t) => t.map(plan))];
    const cible = id(d.id), haut = d.contour[0]?.z ?? 0, base = net(haut - d.epaisseur);
    // Référence déclarée (contour, vides, épaisseur) : elle ne dépend pas de la triangulation du dessin.
    const xs = d.contour.map((p) => p.x), ys = d.contour.map((p) => p.y);
    const reference: Mesure = { volume: (aire(d.contour) - d.tremies.reduce((t, v) => t + aire(v), 0)) * d.epaisseur, min: [Math.min(...xs), Math.min(...ys), haut - d.epaisseur], max: [Math.max(...xs), Math.max(...ys), haut] };
    typer(d.occurrence, cible, [{ toolId: "studio.structure.element", params: { id: cible, type: "slab", ...lieu(occurrences[d.occurrence]), contour: contour!, ...(vides.length ? { holes: vides } : {}), thickness: d.epaisseur, base } }], "dalles", { reference });
  }

  const escaliers = new Set([...Object.values(an?.escaliers ?? {}), ...Object.values(an?.escaliersV2 ?? {})].map((e) => (e as { occurrence?: Id }).occurrence));
  const toitures = new Set(Object.values(an?.toitures ?? {}).map((t) => (t as { occurrence?: Id }).occurrence));
  const NATURES: Readonly<Record<string, string>> = { IfcMember: "formes-lineaires", IfcPlate: "formes-plaques", IfcCovering: "formes-revetements" };
  const ouvrages = new Map<Element, StudioCorpsFerme>();
  for (const g of objetsMailles) {
    const occ = g.id as Id, o = occurrences[occ];
    if (poses.has(occ) || !o) continue;
    const declaree = m.definitions[o.definition]?.classeIfc, classe = declaree && choixClasseIfc(declaree), lue = classe ? null : classeDuFichier(m, o), cible = id(occ), corps = souder(g);
    if (classe === "IfcColumn") {
      const s = sectionPoteau(corps) ?? poteauContour(corps);
      if (s && typer(occ, cible, [{ toolId: "studio.structure.element", params: { id: cible, type: "column", ...lieu(o), ...s } }], "poteaux")) continue;
    }
    if (classe === "IfcBeam") {
      const s = poutreContour(corps);
      if (s && typer(occ, cible, [{ toolId: "studio.structure.element", params: { id: cible, type: "beam", ...lieu(o), ...s } }], "poutres")) continue;
    }
    const forme = recoudre(corps), nom = nomDe(o), dalle = dallesEnForme.has(occ);
    const poser = (ouvrage: StudioOuvrage | null): StudioCommand | null => {
      const c: StudioCommand = { toolId: "studio.subdivision.creer", params: { id: cible, type: "surface-subdivision", ...lieu(o), ...(ouvrage ? { ouvrage } : {}), sommets: forme.sommets, faces: forme.faces, niveau: 0 } };
      return essayer([c]) ? c : null;
    };
    // Ouvrage (IP-4a) : volume fermé, avec le nom, la classe et le type que la Planche déclare. La classe n'est jamais
    // déduite du nom ; seule une dalle, dessinée comme telle dans la Planche, a la sienne.
    const L = STUDIO_LIMITES_OUVRAGES, type = declaree?.type?.trim();
    const ouvrage = poser({ nom: (nom || "Ouvrage sans nom").slice(0, L.nom), classe: classe ?? lue ?? (dalle ? "IfcSlab" : null), ...(lue ? { origineClasse: "ifc" as const } : {}), type: type ? type.slice(0, L.type) : null });
    const c = ouvrage ?? poser(null);
    if (!c) { absent.nommer("formes-refusees", nom); continue; }
    poses.set(occ, cible);
    const lignes: Element["lignes"] = !ouvrage
      ? [["converti", dalle ? "formes-dalles" : escaliers.has(occ) || /^escalier\b/i.test(g.nom) ? "formes-escaliers" : toitures.has(occ) ? "formes-toitures" : NATURES[classe ?? lue ?? ""] ?? "formes-autres"]]
      : dalle ? [["converti", "ouvrages-dalles"]] : [["repris", "ouvrages"], ...(classe || lue ? [] : ([["repris", "ouvrages-sans-classe"]] satisfies Element["lignes"]))];
    // Pourquoi cette forme n'est pas un ouvrage : Studio ne compte qu'un volume fermé, au nom et à la classe lisibles.
    if (!ouvrage) lignes.push(["converti", (studioVolumeSubdivision(c.params as unknown as StudioSurfaceSubdivision) ?? 0) > 0 ? "declaration-refusee" : "sans-volume"]);
    const element: Element = { commandes: [c], prouve: prouve(o), nom, lignes };
    elements.push(element);
    if (ouvrage) {
      const forme = c.params as unknown as StudioSurfaceSubdivision;
      ouvrages.set(element, { id: cible, sommets: forme.sommets, faces: forme.faces, volume: studioVolumeSubdivision(forme) ?? 0 });
    }
  }
  absent.ajouter("objets-masques", Object.values(occurrences).filter((o) => o.masquee).length);
  absent.ajouter("objets-traits", Object.values(occurrences).filter((o) => !o.masquee && !parOccurrence.has(o.id)).length);
  absent.ajouter("objets-site", site);
  absent.ajouter("objets-ifc", ifc);
  absent.ajouter("objets-ifc-anciens", anciens);
  absent.ajouter("objets-inconnus", inconnus);
  if (ouvrirGroupes) converti.ajouter("etages-ifc", ouverts.etages);
  else absent.ajouter("imports-ifc-groupes", ouverts.groupes);

  // Identifiant tiré de l'objet Studio, pas de l'occurrence : poser une baie dans un mur renouvelle son occurrence.
  // Couleurs : la matière de l'objet, sinon celle qui couvre la plus grande aire. Seule la couleur passe.
  let apparences = 0, principales = 0;
  const matieresPosees = new Map<Element, Id>();
  const typees = new Set(elements.flatMap((e) => e.commandes.flatMap((c) => (c.toolId === "studio.subdivision.creer" ? [] : [(c.params as { id: string }).id]))));
  const couleursDeFormes = couleurDeFormeAdmise();
  for (const [occ, cible] of poses) {
    const o = occurrences[occ]!, d = m.definitions[o.definition], aires = new Map<Id | undefined, number>();
    if (d) matieresDe(m, d.contenu, o.materiau, aires);
    const [principale] = [...aires].sort((a, b) => b[1] - a[1])[0] ?? [o.materiau];
    if (aires.size > 1) principales++;
    const mat = principale ? an?.materiaux[principale] : undefined;
    if (!mat) continue;
    if (!/^#[0-9a-f]{6}$/i.test(mat.couleur) || apparences >= STUDIO_LIMITES_SCENES.apparences || (!typees.has(cible) && !couleursDeFormes)) { absent.ajouter("couleurs-refusees"); continue; }
    const translucide = mat.opacite !== undefined && mat.opacite < 1;
    const e: Element = { commandes: [{ toolId: "studio.apparence.definir", params: { id: `couleur-${cible}`, type: "appearance", target: { kind: "object", id: cible }, color: mat.couleur.toLowerCase(), ...(translucide ? { finish: "glass" as const } : {}) } }], lignes: translucide ? [["converti", "transparences"]] : [] };
    apparences++;
    matieresPosees.set(e, mat.id);
    elements.push(e);
  }
  absent.ajouter("noms-matieres", nombreDe(an?.materiaux));
  absent.ajouter("textures-matieres", Object.values(an?.materiaux ?? {}).filter((x) => x.texture || x.motif || x.parametrique).length);

  // Locaux (IP-4b) : contour, vides et déclaration, rangés avec leur niveau ; surface recalculée par Studio et comparée.
  for (const l of locauxTries(m)) {
    const q = mesurerLocal(m, l), pos = solDuLocal(m, l);
    if (q.etat !== "ferme" || !pos) { absent.ajouter("locaux-ouverts"); continue; }
    const cible = id(l.id), niveau = q.niveau && connus.has(q.niveau.id) ? { layerId: calqueNiveau(q.niveau.id), niveauId: id(q.niveau.id) } : {};
    const local: StudioCommand = { toolId: "studio.dessin.polyligne", params: { id: cible, type: "polyline", ...niveau, points: pos.exterieur.map(plan), closed: true, local: {
      numero: l.numero, nom: l.nom, usage: l.usage?.trim() ? l.usage : null, vides: pos.trous.map((v) => v.map(plan)), base: net(q.altitude!), surfaceSource: q.surface! > 0 ? net(q.surface!) : null,
      hauteur: q.hauteur !== null ? net(q.hauteur) : null, origineHauteur: q.origineHauteur,
    } } };
    const pose = essayer([local])?.objects.find((o) => o.id === cible), surface = pose?.type === "polyline" ? studioSurfaceLocal(pose) : null;
    if (!pose) { absent.ajouter("locaux-ouverts"); continue; }
    const pareil = surface !== null && Math.abs(surface - q.surface!) <= STUDIO_ECART_SURFACE_LOCAL;
    elements.push({ commandes: [local], nom: `${l.numero} ${l.nom}`.trim(), lignes: [[pareil ? "repris" : "converti", pareil ? "locaux" : "locaux-surface"], ...(q.hauteur === null ? [["absent", "hauteurs-locaux"] as [keyof BilanPlanche, string]] : [])] });
  }

  const visibles = [...connus].map(calqueNiveau);
  let scenes = 0;
  for (const s of Object.values(an?.scenes ?? {}).sort((a, b) => (a.ordre ?? Infinity) - (b.ordre ?? Infinity) || (a.id < b.id ? -1 : 1))) {
    const point = (p: Vec3) => ({ x: net(p.x), y: net(p.y), z: net(p.z) });
    const distance = Math.hypot(s.position.x - s.cible.x, s.position.y - s.cible.y, s.position.z - s.cible.z);
    const c: StudioCommand = { toolId: "studio.scene.creer", params: {
      id: id(s.id), type: "scene", frame: "local-3d", name: s.nom,
      camera: s.projection === "perspective"
        ? { projection: "perspective", position: point(s.position), target: point(s.cible), fov: s.champDeVision }
        : { projection: "orthographic", position: point(s.position), target: point(s.cible), height: 2 * distance * Math.tan((s.champDeVision * Math.PI) / 360) },
      visibleLayers: ["default", ...visibles], displayMode: "shaded-edges",
    } };
    if (scenes >= STUDIO_LIMITES_SCENES.scenes || !essayer([c])) { absent.ajouter("scenes-refusees"); continue; }
    scenes++;
    elements.push({ commandes: [c], nom: s.nom.trim(), lignes: [["repris", "scenes"], ...(s.ombres !== undefined || s.soleil ? [["absent", "ombres-scenes"] as const] : []), ...(s.etat || s.repere ? [["absent", "etats-scenes"] as const] : [])].map((x) => [...x]) as Element["lignes"] });
  }

  // Tout le reste est compté, y compris une famille que ce convertisseur ne connaît pas encore.
  absent.ajouter("surfaces-libres", Object.values(m.racine.faces).filter((f) => !f.masquee && !Object.values(an?.locaux ?? {}).some((l) => l.face === f.id)).length);
  const omis = omisExport(m);
  absent.ajouter("traits-libres", omis.aretesLibres);
  absent.ajouter("annotations", omis.annotations);
  // L'objet d'un escalier ou d'une toiture est déjà compté : sa fiche ne l'est pas une seconde fois.
  const fichesHors = (v: unknown): number => nombreDe(v) - (v && typeof v === "object" ? Object.values(v).filter((x) => Object.hasOwn(occurrences, (x as { occurrence?: Id } | null)?.occurrence ?? "")).length : 0);
  for (const [famille, v] of Object.entries(an ?? {})) if (!FAMILLES_LUES.has(famille)) absent.ajouter(`famille:${famille}`, FAMILLES_UNIQUES.has(famille) ? Math.min(1, nombreDe(v)) : fichesHors(v));
  if (an?.reglages?.emplacement) absent.ajouter("emplacement");
  if (an?.reglages?.pointDeBase) absent.ajouter("point-de-base");

  // Noms de la Planche, pour nommer un ouvrage à son propriétaire (IP-2) : l'étude ne garde que celui des ouvrages (IP-4a).
  const noms: Record<string, string> = {};
  for (const [occ, cible] of poses) { const nom = nomDe(occurrences[occ]); if (nom) noms[cible] = nom; }
  for (const w of Object.values(an?.murs ?? {})) for (const b of w.baies ?? []) if (b.repere?.trim()) noms[id(`${w.id}-${b.id}`)] = b.repere.trim();

  const { office, aVerifier } = trier(elements, aContenuSite(lue));
  const toutes = ranger(office), reste = ranger(aVerifier);
  if (![...toutes, ...reste].some((c) => GENRES_COMMANDES[c.toolId] !== "contenant")) return { statut: "refuse", motif: "vide" };
  try { applyStudioCommands(vierge, [...toutes, ...reste]); } catch { return { statut: "refuse", motif: "limites" }; }
  const comptes = { repris, converti, absent }, listes = (c: typeof comptes): BilanPlanche => ({ repris: c.repris.liste(), converti: c.converti.liste(), absent: c.absent.liste() });
  const compter = (l: readonly Element[], c: typeof comptes) => { for (const e of l) for (const [section, code, ecart] of e.lignes) c[section].ajouter(code, 1, ecart); };
  const matieres = (l: readonly Element[]) => new Set(l.flatMap((e) => matieresPosees.get(e) ?? []));
  compter(office, comptes);
  const superposes = (l: readonly Element[]) => studioSuperpositions(l.flatMap((e) => ouvrages.get(e) ?? [])), enOffice = superposes(office);
  repris.ajouter("ouvrages-superposes", enOffice.superpositions.length);
  repris.ajouter("superpositions-non-evaluees", enOffice.nonEvaluees);
  repris.ajouter("couleurs", matieres(office).size);
  converti.ajouter("couleurs-principales", principales);
  const compris = aVerifier.filter((e) => e.nom !== undefined);
  if (!compris.length) return { statut: "pret", noms, commandes: toutes, objets: compterObjets(toutes), bilan: listes(comptes) };
  const enPlus = { repris: new Compte(), converti: new Compte(), absent: new Compte() };
  compter(aVerifier, enPlus);
  const avecTout = superposes(elements);
  enPlus.repris.ajouter("ouvrages-superposes", avecTout.superpositions.length - enOffice.superpositions.length);
  enPlus.repris.ajouter("superpositions-non-evaluees", avecTout.nonEvaluees - enOffice.nonEvaluees);
  enPlus.repris.ajouter("couleurs", matieres(elements).size - matieres(office).size);
  return { statut: "pret", noms, commandes: toutes, objets: compterObjets(toutes), bilan: listes(comptes), aVerifier: {
    nombre: compris.length, volumes: compris.filter((e) => e.commandes.some((c) => c.toolId === "studio.subdivision.creer")).length, objets: compterObjets(reste),
    noms: compris.flatMap((e) => (e.nom ? [e.nom] : [])), commandes: reste, bilan: listes(enPlus), elements: aVerifier.map((e) => ({ commandes: e.commandes, compte: e.nom !== undefined, ...(e.nom ? { nom: e.nom } : {}) })),
  } };
}

/** Studio accepte-t-il une couleur posée sur une forme (surface de subdivision) ? Lu dans le modèle, jamais supposé. */
function couleurDeFormeAdmise(): boolean {
  try {
    applyStudioCommands(newStudioDocument("essai"), [
      { toolId: "studio.subdivision.creer", params: { id: "f", type: "surface-subdivision", sommets: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }], faces: [[0, 1, 2]], niveau: 0 } },
      { toolId: "studio.apparence.definir", params: { id: "a", type: "appearance", target: { kind: "object", id: "f" }, color: "#000000" } },
    ]);
    return true;
  } catch { return false; }
}

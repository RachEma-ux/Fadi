import type { OmbresEtude } from "@parcours/domain-model";
import type { vues } from "./choix";
import { blocObstacle, coinsObstacle, ombreAuNiveau, type Point3 } from "./ombres";

/**
 * Vues d'un résultat de l'étude : fonctions pures qui projettent une scène déjà calculée. Rien n'y est mesuré ni recalculé,
 * et une vue que le résultat ne permet pas rend son motif au lieu d'un dessin.
 */
export type VueEtude = (typeof vues)[number];

export interface Direction { readonly azimut: number; readonly hauteur: number }
/** `visible` : `false` quand un obstacle cache le soleil, `null` ou absent quand rien ne permet de le dire. */
export interface PointCourse extends Direction { readonly visible?: boolean | null }
export interface SceneSolaire {
  /** `null` : trajectoire seule, vue depuis la position du site. */
  readonly ombres: OmbresEtude | null;
  readonly course: readonly PointCourse[];
  /** Direction à l'instant choisi, ou `null` si l'instant n'est pas évalué. */
  readonly soleil: Direction | null;
}

export type MotifVue = "obstacles" | "soleil" | "contour" | "contourPerspective" | "valeurs" | "profil" | "champ";

/** Ce qui empêche de dessiner cette scène dans cette vue. */
export function motifVueScene(vue: VueEtude, { ombres, soleil }: SceneSolaire): MotifVue | null {
  if (["Coupe", "Éclaté", "Empilement", "Rayons X", "Façade"].includes(vue) && !ombres?.obstacles.length) return "obstacles";
  return vue === "Coupe" && !(soleil && soleil.hauteur > 0) ? "soleil" : null;
}

export type Trait = "sol" | "ombre" | "toit" | "mur" | "transparent" | "coupe" | "course" | "cachee" | "rayon" | "guide" | "horizon" | "recepteur" | "soleil";
export interface Trace {
  readonly trait: Trait;
  readonly points: readonly (readonly [number, number])[];
  /** Obstacle dessiné, pour le nommer. */
  readonly obstacle?: string;
}
export interface Dessin {
  readonly traces: readonly Trace[];
  /** Cadre du dessin : gauche, haut, largeur, hauteur. */
  readonly cadre: readonly [number, number, number, number];
  /** Longueur d'un mètre, seulement quand elle est la même partout dans le dessin. */
  readonly metre: number | null;
  readonly nord: "haut" | null;
}

const RAD = Math.PI / 180;
/** Demi-largeur du dessin. */
const TAILLE = 100;
const RAYON_MIN = 10;
const PRES = 0.02;

const versDirection = ({ azimut, hauteur }: Direction, r: number): Point3 =>
  ({ x: r * Math.sin(azimut * RAD) * Math.cos(hauteur * RAD), y: r * Math.cos(azimut * RAD) * Math.cos(hauteur * RAD), z: r * Math.sin(hauteur * RAD) });

/** Repère de l'écran d'une caméra qui regarde vers `azimut`, plongeant de `pente` degrés. */
function repere(azimut: number, pente: number) {
  const [sa, ca, sp, cp] = [Math.sin(azimut * RAD), Math.cos(azimut * RAD), Math.sin(pente * RAD), Math.cos(pente * RAD)];
  return ({ x, y, z }: Point3): Point3 => ({ x: x * ca - y * sa, y: (x * sa + y * ca) * sp + z * cp, z: (x * sa + y * ca) * cp - z * sp });
}

type Projection = (points: readonly Point3[], ferme: boolean) => [number, number][];

/** Coupe un tracé par le plan juste devant la caméra ; sans cela, ce qui est derrière elle se dessinerait à l'envers. */
function devant(points: readonly Point3[], ferme: boolean): Point3[] {
  const sortie: Point3[] = [];
  const fin = ferme ? points.length : points.length - 1;
  if (!ferme && points[0] && points[0].z >= PRES) sortie.push(points[0]);
  for (let i = 0; i < fin; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    if ((a.z >= PRES) !== (b.z >= PRES)) {
      const t = (PRES - a.z) / (b.z - a.z);
      sortie.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), z: PRES });
    }
    if (b.z >= PRES) sortie.push(b);
  }
  return sortie;
}

/** Morceaux continus de la course : la nuit la coupe, un obstacle en change le trait. Deux morceaux qui se suivent se touchent. */
export function morceauxCourse<P extends PointCourse>(course: readonly P[]): { cachee: boolean; points: P[] }[] {
  const sortie: { cachee: boolean; points: P[] }[] = [];
  let precedent: P | null = null;
  for (const p of course) {
    if (p.hauteur <= 0) { precedent = null; continue; }
    const cachee = p.visible === false, dernier = sortie[sortie.length - 1];
    if (precedent && dernier!.cachee === cachee) dernier!.points.push(p);
    else sortie.push({ cachee, points: precedent ? [precedent, p] : [p] });
    precedent = p;
  }
  return sortie.filter(m => m.points.length > 1);
}

/** Rayon de la scène, en mètres : tout ce qui est saisi y tient, et la course se dessine sur sa sphère. */
export function rayonScene({ ombres }: SceneSolaire): number {
  if (!ombres) return RAYON_MIN;
  const { recepteur, obstacles } = ombres;
  return Math.max(RAYON_MIN, ...obstacles.flatMap(o => blocObstacle(o).sommets.map(p =>
    1.15 * Math.hypot(p.x - recepteur.est, p.y - recepteur.nord, p.z - recepteur.altitude))));
}

export function dessinerScene(scene: SceneSolaire, vue: VueEtude, orientation: number): Dessin | null {
  if (motifVueScene(vue, scene)) return null;
  const { ombres, soleil } = scene;
  const r = rayonScene(scene), k = TAILLE / r;
  const obstacles = ombres?.obstacles ?? [];
  const centre = ombres ? { x: ombres.recepteur.est, y: ombres.recepteur.nord, z: ombres.recepteur.altitude } : { x: 0, y: 0, z: 0 };
  const local = (p: Point3): Point3 => ({ x: p.x - centre.x, y: p.y - centre.y, z: p.z - centre.z });
  const leve = soleil && soleil.hauteur > 0 ? soleil : null;
  if (vue === "Coupe") return coupe(scene, r, k);

  const immersif = vue === "Visite virtuelle";
  const [azimut, pente] = vue === "Plan 2D" ? [0, 90] : vue === "Façade" ? [orientation, 0] : immersif ? [orientation, -25] : [orientation, 35];
  const ecran = repere(azimut, pente);
  const recul = 3 * r;
  const projeter: Projection = (points, ferme) => {
    const vus = points.map(ecran);
    if (immersif) return devant(vus.map(p => ({ x: p.x / r, y: p.y / r, z: p.z / r })), ferme).map(p => [TAILLE * p.x / p.z, -TAILLE * p.y / p.z]);
    return vus.map(p => {
      const e = vue === "Perspective" ? recul / (recul + p.z) : 1;
      return [k * p.x * e, -k * p.y * e];
    });
  };
  const traces: Trace[] = [];
  const poser = (trait: Trait, points: readonly Point3[], ferme: boolean, obstacle?: string) => {
    const vus = projeter(points, ferme);
    if (vus.length > (ferme ? 2 : 1) || (trait === "recepteur" || trait === "soleil") && vus.length === 1) traces.push({ trait, points: vus, ...(obstacle ? { obstacle } : {}) });
  };
  const ombre = (o: (typeof obstacles)[number], dz: number) =>
    leve ? ombreAuNiveau(o, centre.z, leve.azimut, leve.hauteur).map(p => borne({ x: p.x - centre.x, y: p.y - centre.y, z: dz }, 1.6 * r)) : [];
  const cadreSol = (dz: number): Point3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: x! * r, y: y! * r, z: dz }));
  const courses = (trace: (d: Direction) => Point3) => { for (const m of morceauxCourse(scene.course)) poser(m.cachee ? "cachee" : "course", m.points.map(trace), false); };

  if (vue === "Empilement") {
    // Trois feuilles au même cadre, l'une au-dessus de l'autre : les emprises, leurs ombres, puis la course vue de dessus.
    const pas = 1.1 * r;
    const feuille = (rang: number) => { poser("sol", cadreSol(rang * pas), true); poser("recepteur", [{ x: 0, y: 0, z: rang * pas }], false); };
    feuille(0);
    for (const o of obstacles) poser("toit", coinsObstacle(o).map(p => ({ ...local({ ...p, z: 0 }), z: 0 })), true, o.id);
    feuille(1);
    for (const o of obstacles) poser("ombre", ombre(o, pas).map(p => borne(p, r)), true, o.id);
    feuille(2);
    courses(d => ({ ...versDirection(d, r), z: 2 * pas }));
    if (leve) poser("soleil", [{ ...versDirection(leve, r), z: 2 * pas }], false);
    return encadrer(traces, null);
  }

  const eclate = vue === "Éclaté", dzObstacles = eclate ? 0.7 * r : 0, dzCourse = eclate ? 1.4 * r : 0;
  if (immersif) poser("horizon", Array.from({ length: 61 }, (_, i) => versDirection({ azimut: azimut - 80 + i * 160 / 60, hauteur: 0 }, r)), false);
  else if (vue !== "Façade") poser("sol", cadreSol(0), true);
  if (!immersif) for (const o of obstacles) poser("ombre", ombre(o, 0), true, o.id);
  if (eclate) for (const o of obstacles) {
    const [p] = coinsObstacle(o);
    poser("guide", [local({ ...p!, z: o.bas }), { ...local({ ...p!, z: o.bas }), z: o.bas - centre.z + dzObstacles }], false, o.id);
  }
  const faces = obstacles.flatMap(o => {
    const { sommets, faces } = blocObstacle(o);
    return faces.map(({ cle, indices }) => {
      const points = indices.map(i => { const p = local(sommets[i]!); return { ...p, z: p.z + dzObstacles }; });
      return { o, cle, points, profondeur: points.reduce((s, p) => s + ecran(p).z, 0) / points.length };
    });
  }).sort((a, b) => b.profondeur - a.profondeur);
  for (const { o, cle, points } of faces) poser(vue === "Rayons X" ? "transparent" : cle === "toit" ? "toit" : "mur", points, true, o.id);
  courses(d => { const p = versDirection(d, r); return { ...p, z: p.z + dzCourse }; });
  if (leve) {
    const p = versDirection(leve, r);
    if (!immersif && !eclate) poser("rayon", [{ x: 0, y: 0, z: 0 }, p], false);
    poser("soleil", [{ ...p, z: p.z + dzCourse }], false);
  }
  if (!immersif) poser("recepteur", [{ x: 0, y: 0, z: 0 }], false);
  if (immersif) return { traces, cadre: [-1.2 * TAILLE, -TAILLE, 2.4 * TAILLE, 2 * TAILLE], metre: null, nord: null };
  return encadrer(traces, vue === "Plan 2D" || vue === "Façade" ? k : null, vue === "Plan 2D" ? "haut" : null);
}

/** Une ombre très longue s'arrête au bord du dessin ; elle ne le rapetisse pas. */
const borne = (p: Point3, max: number): Point3 => ({ x: Math.max(-max, Math.min(max, p.x)), y: Math.max(-max, Math.min(max, p.y)), z: p.z });

/** Plan vertical qui passe par le récepteur et le soleil : à droite, vers le soleil. */
function coupe({ ombres, soleil }: SceneSolaire, r: number, k: number): Dessin {
  const { recepteur, obstacles } = ombres!;
  const { azimut, hauteur } = soleil!;
  const [sx, sy] = [Math.sin(azimut * RAD), Math.cos(azimut * RAD)];
  const traces: Trace[] = [{ trait: "horizon", points: [[-TAILLE, 0], [TAILLE, 0]] }];
  for (const o of obstacles) {
    const coins = coinsObstacle(o).map(p => ({ x: p.x - recepteur.est, y: p.y - recepteur.nord }));
    const distances = coins.flatMap((a, i) => {
      const b = coins[(i + 1) % 4]!, ea = a.x * sy - a.y * sx, eb = b.x * sy - b.y * sx;
      if (ea === eb || ea > 0 === eb > 0 && ea !== 0 && eb !== 0) return [];
      const t = ea / (ea - eb);
      return t < 0 || t > 1 ? [] : [(a.x + t * (b.x - a.x)) * sx + (a.y + t * (b.y - a.y)) * sy];
    });
    if (distances.length < 2) continue;
    const [d1, d2] = [k * Math.min(...distances), k * Math.max(...distances)], [bas, haut] = [-k * (o.bas - recepteur.altitude), -k * (o.haut - recepteur.altitude)];
    traces.push({ trait: "coupe", points: [[d1, bas], [d2, bas], [d2, haut], [d1, haut]], obstacle: o.id });
  }
  const fin: [number, number] = [k * r * Math.cos(hauteur * RAD), -k * r * Math.sin(hauteur * RAD)];
  traces.push({ trait: "rayon", points: [[0, 0], fin] }, { trait: "soleil", points: [fin] }, { trait: "recepteur", points: [[0, 0]] });
  return encadrer(traces, k);
}

function encadrer(traces: Trace[], metre: number | null, nord: "haut" | null = null): Dessin {
  const points = traces.flatMap(t => t.points);
  const [xs, ys] = [points.map(p => p[0]), points.map(p => p[1])];
  const marge = 10, [x, y] = [Math.min(...xs) - marge, Math.min(...ys) - marge];
  return { traces, cadre: [x, y, Math.max(...xs) + marge - x, Math.max(...ys) + marge - y], metre, nord };
}

/** Résultat des autres familles : ce qu'il est, quand il ne se dessine pas dans la vue choisie. */
export function motifVueFamille(famille: number, vue: VueEtude): MotifVue | null {
  // Situation, Trajectoires solaires et Ombres ont leurs propres vues ; les familles 14 à 16 renvoient à un autre onglet.
  if (famille === 0 || famille === 8 || famille === 9 || famille > 12) return null;
  if (famille === 2) return vue === "Coupe" || vue === "Plan 2D" ? null : "profil";
  if (famille === 10) return vue === "Plan 2D" ? null : "champ";
  return vue === "Plan 2D" ? null : "valeurs";
}

/** Contour plat vu de biais : la même figure, tournée d'un huitième de tour puis aplatie. Aucun point n'est recalculé. */
export const AXONOMETRIE_CONTOUR = "translate(110 110) scale(.7 .4) rotate(-45) translate(-110 -110)";
export function motifVueContour(vue: VueEtude): MotifVue | null {
  return vue === "Plan 2D" || vue === "Axonométrie" ? null : vue === "Perspective" || vue === "Visite virtuelle" ? "contourPerspective" : "contour";
}

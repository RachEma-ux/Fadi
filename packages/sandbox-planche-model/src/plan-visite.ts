/**
 * Mini-plan de la visite (mission « Fadi face à Unreal », lot 7a ; PLA-355). Pur : ni DOM ni Three.js.
 *
 * Tout vient du graphe de visite : contour de chaque pièce d'un niveau, portes, escaliers et rampes, cadrage dans
 * une zone d'écran. Rien n'est déduit pour un local que le graphe refuse : il est absent du plan.
 * Le plan peut être redressé sur les murs dominants ; aucune orientation géographique n'est donnée : une visite
 * publiée sans accord de position ne doit pas la révéler.
 */
import type { Id } from "./geometrie-libre.js";
import type { GrapheVisite, LiaisonVisite, LocalVisite } from "./graphe-visite.js";
import type { Vec3 } from "./vecteur.js";

export interface PointMiniPlan {
  readonly x: number;
  readonly y: number;
}

/** Boucles fermées (extérieur et trous), remplies selon la règle pair-impair. */
export type ContoursPlan = readonly (readonly PointMiniPlan[])[];

export interface LocalPlan {
  readonly id: Id;
  readonly nom: string;
  readonly niveau: Id;
  readonly centre: PointMiniPlan;
  readonly contours: ContoursPlan;
}

export interface PassageVisite {
  readonly id: string;
  readonly genre: LiaisonVisite["genre"];
  /** Local ou dégagement. */
  readonly de: Id;
  readonly vers: Id;
  /** Milieu d'une porte ou d'un passage libre ; pied d'un escalier ou d'une rampe, sur le niveau du local `de`. */
  readonly point: PointMiniPlan;
  /** Même point sur un même sol ; arrivée d'un escalier ou d'une rampe, sur le niveau du local `vers`. */
  readonly pointVers: PointMiniPlan;
}

/** Tout ce que le mini-plan lit, sans le modèle : la Planche et une copie publiée donnent la même forme. */
export interface DonneesPlanVisite {
  /** `rang` : ordre des étages, du plus bas au plus haut. */
  readonly niveaux: readonly { readonly id: Id; readonly nom: string; readonly rang: number }[];
  readonly locaux: readonly LocalPlan[];
  /** Sols praticables sans local : dessinés en fond, sans nom, jamais une destination. */
  readonly degagements: readonly { readonly id: string; readonly niveau: Id; readonly contours: ContoursPlan }[];
  readonly passages: readonly PassageVisite[];
}

/** Passage vu du niveau montré. */
export interface PassagePlan {
  readonly id: string;
  readonly genre: LiaisonVisite["genre"];
  readonly point: PointMiniPlan;
  readonly depuis: Id;
  readonly vers: Id;
  /** Niveau atteint si le passage change d'étage, sinon `null`. */
  readonly versNiveau: Id | null;
}

export interface PlanVisite {
  readonly niveau: Id;
  readonly locaux: readonly LocalPlan[];
  readonly degagements: readonly ContoursPlan[];
  readonly passages: readonly PassagePlan[];
}

const cle = (p: Vec3): string => `${p.x},${p.y}`;
const aPlat = (p: Vec3): PointMiniPlan => ({ x: p.x, y: p.y });

/** Une arête portée par un seul triangle est au bord ; ces arêtes se suivent en boucles. */
export function contoursDuSol(triangles: LocalVisite["triangles"]): ContoursPlan {
  const bords = new Map<string, readonly [Vec3, Vec3]>();
  for (const t of triangles)
    for (let i = 0; i < 3; i++) {
      const a = t[i]!, b = t[(i + 1) % 3]!;
      const ka = cle(a), kb = cle(b);
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (!bords.delete(k)) bords.set(k, [a, b]);
    }
  const aretes = [...bords.values()];
  const parSommet = new Map<string, number[]>();
  aretes.forEach((arete, i) => {
    for (const p of arete) {
      const liste = parSommet.get(cle(p));
      if (liste) liste.push(i);
      else parSommet.set(cle(p), [i]);
    }
  });
  const prises = new Set<number>();
  const boucles: PointMiniPlan[][] = [];
  for (let i = 0; i < aretes.length; i++) {
    if (prises.has(i)) continue;
    prises.add(i);
    const [debut, suite] = aretes[i]!;
    const boucle = [aPlat(debut)];
    let courant = suite;
    while (cle(courant) !== cle(debut)) {
      boucle.push(aPlat(courant));
      const suivante = parSommet.get(cle(courant))!.find((j) => !prises.has(j));
      if (suivante === undefined) break;
      prises.add(suivante);
      const [a, b] = aretes[suivante]!;
      courant = cle(a) === cle(courant) ? b : a;
    }
    boucles.push(boucle);
  }
  return boucles;
}

/** Données du mini-plan tirées du graphe de visite ; les noms viennent du dessin, le contour d'un dégagement de l'hôte. */
export function donneesPlanVisite(
  graphe: Pick<GrapheVisite, "locaux" | "degagements" | "liaisons">,
  niveaux: DonneesPlanVisite["niveaux"],
  nomDuLocal: (id: Id) => string,
  contoursDuDegagement: (id: string) => ContoursPlan = () => [],
): DonneesPlanVisite {
  return {
    niveaux,
    locaux: graphe.locaux.map((l) => ({ id: l.id, nom: nomDuLocal(l.id), niveau: l.niveau, centre: aPlat(l.centre), contours: contoursDuSol(l.triangles) })),
    degagements: graphe.degagements.map((x) => ({ id: x.id, niveau: x.niveau, contours: contoursDuDegagement(x.id) })),
    passages: graphe.liaisons.flatMap((l): PassageVisite[] => {
      const debut = l.chemin[0], fin = l.chemin.at(-1);
      if (!debut || !fin) return [];
      const milieu = { x: (debut.x + fin.x) / 2, y: (debut.y + fin.y) / 2 };
      const memeSol = l.genre === "baie" || l.genre === "libre";
      return [{ id: l.id, genre: l.genre, de: l.de, vers: l.vers, point: memeSol ? milieu : aPlat(debut), pointVers: memeSol ? milieu : aPlat(fin) }];
    }),
  };
}

/** Plan d'un niveau ; `null` si aucune pièce visitable n'y est. */
export function planDuNiveau(d: DonneesPlanVisite, niveau: Id): PlanVisite | null {
  const locaux = d.locaux.filter((l) => l.niveau === niveau);
  if (!locaux.length) return null;
  const degagements = d.degagements.filter((x) => x.niveau === niveau).map((x) => x.contours);
  const niveauDe = new Map([...d.locaux, ...d.degagements].map((l) => [l.id, l.niveau]));
  const passages = d.passages.flatMap((p): PassagePlan[] => {
    const de = niveauDe.get(p.de), vers = niveauDe.get(p.vers);
    if (de === undefined || vers === undefined) return [];
    const versNiveau = (n: Id) => (de === vers ? null : n);
    if (de === niveau) return [{ id: p.id, genre: p.genre, point: p.point, depuis: p.de, vers: p.vers, versNiveau: versNiveau(vers) }];
    return vers === niveau ? [{ id: p.id, genre: p.genre, point: p.pointVers, depuis: p.vers, vers: p.de, versNiveau: versNiveau(de) }] : [];
  });
  return { niveau, locaux, degagements, passages };
}

function emprise(points: readonly PointMiniPlan[]): { readonly min: PointMiniPlan; readonly max: PointMiniPlan } {
  const min = { x: Infinity, y: Infinity }, max = { x: -Infinity, y: -Infinity };
  for (const p of points) {
    min.x = Math.min(min.x, p.x);
    min.y = Math.min(min.y, p.y);
    max.x = Math.max(max.x, p.x);
    max.y = Math.max(max.y, p.y);
  }
  return { min, max };
}

/**
 * Angle (radians, de -π/4 à π/4) des murs dominants par rapport aux axes du dessin, tous niveaux confondus : un bâtiment
 * dessiné de biais est redressé, et garde la même orientation d'un étage à l'autre. 0 si rien ne domine.
 */
export function orientationDominante(d: DonneesPlanVisite): number {
  // Une direction et sa perpendiculaire comptent pareil : l'angle est quadruplé avant la moyenne.
  let c = 0, s = 0;
  for (const boucle of d.locaux.flatMap((l) => l.contours))
    boucle.forEach((a, i) => {
      const b = boucle[(i + 1) % boucle.length]!;
      const dx = b.x - a.x, dy = b.y - a.y, longueur = Math.hypot(dx, dy), angle = 4 * Math.atan2(dy, dx);
      c += longueur * Math.cos(angle);
      s += longueur * Math.sin(angle);
    });
  return Math.hypot(c, s) < 1e-9 ? 0 : Math.atan2(s, c) / 4;
}

export interface CadragePlan {
  /** Pixels par mètre. */
  readonly echelle: number;
  versEcran(p: PointMiniPlan): PointMiniPlan;
  /** Rotation à l'écran d'une flèche dessinée vers le haut (degrés, sens horaire) ; `null` pour un regard vertical. */
  cap(direction: PointMiniPlan): number | null;
}

/**
 * Centre le plan dans une zone d'écran (Y vers le bas), marge comprise, après l'avoir redressé de `angle` ;
 * `null` si la zone est trop petite.
 */
export function cadrerPlan(plan: PlanVisite, largeur: number, hauteur: number, marge: number, angle = 0): CadragePlan | null {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const redresser = (p: PointMiniPlan) => ({ x: p.x * cos + p.y * sin, y: p.y * cos - p.x * sin });
  const { min, max } = emprise([...plan.locaux.map((l) => l.contours), ...plan.degagements].flat(2).map(redresser));
  const echelle = Math.min((largeur - 2 * marge) / (max.x - min.x), (hauteur - 2 * marge) / (max.y - min.y));
  if (!Number.isFinite(echelle) || echelle <= 0) return null;
  const cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2;
  return {
    echelle,
    versEcran: (p) => {
      const q = redresser(p);
      return { x: largeur / 2 + (q.x - cx) * echelle, y: hauteur / 2 - (q.y - cy) * echelle };
    },
    cap: (direction) => {
      const q = redresser(direction);
      return !Number.isFinite(q.x) || !Number.isFinite(q.y) || (q.x === 0 && q.y === 0) ? null : (Math.atan2(q.x, q.y) * 180) / Math.PI;
    },
  };
}

/**
 * Angle à donner à `cadrerPlan` : murs dominants droits, et quart de tour quand il agrandit l'étage le plus serré. Le même
 * pour tous les étages et pour les deux tailles du plan, pour que le visiteur garde ses repères.
 */
export function angleDuPlan(d: DonneesPlanVisite, largeur: number, hauteur: number): number {
  const plans = d.niveaux.flatMap((n) => planDuNiveau(d, n.id) ?? []);
  const echelle = (angle: number) => Math.min(...plans.map((p) => cadrerPlan(p, largeur, hauteur, 0, angle)?.echelle ?? 0));
  const angle = orientationDominante(d);
  return echelle(angle + Math.PI / 2) > echelle(angle) + 1e-9 ? angle + Math.PI / 2 : angle;
}

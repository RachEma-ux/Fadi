import { estMasque, silhouetteMasques, type MaillageMasques } from "@parcours/core-geometry";
import { OBSTACLES_MAX, OmbresEtudeSchema, type ObstacleSolaire, type OmbresEtude } from "@parcours/domain-model";
import { empreinteCanonique } from "@parcours/geodata-model";
import type { MasqueRecepteur } from "./soleil";

/** Point local : x vers l'est, y vers le nord vrai, z en altitude, en mètres. */
export interface Point3 { readonly x: number; readonly y: number; readonly z: number }

/** Une saisie garde du texte : un champ vide ne vaut jamais zéro. */
export interface ObstacleSaisi {
  readonly id: string; readonly nom: string; readonly est: string; readonly nord: string; readonly largeur: string;
  readonly profondeur: string; readonly rotation: string; readonly bas: string; readonly haut: string;
}
export interface SaisieOmbres {
  readonly repereVertical: string; readonly est: string; readonly nord: string; readonly altitude: string;
  readonly obstacles: readonly ObstacleSaisi[];
}
export const SAISIE_OMBRES_VIDE: SaisieOmbres = { repereVertical: "", est: "", nord: "", altitude: "", obstacles: [] };
export const CHAMPS_OBSTACLE = ["est", "nord", "largeur", "profondeur", "rotation", "bas", "haut"] as const;
export { OBSTACLES_MAX };

export type MotifOmbres = "incomplet" | "hauteur" | "dedans";
export type LectureOmbres = { etat: "vide" } | { etat: "refusee"; motif: MotifOmbres; obstacle?: string } | { etat: "lue"; ombres: OmbresEtude };

export function lireMetres(texte: string): number | null {
  const t = texte.trim().replace("\u2212", "-").replace(",", ".");
  return /^[+-]?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
const nouvelId = () => globalThis.crypto.randomUUID();
export const nouvelObstacle = (): ObstacleSaisi =>
  ({ id: nouvelId(), nom: "", est: "", nord: "", largeur: "", profondeur: "", rotation: "", bas: "", haut: "" });

export function saisieDepuisOmbres(ombres: OmbresEtude | undefined, separateur: string): SaisieOmbres {
  if (!ombres) return SAISIE_OMBRES_VIDE;
  const ecrire = (v: number) => String(v).replace(".", separateur);
  return {
    repereVertical: ombres.repereVertical, est: ecrire(ombres.recepteur.est), nord: ecrire(ombres.recepteur.nord), altitude: ecrire(ombres.recepteur.altitude),
    obstacles: ombres.obstacles.map(o => ({
      id: o.id, nom: o.nom, est: ecrire(o.est), nord: ecrire(o.nord), largeur: ecrire(o.largeur), profondeur: ecrire(o.profondeur),
      rotation: ecrire(o.rotation), bas: ecrire(o.bas), haut: ecrire(o.haut),
    })),
  };
}

/** Contour au sol du bloc, dans le sens inverse des aiguilles d'une montre vu de dessus. */
export function coinsObstacle(o: ObstacleSolaire): { x: number; y: number }[] {
  const angle = o.rotation * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const [dx, dy] = [i! * o.largeur / 2, j! * o.profondeur / 2];
    return { x: o.est + dx * c + dy * s, y: o.nord - dx * s + dy * c };
  });
}

/** Le point est à l'intérieur du bloc, hors de ses faces : ce n'est plus un obstacle devant lui. */
function contient(o: ObstacleSolaire, { est, nord, altitude }: OmbresEtude["recepteur"]): boolean {
  if (altitude <= o.bas || altitude >= o.haut) return false;
  const angle = o.rotation * Math.PI / 180, dx = est - o.est, dy = nord - o.nord;
  return Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)) < o.largeur / 2 - 1e-6
    && Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) < o.profondeur / 2 - 1e-6;
}

export function lireOmbres(saisie: SaisieOmbres): LectureOmbres {
  const { repereVertical, est, nord, altitude, obstacles } = saisie;
  if (!obstacles.length && [repereVertical, est, nord, altitude].every(t => !t.trim())) return { etat: "vide" };
  const lus = obstacles.map(o => {
    const nombres = CHAMPS_OBSTACLE.map(c => [c, lireMetres(o[c])] as const);
    return { id: o.id, nom: o.nom.trim(), ...Object.fromEntries(nombres) } as Record<string, string | number | null>;
  });
  const renverse = lus.findIndex(o => typeof o["bas"] === "number" && typeof o["haut"] === "number" && o["haut"] <= o["bas"]);
  if (renverse >= 0) return { etat: "refusee", motif: "hauteur", obstacle: obstacles[renverse]!.id };
  const lecture = OmbresEtudeSchema.safeParse({
    repereVertical: repereVertical.trim(), recepteur: { est: lireMetres(est), nord: lireMetres(nord), altitude: lireMetres(altitude) }, obstacles: lus,
  });
  if (!lecture.success) return { etat: "refusee", motif: "incomplet" };
  const dedans = lecture.data.obstacles.find(o => contient(o, lecture.data.recepteur));
  return dedans ? { etat: "refusee", motif: "dedans", obstacle: dedans.id } : { etat: "lue", ombres: lecture.data };
}

/** Sommets (quatre en bas, quatre en haut) et faces du bloc, tournées vers l'extérieur. */
export function blocObstacle(o: ObstacleSolaire): { sommets: Point3[]; faces: { cle: string; indices: readonly number[] }[] } {
  const coins = coinsObstacle(o);
  return {
    sommets: [...coins.map(p => ({ ...p, z: o.bas })), ...coins.map(p => ({ ...p, z: o.haut }))],
    faces: [
      { cle: "dessous", indices: [3, 2, 1, 0] }, { cle: "toit", indices: [4, 5, 6, 7] },
      ...[0, 1, 2, 3].map(i => ({ cle: `mur${i}`, indices: [i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] })),
    ],
  };
}

const maillage = (o: ObstacleSolaire): MaillageMasques => {
  const { sommets, faces } = blocObstacle(o);
  return {
    positions: sommets.flatMap(({ x, y, z }) => [x, y, z]),
    triangles: faces.flatMap(({ indices: [a, b, c, d] }) => [a!, b!, c!, a!, c!, d!]),
  };
};

/** Ce que le récepteur voit de l'ensemble des obstacles, avec ce qui le qualifie. Les axes locaux suivent le nord vrai. */
export function masqueOmbres({ repereVertical, recepteur, obstacles }: OmbresEtude): MasqueRecepteur {
  return {
    revisionObstacles: empreinteCanonique(obstacles), revisionRecepteur: empreinteCanonique(recepteur), repereVertical,
    silhouette: silhouetteMasques({ x: recepteur.est, y: recepteur.nord, z: recepteur.altitude }, obstacles.map(maillage)),
  };
}

/** Obstacles qui cachent le soleil dans cette direction, un par un. */
export function obstaclesDevant({ recepteur, obstacles }: OmbresEtude, azimut: number, hauteur: number): ObstacleSolaire[] {
  const point = { x: recepteur.est, y: recepteur.nord, z: recepteur.altitude };
  return obstacles.filter(o => estMasque(silhouetteMasques(point, [maillage(o)]), azimut, hauteur));
}

function enveloppe(points: readonly { x: number; y: number }[]): { x: number; y: number }[] {
  const tries = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const demi = (liste: typeof tries) => {
    const pile: typeof tries = [];
    for (const p of liste) {
      while (pile.length > 1) {
        const [a, b] = [pile[pile.length - 2]!, pile[pile.length - 1]!];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        pile.pop();
      }
      pile.push(p);
    }
    return pile.slice(0, -1);
  };
  return [...demi(tries), ...demi(tries.reverse())];
}

/** Ombre du bloc sur le plan horizontal du récepteur ; vide si le bloc est dessous ou si le soleil n'est pas levé. */
export function ombreAuNiveau(o: ObstacleSolaire, niveau: number, azimut: number, hauteur: number): { x: number; y: number }[] {
  if (hauteur <= 0 || o.haut <= niveau) return [];
  const longueur = 1 / Math.tan(hauteur * Math.PI / 180), a = azimut * Math.PI / 180;
  return enveloppe(coinsObstacle(o).flatMap(({ x, y }) => [Math.max(o.bas, niveau), o.haut].map(z => {
    const d = (z - niveau) * longueur;
    return { x: x - d * Math.sin(a), y: y - d * Math.cos(a) };
  })));
}

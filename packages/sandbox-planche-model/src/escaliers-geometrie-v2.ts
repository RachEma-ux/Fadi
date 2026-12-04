/** Conversion en entités natives Planche, pour étude uniquement; ne crée pas d'objet BIM ni de trémie. */
import { niveauFini } from "./escaliers.js";
import {
  ajouterFaceContour, ajouterSegments, appliquer, composer, contexte, estSolide, grouperVide,
  pousserTirer, rattacherOccurrencesNiveau, rotation, transformer, translation, volume,
  type Id, type Modele,
} from "./geometrie-libre.js";
import {
  concevoirEscalierV2, type ParametresTypologieEscalierV2, type ResultatConceptionEscalierV2,
  type SurfaceEscalierV2, type AxeGardeCorpsEscalierV2,
} from "./escaliers-typologies-v2.js";
import { AXE_Z, ORIGINE, TOL, v3, type Vec3 } from "./vecteur.js";

export interface ImplantationEscalierV2 {
  readonly xM: number;
  readonly yM: number;
  readonly angleRad: number;
  readonly depart: Id;
  readonly arrivee: Id;
}

type RefSurface = { readonly occurrence: Id } & Pick<SurfaceEscalierV2, "role" | "rang" | "volee">;
type RefAxe = { readonly occurrence: Id } & Pick<AxeGardeCorpsEscalierV2, "volee" | "cote">;
export type ResultatGeometrieEscalierV2 =
  | { readonly ok: false; readonly erreur: "implantation" | "niveaux" | "non-evaluee" | "conception" | "construction";
      readonly erreurConception?: Extract<ResultatConceptionEscalierV2, { ok: false }>["erreur"] }
  | { readonly ok: true; readonly modele: Modele; readonly occurrence: Id;
      readonly surfaces: readonly RefSurface[]; readonly axes: readonly RefAxe[];
      readonly departMondeM: Vec3; readonly arriveesMondeM: readonly Vec3[] };

function aireContour(m: SurfaceEscalierV2): number {
  return m.contourM.reduce((somme, [x, y], i) => {
    const [u, v] = m.contourM[(i + 1) % m.contourM.length]!;
    return somme + (x * v - y * u) / 2;
  }, 0);
}

/**
 * Un groupe racine orientable et ses sous-groupes indépendants. Chaque marche/palier
 * est un prisme étanche, sans paillasse/limon ajouté. Les axes sont des arêtes libres
 * séparées : ne pas les confondre avec des garde-corps solides ou une protection.
 * Les annotations, la scène en échec, et les dalles restent inchangées. B reste
 * responsable de l'identité, des permissions, de l'affichage et de l'historique.
 */
export function construireGeometrieEscalierV2(
  m: Modele, parametres: ParametresTypologieEscalierV2, pose: ImplantationEscalierV2,
): ResultatGeometrieEscalierV2 {
  if (![pose.xM, pose.yM, pose.angleRad].every(Number.isFinite)) return { ok: false, erreur: "implantation" };
  const depart = m.annotations?.niveaux?.[pose.depart], arrivee = m.annotations?.niveaux?.[pose.arrivee];
  if (!depart || !arrivee || pose.depart === pose.arrivee) return { ok: false, erreur: "niveaux" };
  const z0 = niveauFini(depart), z1 = niveauFini(arrivee);
  if (z0 === null || z1 === null || !Number.isFinite(z0) || !Number.isFinite(z1)) return { ok: false, erreur: "non-evaluee" };
  const H = z1 - z0;
  if (!Number.isFinite(parametres.hauteurM) || H <= TOL || Math.abs(H - parametres.hauteurM) > TOL) return { ok: false, erreur: "niveaux" };
  const calcul = concevoirEscalierV2({ ...parametres, hauteurM: H });
  if (!calcul.ok) return { ok: false, erreur: "conception", erreurConception: calcul.erreur };
  try {
    const c = calcul.conception;
    const g = grouperVide(m, { nom: "Escalier · étude" });
    const occ = g.occurrence;
    let modele = g.modele;
    const surfaces: RefSurface[] = [], axes: RefAxe[] = [];
    for (const s of c.surfaces) {
      const piece = grouperVide(modele, { dans: occ, nom: s.role === "palier" ? "Palier" : `Marche ${s.rang} · ${s.volee}` });
      const dans = piece.occurrence;
      const contour = s.contourM.map(([x, y]) => v3(x, y, s.dessousM));
      const dessine = ajouterFaceContour(piece.modele, contour, AXE_Z, { dans }).modele;
      const faces = Object.values(contexte(dessine, dans).faces);
      if (faces.length !== 1) return { ok: false, erreur: "construction" };
      modele = pousserTirer(dessine, faces[0]!.id, (s.dessusM - s.dessousM) * Math.sign(faces[0]!.normale.z), { dans }).modele;
      const attendu = aireContour(s) * (s.dessusM - s.dessousM);
      const v = volume(modele, dans); // null si le prisme n'est pas une variété fermée.
      if (attendu <= 0 || v === null || Math.abs(Math.abs(v) - attendu) > Math.max(TOL ** 3, attendu * 1e-6)) {
        return { ok: false, erreur: "construction" };
      }
      surfaces.push({ occurrence: dans, role: s.role, rang: s.rang, volee: s.volee });
    }
    for (const axe of c.axesGardeCorps) {
      const gAxe = grouperVide(modele, { dans: occ, nom: `Axe indicatif · ${axe.volee} · ${axe.cote}` });
      const segments = axe.pointsM.slice(1).map((p, i) => [axe.pointsM[i]!, p] as const);
      modele = ajouterSegments(gAxe.modele, segments, { dans: gAxe.occurrence }).modele;
      const ctx = contexte(modele, gAxe.occurrence);
      if (Object.keys(ctx.faces).length !== 0 || Object.keys(ctx.aretes).length !== segments.length || estSolide(modele, gAxe.occurrence)) {
        return { ok: false, erreur: "construction" };
      }
      axes.push({ occurrence: gAxe.occurrence, volee: axe.volee, cote: axe.cote });
    }
    const placement = composer(translation(v3(pose.xM, pose.yM, z0)), rotation(ORIGINE, AXE_Z, pose.angleRad));
    modele = transformer(modele, [occ], placement).modele;
    modele = rattacherOccurrencesNiveau(modele, [occ], depart.id).modele;
    return { ok: true, modele, occurrence: occ, surfaces, axes,
      departMondeM: appliquer(placement, c.departM), arriveesMondeM: c.arriveesM.map(p => appliquer(placement, p)) };
  } catch {
    return { ok: false, erreur: "construction" };
  }
}

import { IDENTITE, appliquer, composer, type Matrice4 } from "./geometrie-libre.js";
import { listeDe, refDe, type ArgStep, type EntiteIfcStep, type FichierStep } from "./ifc-step.js";
import { AXE_X, AXE_Y, AXE_Z, ORIGINE, cross, len, scale, v3, type Vec3 } from "./vecteur.js";

type OrigineIfc = readonly [number, number, number];

export type PlacementAgregationIfc =
  | { readonly ok: true; readonly origineEtage: OrigineIfc; readonly origineEspace: OrigineIfc }
  | { readonly ok: false; readonly motif: "placement-non-concordant" };

const REFUS_PLACEMENT = { ok: false, motif: "placement-non-concordant" } as const;

function relireEntite(fichier: FichierStep, argument: ArgStep | undefined, type: string): EntiteIfcStep | null {
  const reference = refDe(argument);
  if (reference === null || !Number.isSafeInteger(reference) || reference <= 0) return null;
  const entite = fichier.entites.get(reference);
  return entite?.id === reference && entite.type === type ? entite : null;
}

function tripletIfc(argument: ArgStep | undefined): Vec3 | null {
  const liste = listeDe(argument);
  const [x, y, z] = liste;
  if (liste.length !== 3 || typeof x !== "number" || typeof y !== "number" || typeof z !== "number"
    || ![x, y, z].every(Number.isFinite)) return null;
  return v3(x, y, z);
}

function directionUnitaire(vecteur: Vec3): Vec3 | null {
  // Les rapports de direction IFC peuvent employer une échelle très petite ou très grande.
  const amplitude = Math.max(Math.abs(vecteur.x), Math.abs(vecteur.y), Math.abs(vecteur.z));
  if (!amplitude || !Number.isFinite(amplitude)) return null;
  const reduit = v3(vecteur.x / amplitude, vecteur.y / amplitude, vecteur.z / amplitude);
  return scale(reduit, 1 / len(reduit));
}

function relireDirection(fichier: FichierStep, argument: ArgStep | undefined, defaut: Vec3): Vec3 | null {
  if (argument === null) return defaut;
  const direction = relireEntite(fichier, argument, "IFCDIRECTION");
  const rapports = direction?.args.length === 1 ? tripletIfc(direction.args[0]) : null;
  return rapports && directionUnitaire(rapports);
}

function relireAxes(fichier: FichierStep, argument: ArgStep | undefined): Matrice4 | null {
  const axes = relireEntite(fichier, argument, "IFCAXIS2PLACEMENT3D");
  if (!axes || axes.args.length !== 3) return null;
  const point = relireEntite(fichier, axes.args[0], "IFCCARTESIANPOINT");
  const origine = point?.args.length === 1 ? tripletIfc(point.args[0]) : null;
  const z = relireDirection(fichier, axes.args[1], AXE_Z);
  if (!origine || !z) return null;
  // RefDirection absente : projeter X sur le plan normal à Z, ou Y si X est parallèle à Z.
  const directionX = relireDirection(fichier, axes.args[2], z.y === 0 && z.z === 0 ? AXE_Y : AXE_X);
  if (!directionX) return null;
  const transverse = cross(z, directionX);
  // Deux directions proportionnelles peuvent laisser un résidu d’arrondi après normalisation.
  if (len(transverse) <= Number.EPSILON) return null;
  const y = directionUnitaire(transverse);
  const x = y && directionUnitaire(cross(y, z));
  if (!x || !y) return null;
  return [
    x.x, y.x, z.x, origine.x,
    x.y, y.y, z.y, origine.y,
    x.z, y.z, z.z, origine.z,
    0, 0, 0, 1,
  ];
}

function origineIfc(matrice: Matrice4): OrigineIfc {
  const { x, y, z } = appliquer(matrice, ORIGINE);
  return [x, y, z];
}

/** Relit les placements du site à l’espace dans l’ordre de l’agrégation déjà contrôlée. */
export function lirePlacementAgregationIfc(
  fichier: FichierStep,
  chaine: readonly [EntiteIfcStep, EntiteIfcStep, EntiteIfcStep, EntiteIfcStep],
): PlacementAgregationIfc {
  if (chaine.length !== 4) return REFUS_PLACEMENT;
  let parent: number | null = null;
  let monde = IDENTITE;
  let origineEtage: OrigineIfc | null = null;
  const placements = new Set<number>();
  for (const [indice, produit] of chaine.entries()) {
    const placement = relireEntite(fichier, produit.args[5], "IFCLOCALPLACEMENT");
    if (!placement || placements.has(placement.id) || placement.args.length !== 2
      || (parent === null ? placement.args[0] !== null : refDe(placement.args[0]) !== parent)) return REFUS_PLACEMENT;
    const axes = relireAxes(fichier, placement.args[1]);
    if (!axes) return REFUS_PLACEMENT;
    monde = composer(monde, axes);
    if (!monde.every(Number.isFinite)) return REFUS_PLACEMENT;

    placements.add(placement.id);
    parent = placement.id;
    if (indice === 2) origineEtage = origineIfc(monde);
  }
  if (!origineEtage) return REFUS_PLACEMENT;
  return { ok: true, origineEtage, origineEspace: origineIfc(monde) };
}

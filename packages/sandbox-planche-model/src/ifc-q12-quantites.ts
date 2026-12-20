import { traceBaie } from "./baies.js";
import { appliquer, determinant3, volume, type Modele } from "./geometrie-libre.js";
import type { GrapheIfcQ12 } from "./ifc-q12-admission.js";
import type { ProduitQ12 } from "./ifc-q12-export.js";
import { mesureVolumeIfcQ12, type MesureVolumeIfcQ12 } from "./ifc-q12-metres.js";
import { mesurerDalleIfcQ12, mesurerVideIfcQ12 } from "./ifc-q12-surfaces.js";
import { listeDe, nombreDe, refDe, type EntiteIfcStep } from "./ifc-step.js";
import { baiesIfc, lireIfcStructure } from "./ifc-structure.js";
import { baseDesBaies, empreinteMur, mursDuModele } from "./murs.js";
import { maillagesPlanche } from "./representation.js";
import type { Vec3 } from "./vecteur.js";

export interface MesureProduitQ12 {
  readonly grandeur: "largeur" | "hauteur" | "allege" | "surface-ouverture" |
    "surface-brute" | "surface-nette" | "volume-brut" | "volume-net" | "volume-vide";
  readonly avant: number;
  readonly apres: number;
  readonly ecart: number;
  readonly borne: number;
  readonly unite: "m" | "m2" | "m3";
}

export interface MetreProduitQ12 {
  readonly sourceId: string;
  readonly globalId: string;
  readonly mesures: readonly MesureProduitQ12[];
}

type MetresQ12 =
  | { readonly ok: true; readonly metres: readonly MetreProduitQ12[] }
  | { readonly ok: false; readonly motif: "metre-divergent"; readonly sourceId: string };

const DEMI_PAS_STEP = 0.5e-6;
const borneCoordonnee = (avant: number, apres: number) => DEMI_PAS_STEP + Number.EPSILON * (Math.abs(avant) + Math.abs(apres));

function longueur(
  grandeur: "largeur" | "hauteur" | "allege", avant: number, apres: number, borne: number,
): MesureProduitQ12 | null {
  const ecart = Math.abs(avant - apres);
  return Number.isFinite(ecart) && ecart <= borne ? { grandeur, avant, apres, ecart, borne, unite: "m" } : null;
}

function altitudeBaie(fichier: GrapheIfcQ12, produit: EntiteIfcStep): number | null {
  const placement = fichier.entites.get(refDe(produit.args[5]) ?? 0);
  if (placement?.type !== "IFCLOCALPLACEMENT" || placement.args[0] !== null) return null;
  const axes = fichier.entites.get(refDe(placement.args[1]) ?? 0);
  if (axes?.type !== "IFCAXIS2PLACEMENT3D") return null;
  const point = fichier.entites.get(refDe(axes.args[0]) ?? 0);
  return point?.type === "IFCCARTESIANPOINT" ? nombreDe(listeDe(point.args[0])[2]) : null;
}

function mesurerBaie(
  graphe: GrapheIfcQ12, produit: EntiteIfcStep,
  source: { readonly largeur: number; readonly hauteur: number; readonly altitude: number; readonly base: number },
): MesureProduitQ12[] | null {
  const largeurIfc = nombreDe(produit.args[9]);
  const hauteurIfc = nombreDe(produit.args[8]);
  const z = altitudeBaie(graphe, produit);
  if (largeurIfc === null || hauteurIfc === null || z === null || largeurIfc <= 0 || hauteurIfc <= 0) return null;
  const largeur = longueur("largeur", source.largeur, largeurIfc, borneCoordonnee(source.largeur, largeurIfc));
  const hauteur = longueur("hauteur", source.hauteur, hauteurIfc, borneCoordonnee(source.hauteur, hauteurIfc));
  const allege = longueur("allege", source.altitude - source.base, z - source.base,
    borneCoordonnee(source.altitude, z) + Number.EPSILON * Math.abs(source.base));
  if (!largeur || !hauteur || !allege) return null;
  const avant = source.largeur * source.hauteur;
  const apres = largeurIfc * hauteurIfc;
  const ecart = Math.abs(avant - apres);
  const borne = source.largeur * hauteur.borne + source.hauteur * largeur.borne
    + largeur.borne * hauteur.borne + Number.EPSILON * (avant + apres);
  return ecart <= borne ? [largeur, hauteur, allege, { grandeur: "surface-ouverture", avant, apres, ecart, borne, unite: "m2" }] : null;
}

function quantiteMur(mesure: MesureVolumeIfcQ12): readonly MesureProduitQ12[] | null {
  if (!mesure.ok) return null;
  const { avant, apres, ecart, borne, unite } = mesure;
  return [{ grandeur: "volume-net", avant, apres, ecart, borne, unite }];
}

function aireBoucle(points: readonly Vec3[]): number {
  const origine = points[0]!;
  let double = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    double += (a.x - origine.x) * (b.y - origine.y) - (a.y - origine.y) * (b.x - origine.x);
  }
  return Math.abs(double) / 2;
}

/** L’empreinte native avant percement fournit le brut indépendamment du calcul des vides IFC. */
function brutMur(
  native: ReturnType<typeof empreinteMur>, hauteur: number, determinant: number,
  net: MesureProduitQ12, vides: readonly MesureProduitQ12[],
): MesureProduitQ12 | null {
  if (native.erreur || native.anneau || native.couches.length || !native.boucles.length) return null;
  const avant = native.boucles.reduce((s, boucle) => s + aireBoucle(boucle), 0) * hauteur * Math.abs(determinant);
  const apres = vides.reduce((s, vide) => s + vide.apres, net.apres);
  const sommets = native.boucles.reduce((s, boucle) => s + boucle.length, 0);
  const borne = vides.reduce((s, vide) => s + vide.borne, net.borne)
    + Number.EPSILON * (sommets + vides.length + 2) * (Math.abs(avant) + Math.abs(apres));
  const ecart = Math.abs(avant - apres);
  return Number.isFinite(ecart) && ecart <= borne ? { grandeur: "volume-brut", avant, apres, ecart, borne, unite: "m3" } : null;
}

/** La relecture du volume d’un mur est faite sur ses triangles. La dalle porte ses déductions en IFC. */
export function mesurerProduitsIfcQ12(
  modele: Modele, fichier: string, graphe: GrapheIfcQ12, produits: readonly ProduitQ12[],
): MetresQ12 {
  const maillages = new Map(maillagesPlanche(modele).map(m => [m.id, m]));
  const relus = new Map(lireIfcStructure(fichier).objets.map(m => [m.globalId, m]));
  const baies = new Map(baiesIfc(modele).map(b => [b.globalId, b]));
  const murs = mursDuModele(modele);
  const mursParOccurrence = new Map(murs.map(m => [m.occurrence, m]));
  const videsParHote = new Map<string, MesureProduitQ12[]>();
  const metres: MetreProduitQ12[] = [];
  for (const p of produits) {
    const produit = graphe.parGlobalId.get(p.globalId);
    const occurrence = modele.racine.occurrences[p.occurrence];
    let mesures: readonly MesureProduitQ12[] | null = null;
    if (produit && occurrence) {
      if (p.classe === "IfcWall") {
        const maillage = maillages.get(p.occurrence);
        const relu = relus.get(p.globalId);
        const natif = volume(modele, p.occurrence);
        if (maillage?.solide && relu && natif !== null) mesures = quantiteMur(mesureVolumeIfcQ12(maillage, relu, natif));
      } else if (p.classe === "IfcSlab") {
        const dalle = modele.annotations?.dalles?.[p.idNatif];
        if (dalle) {
          const bas = (contour: readonly Vec3[]) =>
            contour.map(v => appliquer(occurrence.transformation, { ...v, z: v.z - dalle.epaisseur }));
          const contour = bas(dalle.contour);
          const base = contour[0]!.z;
          const hauteur = appliquer(occurrence.transformation, dalle.contour[0]!).z - base;
          const r = mesurerDalleIfcQ12(graphe, produit.id, { contour, tremies: dalle.tremies.map(bas), base, hauteur });
          if (r.ok) mesures = [
            { grandeur: "surface-brute", ...r.surfaceBrute }, { grandeur: "surface-nette", ...r.surfaceNette },
            { grandeur: "volume-brut", ...r.volumeBrut }, { grandeur: "volume-net", ...r.volumeNet },
          ];
        }
      } else {
        const baie = baies.get(p.globalId);
        const hote = mursParOccurrence.get(p.occurrence);
        const baieNative = hote?.baies?.find(b => b.id === p.idNatif);
        const contourNatif = hote && baieNative && traceBaie(modele, hote, baieNative)?.trou;
        const vide = p.vides[0] ? graphe.parGlobalId.get(p.vides[0]) : undefined;
        if (baie && hote && baieNative && contourNatif && vide && p.hote && p.vides.length === 1) {
          const base = appliquer(occurrence.transformation, { x: 0, y: 0, z: baseDesBaies(modele, hote).z }).z;
          const longueurs = mesurerBaie(graphe, produit, { largeur: baie.largeur, hauteur: baie.hauteur, altitude: baie.origine.z, base });
          const contour = contourNatif.map(v => appliquer(occurrence.transformation, v));
          const haut = appliquer(occurrence.transformation, { ...contourNatif[0]!, z: contourNatif[0]!.z + baieNative.hauteur }).z;
          const volume = mesurerVideIfcQ12(graphe, vide.id, { contour, base: contour[0]!.z, hauteur: haut - contour[0]!.z });
          if (longueurs && volume.ok) {
            const mesure = { grandeur: "volume-vide", ...volume.volume } as const;
            mesures = [...longueurs, mesure];
            const vides = videsParHote.get(p.hote);
            if (vides) vides.push(mesure);
            else videsParHote.set(p.hote, [mesure]);
          }
        }
      }
    }
    if (!mesures) return { ok: false, motif: "metre-divergent", sourceId: p.sourceId };
    metres.push({ sourceId: p.sourceId, globalId: p.globalId, mesures });
  }
  for (const [i, p] of produits.entries()) {
    if (p.classe !== "IfcWall") continue;
    const mur = mursParOccurrence.get(p.occurrence)!;
    const occurrence = modele.racine.occurrences[p.occurrence]!;
    const ligne = metres[i]!;
    const brut = brutMur(empreinteMur(mur, murs), mur.hauteur, determinant3(occurrence.transformation),
      ligne.mesures[0]!, videsParHote.get(p.globalId) ?? []);
    if (!brut) return { ok: false, motif: "metre-divergent", sourceId: p.sourceId };
    metres[i] = { ...ligne, mesures: [brut, ...ligne.mesures] };
  }
  return { ok: true, metres };
}

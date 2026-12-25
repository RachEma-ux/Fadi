import { estEmplacement, type Emplacement } from "./emplacement.js";
import { depuisDessin, versDessin } from "./terrain-site.js";

export type PointCadastralSite = { readonly repere: "cadastral"; readonly crs: string; readonly x: number; readonly y: number };
export type PointGeographiqueSite = { readonly repere: "geographic"; readonly longitude: number; readonly latitude: number };
export type PointLocalSite = { readonly repere: "local"; readonly x: number; readonly y: number; readonly z: number };
export interface ParcelleRecue {
  readonly parcelNumber: string;
  readonly crs: string;
  readonly units: string;
  readonly vertices: readonly (readonly [number, number])[];
  readonly officialArea: number | null;
}

const geographiqueValide = (p: PointGeographiqueSite) => p.repere === "geographic"
  && Number.isFinite(p.latitude) && Math.abs(p.latitude) < 90
  && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;

/** Définitions PROJ de Fadi issues du prototype h7-app, partagées avec
 * site-context et la route de projection. Aucune définition fournie par la saisie. */
export const SITE_CRS_DEFINITIONS: Readonly<Record<string, string>> = Object.freeze({
  "EPSG:26191": "+proj=lcc +lat_1=33.3 +lat_0=33.3 +lon_0=-5.4 +k_0=0.999625769 +x_0=500000 +y_0=300000 +ellps=clrk80ign +towgs84=31,146,47,0,0,0,0 +units=m +no_defs",
  "EPSG:2154": "+proj=lcc +lat_1=49 +lat_2=44 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs",
});

export function projectionMetrique(crs:string):boolean {
  const code=crs.trim();
  if (!Object.hasOwn(SITE_CRS_DEFINITIONS,code)) return false;
  const parametres=SITE_CRS_DEFINITIONS[code]!.split(/\s+/);
  // Les deux définitions connues sont des projections coniques conformes.
  return parametres.includes("+proj=lcc") && parametres.includes("+units=m");
}

// Le plan tangent local ne franchit ni la coupure des longitudes ni l’horizon.
function dansDomaine(e:Emplacement,p:PointGeographiqueSite){
  if(!geographiqueValide(p)||Math.abs(e.latitude)>=90||Math.abs(e.longitude-p.longitude)>=180)return false;
  const rad=Math.PI/180,a=e.latitude*rad,b=p.latitude*rad;
  return Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)*Math.cos((p.longitude-e.longitude)*rad)>Number.EPSILON;
}

/** Contenance en m² dans le plan cadastral. Ne déduit aucune tolérance. */
export function examinerLimite(parcelle: ParcelleRecue) {
  const { vertices, units, crs, officialArea } = parcelle;
  if (!projectionMetrique(crs) || units !== "m" || vertices.length < 3) return null;
  const contour: PointCadastralSite[] = vertices.map(([x,y]) => ({repere:"cadastral",crs,x,y}));
  const o = contour[0]!;
  if (contour.at(-1)!.x === o.x && contour.at(-1)!.y === o.y) contour.pop();
  if (contour.length < 3 || contour.some(p=>!Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const determinant = (p:PointCadastralSite,q:PointCadastralSite,r:PointCadastralSite) => (q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  const suivant = (i:number) => contour[(i+1)%contour.length]!;
  let doubleAire = 0;
  for (const [i,a] of contour.entries()) {
    const b = suivant(i);
    if (a.x === b.x && a.y === b.y) return null;
    doubleAire += determinant(o,a,b);
    for (let j=i+2;j<contour.length;j++) {
      if (!i && j === contour.length-1) continue;
      const c = contour[j]!, d = suivant(j);
      if (Math.min(a.x,b.x)>Math.max(c.x,d.x) || Math.min(c.x,d.x)>Math.max(a.x,b.x)
        || Math.min(a.y,b.y)>Math.max(c.y,d.y) || Math.min(c.y,d.y)>Math.max(a.y,b.y)) continue;
      if (determinant(a,b,c)*determinant(a,b,d)<=0 && determinant(c,d,a)*determinant(c,d,b)<=0) return null;
    }
  }
  if (!doubleAire || !Number.isFinite(doubleAire)) return null;
  const aire = Math.abs(doubleAire)/2;
  const contenance = officialArea !== null && Number.isFinite(officialArea) && officialArea>=0 ? officialArea : null;
  return { reference:parcelle.parcelNumber.trim() || null, contour, aire, contenance, ecart:contenance === null ? null : aire-contenance };
}

/** La projection cadastrale doit être fournie par le site. Aucun repli en degrés. */
export function limiteLocale(contour: readonly PointCadastralSite[], convertir: (p:PointCadastralSite)=>PointGeographiqueSite|null, dessin: Emplacement) {
  if (!estEmplacement(dessin) || contour.length < 3) return null;
  const points = [];
  for (const p of contour) {
    if (p.repere !== "cadastral" || !projectionMetrique(p.crs) || p.crs !== contour[0]!.crs) return null;
    const g = convertir(p);
    if (!g || !dansDomaine(dessin,g)) return null;
    points.push({repere:"local" as const, ...versDessin(dessin,g.longitude,g.latitude)});
  }
  return points;
}

export interface DessinSitue {
  readonly origine: Emplacement;
  readonly zero: number | null;
  readonly systemeVertical: string;
}

/** Passage local source → géographique → local cible. Le zéro du dessin
 * est distinct de l'altitude informative de son emplacement. */
export function insererPointSitue(p: PointLocalSite, source: DessinSitue, cible: DessinSitue): PointLocalSite | null {
  if (p.repere !== "local" || ![p.x,p.y,p.z].every(Number.isFinite)
    || !estEmplacement(source.origine) || !estEmplacement(cible.origine)
    || source.zero === null || cible.zero === null || !Number.isFinite(source.zero) || !Number.isFinite(cible.zero)
    || !source.systemeVertical.trim() || source.systemeVertical.trim() !== cible.systemeVertical.trim()) return null;
  const [longitude,latitude] = depuisDessin(source.origine,p.x,p.y);
  const g: PointGeographiqueSite = { repere:"geographic", longitude, latitude };
  if (!dansDomaine(source.origine,g) || !dansDomaine(cible.origine,g)) return null;
  const z=p.z+source.zero-cible.zero;
  if(!Number.isFinite(z))return null;
  return {repere:"local", ...versDessin(cible.origine,g.longitude,g.latitude), z};
}

import { ajouterSegments, contexte, definirDonneesOccurrence, grouperVide, type Modele } from "./geometrie-libre.js";
import { axesQuadrillage, estPointDeBase, type PointDeBase } from "./point-de-base.js";
import type { PlacementReference } from "./references.js";

/** Contour cadastral dans le plan local, par le seul point de base déclaré. */
export function contourCadastralLocal(contour: readonly { readonly x: number; readonly y: number }[], base: PointDeBase) {
  const { est, nord } = axesQuadrillage(base);
  return contour.map(p => {
    const e = p.x - base.e;
    const n = p.y - base.n;
    return { repere: "local" as const, x: e * est.x + n * nord.x, y: e * est.y + n * nord.y, z: 0 };
  });
}

/** Le point de base est une transformation déclarée du plan projeté au dessin.
 * Le tracé 2D est posé sur le plan local XY, sans lui attribuer d'altitude. */
export function tracerLimite(m: Modele, parcelle: ParcelleRecue, base: PointDeBase, nom: string) {
  const limite = examinerLimite(parcelle);
  if (!limite || !estPointDeBase(base) || base.systeme.trim() !== parcelle.crs.trim()) return null;
  const points = contourCadastralLocal(limite.contour, base);
  const groupe = grouperVide(m, { nom });
  const segments = points.map((p,i) => [p, points[(i + 1) % points.length]!] as const);
  const dessin = ajouterSegments(groupe.modele, segments, { dans: groupe.occurrence });
  if (Object.keys(contexte(dessin.modele, groupe.occurrence).aretes).length !== points.length) return null;
  const { modele } = definirDonneesOccurrence(dessin.modele, groupe.occurrence, {
    "limite-cadastrale": { ...limite, base, repere: "cadastral" },
  });
  return { modele, occurrence: groupe.occurrence, points, limite };
}

/** Transformation rigide du maillage de référence en mètres. La rotation du
 * dessin est comptée dans le sens horaire du nord à partir de Y. */
export function placementSite(source: DessinSitue, cible: DessinSitue): PlacementReference | null {
  const p = insererPointSitue({repere:"local", x:0, y:0, z:0}, source, cible);
  if (!p || Math.abs(cible.origine.latitude) === 90) return null;
  return { x:p.x, y:p.y, z:p.z, rotation:(source.origine.nord-cible.origine.nord)*Math.PI/180 };
}

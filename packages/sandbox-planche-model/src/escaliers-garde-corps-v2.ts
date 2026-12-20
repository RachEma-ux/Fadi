/** Géométrie d'étude de main courante et de poteaux pour les Escaliers V2; aucune pose ni attestation. */
import { longueurEnLong, longueurEnPlan, type CheminLu } from "./chemins.js";
import { calculGardeCorps, erreurParametresGardeCorps, facesGardeCorps, type ParametresGardeCorps } from "./garde-corps.js";
import { appliquer, contexte, type FacesPolygonales, type Id, type Modele } from "./geometrie-libre.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2, type SurfaceEscalierV2 } from "./escaliers-typologies-v2.js";
import { lireEscalierNatifParOccurrence } from "./objet-escalier-v2.js";
import { TOL, v3, type Vec3 } from "./vecteur.js";

export type RiveGardeEscalierV2 =
  | { readonly volee: "principale" | "gauche" | "droite"; readonly cote: "gauche" | "droite" }
  | { readonly volee: "palier-arriere" };

export type SourceGardeEscalierV2 = {
  readonly escalier: Id;
  readonly occurrence: Id;
  readonly rive: RiveGardeEscalierV2;
};

export interface ParametresGardeEtudeV2 {
  readonly hauteurM: number;
  /** Décalage vers l'intérieur du bord du pas ou du palier. */
  readonly retraitM: number;
  /** Section carrée commune aux poteaux et à la main courante (hypothèse géométrique, pas un dimensionnement). */
  readonly sectionM: number;
}

export interface AppuiGeometriqueV2 {
  readonly occurrence: Id;
  readonly face: Id;
  readonly rang: number;
  readonly piedMondeM: Vec3;
}

type ErreurGardeEtudeV2 = "absent" | "modifie" | "dimensions" | "rive" | "appui" | "chemin" | "degagement";
export type ResultatGardeEtudeV2 =
  | { readonly ok: false; readonly erreur: ErreurGardeEtudeV2 }
  | { readonly ok: true; readonly source: SourceGardeEscalierV2; readonly chemin: CheminLu; readonly appuis: readonly AppuiGeometriqueV2[];
      readonly faces: FacesPolygonales; readonly statut: "etude-sans-remplissage-ni-validation" };

type Point2 = readonly [number, number];
type PiedLocal = { readonly pied: Vec3; readonly rang: number };
type RiveVolee = Extract<RiveGardeEscalierV2, { readonly cote: string }>;

function boite(s: SurfaceEscalierV2) {
  const xs = s.contourM.map(q => q[0]), ys = s.contourM.map(q => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

function piedsVolee(s: readonly SurfaceEscalierV2[], p: ParametresTypologieEscalierV2, rive: RiveVolee, retraitM: number): PiedLocal[] {
  const cote = rive.cote === "gauche" ? 1 : -1;
  if (p.type === "divergent") {
    const direction = rive.volee === "principale" ? [1, 0] as const : [0, rive.volee === "gauche" ? 1 : -1] as const;
    const decalage = cote * (p.largeurM / 2 - retraitM);
    return s.filter(f => f.role === "marche" && f.volee === rive.volee).map(f => {
      const { x0, x1, y0, y1 } = boite(f);
      return { pied: v3((x0+x1)/2 - direction[1] * decalage, (y0+y1)/2 + direction[0] * decalage, f.dessusM), rang: f.rang };
    });
  }
  if (rive.volee !== "principale" || !("rayonInterieurM" in p)) return [];
  const r0 = p.rayonInterieurM + p.largeurM/2;
  const rotationPas = p.gironM/r0;
  const r = rive.cote === p.sens ? p.rayonInterieurM + retraitM : p.rayonInterieurM + p.largeurM - retraitM;
  const sens = p.sens === "gauche" ? 1 : -1;
  return s.map(f => {
    const a = (f.rang - 0.5) * rotationPas;
    return { pied:v3(r * Math.sin(a), sens * (r0 - r * Math.cos(a)), f.dessusM), rang:f.rang };
  });
}

/** Centre dans le polygone avec un disque englobant la section du poteau intégralement dessus. */
function empreinteDansFace(p: Vec3, contour: readonly Point2[], marge: number): boolean {
  let dedans = false;
  for (let i = 0; i < contour.length; i++) {
    const [x, y] = contour[i]!, [u, v] = contour[(i + 1) % contour.length]!;
    const dx = u-x, dy = v-y;
    const long2 = dx*dx + dy*dy;
    if (long2 <= TOL ** 2) return false;
    const t = Math.min(1, Math.max(0, ((p.x-x)*dx + (p.y-y)*dy)/long2));
    if (Math.hypot(p.x-x-t*dx, p.y-y-t*dy) < marge + TOL) return false;
    if ((y > p.y) !== (v > p.y) && p.x < (u-x)*(p.y-y)/(v-y)+x) dedans = !dedans;
  }
  return dedans;
}

function appuisReels(m: Modele, occurrence: Id, pieds: readonly PiedLocal[], demiDiagonale: number, ignorer?: Id): AppuiGeometriqueV2[] | null {
  const place = m.racine.occurrences[occurrence]!.transformation;
  const faces = Object.values(contexte(m, occurrence).occurrences).flatMap(o => {
    if (o.id === ignorer) return [];
    const c = contexte(m, o.id);
    return Object.values(c.faces).flatMap(f => {
      if (f.exterieur.length < 3 || f.trous.length || f.exterieur.some(id => !c.sommets[id])) return [];
      const poly = f.exterieur.map(id => appliquer(o.transformation, c.sommets[id]!.position));
      if (poly.some(q => ![q.x,q.y,q.z].every(Number.isFinite) || Math.abs(q.z-poly[0]!.z) > TOL)) return [];
      // Sens +Z après l'éventuelle transformation du sous-groupe : ce n'est pas le dessous du prisme.
      const aire = poly.reduce((a, q, i) => { const r = poly[(i+1)%poly.length]!; return a+q.x*r.y-q.y*r.x; }, 0);
      if (aire <= 0) return [];
      return [{ occurrence:o.id, face:f.id, z:poly[0]!.z, poly:poly.map(q => [q.x,q.y] as const) }];
    });
  });
  const resultat: AppuiGeometriqueV2[] = [];
  for (const { pied, rang } of pieds) {
    const matches = faces.filter(f => Math.abs(f.z-pied.z) <= TOL && empreinteDansFace(pied, f.poly, demiDiagonale));
    if (matches.length !== 1) return null;
    const f = matches[0]!;
    resultat.push({ occurrence:f.occurrence, face:f.face, rang, piedMondeM:appliquer(place,pied) });
  }
  return resultat;
}

/**
 * Prépare des faces natives F07 sans ajouter d'annotation, toucher à la dalle ou générer des barreaux flottants.
 * Un tronçon est une rive unique appuyée géométriquement; ni branchement en Y ni rail dégagé à travers les seuils.
 */
export function previsualiserGardeEscalierV2(m: Modele, source: SourceGardeEscalierV2, p: ParametresGardeEtudeV2): ResultatGardeEtudeV2 {
  const echec = (erreur: ErreurGardeEtudeV2): ResultatGardeEtudeV2 => ({ ok:false, erreur });
  const lecture = lireEscalierNatifParOccurrence(m, source.occurrence);
  if (lecture?.genre !== "v2-etude" || lecture.objet.id !== source.escalier) return echec("absent");
  if (lecture.geometrie !== "intacte") return echec("modifie");
  const ep = lecture.objet.parametres;
  const { hauteurM, retraitM, sectionM } = p;
  const demiDiagonale = sectionM / Math.sqrt(2);
  if (![hauteurM,retraitM,sectionM].every(Number.isFinite) || sectionM <= TOL || hauteurM > 10
    || hauteurM <= sectionM || retraitM <= demiDiagonale || retraitM >= ep.largeurM / 2) return echec("dimensions");
  const conception = concevoirEscalierV2(ep);
  if (!conception.ok) return echec("appui");
  const surfaces = conception.conception.surfaces;
  const rive = source.rive;
  let pieds: PiedLocal[];
  if (rive.volee === "palier-arriere") {
    const palier = surfaces.find(s => s.role === "palier");
    if (!palier) return echec("rive");
    const { x1, y0, y1 } = boite(palier);
    pieds = [y0 + retraitM, y1 - retraitM].map(y => ({ pied:v3(x1-retraitM,y,palier.dessusM), rang:palier.rang }));
  } else {
    if ((rive.volee !== "principale" && rive.volee !== "gauche" && rive.volee !== "droite")
      || (rive.cote !== "gauche" && rive.cote !== "droite")) return echec("rive");
    pieds = piedsVolee(surfaces,ep,rive,retraitM);
  }
  if (pieds.length < 2) return echec("rive");

  if ("rayonInterieurM" in ep && rive.volee !== "palier-arriere") {
    const increment = ep.gironM / (ep.rayonInterieurM + ep.largeurM/2);
    const rayon = rive.cote === ep.sens ? ep.rayonInterieurM+retraitM : ep.rayonInterieurM+ep.largeurM-retraitM;
    // Ne pas laisser la corde d'une main courante facettée couper le noyau intérieur.
    if (rayon*Math.cos(increment/2) - demiDiagonale <= ep.rayonInterieurM) return echec("degagement");
    if (ep.type === "helicoidal" && pieds.length*increment > 2*Math.PI) {
      // Garde conservatrice sur la limite du tour suivant : pas de rail dans une marche au-dessus.
      const libre = (Math.floor(2*Math.PI/increment)-1)*conception.conception.hauteurMarcheM-ep.epaisseurM;
      if (libre <= hauteurM + TOL) return echec("degagement");
    }
  }

  const appuis = appuisReels(m,source.occurrence,pieds,demiDiagonale,lecture.objet.gardeEtude?.occurrence);
  if (!appuis) return echec("appui");
  const points = appuis.map(a => a.piedMondeM);
  const portees = points.slice(1).map((q,i) => Math.hypot(q.x-points[i]!.x,q.y-points[i]!.y));
  if (portees.some(l => !Number.isFinite(l) || l <= Math.max(1e-3,sectionM*Math.SQRT2))) return echec("chemin");
  const pas = Math.max(...portees);
  const chemin: CheminLu = { points, profil:rive.volee === "palier-arriere" ? "horizontal" : "pente",
    longueur:longueurEnLong(points), longueurPlan:longueurEnPlan(points) };
  // Pas >= portée de chaque tronçon : F07 ne place de poteaux qu'aux sommets approuvés.
  // Vide = pas sélectionne explicitement un modèle d'étude sans remplissage, pas une valeur réglementaire.
  const f07: ParametresGardeCorps = { hauteur:hauteurM, pas, barreau:sectionM, vide:pas, mainCourante:sectionM };
  if (erreurParametresGardeCorps(f07)) return echec("dimensions");
  const calcul = calculGardeCorps(chemin,f07);
  if (calcul.poteaux.length !== appuis.length || calcul.barreaux.length || calcul.poteaux.some(({ pied },i) => {
    const attendu = points[i]!;
    return Math.hypot(pied.x-attendu.x,pied.y-attendu.y,pied.z-attendu.z) > TOL;
  })) return echec("appui");
  const faces = facesGardeCorps(chemin,f07);
  if (!faces.length || faces.some(f => f.some(b => b.some(q => ![q.x,q.y,q.z].every(Number.isFinite))))) return echec("chemin");
  return { ok:true, source, chemin, appuis, faces, statut:"etude-sans-remplissage-ni-validation" };
}

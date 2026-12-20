import { verifierProduitIfcQ12, verifierTremieIfcQ12, type GrapheIfcQ12 } from "./ifc-q12-admission.js";
import { enumDe, listeDe, refDe, texteDe, type ArgStep, type EntiteIfcStep } from "./ifc-step.js";
import type { Vec3 } from "./vecteur.js";

/** Contour natif de l'extrusion à sa base, en coordonnées monde et en mètres. */
export interface SourceVideIfcQ12 {
  readonly contour: readonly Vec3[];
  readonly base: number;
  readonly hauteur: number;
}

export interface SourceDalleIfcQ12 extends SourceVideIfcQ12 {
  readonly tremies: readonly (readonly Vec3[])[];
}

interface Mesure<U extends "m2" | "m3"> {
  readonly avant: number;
  readonly apres: number;
  readonly ecart: number;
  readonly borne: number;
  readonly unite: U;
}

interface RefusMesureExtrusion {
  readonly ok: false;
  readonly motif: "geometrie" | "metre";
  readonly detail: string;
  readonly step: number;
}

export type MesureVideIfcQ12 = { readonly ok: true; readonly volume: Mesure<"m3"> } | RefusMesureExtrusion;

export type MesuresDalleIfcQ12 =
  | { readonly ok: true; readonly surfaceBrute: Mesure<"m2">; readonly surfaceNette: Mesure<"m2">; readonly volumeBrut: Mesure<"m3">; readonly volumeNet: Mesure<"m3"> }
  | RefusMesureExtrusion;

type Point2 = Pick<Vec3, "x" | "y">;
type PointGrille = readonly [bigint, bigint];
type Segment = readonly [PointGrille, PointGrille];

interface Extrusion {
  readonly anneau: readonly Point2[];
  readonly base: number;
  readonly hauteur: number;
}

const DECIMALES_STEP = 6;
const DEMI_PAS_STEP = 0.5 * 10 ** -DECIMALES_STEP;
const valeurStep = (v: number): number => Number(v.toFixed(DECIMALES_STEP));
const erreurStep = (v: number): number => DEMI_PAS_STEP + Number.EPSILON * Math.abs(v);
const clePoint = (p: Point2): string => `${p.x}/${p.y}`;

function entite(graphe: GrapheIfcQ12, arg: ArgStep | undefined, type: string): EntiteIfcStep | undefined {
  const e = graphe.entites.get(refDe(arg) ?? 0);
  return e?.type === type ? e : undefined;
}

function coordonnees(e: EntiteIfcStep | undefined, dimension: number): readonly number[] | null {
  const valeurs = listeDe(e?.args[0]);
  return e?.args.length === 1 && valeurs.length === dimension
    && valeurs.every((v): v is number => typeof v === "number" && Number.isFinite(v)) ? valeurs : null;
}

function cotePlacement(graphe: GrapheIfcQ12, arg: ArgStep | undefined): number | null {
  const axe = entite(graphe, arg, "IFCAXIS2PLACEMENT3D");
  if (axe?.args.length !== 3 || axe.args[1] !== null || axe.args[2] !== null) return null;
  const point = coordonnees(entite(graphe, axe.args[0], "IFCCARTESIANPOINT"), 3);
  return point && point[0] === 0 && point[1] === 0 ? point[2]! : null;
}

function itemUnique(e: EntiteIfcStep | undefined, indice: number): ArgStep | undefined {
  const items = listeDe(e?.args[indice]);
  return items.length === 1 ? items[0] : undefined;
}

export function lireExtrusionIfcQ12(graphe: GrapheIfcQ12, produit: EntiteIfcStep): Extrusion | null {
  const placement = entite(graphe, produit.args[5], "IFCLOCALPLACEMENT");
  if (placement?.args.length !== 2 || cotePlacement(graphe, placement.args[1]) !== 0) return null;
  if (placement.args[0] !== null) {
    // Le placement des trémies F074 est relatif à celui de la dalle hôte.
    // Les deux placements doivent être identitaires et le lien d’hôte doit être attesté.
    const preuve = verifierTremieIfcQ12(graphe, produit.id);
    if (!preuve.ok) return null;
    const hote = entite(graphe, preuve.hote.args[5], "IFCLOCALPLACEMENT");
    if (hote?.args.length !== 2 || hote.id !== refDe(placement.args[0]) || hote.args[0] !== null
      || cotePlacement(graphe, hote.args[1]) !== 0) return null;
  }
  const definition = entite(graphe, produit.args[6], "IFCPRODUCTDEFINITIONSHAPE");
  const representation = entite(graphe, itemUnique(definition, 2), "IFCSHAPEREPRESENTATION");
  if (texteDe(representation?.args[1]) !== "Body" || texteDe(representation?.args[2]) !== "SweptSolid") return null;
  const sousContexte = entite(graphe, representation?.args[0], "IFCGEOMETRICREPRESENTATIONSUBCONTEXT");
  const contexte = entite(graphe, sousContexte?.args[6], "IFCGEOMETRICREPRESENTATIONCONTEXT");
  if (contexte?.args[2] !== 3 || cotePlacement(graphe, contexte.args[4]) !== 0) return null;
  const solide = entite(graphe, itemUnique(representation, 3), "IFCEXTRUDEDAREASOLID");
  if (solide?.args.length !== 4) return null;
  const profil = entite(graphe, solide.args[0], "IFCARBITRARYCLOSEDPROFILEDEF");
  const profondeur = solide.args[3];
  const direction = coordonnees(entite(graphe, solide.args[2], "IFCDIRECTION"), 3);
  const base = cotePlacement(graphe, solide.args[1]);
  if (profil?.args.length !== 3 || enumDe(profil.args[0]) !== "AREA" || base === null
    || typeof profondeur !== "number" || !Number.isFinite(profondeur) || profondeur <= 0
    || !direction || direction[0] !== 0 || direction[1] !== 0 || direction[2] !== 1) return null;
  const polyligne = entite(graphe, profil.args[2], "IFCPOLYLINE");
  const anneau: Point2[] = [];
  for (const arg of listeDe(polyligne?.args[0])) {
    const p = coordonnees(entite(graphe, arg, "IFCCARTESIANPOINT"), 2);
    if (!p) return null;
    anneau.push({ x: p[0]!, y: p[1]! });
  }
  if (anneau.length < 4 || clePoint(anneau[0]!) !== clePoint(anneau.at(-1)!)) return null;
  anneau.pop();
  return { anneau, base, hauteur: profondeur };
}

/** Clé d'un anneau simple indépendante du sommet de départ et du sens de parcours. */
function cleAnneau(anneau: readonly Point2[]): string | null {
  const cles = anneau.map(clePoint);
  if (cles.length < 3 || new Set(cles).size !== cles.length) return null;
  let indice = 0;
  for (let i = 1; i < cles.length; i++) if (cles[i]! < cles[indice]!) indice = i;
  const suivant = cles[(indice + 1) % cles.length]!;
  const precedent = cles[(indice + cles.length - 1) % cles.length]!;
  const sens = suivant < precedent ? 1 : -1;
  return cles.map((_, i) => cles[(indice + cles.length + i * sens) % cles.length]).join(";");
}

function projeterAnneaux(anneaux: readonly (readonly Point2[])[]): PointGrille[][] | null {
  const resultats: PointGrille[][] = [];
  for (const anneau of anneaux) {
    const points: PointGrille[] = [];
    for (const { x, y } of anneau) {
      const sx = x.toFixed(DECIMALES_STEP), sy = y.toFixed(DECIMALES_STEP);
      if (!sx.includes(".") || !sy.includes(".") || Number(sx) !== x || Number(sy) !== y) return null;
      points.push([BigInt(sx.replace(".", "")), BigInt(sy.replace(".", ""))]);
    }
    resultats.push(points);
  }
  return resultats;
}

const orienter = (a: PointGrille, b: PointGrille, p: PointGrille): bigint =>
  (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

function entre(v: bigint, a: bigint, b: bigint): boolean {
  return a <= b ? a <= v && v <= b : b <= v && v <= a;
}

function surSegment([a, b]: Segment, p: PointGrille): boolean {
  return orienter(a, b, p) === 0n && entre(p[0], a[0], b[0]) && entre(p[1], a[1], b[1]);
}

function seCoupent(ab: Segment, cd: Segment): boolean {
  const [a, b] = ab, [c, d] = cd;
  if (surSegment(ab, c) || surSegment(ab, d) || surSegment(cd, a) || surSegment(cd, b)) return true;
  const ac = orienter(a, b, c), ad = orienter(a, b, d);
  const ca = orienter(c, d, a), cb = orienter(c, d, b);
  return ac !== 0n && ad !== 0n && ca !== 0n && cb !== 0n && (ac > 0n) !== (ad > 0n) && (ca > 0n) !== (cb > 0n);
}

function interieur(p: PointGrille, bords: readonly Segment[]): boolean {
  let dedans = false;
  for (const segment of bords) {
    const [a, b] = segment;
    if (surSegment(segment, p)) return false;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && (b[1] > a[1]) === (orienter(a, b, p) > 0n)) dedans = !dedans;
  }
  return dedans;
}

function verifierAnneaux(anneaux: readonly (readonly PointGrille[])[]): boolean {
  const bords = anneaux.map((points) => points.map((p, i): Segment => [p, points[(i + 1) % points.length]!]));
  for (const segments of bords) {
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 2; j < segments.length; j++) {
        if (i === 0 && j === segments.length - 1) continue;
        if (seCoupent(segments[i]!, segments[j]!)) return false;
      }
    }
  }
  const corps = bords[0]!;
  for (let i = 1; i < bords.length; i++) {
    const trou = bords[i]!;
    if (!interieur(trou[0]![0], corps) || trou.some((s) => corps.some((c) => seCoupent(s, c)))) return false;
    for (let j = 1; j < i; j++) {
      const autre = bords[j]!;
      if (interieur(trou[0]![0], autre) || interieur(autre[0]![0], trou)
        || trou.some((s) => autre.some((t) => seCoupent(s, t)))) return false;
    }
  }
  return true;
}

interface AireAnneau {
  readonly aire: number;
  readonly absolus: number;
  readonly propagation: number;
}

function aireAnneau(anneau: readonly Point2[], origine: Point2, propager: boolean): AireAnneau {
  let determinant = 0, absolus = 0, propagation = 0;
  for (let i = 0; i < anneau.length; i++) {
    const a = anneau[i]!, b = anneau[(i + 1) % anneau.length]!;
    const ax = a.x - origine.x, ay = a.y - origine.y;
    const bx = b.x - origine.x, by = b.y - origine.y;
    const direct = ax * by, inverse = ay * bx;
    determinant += direct - inverse;
    absolus += Math.abs(direct) + Math.abs(inverse);
    if (propager) {
      // Chaque monôme XY reçoit |x|dy + |y|dx + dxdy. L'origine commune n'est pas arrondie.
      const dax = erreurStep(valeurStep(a.x)), day = erreurStep(valeurStep(a.y));
      const dbx = erreurStep(valeurStep(b.x)), dby = erreurStep(valeurStep(b.y));
      propagation += Math.abs(ax) * dby + (Math.abs(by) + dby) * dax
        + Math.abs(ay) * dbx + (Math.abs(bx) + dbx) * day;
    }
  }
  return { aire: Math.abs(determinant) / 2, absolus: absolus / 2, propagation: propagation / 2 };
}

function mesure<U extends "m2" | "m3">(avant: number, apres: number, borne: number, unite: U): Mesure<U> | null {
  const ecart = Math.abs(avant - apres);
  return Number.isFinite(borne) && Number.isFinite(ecart) && avant > 0 && apres > 0 && ecart <= borne
    ? { avant, apres, ecart, borne, unite }
    : null;
}

function mesureAire(avant: AireAnneau, apres: AireAnneau, gamma: number): Mesure<"m2"> | null {
  const borne = avant.propagation * (1 + gamma) + (avant.absolus + apres.absolus) * gamma;
  return mesure(avant.aire, apres.aire, borne, "m2");
}

function mesureVolume(aire: Mesure<"m2">, hauteur: number, hauteurRelue: number, gamma: number): Mesure<"m3"> | null {
  const avant = aire.avant * hauteur;
  const apres = aire.apres * hauteurRelue;
  const erreurHauteur = erreurStep(hauteurRelue);
  const borne = (aire.borne * (hauteur + erreurHauteur) + aire.avant * erreurHauteur) * (1 + gamma)
    + (avant + apres) * gamma;
  return mesure(avant, apres, borne, "m3");
}

function retrancher(corps: AireAnneau, trous: readonly AireAnneau[]): AireAnneau {
  return trous.reduce((s, t) => ({ aire: s.aire - t.aire, absolus: s.absolus + t.absolus,
    propagation: s.propagation + t.propagation }), corps);
}

function gammaSurface(anneaux: readonly (readonly Vec3[])[]): number {
  const operations = 2 * anneaux.reduce((total, anneau) => total + anneau.length, 0) + anneaux.length + 16;
  // Sommes des monômes et des anneaux, avec un facteur gamma_n évalué avec deux fois l'unité d'arrondi.
  const erreur = operations * Number.EPSILON;
  return erreur / (1 - erreur);
}

function planValide(source: SourceVideIfcQ12, anneaux: readonly (readonly Vec3[])[]): boolean {
  return Number.isFinite(source.base) && Number.isFinite(source.hauteur) && source.hauteur > 0
    && anneaux.every((anneau) => anneau.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.z === source.base));
}

function cleAnneauAttendu(anneau: readonly Point2[]): string | null {
  return cleAnneau(anneau.map((p) => ({ x: valeurStep(p.x), y: valeurStep(p.y) })));
}

/** Mesure un vide dont le lien au produit hôte est vérifié par l'appelant. */
export function mesurerVideIfcQ12(graphe: GrapheIfcQ12, stepVide: number, source: SourceVideIfcQ12): MesureVideIfcQ12 {
  const refus = (motif: RefusMesureExtrusion["motif"], detail: string): RefusMesureExtrusion => ({ ok: false, motif, detail, step: stepVide });
  if (Object.values(graphe.unites).some((facteur) => facteur !== 1)) return refus("metre", "unites-non-metriques");
  if (!planValide(source, [source.contour])) return refus("geometrie", "plan-natif-invalide");
  const e = graphe.entites.get(stepVide);
  if (e?.type !== "IFCOPENINGELEMENT" && e?.type !== "IFCOPENINGSTANDARDCASE") return refus("geometrie", "vide-attendu");
  const extrusion = lireExtrusionIfcQ12(graphe, e);
  if (!extrusion || extrusion.base !== valeurStep(source.base) || extrusion.hauteur !== valeurStep(source.hauteur)) {
    return refus("geometrie", "extrusion-vide-contradictoire");
  }
  const attendu = cleAnneauAttendu(source.contour);
  if (attendu === null || attendu !== cleAnneau(extrusion.anneau)) return refus("geometrie", "contour-vide-contradictoire");
  const grille = projeterAnneaux([extrusion.anneau]);
  if (!grille || !verifierAnneaux(grille)) return refus("geometrie", "anneaux-relus-invalides");
  const origine = source.contour[0]!;
  const gamma = gammaSurface([source.contour]);
  const aire = mesureAire(aireAnneau(source.contour, origine, true), aireAnneau(extrusion.anneau, origine, false), gamma);
  if (!aire) return refus("metre", "aire-hors-borne");
  const volume = mesureVolume(aire, source.hauteur, extrusion.hauteur, gamma);
  return volume ? { ok: true, volume } : refus("metre", "volume-hors-borne");
}

/** Relit la géométrie émise et déduit chaque vide traversant attesté, une seule fois. */
export function mesurerDalleIfcQ12(graphe: GrapheIfcQ12, stepDalle: number, source: SourceDalleIfcQ12): MesuresDalleIfcQ12 {
  const geometrie = (detail: string, step = stepDalle): MesuresDalleIfcQ12 => ({ ok: false, motif: "geometrie", detail, step });
  const metre = (detail: string): MesuresDalleIfcQ12 => ({ ok: false, motif: "metre", detail, step: stepDalle });
  if (Object.values(graphe.unites).some((facteur) => facteur !== 1)) return metre("unites-non-metriques");
  const anneauxSource = [source.contour, ...source.tremies];
  if (!planValide(source, anneauxSource)) return geometrie("plan-natif-invalide");
  const objet = verifierProduitIfcQ12(graphe, stepDalle);
  if (!objet.ok) return geometrie(objet.motif, objet.step);
  if (objet.produit.type !== "IFCSLAB") return geometrie("dalle-attendue");
  const dalle = lireExtrusionIfcQ12(graphe, objet.produit);
  if (!dalle || dalle.base !== valeurStep(source.base) || dalle.hauteur !== valeurStep(source.hauteur)) return geometrie("extrusion-dalle-contradictoire");
  const clesSource = anneauxSource.map(cleAnneauAttendu);
  if (clesSource.some((cle) => cle === null) || new Set(clesSource).size !== clesSource.length) return geometrie("contours-natifs-confondus");
  if (cleAnneau(dalle.anneau) !== clesSource[0]) return geometrie("contour-dalle-contradictoire");

  const vides = new Map<string, Extrusion>();
  for (const [stepVide, relations] of graphe.relationsVides) {
    if (!relations.some((relation) => refDe(relation.args[4]) === stepDalle)) continue;
    const preuve = verifierTremieIfcQ12(graphe, stepVide, stepDalle);
    if (!preuve.ok) return geometrie(preuve.motif, preuve.step);
    const vide = lireExtrusionIfcQ12(graphe, preuve.vide);
    if (!vide || vide.base !== dalle.base || vide.hauteur !== dalle.hauteur) return geometrie("vide-non-traversant", stepVide);
    const cle = cleAnneau(vide.anneau);
    if (cle === null || vides.has(cle)) return geometrie("contour-vide-ambigu", stepVide);
    vides.set(cle, vide);
  }
  if (vides.size !== source.tremies.length) return geometrie("nombre-vides-contradictoire");
  const anneauxRelus = [dalle.anneau];
  for (const cle of clesSource.slice(1)) {
    const vide = cle === null ? undefined : vides.get(cle);
    if (!vide) return geometrie("contour-vide-contradictoire");
    anneauxRelus.push(vide.anneau);
  }
  // Les comparaisons topologiques se font sur les micromètres entiers du STEP :
  // un contact créé par l'arrondi ne peut pas devenir une trémie admissible.
  const grille = projeterAnneaux(anneauxRelus);
  if (!grille || !verifierAnneaux(grille)) return geometrie("anneaux-relus-invalides");

  const origine = source.contour[0]!;
  const [bruteAvant, ...trousAvant] = anneauxSource.map((anneau) => aireAnneau(anneau, origine, true));
  const [bruteApres, ...trousApres] = anneauxRelus.map((anneau) => aireAnneau(anneau, origine, false));
  const gamma = gammaSurface(anneauxSource);
  const surfaceBrute = mesureAire(bruteAvant!, bruteApres!, gamma);
  const surfaceNette = mesureAire(retrancher(bruteAvant!, trousAvant), retrancher(bruteApres!, trousApres), gamma);
  if (!surfaceBrute || !surfaceNette || trousAvant.some((t) => t.aire <= 0) || trousApres.some((t) => t.aire <= 0)) return metre("aire-hors-borne");
  const volumeBrut = mesureVolume(surfaceBrute, source.hauteur, dalle.hauteur, gamma);
  const volumeNet = mesureVolume(surfaceNette, source.hauteur, dalle.hauteur, gamma);
  if (!volumeBrut || !volumeNet) return metre("volume-hors-borne");
  return { ok: true, surfaceBrute, surfaceNette, volumeBrut, volumeNet };
}

/**
 * GDE-L05 · Exports d'un diagramme enregistré : plan composé pur, puis SVG multicouche, PDF et DXF.
 *
 * L'hôte (le serveur) résout les droits, relit les objets et rend son verdict AVANT d'appeler ce module ; il lui
 * transmet des calques déjà autorisés. Le module ne lit rien, n'écrit rien et ne date rien : mêmes entrées, mêmes
 * octets. Le fond cartographique (tuiles) n'est jamais inclus, et le fichier le dit en français et en anglais.
 * Aucune image matricielle n'est produite : un calque matriciel est refusé par l'hôte, jamais capturé.
 */
import { glyphesPolice, objetsPolice, type PoliceTrueType } from "@parcours/core-geometry/police-pdf";
import { cadreDiagramme, lireModeCadreDiagramme, type CadreDiagramme, type ModeCadreDiagramme } from "./cadre-diagramme.js";
import { validerGeoJSON } from "./geojson.js";
import { statutsReperes } from "./annotations-plan.js";
import { gabaritsPlan, type FeuillePlan } from "./gabarits-plan.js";
import { formatNombre, RAYON_MOYEN_M, libelleDistance } from "./mesures.js";

export const FORMATS_EXPORT_DIAGRAMME = ["svg", "pdf", "dxf"] as const;
export type FormatExportDiagramme = (typeof FORMATS_EXPORT_DIAGRAMME)[number];
export const FORMAT_SVG_DIAGRAMME = "fadi-diagramme-svg/1" as const;
/** Mention portée par chaque fichier : le fond cartographique n'est pas exporté. */
export const MENTION_FOND = { fr: "Fond non inclus", en: "Basemap not included" } as const;
/** Feuille avec terrain : la teinte d'altitude est une image, elle n'est pas exportée non plus. */
export const MENTION_ALTITUDE = { fr: "Teinte d'altitude non incluse", en: "Elevation tint not included" } as const;
export type LangueExport = "fr" | "en";
/** Mots de Fadi écrits sur une feuille, dans une seule langue ; noms, crédits et licences des données ne sont pas traduits. */
const MOTS = {
  fr: {
    situation: "Situation", topographie: "Topographie et courbes", superposition: "Superposition",
    echelle: "Nord en haut · échelle locale approximative", contour: "Contour de la zone", sommets: "Sommets de la zone",
    maitresses: "Courbes maîtresses", courbes: "Courbes de niveau", revision: (n: number) => `Révision de la zone ${n} · Mercator`,
    pas: (pas: string, equidistance: string) => `Pas du terrain ${pas} m / Équidistance ${equidistance} m`,
    lacunes: "Lacunes du terrain non évaluées", credit: " : ", reperes: "Repères",
    nonListes: (n: number) => (n > 1 ? `${n} repères non listés` : "1 repère non listé"),
    horsPlan: (n: number) => (n > 1 ? `${n} repères hors du plan` : "1 repère hors du plan"),
    unites: (altitudes: boolean, papier: string) => `Longueurs ${altitudes ? "et altitudes " : ""}en mètres · environ 1:${papier} sur A4`, reference: (r: string | null) => `Référence des altitudes : ${r ?? "non déclarée par la source"}`,
    statuts: { ...statutsReperes, absent: "Sans preuve / Non évaluée" },
    description: "Diagramme orienté au nord. Échelle locale approximative.",
  },
  en: {
    situation: "Location", topographie: "Topography and contours", superposition: "Overlay",
    echelle: "North up · approximate local scale", contour: "Study area boundary", sommets: "Area vertices",
    maitresses: "Index contours", courbes: "Contour lines", revision: (n: number) => `Area revision ${n} · Mercator`,
    pas: (pas: string, equidistance: string) => `Terrain resolution ${pas} m / Contour interval ${equidistance} m`,
    lacunes: "Terrain gaps not assessed", credit: ": ", reperes: "Markers",
    nonListes: (n: number) => (n > 1 ? `${n} markers not listed` : "1 marker not listed"),
    horsPlan: (n: number) => (n > 1 ? `${n} markers off the plan` : "1 marker off the plan"),
    unites: (altitudes: boolean, papier: string) => `Lengths ${altitudes ? "and elevations " : ""}in metres · about 1:${papier} on A4`, reference: (r: string | null) => `Elevation reference: ${r ?? "not declared by the source"}`,
    statuts: { illustratif: "Illustrative", estime: "Estimated", mesure: "Measured", calcule: "Calculated", absent: "No evidence / Not assessed" },
    description: "Diagram oriented to the north. Approximate local scale.",
  },
} as const;
export const decimales = (v: string, langue: LangueExport) => (langue === "en" ? v.replace(",", ".") : v.replace(".", ","));
/** Entrées de légende écrites par Fadi (jamais les catégories de la source). */
export function libelleLegende(s: string, langue: LangueExport): string {
  if (langue === "fr") return s;
  return s === "Valeur absente" ? "Missing value" : s === "Catégorie non évaluée" ? "Category not assessed" : s.replace(/^Autres catégories : (\d+)$/, "Other categories: $1");
}
/** Borne du volume dessiné (coordonnées écrites), au-delà l'export est refusé avec son motif. */
export const POINTS_MAX_EXPORT = 400_000;

export function lireFormatExportDiagramme(v: unknown): FormatExportDiagramme | null {
  return FORMATS_EXPORT_DIAGRAMME.find((f) => f === v) ?? null;
}

export interface GeometrieExport {
  readonly type: string;
  readonly coordinates?: unknown;
  readonly geometries?: readonly GeometrieExport[];
}

export interface EntreeLegendeExport {
  readonly libelle: string;
  readonly couleur: string;
}

/** Calque autorisé par l'hôte : objets déjà filtrés et colorés selon la composition enregistrée. */
export interface CalqueExport {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string;
  readonly opacite: number;
  /** Couleur du contour des surfaces si elle n'est pas celle de l'objet (couche colorée par un indicateur). */
  readonly contour?: string;
  readonly objets: readonly { readonly code: string; readonly geometrie: GeometrieExport; readonly couleur: string }[];
  readonly legende: readonly EntreeLegendeExport[];
  readonly attribution: string;
  readonly licence: string;
}

export interface TraceZoneExport {
  readonly type: "contour" | "sommets";
  readonly visible: boolean;
  readonly opacite: number;
}

/** Courbes de niveau du terrain choisi pour la feuille, lues et autorisées par l'hôte ; crédits du terrain, ligne à ligne. */
export interface ReliefExport {
  readonly versionId: string;
  readonly equidistance: number;
  readonly courbes: readonly { readonly altitude: number; readonly maitresse: boolean; readonly geometrie: GeometrieExport }[];
  readonly titre: string;
  /** Source, attribution et licence, précédées de l'étiquette s'il y en a une : tels que la source les donne. */
  readonly credits: readonly string[];
  /** Référence verticale déclarée par la source, sinon `null`. */
  readonly reference: string | null;
  /** Pas du terrain, en mètres. */
  readonly pas: number;
}

/** Repère placé sur le plan ; `valeur` seulement si une preuve la porte, avec son unité. */
export interface RepereExport {
  readonly coucheId: string;
  readonly texte: string;
  readonly statut: "illustratif" | "estime" | "mesure" | "calcule" | "absent";
  readonly valeur: string | null;
  readonly position: readonly [number, number];
  readonly couleur: string;
  readonly angle: number;
  readonly taille: number;
}

/** Feuille L04 enregistrée : gabarit, orientation, place de la légende et relief éventuel. */
export interface FeuilleExport {
  readonly gabarit: FeuillePlan["gabarit"];
  readonly orientation: FeuillePlan["orientation"];
  readonly legende: FeuillePlan["legende"];
  readonly relief: ReliefExport | null;
  /** Langue des mots de Fadi : celle de la personne qui exporte. */
  readonly langue: LangueExport;
  /** Repères du diagramme (X-191) ; un calque seul n'emporte que les siens. */
  readonly reperes: readonly RepereExport[];
}

export interface DemandePlanDiagramme {
  readonly diagramme: { readonly id: string; readonly revision: number; readonly nom: string };
  readonly zone: { readonly id: string; readonly revision: number; readonly geometrie: GeometrieExport };
  readonly cadre: ModeCadreDiagramme;
  /** Traces de la zone dans l'ordre du diagramme : la première est dessinée au-dessus. */
  readonly traces: readonly TraceZoneExport[];
  /** Calques dans l'ordre de la composition : le premier est dessous. */
  readonly calques: readonly CalqueExport[];
  readonly decisionExportId: string;
  /** `null` = tout le diagramme ; sinon le seul calque exporté. */
  readonly calqueSeul: string | null;
  /** Absente : plan libre. */
  readonly feuille?: FeuilleExport | undefined;
}

type Point = readonly [number, number];
export type ElementExport =
  | { readonly genre: "surface"; readonly anneaux: readonly (readonly Point[])[]; readonly remplissage: string; readonly trait: string; readonly opaciteRemplissage: number }
  | { readonly genre: "ligne"; readonly points: readonly Point[]; readonly trait: string; readonly epaisseur?: number; readonly altitude?: number }
  | { readonly genre: "texte"; readonly x: number; readonly y: number; readonly texte: string; readonly taille: number; readonly couleur: string }
  | { readonly genre: "point"; readonly x: number; readonly y: number; readonly remplissage: string; readonly trait: string; readonly rayon: number };

export interface GroupeExport {
  /** `calque-<coucheId>`, `zone-<trace>` ou `terrain-<courbes | maitresses>`. */
  readonly id: string;
  readonly coucheId: string | null;
  readonly versionId: string | null;
  readonly titre: string;
  readonly opacite: number;
  readonly elements: readonly ElementExport[];
}

export interface LigneCartouche {
  readonly nature: "titre" | "echelle" | "legende" | "attribution" | "fond";
  readonly texte: string;
  readonly y: number;
  readonly taille: number;
  /** Pastille de légende devant le texte, sinon `null`. */
  readonly pastille: string | null;
  readonly retrait: number;
  /** Bord gauche de la ligne (10 sur un plan libre). */
  readonly x?: number;
  /** Échantillon de ligne à la place de la pastille carrée : épaisseur. */
  readonly trait?: number;
  /** Pastille ronde : la couche est faite de points. */
  readonly rond?: true;
  /** Flèche d'un repère, tournée comme sur le plan (degrés). */
  readonly fleche?: number;
}

/** Page d'une feuille, en unités du plan : le carré du plan reste à (0, 0) – (220, 220). */
export interface PageFeuille {
  readonly x: number;
  readonly y: number;
  readonly largeur: number;
  readonly hauteur: number;
  readonly largeurMm: number;
  readonly hauteurMm: number;
}

export interface PlanDiagramme {
  readonly feuille?: PageFeuille & { readonly langue: LangueExport };
  readonly largeur: 220;
  readonly hauteur: number;
  readonly cadre: CadreDiagramme;
  readonly barreMetres: number;
  /** Longueur dessinée de la barre d'échelle, en unités du plan : 50 sur un plan libre, une longueur ronde sur une feuille. */
  readonly barreUnites: number;
  readonly groupes: readonly GroupeExport[];
  readonly cartouche: readonly LigneCartouche[];
  readonly titre: string;
  readonly metadonnees: Readonly<Record<string, unknown>>;
}

export type ResultatPlanDiagramme =
  | { readonly ok: true; readonly plan: PlanDiagramme }
  | { readonly ok: false; readonly motif: "zone" | "volume" | "calque" | "entree" | "legende" };

const ID = /^[A-Za-z0-9_.-]{1,64}$/;
export const COULEUR = /^#[0-9a-fA-F]{6}$/;
export const texteValide = (s: unknown, n: number): s is string =>
  typeof s === "string" && s.trim().length > 0 && s.length <= n && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(s);

/** Projection du diagramme (même cadrage que `diagrammeZone`) : Mercator, emprise de la zone dans un carré de 220. */
export function projectionDiagramme(zoneGeometrie: GeometrieExport):
  { readonly projeter: (lon: number, lat: number) => Point; readonly barreMetres: number; readonly empriseVue: readonly [number, number, number, number] } | null {
  const type = zoneGeometrie.type;
  if (type !== "Polygon" && type !== "MultiPolygon") return null;
  const lu = validerGeoJSON({ type: "Feature", properties: {}, geometry: zoneGeometrie });
  if (!lu.ok || !lu.rapport.emprise) return null;
  const [ouest, sud, est, nord] = lu.rapport.emprise;
  if (est - ouest >= 180 || nord >= 85 || sud <= -85 || est <= ouest || nord <= sud) return null;
  const ordonnee = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
  const largeur = ((est - ouest) * Math.PI) / 180;
  const hauteur = ordonnee(nord) - ordonnee(sud);
  const facteur = 200 / Math.max(largeur, hauteur);
  const x0 = (220 - largeur * facteur) / 2;
  const y0 = (220 - hauteur * facteur) / 2;
  const latitudeCentrale = Math.atan(Math.sinh((ordonnee(nord) + ordonnee(sud)) / 2));
  // Emprise géographique du carré 220 × 220 entier (le cadre y est inscrit) : bornes de la lecture des objets.
  const lon = (x: number) => ouest + ((x - x0) / facteur) * 180 / Math.PI;
  const lat = (y: number) => (Math.atan(Math.sinh(ordonnee(nord) - (y - y0) / facteur)) * 180) / Math.PI;
  return {
    projeter: (lo, la) => [x0 + ((lo - ouest) * Math.PI) / 180 * facteur, y0 + (ordonnee(nord) - ordonnee(la)) * facteur],
    barreMetres: (50 * RAYON_MOYEN_M * Math.cos(latitudeCentrale)) / facteur,
    empriseVue: [lon(0), lat(220), lon(220), lat(0)],
  };
}

export const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

export function estPosition(p: unknown): p is [number, number] {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
    Math.abs(p[0] as number) <= 180 && Math.abs(p[1] as number) < 85;
}

/** Éléments d'une géométrie GeoJSON projetée ; une géométrie illisible ne produit rien (jamais inventée). */
export function elementsDe(g: GeometrieExport, projeter: (lon: number, lat: number) => Point, couleur: string, compte: { n: number }): ElementExport[] {
  const pt = (p: [number, number]): Point => {
    compte.n++;
    const [x, y] = projeter(p[0], p[1]);
    return [r4(x), r4(y)];
  };
  const anneaux = (a: unknown): Point[][] | null =>
    Array.isArray(a) && a.every((r) => Array.isArray(r) && r.length >= 4 && r.every(estPosition))
      ? (a as [number, number][][]).map((r) => r.map(pt))
      : null;
  const ligne = (l: unknown): Point[] | null => (Array.isArray(l) && l.length >= 2 && l.every(estPosition) ? (l as [number, number][]).map(pt) : null);
  const c = g.coordinates;
  switch (g.type) {
    case "Point":
      if (!estPosition(c)) return [];
      { const [x, y] = pt(c); return [{ genre: "point", x, y, remplissage: couleur, trait: "#22383e", rayon: 2.5 }]; }
    case "MultiPoint":
      return Array.isArray(c) ? c.filter(estPosition).map((p) => { const [x, y] = pt(p); return { genre: "point" as const, x, y, remplissage: couleur, trait: "#22383e", rayon: 2.5 }; }) : [];
    case "LineString": { const l = ligne(c); return l ? [{ genre: "ligne", points: l, trait: couleur }] : []; }
    case "MultiLineString":
      return Array.isArray(c) ? c.flatMap((x) => { const l = ligne(x); return l ? [{ genre: "ligne" as const, points: l, trait: couleur }] : []; }) : [];
    case "Polygon": { const a = anneaux(c); return a ? [{ genre: "surface", anneaux: a, remplissage: couleur, trait: couleur, opaciteRemplissage: 0.6 }] : []; }
    case "MultiPolygon":
      return Array.isArray(c) ? c.flatMap((x) => { const a = anneaux(x); return a ? [{ genre: "surface" as const, anneaux: a, remplissage: couleur, trait: couleur, opaciteRemplissage: 0.6 }] : []; }) : [];
    case "GeometryCollection":
      return (g.geometries ?? []).flatMap((x) => elementsDe(x, projeter, couleur, compte));
    default:
      return [];
  }
}

/**
 * Largeur d'un texte en cadratins, majorée d'après Helvetica : 0,95 pour M, W et les signes les plus larges, 0,78 pour
 * les autres capitales, 0,56 pour le reste (moyenne des minuscules et des chiffres).
 */
export function largeurTexte(s: string): number {
  let largeur = 0;
  for (const c of s) largeur += /[MW@%…—Œœ]/u.test(c) ? 0.95 : /[\p{Lu}mw&]/u.test(c) ? 0.78 : 0.56;
  return largeur;
}

/** Découpe un texte en lignes d'au plus `n` (caractères, ou l'unité de `mesure`), aux espaces si possible. */
export function couperTexte(s: string, n: number, mesure: (t: string) => number = (t) => t.length): string[] {
  const mots = s.trim().split(/\s+/);
  const lignes: string[] = [];
  let courante = "";
  for (const mot of mots) {
    for (let morceau = mot; morceau.length > 0;) {
      if (mesure(courante ? `${courante} ${morceau}` : morceau) <= n) { courante = courante ? courante + " " + morceau : morceau; morceau = ""; }
      else if (courante) { lignes.push(courante); courante = ""; }
      else {
        let fin = 1;
        while (fin < morceau.length && mesure(morceau.slice(0, fin + 1)) <= n) fin++;
        lignes.push(morceau.slice(0, fin));
        morceau = morceau.slice(fin);
      }
    }
  }
  if (courante) lignes.push(courante);
  return lignes;
}

const BRUN_COURBES = "#6b4423";
const FORMAT_A4 = [210, 297] as const;
const MARGE_MM = 12;
/** Côté du plan le plus petit admis sur une feuille ; en dessous, la légende ne tient pas et l'export est refusé. */
export const COTE_PLAN_MIN_MM = 90;
/** Sous le plan : barre d'échelle et nord. */
const BAS_PLAN = 14;
const ECART_MM = 6;
const PAS_LIGNE_MM = 4.2;
const LARGEUR_COLONNE_MM = 80;

/** Tient la place de l'échelle du papier pendant la mise en page (d'un seul tenant : jamais coupé). */
const ECHELLE_A_VENIR = "000000";

type EntreeCartouche = Pick<LigneCartouche, "nature" | "texte" | "pastille" | "retrait" | "trait" | "rond" | "fleche">;

/** Remplit les colonnes de `rangees` lignes sans jamais séparer les lignes d'une même entrée (un crédit reste entier). */
function repartir<T>(blocs: readonly (readonly T[])[], rangees: number): { l: T; colonne: number; rangee: number }[] {
  let colonne = 0, rangee = 0;
  return blocs.flatMap((bloc) => {
    if (rangee > 0 && rangee + bloc.length > rangees) { colonne++; rangee = 0; }
    return bloc.map((l) => ({ l, colonne, rangee: rangee++ }));
  });
}

/** Place le plan et sa légende sur la page A4 ; `null` si la légende ne tient pas (rien n'est coupé). */
function mettreEnPage(f: FeuilleExport, titre: string, entrees: readonly EntreeCartouche[]): { page: PageFeuille; lignes: LigneCartouche[] } | null {
  const [petit, grand] = FORMAT_A4;
  const largeurMm = f.orientation === "paysage" ? grand : petit;
  const hauteurMm = f.orientation === "paysage" ? petit : grand;
  const W = largeurMm - 2 * MARGE_MM;
  const couper = (texte: string, largeur: number, taille: number) => couperTexte(texte, Math.max(4.5, largeur / taille), largeurTexte);
  const enTete = [
    ...couper(titre, W, 5).map((texte) => ({ texte, taille: 5 })),
    { texte: MOTS[f.langue][f.gabarit], taille: 3.5 },
  ];
  const haut = MARGE_MM + enTete.reduce((h, l) => h + l.taille + 1.5, 0) + 2;
  const H = hauteurMm - MARGE_MM - haut;
  /** Lignes de chaque entrée : un bloc par entrée. */
  const decouper = (largeur: number) => entrees.map((e) => {
    const taille = e.nature === "legende" ? 3 : 2.7;
    const decalage = (e.retrait ? 3 : 0) + (e.pastille ? (e.trait ? 9 : 4) : 0);
    return couper(e.texte, largeur - decalage, taille).map((texte, i) => ({ ...e, texte, taille, decalage: e.retrait ? 3 : 0, pastille: i ? null : e.pastille }));
  });
  // Dimensions en millimètres : côté du plan (sa bande d'échelle comprise dans la hauteur), puis bloc de légende.
  const bas = 1 + BAS_PLAN / 220;
  let cote: number, x: number, y: number, colonnes: number, largeurColonne: number, rangees: number;
  if (f.legende === "droite") {
    cote = Math.min((W - ECART_MM) * 2 / 3, H / bas);
    colonnes = 1;
    largeurColonne = W - ECART_MM - cote;
    x = MARGE_MM + cote + ECART_MM;
    y = haut;
    rangees = decouper(largeurColonne).flat().length;
    if (rangees * PAS_LIGNE_MM > H) return null;
  } else {
    colonnes = Math.max(1, Math.floor((W + ECART_MM) / (LARGEUR_COLONNE_MM + ECART_MM)));
    largeurColonne = (W - (colonnes - 1) * ECART_MM) / colonnes;
    const blocs = decouper(largeurColonne);
    rangees = Math.max(Math.ceil(blocs.flat().length / colonnes), ...blocs.map((b) => b.length));
    while (repartir(blocs, rangees).at(-1)!.colonne >= colonnes) rangees++;
    cote = Math.min(W, (H - ECART_MM - rangees * PAS_LIGNE_MM) / bas);
    if (cote < COTE_PLAN_MIN_MM) return null;
    x = MARGE_MM;
    y = haut + cote * bas + ECART_MM;
  }
  const u = cote / 220;
  const planX = f.legende === "droite" ? MARGE_MM : MARGE_MM + (W - cote) / 2;
  const enX = (mm: number) => r4((mm - planX) / u);
  const enY = (mm: number) => r4((mm - haut) / u);
  const lignes: LigneCartouche[] = [];
  let yTitre = MARGE_MM;
  for (const l of enTete) {
    yTitre += l.taille;
    lignes.push({ nature: "titre", texte: l.texte, x: enX(MARGE_MM), y: enY(yTitre), taille: r4(l.taille / u), pastille: null, retrait: 0 });
    yTitre += 1.5;
  }
  repartir(decouper(largeurColonne), rangees).forEach(({ l, colonne, rangee }) => {
    lignes.push({
      nature: l.nature, texte: l.texte, pastille: l.pastille, retrait: r4(l.decalage / u), taille: r4(l.taille / u),
      x: enX(x + colonne * (largeurColonne + ECART_MM)), y: enY(y + rangee * PAS_LIGNE_MM + l.taille),
      ...(l.trait && l.pastille ? { trait: r4(l.trait) } : {}), ...(l.rond && l.pastille ? { rond: true as const } : {}),
      ...(l.fleche !== undefined && l.pastille ? { fleche: l.fleche } : {}),
    });
  });
  return { page: { x: enX(0), y: enY(0), largeur: r4(largeurMm / u), hauteur: r4(hauteurMm / u), largeurMm, hauteurMm }, lignes };
}

/** Courbes de niveau, sous les calques : lignes ordinaires, puis maîtresses avec leur altitude (comme à l'écran). */
function groupesRelief(relief: ReliefExport, langue: LangueExport, projeter: (lon: number, lat: number) => Point, compte: { n: number }): GroupeExport[] {
  const groupe = (maitresse: boolean): GroupeExport => ({
    id: maitresse ? "terrain-maitresses" : "terrain-courbes", coucheId: null, versionId: null,
    titre: maitresse ? MOTS[langue].maitresses : MOTS[langue].courbes, opacite: 0.9,
    elements: relief.courbes.filter((c) => c.maitresse === maitresse).flatMap((c) => {
      const lignes = elementsDe(c.geometrie, projeter, BRUN_COURBES, compte)
        .flatMap((e) => (e.genre === "ligne" ? [{ ...e, epaisseur: maitresse ? 1.6 : 0.6, altitude: c.altitude }] : []));
      if (!maitresse) return lignes;
      const cotes = lignes.flatMap((e): ElementExport[] => {
        const longueur = e.points.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - e.points[i]![0], p[1] - e.points[i]![1]), 0);
        const milieu = e.points[Math.floor(e.points.length / 2)]!;
        return longueur < 40 ? [] : [{ genre: "texte", x: milieu[0], y: milieu[1], texte: `${decimales(String(c.altitude), langue)} m`, taille: 5, couleur: BRUN_COURBES }];
      });
      return [...lignes, ...cotes];
    }),
  });
  return [groupe(false), groupe(true)];
}

/** Plus grande longueur ronde (1, 2 ou 5 suivi de zéros) dont la barre tient entre 28 et 70 unités du plan. */
export function longueurRonde(barreMetres: number): number {
  const max = barreMetres * 1.4, dix = 10 ** Math.floor(Math.log10(max));
  return ([5, 2, 1].find((n) => n * dix <= max) ?? 1) * dix;
}

/** Vrai si le point du plan est dans le cadre, bord compris. */
function dansCadre(f: CadreDiagramme, [x, y]: Point): boolean {
  if (f.type === "rectangle") return x >= f.x && x <= f.x + f.largeur && y >= f.y && y <= f.y + f.hauteur;
  if (f.type === "cercle") return Math.hypot(x - f.x, y - f.y) <= f.rayon;
  // Hexagone convexe : le point est du même côté de toutes les arêtes.
  const cotes = f.sommets.map(([ax, ay], i) => { const [bx, by] = f.sommets[(i + 1) % f.sommets.length]!; return (bx - ax) * (y - ay) - (by - ay) * (x - ax); });
  return cotes.every((c) => c >= 0) || cotes.every((c) => c <= 0);
}

/** Flèche d'un repère, comme à l'écran, autour de (x, y) ; `u` : échelle du symbole. */
const flecheRepere = (x: number, y: number, angle: number, u: number): Point[] => {
  const a = (angle * Math.PI) / 180;
  return ([[0, -10], [8, 8], [0, 4], [-8, 8], [0, -10]] as const).map(([dx, dy]) => [r4(x + u * (dx * Math.cos(a) - dy * Math.sin(a))), r4(y + u * (dx * Math.sin(a) + dy * Math.cos(a)))]);
};

/**
 * Plan composé d'un diagramme : groupes par calque dans l'ordre d'affichage, puis traces de la zone, cadre, nord,
 * échelle locale approximative, légende, attributions et mention du fond. Aucune valeur n'est ajoutée : la légende
 * reprend celle que l'hôte a lue, et une couleur invalide refuse l'entrée.
 */
export function composerPlanDiagramme(d: DemandePlanDiagramme): ResultatPlanDiagramme {
  if (!ID.test(d.diagramme.id) || !ID.test(d.zone.id) || !ID.test(d.decisionExportId) || !Number.isSafeInteger(d.diagramme.revision) ||
    d.diagramme.revision < 1 || !Number.isSafeInteger(d.zone.revision) || d.zone.revision < 1 || !texteValide(d.diagramme.nom, 120) ||
    !lireModeCadreDiagramme(d.cadre)) return { ok: false, motif: "entree" };
  for (const c of d.calques) {
    if (!ID.test(c.coucheId) || !ID.test(c.versionId) || !texteValide(c.titre, 200) || !texteValide(c.attribution, 500) ||
      !texteValide(c.licence, 200) || !(c.opacite >= 0 && c.opacite <= 1) ||
      !c.objets.every((o) => COULEUR.test(o.couleur)) || !c.legende.every((e) => COULEUR.test(e.couleur) && texteValide(e.libelle, 200))) {
      return { ok: false, motif: "entree" };
    }
  }
  const relief = d.calqueSeul === null ? d.feuille?.relief ?? null : null;
  // Un calque seul part sans le terrain : l'accord du gabarit et du relief ne vaut que pour le diagramme entier.
  if (d.feuille && !gabaritsPlan.some((g) => g.id === d.feuille!.gabarit && (d.calqueSeul !== null || g.relief === (d.feuille!.relief !== null)))) return { ok: false, motif: "entree" };
  if (relief && (!ID.test(relief.versionId) || !(relief.equidistance > 0) || !(relief.pas > 0) || (relief.reference !== null && !texteValide(relief.reference, 300)) || !texteValide(relief.titre, 300) || !relief.courbes.every((c) => Number.isFinite(c.altitude)) ||
    !relief.credits.every((c) => texteValide(c, 700)))) return { ok: false, motif: "entree" };
  const demandes = (d.feuille?.reperes ?? []).filter((r) => d.calqueSeul === null || r.coucheId === d.calqueSeul);
  if (!demandes.every((r) => COULEUR.test(r.couleur) && estPosition(r.position) && texteValide(r.texte, 300) && (r.valeur === null || texteValide(r.valeur, 300)) &&
    Number.isFinite(r.angle) && r.taille > 0)) return { ok: false, motif: "entree" };
  const calques = d.calqueSeul === null ? d.calques : d.calques.filter((c) => c.coucheId === d.calqueSeul);
  if (d.calqueSeul !== null && calques.length !== 1) return { ok: false, motif: "calque" };
  const projection = projectionDiagramme(d.zone.geometrie);
  if (!projection) return { ok: false, motif: "zone" };
  // Un repère hors du cadre n'est pas dessiné (le DXF ne découpe rien) : la légende en dit le nombre.
  const forme = cadreDiagramme(d.cadre);
  const reperes = demandes.filter((r) => dansCadre(forme, projection.projeter(r.position[0], r.position[1])));
  const compte = { n: 0 };
  const langue = d.feuille?.langue ?? "fr";
  const mots = MOTS[langue];
  const groupes: GroupeExport[] = [
    ...(relief ? groupesRelief(relief, langue, projection.projeter, compte) : []),
    ...calques.map((c) => ({
      id: `calque-${c.coucheId}`, coucheId: c.coucheId, versionId: c.versionId, titre: c.titre, opacite: c.opacite,
      elements: c.objets.flatMap((o) => elementsDe(o.geometrie, projection.projeter, o.couleur, compte)),
    })),
  ];
  if (d.calqueSeul === null) {
    const zone = elementsDe(d.zone.geometrie, projection.projeter, "#88cbc0", compte);
    // Ordre du diagramme : la première trace est au-dessus, donc écrite en dernier.
    for (const t of [...d.traces].reverse()) {
      if (!t.visible) continue;
      const elements: ElementExport[] = t.type === "contour"
        ? zone.map((e) => (e.genre === "surface" ? { ...e, trait: "#1a6b70", opaciteRemplissage: 0.52 } : e))
        : zone.flatMap((e) => e.genre === "surface"
          ? e.anneaux.flatMap((a) => a.slice(0, -1).map((p) => ({ genre: "point" as const, x: p[0], y: p[1], remplissage: "#ffe7b6", trait: "#913e13", rayon: 2 })))
          : []);
      groupes.push({ id: `zone-${t.type}`, coucheId: null, versionId: null, titre: t.type === "contour" ? mots.contour : mots.sommets, opacite: t.opacite, elements });
    }
  }
  if (reperes.length) groupes.push({
    id: "reperes", coucheId: null, versionId: null, titre: mots.reperes, opacite: 1,
    elements: reperes.map((r) => {
      const [x, y] = projection.projeter(r.position[0], r.position[1]);
      return { genre: "surface", anneaux: [flecheRepere(x, y, r.angle, r.taille / 32)], remplissage: r.couleur, trait: "#ffffff", opaciteRemplissage: 1 };
    }),
  });
  if (compte.n > POINTS_MAX_EXPORT) return { ok: false, motif: "volume" };

  // Cartouche : échelle et nord, légende, attributions, mention du fond.
  const entrees: EntreeCartouche[] = [];
  type Signe = Pick<LigneCartouche, "trait" | "rond" | "fleche">;
  const entree = (nature: LigneCartouche["nature"], texte: string, pastille: string | null = null, retrait = 0, signe: Signe = {}) =>
    entrees.push({ nature, texte, pastille, retrait, ...signe });
  // Sur une feuille, le signe suit la géométrie dessinée : trait pour des lignes, rond pour des points, sinon carré.
  const signe = (c: CalqueExport, couleur: string): Signe => {
    if (!d.feuille) return {};
    const memeCouleur = c.objets.filter((o) => o.couleur === couleur);
    const types = (memeCouleur.length ? memeCouleur : c.objets).map((o) => o.geometrie.type);
    if (!types.length) return {};
    return types.every((t) => t.endsWith("LineString")) ? { trait: 1.5 } : types.every((t) => t.endsWith("Point")) ? { rond: true } : {};
  };
  // Feuille : la longueur est écrite sous la barre elle-même.
  entree("echelle", d.feuille ? mots.echelle : `${mots.echelle} ≈ ${libelleDistance(projection.barreMetres)}`);
  // L'échelle du papier n'est connue qu'une fois le plan placé : sa valeur remplace alors ce repère.
  if (d.feuille) entree("echelle", mots.unites(relief !== null, ECHELLE_A_VENIR));
  const debutReperes = entrees.length;
  for (const r of reperes) entree("legende", `${r.texte} (${mots.statuts[r.statut]}${r.valeur === null ? "" : ` / ${decimales(r.valeur, d.feuille!.langue)}`})`, r.couleur, 0, { fleche: r.angle });
  if (d.feuille && d.calqueSeul === null) for (const t of d.traces) {
    if (!t.visible) continue;
    if (t.type === "contour") entree("legende", mots.contour, "#88cbc0"); else entree("legende", mots.sommets, "#ffe7b6", 0, { rond: true });
  }
  for (const c of [...calques].reverse()) {
    const seule = c.legende.length === 1 ? c.legende[0]!.couleur : null;
    entree("legende", c.titre, seule, 0, seule ? signe(c, seule) : {});
    if (c.legende.length > 1) for (const e of c.legende) entree("legende", libelleLegende(e.libelle, langue), e.couleur, 8, signe(c, e.couleur));
  }
  if (relief) {
    entree("legende", relief.titre);
    entree("legende", mots.maitresses, BRUN_COURBES, 8, { trait: 1.6 });
    entree("legende", mots.courbes, BRUN_COURBES, 8, { trait: 0.6 });
  }
  if (d.feuille) entree("attribution", mots.revision(d.zone.revision));
  for (const c of calques) entree("attribution", `${c.titre}${mots.credit}${c.attribution} · ${c.licence}`);
  if (relief) {
    for (const c of relief.credits) entree("attribution", c);
    entree("attribution", mots.reference(relief.reference));
    const nombre = (n: number) => decimales(String(Math.round(n * 1000) / 1000), langue);
    entree("attribution", mots.pas(nombre(relief.pas), nombre(relief.equidistance)));
    entree("attribution", mots.lacunes);
  }
  entree("fond", d.feuille ? MENTION_FOND[langue] : `${MENTION_FOND.fr} · ${MENTION_FOND.en}`);
  if (relief) entree("fond", MENTION_ALTITUDE[langue]);

  let cartouche: LigneCartouche[] = [];
  let y = 234;
  let page: PlanDiagramme["feuille"];
  let barreUnites = 50, papier: number | null = null, listes = reperes.length;
  if (d.feuille) {
    // Les repères ne font jamais refuser la feuille : ceux qui ne tiennent pas en légende restent sur le plan, comptés.
    const feuille = d.feuille;
    const placer = (n: number) => mettreEnPage(feuille, d.diagramme.nom, [...entrees.slice(0, debutReperes + n), ...entrees.slice(debutReperes + reperes.length)]);
    let mise = placer(reperes.length);
    if (!mise) for (let bas = 0, haut = reperes.length - 1; bas <= haut;) {
      const milieu = (bas + haut) >> 1, essai = placer(milieu);
      if (essai) { mise = essai; listes = milieu; bas = milieu + 1; } else haut = milieu - 1;
    }
    if (!mise) return { ok: false, motif: "legende" };
    page = { ...mise.page, langue };
    // Échelle du papier, arrondie à deux chiffres : elle n'est juste qu'au centre du plan, la ligne du nord le dit.
    const n = (projection.barreMetres / 50 / (mise.page.largeurMm / mise.page.largeur)) * 1000, dix = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
    papier = Math.round(n / dix) * dix;
    // Espace simple en français : la police du PDF n'a pas l'espace fine.
    const nombre = formatNombre(papier, 0).replace(/\s/g, langue === "en" ? "," : " ");
    // Barre d'une longueur ronde, écrite et centrée dessous (chiffres : 0,53 cadratin en moyenne).
    const ronde = longueurRonde(projection.barreMetres);
    barreUnites = r4((50 * ronde) / projection.barreMetres);
    const longueur = ronde >= 1000 ? `${ronde / 1000} km` : `${decimales(String(Number(ronde.toPrecision(1))), langue)} m`;
    // Dans la bande de l'échelle, toujours libre à droite de la barre : ce compte ne peut pas faire déborder la légende.
    const horsPlan = demandes.length - reperes.length, nonListes = reperes.length - listes;
    const comptes = [...(nonListes ? [mots.nonListes(nonListes)] : []), ...(horsPlan ? [mots.horsPlan(horsPlan)] : [])];
    cartouche = [{ nature: "echelle", texte: longueur, x: r4(10 + barreUnites / 2 - longueur.length * 6 * 0.265), y: 232.5, taille: 6, pastille: null, retrait: 0 },
      ...(comptes.length ? [{ nature: "legende" as const, texte: comptes.join(" · "), x: 88, y: 232.5, taille: 5, pastille: null, retrait: 0 }] : []),
      ...mise.lignes.map((l) => ({ ...l, texte: l.nature !== "echelle" ? l.texte : l.texte.replace(ECHELLE_A_VENIR, nombre) }))];
  } else for (const e of entrees) {
    const taille = e.nature === "echelle" || (e.nature === "legende" && !e.retrait) ? 8 : 7;
    let pastille = e.pastille;
    for (const texte of couperTexte(e.texte, pastille ? 40 - e.retrait / 5 : 46 - e.retrait / 5)) {
      cartouche.push({ nature: e.nature, texte, y, taille, pastille, retrait: e.retrait });
      pastille = null;
      y += taille + 3;
    }
  }
  const metadonnees = {
    format: FORMAT_SVG_DIAGRAMME, diagrammeId: d.diagramme.id, revision: d.diagramme.revision, zoneId: d.zone.id,
    zoneRevision: d.zone.revision, cadre: d.cadre, projection: "mercator", crs: "OGC:CRS84", decisionExportId: d.decisionExportId,
    portee: d.calqueSeul === null ? "diagramme" : "calque",
    calques: calques.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId, licence: c.licence, attribution: c.attribution })),
    fond: { inclus: false, mention: MENTION_FOND },
    ...(d.feuille ? { feuille: {
      gabarit: d.feuille.gabarit, orientation: d.feuille.orientation, legende: d.feuille.legende, langue, format: "A4", echelle: papier, reperes: reperes.length, reperesListes: listes, reperesHorsPlan: demandes.length - reperes.length,
      terrain: relief && { versionId: relief.versionId, equidistance: relief.equidistance, teinteAltitude: { inclus: false, mention: MENTION_ALTITUDE } },
    } } : {}),
    echelle: { barreUnites, barreMetres: d.feuille ? longueurRonde(projection.barreMetres) : projection.barreMetres, nature: "approximative" },
  };
  return {
    ok: true,
    plan: { ...(page ? { feuille: page } : {}), largeur: 220, hauteur: page ? 220 : Math.ceil(y + 4), cadre: cadreDiagramme(d.cadre), barreMetres: projection.barreMetres, barreUnites, groupes, cartouche, titre: d.diagramme.nom, metadonnees },
  };
}

// --- SVG ----------------------------------------------------------------------------------------------------------------

export const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
export const chemin = (pts: readonly Point[], ferme: boolean) => pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ") + (ferme ? "Z" : "");

function masqueSvg(f: CadreDiagramme): string {
  return f.type === "rectangle" ? `<rect x="${f.x}" y="${f.y}" width="${f.largeur}" height="${f.hauteur}"/>`
    : f.type === "cercle" ? `<circle cx="${f.x}" cy="${f.y}" r="${f.rayon}"/>`
    : `<polygon points="${f.sommets.map(([x, y]) => `${x},${y}`).join(" ")}"/>`;
}

/** Flèche de légende d'un repère, dans la case d'une pastille. */
const signeFleche = (x: number, l: LigneCartouche) => flecheRepere(x + (l.taille - 1) / 2, l.y - (l.taille - 1) / 2, l.fleche ?? 0, l.taille / 24);

/** SVG multicouche : un groupe par calque (dans l'ordre), légende et attribution à part, provenance en métadonnées. */
export function svgDiagramme(p: PlanDiagramme): string {
  const groupes = p.groupes.map((g) => {
    const corps = g.elements.map((e) =>
      e.genre === "surface" ? `<path d="${e.anneaux.map((a) => chemin(a, true)).join(" ")}" fill="${e.remplissage}" fill-opacity="${e.opaciteRemplissage}" fill-rule="evenodd" stroke="${e.trait}"/>`
        : e.genre === "ligne" ? `<path d="${chemin(e.points, false)}" fill="none" stroke="${e.trait}" stroke-width="${e.epaisseur ?? 1.5}"/>`
        : e.genre === "texte" ? `<text x="${e.x}" y="${e.y}" font-size="${e.taille}" text-anchor="middle" fill="${e.couleur}" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke">${xml(e.texte)}</text>`
        : `<circle cx="${e.x}" cy="${e.y}" r="${e.rayon}" fill="${e.remplissage}" stroke="${e.trait}"/>`).join("");
    const attributs = g.coucheId ? ` data-couche="${xml(g.coucheId)}" data-version="${xml(g.versionId ?? "")}"` : "";
    return `<g id="${xml(g.id)}"${attributs} opacity="${g.opacite}"><title>${xml(g.titre)}</title>${corps}</g>`;
  }).join("\n");
  const textes = p.cartouche.map((l) => {
    const x = r4((l.x ?? 10) + l.retrait);
    if (l.pastille && l.trait) {
      const bout = r4(x + l.taille * 2.5);
      return `<path d="M${x} ${r4(l.y - l.taille / 3)}H${bout}" stroke="${l.pastille}" stroke-width="${l.trait}"/><text x="${r4(bout + l.taille / 2)}" y="${l.y}" font-size="${l.taille}">${xml(l.texte)}</text>`;
    }
    const pastille = l.pastille && l.fleche !== undefined ? `<path d="${chemin(signeFleche(x, l), true)}" fill="${l.pastille}"/>` : l.pastille && l.rond ? `<circle cx="${r4(x + (l.taille - 1) / 2)}" cy="${r4(l.y - (l.taille - 1) / 2)}" r="${r4((l.taille - 1) / 2)}" fill="${l.pastille}" stroke="#22383e" stroke-width="0.5"/>`
      : l.pastille ? `<rect x="${x}" y="${r4(l.y - l.taille + 1)}" width="${r4(l.taille - 1)}" height="${r4(l.taille - 1)}" fill="${l.pastille}"/>` : "";
    return `${pastille}<text x="${l.pastille ? r4(x + l.taille + 2) : x}" y="${l.y}" font-size="${l.taille}">${xml(l.texte)}</text>`;
  }).join("");
  const f = p.feuille;
  const vue = f ? `viewBox="${f.x} ${f.y} ${f.largeur} ${f.hauteur}" width="${f.largeurMm}mm" height="${f.hauteurMm}mm" font-family="Helvetica, Arial, 'Liberation Sans', sans-serif"` : `viewBox="0 0 ${p.largeur} ${p.hauteur}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${vue} role="img" aria-labelledby="titre description">
<title id="titre">${xml(p.titre)}</title><desc id="description">${f ? `${MOTS[f.langue].description} ${MENTION_FOND[f.langue]}.` : `${MOTS.fr.description} ${MENTION_FOND.fr}. ${MENTION_FOND.en}.`}</desc>
<metadata>${xml(JSON.stringify(p.metadonnees))}</metadata>
<defs><clipPath id="cadre">${masqueSvg(p.cadre)}</clipPath></defs>
${f ? `<rect id="feuille" x="${f.x}" y="${f.y}" width="${f.largeur}" height="${f.hauteur}" fill="#ffffff"/>\n` : ""}<g id="plan" clip-path="url(#cadre)">
${groupes}
</g>
<g id="legende" fill="#22383e"><path d="M10 220v5h${p.barreUnites}v-5" stroke="#22383e" fill="none"/><path d="M198 226v-14l-3 5m3-5 3 5" stroke="#22383e" fill="none"/><text x="205" y="226" font-size="10">N</text>${textes}</g>
</svg>`;
}

// --- PDF ----------------------------------------------------------------------------------------------------------------

const PT = 72 / 25.4;
const nb = (v: number) => (Math.round(v * 1000) / 1000).toString();
export function rvb(c: string): string {
  const v = parseInt(c.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => nb(x / 255)).join(" ");
}
/** Helvetica WinAnsi : Latin-1 direct, quelques signes typographiques, le reste remplacé par « ? ». */
function winAnsi(s: string): string {
  const speciaux: Record<string, number> = { "’": 0x92, "‘": 0x91, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "…": 0x85, "€": 0x80, "≈": 0x7e, "\u2122": 0x99 };
  let r = "";
  for (const ch of s) {
    const code = speciaux[ch] ?? ch.codePointAt(0)!;
    const c = code > 255 ? 0x3f : code;
    const car = String.fromCharCode(c);
    r += car === "(" || car === ")" || car === "\\" ? "\\" + car : car;
  }
  return r;
}

/** PDF d'une page, en couleurs RVB : le plan (découpé par le cadre) puis le cartouche. Aucune date : octets stables.
 * `police` : incorporée en sous-ensemble (GEO-108), le fichier s'affiche alors partout avec les mêmes lettres. */
export function pdfDiagramme(p: PlanDiagramme, police?: PoliceTrueType): Uint8Array {
  const glyphes = new Map<number, string>();
  const chaine = (s: string): string => {
    if (!police) return `(${winAnsi(s)})`;
    return `<${glyphesPolice(police, s).map((g) => { if (!glyphes.has(g.gid)) glyphes.set(g.gid, g.texte); return g.gid.toString(16).toUpperCase().padStart(4, "0"); }).join("")}>`;
  };
  const page = p.feuille;
  const echelle = page ? page.largeurMm / page.largeur : 180 / 220;
  const largeurMm = page ? page.largeurMm : 210;
  const hauteurMm = page ? page.hauteurMm : Math.max(297, p.hauteur * echelle + 30);
  const gauche = page ? -page.x * echelle : 15;
  const haut = page ? -page.y * echelle : 15;
  const X = (x: number) => nb((gauche + x * echelle) * PT);
  const Y = (y: number) => nb((hauteurMm - haut - y * echelle) * PT);
  const alphas = new Map<number, string>();
  const etat = (a: number) => {
    const k = Math.round(a * 1000) / 1000;
    if (!alphas.has(k)) alphas.set(k, `G${alphas.size}`);
    return `/${alphas.get(k)} gs`;
  };
  const l: string[] = ["q"];
  const f = p.cadre;
  if (f.type === "rectangle") l.push(`${X(f.x)} ${Y(f.y + f.hauteur)} ${nb(f.largeur * echelle * PT)} ${nb(f.hauteur * echelle * PT)} re W n`);
  else if (f.type === "cercle") {
    const pts = Array.from({ length: 64 }, (_, i) => [f.x + f.rayon * Math.cos((i * Math.PI) / 32), f.y + f.rayon * Math.sin((i * Math.PI) / 32)] as const);
    l.push(pts.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ") + " h W n");
  } else l.push(f.sommets.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ") + " h W n");
  const trace = (pts: readonly Point[], ferme: boolean) => pts.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? "l" : "m"}`).join(" ") + (ferme ? " h" : "");
  for (const g of p.groupes) {
    l.push("q", "0.5 w");
    for (const e of g.elements) {
      if (e.genre === "surface") {
        l.push(etat(g.opacite * e.opaciteRemplissage), `${rvb(e.remplissage)} rg`, e.anneaux.map((a) => trace(a, true)).join(" ") + " f*");
        l.push(etat(g.opacite), `${rvb(e.trait)} RG`, e.anneaux.map((a) => trace(a, true)).join(" ") + " S");
      } else if (e.genre === "ligne") {
        l.push(etat(g.opacite), `${rvb(e.trait)} RG`, `${e.epaisseur || page ? nb((e.epaisseur ?? 1.5) * echelle * PT) : 1} w`, trace(e.points, false) + " S", "0.5 w");
      } else if (e.genre === "texte") {
        // Cote centrée (chiffres Helvetica : 0,53 cadratin en moyenne) sur un liseré blanc, comme en SVG.
        const cote = `BT /F1 ${nb(e.taille * echelle * PT)} Tf ${X(e.x - e.texte.length * e.taille * 0.265)} ${Y(e.y)} Td ${chaine(e.texte)} Tj ET`;
        l.push(etat(g.opacite), `q 1 1 1 RG ${nb(3.5 * echelle * PT)} w 1 j 1 Tr ${cote} Q`, `${rvb(e.couleur)} rg ${cote}`);
      } else {
        const r = e.rayon;
        const pts = Array.from({ length: 12 }, (_, i) => [e.x + r * Math.cos((i * Math.PI) / 6), e.y + r * Math.sin((i * Math.PI) / 6)] as const);
        l.push(etat(g.opacite), `${rvb(e.remplissage)} rg ${rvb(e.trait)} RG`, trace(pts, true) + " B");
      }
    }
    l.push("Q");
  }
  l.push("Q", etat(1), "0.133 0.22 0.243 RG 0.133 0.22 0.243 rg 0.5 w");
  l.push(`${X(10)} ${Y(220)} m ${X(10)} ${Y(225)} l ${X(10 + p.barreUnites)} ${Y(225)} l ${X(10 + p.barreUnites)} ${Y(220)} l S`);
  l.push(`${X(198)} ${Y(226)} m ${X(198)} ${Y(212)} l ${X(195)} ${Y(217)} m ${X(198)} ${Y(212)} l ${X(201)} ${Y(217)} l S`);
  l.push(`BT /F1 ${nb(10 * echelle * PT)} Tf ${X(205)} ${Y(226)} Td ${chaine("N")} Tj ET`);
  for (const c of p.cartouche) {
    const x = (c.x ?? 10) + c.retrait;
    if (c.pastille && c.trait) {
      const bout = x + c.taille * 2.5;
      l.push(`q ${rvb(c.pastille)} RG ${nb(c.trait * echelle * PT)} w ${X(x)} ${Y(c.y - c.taille / 3)} m ${X(bout)} ${Y(c.y - c.taille / 3)} l S Q`);
      l.push(`BT /F1 ${nb(c.taille * echelle * PT)} Tf ${X(bout + c.taille / 2)} ${Y(c.y)} Td ${chaine(c.texte)} Tj ET`);
      continue;
    }
    if (c.pastille && c.fleche !== undefined) l.push(`${rvb(c.pastille)} rg ${trace(signeFleche(x, c), true)} f 0.133 0.22 0.243 rg`);
    else if (c.pastille && c.rond) {
      const rayon = (c.taille - 1) / 2;
      const pts = Array.from({ length: 24 }, (_, i) => [x + rayon + rayon * Math.cos((i * Math.PI) / 12), c.y - rayon + rayon * Math.sin((i * Math.PI) / 12)] as const);
      l.push(`${rvb(c.pastille)} rg ${trace(pts, true)} B 0.133 0.22 0.243 rg`);
    } else if (c.pastille) l.push(`${rvb(c.pastille)} rg ${X(x)} ${Y(c.y)} ${nb((c.taille - 1) * echelle * PT)} ${nb((c.taille - 1) * echelle * PT)} re f 0.133 0.22 0.243 rg`);
    l.push(`BT /F1 ${nb(c.taille * echelle * PT)} Tf ${X(c.pastille ? x + c.taille + 2 : x)} ${Y(c.y)} Td ${chaine(c.texte)} Tj ET`);
  }
  const flux = l.join("\n");
  const gs = [...alphas].map(([a, nom]) => `/${nom} << /ca ${nb(a)} /CA ${nb(a)} >>`).join(" ");
  const incorporee = police && objetsPolice(police, glyphes, 7, "FADIGD");
  const objets = [
    `<< /Type /Catalog /Pages 2 0 R >>`,
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${nb(largeurMm * PT)} ${nb(hauteurMm * PT)}] /Resources << /Font << /F1 5 0 R >> /ExtGState << ${gs} >> >> /Contents 4 0 R >>`,
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
    incorporee ? incorporee.type0 : `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`,
    `<< /Title (${winAnsi(p.titre)}) /Subject (${winAnsi(page ? MENTION_FOND[page.langue] : `${MENTION_FOND.fr} - ${MENTION_FOND.en}`)}) /Producer (Fadi - GeoData) >>`,
    ...(incorporee ? incorporee.objets : []),
  ];
  let doc = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const decalages: number[] = [];
  objets.forEach((o, i) => {
    decalages.push(doc.length);
    doc += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = doc.length;
  doc += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${decalages.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}`;
  doc += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const octets = new Uint8Array(doc.length);
  for (let i = 0; i < doc.length; i++) octets[i] = doc.charCodeAt(i) & 0xff;
  return octets;
}

// --- DXF ----------------------------------------------------------------------------------------------------------------

/** Couleurs ACI de base (index → RVB) pour l'approximation des couleurs dans un DXF R12. */
const ACI: readonly (readonly [number, number, number, number])[] = [
  [1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 0, 0, 0], [8, 128, 128, 128], [9, 192, 192, 192],
  [30, 255, 127, 0], [140, 0, 127, 255], [94, 0, 127, 0], [12, 165, 0, 0], [42, 165, 124, 0],
];
export function aciProche(c: string): number {
  const v = parseInt(c.slice(1), 16);
  const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  let meilleur = ACI[0]!;
  let d = Infinity;
  for (const a of ACI) {
    const e = (a[1] - r) ** 2 + (a[2] - g) ** 2 + (a[3] - b) ** 2;
    if (e < d) { d = e; meilleur = a; }
  }
  return meilleur[0];
}
/** Nom de calque DXF R12 : lettres, chiffres, « _ » et « - » seulement, en majuscules. */
export const calqueDxf = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_").toUpperCase().slice(0, 31);
/** Calques fixes du DXF, réservés : un calque du diagramme ne les reprend jamais. */
const CALQUES_FIXES = ["CADRE", "LEGENDE", "ATTRIBUTION"] as const;
/**
 * Noms DXF des groupes, uniques (GDE-L05-R3) : deux noms identiques après troncature à 31 caractères (ou un nom fixe)
 * reçoivent `_2`, `_3`… dans l'ordre des groupes, la base étant raccourcie pour tenir dans 31 caractères.
 */
export function nomsCalquesDxf(sources: readonly string[]): string[] {
  const pris = new Set<string>(CALQUES_FIXES);
  return sources.map((source) => {
    const base = calqueDxf(source);
    let nom = base;
    for (let n = 2; pris.has(nom); n++) nom = `${base.slice(0, 31 - `_${n}`.length)}_${n}`;
    pris.add(nom);
    return nom;
  });
}
/** Texte DXF R12 : une seule ligne (sauts de ligne remplacés par une espace), hors ASCII en \U+XXXX. */
const texteDxf = (s: string) => Array.from(s.replace(/\r\n|[\r\n\u2028\u2029]/g, " ")).map((ch) => (ch.codePointAt(0)! < 128 ? ch : `\\U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`)).join("");

/**
 * DXF R12 en mètres (échelle locale approximative du diagramme, y vers le haut) : un calque DXF par calque du
 * diagramme, plus ZONE_*, CADRE, LEGENDE et ATTRIBUTION. Les couleurs sont approchées par l'index ACI le plus proche.
 */
export function dxfDiagramme(p: PlanDiagramme): string {
  const m = p.barreMetres / 50;
  const X = (x: number) => nb(x * m);
  const Y = (y: number) => nb((220 - y) * m);
  const out: string[] = [];
  const g = (code: number, v: string | number) => out.push(String(code), String(v));
  const calques = new Map<string, number>();
  const noms = nomsCalquesDxf(p.groupes.map((gr) => (gr.coucheId ? `CALQUE_${gr.coucheId}` : gr.id.replace("-", "_"))));
  p.groupes.forEach((gr, i) => {
    const premiere = gr.elements[0];
    const couleur = premiere ? (premiere.genre === "ligne" ? premiere.trait : premiere.genre === "texte" ? premiere.couleur : premiere.remplissage) : "#000000";
    calques.set(noms[i]!, aciProche(couleur));
  });
  for (const nom of CALQUES_FIXES) calques.set(nom, 7);
  if (p.feuille) calques.set("FEUILLE", 7);
  g(999, `Fadi GeoData ${FORMAT_SVG_DIAGRAMME.replace("svg", "dxf")} - ${p.feuille ? MENTION_FOND[p.feuille.langue] : `${MENTION_FOND.fr} - ${MENTION_FOND.en}`} - unites : metres, echelle locale approximative`);
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009");
  // Unité déclarée (mètre), comme les autres DXF de Fadi : sans elle, l'import la demande ou prend la sienne.
  g(9, "$INSUNITS"); g(70, 6); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, calques.size);
  for (const [nom, c] of calques) { g(0, "LAYER"); g(2, nom); g(70, 0); g(62, c); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const polyligne = (calque: string, pts: readonly Point[], ferme: boolean, couleur: string, altitude?: number) => {
    g(0, "POLYLINE"); g(8, calque); g(62, aciProche(couleur)); g(66, 1);
    // Courbe de niveau : l'altitude est aussi celle de la polyligne, seule lue par beaucoup de logiciels en 2D.
    if (altitude !== undefined) { g(10, 0); g(20, 0); g(30, altitude); }
    g(70, ferme ? 1 : 0);
    for (const q of ferme ? pts.slice(0, -1) : pts) { g(0, "VERTEX"); g(8, calque); g(10, X(q[0])); g(20, Y(q[1])); g(30, altitude ?? 0); }
    g(0, "SEQEND"); g(8, calque);
  };
  for (const [i, gr] of p.groupes.entries()) {
    const calque = noms[i]!;
    for (const e of gr.elements) {
      if (e.genre === "surface") for (const a of e.anneaux) polyligne(calque, a, true, e.remplissage);
      else if (e.genre === "ligne") polyligne(calque, e.points, false, e.trait, e.altitude);
      else if (e.genre === "texte") { g(0, "TEXT"); g(8, calque); g(62, aciProche(e.couleur)); g(10, X(e.x)); g(20, Y(e.y)); g(30, 0); g(40, nb(e.taille * m)); g(1, texteDxf(e.texte)); }
      else { g(0, "CIRCLE"); g(8, calque); g(62, aciProche(e.remplissage)); g(10, X(e.x)); g(20, Y(e.y)); g(30, 0); g(40, nb(e.rayon * m)); }
    }
  }
  const f = p.cadre;
  if (f.type === "rectangle") polyligne("CADRE", [[f.x, f.y], [f.x + f.largeur, f.y], [f.x + f.largeur, f.y + f.hauteur], [f.x, f.y + f.hauteur], [f.x, f.y]], true, "#000000");
  else if (f.type === "cercle") { g(0, "CIRCLE"); g(8, "CADRE"); g(10, X(f.x)); g(20, Y(f.y)); g(30, 0); g(40, nb(f.rayon * m)); }
  else polyligne("CADRE", [...f.sommets, f.sommets[0]!], true, "#000000");
  if (p.feuille) {
    const { x, y, largeur, hauteur } = p.feuille;
    polyligne("FEUILLE", [[x, y], [x + largeur, y], [x + largeur, y + hauteur], [x, y + hauteur], [x, y]], true, "#000000");
  }
  // La barre d'échelle elle-même : sa longueur écrite seule se lirait comme une cote.
  polyligne("LEGENDE", [[10, 220], [10, 225], [10 + p.barreUnites, 225], [10 + p.barreUnites, 220]], false, "#000000");
  p.cartouche.forEach((c) => {
    let x = (c.x ?? 10) + c.retrait;
    // Feuille : les signes de la légende sont dessinés, comme en SVG et en PDF.
    if (p.feuille && c.pastille) {
      const cote = c.taille - 1, bout = x + (c.trait ? c.taille * 2.5 : cote);
      if (c.trait) polyligne("LEGENDE", [[x, c.y - c.taille / 3], [bout, c.y - c.taille / 3]], false, c.pastille);
      else if (c.fleche !== undefined) polyligne("LEGENDE", signeFleche(x, c), true, c.pastille);
      else if (c.rond) { g(0, "CIRCLE"); g(8, "LEGENDE"); g(62, aciProche(c.pastille)); g(10, X(x + cote / 2)); g(20, Y(c.y - cote / 2)); g(30, 0); g(40, nb(cote / 2 * m)); }
      else polyligne("LEGENDE", [[x, c.y], [bout, c.y], [bout, c.y - cote], [x, c.y - cote], [x, c.y]], true, c.pastille);
      x = bout + c.taille / 2;
    }
    g(0, "TEXT"); g(8, c.nature === "attribution" || c.nature === "fond" ? "ATTRIBUTION" : "LEGENDE"); g(10, X(x)); g(20, Y(c.y)); g(30, 0); g(40, nb(c.taille * m)); g(1, texteDxf(c.texte));
  });
  g(0, "ENDSEC"); g(0, "EOF");
  return out.join("\n") + "\n";
}

export interface FichierExportDiagramme {
  readonly octets: Uint8Array;
  readonly mediaType: string;
  readonly extension: FormatExportDiagramme;
}

/** Octets du fichier demandé, tous dérivés du même plan composé. */
export function encoderExportDiagramme(p: PlanDiagramme, format: FormatExportDiagramme, police?: PoliceTrueType): FichierExportDiagramme {
  if (format === "pdf") return { octets: pdfDiagramme(p, police), mediaType: "application/pdf", extension: "pdf" };
  if (format === "dxf") return { octets: new TextEncoder().encode(dxfDiagramme(p)), mediaType: "application/dxf", extension: "dxf" };
  return { octets: new TextEncoder().encode(svgDiagramme(p)), mediaType: "image/svg+xml", extension: "svg" };
}

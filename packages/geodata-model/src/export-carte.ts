/**
 * GEO-107, GEO-108 (X03, X04) · Feuille de la carte entière, en SVG et en PDF, aux dimensions du papier.
 *
 * Même partage que l'export d'un diagramme : l'hôte (le serveur) juge les droits et lit les objets AVANT ; ce module
 * compose, sans rien lire, rien écrire ni rien dater (mêmes entrées, mêmes octets). Tout est en millimètres du papier.
 * Le plan est tracé à une échelle choisie dans une projection locale centrée sur la feuille : l'écart d'échelle n'est
 * jamais supposé nul, il se calcule avant (`ecartFeuille`) et se mesure sur le fichier produit (`mesurerFeuille`).
 * Le fond cartographique et les étiquettes ne sont pas repris, et la feuille le dit.
 */
import { caracteresManquants, glyphesPolice, objetsPolice, SUBSTITUTIONS_POLICE, type PoliceTrueType } from "@parcours/core-geometry";
import {
  chemin, COULEUR, couperTexte, decimales, elementsDe, largeurTexte, libelleLegende, MENTION_FOND, POINTS_MAX_EXPORT, r4, rvb, texteValide, xml,
  type CalqueExport, type ElementExport, type GeometrieExport, type LangueExport,
} from "./export-diagramme.js";
import { distanceEllipsoide, projectionLocale, type LonLat } from "./geodesie.js";
import { formatNombre } from "./mesures.js";

export const FORMATS_FEUILLE_CARTE = ["svg", "pdf"] as const;
export type FormatFeuilleCarte = (typeof FORMATS_FEUILLE_CARTE)[number];
/** Formats de papier (ISO 216), en millimètres : petit et grand côté. */
export const PAPIERS = { A4: [210, 297], A3: [297, 420] } as const;
export type Papier = keyof typeof PAPIERS;
export type Orientation = "portrait" | "paysage";
export interface PapierFeuille { readonly papier: Papier; readonly orientation: Orientation }
/** Ouest, sud, est, nord (WGS 84). */
export type EmpriseFeuille = readonly [number, number, number, number];

interface Rectangle { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number }
export interface MiseEnPageCarte {
  readonly largeur: number;
  readonly hauteur: number;
  readonly plan: Rectangle;
  /** Titre, échelle, légende et attributions, à droite (paysage) ou dessous (portrait). */
  readonly textes: Rectangle & { readonly colonnes: number };
}
const MARGE = 10;
const ECART = 5;

/** Place du plan et des textes : elle ne dépend que du papier, l'échelle se choisit donc avant toute lecture. */
export function miseEnPageCarte({ papier, orientation }: PapierFeuille): MiseEnPageCarte {
  const [petit, grand] = PAPIERS[papier];
  const [largeur, hauteur] = orientation === "paysage" ? [grand, petit] : [petit, grand];
  const [w, h] = [largeur - 2 * MARGE, hauteur - 2 * MARGE];
  if (orientation === "paysage") {
    const colonne = papier === "A3" ? 90 : 70;
    return { largeur, hauteur, plan: { x: MARGE, y: MARGE, largeur: w - colonne - ECART, hauteur: h }, textes: { x: largeur - MARGE - colonne, y: MARGE, largeur: colonne, hauteur: h, colonnes: 1 } };
  }
  const bande = papier === "A3" ? 105 : 80;
  return { largeur, hauteur, plan: { x: MARGE, y: MARGE, largeur: w, hauteur: h - bande - ECART }, textes: { x: MARGE, y: hauteur - MARGE - bande, largeur: w, hauteur: bande, colonnes: papier === "A3" ? 3 : 2 } };
}

export interface CadrageFeuille extends PapierFeuille {
  readonly centre: LonLat;
  /** Dénominateur : 12500 pour 1:12 500. */
  readonly echelle: number;
}
/** Rayon au-delà duquel une feuille plane n'a plus de sens : la vue est refusée. */
const RAYON_MAX_M = 3_000_000;
export const ECHELLE_MIN = 100;
const RONDES = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 7.5] as const;
const USUELLES = [1, 2, 2.5, 5] as const;

function echelleRonde(n: number): number {
  const dix = 10 ** Math.floor(Math.log10(n) + 1e-9);
  return (RONDES.find((r) => r * dix >= n - 1e-9) ?? 10) * dix;
}

export const centreVue = ([ouest, sud, est, nord]: EmpriseFeuille): LonLat => {
  const ordonnee = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
  return [(ouest + est) / 2, (Math.atan(Math.sinh((ordonnee(sud) + ordonnee(nord)) / 2)) * 180) / Math.PI];
};

/** Échelle ronde à laquelle toute la vue tient dans le plan ; `null` si la vue est trop large pour une feuille. */
export function echelleVue(p: PapierFeuille, vue: EmpriseFeuille): number | null {
  const [ouest, sud, est, nord] = vue;
  if (!vue.every(Number.isFinite) || est <= ouest || nord <= sud || est - ouest >= 90 || nord > 85.06 || sud < -85.06) return null;
  const { projeter } = projectionLocale(centreVue(vue));
  const { plan } = miseEnPageCarte(p);
  let n = 0;
  for (let i = 0; i <= 8; i++) for (const [lon, lat] of [[ouest + ((est - ouest) * i) / 8, sud], [ouest + ((est - ouest) * i) / 8, nord], [ouest, sud + ((nord - sud) * i) / 8], [est, sud + ((nord - sud) * i) / 8]] as const) {
    const [e, m] = projeter([lon, lat]);
    if (Math.hypot(e, m) > RAYON_MAX_M) return null;
    n = Math.max(n, (Math.abs(e) * 2000) / plan.largeur, (Math.abs(m) * 2000) / plan.hauteur);
  }
  return Math.max(ECHELLE_MIN, echelleRonde(n));
}

/** Échelles usuelles plus grandes que celle de la vue entière (la feuille n'en montre alors que le milieu). */
export function echellesProches(vueEntiere: number): number[] {
  const l: number[] = [];
  for (let dix = 10 ** Math.floor(Math.log10(vueEntiere)); dix >= 10; dix /= 10) for (const r of [...USUELLES].reverse()) {
    const n = r * dix;
    if (n < vueEntiere && n >= ECHELLE_MIN && l.length < 5) l.push(n);
  }
  return l;
}

const versPlan = (c: CadrageFeuille, plan: Rectangle) => {
  const p = projectionLocale(c.centre);
  const [cx, cy, k] = [plan.x + plan.largeur / 2, plan.y + plan.hauteur / 2, 1000 / c.echelle];
  return {
    projeter: (lon: number, lat: number): readonly [number, number] => { const [e, n] = p.projeter([lon, lat]); return [cx + e * k, cy - n * k]; },
    retrouver: (x: number, y: number): LonLat => p.retrouver([(x - cx) / k, (cy - y) / k]),
  };
};

/** Emprise géographique du plan, pour lire les objets ; `null` si elle passe un pôle ou l'antiméridien. */
export function empriseFeuille(c: CadrageFeuille): EmpriseFeuille | null {
  const { plan } = miseEnPageCarte(c);
  if ((Math.hypot(plan.largeur, plan.hauteur) / 2000) * c.echelle > RAYON_MAX_M) return null;
  const { retrouver } = versPlan(c, plan);
  const bords: LonLat[] = [];
  for (let i = 0; i <= 16; i++) {
    const [x, y] = [plan.x + (plan.largeur * i) / 16, plan.y + (plan.hauteur * i) / 16];
    bords.push(retrouver(x, plan.y), retrouver(x, plan.y + plan.hauteur), retrouver(plan.x, y), retrouver(plan.x + plan.largeur, y));
  }
  const [lons, lats] = [bords.map((b) => b[0]), bords.map((b) => b[1])];
  const marge = (Math.max(...lats) - Math.min(...lats)) / 200;
  const e = [Math.min(...lons) - marge, Math.min(...lats) - marge, Math.max(...lons) + marge, Math.max(...lats) + marge] as const;
  return e.every(Number.isFinite) && e[0] >= -180 && e[2] <= 180 && e[1] > -85.06 && e[3] < 85.06 && e[2] - e[0] < 170 ? e : null;
}

/** Neuf points du plan (bords, milieux, centre), en millimètres. */
const temoins = (r: Rectangle) => [0, 0.5, 1].flatMap((i) => [0, 0.5, 1].map((j) => [r.x + r.largeur * i, r.y + r.hauteur * j] as const));

/** Écart relatif le plus grand entre une longueur du papier, à l'échelle, et la distance sur l'ellipsoïde. */
function ecartEntre(points: readonly { readonly mm: readonly [number, number]; readonly geo: LonLat }[], echelle: number): number {
  let ecart = 0;
  points.forEach((a, i) => points.slice(i + 1).forEach((b) => {
    const terrain = distanceEllipsoide(a.geo, b.geo);
    if (terrain) ecart = Math.max(ecart, Math.abs(((Math.hypot(a.mm[0] - b.mm[0], a.mm[1] - b.mm[1]) / 1000) * echelle) / terrain - 1));
  }));
  return ecart;
}

/**
 * Écart d'échelle calculé pour une feuille (0,001 = 0,1 %) : le plus grand relevé entre neuf points du plan, et sur un
 * centimètre pris à chaque coin, où la projection s'écarte le plus.
 */
export function ecartFeuille(c: CadrageFeuille): number {
  const { plan } = miseEnPageCarte(c);
  const { retrouver } = versPlan(c, plan);
  const point = (x: number, y: number) => ({ mm: [x, y] as const, geo: retrouver(x, y) });
  let ecart = ecartEntre(temoins(plan).map(([x, y]) => point(x, y)), c.echelle);
  for (const x of [plan.x, plan.x + plan.largeur - 10]) for (const y of [plan.y, plan.y + plan.hauteur - 10])
    ecart = Math.max(ecart, ecartEntre([point(x, y), point(x + 10, y), point(x, y + 10), point(x + 10, y + 10)], c.echelle));
  return ecart;
}

/** « 0,02 % » ou « moins de 0,01 % » : un écart n'est jamais arrondi à zéro. */
export function texteEcart(ecart: number, langue: LangueExport): string {
  const pour = Math.ceil(ecart * 10_000 - 1e-6) / 100;
  const n = (v: number) => decimales(v.toFixed(2), langue);
  if (ecart < 0.0001) return langue === "en" ? `less than ${n(0.01)}%` : `moins de ${n(0.01)}\u00a0%`;
  return langue === "en" ? `${n(pour)}%` : `${n(pour)}\u00a0%`;
}
export const texteEchelle = (n: number, langue: LangueExport) => `1:${formatNombre(n, 0).replace(/\s/g, langue === "en" ? "," : "\u00a0")}`;
/** Terrain couvert par un centimètre du papier. */
export function texteCentimetre(echelle: number, langue: LangueExport): string {
  const m = echelle / 100;
  return m >= 1000 ? `${decimales(String(Number((m / 1000).toPrecision(6))), langue)}\u00a0km` : `${decimales(String(Number(m.toPrecision(6))), langue)}\u00a0m`;
}

const MOTS_CARTE = {
  fr: {
    revision: (n: number) => `Révision ${n}`, echelle: (e: string) => `Échelle ${e}`, centimetre: (cm: string) => `1\u00a0cm sur le papier vaut ${cm} sur le terrain`,
    ecart: (e: string) => `Écart d'échelle le plus grand sur cette feuille : ${e}`, projection: "Azimutale équidistante centrée sur la feuille, WGS\u00a084. Nord en haut au centre.",
    zones: "Zone dessinée", annotations: "Annotation", nombreZones: (n: number) => `${n} zones et annotations`, filtre: "Couches limitées au filtre affiché", etiquettes: "Étiquettes non incluses", colorgram: "Palette Colorgram non appliquée", credit: " : ", vide: "Aucun objet dans cette feuille", feuille: "Carte sur feuille",
  },
  en: {
    revision: (n: number) => `Revision ${n}`, echelle: (e: string) => `Scale ${e}`, centimetre: (cm: string) => `1\u00a0cm on paper is ${cm} on the ground`,
    ecart: (e: string) => `Largest scale deviation on this sheet: ${e}`, projection: "Azimuthal equidistant centred on the sheet, WGS\u00a084. North up at the centre.",
    zones: "Drawn area", annotations: "Annotation", nombreZones: (n: number) => `${n} areas and annotations`, filtre: "Layers limited to the displayed filter", etiquettes: "Labels not included", colorgram: "Colorgram palette not applied", credit: ": ", vide: "No feature on this sheet", feuille: "Map sheet",
  },
} as const;

export interface DemandeFeuilleCarte extends CadrageFeuille {
  readonly carte: { readonly id: string; readonly revision: number; readonly nom: string };
  readonly langue: LangueExport;
  /** Calques dans l'ordre de la composition : le premier est dessous. */
  readonly calques: readonly CalqueExport[];
  /** Zones de l'utilisateur, au-dessus des calques, comme à l'écran. */
  readonly zones: readonly { readonly id: string; readonly nature: "zone" | "annotation"; readonly nom: string; readonly geometrie: GeometrieExport }[];
  /** Des couches sont limitées par un filtre de l'écran (zone d'étude, découpage) : la feuille le dit. */
  readonly filtre: boolean;
  /** Des étiquettes sont affichées à l'écran : la feuille dit qu'elles n'y sont pas. */
  readonly etiquettes: boolean;
  /** Une palette Colorgram recolore l'écran : la feuille garde les couleurs des couches et le dit. */
  readonly colorgram: boolean;
  readonly decisionExportId: string;
}

interface Texte { readonly x: number; readonly y: number; readonly taille: number; /** Place libre sur la ligne. */ readonly largeur: number; readonly texte: string }
interface Signe { readonly x: number; readonly y: number; readonly couleur: string; readonly forme: "carre" | "trait" | "rond" }
export interface FeuilleCarte {
  readonly page: MiseEnPageCarte;
  readonly langue: LangueExport;
  readonly titre: string;
  readonly groupes: readonly { readonly id: string; readonly coucheId: string | null; readonly versionId: string | null; readonly titre: string; readonly opacite: number; readonly elements: readonly ElementExport[] }[];
  readonly textes: readonly Texte[];
  readonly signes: readonly Signe[];
  /** Barre d'échelle : bord gauche, ligne de base et longueur dessinée. */
  readonly barre: { readonly x: number; readonly y: number; readonly longueur: number };
  readonly nord: { readonly x: number; readonly y: number };
  readonly metadonnees: Readonly<Record<string, unknown>>;
}
export type ResultatFeuilleCarte = { readonly ok: true; readonly feuille: FeuilleCarte } | { readonly ok: false; readonly motif: "entree" | "emprise" | "volume" | "legende" };

const ID = /^[A-Za-z0-9_.-]{1,64}$/;
/** Épaisseurs et rayons, en millimètres. */
const TRAIT = 0.25, LIGNE = 0.4, RAYON_POINT = 0.8, TRAIT_ZONE = 0.6;
const ENCRE = "#22383e";
/** Zones et annotations : couleur, remplissage et tirets de l'écran (2 traits pour 1 vide). */
const COULEUR_ZONE = "#c77b35", REMPLISSAGE_ZONE = 0.15, TIRETS_ZONE = [1.2, 0.6] as const;

/** Longueur ronde de la barre d'échelle, en mètres : la plus grande (1, 2 ou 5 suivi de zéros) d'au plus 4 cm. */
function longueurBarre(echelle: number): number {
  const max = 0.04 * echelle, dix = 10 ** Math.floor(Math.log10(max) + 1e-9);
  return ([5, 2, 1].find((n) => n * dix <= max + 1e-9) ?? 1) * dix;
}

export function composerFeuilleCarte(d: DemandeFeuilleCarte): ResultatFeuilleCarte {
  const mots = MOTS_CARTE[d.langue];
  if (!ID.test(d.carte.id) || !ID.test(d.decisionExportId) || !Number.isSafeInteger(d.carte.revision) || d.carte.revision < 1 || !texteValide(d.carte.nom, 200) ||
    !d.centre.every(Number.isFinite) || !(d.echelle >= ECHELLE_MIN) || !Number.isFinite(d.echelle)) return { ok: false, motif: "entree" };
  for (const c of d.calques) if (!ID.test(c.coucheId) || !ID.test(c.versionId) || !texteValide(c.titre, 200) || !texteValide(c.attribution, 500) || !texteValide(c.licence, 200) ||
    !(c.opacite >= 0 && c.opacite <= 1) || !c.objets.every((o) => COULEUR.test(o.couleur)) || !c.legende.every((e) => COULEUR.test(e.couleur) && texteValide(e.libelle, 200))) return { ok: false, motif: "entree" };
  if (!d.zones.every((z) => ID.test(z.id) && texteValide(z.nom, 200))) return { ok: false, motif: "entree" };
  if (!empriseFeuille(d)) return { ok: false, motif: "emprise" };
  const page = miseEnPageCarte(d);
  const { projeter } = versPlan(d, page.plan);
  const compte = { n: 0 };
  const groupes: FeuilleCarte["groupes"][number][] = d.calques.map((c) => ({
    id: `calque-${c.coucheId}`, coucheId: c.coucheId, versionId: c.versionId, titre: c.titre, opacite: c.opacite,
    // Comme à l'écran : l'opacité de la couche porte sur le remplissage, le contour reste opaque.
    elements: c.objets.flatMap((o) => elementsDe(o.geometrie, projeter, o.couleur, compte)).map((e) => (e.genre === "surface" ? { ...e, opaciteRemplissage: 1, trait: c.contour ?? e.trait } : e)),
  }));
  for (const z of d.zones) groupes.push({
    id: `zone-${z.id}`, coucheId: null, versionId: null, titre: z.nom, opacite: 1,
    elements: elementsDe(z.geometrie, projeter, COULEUR_ZONE, compte).map((e) => (e.genre === "surface" ? { ...e, opaciteRemplissage: REMPLISSAGE_ZONE } : e)),
  });
  if (compte.n > POINTS_MAX_EXPORT) return { ok: false, motif: "volume" };

  const t = page.textes;
  const largeur = (t.largeur - (t.colonnes - 1) * ECART) / t.colonnes;
  const textes: Texte[] = [], signes: Signe[] = [];
  let colonne = 0, y = 0;
  /** Réserve la hauteur d'un bloc sans le couper entre deux colonnes ; `null` s'il ne tient plus. */
  const reserver = (hauteur: number): { x: number; y: number } | null => {
    if (y > 0 && y + hauteur > t.hauteur) { colonne++; y = 0; }
    if (colonne >= t.colonnes || y + hauteur > t.hauteur) return null;
    const place = { x: t.x + colonne * (largeur + ECART), y: t.y + y };
    y += hauteur;
    return place;
  };
  let plein = false;
  const ecrire = (texte: string, taille: number, o: { retrait?: number; signe?: Omit<Signe, "x" | "y">; apres?: number } = {}) => {
    const decalage = (o.retrait ?? 0) + (o.signe ? 5 : 0);
    // Un nombre et son unité ne se séparent pas en fin de ligne : l'espace insécable est mis à part pendant la coupe.
    const lignes = couperTexte(texte.replace(/\u00a0/g, "\ue000"), (largeur - decalage) / taille, largeurTexte).map((l) => l.replace(/\ue000/g, "\u00a0"));
    const pas = taille * 1.3;
    const place = reserver(lignes.length * pas + (o.apres ?? 0));
    if (!place) { plein = true; return; }
    if (o.signe) signes.push({ ...o.signe, x: r4(place.x + (o.retrait ?? 0)), y: r4(place.y + pas / 2) });
    lignes.forEach((l, i) => textes.push({ x: r4(place.x + decalage), y: r4(place.y + pas * (i + 1) - taille * 0.3), taille, largeur: r4(largeur - decalage), texte: l }));
  };
  ecrire(d.carte.nom, 5, { apres: 0.5 });
  ecrire(mots.revision(d.carte.revision), 2.8, { apres: 2 });
  // Barre d'échelle et nord, sur une même bande.
  const metres = longueurBarre(d.echelle);
  const bande = reserver(9);
  if (!bande) return { ok: false, motif: "legende" };
  const longueur = r4((metres / d.echelle) * 1000);
  const barre = { x: r4(bande.x), y: r4(bande.y + 3.5), longueur };
  const nord = { x: r4(bande.x + largeur - 4), y: r4(bande.y + 6.5) };
  textes.push({ x: r4(barre.x + longueur + 1.5), y: r4(barre.y), taille: 2.8, largeur: r4(largeur - longueur - 8), texte: metres >= 1000 ? `${metres / 1000} km` : `${decimales(String(metres), d.langue)} m` });
  const echelle = texteEchelle(d.echelle, d.langue), centimetre = texteCentimetre(d.echelle, d.langue);
  ecrire(mots.echelle(echelle), 3.4);
  ecrire(mots.centimetre(centimetre), 2.6, { apres: 2.5 });
  const forme = (c: CalqueExport, couleur: string): Signe["forme"] => {
    const memes = c.objets.filter((o) => o.couleur === couleur);
    const types = (memes.length ? memes : c.objets).map((o) => o.geometrie.type);
    return types.length && types.every((g) => g.endsWith("LineString")) ? "trait" : types.length && types.every((g) => g.endsWith("Point")) ? "rond" : "carre";
  };
  // Au-delà de cinq, les zones se comptent : leur liste ne doit pas chasser la légende des couches.
  for (const z of d.zones.length > 5 ? [mots.nombreZones(d.zones.length)] : d.zones.map((z) => `${z.nature === "annotation" ? mots.annotations : mots.zones}${mots.credit}${z.nom}`)) ecrire(z, 2.8, { signe: { couleur: COULEUR_ZONE, forme: "trait" }, apres: 0.6 });
  for (const c of [...d.calques].reverse()) {
    const seule = c.legende.length === 1 ? c.legende[0]!.couleur : null;
    ecrire(c.titre, 3, { ...(seule ? { signe: { couleur: seule, forme: forme(c, seule) } } : {}), apres: 0.6 });
    if (c.legende.length > 1) for (const e of c.legende) ecrire(libelleLegende(e.libelle, d.langue), 2.7, { retrait: 2, signe: { couleur: e.couleur, forme: forme(c, e.couleur) } });
    if (!c.objets.length) ecrire(mots.vide, 2.5, { retrait: 2 });
  }
  if (y > 0) y = Math.min(t.hauteur, y + 2);
  for (const c of d.calques) ecrire(`${c.titre}${mots.credit}${c.attribution} · ${c.licence}`, 2.3, { apres: 0.3 });
  const ecart = ecartFeuille(d);
  for (const s of [MENTION_FOND[d.langue], ...(d.etiquettes ? [mots.etiquettes] : []), ...(d.colorgram ? [mots.colorgram] : []), ...(d.filtre ? [mots.filtre] : []), mots.projection, mots.ecart(texteEcart(ecart, d.langue))]) ecrire(s, 2.3, { apres: 0.3 });
  if (plein) return { ok: false, motif: "legende" };
  return {
    ok: true,
    feuille: {
      page, langue: d.langue, titre: d.carte.nom, groupes, textes, signes, barre, nord,
      metadonnees: {
        format: "fadi-carte-feuille/1", carteId: d.carte.id, revision: d.carte.revision, decisionExportId: d.decisionExportId, papier: d.papier, orientation: d.orientation, langue: d.langue,
        projection: { nom: "azimutale équidistante", centre: d.centre, crs: "OGC:CRS84" },
        echelle: { denominateur: d.echelle, ecartCalcule: ecart, barreMetres: metres, barreMm: longueur },
        plan: page.plan,
        calques: d.calques.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId, licence: c.licence, attribution: c.attribution })),
        zones: d.zones.map((z) => z.id), fond: { inclus: false, mention: MENTION_FOND }, etiquettes: { incluses: false, affichees: d.etiquettes },
      },
    },
  };
}

const fleche = ({ x, y }: { x: number; y: number }) => [[x, y], [x, y - 5.5], [x - 1.2, y - 3.5], [x, y - 5.5], [x + 1.2, y - 3.5]] as const;

/** SVG en millimètres : un groupe par calque, plan découpé par son cadre, provenance en métadonnées. */
export function svgFeuilleCarte(f: FeuilleCarte): string {
  const { page: { largeur, hauteur, plan }, barre, nord } = f;
  const cadre = `x="${plan.x}" y="${plan.y}" width="${plan.largeur}" height="${plan.hauteur}"`;
  const groupes = f.groupes.map((g) => {
    const trait = `stroke-width="${g.coucheId ? TRAIT : TRAIT_ZONE}"${g.coucheId ? "" : ` stroke-dasharray="${TIRETS_ZONE.join(" ")}"`}`;
    const opacite = g.opacite < 1 ? ` opacity="${g.opacite}"` : "";
    const corps = g.elements.map((e) =>
      e.genre === "surface" ? `<path d="${e.anneaux.map((a) => chemin(a, true)).join(" ")}" fill="${e.remplissage}" fill-opacity="${r4(g.opacite * e.opaciteRemplissage)}" fill-rule="evenodd" stroke="${e.trait}" ${trait}/>`
        : e.genre === "ligne" ? `<path d="${chemin(e.points, false)}" fill="none" stroke="${e.trait}" stroke-width="${LIGNE}"${opacite}/>`
        : e.genre === "point" ? `<circle cx="${e.x}" cy="${e.y}" r="${RAYON_POINT}" fill="${e.remplissage}" stroke="${e.trait}" stroke-width="${TRAIT / 2}"${opacite}/>` : "").join("");
    const attributs = g.coucheId ? ` data-couche="${xml(g.coucheId)}" data-version="${xml(g.versionId ?? "")}"` : "";
    return `<g id="${xml(g.id)}"${attributs}><title>${xml(g.titre)}</title>${corps}</g>`;
  }).join("\n");
  const signes = f.signes.map((s) =>
    s.forme === "trait" ? `<path d="M${s.x} ${s.y}h4" stroke="${s.couleur}" stroke-width="0.7"/>`
      : s.forme === "rond" ? `<circle cx="${r4(s.x + 1.7)}" cy="${s.y}" r="1.1" fill="${s.couleur}" stroke="${ENCRE}" stroke-width="0.12"/>`
      : `<rect x="${s.x}" y="${r4(s.y - 1.3)}" width="3.4" height="2.6" fill="${s.couleur}" stroke="${ENCRE}" stroke-width="0.12"/>`).join("");
  const textes = f.textes.map((t) => `<text x="${t.x}" y="${t.y}" font-size="${t.taille}">${xml(t.texte)}</text>`).join("");
  const n = fleche(nord);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}mm" height="${hauteur}mm" viewBox="0 0 ${largeur} ${hauteur}" font-family="'Liberation Sans', Helvetica, Arial, sans-serif" role="img" aria-labelledby="titre description">
<title id="titre">${xml(f.titre)}</title><desc id="description">${xml(`${MOTS_CARTE[f.langue].feuille}. ${MENTION_FOND[f.langue]}.`)}</desc>
<metadata>${xml(JSON.stringify(f.metadonnees))}</metadata>
<defs><clipPath id="cadre"><rect ${cadre}/></clipPath></defs>
<rect id="feuille" width="${largeur}" height="${hauteur}" fill="#ffffff"/>
<g id="plan" clip-path="url(#cadre)" stroke-linejoin="round">
${groupes}
</g>
<rect id="cadre-plan" ${cadre} fill="none" stroke="${ENCRE}" stroke-width="0.3"/>
<g id="legende" fill="${ENCRE}"><path id="barre-echelle" d="M${barre.x} ${r4(barre.y - 1.5)}v1.5h${barre.longueur}v-1.5" fill="none" stroke="${ENCRE}" stroke-width="0.3"/><path d="M${n[0][0]} ${n[0][1]}L${r4(n[1][0])} ${r4(n[1][1])}M${r4(n[2][0])} ${r4(n[2][1])}L${r4(n[3][0])} ${r4(n[3][1])}L${r4(n[4][0])} ${r4(n[4][1])}" fill="none" stroke="${ENCRE}" stroke-width="0.3"/><text x="${r4(nord.x + 1.6)}" y="${nord.y}" font-size="2.8">N</text>${signes}${textes}</g>
</svg>`;
}

const PT = 72 / 25.4;
const nb = (v: number) => (Math.round(v * 10_000) / 10_000).toString();

/**
 * Lignes que la police incorporée ne sait pas écrire (arabe, tifinagh, chinois…), dans l'ordre de la feuille. Le PDF leur
 * garde une place vide ; `completerPdfFeuille` y met leur image, dessinée par le navigateur. Jamais de carrés vides.
 */
export interface LigneImage {
  readonly texte: string;
  /** Corps du texte et place libre sur la ligne, en millimètres. */
  readonly tailleMm: number;
  readonly largeurMm: number;
}
const horsPolice = (police: PoliceTrueType, s: string) => caracteresManquants(police, [s]).some((c) => !SUBSTITUTIONS_POLICE[c]);
export const lignesImagesFeuille = (f: FeuilleCarte, police: PoliceTrueType): LigneImage[] =>
  f.textes.filter((t) => horsPolice(police, t.texte)).map((t) => ({ texte: t.texte, tailleMm: t.taille, largeurMm: t.largeur }));

const placeImage = (i: number) => `<< /Type /XObject /Subtype /Form /Name /T${i} `;
const latin1 = (o: Uint8Array) => { let s = ""; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192)); return s; };
/** Fichier d'une feuille : objets numérotés à partir de 1, catalogue en 1 et informations en 6. */
function assemblerPdf(objets: readonly string[]): Uint8Array {
  let doc = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const decalages: number[] = [];
  objets.forEach((o, i) => { decalages.push(doc.length); doc += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = doc.length;
  doc += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${decalages.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}`;
  doc += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(doc, (c) => c.charCodeAt(0) & 0xff);
}

/** Image d'une ligne : un bit par point (0 = encre), rangées complétées à l'octet, comprimée (zlib). */
export interface ImageLigne {
  readonly largeur: number;
  readonly hauteur: number;
  /** Rangées au-dessus de la ligne de base. */
  readonly base: number;
  readonly pointsParMm: number;
  readonly donnees: Uint8Array;
}

/** Met à leur place les images des lignes de `lignesImagesFeuille`, dans le même ordre ; `null` si elles ne correspondent pas au fichier. */
export function completerPdfFeuille(octets: Uint8Array, images: readonly ImageLigne[]): Uint8Array | null {
  const doc = latin1(octets);
  const xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(doc)?.[1] ?? NaN);
  if (!Number.isFinite(xref)) return null;
  const debuts = [...doc.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  const objets = debuts.map((d, i) => doc.slice(doc.indexOf("\n", d) + 1, (debuts[i + 1] ?? xref) - "\nendobj\n".length));
  const places = objets.flatMap((o, i) => (o.startsWith("<< /Type /XObject /Subtype /Form /Name /T") ? [i] : []));
  if (places.length !== images.length) return null;
  for (const [i, m] of images.entries()) {
    if (!(m.largeur > 0 && m.hauteur > 0 && m.pointsParMm > 0) || !m.donnees.length) return null;
    const [l, haut, bas] = [m.largeur / m.pointsParMm, m.base / m.pointsParMm, (m.hauteur - m.base) / m.pointsParMm];
    objets.push(`<< /Type /XObject /Subtype /Image /ImageMask true /BitsPerComponent 1 /Width ${m.largeur} /Height ${m.hauteur} /Filter /FlateDecode /Length ${m.donnees.length} >>\nstream\n${latin1(m.donnees)}\nendstream`);
    // Origine de la place : début de la ligne de base, y vers le bas.
    const flux = `${nb(l)} 0 0 ${nb(-haut - bas)} 0 ${nb(bas)} cm /I Do`;
    objets[places[i]!] = `${placeImage(i)}/BBox [0 ${nb(-haut)} ${nb(l)} ${nb(bas)}] /Resources << /XObject << /I ${objets.length} 0 R >> >> /Length ${flux.length} >>\nstream\n${flux}\nendstream`;
  }
  return assemblerPdf(objets);
}

/**
 * PDF d'une page aux dimensions du papier, police incorporée en sous-ensemble (textes copiables). Aucune date. Une ligne
 * que la police ne sait pas écrire laisse sa place à une image (`lignesImagesFeuille`).
 */
export function pdfFeuilleCarte(f: FeuilleCarte, police: PoliceTrueType): Uint8Array {
  const { page: { largeur, hauteur, plan }, barre, nord } = f;
  const alphas = new Map<number, string>();
  const etat = (a: number) => {
    const k = Math.round(a * 1000) / 1000;
    if (!alphas.has(k)) alphas.set(k, `G${alphas.size}`);
    return `/${alphas.get(k)} gs`;
  };
  const glyphes = new Map<number, string>();
  const utf16 = (s: string) => `<FEFF${Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0")).join("")}>`;
  let places = 0;
  const texte = (x: number, y: number, taille: number, s: string) => {
    const code = glyphesPolice(police, s).map((g) => { if (!glyphes.has(g.gid)) glyphes.set(g.gid, g.texte); return g.gid.toString(16).toUpperCase().padStart(4, "0"); }).join("");
    return `BT /F1 ${nb(taille)} Tf 1 0 0 -1 ${nb(x)} ${nb(y)} Tm <${code}> Tj ET`;
  };
  const trace = (pts: readonly (readonly [number, number])[], ferme: boolean) => pts.map((q, i) => `${nb(q[0])} ${nb(q[1])} ${i ? "l" : "m"}`).join(" ") + (ferme ? " h" : "");
  const rond = (x: number, y: number, r: number) => trace(Array.from({ length: 24 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 12), y + r * Math.sin((i * Math.PI) / 12)] as const), true);
  const cadre = `${nb(plan.x)} ${nb(plan.y)} ${nb(plan.largeur)} ${nb(plan.hauteur)} re`;
  // Unité du dessin : le millimètre, y vers le bas.
  const l: string[] = [`q ${(PT).toFixed(8)} 0 0 ${(-PT).toFixed(8)} 0 ${(hauteur * PT).toFixed(6)} cm 1 j`, "q", `${cadre} W n`];
  for (const g of f.groupes) for (const e of g.elements) {
    if (e.genre === "surface") {
      const contour = e.anneaux.map((a) => trace(a, true)).join(" ");
      l.push(etat(g.opacite * e.opaciteRemplissage), `${rvb(e.remplissage)} rg ${contour} f*`, etat(1), `${rvb(e.trait)} RG ${g.coucheId ? TRAIT : `[${TIRETS_ZONE.join(" ")}] 0 d ${TRAIT_ZONE}`} w ${contour} S${g.coucheId ? "" : " [] 0 d"}`);
    } else if (e.genre === "ligne") l.push(etat(g.opacite), `${rvb(e.trait)} RG ${LIGNE} w ${trace(e.points, false)} S`);
    else if (e.genre === "point") l.push(etat(g.opacite), `${rvb(e.remplissage)} rg ${rvb(e.trait)} RG ${TRAIT / 2} w ${rond(e.x, e.y, RAYON_POINT)} B`);
  }
  l.push("Q", etat(1), `${rvb(ENCRE)} RG ${rvb(ENCRE)} rg 0.3 w`, `/CadrePlan BMC ${cadre} S EMC`,
    `${trace([[barre.x, barre.y - 1.5], [barre.x, barre.y], [barre.x + barre.longueur, barre.y], [barre.x + barre.longueur, barre.y - 1.5]], false)} S`);
  const n = fleche(nord);
  l.push(`${trace([n[0], n[1]], false)} ${trace([n[2], n[3], n[4]], false)} S`, texte(nord.x + 1.6, nord.y, 2.8, "N"));
  for (const s of f.signes) l.push("q", s.forme === "trait" ? `${rvb(s.couleur)} RG 0.7 w ${trace([[s.x, s.y], [s.x + 4, s.y]], false)} S`
    : `${rvb(s.couleur)} rg 0.12 w ${s.forme === "rond" ? rond(s.x + 1.7, s.y, 1.1) : `${nb(s.x)} ${nb(s.y - 1.3)} 3.4 2.6 re`} B`, "Q");
  for (const t of f.textes) l.push(horsPolice(police, t.texte)
    ? `/Span << /ActualText ${utf16(t.texte)} >> BDC q 1 0 0 1 ${nb(t.x)} ${nb(t.y)} cm /T${places++} Do Q EMC`
    : texte(t.x, t.y, t.taille, t.texte));
  l.push("Q");
  const flux = l.join("\n");
  const gs = [...alphas].map(([a, nom]) => `/${nom} << /ca ${nb(a)} /CA ${nb(a)} >>`).join(" ");
  const p = objetsPolice(police, glyphes, 7, "FADIGD");
  const premiere = 7 + p.objets.length;
  const xobjets = places ? ` /XObject << ${Array.from({ length: places }, (_, i) => `/T${i} ${premiere + i} 0 R`).join(" ")} >>` : "";
  const objets = [
    `<< /Type /Catalog /Pages 2 0 R /Lang (${f.langue}) >>`,
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${nb(largeur * PT)} ${nb(hauteur * PT)}] /Resources << /Font << /F1 5 0 R >> /ExtGState << ${gs} >>${xobjets} >> /Contents 4 0 R >>`,
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
    p.type0,
    `<< /Title ${utf16(f.titre)} /Subject ${utf16(MENTION_FOND[f.langue])} /Producer (Fadi - GeoData) >>`,
    ...p.objets,
    ...Array.from({ length: places }, (_, i) => `${placeImage(i)}/BBox [0 0 0 0] /Length 0 >>\nstream\n\nendstream`),
  ];
  return assemblerPdf(objets);
}

export interface MesureFeuille {
  /** Dimensions de la page lues dans le fichier, en millimètres. */
  readonly largeurMm: number;
  readonly hauteurMm: number;
  /** Écart d'échelle le plus grand entre neuf points du plan lus dans le fichier et l'ellipsoïde. */
  readonly ecart: number;
}

/**
 * Relit un fichier produit : dimensions de la page et place du plan telles qu'elles y sont écrites, puis écart entre les
 * longueurs du papier et les distances du terrain. `null` si le fichier ne porte pas ces éléments.
 */
export function mesurerFeuille(octets: Uint8Array, format: FormatFeuilleCarte, cadrage: CadrageFeuille): MesureFeuille | null {
  let page: readonly number[] | undefined, r: readonly number[] | undefined;
  if (format === "svg") {
    const s = new TextDecoder().decode(octets);
    const e = /<svg [^>]*?width="([\d.]+)mm" height="([\d.]+)mm" viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(s)?.slice(1).map(Number);
    const c = /<rect id="cadre-plan" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(s)?.slice(1).map(Number);
    if (e && c) { page = e; r = [(c[0]! * e[0]!) / e[2]!, (c[1]! * e[1]!) / e[3]!, (c[2]! * e[0]!) / e[2]!, (c[3]! * e[1]!) / e[3]!]; }
  } else {
    const s = latin1(octets);
    const e = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(s)?.slice(1).map(Number);
    const m = /q ([\d.]+) 0 0 -([\d.]+) 0 ([\d.]+) cm/.exec(s)?.slice(1).map(Number);
    const c = /\/CadrePlan BMC ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re S EMC/.exec(s)?.slice(1).map(Number);
    if (e && m && c) { page = [e[0]! / PT, e[1]! / PT]; r = [(c[0]! * m[0]!) / PT, (e[1]! - m[2]! + c[1]! * m[1]!) / PT, (c[2]! * m[0]!) / PT, (c[3]! * m[1]!) / PT]; }
  }
  if (!page || !r) return null;
  const rendu = { x: r[0]!, y: r[1]!, largeur: r[2]!, hauteur: r[3]! };
  // Terrain attendu aux mêmes points, d'après le cadrage demandé ; papier tel que le fichier l'écrit.
  const { plan } = miseEnPageCarte(cadrage);
  const { retrouver } = versPlan(cadrage, plan);
  const attendus = temoins(plan);
  return {
    largeurMm: Math.round(page[0]! * 100) / 100, hauteurMm: Math.round(page[1]! * 100) / 100,
    ecart: ecartEntre(temoins(rendu).map((mm, i) => ({ mm, geo: retrouver(...attendus[i]!) })), cadrage.echelle),
  };
}

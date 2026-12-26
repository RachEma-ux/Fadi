/**
 * Zones thermiques, typage des parois, constructions et export gbXML (famille F17 « Analyses », lot 7, mission M7 ;
 * entrées du catalogue D9-F9b-016, D9-F9b-005, D6-F9a-034 ; décision de Roch du 29.11 : « gbXML, plus les limites des
 * espaces dans l'IFC »). Pur : ni React, ni DOM. Calcul seulement : l'interface attend la validation de la maquette
 * `maquettes/f17-lot7/`.
 *
 * - Une **zone** regroupe des locaux existants (`locaux.ts`) ; aucun nouvel objet pièce. Ses surfaces et volumes sont
 *   **repris** des mesures des locaux (`mesurerLocal`) et, s'ils sont donnés, de la surface habitable de l'extension
 *   Surfaces réglementaires : rien n'est recalculé ici.
 * - Les **parois** de chaque local sont **proposées** d'après la géométrie : chaque côté du contour du sol (mur trouvé le
 *   long du côté, local voisin derrière, terrain chargé plus haut que le pied), le sol (local au-dessous, terrain) et le
 *   plafond (local au-dessus). L'utilisateur **confirme** ou change chaque proposition ; une confirmation est attachée à
 *   la position de la paroi et redevient une proposition si la paroi bouge.
 * - **Orientation** des parois verticales : même calcul que le Vitrage par façade (#534) — azimut de la normale depuis le
 *   nord vrai de l'Emplacement, secteur de 45° ; sans Emplacement, « non évaluée ».
 * - **Constructions** : couches du type de mur (`types-murs.ts`), sinon couches du mur ; le nom de la couche tient lieu de
 *   matière. Une conductivité n'est portée que si elle est saisie avec sa source, sinon « non renseignée ». Aucune valeur
 *   thermique n'est fournie par Fadi. Planchers et toitures : « non évaluée » (aucun type de plancher en couches).
 * - **Export gbXML** (chaîne) : un BuildingStorey par niveau, un Space par local fermé (rattaché à sa zone s'il en a une),
 *   les Surface typées avec leurs baies (Opening), les constructions, couches et matières, les zones. Coordonnées du dessin,
 *   dont l'origine est le point de base du projet (calage BET, #562), en mètres. Refus motivés, jamais de valeur inventée.
 * - **Limites des espaces pour l'IFC** (IfcRelSpaceBoundary) : décrites ici (`limitesEspacesIfc`) ; leur écriture dans
 *   `ifc-structure.ts` est l'étape suivante.
 *
 * Masques par paroi : non évalués à cette étape.
 */
import type { Local } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { modifierAnnotations, positionsFace } from "./geometrie-libre.js";
import { mesurerLocal, locauxTries, type MesureLocal } from "./locaux.js";
import { baseDesBaies, decalages, mursDuModele, segmentDeBaie } from "./murs.js";
import { couchesDuMur, murConformeAuType } from "./types-murs.js";
import { altitudeTerrainSite } from "./terrain-site.js";
import { niveauxTries } from "./niveaux.js";
import type { Vec3 } from "./vecteur.js";
import { modeleCompte, modeleDeVariante, variantesDuModele } from "./variantes-vue.js";

// ———————————————————————————————————————————————————————————— Données

/** Genre d'une paroi : proposé par la géométrie, puis confirmé ou changé par l'utilisateur. */
export const GENRES_PAROI = ["exterieure", "interieure", "adjacente", "mitoyenne", "contre-terre", "toiture", "plancher-bas", "plancher-intermediaire"] as const;
export type GenreParoi = (typeof GENRES_PAROI)[number];

export interface ZoneThermique {
  readonly id: Id;
  readonly nom: string;
  /** Locaux de la zone (au moins un ; un local n'est que dans une zone). */
  readonly locaux: readonly Id[];
}

/** Conductivité saisie (W/(m·K)) avec sa source ; sans source, elle n'est pas portée. */
export interface ConductiviteSaisie {
  readonly valeur: number;
  readonly source: string;
}

/**
 * Données du lot 7, gardées dans la Planche (emplacement exact à valider : point 9 du README des maquettes) : zones,
 * confirmations des parois (clé de paroi → genre retenu) et conductivités saisies par matière (nom de couche, sans casse).
 */
export interface DonneesZonesThermiques {
  readonly zones: Readonly<Record<Id, ZoneThermique>>;
  readonly confirmations: Readonly<Record<string, GenreParoi>>;
  readonly conductivites: Readonly<Record<string, ConductiviteSaisie>>;
}

export const DONNEES_ZONES_VIDES: DonneesZonesThermiques = Object.freeze({ zones: {}, confirmations: {}, conductivites: {} });
export const NOM_ZONE_THERMIQUE_MAX = 60;
export const SOURCE_MAX = 200;
const ZONES_MAX = 500;

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const cleMatiere = (nom: string): string => nom.trim().toLocaleLowerCase("fr");

/** Données reçues (document, delta) : jamais crues sur parole. */
export function estDonneesZones(v: unknown): v is DonneesZonesThermiques {
  if (!objet(v) || !objet(v["zones"]) || !objet(v["confirmations"]) || !objet(v["conductivites"])) return false;
  const zones = Object.entries(v["zones"]);
  if (zones.length > ZONES_MAX) return false;
  const vus = new Set<string>();
  for (const [id, z] of zones) {
    if (!objet(z) || z["id"] !== id || typeof z["nom"] !== "string" || z["nom"].trim() === "" || z["nom"].length > NOM_ZONE_THERMIQUE_MAX) return false;
    if (!Array.isArray(z["locaux"]) || z["locaux"].length === 0 || !z["locaux"].every((l) => typeof l === "string" && l !== "")) return false;
    for (const l of z["locaux"] as string[]) {
      if (vus.has(l)) return false;
      vus.add(l);
    }
  }
  if (!Object.values(v["confirmations"]).every((g) => (GENRES_PAROI as readonly unknown[]).includes(g))) return false;
  return Object.values(v["conductivites"]).every((c) => objet(c) && fini(c["valeur"]) && c["valeur"] > 0 && typeof c["source"] === "string" && c["source"].trim() !== "" && c["source"].length <= SOURCE_MAX);
}

/** Données du lot 7 gardées dans la Planche (`annotations.zonesThermiques`), vides si absentes. */
export const donneesZones = (m: Modele): DonneesZonesThermiques => m.annotations?.zonesThermiques ?? DONNEES_ZONES_VIDES;

/** Écrit les données du lot 7 dans la Planche : un pas d'annulation ; vides, la clé est retirée. Inchangées : même modèle. */
export function ecrireDonneesZones(m: Modele, d: DonneesZonesThermiques): Modele {
  if (JSON.stringify(donneesZones(m)) === JSON.stringify(d)) return m;
  const vide = !Object.keys(d.zones).length && !Object.keys(d.confirmations).length && !Object.keys(d.conductivites).length;
  return modifierAnnotations(m, (a) => {
    if (vide) delete a.zonesThermiques;
    else a.zonesThermiques = d;
  }).modele;
}

// ———————————————————————————————————————————————————————————— Zones

export type ErreurZone = "nom" | "nom-pris" | "vide" | "local-inconnu" | "local-pris" | "absente" | "conductivite" | "source";
export type ResultatZone = { readonly ok: true; readonly donnees: DonneesZonesThermiques; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurZone; readonly locaux?: readonly Id[] };

/** Zones par nom. */
export function zonesTriees(d: DonneesZonesThermiques): ZoneThermique[] {
  return Object.values(d.zones).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }) || a.id.localeCompare(b.id));
}

/** Zone d'un local, s'il est dans une zone. */
export function zoneDuLocal(d: DonneesZonesThermiques, local: Id): ZoneThermique | null {
  return Object.values(d.zones).find((z) => z.locaux.includes(local)) ?? null;
}

function controlerZone(m: Modele, d: DonneesZonesThermiques, nom: string, locaux: readonly Id[], sauf?: Id): { readonly erreur: ErreurZone; readonly locaux?: readonly Id[] } | null {
  const n = nom.trim();
  if (n === "" || n.length > NOM_ZONE_THERMIQUE_MAX) return { erreur: "nom" };
  if (zonesTriees(d).some((z) => z.id !== sauf && z.nom.trim().toLocaleLowerCase("fr") === n.toLocaleLowerCase("fr"))) return { erreur: "nom-pris" };
  if (locaux.length === 0) return { erreur: "vide" };
  const existants = m.annotations?.locaux ?? {};
  const inconnus = locaux.filter((l) => !existants[l]);
  if (inconnus.length) return { erreur: "local-inconnu", locaux: inconnus };
  const pris = locaux.filter((l) => {
    const z = zoneDuLocal(d, l);
    return z !== null && z.id !== sauf;
  });
  if (pris.length) return { erreur: "local-pris", locaux: pris };
  return null;
}

/** Identifiant libre « z1 », « z2 »… */
function idZoneLibre(d: DonneesZonesThermiques): Id {
  let k = 1;
  while (d.zones[`z${k}`]) k++;
  return `z${k}`;
}

/** Forme une zone de locaux existants (un pas d'annulation à l'appelant). Un local déjà zoné est refusé, jamais déplacé. */
export function creerZone(m: Modele, d: DonneesZonesThermiques, nom: string, locaux: readonly Id[]): ResultatZone {
  const uniques = [...new Set(locaux)];
  const e = controlerZone(m, d, nom, uniques);
  if (e) return { ok: false, ...e };
  const id = idZoneLibre(d);
  return { ok: true, id, donnees: { ...d, zones: { ...d.zones, [id]: { id, nom: nom.trim(), locaux: uniques } } } };
}

/** Change le nom et / ou les locaux d'une zone. */
export function modifierZone(m: Modele, d: DonneesZonesThermiques, id: Id, changement: { readonly nom?: string; readonly locaux?: readonly Id[] }): ResultatZone {
  const z = d.zones[id];
  if (!z) return { ok: false, erreur: "absente" };
  const nom = changement.nom ?? z.nom;
  // Un local effacé depuis est oublié au passage (jamais reporté sur un autre).
  const existants = m.annotations?.locaux ?? {};
  const locaux = [...new Set(changement.locaux ?? z.locaux.filter((l) => existants[l]))];
  const e = controlerZone(m, d, nom, locaux, id);
  if (e) return { ok: false, ...e };
  return { ok: true, id, donnees: { ...d, zones: { ...d.zones, [id]: { id, nom: nom.trim(), locaux } } } };
}

/** Supprime une zone ; ses locaux restent (hors zone). */
export function supprimerZone(d: DonneesZonesThermiques, id: Id): ResultatZone {
  if (!d.zones[id]) return { ok: false, erreur: "absente" };
  const { [id]: _retiree, ...zones } = d.zones;
  return { ok: true, id, donnees: { ...d, zones } };
}

/** Saisit (ou efface, `null`) la conductivité d'une matière ; refusée sans source. */
export function saisirConductivite(d: DonneesZonesThermiques, matiere: string, c: ConductiviteSaisie | null): ResultatZone {
  const k = cleMatiere(matiere);
  if (k === "") return { ok: false, erreur: "conductivite" };
  if (c === null) {
    const { [k]: _retiree, ...reste } = d.conductivites;
    return { ok: true, id: k, donnees: { ...d, conductivites: reste } };
  }
  if (!fini(c.valeur) || c.valeur <= 0) return { ok: false, erreur: "conductivite" };
  if (c.source.trim() === "" || c.source.length > SOURCE_MAX) return { ok: false, erreur: "source" };
  return { ok: true, id: k, donnees: { ...d, conductivites: { ...d.conductivites, [k]: { valeur: c.valeur, source: c.source.trim() } } } };
}

/** Surface habitable par local, telle que l'extension Surfaces réglementaires l'a calculée (`null` = non évaluée). */
export type SurfacesReglementaires = ReadonlyMap<Id, number | null>;

export interface MesureZoneThermique {
  readonly zone: ZoneThermique;
  readonly locaux: readonly MesureLocal[];
  /** Somme des surfaces des locaux (reprises de `mesurerLocal`) ; `null` si un local n'est pas fermé. */
  readonly surface: number | null;
  /** Somme des surfaces habitables reprises de l'extension ; `null` si l'une manque. */
  readonly habitable: number | null;
  /** Somme des volumes ; `null` si une hauteur n'est pas évaluée. */
  readonly volume: number | null;
  /** Noms des niveaux touchés, dans l'ordre des niveaux. */
  readonly niveaux: readonly string[];
  /** Locaux qui empêchent un total (contour ouvert, non horizontal, hauteur non évaluée). */
  readonly nonEvalues: readonly Id[];
}

const somme = (vs: readonly (number | null)[]): number | null => (vs.some((v) => v === null) ? null : Math.round(vs.reduce<number>((s, v) => s + v!, 0) * 1e9) / 1e9);

/** Mesures de chaque zone, reprises des locaux (aucun recalcul de surface). */
export function mesurerZones(m: Modele, d: DonneesZonesThermiques, habitables?: SurfacesReglementaires): MesureZoneThermique[] {
  const vu = modeleCompte(m);
  const ordreNiveaux = niveauxTries(vu).map((n) => n.id);
  return zonesTriees(d).map((zone) => {
    // Un local d'une autre variante ne manque pas à la zone : il n'y compte pas.
    const membres = zone.locaux.filter((id) => !(m.annotations?.locaux?.[id] && !vu.annotations?.locaux?.[id]));
    const locaux = membres.map((id) => vu.annotations?.locaux?.[id]).filter((l): l is Local => !!l).map((l) => mesurerLocal(vu, l));
    const niveaux = [...new Map(locaux.filter((l) => l.niveau).map((l) => [l.niveau!.id, l.niveau!])).values()].sort((a, b) => ordreNiveaux.indexOf(a.id) - ordreNiveaux.indexOf(b.id)).map((n) => n.nom);
    return {
      zone,
      locaux,
      surface: locaux.length === membres.length ? somme(locaux.map((l) => l.surface)) : null,
      habitable: habitables && locaux.length === membres.length ? somme(locaux.map((l) => habitables.get(l.local.id) ?? null)) : null,
      volume: locaux.length === membres.length ? somme(locaux.map((l) => l.volume)) : null,
      niveaux,
      nonEvalues: locaux.filter((l) => l.surface === null || l.volume === null).map((l) => l.local.id),
    };
  });
}

// ———————————————————————————————————————————————————————————— Parois

type P2 = { readonly x: number; readonly y: number };
const EPS_PARALLELE = 1e-6;
/** Tolérance (m) d'appui d'un côté de local sur une face de mur, et pas de sondage au-delà d'un mur. */
const EPS_FACE_MUR = 0.01;
const SONDE = 0.05;
/** Écart d'altitude (m) entre deux locaux du même étage, et marge du terrain au-dessus du pied d'une paroi. */
const EPS_ETAGE = 0.01;
const MARGE_TERRAIN = 0.05;

export const SECTEURS_ORIENTATION = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"] as const;

/** Azimut d'une normale horizontale, en degrés depuis le nord vrai, sens horaire (même calcul que le Vitrage par façade). */
export function azimutNormale(n: P2, nord: number): number {
  const a = (Math.atan2(n.x, n.y) * 180) / Math.PI - nord;
  return Math.round((((a % 360) + 360) % 360) * 1e6) / 1e6 % 360;
}
/** Secteur de 45° centré sur N, NE… (Vitrage par façade). */
export const secteurAzimut = (a: number): (typeof SECTEURS_ORIENTATION)[number] => SECTEURS_ORIENTATION[Math.floor(((a + 22.5) % 360) / 45)]!;

/** Baie portée par une paroi verticale (sous-paroi). */
export interface BaieParoi {
  readonly id: Id;
  readonly genre: "fenetre" | "porte" | "porte-fenetre" | "ouverture";
  readonly repere: string | null;
  /** Contour (4 points) dans le plan de la paroi, même sens que la paroi. */
  readonly contour: readonly Vec3[];
  readonly aire: number;
}

export interface Paroi {
  /** Clé stable tant que la paroi ne bouge pas (local, côté arrondi au millimètre) ; porte la confirmation. */
  readonly cle: string;
  readonly local: Id;
  readonly zone: Id | null;
  readonly position: "verticale" | "sol" | "plafond";
  readonly proposition: GenreParoi;
  readonly confirmation: GenreParoi | null;
  /** Genre retenu : la confirmation, sinon la proposition. */
  readonly genre: GenreParoi;
  /** Pourquoi la géométrie propose ce genre (texte court pour le panneau). */
  readonly motif: "local-voisin" | "aucun-voisin" | "terrain" | "local-dessous" | "local-dessus";
  /** Contour 3D, sens direct vu de l'extérieur du local (normale sortante). `null` si la hauteur n'est pas évaluée. */
  readonly contour: readonly Vec3[] | null;
  /** Parois verticales : pied [a, b] au niveau du sol du local (tracé dans la vue même sans hauteur) ; `null` pour sol et plafond. */
  readonly pied: readonly Vec3[] | null;
  /** m² ; `null` = non évaluée. */
  readonly aire: number | null;
  /** Normale sortante (unitaire). */
  readonly normale: Vec3;
  /** Parois verticales : azimut depuis le nord vrai et secteur ; `null` sans Emplacement ou pour une paroi horizontale. */
  readonly azimut: number | null;
  readonly secteur: (typeof SECTEURS_ORIENTATION)[number] | null;
  readonly mur: Id | null;
  readonly localVoisin: Id | null;
  readonly zoneVoisine: Id | null;
  readonly baies: readonly BaieParoi[];
}

const arr = (v: number): string => (Math.round(v * 1000) / 1000).toFixed(3);
const cleCote = (local: Id, a: P2, b: P2): string => `${local}|v|${arr(a.x)},${arr(a.y)}|${arr(b.x)},${arr(b.y)}`;
/**
 * Clé d'une paroi horizontale : le local, la position, l'altitude, le contour et le local voisin. Déplacer le local ou son
 * voisin change la clé : l'ancienne confirmation ne s'applique plus et la paroi est à confirmer de nouveau.
 */
const cleHorizontale = (local: Id, position: "sol" | "plafond", z: number, contour: readonly P2[], voisin: Id | null): string =>
  `${local}|${position}|${arr(z)}|${contour.map((q) => `${arr(q.x)},${arr(q.y)}`).join(";")}|${voisin ?? "-"}`;

function dansPolygone(x: number, y: number, p: readonly P2[]): boolean {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}
/** Point sur le bord du polygone (à 1 mm près). */
function surBord(x: number, y: number, p: readonly P2[]): boolean {
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[j]!;
    const b = p[i]!;
    const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = L2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / L2));
    if (Math.hypot(a.x + t * (b.x - a.x) - x, a.y + t * (b.y - a.y) - y) <= 1e-3) return true;
  }
  return false;
}
/** Deux segments se coupent strictement (hors extrémités). */
function secants(a: P2, b: P2, c: P2, d: P2): boolean {
  const o = (p: P2, q: P2, r: P2): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}
/** Les emprises de deux contours se recouvrent sur une aire non nulle (sommet strictement dedans, ou arêtes sécantes). */
function emprisesSeRecouvrent(p: readonly P2[], q: readonly P2[]): boolean {
  const dedans = (x: P2, poly: readonly P2[]): boolean => dansPolygone(x.x, x.y, poly) && !surBord(x.x, x.y, poly);
  if (p.some((x) => dedans(x, q)) || q.some((x) => dedans(x, p))) return true;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) if (secants(p[i]!, p[(i + 1) % p.length]!, q[j]!, q[(j + 1) % q.length]!)) return true;
  // Contours égaux ou sommets tous sur le bord : le milieu d'une arête de l'un à l'intérieur de l'autre suffit.
  const milieux = (poly: readonly P2[]): P2[] => poly.map((a, i) => ({ x: (a.x + poly[(i + 1) % poly.length]!.x) / 2, y: (a.y + poly[(i + 1) % poly.length]!.y) / 2 }));
  const centre = (poly: readonly P2[]): P2 => ({ x: poly.reduce((s, a) => s + a.x, 0) / poly.length, y: poly.reduce((s, a) => s + a.y, 0) / poly.length });
  return milieux(p).some((x) => dedans(x, q)) || dedans(centre(p), q) || dedans(centre(q), p);
}
/** Même emprise : chaque sommet de l'un est dans l'autre ou sur son bord, et les aires sont égales (à 1 cm² près). */
function memeEmprise(p: readonly P2[], q: readonly P2[]): boolean {
  const couvre = (a: readonly P2[], b: readonly P2[]): boolean => a.every((x) => dansPolygone(x.x, x.y, b) || surBord(x.x, x.y, b));
  return couvre(p, q) && couvre(q, p) && Math.abs(Math.abs(aireSigneePlan(p)) - Math.abs(aireSigneePlan(q))) <= 1e-4;
}
const aireSigneePlan = (p: readonly P2[]): number => p.reduce((s, a, i) => s + (a.x * p[(i + 1) % p.length]!.y - p[(i + 1) % p.length]!.x * a.y), 0) / 2;

interface LocalGeo {
  readonly local: Local;
  readonly mesure: MesureLocal;
  /** Contour extérieur en sens direct (vu de dessus) et trous. */
  readonly contour: Vec3[];
  readonly trous: Vec3[][];
  readonly altitude: number;
}

function geometrieLocaux(m: Modele): LocalGeo[] {
  m = modeleCompte(m);
  const r: LocalGeo[] = [];
  for (const l of locauxTries(m)) {
    const mesure = mesurerLocal(m, l);
    const f = m.racine.faces[l.face];
    if (mesure.etat !== "ferme" || !f || mesure.altitude === null) continue;
    const pos = positionsFace(m.racine, f);
    const contour = aireSigneePlan(pos.exterieur) < 0 ? [...pos.exterieur].reverse() : [...pos.exterieur];
    // Trous en sens indirect : leur côté « extérieur au local » est à l'intérieur du trou.
    const trous = pos.trous.map((t) => (aireSigneePlan(t) > 0 ? [...t].reverse() : [...t]));
    r.push({ local: l, mesure, contour, trous, altitude: mesure.altitude });
  }
  return r;
}

const dansLocal = (g: LocalGeo, x: number, y: number): boolean => dansPolygone(x, y, g.contour) && !g.trous.some((t) => dansPolygone(x, y, t));

/** Mur dont une face porte le côté [a, b] du local : décalage jusqu'à la face opposée et identifiant. */
function murDuCote(m: Modele, a: Vec3, b: Vec3, n: P2, altitude: number): { readonly id: Id; readonly epaisseur: number } | null {
  const M = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const ue = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  for (const w of mursDuModele(m)) {
    const z0 = w.axe[0]?.z ?? 0;
    if (altitude < z0 - 1e-3 || altitude > z0 + w.hauteur) continue;
    const { g, d } = decalages(w);
    const pts = w.axe;
    const n_ = w.ferme ? pts.length : pts.length - 1;
    for (let i = 0; i < n_; i++) {
      const s0 = pts[i]!;
      const s1 = pts[(i + 1) % pts.length]!;
      const Ls = Math.hypot(s1.x - s0.x, s1.y - s0.y);
      if (Ls < 1e-9) continue;
      const u = { x: (s1.x - s0.x) / Ls, y: (s1.y - s0.y) / Ls };
      if (Math.abs(u.x * ue.y - u.y * ue.x) > EPS_PARALLELE) continue;
      const t = (M.x - s0.x) * u.x + (M.y - s0.y) * u.y;
      if (t <= 1e-6 || t >= Ls - 1e-6) continue;
      // Décalage à gauche de l'axe (positif à gauche), du milieu du côté puis d'un point sondé vers l'extérieur du local.
      const o = u.x * (M.y - s0.y) - u.y * (M.x - s0.x);
      const oSonde = o + (u.x * n.y - u.y * n.x) * SONDE * 0.5;
      const surFace = Math.abs(o - g) <= EPS_FACE_MUR || Math.abs(o - d) <= EPS_FACE_MUR;
      if (surFace && oSonde > d - 1e-9 && oSonde < g + 1e-9) return { id: w.id, epaisseur: g - d };
    }
  }
  return null;
}

export interface OptionsParois {
  /** Nord vrai (degrés) ; par défaut celui de l'Emplacement. `null` : orientation non évaluée. */
  readonly nord?: number | null;
}

/** Parois de tous les locaux fermés : proposées d'après la géométrie, avec la confirmation enregistrée s'il y en a une. */
export function paroisDesLocaux(m: Modele, d: DonneesZonesThermiques, o: OptionsParois = {}): Paroi[] {
  m = modeleCompte(m);
  const nord = o.nord !== undefined ? o.nord : (m.annotations?.reglages?.emplacement?.nord ?? null);
  const geos = geometrieLocaux(m);
  const zoneDe = (id: Id): Id | null => zoneDuLocal(d, id)?.id ?? null;
  const genreVoisin = (moi: Id, voisin: Id): GenreParoi => {
    const a = zoneDe(moi);
    return a !== null && a === zoneDe(voisin) ? "interieure" : "adjacente";
  };
  const parois: Paroi[] = [];
  const pousser = (p: Omit<Paroi, "confirmation" | "genre">): void => {
    const c = d.confirmations[p.cle] ?? null;
    parois.push({ ...p, confirmation: c, genre: c ?? p.proposition });
  };
  for (const g of geos) {
    const id = g.local.id;
    const zone = zoneDe(id);
    const h = g.mesure.hauteur;
    const z0 = g.altitude;
    for (const boucle of [g.contour, ...g.trous]) {
      for (let i = 0; i < boucle.length; i++) {
        const a = boucle[i]!;
        const b = boucle[(i + 1) % boucle.length]!;
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 1e-6) continue;
        const n = { x: (b.y - a.y) / L, y: -(b.x - a.x) / L };
        const M = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const mur = murDuCote(m, a, b, n, z0);
        const ecart = (mur?.epaisseur ?? 0) + SONDE;
        const P = { x: M.x + n.x * ecart, y: M.y + n.y * ecart };
        const voisin = geos.find((v) => v.local.id !== id && Math.abs(v.altitude - z0) <= EPS_ETAGE && dansLocal(v, P.x, P.y)) ?? null;
        const terrain = voisin ? null : altitudeTerrainSite(m, P.x, P.y);
        const proposition: GenreParoi = voisin ? genreVoisin(id, voisin.local.id) : terrain && terrain.z > z0 + MARGE_TERRAIN ? "contre-terre" : "exterieure";
        const contour = h === null ? null : [{ x: a.x, y: a.y, z: z0 }, { x: b.x, y: b.y, z: z0 }, { x: b.x, y: b.y, z: z0 + h }, { x: a.x, y: a.y, z: z0 + h }];
        const az = nord === null ? null : azimutNormale(n, nord);
        pousser({
          cle: cleCote(id, a, b),
          local: id,
          zone,
          position: "verticale",
          proposition,
          motif: voisin ? "local-voisin" : proposition === "contre-terre" ? "terrain" : "aucun-voisin",
          contour,
          pied: [{ x: a.x, y: a.y, z: z0 }, { x: b.x, y: b.y, z: z0 }],
          aire: h === null ? null : Math.round(L * h * 1e9) / 1e9,
          normale: { x: n.x, y: n.y, z: 0 },
          azimut: az,
          secteur: az === null ? null : secteurAzimut(az),
          mur: mur?.id ?? null,
          localVoisin: voisin?.local.id ?? null,
          zoneVoisine: voisin ? zoneDe(voisin.local.id) : null,
          baies: mur && contour ? baiesDuCote(m, mur.id, a, b, z0, z0 + h!) : [],
        });
      }
    }
    // Sol et plafond : local au-dessous / au-dessus du centre de l'étiquette (point intérieur garanti).
    const c = g.mesure.centre!;
    const dessous = geos.filter((v) => v.altitude < z0 - EPS_ETAGE && dansLocal(v, c.x, c.y)).sort((u, v) => v.altitude - u.altitude)[0] ?? null;
    const terrainSol = dessous ? null : altitudeTerrainSite(m, c.x, c.y);
    const surface = g.mesure.surface;
    pousser({
      cle: cleHorizontale(id, "sol", z0, g.contour, dessous?.local.id ?? null),
      local: id,
      zone,
      position: "sol",
      proposition: dessous ? (genreVoisin(id, dessous.local.id) === "interieure" ? "plancher-intermediaire" : "adjacente") : terrainSol && terrainSol.z > z0 + MARGE_TERRAIN ? "contre-terre" : "plancher-bas",
      motif: dessous ? "local-dessous" : terrainSol && terrainSol.z > z0 + MARGE_TERRAIN ? "terrain" : "aucun-voisin",
      contour: [...g.contour].reverse(),
      pied: null,
      aire: surface,
      normale: { x: 0, y: 0, z: -1 },
      azimut: null,
      secteur: null,
      mur: null,
      localVoisin: dessous?.local.id ?? null,
      zoneVoisine: dessous ? zoneDe(dessous.local.id) : null,
      baies: [],
    });
    const dessus = h === null ? null : (geos.filter((v) => v.altitude > z0 + EPS_ETAGE && dansLocal(v, c.x, c.y)).sort((u, v) => u.altitude - v.altitude)[0] ?? null);
    pousser({
      cle: cleHorizontale(id, "plafond", z0 + (h ?? 0), g.contour, dessus?.local.id ?? null),
      local: id,
      zone,
      position: "plafond",
      proposition: dessus ? (genreVoisin(id, dessus.local.id) === "interieure" ? "plancher-intermediaire" : "adjacente") : "toiture",
      motif: dessus ? "local-dessus" : "aucun-voisin",
      contour: h === null ? null : g.contour.map((p) => ({ x: p.x, y: p.y, z: z0 + h })),
      pied: null,
      aire: h === null ? null : surface,
      normale: { x: 0, y: 0, z: 1 },
      azimut: null,
      secteur: null,
      mur: null,
      localVoisin: dessus?.local.id ?? null,
      zoneVoisine: dessus ? zoneDe(dessus.local.id) : null,
      baies: [],
    });
  }
  return parois;
}

/** Baies du mur projetées sur le côté [a, b] du local, entre z0 et z1 ; une baie qui déborde du côté n'est pas portée. */
function baiesDuCote(m: Modele, murId: Id, a: Vec3, b: Vec3, z0: number, z1: number): BaieParoi[] {
  const w = m.annotations?.murs?.[murId];
  if (!w?.baies?.length) return [];
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const ue = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const base = baseDesBaies(m, w).z;
  const r: BaieParoi[] = [];
  for (const baie of w.baies) {
    const s = segmentDeBaie(w, baie.distance, baie.largeur);
    if (!s || Math.abs(s.u.x * ue.y - s.u.y * ue.x) > EPS_PARALLELE) continue;
    const p0 = { x: s.a.x + s.u.x * s.s0, y: s.a.y + s.u.y * s.s0 };
    const p1 = { x: s.a.x + s.u.x * s.s1, y: s.a.y + s.u.y * s.s1 };
    // Le segment de la baie doit être sur ce côté (même droite, à l'épaisseur du mur près).
    const surDroite = (p: P2): number => Math.abs((p.x - a.x) * ue.y - (p.y - a.y) * ue.x);
    if (surDroite(p0) > w.epaisseur + 1e-6) continue;
    const t0 = (p0.x - a.x) * ue.x + (p0.y - a.y) * ue.y;
    const t1 = (p1.x - a.x) * ue.x + (p1.y - a.y) * ue.y;
    const [ta, tb] = t0 <= t1 ? [t0, t1] : [t1, t0];
    const za = base + baie.allege;
    const zb = za + baie.hauteur;
    if (ta < -1e-6 || tb > L + 1e-6 || za < z0 - 1e-6 || zb > z1 + 1e-6) continue;
    const q = (t: number, z: number): Vec3 => ({ x: a.x + ue.x * t, y: a.y + ue.y * t, z });
    r.push({ id: baie.id, genre: baie.genre, repere: baie.repere ?? null, contour: [q(ta, za), q(tb, za), q(tb, zb), q(ta, zb)], aire: Math.round((tb - ta) * baie.hauteur * 1e9) / 1e9 });
  }
  return r;
}

/** Confirme (ou rend à la proposition, `null`) le genre d'une paroi. */
export function confirmerParoi(d: DonneesZonesThermiques, cle: string, genre: GenreParoi | null): DonneesZonesThermiques {
  if (genre === null) {
    const { [cle]: _retiree, ...reste } = d.confirmations;
    return { ...d, confirmations: reste };
  }
  return { ...d, confirmations: { ...d.confirmations, [cle]: genre } };
}

/** Confirme d'un coup toutes les propositions des parois données (l'utilisateur les a relues). */
export function confirmerPropositions(d: DonneesZonesThermiques, parois: readonly Paroi[]): DonneesZonesThermiques {
  const confirmations = { ...d.confirmations };
  for (const p of parois) if (!confirmations[p.cle]) confirmations[p.cle] = p.proposition;
  return { ...d, confirmations };
}

/** Confirmations dont la paroi n'existe plus (elle a bougé) : à oublier, jamais reportées sur une autre paroi. */
export function confirmationsOrphelines(d: DonneesZonesThermiques, parois: readonly Paroi[]): string[] {
  const cles = new Set(parois.map((p) => p.cle));
  return Object.keys(d.confirmations).filter((k) => !cles.has(k));
}

/** Confirmations sans paroi d'un local ; `local` : `null` quand le local lui-même n'existe plus. */
export interface ConfirmationsSansParoi {
  readonly local: Id | null;
  readonly cles: readonly string[];
}

/**
 * Confirmations orphelines du dessin, par local (ordre du tableau, locaux supprimés à la fin). `parois` : celles de la
 * variante comptée. Une confirmation qui retrouve sa paroi dans la base ou dans une autre variante n'est pas orpheline.
 */
export function confirmationsSansParoi(m: Modele, d: DonneesZonesThermiques, parois: readonly Paroi[]): ConfirmationsSansParoi[] {
  let restantes = confirmationsOrphelines(d, parois);
  for (const v of variantesDuModele(m).length ? [null, ...variantesDuModele(m).map((x) => x.id)] : []) {
    if (restantes.length === 0) break;
    const cles = new Set(paroisDesLocaux(modeleDeVariante(m, v), d, { nord: null }).map((p) => p.cle));
    restantes = restantes.filter((k) => !cles.has(k));
  }
  const parLocal = new Map<Id | null, string[]>();
  for (const cle of restantes) {
    const id = cle.slice(0, cle.indexOf("|"));
    const local = m.annotations?.locaux?.[id] ? id : null;
    parLocal.set(local, [...(parLocal.get(local) ?? []), cle]);
  }
  return [...locauxTries(m).map((l) => l.id), null].flatMap((local) => (parLocal.has(local) ? [{ local, cles: parLocal.get(local)! }] : []));
}

/** Oublie les confirmations données ; les autres ne changent pas. */
export function oublierConfirmations(d: DonneesZonesThermiques, cles: readonly string[]): DonneesZonesThermiques {
  const oubliees = new Set(cles);
  return { ...d, confirmations: Object.fromEntries(Object.entries(d.confirmations).filter(([k]) => !oubliees.has(k))) };
}

// ———————————————————————————————————————————————————————————— Constructions

export interface CoucheConstruction {
  /** Nom de la couche, qui tient lieu de matière ; `null` = couche sans nom. */
  readonly matiere: string | null;
  readonly epaisseur: number;
  /** Conductivité saisie avec sa source ; `null` = non renseignée. */
  readonly conductivite: ConductiviteSaisie | null;
}

export interface Construction {
  readonly nom: string;
  /** Couches de l'extérieur vers l'intérieur du local. */
  readonly couches: readonly CoucheConstruction[];
  readonly epaisseur: number;
  readonly origine: "type" | "mur";
}

/**
 * Construction d'une paroi : couches du type du mur (s'il y est conforme), sinon du mur, ordonnées de l'extérieur vers
 * l'intérieur du local. `null` (non évaluée) : paroi sans mur, plancher, toiture.
 */
export function constructionDeParoi(m: Modele, d: DonneesZonesThermiques, p: Paroi): Construction | null {
  if (p.position !== "verticale" || !p.mur) return null;
  const w = m.annotations?.murs?.[p.mur];
  if (!w) return null;
  const type = w.type ? m.annotations?.typesMurs?.[w.type] : undefined;
  const conforme = type ? murConformeAuType(m, w) === true : false;
  const brutes = conforme ? type!.couches : couchesDuMur(w);
  // Couches de gauche à droite de l'axe : la normale sortante à gauche de l'axe met la gauche à l'extérieur.
  const s = w.axe;
  const u = { x: (s[1]?.x ?? 0) - (s[0]?.x ?? 0), y: (s[1]?.y ?? 0) - (s[0]?.y ?? 0) };
  const gaucheDehors = -u.y * p.normale.x + u.x * p.normale.y > 0;
  const ordonnees = gaucheDehors ? [...brutes] : [...brutes].reverse();
  const couches = ordonnees.map((c) => ({ matiere: c.nom, epaisseur: c.epaisseur, conductivite: c.nom ? (d.conductivites[cleMatiere(c.nom)] ?? null) : null }));
  return { nom: conforme ? type!.nom : `Mur ${w.id}`, couches, epaisseur: Math.round(couches.reduce((t, c) => t + c.epaisseur, 0) * 1e9) / 1e9, origine: conforme ? "type" : "mur" };
}

// ———————————————————————————————————————————————————————————— Limites des espaces pour l'IFC

export interface LimiteEspaceIfc {
  readonly local: Id;
  readonly paroi: string;
  /** Élément de construction (mur) ; `null` = limite virtuelle. */
  readonly mur: Id | null;
  readonly physique: "PHYSICAL" | "VIRTUAL";
  /** IfcInternalOrExternalEnum. */
  readonly position: "INTERNAL" | "EXTERNAL" | "EXTERNAL_EARTH" | "NOTDEFINED";
}

/** Limites (IfcRelSpaceBoundary) de chaque local d'après les parois retenues ; écrites dans l'IFC à l'étape suivante. */
export function limitesEspacesIfc(parois: readonly Paroi[]): LimiteEspaceIfc[] {
  const pos = (g: GenreParoi): LimiteEspaceIfc["position"] => (g === "interieure" || g === "adjacente" || g === "plancher-intermediaire" ? "INTERNAL" : g === "contre-terre" ? "EXTERNAL_EARTH" : g === "mitoyenne" ? "NOTDEFINED" : "EXTERNAL");
  return parois.map((p) => ({ local: p.local, paroi: p.cle, mur: p.mur, physique: p.mur ? "PHYSICAL" : "VIRTUAL", position: pos(p.genre) }));
}

// ———————————————————————————————————————————————————————————— Export gbXML

/** Type de surface gbXML d'une paroi retenue. */
export function typeSurfaceGbxml(p: Pick<Paroi, "genre" | "position">): string {
  switch (p.genre) {
    case "exterieure":
      return "ExteriorWall";
    case "contre-terre":
      return p.position === "verticale" ? "UndergroundWall" : p.position === "sol" ? "UndergroundSlab" : "UndergroundCeiling";
    case "toiture":
      return "Roof";
    case "plancher-bas":
      return "SlabOnGrade";
    case "plancher-intermediaire":
      return p.position === "verticale" ? "InteriorWall" : "InteriorFloor";
    case "interieure":
    case "adjacente":
      return p.position === "verticale" ? "InteriorWall" : p.position === "sol" ? "InteriorFloor" : "Ceiling";
    case "mitoyenne":
      // Paroi sur un bâtiment voisin : paroi intérieure à un seul espace (lue comme adiabatique), point 6 du README.
      return p.position === "verticale" ? "InteriorWall" : "InteriorFloor";
  }
}

const TYPE_OUVERTURE: Record<BaieParoi["genre"], string> = { fenetre: "OperableWindow", "porte-fenetre": "OperableWindow", porte: "NonSlidingDoor", ouverture: "Air" };

export interface OptionsGbxml {
  /** Niveaux à exporter (identifiants) ; absent = tous. */
  readonly niveaux?: readonly Id[];
  /** Nom du projet (bâtiment). */
  readonly nom?: string;
  /** Date d'émission, écrite en commentaire (AAAA-MM-JJ). */
  readonly date?: string;
  /** Surfaces habitables reprises de l'extension Surfaces réglementaires (pour la description des espaces). */
  readonly habitables?: SurfacesReglementaires;
  readonly nord?: number | null;
}

export type ErreurGbxml = "aucune-zone" | "aucun-local" | "non-confirmees" | "hauteur" | "local-perce" | "recouvrement-partiel";
export type ConstatGbxml = "point-de-base-absent" | "emplacement-absent" | "sans-construction" | "conductivite-non-renseignee" | "locaux-hors-zone" | "baies-non-portees";

export type ResultatGbxml =
  | {
      readonly ok: true;
      readonly contenu: string;
      readonly espaces: number;
      readonly surfaces: number;
      readonly ouvertures: number;
      readonly constructions: number;
      readonly zones: number;
      readonly constats: readonly { readonly cle: ConstatGbxml; readonly nombre: number }[];
    }
  | { readonly ok: false; readonly erreur: ErreurGbxml; readonly elements?: readonly string[] };

const echapper = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const nb = (v: number): string => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? "0" : String(r);
};
const idXml = (prefixe: string, id: string): string => `${prefixe}-${id.replace(/[^A-Za-z0-9_-]/g, "_")}`;
const polyLoop = (pts: readonly Vec3[], r: string): string => `${r}<PolyLoop>\n${pts.map((p) => `${r}  <CartesianPoint><Coordinate>${nb(p.x)}</Coordinate><Coordinate>${nb(p.y)}</Coordinate><Coordinate>${nb(p.z)}</Coordinate></CartesianPoint>`).join("\n")}\n${r}</PolyLoop>`;

/**
 * Écrit le gbXML (version 7.03) des locaux fermés des niveaux choisis. Refus : aucune zone ; aucun local ; une paroi non
 * confirmée (liste des clés) ; une hauteur non évaluée ; un sol percé (les surfaces gbXML n'ont pas de trou).
 */
export function ecrireGbxml(m: Modele, d: DonneesZonesThermiques, o: OptionsGbxml = {}): ResultatGbxml {
  const refus = controlerGbxml(m, d, o);
  if (refus.length) return { ok: false, ...refus[0]! };
  return ecrire(m, d, o, false);
}

export interface RefusGbxml {
  readonly erreur: ErreurGbxml;
  /** Locaux en cause (hauteur, local percé) ou clés des parois à confirmer. */
  readonly elements?: readonly string[];
}

const locauxExportes = (m: Modele, o: OptionsGbxml): LocalGeo[] => {
  const choisis = o.niveaux ? new Set(o.niveaux) : null;
  return geometrieLocaux(m).filter((g) => !choisis || (g.mesure.niveau !== null && choisis.has(g.mesure.niveau.id)));
};

/**
 * Tous les motifs qui empêchent l'export, dans l'ordre : aucune zone, aucun local, local percé, recouvrement partiel par
 * un autre étage, hauteur, parois à confirmer.
 */
export function controlerGbxml(m: Modele, d: DonneesZonesThermiques, o: OptionsGbxml = {}): RefusGbxml[] {
  if (Object.keys(d.zones).length === 0) return [{ erreur: "aucune-zone" }];
  const geos = locauxExportes(m, o);
  if (geos.length === 0) return [{ erreur: "aucun-local" }];
  const r: RefusGbxml[] = [];
  const ids = new Set(geos.map((g) => g.local.id));
  const perces = geos.filter((g) => g.trous.length > 0).map((g) => g.local.id);
  if (perces.length) r.push({ erreur: "local-perce", elements: perces });
  // Un sol ou un plafond recouvert en partie seulement par un local d'un autre étage (ou par plusieurs) devrait être
  // découpé : non pris en charge, refusé plutôt qu'exporté comme une surface partagée entière.
  const tous = geometrieLocaux(m);
  const partiels = geos
    .filter((g) => {
      const autres = tous.filter((v) => v.local.id !== g.local.id && Math.abs(v.altitude - g.altitude) > EPS_ETAGE && emprisesSeRecouvrent(g.contour, v.contour));
      for (const sens of [1, -1]) {
        const cote = autres.filter((v) => (v.altitude - g.altitude) * sens > 0);
        if (!cote.length) continue;
        const proche = Math.min(...cote.map((v) => Math.abs(v.altitude - g.altitude)));
        const etage = cote.filter((v) => Math.abs(Math.abs(v.altitude - g.altitude) - proche) <= EPS_ETAGE);
        if (etage.length > 1 || !memeEmprise(g.contour, etage[0]!.contour)) return true;
      }
      return false;
    })
    .map((g) => g.local.id);
  if (partiels.length) r.push({ erreur: "recouvrement-partiel", elements: partiels });
  const sansHauteur = geos.filter((g) => g.mesure.hauteur === null).map((g) => g.local.id);
  if (sansHauteur.length) r.push({ erreur: "hauteur", elements: sansHauteur });
  const nonConfirmees = paroisDesLocaux(m, d, o.nord !== undefined ? { nord: o.nord } : {}).filter((p) => ids.has(p.local) && p.confirmation === null).map((p) => p.cle);
  if (nonConfirmees.length) r.push({ erreur: "non-confirmees", elements: nonConfirmees });
  return r;
}

export interface ApercuGbxml {
  readonly espaces: number;
  readonly zones: number;
  readonly horsZone: number;
  readonly surfaces: number;
  readonly ouvertures: number;
  readonly constructions: number;
  readonly constats: readonly { readonly cle: ConstatGbxml; readonly nombre: number }[];
  readonly refus: readonly RefusGbxml[];
}

/**
 * Aperçu de l'export (boîte de dialogue) : ce que le fichier contiendra une fois les parois confirmées comme elles sont
 * retenues, et les refus qui l'empêchent encore. Rien n'est écrit dans la Planche.
 */
export function apercuGbxml(m: Modele, d: DonneesZonesThermiques, o: OptionsGbxml = {}): ApercuGbxml | null {
  const refus = controlerGbxml(m, d, o);
  if (refus[0]?.erreur === "aucune-zone" || refus[0]?.erreur === "aucun-local") return null;
  const r = ecrire(m, confirmerPropositions(d, paroisDesLocaux(m, d, o.nord !== undefined ? { nord: o.nord } : {})), o, true);
  if (!r.ok) return null;
  const horsZone = r.constats.find((c) => c.cle === "locaux-hors-zone")?.nombre ?? 0;
  return { espaces: r.espaces, zones: r.zones, horsZone, surfaces: r.surfaces, ouvertures: r.ouvertures, constructions: r.constructions, constats: r.constats, refus };
}

function ecrire(m: Modele, d: DonneesZonesThermiques, o: OptionsGbxml, apercu: boolean): ResultatGbxml {
  m = modeleCompte(m);
  const geos = locauxExportes(m, o).filter((g) => !apercu || (g.trous.length === 0 && g.mesure.hauteur !== null));
  const ids = new Set(geos.map((g) => g.local.id));
  const parois = paroisDesLocaux(m, d, o.nord !== undefined ? { nord: o.nord } : {}).filter((p) => ids.has(p.local) && p.contour !== null);

  const constats = new Map<ConstatGbxml, number>();
  const constater = (c: ConstatGbxml, n = 1): void => void constats.set(c, (constats.get(c) ?? 0) + n);
  const pb = m.annotations?.reglages?.pointDeBase;
  const em = m.annotations?.reglages?.emplacement;
  if (!pb) constater("point-de-base-absent");
  if (!em) constater("emplacement-absent");
  const horsZone = geos.filter((g) => !zoneDuLocal(d, g.local.id)).length;
  if (horsZone) constater("locaux-hors-zone", horsZone);

  // Constructions, couches et matières, partagées.
  const constructions = new Map<string, { id: string; c: Construction; couches: string[] }>();
  const matieres = new Map<string, { id: string; c: CoucheConstruction }>();
  const couchesXml = new Map<string, { id: string; matiere: string }>();
  const constructionId = (c: Construction): string => {
    const cle = JSON.stringify([c.nom, c.couches.map((x) => [x.matiere, x.epaisseur])]);
    const deja = constructions.get(cle);
    if (deja) return deja.id;
    const couches = c.couches.map((x) => {
      const cm = JSON.stringify([x.matiere, x.epaisseur]);
      let mat = matieres.get(cm);
      if (!mat) {
        mat = { id: `materiau-${matieres.size + 1}`, c: x };
        matieres.set(cm, mat);
        if (!x.conductivite) constater("conductivite-non-renseignee");
      }
      let couche = couchesXml.get(mat.id);
      if (!couche) {
        couche = { id: `couche-${couchesXml.size + 1}`, matiere: mat.id };
        couchesXml.set(mat.id, couche);
      }
      return couche.id;
    });
    const id = `construction-${constructions.size + 1}`;
    constructions.set(cle, { id, c, couches });
    return id;
  };

  const niveauxExportes = niveauxTries(m).filter((n) => geos.some((g) => g.mesure.niveau?.id === n.id));
  const espaceId = (l: Id): string => idXml("espace", l);
  const surfaces: string[] = [];
  let ouvertures = 0;
  let k = 0;
  for (const p of parois) {
    const voisinExporte = p.localVoisin !== null && ids.has(p.localVoisin);
    const partagee = voisinExporte && (p.genre === "interieure" || p.genre === "adjacente" || p.genre === "plancher-intermediaire");
    // Une paroi partagée n'est écrite qu'une fois : par le sol du local du dessus, ou par le local de plus petit identifiant.
    if (partagee && (p.position === "plafond" || (p.position === "verticale" && p.local > p.localVoisin!))) continue;
    const c = constructionDeParoi(m, d, p);
    if (!c) constater("sans-construction");
    k++;
    const adj = [p.local, ...(partagee ? [p.localVoisin!] : [])].map((l) => `      <AdjacentSpaceId spaceIdRef="${espaceId(l)}"/>`).join("\n");
    const ops = p.baies.map((b) => {
      ouvertures++;
      return `      <Opening id="${idXml("ouverture", `${p.local}-${b.id}-${k}`)}" openingType="${TYPE_OUVERTURE[b.genre]}">\n        <PlanarGeometry>\n${polyLoop(b.contour, "          ")}\n        </PlanarGeometry>\n        <Name>${echapper(b.repere ?? b.id)}</Name>\n      </Opening>`;
    });
    const genreLocal = m.annotations?.locaux?.[p.local];
    surfaces.push(
      `    <Surface id="surface-${k}" surfaceType="${typeSurfaceGbxml(p)}"${c ? ` constructionIdRef="${constructionId(c)}"` : ""}>\n      <Name>${echapper(`${genreLocal?.numero ?? p.local} ${p.position === "verticale" ? `paroi ${p.secteur ?? ""}`.trim() : p.position}`)}</Name>\n${adj}\n      <PlanarGeometry>\n${polyLoop(p.contour!, "        ")}\n      </PlanarGeometry>\n${ops.length ? `${ops.join("\n")}\n` : ""}    </Surface>`,
    );
  }
  // Baies des murs qui bordent les locaux exportés, mais portées par aucune paroi (elles débordent d'un côté de local) :
  // comptées, jamais ignorées en silence.
  const portees = new Set(parois.flatMap((p) => p.baies.map((b) => b.id)));
  const mursBordants = new Set(parois.map((p) => p.mur).filter((x): x is Id => x !== null));
  const nonPortees = [...mursBordants].reduce((s, w) => s + (m.annotations?.murs?.[w]?.baies ?? []).filter((b) => !portees.has(b.id)).length, 0);
  if (nonPortees) constater("baies-non-portees", nonPortees);

  const zonesUtiles = zonesTriees(d).filter((z) => z.locaux.some((l) => ids.has(l)));
  const r: string[] = [];
  r.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  r.push(`<!-- Fadi Planche, zones thermiques (F17 lot 7)${o.date ? `, ${echapper(o.date)}` : ""}. Coordonnées du dessin en mètres, origine au point de base du projet${pb ? ` (E ${nb(pb.e)}, N ${nb(pb.n)}, ${echapper(pb.systeme)}, nord du quadrillage ${nb(pb.rotation)} deg)` : " (non déclaré)"}. Conductivités : seulement celles saisies avec leur source. -->`);
  r.push(`<gbXML xmlns="http://www.gbxml.org/schema" version="7.03" temperatureUnit="C" lengthUnit="Meters" areaUnit="SquareMeters" volumeUnit="CubicMeters" useSIUnitsForResults="true">`);
  r.push(`  <Campus id="campus">`);
  if (em) r.push(`    <Location>\n      <Latitude>${nb(em.latitude)}</Latitude>\n      <Longitude>${nb(em.longitude)}</Longitude>${em.altitude !== undefined ? `\n      <Elevation>${nb(em.altitude)}</Elevation>` : ""}\n      <CADModelAzimuth>${nb(em.nord)}</CADModelAzimuth>${em.lieu ? `\n      <Name>${echapper(em.lieu)}</Name>` : ""}\n    </Location>`);
  const aireBatiment = somme(geos.map((g) => g.mesure.surface)) ?? 0;
  r.push(`    <Building id="batiment" buildingType="Unknown">\n      <Name>${echapper(o.nom?.trim() || "Planche")}</Name>\n      <Area>${nb(aireBatiment)}</Area>`);
  for (const n of niveauxExportes) r.push(`      <BuildingStorey id="${idXml("niveau", n.id)}">\n        <Name>${echapper(n.nom)}</Name>\n        <Level>${nb(n.altitude)}</Level>\n      </BuildingStorey>`);
  for (const g of geos) {
    const z = zoneDuLocal(d, g.local.id);
    const shab = o.habitables?.get(g.local.id);
    r.push(
      `      <Space id="${espaceId(g.local.id)}"${z ? ` zoneIdRef="${idXml("zone", z.id)}"` : ""}${g.mesure.niveau ? ` buildingStoreyIdRef="${idXml("niveau", g.mesure.niveau.id)}"` : ""}>\n        <Name>${echapper(`${g.local.numero} ${g.local.nom}`)}</Name>${g.local.usage || shab != null ? `\n        <Description>${echapper([g.local.usage ? `Usage : ${g.local.usage}` : "", shab != null ? `Surface habitable (Surfaces réglementaires) : ${nb(shab)} m2` : ""].filter(Boolean).join(" ; "))}</Description>` : ""}\n        <Area>${nb(g.mesure.surface!)}</Area>\n        <Volume>${nb(g.mesure.volume!)}</Volume>\n      </Space>`,
    );
  }
  r.push(`    </Building>`);
  r.push(...surfaces);
  r.push(`  </Campus>`);
  for (const { id, c, couches } of constructions.values()) r.push(`  <Construction id="${id}">\n${couches.map((l) => `    <LayerId layerIdRef="${l}"/>`).join("\n")}\n    <Name>${echapper(c.nom)}</Name>\n  </Construction>`);
  for (const { id, matiere } of couchesXml.values()) r.push(`  <Layer id="${id}">\n    <MaterialId materialIdRef="${matiere}"/>\n  </Layer>`);
  for (const { id, c } of matieres.values()) r.push(`  <Material id="${id}">\n    <Name>${echapper(c.matiere ?? "Couche sans nom")}</Name>\n    <Thickness unit="Meters">${nb(c.epaisseur)}</Thickness>${c.conductivite ? `\n    <Conductivity unit="WPerMeterK">${nb(c.conductivite.valeur)}</Conductivity>` : ""}\n  </Material>`);
  for (const z of zonesUtiles) r.push(`  <Zone id="${idXml("zone", z.id)}">\n    <Name>${echapper(z.nom)}</Name>\n  </Zone>`);
  r.push(`</gbXML>`);
  return {
    ok: true,
    contenu: `${r.join("\n")}\n`,
    espaces: geos.length,
    surfaces: surfaces.length,
    ouvertures,
    constructions: constructions.size,
    zones: zonesUtiles.length,
    constats: [...constats.entries()].map(([cle, nombre]) => ({ cle, nombre })),
  };
}

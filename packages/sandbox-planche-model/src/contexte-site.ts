/**
 * Contexte du site depuis l'emplacement (F09.9 : voirie, puis bâti ; plan visé le 21.12.2026, bâti le 22.12.2026).
 * Pur : ni React, ni DOM, ni réseau.
 *
 * Les axes de voirie d'une couche GeoData publiée sont lus autour de l'Emplacement (rectangle centré, côté saisi), en
 * WGS 84, puis passent dans le repère du dessin par la conversion **explicite** de `terrain-site` (`versDessin` : plan
 * tangent à l'Emplacement, nord vrai). Ils sont posés au sol (z = 0, ponts à part : GEO-034) comme des arêtes, sans face : un axe n'a aucune
 * largeur supposée, une boucle d'axes ne devient pas une surface.
 *
 * Bâti : lu seulement depuis une couche de polygones publiée **et qualifiée** dans GeoData qui expose la balise OSM
 * `building`, choisie à côté de la voirie ; un objet sans `building` (ou `building=no`) n'est pas un bâtiment : il est
 * écarté, jamais posé (une commune ou une parcelle qualifiée ne devient pas un bâtiment). Chaque emprise (anneaux des Polygon / MultiPolygon) est posée au sol en arêtes. Sa hauteur vient du seul attribut OSM
 * `height` écrit en mètres (« 12 », « 12.5 », « 12 m ») ; tout autre écrit (pieds, virgule, plage, liste) ou son absence
 * la laisse « non évaluée ». `building:levels` est relu comme un nombre de niveaux, jamais converti en mètres (aucune
 * hauteur d'étage supposée). Une hauteur évaluée ajoute le contour haut et les arêtes verticales, sans face. Sans couche
 * bâtie choisie, le bâti reste « non évalué (non lu par cette commande) ». Le chargement par fichier (extension Contexte)
 * n'est pas touché.
 */
import type { Emplacement } from "./emplacement.js";
import { type Id, type Modele, contexte, ajouterSegments, definirDonneesOccurrence, effacerEntites, grouperVide, verrouillerOccurrences } from "./geometrie-libre.js";
import { projectionAxes, type ZoneAxes } from "./axes-terrain.js";
export type { ZoneAxes } from "./axes-terrain.js";
import { terrainSiteDe, trianglesDuTerrain, depuisDessin, versDessin } from "./terrain-site.js";
import type { Vec3 } from "./vecteur.js";

/** Clé des données posées sur le groupe du contexte (`occurrence.donnees`). */
export const CLE_CONTEXTE_SITE = "contexte-site";

/**
 * Côté maximal de l'emprise, en m, et étendue maximale de son emprise WGS 84 en degrés (celle de la route GeoData) :
 * écarts déclarés, tenue de la lecture, pas des règles métier. Selon la latitude et le nord, un côté admis peut donner
 * une emprise trop étendue en degrés : elle est alors refusée ici, avant toute lecture.
 */
export const COTE_MAX_CONTEXTE_SITE = 1000;
export const ETENDUE_MAX_DEGRES_CONTEXTE_SITE = 0.02;

/** Côté saisi admis (fini, positif, au plus `COTE_MAX_CONTEXTE_SITE`). */
export const coteContexteValide = (cote: number): boolean => Number.isFinite(cote) && cote > 0 && cote <= COTE_MAX_CONTEXTE_SITE;

/** Emprise WGS 84 [ouest, sud, est, nord]. */
export type EmpriseWgs84 = readonly [number, number, number, number];

/** Objet relu de GeoData (géométrie GeoJSON en WGS 84). */
export interface ObjetContexteLu {
  readonly code: string;
  readonly nom: string | null;
  readonly geometrie: unknown;
  /** Propriétés exposées par la couche, telles que la source les écrit (absentes : aucune). */
  readonly proprietes?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Référence de la fiche de connecteur d'une source lue à la demande (règle GeoData du 22.12.2026) : clé, empreintes de la
 * fiche en vigueur à la lecture des zones servies, mention à afficher (« contenu …, non vérifié »). Gardée telle quelle
 * sur le groupe posé : si la fiche change ensuite, l'import garde l'ancienne empreinte.
 */
export interface ReferenceFicheConnecteur {
  readonly cle: string;
  readonly empreintes: readonly string[];
  readonly mention: string;
}

/** Réponse relue de la lecture GeoData des objets d'une emprise. */
export interface ContexteLu {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  readonly source: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  /** Source lue à la demande : référence de sa fiche de connecteur (absente pour une version importée). */
  readonly ficheConnecteur?: ReferenceFicheConnecteur;
  readonly emprise: EmpriseWgs84;
  readonly objets: readonly ObjetContexteLu[];
}

/** Provenance gardée sur le groupe posé. */
export interface InfoContexteSite {
  readonly relief?: { readonly repere?: Pick<Emplacement,"latitude"|"longitude"|"nord">; readonly zone: ZoneAxes; readonly occurrence: Id; readonly charge: string;
    readonly versions: readonly string[]; readonly lacunes: number; readonly leve?: string };
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  readonly source: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly ficheConnecteur?: ReferenceFicheConnecteur;
  readonly emprise: EmpriseWgs84;
  /** Côté du rectangle demandé autour de l'Emplacement, en m. */
  readonly cote: number;
  /** Axes posés (objets linéaires lus). */
  readonly axes: number;
  /** Objets lus qui ne sont pas des lignes : comptés, jamais posés. */
  readonly ignores: number;
  /** Ponts lus parmi les voies, avec leur hauteur libre connue ou non évaluée ; absent d'un contexte posé avant cette lecture. */
  readonly ponts?: PontsLus;
  /** Tracés posés (repère du groupe, `x1, y1, z1, x2, y2, z2`) des voies : redessinent une copie sans le bâti masqué. */
  readonly traces?: readonly (readonly number[])[];
  /** Copie propre à une variante, sans le bâti qui coupe le site (GEO-007) ; absent : le contexte lu, entier. */
  readonly masquage?: MasquageBati;
  /** Largeur des voies : jamais supposée. */
  readonly largeur: "non-evaluee";
  /** Bâti : non lu (aucune couche bâtie choisie), ou lu depuis une couche qualifiée. */
  readonly bati: BatiNonLu | BatiLu;
  /** Jeu de contexte GeoData d'où viennent bornage et couches (T12-6) ; absent pour un côté libre. */
  readonly origine?: OrigineJeuContexte;
}

/** Jeu de contexte lu par la Planche : révision posée et origine du rôle de chaque couche. */
export interface OrigineJeuContexte {
  readonly type: "jeu";
  readonly jeuId: string;
  readonly revision: number;
  readonly nom: string | null;
  readonly roles: { readonly voirie: RoleCouche; readonly bati: RoleCouche | null };
}

export interface BatiNonLu { readonly etat: "non-evalue"; readonly motif: "non-lu" }

/** Hauteur d'un bâtiment : depuis `height` en mètres seulement, sinon non évaluée (motif et écrit de la source gardés). */
export type HauteurBati =
  | { readonly etat: "evaluee"; readonly metres: number; readonly propriete: "height"; readonly ecrit: string }
  | { readonly etat: "non-evaluee"; readonly motif: "absente" | "illisible"; readonly ecrit: string | null };

/** Niveaux d'un bâtiment : `building:levels` entier, jamais converti en hauteur. */
export type NiveauxBati =
  | { readonly etat: "lus"; readonly nombre: number; readonly ecrit: string }
  | { readonly etat: "non-evalues"; readonly motif: "absents" | "illisibles"; readonly ecrit: string | null };

export interface BatimentContexte {
  readonly code: string;
  readonly hauteur: HauteurBati;
  readonly niveaux: NiveauxBati;
  /**
   * X-360 : anneaux de l'emprise au sol, repère du dessin (x, y en m), pour monter le volume dans la scène publiée.
   * Absents : contexte posé avant X-360 (le recharger pour obtenir les volumes).
   */
  readonly anneaux?: readonly (readonly { readonly x: number; readonly y: number }[])[];
}

/** Bâtiments du contexte masqués dans une variante : la copie qui les omet désigne le groupe entier, jamais modifié. */
export interface MasquageBati {
  /** Groupe du contexte entier (occurrence de la racine), masqué par la variante. */
  readonly source: Id;
  /** Codes des bâtiments omis. */
  readonly codes: readonly string[];
}

/** Hauteur libre sous un pont, en mètres, relevée au-dessus de la voie franchie ; sinon non évaluée, avec son motif. */
export type HauteurPont =
  | { readonly etat: "evaluee"; readonly metres: number; readonly propriete: "maxheight:physical"; readonly ecrit: string; readonly voie: string }
  | { readonly etat: "non-evaluee"; readonly motif: "absente" | "illisible" | "ambigue" };
export interface PontContexte { readonly code: string; readonly hauteur: HauteurPont }
/** `non-evalue` : aucune voie lue ne dit si elle est un pont (couche qui n'expose pas `bridge`, zone lue avant). */
export type PontsLus =
  | { readonly etat: "non-evalue" }
  | { readonly etat: "evalue"; readonly ponts: readonly PontContexte[]; /** Voies qui ne disent pas si elles sont un pont. */ readonly voiesMuettes: number };

export interface BatiLu {
  readonly etat: "evalue";
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  readonly source: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly ficheConnecteur?: ReferenceFicheConnecteur;
  /** Emprises posées (objets surfaciques lus). */
  readonly emprises: number;
  /** Objets lus qui ne sont pas des polygones : comptés, jamais posés. */
  readonly ignores: number;
  readonly hauteursEvaluees: number;
  readonly batiments: readonly BatimentContexte[];
}

const ecritDe = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : null);

/** Mètres écrits par la source : nombre décimal à point, unité absente ou « m » ; tout autre écrit : `null`. */
function metresEcrits(v: unknown): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:m)?\s*$/.exec(ecritDe(v) ?? "");
  const metres = m ? Number(m[1]) : Number.NaN;
  return Number.isFinite(metres) && metres > 0 ? metres : null;
}

/** Hauteur lue de l'attribut OSM `height` : nombre décimal à point, unité absente ou « m ». Pur, testé. */
export function hauteurBati(proprietes: ObjetContexteLu["proprietes"]): HauteurBati {
  const ecrit = ecritDe(proprietes?.["height"]);
  if (ecrit === null) return { etat: "non-evaluee", motif: "absente", ecrit: null };
  const metres = metresEcrits(ecrit);
  return metres !== null ? { etat: "evaluee", metres, propriete: "height", ecrit } : { etat: "non-evaluee", motif: "illisible", ecrit };
}

/** Nombre de niveaux lu de l'attribut OSM `building:levels` (entier positif ou nul). Pur, testé. */
export function niveauxBati(proprietes: ObjetContexteLu["proprietes"]): NiveauxBati {
  const ecrit = ecritDe(proprietes?.["building:levels"]);
  if (ecrit === null) return { etat: "non-evalues", motif: "absents", ecrit: null };
  return /^\s*\d{1,3}\s*$/.test(ecrit) ? { etat: "lus", nombre: Number(ecrit), ecrit } : { etat: "non-evalues", motif: "illisibles", ecrit };
}

/**
 * Emprise WGS 84 du carré de côté `cote` (m) centré sur l'Emplacement, axes du dessin : la plus petite emprise qui
 * contient ses quatre coins (le dessin peut être tourné du nord). `null` si le côté est invalide ou si l'emprise dépasse
 * `ETENDUE_MAX_DEGRES_CONTEXTE_SITE` en longitude ou en latitude.
 */
export function empriseAutour(e: Emplacement, cote: number): EmpriseWgs84 | null {
  if (!coteContexteValide(cote)) return null;
  const d = cote / 2;
  const coins = [[-d, -d], [d, -d], [d, d], [-d, d]].map(([x, y]) => depuisDessin(e, x!, y!));
  const lons = coins.map((c) => c[0]);
  const lats = coins.map((c) => c[1]);
  const b: EmpriseWgs84 = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  return b[2] - b[0] > ETENDUE_MAX_DEGRES_CONTEXTE_SITE || b[3] - b[1] > ETENDUE_MAX_DEGRES_CONTEXTE_SITE ? null : b;
}

const position = (v: unknown): readonly [number, number] | null =>
  Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "number" && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [v[0], v[1]] : null;

/** Lignes d'une géométrie GeoJSON : LineString et MultiLineString seulement ; sinon `null`. */
function lignesDe(g: unknown): (readonly (readonly [number, number])[])[] | null {
  const r = (typeof g === "object" && g !== null ? g : {}) as { type?: unknown; coordinates?: unknown };
  const ligne = (c: unknown) => (Array.isArray(c) ? c.map(position) : []);
  const valide = (l: (readonly [number, number] | null)[]): l is (readonly [number, number])[] => l.length >= 2 && l.every((p) => p !== null);
  if (r.type === "LineString") { const l = ligne(r.coordinates); return valide(l) ? [l] : null; }
  if (r.type === "MultiLineString" && Array.isArray(r.coordinates)) {
    const ls = r.coordinates.map(ligne);
    return ls.length > 0 && ls.every(valide) ? (ls as (readonly [number, number])[][]) : null;
  }
  return null;
}

/** Longueur en deçà de laquelle deux sommets du dessin sont confondus (m) : tolérance numérique, pas une règle métier. */
const CONFONDUS = 1e-6;
const distincts = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > CONFONDUS;

/**
/**
 * Origine du rôle d'une couche (T12-6) : `declare`, la couche se déclare voirie ou bâti et chaque objet doit porter sa
 * balise (`highway`, `building`) ; `choisi`, la couche ne déclare rien et l'utilisateur lui a donné ce rôle parmi ceux
 * que sa géométrie permet : la balise n'est plus exigée objet par objet, la géométrie l'est toujours. La hauteur reste
 * lue du seul attribut `height`.
 */
export type RoleCouche = "declare" | "choisi";

/** Balise OSM `highway` présente : l'objet se déclare voie. Pur, testé. */
export function estVoie(proprietes: ObjetContexteLu["proprietes"]): boolean {
  const h = proprietes?.["highway"];
  return typeof h === "string" && h.trim() !== "";
}

/** Une voie dit si elle est un pont : balise `bridge`, ou `pont` posé par la lecture à l'emprise ; sinon `null`. */
export function estPont(proprietes: ObjetContexteLu["proprietes"]): boolean | null {
  const b = proprietes?.["bridge"];
  if (typeof b === "string" && b.trim() !== "") return b.trim() !== "no";
  return proprietes?.["pont"] === "oui" ? true : proprietes?.["pont"] === "non" ? false : null;
}

const enTunnel = (proprietes: ObjetContexteLu["proprietes"]): boolean => {
  const v = proprietes?.["tunnel"];
  return typeof v === "string" && v.trim() !== "" && v.trim() !== "no";
};

/** Les deux segments se croisent franchement en plan (un bout commun ou un simple contact ne compte pas). */
function croise([a, b]: readonly [Vec3, Vec3], [c, d]: readonly [Vec3, Vec3]): boolean {
  const cote = (p: Vec3, q: Vec3, r: Vec3) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return cote(a, b, c) * cote(a, b, d) < 0 && cote(c, d, a) * cote(c, d, b) < 0;
}

interface VoieLue { readonly code: string; readonly proprietes: ObjetContexteLu["proprietes"]; readonly segments: readonly (readonly [Vec3, Vec3])[]; readonly pont: boolean | null }

/**
 * Hauteur d'un pont. OpenStreetMap ne la donne pas sur le pont : `height` y désigne la hauteur de l'ouvrage, `layer` un
 * ordre de superposition, et `maxheight` une limite de circulation. Seule la hauteur libre relevée sous l'ouvrage,
 * `maxheight:physical` en mètres, portée par la voie **franchie**, dit où il se tient au-dessus d'elle. Une voie qui passe
 * sous plusieurs ponts, ou deux relevés différents, ne désignent aucun pont : non évaluée.
 */
function hauteurPont(pont: VoieLue, voies: readonly VoieLue[]): HauteurPont {
  const sous = (p: VoieLue, v: VoieLue) => p.segments.some((s) => v.segments.some((t) => croise(s, t)));
  const releves = voies.filter((v) => v.pont !== true && !enTunnel(v.proprietes) && ecritDe(v.proprietes?.["maxheight:physical"]) !== null && sous(pont, v));
  if (releves.length === 0) return { etat: "non-evaluee", motif: "absente" };
  if (releves.some((v) => voies.some((p) => p !== pont && p.pont === true && sous(p, v)))) return { etat: "non-evaluee", motif: "ambigue" };
  const lus = releves.map((v) => ({ voie: v.code, ecrit: ecritDe(v.proprietes!["maxheight:physical"])!, metres: metresEcrits(v.proprietes!["maxheight:physical"]) }));
  if (lus.some((l) => l.metres === null)) return { etat: "non-evaluee", motif: "illisible" };
  if (lus.some((l) => l.metres !== lus[0]!.metres)) return { etat: "non-evaluee", motif: "ambigue" };
  return { etat: "evaluee", metres: lus[0]!.metres!, propriete: "maxheight:physical", ecrit: lus[0]!.ecrit, voie: lus[0]!.voie };
}

/** Tirets d'un pont sans hauteur connue, en m : dessin seulement, aucune mesure de l'ouvrage. */
const TIRET = 1.5;
const BLANC = 1;
function tirets([a, b]: readonly [Vec3, Vec3]): [Vec3, Vec3][] {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.round((l + BLANC) / (TIRET + BLANC)));
  // Le premier et le dernier tiret touchent les bouts du segment.
  const plein = l / (n + ((n - 1) * BLANC) / TIRET), pas = n > 1 ? (l - plein) / (n - 1) : 0;
  const point = (d: number): Vec3 => ({ x: a.x + ((b.x - a.x) * d) / l, y: a.y + ((b.y - a.y) * d) / l, z: a.z });
  return Array.from({ length: n }, (_, i) => [point(i * pas), i === n - 1 ? b : point(i * pas + plein)]);
}

/**
 * Segments (repère du dessin) des axes lus. Chaque sommet passe par `versDessin` ; un objet qui ne se déclare pas voie
 * (`highway`), qui n'est pas une ligne (ou une ligne illisible, ou dégénérée : tous ses sommets confondus) est compté dans
 * `ignores`, jamais converti ni deviné. Un segment de longueur nulle n'est pas posé.
 *
 * Une voie est posée au sol. Un pont dont la hauteur libre est connue est posé à cette hauteur au-dessus de la voie
 * franchie, avec un montant à chaque bout ; sans elle, il est tracé en tirets, à plat (GEO-034).
 */
export function axesDuContexte(e: Emplacement, objets: readonly ObjetContexteLu[], role: RoleCouche = "declare"):
  { readonly segments: readonly (readonly [Vec3, Vec3])[]; readonly axes: number; readonly ignores: number; readonly ponts: PontsLus } {
  const voies: VoieLue[] = [];
  let ignores = 0;
  for (const o of objets) {
    const lignes = role === "choisi" || estVoie(o.proprietes) ? lignesDe(o.geometrie) : null;
    const propres: [Vec3, Vec3][] = [];
    for (const l of lignes ?? []) {
      const p = l.map(([lon, lat]): Vec3 => ({ ...versDessin(e, lon, lat), z: 0 }));
      for (let i = 0; i + 1 < p.length; i++) if (distincts(p[i]!, p[i + 1]!)) propres.push([p[i]!, p[i + 1]!]);
    }
    if (propres.length === 0) { ignores++; continue; }
    voies.push({ code: o.code, proprietes: o.proprietes, segments: propres, pont: estPont(o.proprietes) });
  }
  const segments: (readonly [Vec3, Vec3])[] = [];
  const ponts: PontContexte[] = [];
  for (const v of voies) {
    if (v.pont !== true) { segments.push(...v.segments); continue; }
    const hauteur = hauteurPont(v, voies);
    ponts.push({ code: v.code, hauteur });
    if (hauteur.etat !== "evaluee") { segments.push(...v.segments.flatMap(tirets)); continue; }
    const haut = (p: Vec3): Vec3 => ({ ...p, z: hauteur.metres });
    const debut = v.segments[0]![0], fin = v.segments[v.segments.length - 1]![1];
    segments.push(...v.segments.map(([a, b]) => [haut(a), haut(b)] as const), [debut, haut(debut)]);
    if (distincts(debut, fin)) segments.push([fin, haut(fin)]);
  }
  const muettes = voies.filter((v) => v.pont === null).length;
  return { segments, axes: voies.length, ignores, ponts: voies.length > 0 && muettes < voies.length ? { etat: "evalue", ponts, voiesMuettes: muettes } : { etat: "non-evalue" } };
}

/** Anneaux d'une géométrie GeoJSON : Polygon et MultiPolygon seulement, anneaux fermés d'au moins trois sommets ; sinon `null`. */
function anneauxDe(g: unknown): (readonly (readonly [number, number])[])[] | null {
  const r = (typeof g === "object" && g !== null ? g : {}) as { type?: unknown; coordinates?: unknown };
  const anneau = (c: unknown) => (Array.isArray(c) ? c.map(position) : []);
  const ferme = (a: (readonly [number, number] | null)[]): a is (readonly [number, number])[] =>
    a.length >= 4 && a.every((p) => p !== null) && a[0]![0] === a[a.length - 1]![0] && a[0]![1] === a[a.length - 1]![1];
  const polygone = (c: unknown) => {
    if (!Array.isArray(c) || c.length === 0) return null;
    const as = c.map(anneau);
    return as.every(ferme) ? (as as (readonly [number, number])[][]) : null;
  };
  if (r.type === "Polygon") return polygone(r.coordinates);
  if (r.type === "MultiPolygon" && Array.isArray(r.coordinates) && r.coordinates.length > 0) {
    const ps = r.coordinates.map(polygone);
    return ps.every((p) => p !== null) ? ps.flat() : null;
  }
  return null;
}

/**
 * Balise OSM `building` (texte) présente et différente de `no` : l'objet se déclare bâtiment. Toute autre valeur est
 * reprise telle quelle (`roof`, `ruins`… sont des emprises bâties déclarées par la source ; écart déclaré). Pur, testé.
 */
export function estBatiment(proprietes: ObjetContexteLu["proprietes"]): boolean {
  const b = proprietes?.["building"];
  return typeof b === "string" && b.trim() !== "" && b.trim() !== "no";
}

/** Anneau du dessin sans sommet répété, s'il garde trois sommets distincts et une aire non nulle ; sinon `null`. */
function anneauPropre(a: readonly Vec3[]): readonly Vec3[] | null {
  const p: Vec3[] = [];
  for (const s of a) if (p.length === 0 || distincts(p[p.length - 1]!, s)) p.push(s);
  while (p.length > 1 && !distincts(p[0]!, p[p.length - 1]!)) p.pop();
  if (p.length < 3) return null;
  let aire = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i]!, r = p[(i + 1) % p.length]!; aire += q.x * r.y - r.x * q.y; }
  return Math.abs(aire) / 2 > CONFONDUS * CONFONDUS ? p : null;
}

/** Arêtes d'un bâtiment : contour au sol de chaque anneau, et volume filaire si la hauteur est évaluée. */
export function aretesBatiment(anneaux: readonly (readonly { readonly x: number; readonly y: number }[])[], hauteur: HauteurBati): [Vec3, Vec3][] {
  const segments: [Vec3, Vec3][] = [];
  for (const anneau of anneaux) {
    const bas = anneau.map(({ x, y }): Vec3 => ({ x, y, z: 0 }));
    for (let i = 0; i < bas.length; i++) segments.push([bas[i]!, bas[(i + 1) % bas.length]!]);
    if (hauteur.etat !== "evaluee") continue;
    const haut = bas.map((p): Vec3 => ({ ...p, z: hauteur.metres }));
    for (let i = 0; i < haut.length; i++) segments.push([haut[i]!, haut[(i + 1) % haut.length]!], [bas[i]!, haut[i]!]);
  }
  return segments;
}

/**
 * Arêtes (repère du dessin) du bâti lu : contour au sol de chaque anneau ; si la hauteur est évaluée, contour haut et
 * arêtes verticales. Un objet qui n'est pas un polygone fermé, dont un anneau est dégénéré (moins de trois sommets
 * distincts, aire nulle) ou qui ne se déclare pas bâtiment (`building`) est compté dans `ignores`, jamais converti ni
 * deviné.
 */
export function batiDuContexte(e: Emplacement, objets: readonly ObjetContexteLu[], role: RoleCouche = "declare"):
  { readonly segments: readonly (readonly [Vec3, Vec3])[]; readonly batiments: readonly BatimentContexte[]; readonly ignores: number } {
  const segments: [Vec3, Vec3][] = [];
  const batiments: BatimentContexte[] = [];
  let ignores = 0;
  for (const o of objets) {
    const anneaux = role === "choisi" || estBatiment(o.proprietes) ? anneauxDe(o.geometrie) : null;
    const propres = (anneaux ?? []).map((a) => anneauPropre(a.map(([lon, lat]): Vec3 => ({ ...versDessin(e, lon, lat), z: 0 }))));
    if (!anneaux || propres.some((a) => a === null)) { ignores++; continue; }
    const hauteur = hauteurBati(o.proprietes);
    const arrondi = (v: number) => Math.round(v * 1e6) / 1e6;
    batiments.push({ code: o.code, hauteur, niveaux: niveauxBati(o.proprietes), anneaux: (propres as (readonly Vec3[])[]).map((a) => a.map((p) => ({ x: arrondi(p.x), y: arrondi(p.y) }))) });
    segments.push(...aretesBatiment(propres as (readonly Vec3[])[], hauteur));
  }
  return { segments, batiments, ignores };
}

const infoDe = (o: { readonly donnees?: unknown } | undefined): InfoContexteSite | null => {
  const d = (o?.donnees as Readonly<Record<string, unknown>> | undefined)?.[CLE_CONTEXTE_SITE] as InfoContexteSite | undefined;
  return d && typeof d === "object" && typeof d.versionId === "string" ? d : null;
};

/** Masquage porté par l'occurrence de la racine : elle est la copie du contexte d'une variante, sans le bâti masqué. */
export const masquageDe = (m: Modele, id: Id): MasquageBati | null => infoDe(m.racine.occurrences[id])?.masquage ?? null;

/**
 * Le groupe entier du contexte chargé depuis l'emplacement (racine), s'il existe, vu avec la variante donnée (par défaut
 * l'active) : le sien si elle en a chargé un, sinon celui de la base. Jamais une copie au bâti masqué, ni le contexte
 * d'une autre variante.
 */
export function contexteSiteDe(m: Modele, variante?: Id | null): { readonly occurrence: Id; readonly info: InfoContexteSite } | null {
  const vs = Object.values(m.annotations?.variantes ?? {});
  const vue = variante === undefined ? vs.find((v) => v.active) : vs.find((v) => v.id === variante);
  const trouves = Object.values(m.racine.occurrences).flatMap((o) => {
    const info = infoDe(o);
    return info && !info.masquage && !vs.some((v) => v !== vue && v.propres.includes(o.id)) ? [{ occurrence: o.id, info }] : [];
  });
  return trouves.find((x) => vue?.propres.includes(x.occurrence)) ?? trouves[0] ?? null;
}

/** Le contexte tel que la vue active le montre : la copie au bâti masqué si elle en porte une, sinon le groupe entier. */
export function contexteVuDe(m: Modele): { readonly occurrence: Id; readonly info: InfoContexteSite } | null {
  const vs = Object.values(m.annotations?.variantes ?? {});
  const vue = vs.find((v) => v.active);
  const vus = Object.values(m.racine.occurrences).flatMap((o) => {
    const info = infoDe(o);
    return info && !vue?.masques.includes(o.id) && !vs.some((v) => v !== vue && v.propres.includes(o.id)) ? [{ occurrence: o.id, info }] : [];
  });
  return vus.find((x) => vue?.propres.includes(x.occurrence)) ?? vus[0] ?? null;
}

export function memeRepereTerrain(e: Emplacement, repere?: Pick<Emplacement,"latitude"|"longitude"|"nord">) {
  return !!repere && (["latitude","longitude","nord"] as const).every(k=>Number.isFinite(repere[k]) && repere[k]===e[k]);
}

// Le Site lit un carré local. Pour un jeu, la lecture fournit son propre bornage WGS84.
export function bornesAxes(e: Emplacement, lu: ContexteLu, cote: number, jeu: boolean): ZoneAxes {
  const d = cote/2;
  if (!jeu) return [-d,-d,d,d];
  const cadre = cadreDansDessin(e,lu.emprise);
  const xs = cadre.map(p=>p.x), ys = cadre.map(p=>p.y);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}

export function zoneDansBornes([x,y,u,v]: ZoneAxes, [a,b,c,d]: ZoneAxes) {
  return x>=a && y>=b && u<=c && v<=d;
}

/** PL2-074 : même calcul pour la prévisualisation et la confirmation. */
export function axesSurTerrain(m: Modele, e: Emplacement, lu: ContexteLu, cote: number, zone: ZoneAxes, role?: RoleCouche) {
  const [x,y,u,v] = zone;
  if (!coteContexteValide(cote) || !zone.every(Number.isFinite) || x >= u || y >= v ||
      !zoneDansBornes(zone,bornesAxes(e,lu,cote,role!==undefined))) return null;
  const terrain = terrainSiteDe(m);
  if (!terrain || terrain.info.produit !== "MNT" || !memeRepereTerrain(e,terrain.info.repere)) return null;
  const { projeter, terminer, segments, lacunes } = projectionAxes(trianglesDuTerrain(m, terrain.occurrence), zone, cadreDansDessin(e, lu.emprise));
  let axes = 0;
  for (const objet of lu.objets) {
    const avant = segments.length;
    if (role!=="choisi" && !estVoie(objet.proprietes)) continue;
    // Le filtrage XY du contexte plat supprimerait des segments valides en pente.
    for (const ligne of lignesDe(objet.geometrie) ?? []) {
      let precedent: Vec3 | undefined;
      for (const [lon,lat] of ligne) {
        const point = {...versDessin(e,lon,lat),z:0};
        if (precedent && (point.x!==precedent.x || point.y!==precedent.y)) projeter([precedent,point]);
        precedent = point;
      }
      terminer();
    }
    if (segments.length > avant) axes++;
  }
  const { charge, sources, leve } = terrain.info;
  const relief = { zone, repere: {latitude:e.latitude,longitude:e.longitude,nord:e.nord}, occurrence: terrain.occurrence, charge, versions: sources.map(s => s.versionId),
    lacunes: lacunes.length, ...(leve ? { leve: leve.source } : {}) };
  return { segments, lacunes, axes, ignores: lu.objets.length-axes, relief };
}

export type ErreurContexteSite = "vide" | "repere";

/**
 * Pose la voirie lue, et le bâti lu s'il est fourni (sans historique ; l'appelant en fait un seul pas) : groupe verrouillé
 * `nom`, arêtes sans face, avec la provenance de chaque couche. Un contexte déjà chargé depuis l'emplacement est
 * remplacé ; rien d'autre n'est touché. Ni axe ni emprise bâtie : refus `vide`, le modèle reste tel quel.
 */
export function poserContexteSite(m: Modele, e: Emplacement, lu: ContexteLu, cote: number, nom: string, bati: ContexteLu | null = null, origine: OrigineJeuContexte | null = null, zone?: ZoneAxes):
  { readonly ok: true; readonly modele: Modele; readonly occurrence: Id; readonly info: InfoContexteSite; readonly remplace: boolean } | { readonly ok: false; readonly erreur: ErreurContexteSite } {
  if (zone) {
    const terrain = terrainSiteDe(m);
    if (terrain?.info.produit==="MNT" && !memeRepereTerrain(e,terrain.info.repere)) return { ok:false, erreur:"repere" };
  }
  const projection = zone && axesSurTerrain(m, e, lu, cote, zone, origine?.roles.voirie);
  if (zone && !projection?.axes) return { ok: false, erreur: "vide" };
  const plat = projection ? null : axesDuContexte(e, lu.objets, origine?.roles.voirie);
  const { segments: voies, axes, ignores } = projection ?? plat!;
  // Sur le relief, un pont suit le sol comme les autres voies : sa hauteur n'est pas posée, le compte n'est pas écrit.
  const ponts = plat?.ponts;
  const b = bati ? batiDuContexte(e, bati.objets, origine?.roles.bati ?? undefined) : null;
  if (axes === 0 && !b?.batiments.length) return { ok: false, erreur: "vide" };
  const segments = [...voies, ...(b?.segments ?? [])];
  let modele = m;
  const avant = contexteSiteDe(m);
  if (avant) {
    modele = verrouillerOccurrences(modele, [avant.occurrence], false).modele;
    modele = effacerEntites(modele, [avant.occurrence]).modele;
  }
  const g = grouperVide(modele, { nom });
  modele = ajouterSegments(g.modele, segments, { dans: g.occurrence, sansFaces: true }).modele;
  if (zone && !Object.keys(contexte(modele,g.occurrence).aretes).length) return { ok:false, erreur:"vide" };
  const info: InfoContexteSite = {
    ...(projection ? { relief: projection.relief } : {}),
    coucheId: lu.coucheId, versionId: lu.versionId, titre: lu.titre, source: lu.source, libelle: lu.libelle, licence: lu.licence,
    attribution: lu.attribution, ...(lu.ficheConnecteur ? { ficheConnecteur: lu.ficheConnecteur } : {}), emprise: lu.emprise, cote, axes, ignores, ...(ponts ? { ponts } : {}), largeur: "non-evaluee",
    ...(b?.batiments.length ? { traces: voies.map(([p, q]) => [p.x, p.y, p.z, q.x, q.y, q.z]) } : {}),
    bati: bati && b ? {
      etat: "evalue", coucheId: bati.coucheId, versionId: bati.versionId, titre: bati.titre, source: bati.source, libelle: bati.libelle,
      licence: bati.licence, attribution: bati.attribution, ...(bati.ficheConnecteur ? { ficheConnecteur: bati.ficheConnecteur } : {}), emprises: b.batiments.length, ignores: b.ignores,
      hauteursEvaluees: b.batiments.filter((x) => x.hauteur.etat === "evaluee").length, batiments: b.batiments,
    } : { etat: "non-evalue", motif: "non-lu" },
    ...(origine ? { origine } : {}),
  };
  modele = definirDonneesOccurrence(modele, g.occurrence, { [CLE_CONTEXTE_SITE]: info as unknown as Readonly<Record<string, unknown>> }).modele;
  modele = verrouillerOccurrences(modele, [g.occurrence], true).modele;
  return { ok: true, modele, occurrence: g.occurrence, info, remplace: avant !== null };
}

// ——— Bornage d'un jeu de contexte (T12-6) ———

const METRES_PAR_DEGRE = (Math.PI * 6_371_008.8) / 180;

/** L'Emplacement est dans l'emprise WGS 84 (bords compris). Pur, testé. */
export const emplacementDansEmprise = (e: Emplacement, b: EmpriseWgs84): boolean =>
  e.longitude >= b[0] && e.longitude <= b[2] && e.latitude >= b[1] && e.latitude <= b[3];

/** Distance (m) de l'Emplacement au centre de l'emprise, plan tangent local (écart affiché, jamais une règle). Pur, testé. */
export function ecartAuCentre(e: Emplacement, b: EmpriseWgs84): number {
  const lon = (b[0] + b[2]) / 2, lat = (b[1] + b[3]) / 2;
  const dx = (lon - e.longitude) * METRES_PAR_DEGRE * Math.cos((e.latitude * Math.PI) / 180);
  return Math.hypot(dx, (lat - e.latitude) * METRES_PAR_DEGRE);
}

/** Les quatre coins de l'emprise dans le repère du dessin (tournés si le nord du dessin l'est). Pur, testé. */
export function cadreDansDessin(e: Emplacement, b: EmpriseWgs84): readonly { readonly x: number; readonly y: number }[] {
  return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([lon, lat]) => versDessin(e, lon!, lat!));
}

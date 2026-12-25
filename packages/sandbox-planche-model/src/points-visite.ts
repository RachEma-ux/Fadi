/**
 * Points d'intérêt et textes de visite (PLA-356, PLA-345, PLA-366 ; mission « Fadi face à Unreal », lot 7b). Pur.
 *
 * Un point est attaché à l'identifiant d'un objet de la Planche, jamais à une position libre : il le suit quand il bouge et
 * n'a plus de place quand il disparaît. Un point attaché à un local est le texte de l'étape qui y passe. Tout est écrit par
 * l'auteur ; les dimensions sont lues dans le dessin, et une donnée absente n'a pas de ligne. Un point n'est montré aux
 * clients que si l'auteur l'a demandé. Préfixe d'identifiant « i ».
 */
import type { Mur } from "./annotations.js";
import { baliseMasquee } from "./balises-l4.js";
import { ELOIGNEMENT_MAX, texteSitue } from "./copie-sans-position.js";
import { appliquer, inverserMatrice, modifierAnnotations, positionsFace, type Id, type Modele } from "./geometrie-libre.js";
import { locauxTries, mesurerLocal } from "./locaux.js";
import { baseDesBaies, decalages, murDeOccurrence, mursDuModele, segmentDeBaie } from "./murs.js";
import { dansPolygone } from "./plan-de-vol.js";
import { entitesCachees } from "./variantes.js";
import { type Vec3, v3 } from "./vecteur.js";

export type AncrePoint =
  /** Le texte d'une étape : affiché en entrant dans le local. */
  | { readonly genre: "local"; readonly id: Id }
  /** Au centre de l'ouverture. */
  | { readonly genre: "baie"; readonly mur: Id; readonly id: Id }
  /** Sur une face du mur : part de l'axe (0 à 1), hauteur depuis le pied (m), côté de l'axe dans le sens du tracé. */
  | { readonly genre: "mur"; readonly id: Id; readonly part: number; readonly hauteur: number; readonly cote: "gauche" | "droite" }
  /** Sur un groupe ou un composant : position dans son repère. */
  | { readonly genre: "objet"; readonly id: Id; readonly place: Vec3 };

export interface PointVisite {
  readonly id: Id;
  /** Ordre de l'auteur ; deux points de même rang se suivent par identifiant. */
  readonly rang: number;
  readonly ancre: AncrePoint;
  readonly nom: string;
  readonly texte: string;
  /** Adresse https, ou "" (aucune). */
  readonly lien: string;
  /** Faux tant que l'auteur ne l'a pas demandé. */
  readonly montrer: boolean;
}

export const NOM_POINT_MAX = 80;
export const TEXTE_POINT_MAX = 600;
export const LIEN_POINT_MAX = 500;
export const POINTS_VISITE_MAX = 200;

export type ErreurPoint = "nom" | "texte" | "lien" | "objet" | "nombre" | "absent";

// Commandes, marques de sens d'écriture et caractères sans largeur : ils font lire autre chose que ce qui est écrit, ou
// coupent un nombre pour un contrôle. Seul le choix de dessin d'un emoji (U+FE0F) est admis.
const INVISIBLES = /(?!\n)\p{Cc}|\p{Zl}|\p{Zp}|(?!\ufe0f)\p{Default_Ignorable_Code_Point}/u;
const estTexte = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && v === v.trim() && !INVISIBLES.test(v);
const estNom = (v: unknown): v is string => estTexte(v, NOM_POINT_MAX) && v !== "" && !v.includes("\n");
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const estId = (v: unknown): v is Id => typeof v === "string" && v.length > 0 && v.length <= 64 && !v.includes("\0");
const cles = (o: Record<string, unknown>, attendues: readonly string[]) => Object.keys(o).length === attendues.length && attendues.every((k) => Object.hasOwn(o, k));

/** Site du lien, tel qu'il est affiché avant de l'ouvrir ; `null` = lien refusé (autre que https, avec compte ou port). */
export function siteDuLien(lien: string): string | null {
  if (lien.length > LIEN_POINT_MAX || /\s/.test(lien) || INVISIBLES.test(lien) || !/^https:\/\//i.test(lien)) return null;
  try {
    const u = new URL(lien);
    // Une adresse IP ou un nom de réseau local n'ouvrirait rien chez le client.
    return u.username || u.password || u.port || !/\.[a-z][a-z0-9-]+$/.test(u.hostname) || /\.(local|localhost|internal|lan|home|arpa|test|invalid)$/.test(u.hostname) ? null : u.hostname;
  } catch {
    return null;
  }
}

function estAncre(v: unknown): v is AncrePoint {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const a = v as Record<string, unknown>;
  if (!estId(a["id"])) return false;
  switch (a["genre"]) {
    case "local":
      return cles(a, ["genre", "id"]);
    case "baie":
      return cles(a, ["genre", "id", "mur"]) && estId(a["mur"]);
    case "mur":
      return cles(a, ["genre", "id", "part", "hauteur", "cote"]) && fini(a["part"]) && a["part"] >= 0 && a["part"] <= 1 && fini(a["hauteur"]) && (a["cote"] === "gauche" || a["cote"] === "droite");
    case "objet": {
      const p = a["place"] as Record<string, unknown> | null;
      return cles(a, ["genre", "id", "place"]) && typeof p === "object" && p !== null && cles(p, ["x", "y", "z"]) && fini(p["x"]) && fini(p["y"]) && fini(p["z"]);
    }
    default:
      return false;
  }
}

/** Point reçu (document, delta) : jamais cru sur parole. */
export function estPointVisite(id: Id, v: unknown): v is PointVisite {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return (
    cles(p, ["id", "rang", "ancre", "nom", "texte", "lien", "montrer"]) &&
    p["id"] === id && /^i[0-9a-z]+$/.test(id) && Number.isSafeInteger(p["rang"]) && estAncre(p["ancre"]) &&
    estNom(p["nom"]) && estTexte(p["texte"], TEXTE_POINT_MAX) &&
    typeof p["lien"] === "string" && (p["lien"] === "" || siteDuLien(p["lien"]) !== null) && typeof p["montrer"] === "boolean"
  );
}

/** Points dans l'ordre de l'auteur. */
export const pointsVisiteDe = (m: Modele): PointVisite[] =>
  Object.values(m.annotations?.pointsVisite ?? {}).sort((a, b) => a.rang - b.rang || a.id.localeCompare(b.id, "en", { numeric: true }));

// ————————————————————————————————————————————————————————————— Place et dimensions

const longueurMur = (w: Pick<Mur, "axe" | "ferme">): number => {
  const p = w.ferme ? [...w.axe, w.axe[0]!] : w.axe;
  return p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i]!.x, q.y - p[i]!.y), 0);
};

/** Ancre d'un point touché dans la vue sur un objet de la racine : le mur s'il y en a un, avec sa baie, sinon l'objet. */
export function ancreAuPoint(m: Modele, occurrence: Id, p: Vec3): AncrePoint | null {
  const o = m.racine.occurrences[occurrence];
  if (!o) return null;
  const w = murDeOccurrence(m, occurrence);
  if (!w) {
    const inverse = inverserMatrice(o.transformation);
    return inverse ? { genre: "objet", id: occurrence, place: appliquer(inverse, p) } : null;
  }
  const longueur = longueurMur(w);
  if (!(longueur > 0)) return null;
  // Tronçon le plus proche du point, et distance le long de l'axe.
  const axe = w.ferme ? [...w.axe, w.axe[0]!] : w.axe;
  let cumul = 0;
  let proche = { ecart: Infinity, s: 0, cote: 0 };
  axe.slice(1).forEach((b, i) => {
    const a = axe[i]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > 0) {
      const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
      const s = Math.min(L, Math.max(0, (p.x - a.x) * u.x + (p.y - a.y) * u.y));
      const ecart = Math.hypot(p.x - a.x - u.x * s, p.y - a.y - u.y * s);
      if (ecart < proche.ecart) proche = { ecart, s: cumul + s, cote: (p.y - a.y) * u.x - (p.x - a.x) * u.y };
    }
    cumul += L;
  });
  const base = baseDesBaies(m, w).z;
  const baie = (w.baies ?? []).find((b) => proche.s >= b.distance && proche.s <= b.distance + b.largeur && p.z >= base + b.allege && p.z <= base + b.allege + b.hauteur);
  if (baie) return { genre: "baie", mur: w.id, id: baie.id };
  const { g, d } = decalages(w);
  return { genre: "mur", id: w.id, part: proche.s / longueur, hauteur: p.z - (w.axe[0]?.z ?? 0), cote: proche.cote >= (g + d) / 2 ? "gauche" : "droite" };
}

/** Dimensions lues dans le dessin (m, m²). */
export interface DimensionsPoint {
  readonly longueur?: number;
  readonly largeur?: number;
  readonly hauteur?: number;
  readonly epaisseur?: number;
  readonly surface?: number;
}

export interface PlacePoint {
  readonly position: Vec3;
  readonly dimensions: DimensionsPoint;
  /** Local où le point se lit, et niveau ; `null` = non évalué. */
  readonly local: Id | null;
  readonly niveau: Id | null;
}

/** Hauteur (m) d'un texte d'étape au-dessus du sol de son local. */
const HAUTEUR_ETAPE = 1.2;
/** Devant la face d'un mur (m) : à quel local elle donne. */
const DEVANT = 0.1;

interface SolLocal {
  readonly id: Id;
  readonly altitude: number;
  readonly niveau: Id | null;
  readonly contour: ReturnType<typeof positionsFace>;
}

function solsDesLocaux(m: Modele): SolLocal[] {
  return locauxTries(m).flatMap((l) => {
    const me = mesurerLocal(m, l);
    const f = m.racine.faces[l.face];
    return me.etat === "ferme" && me.altitude !== null && f ? [{ id: l.id, altitude: me.altitude, niveau: me.niveau?.id ?? null, contour: positionsFace(m.racine, f) }] : [];
  });
}

/** Local dont le sol porte le point : le plus haut sol sous lui. */
function localAu(sols: readonly SolLocal[], p: Vec3): SolLocal | null {
  return sols
    .filter((l) => l.altitude <= p.z + 0.05 && dansPolygone(p.x, p.y, l.contour.exterieur) && !l.contour.trous.some((h) => dansPolygone(p.x, p.y, h)))
    .reduce<SolLocal | null>((h, l) => (!h || l.altitude > h.altitude ? l : h), null);
}

function placer(m: Modele, p: PointVisite, sols: readonly SolLocal[], cachees: ReadonlySet<Id>): PlacePoint | null {
  const a = p.ancre;
  const vue = (id: Id) => {
    const o = m.racine.occurrences[id];
    return o && !o.masquee && !cachees.has(id) && !baliseMasquee(m, o.balise) ? o : null;
  };
  if (a.genre === "local") {
    const l = m.annotations?.locaux?.[a.id];
    const face = l && m.racine.faces[l.face];
    if (!l || !face || cachees.has(l.face) || baliseMasquee(m, face.balise)) return null;
    const me = mesurerLocal(m, l);
    if (!me.centre) return null;
    return {
      position: v3(me.centre.x, me.centre.y, me.centre.z + HAUTEUR_ETAPE),
      dimensions: { ...(me.surface !== null ? { surface: me.surface } : {}), ...(me.hauteur !== null ? { hauteur: me.hauteur } : {}) },
      local: l.id,
      niveau: me.niveau?.id ?? null,
    };
  }
  if (a.genre === "objet") {
    const o = vue(a.id);
    if (!o) return null;
    const position = appliquer(o.transformation, a.place);
    const l = localAu(sols, position);
    return { position, dimensions: {}, local: l?.id ?? null, niveau: o.niveau ?? l?.niveau ?? null };
  }
  const w = mursDuModele(m).find((x) => x.id === (a.genre === "baie" ? a.mur : a.id));
  const o = w && vue(w.occurrence);
  if (!w || !o) return null;
  const { g, d } = decalages(w);
  if (a.genre === "baie") {
    const b = w.baies?.find((x) => x.id === a.id);
    const s = b && segmentDeBaie(w, b.distance, b.largeur);
    if (!b || !s) return null;
    const au = (c: number, z: number) => v3(s.a.x + s.u.x * ((s.s0 + s.s1) / 2) - s.u.y * c, s.a.y + s.u.y * ((s.s0 + s.s1) / 2) + s.u.x * c, z);
    const z = baseDesBaies(m, w).z + b.allege + b.hauteur / 2;
    const l = localAu(sols, au(g + DEVANT, z)) ?? localAu(sols, au(d - DEVANT, z));
    return { position: au((g + d) / 2, z), dimensions: { largeur: b.largeur, hauteur: b.hauteur }, local: l?.id ?? null, niveau: o.niveau ?? l?.niveau ?? null };
  }
  const longueur = longueurMur(w);
  const s = segmentDeBaie(w, a.part * longueur, 0);
  if (!s) return null;
  const c = a.cote === "gauche" ? g : d;
  // Un mur abaissé garde son point : ramené à son sommet.
  const z = (w.axe[0]?.z ?? 0) + Math.min(w.hauteur, Math.max(0, a.hauteur));
  const au = (e: number) => v3(s.a.x + s.u.x * s.s0 - s.u.y * e, s.a.y + s.u.y * s.s0 + s.u.x * e, z);
  const l = localAu(sols, au(c + (a.cote === "gauche" ? DEVANT : -DEVANT)));
  return { position: au(c), dimensions: { longueur, hauteur: w.hauteur, epaisseur: w.epaisseur }, local: l?.id ?? null, niveau: o.niveau ?? l?.niveau ?? null };
}

/** Points avec leur place ; `place` nulle : l'objet a disparu, est masqué ou appartient à une variante qui n'est pas active. */
export function pointsPlaces(m: Modele): { readonly point: PointVisite; readonly place: PlacePoint | null }[] {
  const points = pointsVisiteDe(m);
  if (!points.length) return [];
  const sols = solsDesLocaux(m);
  const cachees = entitesCachees(m);
  return points.map((point) => ({ point, place: placer(m, point, sols, cachees) }));
}

/** L'objet d'un point est-il encore dans le dessin, montré ou non ? Faux : l'auteur doit le rattacher ou le supprimer. */
export function objetDuPointPresent(m: Modele, p: PointVisite): boolean {
  const a = p.ancre;
  if (a.genre === "local") return m.annotations?.locaux?.[a.id] !== undefined;
  if (a.genre === "objet") return m.racine.occurrences[a.id] !== undefined;
  const w = mursDuModele(m).find((x) => x.id === (a.genre === "baie" ? a.mur : a.id));
  return w !== undefined && (a.genre === "mur" || (w.baies ?? []).some((b) => b.id === a.id));
}

// ————————————————————————————————————————————————————————————— Envoi au client

/** Ce que reçoit le client. Le nom du local et du niveau sont des textes : aucun identifiant du dessin ne part. */
export interface PointClient {
  /** « etape » : texte du local, montré en y entrant. */
  readonly nature: "point" | "etape";
  readonly nom: string;
  readonly texte: string;
  readonly lien: string;
  readonly position: Vec3;
  readonly dimensions: DimensionsPoint;
  readonly local: string | null;
  readonly niveau: string | null;
}

/** Un texte dit-il où est le projet ? L'hôte qui connaît le lieu du projet donne un contrôle plus strict ; `null` : la position part aussi, les textes ne sont pas contrôlés. */
export type ControleLieu = (texte: string) => boolean;

/** Services de carte, et adresses raccourcies : on ne sait pas où elles mènent. */
const CARTES = /\b(?:google\.[a-z.]{2,6}\/(?:maps|search|url)|share\.google|g\.page(?![\w.-])|bing\.com\/maps|yandex\.[a-z.]{2,6}\/maps|waze\.com|osm\.org|mappy\.com|what3words\.com|w3w\.co|geoportail\.|here\.com|openstreetmap|goo\.gl|plus\.codes|earth\.google\.|cartes\.gouv\.fr|mapy\.(?:com|cz)|maps\.|(?:bit\.ly|tinyurl\.com|t\.co|ow\.ly|is\.gd|cutt\.ly|rb\.gy)(?![\w.-]))/i;
/** Une suite « %41%42 » décodée ; si elle est invalide, ses caractères ordinaires seuls, pour ne rien cacher derrière un « %FF ». */
function decoder(suite: string): string {
  try {
    return decodeURIComponent(suite);
  } catch {
    return suite.replace(/%(..)/g, (_, h: string) => (Number.parseInt(h, 16) < 0x80 ? String.fromCharCode(Number.parseInt(h, 16)) : ""));
  }
}
/** Texte tel qu'un lecteur ou un service de carte le comprend : adresse décodée, chiffres ordinaires, rien d'invisible. */
function enClair(texte: string): string {
  let t = texte;
  for (let k = 0; k < 3; k++) {
    const u = t.replace(/(?:%[0-9a-f]{2})+/gi, decoder);
    if (u === t) break;
    t = u;
  }
  return t.normalize("NFKC").replace(/\p{Default_Ignorable_Code_Point}/gu, "").replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) & 0xf));
}

interface Envoi {
  readonly point: PointVisite;
  readonly client: PointClient;
  readonly refuse: boolean;
}

/** Un point dit-il où est le projet, par un de ses textes, son lien ou une position en coordonnées projetées ? */
function situe(p: PointClient, ditLeLieu: ControleLieu | null): boolean {
  if ([p.position.x, p.position.y, p.position.z].some((v) => !Number.isFinite(v) || Math.abs(v) > ELOIGNEMENT_MAX)) return true;
  if (!ditLeLieu) return false;
  const textes = [p.nom, p.texte, p.lien, p.local, p.niveau].filter((x): x is string => !!x).map(enClair);
  return CARTES.test(enClair(p.lien)) || textes.some((x) => texteSitue(x) || ditLeLieu(x));
}

const enClient = (m: Modele, p: PointVisite, place: PlacePoint): PointClient => ({
  nature: p.ancre.genre === "local" ? "etape" : "point",
  nom: p.nom, texte: p.texte, lien: p.lien, position: place.position, dimensions: place.dimensions,
  local: (place.local && m.annotations?.locaux?.[place.local]?.nom) || null,
  niveau: (place.niveau && m.annotations?.niveaux?.[place.niveau]?.nom) || null,
});

/** Points de l'auteur dans sa propre visite, montrés aux clients ou non, avec la pièce et le niveau où chacun se lit. */
export const pointsAffiches = (m: Modele): { readonly point: PointClient; readonly local: Id | null; readonly niveau: Id | null }[] =>
  pointsPlaces(m).flatMap(({ point, place }) => (place ? [{ point: enClient(m, point, place), local: place.local, niveau: place.niveau }] : []));

/** Deux états d'un dessin qui ne diffèrent que par leurs points de visite : la marche en cours reste valable. */
export function memeDessinAuxPoints(a: Modele, b: Modele): boolean {
  if (a === b) return true;
  const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
  const memes = (u: unknown, v: unknown): boolean => u === v || (objet(u) && objet(v) && Object.keys(u).length === Object.keys(v).length && Object.keys(u).every((k) => Object.hasOwn(v, k) && u[k] === v[k]));
  // Une écriture refait les enregistrements du dessin en gardant leurs éléments : ce sont eux qui se comparent.
  const sections = (u: object, v: object): boolean => [...new Set([...Object.keys(u), ...Object.keys(v)])]
    .every((k) => k === "pointsVisite" || memes((u as Record<string, unknown>)[k] ?? {}, (v as Record<string, unknown>)[k] ?? {}));
  return sections(a.racine, b.racine) && memes(a.definitions, b.definitions) && sections(a.annotations ?? {}, b.annotations ?? {});
}

function envois(m: Modele, ditLeLieu: ControleLieu | null): Envoi[] {
  return pointsPlaces(m).flatMap(({ point, place }) => {
    if (!point.montrer || !place) return [];
    const client = enClient(m, point, place);
    return [{ point, client, refuse: situe(client, ditLeLieu) }];
  });
}

/**
 * Points demandés pour le client qui ne partent pas parce qu'ils diraient où est le projet : par leurs textes, par le nom de
 * leur pièce ou de leur niveau, ou par une position en coordonnées projetées. L'auteur doit le savoir.
 */
export const pointsRefuses = (m: Modele, ditLeLieu: ControleLieu | null = () => false): PointVisite[] => envois(m, ditLeLieu).filter((e) => e.refuse).map((e) => e.point);

/**
 * Points envoyés au client, dans l'ordre de l'auteur : seulement ceux qu'il a demandé de montrer, dont l'objet se voit
 * (variante active, balise allumée) et que `pointsRefuses` ne retient pas. Les autres n'y sont pas, ni leur nom ni leur nombre.
 */
export const pointsPourClient = (m: Modele, ditLeLieu: ControleLieu | null = () => false): PointClient[] => envois(m, ditLeLieu).filter((e) => !e.refuse).map((e) => e.client);

/** Points que l'auteur montre et que le client ne reçoit pas : objet masqué ou retiré de la copie, ou texte qui dit le lieu. */
export function pointsRetenus(m: Modele, ditLeLieu: ControleLieu | null = () => false): PointVisite[] {
  const partis = new Set(envois(m, ditLeLieu).filter((e) => !e.refuse).map((e) => e.point.id));
  return pointsVisiteDe(m).filter((p) => p.montrer && !partis.has(p.id));
}

const DIMENSIONS_POINT = ["longueur", "largeur", "hauteur", "epaisseur", "surface"] as const satisfies readonly (keyof DimensionsPoint)[];

/**
 * Relit les points d'une copie et n'en garde que les champs connus ; `null` si une valeur est altérée. Refait sur sa propre
 * sortie, il ne change rien. Un point qui dit où est le projet (`ditLeLieu`) est retiré.
 */
export function lirePointsClient(v: unknown, ditLeLieu: ControleLieu | null = null): readonly PointClient[] | null {
  if (!Array.isArray(v) || v.length > POINTS_VISITE_MAX) return null;
  const relus: PointClient[] = [];
  for (const p of v as unknown[]) {
    if (typeof p !== "object" || p === null) return null;
    const { nature, nom, texte, lien, position, dimensions, local, niveau } = p as Record<string, unknown>;
    const lieu = (x: unknown): x is string | null => x === null || (typeof x === "string" && x.length <= 1_000);
    if ((nature !== "point" && nature !== "etape") || !estTexte(nom, NOM_POINT_MAX) || !nom || !estTexte(texte, TEXTE_POINT_MAX) || typeof lien !== "string" || (lien !== "" && !siteDuLien(lien)) || !lieu(local) || !lieu(niveau)) return null;
    if (typeof position !== "object" || position === null || typeof dimensions !== "object" || dimensions === null) return null;
    const { x, y, z } = position as Record<string, unknown>;
    if (![x, y, z].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    const d: Record<string, number> = {};
    for (const c of DIMENSIONS_POINT) {
      const n = (dimensions as Record<string, unknown>)[c];
      if (n === undefined) continue;
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
      d[c] = n;
    }
    relus.push({ nature, nom, texte, lien, position: { x: x as number, y: y as number, z: z as number }, dimensions: d, local, niveau });
  }
  return relus.filter((p) => !situe(p, ditLeLieu));
}

// ————————————————————————————————————————————————————————————— Écriture

export type ResultatPoint = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurPoint };
export type SaisiePoint = Pick<PointVisite, "nom" | "texte" | "lien" | "montrer">;

const refus = (erreur: ErreurPoint): ResultatPoint => ({ ok: false, erreur });

function lireSaisie(s: SaisiePoint): SaisiePoint | ErreurPoint {
  const nom = s.nom.trim();
  const texte = s.texte.replace(/\r\n?/g, "\n").trim();
  const lien = s.lien.trim();
  if (!estNom(nom)) return "nom";
  if (!estTexte(texte, TEXTE_POINT_MAX)) return "texte";
  if (lien !== "" && siteDuLien(lien) === null) return "lien";
  return { nom, texte, lien, montrer: s.montrer };
}

/** Ajoute un point en fin de liste (un pas) ; « montrer aux clients » est refermé si l'auteur ne le demande pas. */
export function creerPointVisite(m: Modele, ancre: AncrePoint, saisie: Omit<SaisiePoint, "montrer"> & { readonly montrer?: boolean }): ResultatPoint {
  const points = pointsVisiteDe(m);
  if (points.length >= POINTS_VISITE_MAX) return refus("nombre");
  const s = lireSaisie({ ...saisie, montrer: saisie.montrer === true });
  if (typeof s === "string") return refus(s);
  let id = "" as Id;
  const rang = (points.at(-1)?.rang ?? 0) + 1;
  if (!estAncre(ancre) || !objetDuPointPresent(m, { id, rang, ancre, ...s })) return refus("objet");
  const modele = modifierAnnotations(m, (a, nouvel) => {
    id = nouvel("i");
    a.pointsVisite[id] = { id, rang, ancre, ...s };
  }).modele;
  return { ok: true, modele, id };
}

/** Change les textes d'un point, ou le rattache à un autre objet, en un pas. */
export function modifierPointVisite(m: Modele, id: Id, v: Partial<SaisiePoint> & { readonly ancre?: AncrePoint }): ResultatPoint {
  const p = m.annotations?.pointsVisite?.[id];
  if (!p) return refus("absent");
  const s = lireSaisie({ nom: v.nom ?? p.nom, texte: v.texte ?? p.texte, lien: v.lien ?? p.lien, montrer: v.montrer ?? p.montrer });
  if (typeof s === "string") return refus(s);
  const suivant: PointVisite = { ...p, ...s, ancre: v.ancre ?? p.ancre };
  if (v.ancre && (!estAncre(v.ancre) || !objetDuPointPresent(m, suivant))) return refus("objet");
  return { ok: true, modele: modifierAnnotations(m, (a) => { a.pointsVisite[id] = suivant; }).modele, id };
}

export function supprimerPointVisite(m: Modele, id: Id): ResultatPoint {
  if (!m.annotations?.pointsVisite?.[id]) return refus("absent");
  return { ok: true, modele: modifierAnnotations(m, (a) => { delete a.pointsVisite[id]; }).modele, id };
}

/** Monte (−1) ou descend (+1) un point dans la liste ; sans effet au bout. */
export function deplacerPointVisite(m: Modele, id: Id, sens: -1 | 1): ResultatPoint {
  const points = pointsVisiteDe(m);
  const i = points.findIndex((p) => p.id === id);
  if (i < 0) return refus("absent");
  if (!points[i + sens]) return { ok: true, modele: m, id };
  [points[i], points[i + sens]] = [points[i + sens]!, points[i]!];
  return { ok: true, modele: modifierAnnotations(m, (a) => { points.forEach((p, k) => { if (p.rang !== k + 1) a.pointsVisite[p.id] = { ...p, rang: k + 1 }; }); }).modele, id };
}

/**
 * Connexion MapTiler du prototype (h7-app `getKey` / `showMap` /
 * `collectElevation`, flow-v62 `collectElevation`), appelée depuis le
 * navigateur, seulement à la demande de l'utilisateur :
 *
 * - (T11-5) la clé restreinte fournie par la plateforme passe d'abord : posée
 *   par l'admin et scellée au serveur, elle est lue par `GET /geodata/api/cle-maptiler`
 *   et gardée en mémoire de la page, jamais dans le stockage ;
 * - en repli, la clé personnelle : celle déjà configurée dans l'outil Parcelle
 *   (même origine, `localStorage["parcelle-maptiler-key-v1"]`) ou une clé de
 *   session saisie dans « Connexion MapTiler » (conservée localement sur
 *   demande) ; elle n'est jamais envoyée à l'API Fadi ni incluse dans un rapport ;
 * - les requêtes vont uniquement vers `https://api.maptiler.com`
 *   (`credentials: omit`, sans référent), avec un délai de 15 s ;
 * - une réponse altimétrique est contrôlée point par point (coordonnées
 *   concordantes à 0,0001°) avant d'être transmise à l'API comme donnée
 *   déclarée « Modèle de terrain · non relevé topographique » ;
 * - aucune image ni altitude n'est inventée : sans clé ou sans
 *   géolocalisation, l'écran le dit.
 */
import { CLE_LOCALE_MAPTILER, CLE_SESSION_MAPTILER } from "@parcours/geodata-model";
import { envoisDuCompteAffiche, poserCompteDesEnvois } from "./envois-du-compte";

/** Noms de stockage partagés avec les fonds de GeoData (`@parcours/geodata-model`, D-GD-15). */
export const MAPTILER_KEY_STORAGE = CLE_LOCALE_MAPTILER;
const SESSION_KEY = CLE_SESSION_MAPTILER;
const HOST = "api.maptiler.com";

export function maptilerKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(MAPTILER_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

/** « Utiliser cette clé » : en mémoire de session, et dans le stockage local du navigateur si demandé (réutilisée par l'outil Parcelle). */
export function useMaptilerKey(key: string, remember: boolean): void {
  const value = key.trim();
  if (value.length < 5) throw new Error("Clé non renseignée");
  try {
    sessionStorage.setItem(SESSION_KEY, value);
    if (remember) localStorage.setItem(MAPTILER_KEY_STORAGE, value);
    // Sans conservation demandée, une clé conservée auparavant ne doit pas revenir à la place de celle-ci.
    else localStorage.removeItem(MAPTILER_KEY_STORAGE);
  } catch {
    /* stockage indisponible : la clé reste en mémoire de session si possible */
  }
}

/**
 * Corps d'une réponse refusée lu jusqu'au bout, sans s'en servir (#914). Laissé non lu, le refus (404 « non fournie »,
 * 403, 401) reste une requête en cours pour le navigateur : la page ne revient jamais au repos réseau.
 */
export async function liberer(r: Response): Promise<null> {
  await r.text().catch(() => "");
  return null;
}

/** (T11-5) Adresse de la clé MapTiler fournie par la plateforme (même origine, session du compte). */
export const ADRESSE_CLE_MAPTILER_FADI = "/geodata/api/cle-maptiler";

/** Revue de A (P1) : usages déclarés au serveur, qui les vérifie et journalise chaque remise (sans la valeur). */
export const USAGES_CLE_MAPTILER = ["fond", "altimetrie", "parcelle"] as const;
export type UsageCleMaptiler = (typeof USAGES_CLE_MAPTILER)[number];

/** Lectures par usage de la génération courante ; une déconnexion change de génération et annule les lectures en vol. */
const clesFadi = new Map<UsageCleMaptiler, Promise<string>>();
let generation = 0;
let annulation = new AbortController();

/**
 * (T11-5) Clé MapTiler restreinte fournie par la plateforme (posée par l'admin), lue une fois par page et par usage,
 * gardée en mémoire seulement, jamais dans le stockage du navigateur ; "" si aucune n'est fournie (relue à l'appel
 * suivant). Revue de A (P2) : une lecture partie avant une déconnexion est annulée et ne rend jamais sa clé.
 */
export function cleMaptilerFadi(usage: UsageCleMaptiler): Promise<string> {
  const deja = clesFadi.get(usage);
  if (deja) return deja;
  const gen = generation;
  const adresse = `${ADRESSE_CLE_MAPTILER_FADI}?usage=${encodeURIComponent(usage)}`;
  const lecture = fetch(adresse, { credentials: "include", cache: "no-store", signal: annulation.signal })
    .then(async (r) => (r.ok ? ((await r.json()) as { cle?: unknown }) : liberer(r)))
    .then((j) => (typeof j?.cle === "string" ? j.cle : ""))
    .catch(() => "")
    .then((cle) => {
      if (gen !== generation) return "";
      if (!cle) clesFadi.delete(usage);
      return cle;
    });
  clesFadi.set(usage, lecture);
  return lecture;
}

/**
 * Génération de session des clés (revue de A, P2) : une opération partie avec une clé (collecte altimétrique, par ex.)
 * relève la génération au départ et n'écrit rien si elle a changé (déconnexion ou changement de compte entre-temps).
 */
export const generationCleMaptiler = (): number => generation;

/**
 * Signal de la session des clés (contre-revue de A, P2) : annulé par `oublierCleMaptilerFadi` (déconnexion, compte
 * changé dans cet onglet ou dans un autre). Une requête MapTiler partie avec ce signal est interrompue à l'oubli.
 */
export const signalSessionCleMaptiler = (): AbortSignal => annulation.signal;

/**
 * Identité de l'onglet (relecture de T11, P2). Ce qu'un onglet garde (mémoire de la page, clé de session) lui est propre :
 * quand un autre onglet change de compte, le cookie de session change ici aussi, mais pas ce que cet onglet garde. Le
 * compte affiché (posé par `AuthProvider`) est donc comparé à celui de la session au moment même de chaque collecte.
 */
let compteOnglet: string | null = null;
const ecouteursIdentite = new Set<() => void>();
export type IdentiteOnglet = "conforme" | "changee" | "inconnue";

/** Compte affiché par cet onglet (`null` : aucun). */
export function definirCompteOnglet(id: string | null): void {
  compteOnglet = id;
  poserCompteDesEnvois(id);
  // Lu par l'outil Parcelle, ouvert dans un cadre de la même origine.
  const page = globalThis as { fadiCompteOnglet?: string | null; fadiEnvoisDuCompte?: typeof fetch | null };
  page.fadiCompteOnglet = id;
  page.fadiEnvoisDuCompte = id === null ? null : envoisDuCompteAffiche();
}

/** Prévenu quand une vérification constate que la session n'est plus celle du compte de l'onglet. */
export function ecouterIdentiteChangee(f: () => void): () => void {
  ecouteursIdentite.add(f);
  return () => { ecouteursIdentite.delete(f); };
}

/**
 * Relit le compte de la session auprès du serveur. « changee » (autre compte, ou plus de session) oublie les clés et
 * prévient l'application ; « inconnue » (serveur muet, aucun compte affiché) refuse la collecte sans rien effacer.
 */
export async function verifierIdentiteOnglet(): Promise<IdentiteOnglet> {
  const attendu = compteOnglet;
  if (!attendu) return "inconnue";
  const gen = generation;
  let session: string | null;
  try {
    const r = await fetch("/auth/me", { credentials: "include", cache: "no-store", signal: annulation.signal });
    if (r.status === 401) { await liberer(r); session = null; }
    else {
      const id = r.ok ? ((await r.json()) as { id?: unknown }).id : await liberer(r).then(() => undefined);
      if (typeof id !== "string") return "inconnue";
      session = id;
    }
  } catch {
    return gen === generation ? "inconnue" : "changee";
  }
  if (gen !== generation) return "changee";
  if (session === attendu) return "conforme";
  oublierCleMaptilerFadi();
  for (const f of [...ecouteursIdentite]) f();
  return "changee";
}

/** Erreur d'une opération interrompue parce que la session a changé (jamais un résultat, jamais une écriture). */
export class SessionChangee extends Error {
  constructor() {
    super("la session a changé");
    this.name = "SessionChangee";
  }
}

/**
 * Opération MapTiler liée à la session de départ (contre-revue de A, P2) : la clé, les requêtes et l'enregistrement
 * restent attachés à la génération relevée au départ. Un oubli du compte (dans cet onglet ou un autre) annule les
 * requêtes en vol ; `enregistrer` n'est appelé que si la session est toujours la même. L'identité est vérifiée auprès
 * du serveur avant d'employer une clé, puis avant d'enregistrer.
 */
export async function operationLieeSession<T, R>(
  usage: UsageCleMaptiler,
  operation: (cle: string, signal: AbortSignal) => Promise<T>,
  enregistrer: (valeur: T) => R | Promise<R>,
): Promise<{ statut: "fait"; resultat: R } | RefusCleMaptiler> {
  const gen = generation;
  const signal = annulation.signal;
  const acces = await accesMaptiler(usage);
  if (acces.statut !== "prete") return acces;
  let valeur: T;
  try {
    valeur = await operation(acces.cle, signal);
  } catch (err) {
    if (gen !== generation || signal.aborted || err instanceof SessionChangee) return { statut: "session-changee" };
    throw err;
  }
  if (gen !== generation) return { statut: "session-changee" };
  const refus = refusIdentite(await verifierIdentiteOnglet());
  if (refus) return refus;
  return { statut: "fait", resultat: await enregistrer(valeur) };
}

/** (T11-5) Oublie la clé fournie gardée en mémoire (déconnexion) ; annule les lectures en vol (revue de A, P2). */
export function oublierCleMaptilerFadi(): void {
  generation++;
  annulation.abort();
  annulation = new AbortController();
  clesFadi.clear();
}

/** Pourquoi aucune clé n'est remise ; « identite-non-verifiee » : le serveur n'a pas pu confirmer le compte. */
export type RefusCleMaptiler = { statut: "sans-cle" } | { statut: "session-changee" } | { statut: "identite-non-verifiee" };

const refusIdentite = (identite: IdentiteOnglet): RefusCleMaptiler | null =>
  identite === "conforme" ? null : { statut: identite === "changee" ? "session-changee" : "identite-non-verifiee" };

/**
 * (T11-5) Clé à utiliser : celle fournie par la plateforme d'abord, la clé personnelle (session, puis locale) en repli.
 * L'identité est vérifiée en dernier : la clé lue avant elle ne sort d'ici que si l'onglet et la session concordent.
 */
export async function accesMaptiler(usage: UsageCleMaptiler): Promise<{ statut: "prete"; cle: string } | RefusCleMaptiler> {
  const gen = generation;
  const fournie = await cleMaptilerFadi(usage);
  if (gen !== generation) return { statut: "session-changee" };
  const cle = fournie || maptilerKey();
  if (!cle) return { statut: "sans-cle" };
  return refusIdentite(await verifierIdentiteOnglet()) ?? { statut: "prete", cle };
}

/** Clé seule, ou "" pour tout refus. */
export async function cleMaptiler(usage: UsageCleMaptiler): Promise<string> {
  const acces = await accesMaptiler(usage);
  return acces.statut === "prete" ? acces.cle : "";
}

export function forgetMaptilerKey(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(MAPTILER_KEY_STORAGE);
  } catch {
    /* rien à retirer */
  }
}

function allowed(url: string): URL {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== HOST) throw new Error("Adresse de service non autorisée");
  return u;
}

export async function fetchMaptilerJson(url: string, timeoutMs = 15000, session?: AbortSignal): Promise<unknown> {
  const u = allowed(url);
  if (session?.aborted) throw new SessionChangee();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Contre-revue de A (P2) : l'oubli du compte interrompt la requête en vol.
  const couper = () => controller.abort();
  session?.addEventListener("abort", couper, { once: true });
  try {
    const res = await fetch(u.href, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error(`Service HTTP ${res.status}`);
    const json = (await res.json()) as unknown;
    if (session?.aborted) throw new SessionChangee();
    return json;
  } catch (err) {
    if (session?.aborted) throw new SessionChangee();
    if (err instanceof Error && err.name === "AbortError") throw new Error("délai dépassé");
    throw err;
  } finally {
    clearTimeout(timer);
    session?.removeEventListener("abort", couper);
  }
}

export type LonLat = [number, number];
export type LonLatZ = [number, number, number];

const inRange = (p: LonLat) => p[0] > -180 && p[0] < 180 && p[1] >= -85 && p[1] <= 85;

/**
 * `collectElevation` de h7-app : le centre puis les sommets (50 positions au
 * plus, échantillonnées comme le prototype), en une requête ; la réponse doit
 * concorder position par position, sinon rien n'est conservé.
 */
export async function collectElevationPoints(center: LonLat, vertices: LonLat[] | null, key: string, session?: AbortSignal): Promise<LonLatZ[]> {
  let points: LonLat[] = [center, ...(vertices ?? [])];
  if (points.length > 50 && vertices) points = [center, ...vertices.filter((_, i) => i % Math.ceil(vertices.length / 49) === 0).slice(0, 49)];
  if (!points.every(inRange)) throw new Error("Coordonnées hors plage du service.");
  const list = points.map((p) => p.join(",")).join(";");
  const res = await fetchMaptilerJson(`https://${HOST}/elevation/${list}.json?key=${encodeURIComponent(key)}`, 15000, session);
  if (!Array.isArray(res) || res.length !== points.length) throw new Error("Réponse altimétrique non concordante");
  const out: LonLatZ[] = [];
  res.forEach((q, i) => {
    const p = points[i]!;
    if (!Array.isArray(q) || q.length < 3 || !q.slice(0, 3).every((v) => Number.isFinite(v)) || Math.abs(Number(q[0]) - p[0]) >= 0.0001 || Math.abs(Number(q[1]) - p[1]) >= 0.0001)
      throw new Error("Réponse altimétrique non concordante");
    out.push([Number(q[0]), Number(q[1]), Number(q[2])]);
  });
  return out;
}

/** `collectElevation` de flow-v62 : le centre seulement (1 position). */
export async function collectCenterElevation(center: LonLat, key: string, session?: AbortSignal): Promise<LonLatZ> {
  const [point] = await collectElevationPoints(center, null, key, session);
  return point!;
}

/** Projection Web Mercator en pixels de tuile (256 px) au zoom `z`, comme `mercator(ll, z)` du prototype. */
export function mercator(ll: readonly [number, number], z: number): [number, number] {
  const n = 256 * 2 ** z;
  return [((ll[0] + 180) / 360) * n, ((1 - Math.asinh(Math.tan((ll[1] * Math.PI) / 180)) / Math.PI) / 2) * n];
}

export interface SatellitePreview {
  /** Neuf tuiles (3 × 3) autour du centre, position en px dans un cadre de 768 × 768, adresse signée. */
  tiles: { left: number; top: number; url: string }[];
  /** Position du centre dans le cadre (px). */
  marker: [number, number];
  zoom: number;
  attribution: string;
}

/**
 * `satellite()` du bilan (flow-v62) : les 3 × 3 tuiles satellite autour du
 * centre calculé au zoom min(18, maxzoom), le centre marqué « Centre H-GEO ».
 * Le descripteur et les adresses de tuiles sont vérifiés (service autorisé).
 */
export async function satellitePreview(center: LonLat, key: string): Promise<SatellitePreview> {
  const meta = (await fetchMaptilerJson(`https://${HOST}/maps/satellite/256/tiles.json?key=${encodeURIComponent(key)}`)) as { tiles?: unknown; maxzoom?: unknown; attribution?: unknown };
  const template = Array.isArray(meta.tiles) ? meta.tiles[0] : undefined;
  if (typeof template !== "string") throw new Error("Descripteur sans adresse de tuile");
  const probe = new URL(template.replace("{z}", "0").replace("{x}", "0").replace("{y}", "0"));
  if (probe.protocol !== "https:" || probe.hostname !== HOST) throw new Error("Hôte de tuiles inattendu");
  const z = Math.min(18, Number(meta.maxzoom) || 18);
  const [xf, yf] = mercator(center, z).map((v) => v / 256) as [number, number];
  const cx = Math.floor(xf);
  const cy = Math.floor(yf);
  const tiles: SatellitePreview["tiles"] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const url = allowed(
        template
          .replace("{z}", String(z))
          .replace("{x}", String(cx + dx))
          .replace("{y}", String(cy + dy)),
      );
      url.searchParams.set("key", key);
      tiles.push({ left: (dx + 1) * 256, top: (dy + 1) * 256, url: url.href });
    }
  return { tiles, marker: [(1 + xf - cx) * 256, (1 + yf - cy) * 256], zoom: z, attribution: texteAttribution(meta.attribution) };
}

export interface SatelliteMosaic {
  /** Tuiles à afficher : position et taille en % de la fenêtre 900 × 560, adresse signée. */
  tiles: { left: number; top: number; width: number; height: number; url: string }[];
  /** Sommets du contour dans la fenêtre (px), ou null quand seul le centre est connu. */
  polygon: [number, number][] | null;
  zoom: number;
  /** Origine de la fenêtre en pixels Mercator au zoom retenu (pour projeter d'autres points). */
  origin: [number, number];
  attribution: string;
}

/**
 * `showMap` de h7-app : la mosaïque de tuiles satellite centrée sur le site
 * au zoom qui contient le contour (W 900 × H 560), avec le contour en
 * superposition. Les adresses de tuiles sont vérifiées (service autorisé).
 */
export async function satelliteMosaic(center: LonLat, vertices: LonLat[] | null, key: string): Promise<SatelliteMosaic> {
  const meta = (await fetchMaptilerJson(`https://${HOST}/maps/satellite/256/tiles.json?key=${encodeURIComponent(key)}`)) as { tiles?: unknown; maxzoom?: unknown; attribution?: unknown };
  const template = Array.isArray(meta.tiles) ? meta.tiles[0] : undefined;
  if (typeof template !== "string") throw new Error("Descripteur de carte incomplet");
  allowed(template.replace("{z}", "0").replace("{x}", "0").replace("{y}", "0"));
  const W = 900;
  const H = 560;
  let z = Math.min(19, Number(meta.maxzoom) || 19);
  if (vertices)
    for (; z > 4; z--) {
      const pts = vertices.map((p) => mercator(p, z));
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      if (Math.max(...xs) - Math.min(...xs) < W * 0.6 && Math.max(...ys) - Math.min(...ys) < H * 0.62) break;
    }
  const c = mercator(center, z);
  const origin: [number, number] = [c[0] - W / 2, c[1] - H / 2];
  const x0 = Math.floor(origin[0] / 256);
  const y0 = Math.floor(origin[1] / 256);
  const x1 = Math.floor((origin[0] + W) / 256);
  const y1 = Math.floor((origin[1] + H) / 256);
  const tiles: SatelliteMosaic["tiles"] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const url = allowed(template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)));
      url.searchParams.set("key", key);
      tiles.push({ left: ((x * 256 - origin[0]) / W) * 100, top: ((y * 256 - origin[1]) / H) * 100, width: (256 / W) * 100, height: (256 / H) * 100, url: url.href });
    }
  const polygon = vertices
    ? vertices.map((ll) => {
        const pt = mercator(ll, z);
        return [pt[0] - origin[0], pt[1] - origin[1]] as [number, number];
      })
    : null;
  return { tiles, polygon, zoom: z, origin, attribution: texteAttribution(meta.attribution) };
}

/**
 * Texte brut de l'attribution fournie par le serveur de tuiles (donnée tierce, HTML possible).
 * Lue dans un document inerte (DOMParser) : aucune balise n'est exécutée ni chargée, contrairement à un
 * `innerHTML` sur un élément du document courant (ex. `<img onerror>`). Audit du 24.12.2026.
 */
export function texteAttribution(attribution: unknown): string {
  const brut = String(attribution ?? "© MapTiler");
  const texte = typeof DOMParser !== "undefined"
    ? new DOMParser().parseFromString(brut, "text/html").body.textContent
    : brut.replace(/<[^>]*>/g, "");
  return (texte || "© MapTiler").trim();
}

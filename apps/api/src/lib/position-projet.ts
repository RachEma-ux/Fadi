/**
 * Position du terrain d'un projet : lue par qui a le droit d'export (propriétaire, éditeur, lecteur à qui il est accordé),
 * retirée par le serveur pour les autres comptes (lecteur sans export, accès support).
 *
 * Refus par défaut. La garde est posée à l'entrée de toutes les routes `/projects/:projectId/…` ; elle ne laisse passer
 * que ce que `position-formes.ts` déclare : les champs nommés d'une réponse JSON, et les seuls envois classés. Un champ
 * non déclaré est retiré, une route ou un format non déclaré est refusé avec son motif. Un compte qui voit la position
 * reçoit la réponse d'origine, sans aucun passage par ces règles.
 *
 * Restent la forme du terrain, ses côtés et sa surface, en repère **local** : les coordonnées cadastrales sont ramenées à
 * l'origine du projet (`local = cadastral − origineLocale`), ce que la réponse dit par son système « repère local ».
 */
import type { NextFunction, Request, Response } from "express";
import type { QueryResultRow } from "pg";
import { FORMAT_MANIFESTE_REFERENCE_SITE, manifesteReferenceSite } from "@parcours/domain-model";
import { imageSansMetadonnees, photoSansMetadonnees, texteSitue } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { AGENTS, champsServis, COMMUNS, DOCUMENTS, FORMES, RETIRES, type Document, type Forme } from "./position-formes.js";
import { requeteDeProjet } from "./requete-projet.js";

export type Origine = readonly [number, number];
type Json = Record<string, unknown>;

export const REPERE_LOCAL = "repère local";
export const POSITION_MASQUEE = "Position non montrée par le propriétaire.";
export const NOM_MASQUE = "Nom non montré";
const NOMS = new Set(["name", "nom", "projectName", "projectLabel"]);
/** Au-delà de cette distance (m) de l'origine du projet, un couple de nombres n'est pas une coordonnée de son terrain. */
const PORTEE = 20_000;

/** Champs retirés dont l'écran attend un texte, vide dans ce cas ; les autres valent `null`. */
const VIDEES = new Set(["parcelNumber", "commune", "sourceFile", "sourceFilename"]);
const SYSTEMES = new Set(["crs", "sourceCrs"]);
/** Dictionnaires dont les clés sont nommées par une personne ou par un fichier lu, jamais des identifiants. */
const CLES_NOMMEES = new Set(["proprietes", "custom"]);
const CLE_SITUEE = /lat|lon|lng|gps|coord|adress|address|commune|cadast|parcel|g[eé]o|epsg|crs|lieu|ville|city|quartier|region|pays|country|site/i;

/** Propriété écrite en deux champs, son nom puis sa valeur : la valeur suit ce que le nom annonce. */
const NOM_SITUE = /(?<!\p{L})(lat|latitude|lon|lng|longitude|gps|wgs ?84|coord\p{L}*|adresses?|address|commune|cadast\p{L}*|epsg|crs|titre foncier|(?:num[eé]ro|n°|r[eé]f\p{L}*)\s*(?:de|du|la|cadastr\p{L}*|\s)*parcelle)(?!\p{L})/iu;
const PORTE_NOM = ["nom", "name", "cle", "label", "libelle"], PORTE_VALEUR = ["valeur", "value"];

/** Morceau de texte où un nom de fichier peut tenir, puis ce morceau jusqu'à sa dernière extension géographique. */
const MORCEAU = /[^\\/:*?"<>|\n]+/g;
const FICHIER_GEOGRAPHIQUE = /^.*\.(kml|kmz|geojson|dxf|shp|gpx|ifc)\b/is;
const estObjet = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const jour = (v: unknown): string | null => {
  const d = typeof v === "string" ? new Date(v) : v instanceof Date ? v : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }) : null;
};

/** Nom de système de repérage sans aucune valeur : « Villa Lambert » est un nom, pas une position. */
const SYSTEME_SEUL = /(?<!\d\s{0,2})\b(NGF|NGM|EGM|Lambert|Merchich|UTM)\b(?!\D{0,4}\d{2})/gi;
const situe = (t: string): boolean => /[\d:.+]/.test(t) && texteSitue(t.replace(SYSTEME_SEUL, ""));

/** « (estimé) » qualifie une valeur, il ne dit rien du lieu : il reste à côté d'un texte masqué. Ni « non estimé », ni « surestimé ». */
const ESTIME = /(?<!\p{L})(?<!(?:non|pas|encore|jamais|plus|ni|sous)[\s-]+)estimée?s?(?!\p{L})/iu;
const masqueDe = (t: string, masque: string): string => ((masque === NOM_MASQUE || masque === POSITION_MASQUEE) && ESTIME.test(t) ? `${masque} (estimé)` : masque);

/** Un nom de fichier géographique dit souvent où est le terrain : il devient son type et sa date. */
function texteSansPosition(t: string, date: string | null, masque = POSITION_MASQUEE): string {
  // Un nom de fichier dérivé d'un nom de projet remplace les espaces et les virgules par des traits.
  if (situe(t) || (t.includes("_") && situe(t.replace(/_+/g, ", ")))) return masqueDe(t, masque);
  return t.replace(MORCEAU, (m) => m.replace(FICHIER_GEOGRAPHIQUE, (_nom, type: string) => `Fichier ${type.toUpperCase()}${date ? ` du ${date}` : ""}`));
}

/** Nom de projet montré à un compte dont le droit n'est pas encore connu (invitation, revue externe, courriel). */
export const nomSansPosition = (nom: string): string => texteSansPosition(nom, null, NOM_MASQUE);

/** Au-delà, une suite de caractères sans espace est un fichier encodé : sa position éventuelle ne se lit pas. */
const ENCODE_MAX = 2_000;
/** Image ou texte composé (SVG, HTML) : ses textes suivent la règle des noms, ses images perdent leurs métadonnées. */
export function documentSansPosition(t: string): string {
  return t
    .replace(/<metadata\b[\s\S]*?<\/metadata\s*>|<!--[\s\S]*?-->/gi, "")
    .replace(/data:[\w.+-]+\/[\w.+-]+[^"'()\s<>]*/g, (d) => imageSansMetadonnees(d) ?? "data:,")
    .replace(/>([^<>]+)</g, (_t, texte: string) => `>${texteSansPosition(texte, null, NOM_MASQUE)}<`)
    .replace(/\b(aria-label|title|alt|desc|data-[\w-]+)=(["'])(.*?)\2/g, (_t, nom: string, g: string, texte: string) => `${nom}=${g}${texteSansPosition(texte, null, NOM_MASQUE)}${g}`);
}

/**
 * Copie de `corps` réduite aux champs déclarés, sans la position. `origines` : origines connues du projet, la première
 * étant celle du modèle.
 */
export function sansPosition(corps: unknown, origines: readonly Origine[], forme: Pick<Forme, "champs" | "dictionnaires" | "avec"> = {}): unknown {
  const { champs, dictionnaires } = champsServis(forme);
  const permis = (k: string) => COMMUNS.has(k) || champs.has(k);
  const proche = (x: number, y: number, connues: readonly Origine[]): Origine | undefined =>
    connues.find(([ox, oy]) => Math.abs(x - ox) < PORTEE && Math.abs(y - oy) < PORTEE && Math.hypot(ox, oy) > 2 * PORTEE);
  /** Un couple en coordonnées projetées sans origine connue ne se ramène à rien : il n'est pas servi. */
  const projete = (x: number, y: number) => Math.min(Math.abs(x), Math.abs(y)) > PORTEE;
  const nombre = (v: unknown): number => (typeof v === "string" && /^\s*[-−+]?\d+(?:[.,]\d+)?\s*$/.test(v) ? Number(v.replace("−", "-").replace(",", ".")) : estNombre(v) ? v : NaN);

  const visiter = (v: unknown, connues: readonly Origine[], cle: string, date: string | null): unknown => {
    if (typeof v === "string") {
      if (v.startsWith("data:")) return imageSansMetadonnees(v);
      if (v.includes("</")) return documentSansPosition(v);
      if (v.length > ENCODE_MAX && !/\s/.test(v)) return null;
      return texteSansPosition(v, date, NOMS.has(cle) ? NOM_MASQUE : POSITION_MASQUEE);
    }
    if (Array.isArray(v)) {
      if ((v.length === 2 || v.length === 3) && v.every(estNombre)) {
        const o = proche(v[0]!, v[1]!, connues);
        if (o) return [v[0]! - o[0], v[1]! - o[1], ...v.slice(2)];
        if (projete(v[0]!, v[1]!)) return null;
      } else if (v.length > 3 && v.length % 2 === 0 && v.every(estNombre)) {
        // Suite plate `[x1, y1, x2, y2…]` ou emprise `[minx, miny, maxx, maxy]`.
        const o = proche(v[0]!, v[1]!, connues);
        if (o) return v.map((n, i) => n - o[i % 2]!);
        if (projete(v[0]!, v[1]!)) return null;
      }
      return v.map((x) => visiter(x, connues, cle, date));
    }
    if (!estObjet(v)) return v;
    if (typeof v["toJSON"] === "function") return visiter((v["toJSON"] as () => unknown)(), connues, cle, date);

    if (v["genre"] === "parcelle-juridique") return null;
    // Fichier de l'outil Parcelle, gardé tel quel dans le modèle : il n'est fait que de coordonnées.
    if (Array.isArray(v["points"]) && "crs" in v) return null;
    const origine = v["origineLocale"];
    const ici = estObjet(origine) && estNombre(origine["x"]) && estNombre(origine["y"]) ? [[origine["x"], origine["y"]] as const, ...connues] : connues;
    const ajout = jour(v["addedAt"] ?? v["createdAt"] ?? v["at"]) ?? date;
    const libre = dictionnaires.has(cle), copie: Json = {};
    for (const [k, x] of Object.entries(v)) {
      if (RETIRES.has(k)) copie[k] = VIDEES.has(k) ? "" : null;
      else if (SYSTEMES.has(k)) copie[k] = typeof x === "string" && x ? REPERE_LOCAL : null;
      else if (permis(k) || (libre && !situe(k) && !(CLES_NOMMEES.has(cle) && CLE_SITUEE.test(k)))) copie[k] = visiter(x, ici, k, ajout);
    }
    // Un point dit cadastral est toujours ramené au repère local, même sans origine connue.
    const x = nombre(v["x"]), y = nombre(v["y"]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const o = proche(x, y, ici) ?? (v["frame"] === "cadastral" ? ici[0] ?? [x, y] as const : undefined);
      if (o) Object.assign(copie, { x: x - o[0], y: y - o[1] });
      else if (projete(x, y)) Object.assign(copie, { x: null, y: null });
    }
    if (PORTE_NOM.some((k) => typeof v[k] === "string" && NOM_SITUE.test(v[k] as string))) for (const k of PORTE_VALEUR) if (k in copie) copie[k] = typeof v[k] === "string" ? POSITION_MASQUEE : null;
    if ("geo" in v) copie["geo"] = estObjet(v["geo"]) && "center" in v["geo"] ? { points: null, center: null, source: POSITION_MASQUEE, hypothesis: true } : null;
    if (estObjet(v["elevation"])) copie["elevation"] = null;
    // Données du site déclarées : la source et la note sont des phrases libres.
    if ("approachStatus" in v && "note" in v) Object.assign(copie, { source: "", note: "" });
    if (cle === "setback") copie["rule"] = "";
    // Une parcelle porte souvent son numéro dans son nom, et une pièce du site son lieu.
    if ("parcelNumber" in v && "boundaryCount" in v) copie["name"] = "Parcelle";
    if (cle === "parcelles" && "nom" in v) copie["nom"] = "Parcelle";
    // Le nom d'une zone d'étude est libre et porte souvent un numéro de parcelle, qui ne se reconnaît pas ; sa surface reste.
    if (cle === "zoneEtude" && "nom" in v) copie["nom"] = NOM_MASQUE;
    if (v["kind"] === "parcelle" && "label" in v) Object.assign(copie, { label: "Parcelle", detail: null });
    if ("siteObservations" in v || ("approachStatus" in objet(v["observations"]) && "parcel" in v)) copie["positionMasquee"] = true;
    return copie;
  };
  return visiter(corps, origines, "", null);
}
const objet = (v: unknown): Json => (estObjet(v) ? v : {});

interface Lecture extends QueryResultRow { voit: boolean; origine: { x: unknown; y: unknown } | null; bornes: { x: unknown; y: unknown }[] }

/** Droit du compte et repères du projet ; `null` : projet inconnu, la route répond. */
async function lire(projet: string, compte: string): Promise<{ voit: boolean; origines: Origine[] } | null> {
  const r = await pool.query<Lecture>(
    `SELECT p.owner_id = $2 OR coalesce(a.role = 'editeur' OR a.can_export, false) AS voit, s.parcelle -> 'origineLocale' AS origine,
            ARRAY(SELECT pa.data -> 'points' -> 0 FROM parcels pa WHERE pa.project_id = p.id AND jsonb_typeof(pa.data -> 'points' -> 0) = 'object') AS bornes
       FROM projects p
       LEFT JOIN project_effective_access a ON a.project_id = p.id AND a.user_id = $2
       LEFT JOIN atelier_site s ON s.project_id = p.id
      WHERE p.id = $1`, [projet, compte]);
  const l = r.rows[0];
  if (!l) return null;
  const origines = [l.origine, ...l.bornes].flatMap((q) => {
    const x = Number(String(q?.x ?? "").replace(",", ".")), y = Number(String(q?.y ?? "").replace(",", "."));
    return q && Number.isFinite(x) && Number.isFinite(y) ? [[x, y] as const] : [];
  });
  return { voit: l.voit, origines };
}

/** Repères du projet tels que la garde les emploie : une même réponse, relue ici, rend la même copie. */
export const originesDuProjet = async (projet: string, compte: string): Promise<readonly Origine[]> => (await lire(projet, compte))?.origines ?? [];

interface RouteDeclaree { readonly forme: Forme; readonly document: Document | undefined }
/** Routes déclarées, la plus précise d'abord : `/bcf` avant `/:observationId`. */
const ROUTES = Object.values(FORMES).flatMap((forme) => forme.routes.map((r) => {
  const [methode = "", chemin = ""] = r.split(" ");
  return { methode, forme, document: DOCUMENTS[r], motif: new RegExp(`^${chemin.replace(/[.]/g, "\\.").replace(/:\w+/g, "[^/]+")}/?$`, "i"), parametres: chemin.split(":").length };
})).sort((a, b) => a.parametres - b.parametres);
/** `chemin` complet, tel que demandé : la suite du routage le raccourcit. */
export const routeDeclaree = (methode: string, chemin: string): RouteDeclaree | undefined =>
  ROUTES.find((r) => r.methode === (methode === "HEAD" ? "GET" : methode) && r.motif.test(chemin));

const REFUS_ROUTE = "Ce contenu peut porter la position du terrain, que le propriétaire ne montre pas : il demande le droit d’export.";
const REFUS_FORMAT = "Ce fichier n’est pas montré : la position du terrain peut s’y trouver et ne sait pas en être retirée. Il demande le droit d’export.";
const TEXTES_COMPOSES = /^(image\/svg\+xml|text\/html|text\/csv)\b/i;

/**
 * Remplace les envois d'une réponse par ceux que la route déclarée permet. `json` rend le corps à servir, ou `undefined`
 * si la route n'est pas déclarée ; `document` classe tout autre envoi (absent : refusé).
 */
function garderEnvois(res: Response, document: Document | undefined, json: ((corps: unknown) => unknown) | null): void {
  const origine = { json: res.json.bind(res), send: res.send.bind(res), write: res.write.bind(res), end: res.end.bind(res), writeHead: res.writeHead.bind(res) };
  let relu = false;
  const tel = () => relu || res.locals["exportAccorde"] === true || document === "copie" || document === "partage";
  /** Nom de fichier, adresse de renvoi et en-têtes libres suivent la même règle que le corps. */
  const entetes = () => {
    for (const nom of res.getHeaderNames()) {
      const v = String(res.getHeader(nom));
      if (nom === "location") res.removeHeader(nom);
      else if (nom === "content-disposition") res.setHeader(nom, texteSansPosition(v.replace(/;\s*filename\*=[^;]*/i, ""), null, "attachment"));
      else if (nom !== "etag" && situe(v)) res.removeHeader(nom);
    }
  };
  const servir = (corps: unknown) => {
    relu = true;
    entetes();
    return origine.send(corps as Parameters<typeof origine.send>[0]);
  };
  const refuser = (message: string) => {
    relu = true;
    for (const h of ["Content-Disposition", "Content-Length", "Content-Type", "Location", "X-Content-SHA256"]) res.removeHeader(h);
    if (res.statusCode < 400) res.status(403);
    return origine.json({ error: "position_masquee", message });
  };
  res.json = (corps) => {
    if (relu || res.locals["exportAccorde"] === true) return origine.json(corps);
    if (!json && res.statusCode < 400) return refuser(REFUS_ROUTE);
    relu = true;
    entetes();
    return origine.json(json ? json(corps) : sansPosition(corps, []));
  };
  res.send = (corps) => {
    if (tel() || corps === undefined) return relu ? origine.send(corps) : servir(corps);
    const octets = Buffer.isBuffer(corps) ? corps : Buffer.from(typeof corps === "string" ? corps : JSON.stringify(corps));
    if (document === "image") {
      const photo = photoSansMetadonnees(octets);
      if (!photo) return refuser(REFUS_FORMAT);
      res.removeHeader("X-Content-SHA256");
      res.type(photo.mime);
      return servir(Buffer.from(photo.octets));
    }
    const type = String(res.getHeader("Content-Type") ?? "");
    if (document !== "compose" || !TEXTES_COMPOSES.test(type)) return refuser(document ? REFUS_FORMAT : REFUS_ROUTE);
    const lu = octets.toString("utf8"), net = /csv/i.test(type) ? lu.replace(/[^;\t\r\n"]+/g, (c) => texteSansPosition(c, null)) : documentSansPosition(lu);
    if (net !== lu) res.removeHeader("X-Content-SHA256");
    return servir(net);
  };
  res.redirect = (() => void refuser(REFUS_ROUTE)) as typeof res.redirect;
  // Une route qui écrit elle-même son flux (pièce rangée hors base) passe par ici.
  res.write = ((...a: Parameters<typeof origine.write>) => {
    if (tel()) {
      if (!relu) entetes();
      relu = true;
      return origine.write(...a);
    }
    refuser(REFUS_ROUTE);
    return false;
  }) as typeof res.write;
  res.end = ((...a: Parameters<typeof origine.end>) => {
    if (res.writableEnded) return res;
    const vide = a[0] === undefined || a[0] === null || typeof a[0] === "function";
    if (!tel() && !vide) return refuser(REFUS_ROUTE);
    if (!relu && !res.headersSent) entetes();
    relu = true;
    return origine.end(...a);
  }) as typeof res.end;
  res.writeHead = ((code: number, ...reste: unknown[]) => {
    if (relu || res.locals["exportAccorde"] === true) return (origine.writeHead as (...a: unknown[]) => Response)(code, ...reste);
    // En-têtes écrits à la main : seul le code est retenu, le corps décide de la suite.
    res.statusCode = code;
    return res;
  }) as typeof res.writeHead;
  res.flushHeaders = () => undefined;
}

/** Chemin demandé, sans sa requête. */
const cheminDe = (req: Request): string => (req.originalUrl ?? "").split("?")[0]!;

/** Garde de position, à monter sur `/projects/:projectId` avant toute route du projet. */
export async function positionReservee(req: Request, res: Response, next: NextFunction): Promise<void> {
  const compte = req.user?.id, projet = (req.params as Record<string, string>)["projectId"];
  const acces = compte && projet ? await lire(projet, compte) : null;
  if (acces && !acces.voit) {
    res.locals["positionMasquee"] = true;
    const route = routeDeclaree(req.method, cheminDe(req));
    garderEnvois(res, route?.document, route && !route.forme.refuse ? (corps) => sansPosition(corps, acces.origines, route.forme) : null);
  }
  if (compte && projet) requeteDeProjet.run({ projet, compte }, () => next());
  else next();
}

/** Projet dont parle un objet d'une réponse hors projet : `projectId`, `project.id`, ou un couple code et nom. */
function projetCite(o: Json, cle: string): string | null {
  const id = o["projectId"] ?? objet(o["project"])["id"] ?? ("code" in o && "name" in o ? o["id"] ?? cle : null);
  return typeof id === "string" && id !== "" ? id : null;
}

/** Noms de projets, par identifiant, pour un compte qui les lit : tels quels s'il voit la position, contrôlés sinon. */
export async function nomsDeProjetsPour(compte: string, projets: readonly (readonly [string, string | null])[]): Promise<Map<string, string>> {
  const ouverts = await ouvertsA(compte, new Set(projets.map(([id]) => id)));
  return new Map(projets.flatMap(([id, nom]) => (nom === null ? [] : [[id, ouverts.has(id) ? nom : nomSansPosition(nom)] as const])));
}
export const nomDeProjetPour = async (projet: string, compte: string, nom: string): Promise<string> => (await nomsDeProjetsPour(compte, [[projet, nom]])).get(projet)!;

/** Manifeste relu champ par champ : une référence d'une autre forme n'est jamais recopiée. */
function manifesteDe(brut: unknown) {
  const recent = estObjet(brut) && brut["format"] === FORMAT_MANIFESTE_REFERENCE_SITE;
  return manifesteReferenceSite(recent ? { ...brut, format: "geodata.reference-site/1" } : brut) ?? null;
}

const sansTexteSitue = <T>(v: T): T => (typeof v === "string" ? texteSansPosition(v, null)
  : Array.isArray(v) ? v.map(sansTexteSitue)
    : estObjet(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sansTexteSitue(x)])) : v) as T;

/**
 * Publication figée d'une étude, sans le site : de sa référence ne reste que le manifeste des lectures (celui des rapports
 * récents, ou le même tiré d'un rapport plus ancien) ; ses périmètres et son territoire sont retirés. Son empreinte
 * porte sur l'original, que le serveur a contrôlé avant : la copie le dit, puisqu'elle ne permet plus de le vérifier.
 */
export function publicationSansSite<T extends { readonly rapport: object }>(publication: T) {
  const rapport = sansTexteSitue(publication.rapport) as Json;
  return {
    ...publication, positionRetiree: true as const, empreinteControlee: true as const,
    rapport: {
      ...rapport,
      ...("referenceSite" in rapport ? { referenceSite: manifesteDe(rapport["referenceSite"]) } : {}), ...("contexteSite" in rapport ? { contexteSite: null } : {}),
      ...(estObjet(rapport["zoneEtude"]) ? { zoneEtude: { nom: NOM_MASQUE, surfaceM2: rapport["zoneEtude"]["surfaceM2"] ?? null } } : {}),
      ...(estObjet(rapport["cadre"]) ? { cadre: { ...rapport["cadre"], territoire: POSITION_MASQUEE } } : {}),
    },
  };
}

/** Publication et conclusions telles que ce compte peut les lire : l'original s'il voit la position du projet. */
export async function publicationPour<T extends { readonly rapport: object }, C>(projet: string, compte: string, publication: T, conclusions: C) {
  return (await ouvertsA(compte, new Set([projet]))).size
    ? { publication, conclusions } : { publication: publicationSansSite(publication), conclusions: sansTexteSitue(conclusions) };
}

/** Copie de `corps` où tout ce qui parle d'un projet dont la position n'est pas ouverte au compte passe par le filtre. */
export function sansPositionDesProjets(corps: unknown, ouverts: ReadonlySet<string>, forme?: Forme): unknown {
  const visiter = (v: unknown, cle: string, dansOuvert: boolean): unknown => {
    if (typeof v === "string") return !dansOuvert && (cle === "projectName" || cle === "projectLabel") ? nomSansPosition(v) : v;
    if (Array.isArray(v)) return v.map((x) => visiter(x, cle, dansOuvert));
    if (!estObjet(v)) return v;
    if (typeof v["toJSON"] === "function") return (v["toJSON"] as () => unknown)();
    const projet = projetCite(v, cle);
    if (projet !== null && !ouverts.has(projet)) return sansPosition(v, [], forme);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visiter(x, k, dansOuvert || projet !== null)]));
  };
  return visiter(corps, "", false);
}

/** Réponse faite par un autre chemin qu'une route du projet (agent d'un compte) : mêmes règles, avec ces formes. */
export async function pourCompte(projet: string, compte: string, corps: unknown, fichiers: readonly string[]): Promise<unknown> {
  const acces = await lire(projet, compte);
  if (acces?.voit) return corps;
  const reunir = (quoi: "champs" | "dictionnaires") => new Set(fichiers.flatMap((f) => [...(FORMES[f]?.[quoi] ?? [])]));
  return sansPosition(corps, acces?.origines ?? [], { champs: new Set([...reunir("champs"), ...AGENTS]), dictionnaires: reunir("dictionnaires") });
}

/** Projets, parmi `cites`, dont ce compte voit la position. */
async function ouvertsA(compte: string, cites: ReadonlySet<string>): Promise<Set<string>> {
  if (!cites.size) return new Set();
  const r = await pool.query<{ id: string }>(
    `SELECT p.id FROM projects p LEFT JOIN project_effective_access a ON a.project_id = p.id AND a.user_id = $2
      WHERE p.id = ANY($1::text[]) AND (p.owner_id = $2 OR a.role = 'editeur' OR a.can_export)`, [[...cites], compte]);
  return new Set(r.rows.map((l) => l.id));
}

/** Même garde pour les réponses qui citent plusieurs projets : historique, notifications, revues, messages, compte. */
export function positionReserveeAilleurs(req: Request, res: Response, next: NextFunction): void {
  const json = res.json.bind(res), envoyer = res.send.bind(res), route = routeDeclaree(req.method, cheminDe(req));
  let relu = false;
  res.json = (corps) => {
    const cites = new Set<string>();
    const relever = (v: unknown, cle: string): void => {
      if (Array.isArray(v)) return v.forEach((x) => relever(x, cle));
      if (!estObjet(v)) return;
      const projet = projetCite(v, cle);
      if (projet !== null) cites.add(projet);
      for (const [k, x] of Object.entries(v)) relever(x, k);
    };
    relever(corps, "");
    relu = true;
    const compte = req.user?.id;
    if (!cites.size || !compte) return json(sansPositionDesProjets(corps, new Set(), route?.forme));
    void ouvertsA(compte, cites).then((ouverts) => json(sansPositionDesProjets(corps, ouverts, route?.forme)), next);
    return res;
  };
  // Photo jointe à une revue : son destinataire n'a pas à recevoir ce que l'appareil y a écrit.
  if (route?.document === "image") res.send = (corps) => {
    if (relu || !Buffer.isBuffer(corps)) return envoyer(corps);
    const photo = photoSansMetadonnees(corps);
    relu = true;
    if (photo) {
      res.removeHeader("X-Content-SHA256");
      return envoyer(Buffer.from(photo.octets));
    }
    for (const h of ["Content-Disposition", "Content-Type", "X-Content-SHA256"]) res.removeHeader(h);
    return res.status(403).json({ error: "position_masquee", message: REFUS_FORMAT });
  };
  next();
}

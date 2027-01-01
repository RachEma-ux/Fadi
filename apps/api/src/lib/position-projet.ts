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
import { FORMAT_MANIFESTE_REFERENCE_SITE, manifesteReferenceSite, PROGRAMME_BUCKET_LABELS, type RapportEconomique, type RapportSite } from "@parcours/domain-model";
import { coupleEcritPresDe, imageSansMetadonnees, normaliserNombres, photoSansMetadonnees, texteSitue, type Modele } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { AGENTS, champsServis, COMMUNS, DOCUMENTS, FORMES, RETIRES, type Document, type Forme } from "./position-formes.js";
import { masquerValeursProposees } from "./position-phrases.js";
import { nomDePropriete, nomSitue, PROPRIETE_MASQUEE, proprieteServie } from "./position-proprietes.js";
import { degresDe } from "./position-degres.js";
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
/** Valeur d'un couple « nom, valeur » : elle suit ce que le nom annonce. */
const PORTE_NOM = ["nom", "name", "cle", "label", "libelle"], PORTE_VALEUR = ["valeur", "value", "valeurs", "values", "nominalValue", "texte", "text", "description"];
/** Commande qui déclare une propriété libre, dans l'Atelier comme dans Studio. */
const DECLARE_PROPRIETE = /(?:^|\.)propriete\.definir$/;
/** Clés dont le nombre est un poids de fichier ou un montant, jamais une coordonnée. */
const QUANTITES = /size|bytes|octets|taille|amount|montant|cout|cost|prix|price|budget|total/i;
const UNITE_DE_QUANTITE = /^(?:m[²³23]|ha|kg|t|l|k?Wh?|DHS?|MAD|€|EUR|CHF|\$|%)(?!\p{L})/iu;
const GEOGRAPHIQUE = 0.02;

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

/** Origine en degrés, rangée à la suite des origines projetées. */
const enDegres = ([a, b]: Origine): boolean => Math.abs(a) <= 180 && Math.abs(b) <= 90;
/** Rangée après les origines d'un projet dont les degrés ne sont pas connus : un nombre écrit comme des degrés est alors douteux. */
const DEGRES_INCONNUS: Origine = [NaN, NaN];
/** Nombre à `decimales` chiffres après la virgule, sur un axe en degrés connu, ou assez précis pour en être un si aucun ne l'est. */
const degresEcrits = (n: number, decimales: number, connues: readonly Origine[]): boolean => Math.abs(n) <= 180
  && ((decimales >= 4 && connues.some((o) => enDegres(o) && o.some((axe) => Math.abs(Math.abs(n) - Math.abs(axe)) < GEOGRAPHIQUE))) || (decimales >= 5 && connues.some(([a]) => Number.isNaN(a))));
const decimalesDe = (n: number): number => (/\.(\d+)$/.exec(String(n))?.[1] ?? "").length;
/** Un seul axe suffit à situer : ce nombre est-il à portée de l'un des deux axes d'une origine connue du projet ? */
const demiCoordonnee = (n: number, connues: readonly Origine[]): boolean =>
  connues.some((o) => o.some((axe) => Math.abs(axe) > 2 * PORTEE && Math.abs(Math.abs(n) - Math.abs(axe)) < PORTEE));
/** Couple en degrés proche du terrain, dans un ordre ou dans l'autre. */
const enDegresProches = (x: number, y: number, connues: readonly Origine[]): boolean => connues.some((o) => enDegres(o)
  && [[x, y], [y, x]].some(([a, b]) => Math.abs(a! - o[0]) < GEOGRAPHIQUE && Math.abs(b! - o[1]) < GEOGRAPHIQUE));
/** Nombre à six ou sept chiffres, seul ou par milliers, ou nombre à quatre décimales au moins. Un prix ou une surface n'en est pas. */
const NOMBRE_ECRIT = /(?<![\w.,-])[-−+]?(\d{1,3}(?:[ '’\u00a0\u202f]\d{3}){1,2}|\d{1,3}(?=[.,]\d{4})|\d{5,7})([.,]\d+)?(?![\w-])(?!\s*(?:m[²³23]|ha\b|kg\b|DHS?\b|MAD\b|dirhams?\b|€|EUR\b|CHF\b|\$|%))/gi;
function porteUneCoordonnee(brut: string, connues: readonly Origine[]): boolean {
  const t = normaliserNombres(brut);
  if (coupleEcritPresDe(t, connues.filter(enDegres))) return true;
  if (!connues.length || !/\d{3}/.test(t)) return false;
  return [...t.matchAll(NOMBRE_ECRIT)].some((m) => {
    const n = Number(m[1]!.replace(/\D/g, "") + (m[2] ?? "").replace(",", "."));
    return demiCoordonnee(n, connues) || degresEcrits(n, (m[2]?.length ?? 1) - 1, connues);
  });
}

/** « (estimé) » qualifie une valeur, il ne dit rien du lieu : il reste à côté d'un texte masqué. Ni « non estimé », ni « surestimé ». */
const ESTIME = /(?<!\p{L})(?<!(?:non|pas|encore|jamais|plus|ni|sous)[\s-]+)estimée?s?(?!\p{L})/iu;
const masqueDe = (t: string, masque: string): string => ((masque === NOM_MASQUE || masque === POSITION_MASQUEE) && ESTIME.test(t) ? `${masque} (estimé)` : masque);

/** Un nom de fichier géographique dit souvent où est le terrain : il devient son type et sa date. */
function texteSansPosition(t: string, date: string | null, masque = POSITION_MASQUEE, connues: readonly Origine[] = []): string {
  // Un nom de fichier dérivé d'un nom de projet remplace les espaces et les virgules par des traits.
  if (situe(t) || (t.includes("_") && situe(t.replace(/_+/g, ", "))) || porteUneCoordonnee(t, connues)) return masqueDe(t, masque);
  return t.replace(MORCEAU, (m) => m.replace(FICHIER_GEOGRAPHIQUE, (_nom, type: string) => `Fichier ${type.toUpperCase()}${date ? ` du ${date}` : ""}`));
}

/** Nom de projet montré à un compte dont le droit n'est pas encore connu (invitation, revue externe, courriel). */
export const nomSansPosition = (nom: string): string => texteSansPosition(nom, null, NOM_MASQUE, [DEGRES_INCONNUS]);

/** Au-delà, une suite de caractères sans espace est un fichier encodé : sa position éventuelle ne se lit pas. */
const ENCODE_MAX = 2_000;
/** Image ou texte composé (SVG, HTML) : ses textes suivent la règle des noms, ses images perdent leurs métadonnées. */
export function documentSansPosition(t: string, connues: readonly Origine[] = []): string {
  const texte = (x: string) => texteSansPosition(x, null, NOM_MASQUE, connues);
  return t
    .replace(/<metadata\b[\s\S]*?<\/metadata\s*>|<!--[\s\S]*?-->/gi, "")
    .replace(/data:[\w.+-]+\/[\w.+-]+[^"'()\s<>]*/g, (d) => imageSansMetadonnees(d) ?? "data:,")
    // Une tuile de carte dit où elle est par son adresse, comme un lien vers une carte.
    .replace(/(?:https?:)?\/\/[^"'()\s<>]+/gi, (u) => (TUILE.test(u) || situe(u.replace(/%2C/gi, ",")) ? "#" : u))
    .replace(/>([^<>]+)</g, (_t, x: string) => `>${texte(x)}<`)
    .replace(/\b(aria-label|title|alt|desc|data-[\w-]+)=(["'])(.*?)\2/g, (_t, nom: string, g: string, x: string) => `${nom}=${g}${texte(x)}${g}`);
}
const TUILE = /\/\d{1,2}\/\d+\/\d+(?:@\dx)?(?:\.\w+)?(?:[?#]|$)|[?&](?:bbox|center|centre|ll|q|x|y|z|tilematrix)=/i;

/**
 * Copie de `corps` réduite aux champs déclarés, sans la position. `origines` : origines connues du projet, la première
 * étant celle du modèle.
 */
export function sansPosition(corps: unknown, origines: readonly Origine[], forme: Pick<Forme, "champs" | "dictionnaires" | "phrases" | "avec"> = {}): unknown {
  const { champs, dictionnaires, phrases } = champsServis(forme);
  const permis = (k: string) => COMMUNS.has(k) || champs.has(k);
  const proche = (x: number, y: number, connues: readonly Origine[]): Origine | undefined =>
    connues.find(([ox, oy]) => Math.abs(x - ox) < PORTEE && Math.abs(y - oy) < PORTEE && Math.hypot(ox, oy) > 2 * PORTEE);
  /** Un couple en coordonnées projetées sans origine connue ne se ramène à rien : il n'est pas servi. */
  const projete = (x: number, y: number) => Math.min(Math.abs(x), Math.abs(y)) > PORTEE;
  const nombre = (v: unknown): number => (typeof v === "string" && /^\s*[-−+]?\d+(?:[.,]\d+)?\s*$/.test(v) ? Number(v.replace("−", "-").replace(",", ".")) : estNombre(v) ? v : NaN);

  /** Propriété déjà relue (`copie`), sans sa valeur si son nom n'est pas de ceux que l'application connaît. */
  const propriete = (nom: unknown, v: Json, copie: Json): Json => {
    if (typeof v["source"] === "string" && v["source"] && "source" in copie) copie["source"] = PROPRIETE_MASQUEE;
    if (proprieteServie(nom, v["valeur"])) return copie;
    const { unite: _unite, ...reste } = copie;
    return { ...reste, valeur: PROPRIETE_MASQUEE };
  };
  /** Dictionnaire de propriétés : `{ nom: { valeur, unite, provenance } }`, ou `{ nom: valeur }`. */
  const proprietes = (v: Json, connues: readonly Origine[], date: string | null): Json => Object.fromEntries(Object.entries(v).flatMap(([nom, x]) => {
    if (situe(nom) || !nomDePropriete(nom)) return [];
    if (estObjet(x)) return [[nom, propriete(nom, x, visiter(x, connues, "valeur", date) as Json)]];
    // Compte tenu par l'application sous le même mot (« proprietes: { exported: 3 } »).
    if (permis(nom) && Number.isInteger(x)) return [[nom, visiter(x, connues, nom, date)]];
    return [[nom, proprieteServie(nom, x) ? visiter(x, connues, "valeur", date) : PROPRIETE_MASQUEE]];
  }));

  const visiter = (v: unknown, connues: readonly Origine[], cle: string, date: string | null): unknown => {
    if (typeof v === "string") {
      if (v.startsWith("data:")) return imageSansMetadonnees(v);
      if (v.includes("</")) return documentSansPosition(v, connues);
      if (v.length > ENCODE_MAX && !/\s/.test(v)) return null;
      return texteSansPosition(v, date, NOMS.has(cle) ? NOM_MASQUE : POSITION_MASQUEE, connues);
    }
    // Un dessin est fait de mètres à toutes décimales : en degrés, seul un nombre donné pour lui-même est relu.
    if (estNombre(v)) return (!QUANTITES.test(cle) && demiCoordonnee(v, connues)) || (PORTE_VALEUR.includes(cle) && degresEcrits(v, decimalesDe(v), connues)) ? null : v;
    if (Array.isArray(v)) {
      if ((v.length === 2 || v.length === 3) && v.every(estNombre)) {
        const o = proche(v[0]!, v[1]!, connues);
        if (o) return [v[0]! - o[0], v[1]! - o[1], ...v.slice(2)];
        if (projete(v[0]!, v[1]!) || enDegresProches(v[0]!, v[1]!, connues)) return null;
      } else if (v.length > 3 && (v.length % 2 === 0 || v.length % 3 === 0) && v.every(estNombre)) {
        // Suite plate `[x1, y1, x2, y2…]`, emprise `[minx, miny, maxx, maxy]`, ou triplets `[x1, y1, z1, x2, y2, z2…]`.
        const o = proche(v[0]!, v[1]!, connues);
        const pas = o && [2, 3].find((n) => v.length % n === 0 && proche(v[n]!, v[n + 1]!, [o]));
        if (o) return pas ? v.map((n, i) => n - (o[i % pas] ?? 0)) : null;
        if (projete(v[0]!, v[1]!) || enDegresProches(v[0]!, v[1]!, connues)) return null;
      }
      return v.map((x) => visiter(x, connues, cle, date));
    }
    if (!estObjet(v)) return v;
    if (typeof v["toJSON"] === "function") return visiter((v["toJSON"] as () => unknown)(), connues, cle, date);

    if (v["genre"] === "parcelle-juridique") return null;
    // Comparaison de versions : les noms de propriétés suivent la règle du modèle ; leur nombre reste juste.
    if (v["genre"] === "proprietes") {
      const noms = (x: unknown) => (Array.isArray(x) ? x.map((n) => (typeof n === "string" && !situe(n) && nomDePropriete(n) ? n : NOM_MASQUE)) : []);
      return { genre: "proprietes", ajoutes: noms(v["ajoutes"]), supprimes: noms(v["supprimes"]), modifies: noms(v["modifies"]) };
    }
    // Fichier de l'outil Parcelle, gardé tel quel dans le modèle : il n'est fait que de coordonnées.
    if (Array.isArray(v["points"]) && "crs" in v) return null;
    const origine = v["origineLocale"];
    const ici = estObjet(origine) && estNombre(origine["x"]) && estNombre(origine["y"]) ? [[origine["x"], origine["y"]] as const, ...connues] : connues;
    const ajout = jour(v["addedAt"] ?? v["createdAt"] ?? v["at"]) ?? date;
    if (cle === "proprietes" && !("nom" in v)) return proprietes(v, connues, date);
    // Répartition d'un programme : ses parts, par famille d'espaces connue.
    if (cle === "custom") return Object.fromEntries(Object.entries(v).filter(([k, x]) => k in PROGRAMME_BUCKET_LABELS && estNombre(x)));
    const libre = dictionnaires.has(cle), copie: Json = {};
    const quantite = [v["unit"], v["unite"], v["devise"]].some((u) => typeof u === "string" && UNITE_DE_QUANTITE.test(u));
    for (const [k, x] of Object.entries(v)) {
      if (RETIRES.has(k)) copie[k] = VIDEES.has(k) ? "" : null;
      else if (SYSTEMES.has(k)) copie[k] = typeof x === "string" && x ? REPERE_LOCAL : null;
      else if (typeof x === "string" && phrases.has(k)) copie[k] = PROPRIETE_MASQUEE;
      else if (permis(k) || (libre && !situe(k))) copie[k] = quantite && estNombre(x) ? x : visiter(x, ici, k, ajout);
    }
    if (phrases.size) masquerValeursProposees(v, copie);
    // Un point dit cadastral est toujours ramené au repère local, même sans origine connue.
    const x = nombre(v["x"]), y = nombre(v["y"]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const o = proche(x, y, ici) ?? (v["frame"] === "cadastral" ? ici.find((c) => !enDegres(c) && !Number.isNaN(c[0])) ?? [x, y] as const : undefined);
      if (o) Object.assign(copie, { x: x - o[0], y: y - o[1] });
      else if (projete(x, y) || enDegresProches(x, y, ici)) Object.assign(copie, { x: null, y: null });
    }
    // Une propriété libre se reconnaît à sa commande, à l'objet qu'elle vise, ou à sa provenance.
    if (DECLARE_PROPRIETE.test(String(v["type"] ?? v["toolId"] ?? "")) && estObjet(copie["params"])) copie["params"] = propriete(objet(v["params"])["nom"], objet(v["params"]), copie["params"]);
    if (typeof v["nom"] === "string" && "valeur" in v && (cle === "proprietes" || "cibleId" in v || "provenance" in v)) return propriete(v["nom"], v, copie);
    // Classer un objet dans un système saisi librement revient à le nommer : son code suit la règle des propriétés.
    if (typeof v["systeme"] === "string" && "code" in v && !proprieteServie(`classification:${v["systeme"]}`, v["code"])) for (const k of ["code", "libelle"]) if (typeof copie[k] === "string") copie[k] = PROPRIETE_MASQUEE;
    const annonce = [...PORTE_NOM.map((k) => v[k]), objet(v["metrique"])["nom"]];
    if (annonce.some((n) => typeof n === "string" && nomSitue(n))) for (const k of PORTE_VALEUR) if (k in copie && !PORTE_NOM.includes(k)) copie[k] = typeof v[k] === "string" ? POSITION_MASQUEE : null;
    if ("geo" in v) copie["geo"] = estObjet(v["geo"]) && "center" in v["geo"] ? { points: null, center: null, source: POSITION_MASQUEE, hypothesis: true } : null;
    if (estObjet(v["elevation"])) copie["elevation"] = null;
    // Données du site déclarées : la source et la note sont des phrases libres.
    if ("approachStatus" in v && "note" in v) Object.assign(copie, { source: "", note: "" });
    // Espace repris du programme : sa note est une phrase libre, qui peut nommer le lieu.
    if ("exampleId" in v && typeof v["notes"] === "string") copie["notes"] = PROPRIETE_MASQUEE;
    // Empreinte de la parcelle transmise : elle permettrait d'en vérifier une devinée.
    if (cle === "transmission" && "signature" in copie) copie["signature"] = null;
    // Empreinte du document entier d'une fusion, valeurs masquées comprises.
    if (cle === "fusion" && "empreinte" in copie) copie["empreinte"] = null;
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

interface Borne { x: unknown; y: unknown; crs?: unknown }
interface Lecture extends QueryResultRow { voit: boolean; origine: Borne | null; crs: unknown; bornes: Borne[]; geographique: { latitude?: unknown; longitude?: unknown } | null }
const enNombre = (v: unknown): number => (v === null || v === undefined || v === "" ? NaN : Number(String(v).replace(",", ".")));

export interface PointDuProjet { readonly crs: unknown; readonly point: Origine }
/** Origine et bornes d'un projet, dans leur système. */
const pointsDe = (l: Lecture): PointDuProjet[] => [l.origine && { ...l.origine, crs: l.crs ?? l.origine.crs }, ...l.bornes].flatMap((q) => {
    const x = enNombre(q?.x), y = enNombre(q?.y);
    return q && Number.isFinite(x) && Number.isFinite(y) ? [{ crs: q.crs, point: [x, y] as Origine }] : [];
  });
/** Les mêmes en degrés, avec le point déclaré à l'étape 01. */
async function degresDuProjet(l: Lecture, points: readonly PointDuProjet[]): Promise<Origine[]> {
  const declare: Origine = [enNombre(l.geographique?.longitude), enNombre(l.geographique?.latitude)];
  return [...await degresDe(points), ...(declare.every(Number.isFinite) ? [declare] : [])];
}

/** Repères d'un projet et droit de `$2` à les voir. */
const LECTURE = `SELECT p.owner_id = $2 OR coalesce(a.role = 'editeur' OR a.can_export, false) AS voit, s.parcelle -> 'origineLocale' AS origine, s.parcelle ->> 'crs' AS crs,
    p.site_observations -> 'geographic' AS geographique,
   ARRAY(SELECT (pa.data -> 'points' -> 0) || jsonb_build_object('crs', pa.data -> 'crs') FROM parcels pa WHERE pa.project_id = p.id AND jsonb_typeof(pa.data -> 'points' -> 0) = 'object') AS bornes
   FROM projects p
   LEFT JOIN project_effective_access a ON a.project_id = p.id AND a.user_id = $2
   LEFT JOIN atelier_site s ON s.project_id = p.id
  WHERE p.id = $1`;
/** Droit du compte et repères du projet ; `null` : projet inconnu, la route répond. */
async function lire(projet: string, compte: string): Promise<{ voit: boolean; origines: Origine[] } | null> {
  const r = await pool.query<Lecture>(LECTURE, [projet, compte]);
  const l = r.rows[0];
  if (!l) return null;
  const points = pointsDe(l), projetees = points.map((q) => q.point);
  // Qui voit la position reçoit la réponse d'origine : rien d'autre à chercher pour lui.
  if (l.voit) return { voit: true, origines: projetees };
  // Les degrés à la suite : une carte ou un nom peut les porter.
  const degres = await degresDuProjet(l, points);
  if (projetees.length && !degres.length) degres.push(DEGRES_INCONNUS);
  return { voit: false, origines: [...projetees, ...degres] };
}

/**
 * Degrés auxquels comparer les textes d'une Planche montrée dans ce projet : ceux du projet et ceux qu'elle déclare.
 * `null` : le projet n'a pas de lieu, ou l'auteur n'en voit pas la position ; rien ne lui est alors comparé.
 */
export async function degresDuLieuMontre(auteur: string, projet: string, planche: string): Promise<readonly Origine[] | null> {
  const [l] = (await pool.query<Lecture>(LECTURE, [projet, auteur])).rows;
  const connus = l?.voit ? await degresDuProjet(l, pointsDe(l)) : [];
  if (!connus.length) return null;
  const r = await pool.query<Pick<Trace, "lieu">>("SELECT planche_lieu(modele) AS lieu FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [auteur, planche]);
  return [...connus, ...(r.rows[0] ? (await lieuTrace(r.rows[0].lieu)).degres : [])];
}

/** Projets dont ce compte voit la position, parmi `cites`. */
export const projetsOuverts = (compte: string, cites: readonly string[]): Promise<ReadonlySet<string>> => ouvertsA(compte, new Set(cites));

/** Au-delà de cette distance (m), deux points projetés ne désignent pas le même site. */
const MEME_SITE = 2_000;
export interface Lieu { readonly degres: readonly Origine[]; readonly projetes: readonly Origine[] }
async function lieuDe(points: readonly PointDuProjet[]): Promise<Lieu> {
  const projetes = points.filter((q) => q.crs !== EN_DEGRES);
  return { degres: [...points.filter((q) => q.crs === EN_DEGRES).map((q) => q.point), ...await degresDe(projetes)], projetes: projetes.map((q) => q.point) };
}
const memeSite = (a: Lieu, b: Lieu): boolean => a.degres.some(([x, y]) => enDegresProches(x, y, b.degres))
  || a.projetes.some(([x, y]) => b.projetes.some(([e, n]) => Math.hypot(x - e, y - n) < MEME_SITE));

/** Projets dont ce compte voit la position et dont le site est à l'un de ces points. Un projet qu'il ne voit pas n'est jamais comparé. */
export async function projetsAuSite(compte: string, points: readonly PointDuProjet[]): Promise<string[]> {
  if (!points.length) return [];
  const r = await pool.query<Lecture & { id: string }>(
    `SELECT p.id, true AS voit, s.parcelle -> 'origineLocale' AS origine, s.parcelle ->> 'crs' AS crs, p.site_observations -> 'geographic' AS geographique,
            ARRAY(SELECT (pa.data -> 'points' -> 0) || jsonb_build_object('crs', pa.data -> 'crs') FROM parcels pa WHERE pa.project_id = p.id AND jsonb_typeof(pa.data -> 'points' -> 0) = 'object') AS bornes
       FROM projects p
       LEFT JOIN project_effective_access a ON a.project_id = p.id AND a.user_id = $1
       LEFT JOIN atelier_site s ON s.project_id = p.id
      WHERE p.owner_id = $1 OR a.role = 'editeur' OR a.can_export`, [compte]);
  const lieu = await lieuDe(points), proches: string[] = [];
  for (const l of r.rows) {
    const site = pointsDe(l);
    if (memeSite(lieu, { degres: await degresDuProjet(l, site), projetes: site.map((q) => q.point) })) proches.push(l.id);
  }
  return proches;
}

interface Trace extends QueryResultRow { planche: string; projet: string; lieu: { longitude?: number; latitude?: number; e?: number; n?: number; systeme?: string } }
const lireTraces = async (compte: string): Promise<Trace[]> => (await pool.query<Trace>("SELECT planche_id AS planche, projet_id AS projet, lieu FROM planches_projets_traces WHERE proprietaire_id = $1 AND NOT propre_supprime", [compte])).rows;
const lieuTrace = ({ longitude, latitude, e, n, systeme }: Trace["lieu"]): Promise<Lieu> => lieuDe([
  ...(estNombre(longitude) && estNombre(latitude) ? [{ crs: EN_DEGRES, point: [longitude, latitude] as const }] : []),
  ...(estNombre(e) && estNombre(n) ? [{ crs: systeme, point: [e, n] as const }] : []),
]);
/** Projets auxquels ce compte a un jour rattaché cette Planche, ou une autre du même lieu : une copie suit la première. Ses propres projets supprimés n'y sont plus. */
export async function projetsTraces(compte: string, planche: string, points: readonly PointDuProjet[]): Promise<string[]> {
  const lieu = await lieuDe(points), projets = new Set<string>();
  for (const t of await lireTraces(compte)) if (!projets.has(t.projet) && (t.planche === planche || memeSite(lieu, await lieuTrace(t.lieu)))) projets.add(t.projet);
  return [...projets];
}
/** Lieux des Planches de ce compte liées à un projet dont il ne voit pas ou plus la position. */
export async function lieuxRetenus(compte: string): Promise<Lieu[]> {
  const traces = await lireTraces(compte), ouverts = await projetsOuverts(compte, [...new Set(traces.map((t) => t.projet))]);
  const lieux = new Map(traces.filter((t) => !ouverts.has(t.projet)).map((t) => [JSON.stringify(t.lieu), t.lieu]));
  return (await Promise.all([...lieux.values()].map(lieuTrace))).filter((l) => l.degres.length + l.projetes.length > 0);
}
/** Un point projeté dont le système n'est pas reconnu ne se compare à aucun autre. */
export const comparable = async (points: readonly PointDuProjet[]): Promise<boolean> => (await lieuDe(points)).degres.length === points.length;
/** Garde les projets vus pour cette Planche et ce dessin : ceux de son site comme ceux où elle est rattachée. */
export async function tracerProjets(compte: string, planche: string, dessin: Modele, projets: readonly string[], client: Pick<typeof pool, "query"> = pool): Promise<void> {
  if (!projets.length) return;
  const { emplacement, pointDeBase } = dessin.annotations?.reglages ?? {};
  await client.query("INSERT INTO planches_projets_traces (proprietaire_id, planche_id, projet_id, lieu) SELECT $1, $2, p, planche_lieu($4::jsonb) FROM unnest($3::text[]) p ON CONFLICT DO NOTHING",
    [compte, planche, [...projets], JSON.stringify({ annotations: { reglages: { emplacement, pointDeBase } } })]);
}
/** Projets que ce compte possédait et qu'il a supprimés : ils ne lui retiennent plus rien. */
export async function projetsSupprimesPar(compte: string, projets: readonly string[]): Promise<ReadonlySet<string>> {
  const r = await pool.query<{ projet: string }>("SELECT DISTINCT projet_id AS projet FROM planches_projets_traces WHERE proprietaire_id = $1 AND propre_supprime AND projet_id = ANY($2::text[])", [compte, [...projets]]);
  return new Set(r.rows.map((l) => l.projet));
}
/** Points qu'un dessin déclare : son emplacement et son point de base. */
export function pointsDuDessin(m: Modele): PointDuProjet[] {
  const { emplacement, pointDeBase } = m.annotations?.reglages ?? {};
  return [
    ...(emplacement ? [{ crs: EN_DEGRES, point: [emplacement.longitude, emplacement.latitude] as const }] : []),
    ...(pointDeBase ? [{ crs: pointDeBase.systeme, point: [pointDeBase.e, pointDeBase.n] as const }] : []),
  ];
}
/** Les mêmes, en degrés. */
export const degresDuDessin = async (m: Modele): Promise<readonly Origine[]> => (await lieuDe(pointsDuDessin(m))).degres;
/** Système d'un point donné en longitude et latitude. */
export const EN_DEGRES = "degrés";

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
function garderEnvois(res: Response, document: Document | undefined, json: ((corps: unknown) => unknown) | null, connues: readonly Origine[] = []): void {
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
    const lu = octets.toString("utf8"), net = /csv/i.test(type) ? lu.replace(/[^;\t\r\n"]+/g, (c) => texteSansPosition(c, null, POSITION_MASQUEE, connues)) : documentSansPosition(lu, connues);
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
    garderEnvois(res, route?.document, route && !route.forme.refuse ? (corps) => sansPosition(corps, acces.origines, route.forme) : null, acces.origines);
  }
  if (compte && projet) requeteDeProjet.run({ projet, compte }, () => next());
  else next();
}

/** Projet dont parle un objet d'une réponse hors projet : `projectId`, `project.id`, un couple code et nom, ou la cible d'un événement du journal. */
function projetCite(o: Json, cle: string): string | null {
  const id = o["projectId"] ?? objet(o["project"])["id"] ?? ("code" in o && "name" in o ? o["id"] ?? cle : o["targetType"] === "project" ? o["targetId"] : null);
  return typeof id === "string" && id !== "" ? id : null;
}

export interface IdentiteDeProjet { readonly id: string; readonly code: string | null; readonly nom: string | null }
/**
 * Identité de projets servie hors de leurs routes : code et nom ensemble, tels quels à qui voit la position, relus sinon
 * avec les mêmes repères que `/projects`. C'est le seul chemin d'un code ou d'un nom de projet lu en SQL
 * (`position-hors-projet.test.ts`).
 */
export async function identitesDeProjets(compte: string, projets: readonly IdentiteDeProjet[]): Promise<Map<string, IdentiteDeProjet>> {
  const parId = new Map(projets.map(({ id, code, nom }) => [id, { id, code, nom }]));
  const ouverts = await ouvertsA(compte, new Set(parId.keys()));
  await Promise.all([...parId.values()].filter((p) => !ouverts.has(p.id)).map(async (p) => {
    const connues = [...await originesDuProjet(p.id, compte), DEGRES_INCONNUS];
    parId.set(p.id, {
      id: p.id, code: p.code === null ? null : texteSansPosition(p.code, null, POSITION_MASQUEE, connues),
      nom: p.nom === null ? null : texteSansPosition(p.nom, null, NOM_MASQUE, connues),
    });
  }));
  return parId;
}
export const identiteDeProjet = async (compte: string, projet: IdentiteDeProjet): Promise<IdentiteDeProjet> => (await identitesDeProjets(compte, [projet])).get(projet.id)!;

/** Manifeste relu champ par champ : une référence d'une autre forme n'est jamais recopiée. */
function manifesteDe(brut: unknown) {
  const recent = estObjet(brut) && brut["format"] === FORMAT_MANIFESTE_REFERENCE_SITE;
  return manifesteReferenceSite(recent ? { ...brut, format: "geodata.reference-site/1" } : brut) ?? null;
}

/** Entrées recopiées en un seul texte JSON : une copie de travail, jamais une lecture ; elle n'est servie en aucun cas. */
function copieEnTexte(v: string): boolean {
  if (!/^\s*[{[]/.test(v)) return false;
  try { return typeof JSON.parse(v) === "object"; } catch { return false; }
}

/** Les deux axes d'un point, rangés sous deux noms quelconques d'un même objet, partent ensemble. */
function sansCoupleSepare(v: Json, connues: readonly Origine[]): Json {
  const nombres = Object.entries(v).filter((x): x is [string, number] => estNombre(x[1])), retires = new Set<string>();
  for (const o of connues.filter(enDegres)) {
    const [a, b] = o.map((axe) => nombres.filter(([, n]) => Math.abs(Math.abs(n) - Math.abs(axe)) < GEOGRAPHIQUE).map(([k]) => k));
    if (a!.length && b!.length && new Set([...a!, ...b!]).size > 1) for (const k of [...a!, ...b!]) retires.add(k);
  }
  return retires.size ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, retires.has(k) ? null : x])) : v;
}
/** Nombre qui dit un lieu par son seul nom. */
const AXE = /^(?:lat|lon|lng|long|latitude|longitude|easting|northing)$/i;
/** `connues` : origines du projet, où un couple de degrés écrit court, ou un nombre seul, se reconnaît. */
const sansTexteSitue = <T>(v: T, connues: readonly Origine[], cle = ""): T => (typeof v === "string" ? (copieEnTexte(v) ? POSITION_MASQUEE : texteSansPosition(v, null, POSITION_MASQUEE, connues))
  : estNombre(v) ? (AXE.test(cle) || (!QUANTITES.test(cle) && demiCoordonnee(v, connues)) || degresEcrits(v, decimalesDe(v), connues) ? null : v)
    : Array.isArray(v) ? (v.length < 4 && v.length > 1 && v.every(estNombre) && enDegresProches(v[0], v[1], connues) ? null : v.map((x) => sansTexteSitue(x, connues, cle)))
      : estObjet(v) ? Object.fromEntries(Object.entries(sansCoupleSepare(v, connues)).map(([k, x]) => [k, sansTexteSitue(x, connues, k)])) : v) as T;

/** Champs d'une publication servis à côté de son rapport : des références seulement. Tout autre champ est retiré. */
const REFERENCES_PUBLICATION = ["format", "etude", "etudeRevision", "projet", "empreinte"] as const;
/** Rubriques d'un rapport de Studio 05 ou 06 servies sans le site, textes relus. Une rubrique ajoutée plus tard se déclare ici, ou reste chez l'auteur. */
const RUBRIQUES_RAPPORT = [
  "format", "etude", "etudeRevision", "projet", "sources", "limites", "conclusion", "statuts", "recit", "resultats",
  "question", "perimetre", "usage", "conventions", "methodes", "scenarios", "comparaison",
] as const satisfies readonly (keyof RapportSite | keyof RapportEconomique)[];
/** Rubriques servies sous une autre forme, ou jamais. */
type RubriqueReduite = "cadre" | "referenceSite" | "contexteSite" | "zoneEtude" | "limiteEmprise";
/** Une rubrique nouvelle d'un rapport doit être classée : ce type cesse sinon d'être `never`. */
export type RubriqueNonClassee = Exclude<keyof RapportSite | keyof RapportEconomique, (typeof RUBRIQUES_RAPPORT)[number] | RubriqueReduite>;
const CADRE_SERVI = ["nom", "question", "phase", "scenario"] as const satisfies readonly (keyof RapportSite["cadre"])[];
const prendre = (o: Json, champs: readonly string[]): Json => Object.fromEntries(champs.flatMap((c) => (c in o ? [[c, o[c]]] : [])));

/** Limite d'emprise sans le nom de son document, libre et souvent parlant ; son empreinte suffit à le reconnaître. */
function limiteSansNom(limite: unknown): Json {
  if (!estObjet(limite) || !estObjet(limite["document"])) return {};
  const document = { nom: NOM_MASQUE, ...prendre(limite["document"], ["empreinte"]) };
  return { limiteEmprise: { ...prendre(limite, ["format", "valeurM2", "reference", "dateDocument"]), document } };
}

/**
 * Publication figée d'une étude, sans le site : de sa référence ne reste que le manifeste des lectures (celui des rapports
 * récents, ou le même tiré d'un rapport plus ancien) ; ses périmètres et son territoire sont retirés. Son empreinte
 * porte sur l'original, que le serveur a contrôlé avant : la copie le dit, puisqu'elle ne permet plus de le vérifier.
 */
export function publicationSansSite<T extends { readonly rapport: object }>(publication: T, connues: readonly Origine[] = []) {
  const rapport = sansTexteSitue(publication.rapport, connues) as Json;
  return {
    ...prendre(publication as Json, REFERENCES_PUBLICATION),
    positionRetiree: true as const, empreinteControlee: true as const,
    rapport: {
      ...prendre(rapport, RUBRIQUES_RAPPORT),
      ...("referenceSite" in rapport ? { referenceSite: manifesteDe(rapport["referenceSite"]) } : {}), ...("contexteSite" in rapport ? { contexteSite: null } : {}),
      ...(estObjet(rapport["zoneEtude"]) ? { zoneEtude: { nom: NOM_MASQUE, surfaceM2: rapport["zoneEtude"]["surfaceM2"] ?? null } } : {}),
      ...limiteSansNom(rapport["limiteEmprise"]),
      ...(estObjet(rapport["cadre"]) ? { cadre: { ...prendre(rapport["cadre"], CADRE_SERVI), territoire: POSITION_MASQUEE } } : {}),
    },
  };
}

/** Conclusion sans l'empreinte de son texte : elle ne sert qu'à qui peut lire ce texte en entier. */
export function sansEmpreinte<C extends { readonly empreinte: string }>({ empreinte: _texte, ...reste }: C): Omit<C, "empreinte"> {
  return reste;
}

/** Publication et conclusions telles que ce compte peut les lire : l'original s'il voit la position du projet. */
export async function publicationPour<T extends { readonly rapport: object }, C extends { readonly empreinte: string }>(projet: string, compte: string, publication: T, conclusions: readonly C[]) {
  if ((await ouvertsA(compte, new Set([projet]))).size) return { publication, conclusions };
  const connues = await originesDuProjet(projet, compte);
  return { publication: publicationSansSite(publication, connues), conclusions: sansTexteSitue(conclusions.map(sansEmpreinte), connues) };
}

/** Copie de `corps` où tout ce qui parle d'un projet dont la position n'est pas ouverte au compte passe par le filtre. */
export function sansPositionDesProjets(corps: unknown, ouverts: ReadonlySet<string>, forme?: Forme): unknown {
  const visiter = (v: unknown, cle: string, dansOuvert: boolean): unknown => {
    if (typeof v === "string") return !dansOuvert && (cle === "projectName" || cle === "projectLabel") ? nomSansPosition(v) : v;
    if (Array.isArray(v)) return v.map((x) => visiter(x, cle, dansOuvert));
    if (!estObjet(v)) return v;
    if (typeof v["toJSON"] === "function") return (v["toJSON"] as () => unknown)();
    const projet = projetCite(v, cle);
    if (projet !== null && !ouverts.has(projet)) return sansPosition(v, [DEGRES_INCONNUS], forme);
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

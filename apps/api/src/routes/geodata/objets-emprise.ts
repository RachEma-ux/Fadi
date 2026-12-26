/**
 * F09.9 · Objets exacts d'une couche dans une emprise (lecture seule).
 *
 * `GET /couches/:id/objets-emprise?version=<id>&bbox=ouest,sud,est,nord` rend les objets de la couche qui recoupent
 * l'emprise WGS 84, avec leur géométrie exacte (GeoJSON, sept décimales, ni découpée ni simplifiée), et la provenance
 * de la version (source, licence, attribution). La Planche s'en sert pour poser le contexte autour de l'Emplacement.
 * Aucun contexte de projet : la route est celle de l'espace du compte, comme toute la consultation GeoData.
 *
 * Contrôles : couche consultable de l'espace, version publiée attendue (la version consultable de la couche), droits
 * « consultation » et « export » (les objets sont recopiés hors de GeoData). Une couche absente, d'un tiers, d'une
 * autre version ou sans ces droits rend la même réponse 404 : son existence n'est pas révélée. Une couche d'une source de
 * prix exige en plus la capacité `prix-exporter` (même garde que l'export de la carte, `exports.ts`), sinon même 404.
 *
 * Propriétés : seules celles que la couche expose (`proprietes_exposees`, déclarées par sa fiche) sont rendues, et
 * seulement leurs valeurs scalaires (texte, nombre, booléen) ; aucune n'est convertie ni complétée. Une couche bâtie
 * OpenStreetMap qui expose `height` et `building:levels` les transmet ainsi telles que la source les écrit.
 *
 * Filtre par classe (T12, facultatif) : `propriete` (exposée par la couche, sinon 400) et `valeurs`, le même filtre et la
 * même limite que le comptage des jeux de contexte (`selectionEmprise`, `selectionObjetsOsm`).
 *
 * Rien n'est tronqué en silence : l'emprise est bornée (`COTE_MAX_DEGRES`) et, au-delà de `OBJETS_MAX_EMPRISE` objets,
 * la réponse est 413 sans aucun objet. Une couche matricielle n'a pas d'objet : 422. Aucune écriture.
 *
 * GEO-OSM : les couches OpenStreetMap lues à l'emprise (`osm-emprise-voirie`, `osm-emprise-bati`) sont servies depuis le
 * cache des mailles ; une maille de l'emprise non lue ou non évaluée donne 409 avec les mailles à lire, jamais une liste
 * partielle (`osm-emprise.ts`).
 */
import { Router } from "express";
import { z } from "zod";
import { LIMITES_LECTURE_EMPRISE, MARGE_DEGRES_CONTEXTE, coucheOsmDeId, lireDroits, lireFiltreClasse, verifierUsage, type FiltreClasse } from "@parcours/geodata-model";
import { erreur, espacePersonnel, introuvable, requete, rolesDe } from "../../lib/geodata/acces.js";
import { capacitesPrixDe } from "../../lib/geodata/prix/droits.js";
import { coucheConsultable } from "./consultation.js";
import { objetsEmpriseOsm } from "./osm-emprise.js";
import { stockagePg } from "../../lib/geodata/osm-emprise-pg.js";

export const objetsEmpriseRouter = Router();

/** Borne des objets d'une lecture (celle du fond de diagramme et de l'export), lue dans le modèle (source unique, T12). */
export const OBJETS_MAX_EMPRISE = LIMITES_LECTURE_EMPRISE.objetsMax;
/** Côté maximal de l'emprise, en degrés (≈ 2 km en latitude ; tenue de la lecture, pas une règle métier), lu dans le modèle. */
export const COTE_MAX_DEGRES = LIMITES_LECTURE_EMPRISE.coteMaxDegres;
/**
 * Marge d'arrondi sur la borne (1e-6°, environ 0,1 m), lue dans le modèle : une emprise écrite pile à 0,02° (6.62 à 6.64)
 * donne en flottant 0.020000000000003126 et ne doit pas être refusée ; l'arrondi à sept décimales de la Planche reste dans
 * la marge.
 */
const MARGE_DEGRES = MARGE_DEGRES_CONTEXTE;

const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const demande = z.strictObject({
  version: identifiant,
  bbox: z.string().max(120).transform((s) => s.split(",").map((v) => (v.trim() === "" ? Number.NaN : Number(v)))).pipe(
    z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()])),
  // T12 : filtre par classe (propriété exposée, une valeur par paramètre `valeurs` répété), le même que celui du comptage.
  // Une valeur par paramètre `valeurs` répété ; bornes appliquées par `lireFiltreClasse` (modèle).
  propriete: z.string().max(200).optional(),
  valeurs: z.union([z.string().max(200), z.array(z.string().max(200)).max(50)]).optional(),
});
export { demande as demandeEmprise };

/** Propriétés exposées d'un objet : clés déclarées par la couche, valeurs scalaires telles quelles. Pur, testé à part. */
export function proprietesExposees(proprietes: unknown, exposees: unknown): Record<string, string | number | boolean> {
  const p = typeof proprietes === "object" && proprietes !== null && !Array.isArray(proprietes) ? (proprietes as Record<string, unknown>) : {};
  const cles = Array.isArray(exposees) ? exposees.filter((k): k is string => typeof k === "string") : [];
  const r: Record<string, string | number | boolean> = {};
  for (const k of cles) {
    const v = Object.prototype.hasOwnProperty.call(p, k) ? p[k] : undefined;
    if (typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) r[k] = v;
  }
  return r;
}

/** Emprise WGS 84 valide et bornée, sinon `null`. Pur, testé à part. */
export function lireEmprise(b: readonly [number, number, number, number]): readonly [number, number, number, number] | null {
  const [ouest, sud, est, nord] = b;
  if (!(ouest >= -180 && est <= 180 && sud >= -90 && nord <= 90 && ouest < est && sud < nord)) return null;
  if (est - ouest > COTE_MAX_DEGRES + MARGE_DEGRES || nord - sud > COTE_MAX_DEGRES + MARGE_DEGRES) return null;
  return b;
}

/**
 * Couche dont les objets peuvent sortir de GeoData pour ce compte : consultable par son espace, à la version attendue,
 * droits « consultation » et « export » autorisés, et capacité `prix-exporter` pour une source de prix. Sinon `null` :
 * l'appelant répond 404, la même réponse dans tous les cas (l'existence d'une couche n'est pas révélée). Partagé par la
 * lecture des objets et par les jeux de contexte (T12).
 */
export async function coucheLisibleEmprise(userId: string, coucheId: string, version: string): Promise<Record<string, unknown> | null> {
  const espaceId = (await espacePersonnel(userId)).id;
  const c = await coucheConsultable(espaceId, coucheId);
  const droits = c ? lireDroits(c["droits"]) : null;
  if (!c || c["version_id"] !== version || !droits || !verifierUsage(droits, "consultation").ok || !verifierUsage(droits, "export").ok) return null;
  const [prix] = await requete<{ prix: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM geodata_prix_sources ps JOIN geodata_sources s ON s.cle = ps.fiche_geodata AND s.espace_id IS NULL
      WHERE s.id = $1) AS prix`, [c["source_id"]]);
  if (prix?.prix && !capacitesPrixDe(await rolesDe(userId)).has("prix-exporter")) return null;
  return c;
}

/**
 * Condition et paramètres d'une lecture à l'emprise d'une couche publiée (T12) : objets non vides qui recoupent
 * l'emprise, filtre par classe sur une propriété (lue comme texte), arrêt à `max` + 1. Une seule définition pour la
 * lecture des objets et pour leur comptage : un jeu compté « prêt » se lit sans 413. `contour` (GEO-479, GeoJSON WGS 84) :
 * seuls les objets qui touchent la zone sont retenus, entiers ; un objet tout entier dans un trou est exclu.
 */
export function selectionEmprise(coucheId: string, emprise: readonly [number, number, number, number], filtre: FiltreClasse | null, max: number, contour: string | null = null) {
  const [ouest, sud, est, nord] = emprise;
  return {
    depuis: `FROM geodata_objets
      WHERE couche_id = $1 AND geom && ST_MakeEnvelope($2, $3, $4, $5, 4326)
        AND ST_Intersects(geom, ST_MakeEnvelope($2, $3, $4, $5, 4326)) AND NOT ST_IsEmpty(geom)
        AND ($7::text IS NULL OR proprietes->>$7 = ANY($8::text[]))
        AND ($9::text IS NULL OR ST_Intersects(geom, ST_SetSRID(ST_GeomFromGeoJSON($9), 4326)))`,
    limite: "LIMIT $6",
    valeurs: [coucheId, ouest, sud, est, nord, max + 1, filtre?.propriete ?? null, filtre ? [...filtre.valeurs] : [], contour] as unknown[],
  };
}

/** Filtre refusé si la couche n'expose pas sa propriété (le filtre ne lit jamais une propriété cachée). */
export const filtreExpose = (filtre: FiltreClasse | null, exposees: unknown): boolean =>
  !filtre || (Array.isArray(exposees) && exposees.includes(filtre.propriete));

objetsEmpriseRouter.get("/couches/:id/objets-emprise", async (req, res) => {
  const coucheId = identifiant.safeParse(req.params["id"]);
  const d = demande.safeParse(req.query);
  const emprise = d.success ? lireEmprise(d.data.bbox) : null;
  const filtre = d.success ? lireFiltreClasse(d.data.propriete, d.data.valeurs) : undefined;
  if (!coucheId.success || !d.success || !emprise || filtre === undefined) {
    return erreur(res, 400, "invalid_input", `Version et emprise (ouest,sud,est,nord en WGS 84, côté ≤ ${COTE_MAX_DEGRES}°) attendues, et filtre éventuel complet.`, { champs: ["version", "bbox", "propriete", "valeurs"] });
  }
  // GEO-OSM : couche OpenStreetMap lue à l'emprise, servie depuis le cache des mailles (refus motivé si une maille manque).
  const osm = coucheOsmDeId(coucheId.data);
  // Cache par espace : une maille lue par un autre espace est « non lue » ici (refus 409 identique).
  if (osm) return objetsEmpriseOsm(res, osm, d.data.version, emprise, OBJETS_MAX_EMPRISE, stockagePg((await espacePersonnel(req.user!.id)).id), filtre);
  const c = await coucheLisibleEmprise(req.user!.id, coucheId.data, d.data.version);
  if (!c) return introuvable(res);
  if (c["raster"] !== null && c["raster"] !== undefined) return erreur(res, 422, "raster", "Couche matricielle : aucun objet à lire.");
  if (!filtreExpose(filtre, c["proprietes_exposees"])) return erreur(res, 400, "invalid_input", "Propriété de filtre non exposée par la couche.", { champs: ["propriete"] });
  const corps = await objetsPublies(c, coucheId.data, d.data.version, emprise, filtre, OBJETS_MAX_EMPRISE);
  if (corps === "au-dela") return erreur(res, 413, "volume", `Plus de ${OBJETS_MAX_EMPRISE} objets dans l'emprise : réduisez-la.`);
  res.setHeader("Cache-Control", "private, no-store");
  res.json(corps);
});

/**
 * Objets d'une couche publiée lisible (`coucheLisibleEmprise`, filtre déjà contrôlé) dans l'emprise, avec la provenance
 * de la version ; au-delà de `max`, `"au-dela"` et aucun objet. Partagé par la lecture à l'emprise et par l'import d'un
 * jeu de contexte (T12-5, `max` = plafond de la couche).
 */
export async function objetsPublies(c: Record<string, unknown>, coucheId: string, version: string, emprise: readonly [number, number, number, number],
  filtre: FiltreClasse | null, max: number, contour: string | null = null) {
  const sel = selectionEmprise(coucheId, emprise, filtre, max, contour);
  const objets = await requete<{ code: string; nom: string | null; proprietes: unknown; g: string | null }>(
    `SELECT code, nom, proprietes, ST_AsGeoJSON(geom, 7) AS g ${sel.depuis} ORDER BY code ${sel.limite}`, sel.valeurs);
  if (objets.length > max) return "au-dela" as const;
  return {
    coucheId,
    versionId: version,
    titre: (c["couche_titre"] ?? null) as string | null,
    source: (c["source_titre"] ?? null) as string | null,
    producteur: (c["producteur"] ?? null) as string | null,
    libelle: (c["libelle"] ?? null) as string | null,
    licence: (c["licence"] ?? null) as string | null,
    attribution: (c["attribution"] ?? null) as string | null,
    emprise,
    objets: objets.flatMap((o) => (o.g ? [{ code: String(o.code), nom: o.nom ?? null, geometrie: JSON.parse(o.g) as unknown,
      proprietes: proprietesExposees(o.proprietes, c["proprietes_exposees"]) }] : [])),
  };
}

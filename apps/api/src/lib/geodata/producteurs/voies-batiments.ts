/**
 * Fiches « voirie », « hiérarchie routière » et « usages des bâtiments ». Elles mesurent, sur le contour exact de la zone, les
 * mailles OpenStreetMap déjà lues par l'espace ; à défaut, une couche publiée qui porte la même balise et dont l'emprise couverte
 * contient la zone. Aucune lecture ne part d'ici. La catégorie est celle écrite par la source : elle n'est jamais déduite.
 */
import { createHash } from "node:crypto";
import {
  COUCHES_OSM_EMPRISE, MAILLES_MAX_EMPRISE_OSM, maillesDeEmprise, motifFicheConnecteur, nonEvalue, rubrique, selectionObjetsOsm,
  type EmpriseOsm, type RubriqueAnalyse, type SourceAnalyse,
} from "@parcours/geodata-model";
import { ficheOsm } from "../osm-emprise.js";
import type { Executeur } from "../terrain/services.js";
import { ferme, surLaZone, type Declaration, type Lecture, type Producteur } from "./contrat.js";
import { coucheExposant } from "./couches-publiees.js";
import type { ZoneAnalyse } from "./zone.js";

/** Objets lus au plus pour une fiche : au-delà, elle se ferme, rien n'est tronqué. */
const OBJETS_MAX = 20_000;
export const MOTIFS_VOIES = {
  voirie: "Voirie non lue sur toute la zone : ouvrez-la d’abord dans la Carte.",
  bati: "Bâti non lu sur toute la zone : ouvrez-le d’abord dans la Carte.",
  taille: "La zone est trop grande pour être mesurée à la demande.",
  vide: "La source n’a aucun objet dans la zone.",
} as const;
const NOTES = {
  voirie: "Voies carrossables seulement : les chemins et les sentiers ne sont pas lus.",
  osm: "Données collaboratives, non vérifiées : un objet absent de la source ne prouve pas qu’il n’existe pas.",
  invalide: "Des bâtiments au contour invalide ne sont pas comptés.",
} as const;

export const emprise = (z: ZoneAnalyse): EmpriseOsm => {
  const p = z.anneaux[0]!;
  return [Math.min(...p.map((c) => c[0])), Math.min(...p.map((c) => c[1])), Math.max(...p.map((c) => c[0])), Math.max(...p.map((c) => c[1]))];
};

/** Couches mesurées ici, chacune par sa seule balise. */
type CoucheMesuree = "voirie" | "bati";

interface Objets { readonly objets: readonly { readonly proprietes: unknown; readonly geometrie: unknown }[]; readonly source: SourceAnalyse; readonly notes: readonly string[] }

async function lireOsm({ zone, osm }: Lecture, couche: CoucheMesuree): Promise<Objets | string> {
  const fiche = ficheOsm();
  if (fiche.etat !== "valide" || motifFicheConnecteur(fiche, ["consultation", "calcul"])) return MOTIFS_VOIES[couche];
  const e = emprise(zone), decl = COUCHES_OSM_EMPRISE[couche];
  const mailles = maillesDeEmprise(e, MAILLES_MAX_EMPRISE_OSM);
  if (!mailles) return MOTIFS_VOIES.taille;
  const s = selectionObjetsOsm(couche, decl.versionId, e, await osm.lire(couche, mailles), OBJETS_MAX, new Date(), fiche);
  if (s.statut !== 200) return MOTIFS_VOIES[couche];
  if (s.auDela) return MOTIFS_VOIES.taille;
  const bases = s.lues.map((m) => m.baseOsm).filter((b) => b !== null).sort();
  const lectures = s.lues.map((m) => m.lueLe).filter((d) => d !== null).sort();
  // La plus ancienne date vaut pour toutes les mailles, base OpenStreetMap comme lecture ; sans date, rien n'est prouvé.
  if (bases.length !== s.lues.length || !bases[0] || lectures.length !== s.lues.length || !lectures[0]) return MOTIFS_VOIES[couche];
  const contenu = JSON.stringify([fiche.empreinte, s.lues.map((m) => [m.maille, m.baseOsm]).sort(), s.objets]);
  return {
    objets: s.objets, notes: couche === "voirie" ? [NOTES.voirie, NOTES.osm] : [NOTES.osm],
    source: { nom: "OpenStreetMap", edition: null, publieeLe: lectures[0], version: decl.versionId, empreinte: createHash("sha256").update(contenu).digest("hex"),
      periode: bases[0].slice(0, 10), licence: fiche.fiche.licence, attribution: fiche.fiche.attribution },
  };
}

async function lireObjets(l: Lecture, couche: CoucheMesuree): Promise<Objets | string> {
  const osm = await lireOsm(l, couche);
  if (typeof osm !== "string") return osm;
  const { balises, typeGeometrie } = COUCHES_OSM_EMPRISE[couche];
  const publiee = await coucheExposant(l.ex, l.zone.geo, balises[0]!, typeGeometrie);
  if (!publiee) return osm;
  const { rows: objets } = await l.ex.query<Objets["objets"][number]>(`SELECT o.proprietes, ST_AsGeoJSON(o.geom, 15)::jsonb AS geometrie FROM geodata_objets o
    WHERE o.couche_id = $1 AND ST_Intersects(o.geom, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)) LIMIT $3`, [publiee.id, l.zone.geo, OBJETS_MAX + 1]);
  return objets.length > OBJETS_MAX ? MOTIFS_VOIES.taille : { objets, source: publiee.source, notes: [] };
}

export interface MesureCategorie { readonly categorie: string; readonly nombre: number; readonly mesure: number; readonly nommee: number; readonly invalides: number }

/**
 * Longueur (voies) ou emprise au sol (bâtiments) de la partie dans la zone, par valeur de la balise. `$4` : valeur par laquelle la
 * source dit elle-même « non renseigné » ; une balise vide la rejoint. Un contour invalide est compté à part, jamais réparé.
 * Une ligne entièrement dans la zone est gardée telle quelle : GEOS 3.9.0 (image postgis/postgis:16-3.4) rend une intersection vide
 * pour une ligne exactement nord-sud ou est-ouest à l'intérieur d'un polygone.
 */
export async function mesurerCategories(ex: Executeur, geo: string, objets: Objets["objets"], balise: string, inconnu: string): Promise<MesureCategorie[]> {
  const { rows } = await ex.query<MesureCategorie>(`
    WITH z AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS geom),
    o AS (SELECT x->'proprietes' AS p, ST_SetSRID(ST_GeomFromGeoJSON(x->'geometrie'), 4326) AS geom FROM jsonb_array_elements($2::jsonb) x),
    v AS (SELECT p, geom, ST_IsValid(geom) AS valide FROM o),
    d AS (SELECT p, valide, CASE WHEN valide AND ST_Dimension(v.geom) = 1 AND ST_Covers(z.geom, v.geom) THEN ST_UnaryUnion(v.geom)
        WHEN valide THEN ST_Intersection(v.geom, z.geom) END AS dedans
      FROM v CROSS JOIN z WHERE CASE WHEN valide THEN ST_Intersects(v.geom, z.geom) ELSE ST_Intersects(ST_Envelope(v.geom), z.geom) END),
    m AS (SELECT p, valide, CASE WHEN ST_Dimension(dedans) = 2 THEN ST_Area(dedans::geography) ELSE ST_Length(dedans::geography) END AS mesure FROM d)
    SELECT coalesce(nullif(btrim(p->>$3), ''), $4) AS categorie, count(*) FILTER (WHERE mesure > 0)::int AS nombre, coalesce(sum(mesure), 0)::float8 AS mesure,
      coalesce(sum(mesure) FILTER (WHERE btrim(coalesce(p->>'name', '')) <> ''), 0)::float8 AS nommee, count(*) FILTER (WHERE NOT valide)::int AS invalides
    FROM m GROUP BY 1 ORDER BY 3 DESC, 1`, [geo, JSON.stringify(objets), balise, inconnu]);
  return rows;
}

const somme = (m: readonly MesureCategorie[], de: "nombre" | "mesure" | "nommee" | "invalides") => m.reduce((t, x) => t + x[de], 0);

const fiche = (d: Declaration, couche: CoucheMesuree, inconnu: string, rendre: (m: MesureCategorie[], r: (id: string, v: number, unite: string | null) => RubriqueAnalyse) => RubriqueAnalyse[]): Producteur => ({
  ...d,
  lire: async (l) => {
    const lu = await lireObjets(l, couche);
    if (typeof lu === "string") return ferme(d.analyse, lu);
    const m = await mesurerCategories(l.ex, l.zone.geo, lu.objets, COUCHES_OSM_EMPRISE[couche].balises[0]!, inconnu);
    const notes = [...lu.notes, ...(somme(m, "invalides") ? [NOTES.invalide] : [])];
    const presentes = m.filter((x) => x.nombre > 0);
    if (!presentes.length && notes.includes(NOTES.invalide)) return ferme(d.analyse, NOTES.invalide);
    return surLaZone(d, l.zone, rendre(presentes, (id, v, unite) => rubrique(id, v, unite, [lu.source], MOTIFS_VOIES.vide, notes)));
  },
});

const VOIES = { id: "voies-zone", version: "1" }, DROITS = ["calcul"] as const;

export const voirie = fiche({ analyse: "voirie", methode: VOIES, droits: DROITS }, "voirie", "road", (m, r) => {
  const longueur = somme(m, "mesure");
  return [r("voies-longueur", longueur, "m"), r("voies-nombre", somme(m, "nombre"), null),
    longueur > 0 ? r("voies-nommees", 100 * somme(m, "nommee") / longueur, "%") : nonEvalue("voies-nommees", MOTIFS_VOIES.vide)];
});

export const hierarchie = fiche({ analyse: "hiérarchie routière", methode: VOIES, droits: DROITS }, "voirie", "road", (m, r) =>
  [...m.map((x) => ({ ...r("voies-categorie", x.mesure, "m"), objet: `highway=${x.categorie}` })), r("voies-longueur", somme(m, "mesure"), "m")]);

export const usages = fiche({ analyse: "usages des bâtiments", methode: { id: "batiments-zone", version: "1" }, droits: DROITS }, "bati", "yes", (m, r) => [
  ...m.flatMap((x) => [{ ...r("batiments-usage", x.nombre, null), objet: `building=${x.categorie}` }, { ...r("batiments-usage-emprise", x.mesure, "m²"), objet: `building=${x.categorie}` }]),
  r("batiments-nombre", somme(m, "nombre"), null), r("batiments-emprise", somme(m, "mesure"), "m²")]);

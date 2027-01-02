/**
 * Fiches « équipements », « hydrographie », « activités » et « contraintes » : objets des sources publiées, rattachées en base à une
 * sous-famille du registre. Chaque sous-famille garde sa ligne. « Aucun » n'est écrit que si une source déclare couvrir toute la zone ;
 * sinon la ligne reste non évaluée, et le plus proche objet connu est donné à vol d'oiseau, depuis le bord de la zone.
 */
import { nonEvalue, rubrique, type RubriqueAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import type { Executeur } from "../terrain/services.js";
import { surLaZone, type Lecture, type Producteur } from "./contrat.js";
import { couchesParSousFamille, type SousFamille } from "./couches-publiees.js";

export const MOTIFS_SOURCES = {
  source: "Aucune source publiée et autorisée ne touche la zone.",
  couverture: "Aucun objet trouvé ; la source ne déclare pas couvrir toute la zone.",
} as const;
const NOTES = {
  recense: "Objets recensés par chaque source : une absence ne prouve pas qu’il n’y en a pas.",
  distance: "Distances à vol d’oiseau, depuis le bord de la zone.",
  eau: "Aucune simulation d’écoulement ni de crue.",
  regle: "Aucune règle d’urbanisme n’est contrôlée.",
} as const;

/** Par version de source : deux couches d'une même version s'ajoutent, et leurs surfaces s'unissent. */
interface Comptes { readonly dedans: ReadonlyMap<string, number>; readonly parts: ReadonlyMap<string, number | null> }

/** Objets de chaque source qui touchent la zone, et part de la zone couverte par leurs surfaces. */
async function compter(ex: Executeur, geo: string, sources: SousFamille["sources"]): Promise<Comptes> {
  const { rows } = await ex.query<{ id: string; n: number; part: number | null }>(`
    SELECT c.version_id AS id, count(*)::int AS n,
      (ST_Area(ST_Intersection(ST_Union(o.geom) FILTER (WHERE ST_Dimension(o.geom) = 2 AND ST_IsValid(o.geom)), z.geom)::geography) / ST_Area(z.geom::geography))::float8 AS part
    FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS geom) z JOIN geodata_objets o ON o.couche_id = ANY($2::text[]) AND ST_Intersects(o.geom, z.geom)
    JOIN geodata_couches c ON c.id = o.couche_id GROUP BY c.version_id, z.geom`, [geo, sources.flatMap((s) => s.couches)]);
  return { dedans: new Map(rows.map((r) => [r.id, r.n])), parts: new Map(rows.map((r) => [r.id, r.part])) };
}

async function plusProche(ex: Executeur, geo: string, couches: readonly string[]) {
  const { rows: [r] } = await ex.query<{ id: string; nom: string | null; distance: number }>(`
    SELECT o.couche_id AS id, nullif(btrim(o.nom), '') AS nom, ST_Distance(o.geom::geography, z.geom::geography) AS distance
    FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS geom) z CROSS JOIN geodata_objets o WHERE o.couche_id = ANY($2::text[])
    ORDER BY distance, o.id LIMIT 1`, [geo, couches]);
  return r ?? null;
}

/** Lignes d'une sous-famille : nombre dans la zone, sinon le plus proche. Seules les sources qui prouvent la ligne y sont citées. */
async function lignes(l: Lecture, f: SousFamille, notes: readonly string[]): Promise<RubriqueAnalyse[]> {
  const objet = f.nom, ids = f.sources.flatMap((s) => s.couches);
  if (!ids.length) return [{ ...nonEvalue("objets-zone", MOTIFS_SOURCES.source), objet }];
  const evalue = (id: string, v: number | string, unite: string | null, sources: SourceAnalyse[]) => ({ ...rubrique(id, v, unite, sources, MOTIFS_SOURCES.source, notes), objet });
  const { dedans } = await compter(l.ex, l.zone.geo, f.sources);
  const n = [...dedans.values()].reduce((a, b) => a + b, 0);
  if (n) return [evalue("objets-zone", n, null, f.sources.filter((s) => dedans.has(s.source.version)).map((s) => s.source))];
  const couvrent = f.sources.filter((s) => s.couverte).map((s) => s.source);
  const zero = couvrent.length ? evalue("objets-zone", 0, null, couvrent) : { ...nonEvalue("objets-zone", MOTIFS_SOURCES.couverture, notes), objet };
  const p = await plusProche(l.ex, l.zone.geo, ids);
  if (!p) return [zero];
  const de = [f.sources.find((s) => s.couches.includes(p.id))!.source];
  return [zero, evalue("plus-proche", p.distance, "m", de), ...(p.nom ? [evalue("plus-proche-nom", p.nom, null, de)] : [])];
}

const OBJETS = { id: "objets-sources-zone", version: "1" }, DROITS = ["calcul"] as const;
const TYPES = ["point", "ligne", "polygone", "mixte"];
const fiche = (analyse: Producteur["analyse"], codes: readonly string[], notes: readonly string[]): Producteur => {
  const d = { analyse, methode: OBJETS, droits: DROITS };
  return { ...d, lire: async (l) => {
    const rubriques: RubriqueAnalyse[] = [];
    for (const f of await couchesParSousFamille(l.ex, l.zone.geo, codes, TYPES)) rubriques.push(...await lignes(l, f, notes));
    return surLaZone(d, l.zone, rubriques.length ? rubriques : [nonEvalue("objets-zone", MOTIFS_SOURCES.source)]);
  } };
};

/** Sous-familles du registre dont les sources décrivent des objets localisés ; une statistique de territoire n'y est pas. */
export const equipements = fiche("équipements", ["E04.01", "E04.02", "E04.03", "E04.04", "E04.05", "E04.06", "E04.07", "E04.08"], [NOTES.recense, NOTES.distance]);
export const hydrographie = fiche("hydrographie", ["C04.01", "C04.02", "C04.06"], [NOTES.recense, NOTES.distance, NOTES.eau]);
export const activites = fiche("activités", ["F02.05", "F04.01", "F04.02", "F04.06", "F05.01", "F05.02", "F05.03"], [NOTES.recense, NOTES.distance]);

const ZONAGES = { analyse: "contraintes", methode: { id: "zonages-sources-zone", version: "1" }, droits: DROITS } as const;
/** Zonages (B02) et patrimoine recensé (E05.01) : ce qui touche la zone, sans dire ce qui est permis. */
export const contraintes: Producteur = {
  ...ZONAGES,
  lire: async (l) => {
    const notes = [NOTES.recense, NOTES.regle];
    const rubriques: RubriqueAnalyse[] = [];
    for (const f of await couchesParSousFamille(l.ex, l.zone.geo, ["B02.02", "B02.04", "B02.05", "B02.06", "E05.01"], TYPES)) {
      const objet = f.nom, { dedans, parts } = await compter(l.ex, l.zone.geo, f.sources);
      if (!f.sources.length) { rubriques.push({ ...nonEvalue("zonages-zone", MOTIFS_SOURCES.source), objet }); continue; }
      const touchent = f.sources.filter((s) => dedans.has(s.source.version)), couvrent = f.sources.filter((s) => s.couverte);
      if (!touchent.length && !couvrent.length) { rubriques.push({ ...nonEvalue("zonages-zone", MOTIFS_SOURCES.couverture, notes), objet }); continue; }
      const n = [...dedans.values()].reduce((a, b) => a + b, 0);
      rubriques.push({ ...rubrique("zonages-zone", n, null, (n ? touchent : couvrent).map((s) => s.source), MOTIFS_SOURCES.source, notes), objet });
      // Une part par source : deux zonages superposés ne s'additionnent pas.
      for (const { source } of touchent) {
        const part = parts.get(source.version);
        if (part) rubriques.push({ ...rubrique("part-couverte", 100 * Math.min(1, part), "%", [source], MOTIFS_SOURCES.source, notes), objet });
      }
    }
    return { ...surLaZone(ZONAGES, l.zone, rubriques.length ? rubriques : [nonEvalue("zonages-zone", MOTIFS_SOURCES.source)]), mention: "non réglementaire" };
  },
};

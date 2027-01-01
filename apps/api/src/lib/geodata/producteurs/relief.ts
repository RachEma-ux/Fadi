/**
 * Fiches « topographie », « courbes de niveau » et « pentes » : elles relisent les dérivés déjà calculés d'un relief publié,
 * sur le contour exact de la zone. Rien n'est interpolé hors de la couverture ; la part couverte est toujours donnée.
 * Sans relief haute résolution sur la zone, la topographie lit le terrain mondial déjà servi par Fadi (MNT publié, lu à la
 * demande par le service terrain-distant) : la fiche le nomme, avec sa source et son pas, et reste partielle (la rubrique
 * « relief haute résolution » n'est pas évaluée). Le terrain mondial n'a ni pente ni courbes comptées pour une zone.
 */
import { stat } from "node:fs/promises";
import { rubrique, type DroitsVersion, type ResultatAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import type { PoolClient } from "pg";
import { empreinteDerive } from "../terrain/empreinte-derive.js";
import { reliefProbant, ServiceRefuse, sourcesPubliees, statistiquesTerrain, type Executeur, type SourceTerrain } from "../terrain/services.js";
import { empreinteFichier } from "../terrain/stockage.js";
import { equidistanceExigeeVersion } from "../terrain/traitement.js";
import { ferme, surLaZone, type Declaration, type Lecture, type Producteur } from "./contrat.js";

/** Cellules lues au plus pour une fiche : au-delà, la zone est trop grande pour un calcul à la demande. */
export const CELLULES_FICHE = 10_000_000;
export const MOTIFS_TERRAIN = {
  relief: "Aucun relief publié et autorisé ne couvre cette zone.",
  courbes: "Le relief de cette zone n’a pas de courbes de niveau calculées à une équidistance admissible.",
  traversee: "Aucune courbe de niveau ne traverse la zone.",
  pente: "Le relief de cette zone n’a pas de pente calculée.",
  valeur: "Le relief n’a aucune valeur dans cette zone.",
  petite: "La zone est plus petite que le pas du relief : aucune cellule n’a son centre dans la zone.",
  taille: "La zone est trop grande pour être mesurée à la demande.",
  lecture: "Le relief publié n’a pas pu être relu.",
  mondial: "Seul le terrain mondial lu à la demande couvre cette zone : aucun relief haute résolution publié.",
  mondialPente: "Seul le terrain mondial lu à la demande couvre cette zone : il n’a pas de pente calculée.",
  mondialCourbes: "Seul le terrain mondial lu à la demande couvre cette zone : ses courbes ne sont pas comptées pour une zone.",
  mondialMuet: "Le terrain mondial n’a pas répondu. Rouvrez la fiche dans un instant.",
  mondialHors: "Le terrain mondial n’a aucune valeur dans cette zone.",
} as const;

const source = (s: SourceTerrain, empreinte: string): SourceAnalyse =>
  ({ nom: s.titre, edition: s.edition, publieeLe: s.publieeLe, version: s.id, empreinte, periode: s.date, licence: s.licence.nom, attribution: s.attribution });

/** Ce que le producteur n'a pas donné : dit sur la fiche, jamais comblé. */
export function manques(s: SourceTerrain): string[] {
  return [
    ...(s.referenceVerticale.statut === "declaree" ? [] : ["Référence verticale non déclarée."]),
    ...(s.qualite.etat === "non-evaluee" ? ["Précision non contrôlée : aucun point de contrôle."] : []),
    ...(s.qualite.etat === "non-conforme" ? ["Précision mesurée hors des cibles convenues."] : []),
  ];
}

/** Empreinte du dérivé enregistrée en base, une seule ligne attendue. */
async function empreinteEnregistree(ex: Executeur, s: SourceTerrain, cle: string, nature: "altitude" | "pente") {
  const { rows } = await ex.query<{ empreinte: string }>(`SELECT empreinte FROM geodata_terrain_fichiers
    WHERE terrain_version_id=$1 AND role='derive' AND nature=$2 AND cle_stockage=$3`, [s.id, nature, cle]);
  return rows.length === 1 ? rows[0]!.empreinte : null;
}

/** Lit un dérivé dont le fichier est celui de l'empreinte enregistrée, avant et après la lecture. */
export async function deriveConforme<T>({ ex, stockage }: Pick<Lecture, "ex" | "stockage">, s: SourceTerrain, nature: "altitude" | "pente", lire: () => Promise<T>) {
  const cle = s[nature];
  if (!stockage || !cle) throw new ServiceRefuse(503, "terrain_indisponible", "Dérivé indisponible.");
  const enregistree = await empreinteEnregistree(ex, s, cle, nature);
  const chemin = stockage.chemin(cle);
  const conforme = async () => await empreinteDerive(chemin, await stat(chemin, { bigint: true }), empreinteFichier) === enregistree;
  if (!enregistree || !await conforme()) throw new ServiceRefuse(409, "empreinte_divergente", "Dérivé différent de son empreinte.");
  const lu = await lire();
  if (!await conforme()) throw new ServiceRefuse(409, "derive_modifie", "Dérivé changé pendant la lecture.");
  return { lu, sources: [source(s, enregistree)] };
}

/** Statistiques d'un dérivé sur le contour exact de la zone. */
async function mesurer(l: Lecture, s: SourceTerrain, nature: "altitude" | "pente") {
  const { lu, sources } = await deriveConforme(l, s, nature, () => statistiquesTerrain(l.ex, l.stockage, l.zone.anneaux, "MNT", s.id, { nature, budget: CELLULES_FICHE }));
  if ("indisponible" in lu) throw new ServiceRefuse(409, "indisponible", lu.motif);
  return { ...lu, couverte: await partCouverte(l.ex, s, l.zone.geo) ?? lu.couvertureValide, sources };
}

/**
 * Part de la zone dans le contour mesuré du relief : compter des centres de cellules rendrait partielle une petite zone
 * entièrement couverte par un relief à grand pas. `null` quand le contour est seulement déclaré (relief distant).
 */
async function partCouverte(ex: Executeur, s: SourceTerrain, geo: string): Promise<number | null> {
  const { rows: [r] } = await ex.query<{ part: number | null }>(`SELECT ST_Area(ST_Intersection(c.geom, z.g)::geography) / nullif(ST_Area(z.g::geography), 0) AS part
    FROM geodata_terrain_couvertures c, (SELECT ST_SetSRID(ST_GeomFromGeoJSON($2), 4326) AS g) z WHERE c.terrain_version_id = $1 AND c.nature = 'mesuree'`, [s.id, geo]);
  return r?.part ?? null;
}
/** En pour cent ; l'arrondi des surfaces (au millionième) ne fait pas passer une zone entière pour partielle. */
const pourCent = (part: number) => part > 1 - 1e-6 ? 100 : part * 100;

/** Un refus attendu ferme la fiche avec un motif fixe ; le détail technique ne sort jamais du serveur. */
async function avecMotif(p: Declaration, lire: () => Promise<ResultatAnalyse>): Promise<ResultatAnalyse> {
  try { return await lire(); } catch (e) {
    return ferme(p.analyse, e instanceof ServiceRefuse && e.code === "trop_grand" ? MOTIFS_TERRAIN.taille : MOTIFS_TERRAIN.lecture);
  }
}

/**
 * Terrain mondial de repli : MNT publié, lu à la demande (version distante), avec les droits demandés et dont la couverture
 * déclarée contient la zone. Le plus fin d'abord, puis la publication la plus récente.
 */
export async function reliefMondial(ex: Executeur, geo: string, usages: readonly (keyof DroitsVersion)[]): Promise<SourceTerrain | null> {
  const { rows } = await ex.query<{ id: string }>(`SELECT c.terrain_version_id AS id FROM geodata_terrain_couvertures c,
    (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g) z WHERE c.geom && z.g AND ST_Covers(c.geom, z.g)`, [geo]);
  const couvre = new Set(rows.map((r) => r.id));
  return (await sourcesPubliees(ex, "MNT"))
    .filter((s) => s.distant && couvre.has(s.id) && usages.every((u) => s.droits[u] === "autorise"))
    .sort((a, b) => a.pas - b.pas || b.publieeLe.localeCompare(a.publieeLe))[0] ?? null;
}

/** Empreinte de la version distante (épinglée à l'import) : la preuve de ce qui a été lu. */
async function empreinteVersion(ex: Executeur, id: string): Promise<string | null> {
  const { rows } = await ex.query<{ empreinte: string | null }>("SELECT empreinte FROM geodata_terrain_versions WHERE id=$1", [id]);
  return rows[0]?.empreinte ?? null;
}

/** Service distant injoignable, en chargement ou au bout de son budget : la fiche le dit, jamais une valeur. */
const muet = (e: unknown) => e instanceof ServiceRefuse && ["chargement", "source_distante_indisponible", "budget_distant"].includes(e.code);

const TOPOGRAPHIE = { analyse: "topographie", methode: { id: "terrain-altitude-zone", version: "1" }, droits: ["calcul"] } as const satisfies Declaration;

/** Topographie sur le terrain mondial : altitudes lues, pas et source nommés ; « relief haute résolution » non évalué. */
async function topographieMondiale(l: Lecture, s: SourceTerrain): Promise<ResultatAnalyse> {
  const empreinte = await empreinteVersion(l.ex, s.id);
  if (!empreinte) return ferme(TOPOGRAPHIE.analyse, MOTIFS_TERRAIN.lecture);
  let r: Awaited<ReturnType<typeof statistiquesTerrain>>;
  try { r = await statistiquesTerrain(l.ex, l.stockage, l.zone.anneaux, "MNT", s.id, { nature: "altitude", budget: CELLULES_FICHE }); }
  catch (e) { if (muet(e)) return ferme(TOPOGRAPHIE.analyse, MOTIFS_TERRAIN.mondialMuet); throw e; }
  if ("indisponible" in r || !r.statistiques.cellulesValides) return ferme(TOPOGRAPHIE.analyse, MOTIFS_TERRAIN.mondialHors);
  const x = r.statistiques, sources = [source(s, empreinte)], v = MOTIFS_TERRAIN.mondialHors;
  const lacunes = [...manques(s), ...(s.etiquette ? [s.etiquette] : [])];
  return surLaZone(TOPOGRAPHIE, l.zone, [
    rubrique("altitude-minimale", x.min, "m", sources, v, lacunes),
    rubrique("altitude-maximale", x.max, "m", sources, v),
    rubrique("altitude-moyenne", x.moyenne, "m", sources, v),
    rubrique("part-couverte", pourCent(r.couvertureValide), "%", sources, v),
    rubrique("pas-du-relief", s.pas, "m", sources, v),
    ...(s.referenceVerticale.statut === "declaree" ? [rubrique("reference-verticale", s.referenceVerticale.libelle, null, sources, v)] : []),
    rubrique("relief-haute-resolution", null, null, sources, MOTIFS_TERRAIN.mondial),
  ]);
}

const lireTopographie = (l: Lecture) => avecMotif(TOPOGRAPHIE, async () => {
  const s = await reliefProbant(l.ex, l.zone.geo, TOPOGRAPHIE.droits);
  if (!s) {
    const m = await reliefMondial(l.ex, l.zone.geo, TOPOGRAPHIE.droits);
    return m ? topographieMondiale(l, m) : ferme(TOPOGRAPHIE.analyse, MOTIFS_TERRAIN.relief);
  }
  const { statistiques: x, couverte, sources } = await mesurer(l, s, "altitude");
  if (!x.cellulesValides) return ferme(TOPOGRAPHIE.analyse, x.cellulesZone ? MOTIFS_TERRAIN.valeur : MOTIFS_TERRAIN.petite);
  const lacunes = manques(s), v = MOTIFS_TERRAIN.valeur;
  return surLaZone(TOPOGRAPHIE, l.zone, [
    rubrique("altitude-minimale", x.min, "m", sources, v, lacunes),
    rubrique("altitude-maximale", x.max, "m", sources, v),
    rubrique("altitude-moyenne", x.moyenne, "m", sources, v),
    rubrique("part-couverte", pourCent(couverte), "%", sources, v),
    ...(s.referenceVerticale.statut === "declaree" ? [rubrique("reference-verticale", s.referenceVerticale.libelle, null, sources, v)] : []),
  ]);
});
export const topographie: Producteur = { ...TOPOGRAPHIE, lire: lireTopographie };

const PENTES = { analyse: "pentes", methode: { id: "terrain-pente-horn-zone", version: "1" }, droits: ["calcul"] } as const satisfies Declaration;
const lirePentes = (l: Lecture) => avecMotif(PENTES, async () => {
  const s = await reliefProbant(l.ex, l.zone.geo, PENTES.droits);
  if (!s) return ferme(PENTES.analyse, await reliefMondial(l.ex, l.zone.geo, PENTES.droits) ? MOTIFS_TERRAIN.mondialPente : MOTIFS_TERRAIN.relief);
  if (!s.pente) return ferme(PENTES.analyse, MOTIFS_TERRAIN.pente);
  const { statistiques: x, couverte, sources } = await mesurer(l, s, "pente");
  if (!x.cellulesValides) return ferme(PENTES.analyse, x.cellulesZone ? MOTIFS_TERRAIN.valeur : MOTIFS_TERRAIN.petite);
  const v = MOTIFS_TERRAIN.valeur;
  return surLaZone(PENTES, l.zone, [
    rubrique("pente-moyenne", x.moyenne, "°", sources, v, manques(s).filter((m) => !m.startsWith("Référence"))),
    rubrique("pente-maximale", x.max, "°", sources, v),
    rubrique("part-couverte", pourCent(couverte), "%", sources, v),
    rubrique("pas-du-relief", s.pas, "m", sources, v),
  ]);
});
export const pentes: Producteur = { ...PENTES, lire: lirePentes };

const COURBES = { analyse: "courbes de niveau", methode: { id: "terrain-courbes-zone", version: "1" }, droits: ["tuiles"] } as const satisfies Declaration;
const lireCourbes = (l: Lecture) => avecMotif(COURBES, async () => {
  const s = await reliefProbant(l.ex, l.zone.geo, COURBES.droits);
  if (!s) return ferme(COURBES.analyse, await reliefMondial(l.ex, l.zone.geo, COURBES.droits) ? MOTIFS_TERRAIN.mondialCourbes : MOTIFS_TERRAIN.relief);
  const minimale = await equidistanceExigeeVersion(l.ex as unknown as PoolClient, s.id);
  const { rows: [c] } = await l.ex.query<{ equidistance: number; empreinte: string; niveaux: number; basse: number | null; haute: number | null }>(`
    WITH zone AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($2), 4326) AS g),
    -- Un relief plat a un calcul terminé sans aucune courbe : il se dit « aucune ne traverse », pas « aucune calculée ».
    calculees AS (SELECT equidistance AS e FROM geodata_terrain_courbes WHERE terrain_version_id=$1
      UNION SELECT (sorties->>'equidistance')::float8 FROM geodata_terrain_traitements
        WHERE etat='termine' AND type IN ('derives', 'courbes') AND sorties->>'versionId'=$1),
    choisie AS (SELECT min(e) AS e FROM calculees WHERE e >= $3::float8)
    SELECT choisie.e AS equidistance, v.empreinte, t.* FROM choisie JOIN geodata_terrain_versions v ON v.id=$1
      CROSS JOIN LATERAL (SELECT count(DISTINCT altitude)::int AS niveaux, min(altitude) AS basse, max(altitude) AS haute
        FROM geodata_terrain_courbes k, zone WHERE k.terrain_version_id=$1 AND k.equidistance=choisie.e AND ST_Intersects(k.geom, zone.g)) t
    WHERE choisie.e IS NOT NULL`, [s.id, l.zone.geo, minimale]);
  if (!c) return ferme(COURBES.analyse, MOTIFS_TERRAIN.courbes);
  // Les courbes sont calculées sur l'original : leur preuve est l'empreinte de la version.
  const sources = [source(s, c.empreinte)], v = MOTIFS_TERRAIN.traversee;
  return surLaZone(COURBES, l.zone, [
    rubrique("equidistance", c.equidistance, "m", sources, v, manques(s)),
    rubrique("niveaux", c.niveaux, null, sources, v),
    rubrique("courbe-basse", c.basse, "m", sources, v),
    rubrique("courbe-haute", c.haute, "m", sources, v),
  ]);
});
export const courbes: Producteur = { ...COURBES, lire: lireCourbes };

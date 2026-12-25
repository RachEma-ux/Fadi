import type { Executeur } from "./acces.js";
import { bilanCellules, rapprocherPopulationLegale, type SerieRecensement } from "./demographie.js";
import { grilleLue } from "./grilles-lues.js";
import { valeurAuPoint, type GrilleRaster } from "./raster.js";

/** G23. Identifiants stables des produits qualifiés, aucune valeur de population embarquée. */
export const NIVEAUX_RECENSEMENT = {
  royaume: "hcp-rgph2024-royaume",
  regions: "hcp-rgph2024-population-regions",
  provinces: "hcp-rgph2024-population-provinces",
  communes: "hcp-rgph2024-population-communes",
} as const;
export type Niveau = keyof typeof NIVEAUX_RECENSEMENT;
export const CLE_WORLDPOP = "worldpop-mar-population-2020";

/** Catalogue commun uniquement. Chaque lecture refait le contrôle des droits et des
 * fichiers de la version demandée, sans repli sur une autre édition. */
export const admissible = `
  s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee'
  AND v.qualification = 'qualifiee' AND NOT v.synthetique
  AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'
  AND v.droits->>'stockage' = 'autorise' AND v.controles->>'ok' = 'true'
  AND btrim(v.licence) <> '' AND btrim(v.attribution) <> ''
  AND EXISTS (SELECT 1 FROM geodata_fichiers f WHERE f.retire_le IS NULL
    AND f.empreinte = v.controles->'empreinte'->>'calculee' AND f.role = 'donnees')`;

/** Tableau du recensement toujours archivé, avec l'empreinte contrôlée à l'import. */
export const tableauArchive = `
  EXISTS (SELECT 1 FROM geodata_fichiers t WHERE t.retire_le IS NULL
    AND t.chemin = v.controles->'tableau'->>'fichier' AND t.empreinte = v.controles->'tableau'->>'empreinte')`;
/** L'indicateur de population légale, toutes populations confondues, et lui seul. */
export const populationLegale = `
  i.titre = 'Population légale' AND i.unite = 'personnes'
  AND i.nature = 'source' AND i.milieu = 'ensemble' AND i.sexe = 'ensemble' AND ${tableauArchive}`;

interface Preuve {
  cle: string; version: string; empreinte: string; attribution: string; licence: string; periode: string;
}

export async function lireRecensement(ex: Executeur, versions: Record<Niveau, string>) {
  const demandes = Object.entries(NIVEAUX_RECENSEMENT).map(([niveau, cle]) => ({ niveau, cle, version: versions[niveau as Niveau] }));
  const { rows } = await ex.query<Preuve & {
    niveau: Niveau; indicateur: string; lignes: SerieRecensement["lignes"];
  }>(`
    SELECT d.niveau, s.cle, v.id AS version, v.empreinte, v.attribution, v.licence, i.periode, i.id AS indicateur,
      jsonb_agg(jsonb_build_object('code', o.code, 'population', a.valeur) ORDER BY o.code) AS lignes
    FROM jsonb_to_recordset($1::jsonb) d(niveau text, cle text, version text)
    JOIN geodata_sources s ON s.cle = d.cle
    JOIN geodata_versions v ON v.source_id = s.id AND v.id = d.version
    JOIN geodata_couches c ON c.version_id = v.id
    JOIN geodata_indicateurs i ON i.couche_id = c.id
    JOIN geodata_objets o ON o.couche_id = c.id
    LEFT JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = o.code
    WHERE ${admissible} AND ${populationLegale}
    GROUP BY d.niveau, s.cle, v.id, i.id ORDER BY d.niveau`, [JSON.stringify(demandes)]);
  if (rows.length !== demandes.length || new Set(rows.map(r => r.niveau)).size !== demandes.length) return null;
  const series = Object.fromEntries(rows.map(r => [r.niveau,
    { versionId: r.version, periode: r.periode, lignes: r.lignes }])) as Record<Niveau, SerieRecensement>;
  return {
    ...rapprocherPopulationLegale(series),
    sources: rows.map(({ lignes, ...preuve }) => preuve),
  };
}

/** Bilan d'une grille gardée en mémoire : parcourir ses cellules une fois suffit. */
const bilans = new WeakMap<GrilleRaster, ReturnType<typeof bilanCellules>>();

/** Lecture distincte du recensement. Le masque et le pas sont ceux de la grille en base. */
export async function lireEstimationWorldPop(ex: Executeur, version: string, lon: number, lat: number) {
  if (![lon, lat].every(Number.isFinite)) return null;
  const { rows } = await ex.query<Preuve & {
    couche: string; unite: string; precision_donnees: string | null;
  }>(`
    SELECT s.cle, v.id AS version, v.empreinte, v.periode, v.attribution, v.licence, v.precision_donnees,
      c.id AS couche, r.description->>'unite' AS unite
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_rasters r ON r.couche_id = c.id
    WHERE ${admissible} AND v.id = $1 AND s.cle = 'worldpop-mar-population-2020'
      AND r.description->>'unite' = 'habitants/cellule' AND v.periode IS NOT NULL`, [version]);
  if (rows.length !== 1) return null;
  const { couche, ...source } = rows[0]!;
  const lue = await grilleLue(ex, couche);
  if (!lue) return null;
  const { grille } = lue;
  const { largeur, hauteur, emprise: [ouest, sud, est, nord] } = grille;
  let cellules = bilans.get(grille);
  if (!cellules) bilans.set(grille, cellules = bilanCellules(grille.valeurs, grille.nodata));
  return {
    nature: "estimation" as const, source, largeur, hauteur, emprise: grille.emprise,
    pasDegres: [(est - ouest) / largeur, (nord - sud) / hauteur],
    cellules, valeur: valeurAuPoint(grille, lon, lat),
  };
}

/** GHSL reste documentaire. Aucun accès au fournisseur ni repli sur une autre série. */
export async function blocageGhsl(ex: Executeur) {
  const { rows } = await ex.query<{
    id: string; niveau_preuve: string; statut: string; couverture_effective: string; verification_connecteur: string;
  }>(`SELECT id, niveau_preuve, statut, couverture_effective, verification_connecteur
      FROM geodata_registre_sources WHERE id = $1 AND retire_le IS NULL`, ["GL-GHSL"]);
  return {
    etat: "bloque" as const, valeur: null, preuve: rows[0] ?? null,
    motif: "Qualification requise par produit et édition, avec résolution, emprise, archive et autorisations par usage.",
  };
}

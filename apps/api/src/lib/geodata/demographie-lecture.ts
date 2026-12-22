import { VERSION_CONSULTABLE, type Executeur } from "./acces.js";
import { bilanCellules, rapprocherPopulationLegale, type SerieRecensement } from "./demographie.js";
import { decompresser, valeurAuPoint } from "./raster.js";

/** G23. Identifiants stables des produits qualifiés, aucune valeur de population embarquée. */
const niveaux = {
  royaume: "hcp-rgph2024-royaume",
  regions: "hcp-rgph2024-population-regions",
  provinces: "hcp-rgph2024-population-provinces",
  communes: "hcp-rgph2024-population-communes",
} as const;
type Niveau = keyof typeof niveaux;

/** Catalogue commun uniquement. Chaque lecture refait le contrôle des droits et des
 * fichiers de la version demandée, sans repli sur une autre édition. */
const admissible = `
  s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee'
  AND v.qualification = 'qualifiee' AND NOT v.synthetique
  AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'
  AND v.droits->>'stockage' = 'autorise' AND v.controles->>'ok' = 'true'
  AND btrim(v.licence) <> '' AND btrim(v.attribution) <> ''
  AND EXISTS (SELECT 1 FROM geodata_fichiers f WHERE f.retire_le IS NULL
    AND f.empreinte = v.controles->'empreinte'->>'calculee' AND f.role = 'donnees')`;

interface Preuve {
  cle: string; version: string; empreinte: string; attribution: string; licence: string; periode: string;
}

/** Version en vigueur de chaque niveau : la dernière publiée et consultable. Son admission au calcul est contrôlée
 * ensuite par la lecture, sans repli sur une version plus ancienne. */
export async function versionsRecensement(ex: Executeur, espaceId: string): Promise<Partial<Record<Niveau, string>>> {
  const { rows } = await ex.query<{ cle: string; version: string }>(`
    SELECT DISTINCT ON (s.cle) s.cle, v.id AS version
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    WHERE s.cle = ANY($2::text[]) AND s.espace_id IS NULL AND v.espace_id IS NULL AND ${VERSION_CONSULTABLE("v", "$1")}
    ORDER BY s.cle, v.publiee_le DESC NULLS LAST, v.id DESC`, [espaceId, Object.values(niveaux)]);
  const parCle = new Map(rows.map(r => [r.cle, r.version]));
  return Object.fromEntries(Object.entries(niveaux).flatMap(([n, cle]) => parCle.has(cle) ? [[n, parCle.get(cle)!]] : []));
}

/** Séries de population légale des niveaux demandés. Un niveau absent, non admissible ou ambigu n'est pas rendu. */
export async function lireSeriesRecensement(ex: Executeur, versions: Partial<Record<Niveau, string>>) {
  const demandes = Object.entries(niveaux).flatMap(([niveau, cle]) => {
    const version = versions[niveau as Niveau];
    return version ? [{ niveau, cle, version }] : [];
  });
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
    WHERE ${admissible} AND i.titre = 'Population légale' AND i.unite = 'personnes'
      AND i.nature = 'source' AND i.milieu = 'ensemble' AND i.sexe = 'ensemble'
      AND EXISTS (SELECT 1 FROM geodata_fichiers t WHERE t.retire_le IS NULL
        AND t.chemin = v.controles->'tableau'->>'fichier' AND t.empreinte = v.controles->'tableau'->>'empreinte')
    GROUP BY d.niveau, s.cle, v.id, i.id ORDER BY d.niveau`, [JSON.stringify(demandes)]);
  const uniques = rows.filter(r => rows.filter(x => x.niveau === r.niveau).length === 1);
  const series: Partial<Record<Niveau, SerieRecensement>> = Object.fromEntries(uniques.map(r => [r.niveau,
    { versionId: r.version, periode: r.periode, lignes: r.lignes }]));
  return { series, sources: uniques.map(({ lignes, ...preuve }) => preuve) };
}

const complete = (s: Partial<Record<Niveau, SerieRecensement>>): s is Record<Niveau, SerieRecensement> =>
  (Object.keys(niveaux) as Niveau[]).every(n => s[n]);

/** Les quatre niveaux rapprochés, ou `null` si l'un manque. */
export function rapprocherSeries(series: Partial<Record<Niveau, SerieRecensement>>) {
  return complete(series) ? rapprocherPopulationLegale(series) : null;
}

export async function lireRecensement(ex: Executeur, versions: Record<Niveau, string>) {
  const { series, sources } = await lireSeriesRecensement(ex, versions);
  const rapprochement = rapprocherSeries(series);
  return rapprochement && { ...rapprochement, sources };
}

/** Lecture distincte du recensement. Le masque et le pas sont ceux de la grille en base. */
export async function lireEstimationWorldPop(ex: Executeur, version: string, lon: number, lat: number) {
  if (![lon, lat].every(Number.isFinite)) return null;
  const { rows } = await ex.query<Preuve & {
    largeur: number; hauteur: number; ouest: number; sud: number; est: number; nord: number;
    valeurs: Buffer; nodata: number | null; unite: string; precision_donnees: string | null;
  }>(`
    SELECT s.cle, v.id AS version, v.empreinte, v.periode, v.attribution, v.licence, v.precision_donnees,
      r.largeur, r.hauteur, r.ouest, r.sud, r.est, r.nord, r.valeurs, r.nodata, r.description->>'unite' AS unite
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_rasters r ON r.couche_id = c.id
    WHERE ${admissible} AND v.id = $1 AND s.cle = 'worldpop-mar-population-2020'
      AND r.description->>'unite' = 'habitants/cellule' AND v.periode IS NOT NULL`, [version]);
  if (rows.length !== 1) return null;
  const { valeurs, largeur, hauteur, ouest, sud, est, nord, nodata, ...source } = rows[0]!;
  const grille = { largeur, hauteur, emprise: [ouest, sud, est, nord] as const, nodata,
    valeurs: decompresser(valeurs, largeur * hauteur) };
  return {
    nature: "estimation" as const, source, largeur, hauteur, emprise: grille.emprise,
    pasDegres: [(est - ouest) / largeur, (nord - sud) / hauteur],
    cellules: bilanCellules(grille.valeurs, nodata), valeur: valeurAuPoint(grille, lon, lat),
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

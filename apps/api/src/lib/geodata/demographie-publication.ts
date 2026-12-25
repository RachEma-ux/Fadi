/**
 * PLA-130 : publication des jeux de population (HCP/RGPH, WorldPop, GHSL) à partir des lecteurs G23.
 *
 * Pour chaque jeu, la version commune publiée la plus récente est la seule candidate : si elle ne remplit pas une
 * condition (qualification, droits, licence, contrôles, fichiers archivés), le jeu est refusé avec son motif, jamais
 * remplacé par une édition plus ancienne. Un jeu publié porte toujours sa source. Motifs en codes : les phrases sont
 * dans l'interface. Lecture seule ; aucune donnée n'est chargée ici.
 */
import {
  lireDroits, verifierUsage, type EstimationPopulation, type JeuPopulation, type MotifRefusPopulation, type RapprochementPopulation,
  type UnitePopulation, type Usage,
} from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { DonneesIncoherentes } from "./demographie.js";
import {
  admissible, blocageGhsl, CLE_WORLDPOP, lireEstimationWorldPop, lireRecensement, NIVEAUX_RECENSEMENT, populationLegale, tableauArchive,
  type Niveau,
} from "./demographie-lecture.js";

/** État de la dernière version publiée d'une source, tel que la base le donne. */
export interface LigneJeu {
  cle: string; titre: string; producteur: string; version: string | null; empreinte: string; libelle: string; periode: string | null;
  licence: string; attribution: string; droits: unknown; qualification: string; synthetique: boolean;
  controles_ok: boolean; donnees_archivees: boolean; tableau_archive: boolean; admissible: boolean;
}

const USAGES_REQUIS = ["consultation", "calcul", "stockage"] as const satisfies readonly Usage[];

/** Premier motif de refus d'une version, dans un ordre fixe ; null si elle peut être publiée. */
export function motifRefus(l: LigneJeu | undefined, tableau: boolean): { motif: MotifRefusPopulation; usage: Usage | null } | null {
  const refus = (motif: MotifRefusPopulation, usage: Usage | null = null) => ({ motif, usage });
  if (!l) return refus("source-absente");
  if (l.version === null) return refus("non-publiee");
  if (l.qualification !== "qualifiee") return refus("qualification-provisoire");
  if (l.synthetique) return refus("donnees-synthetiques");
  const droits = lireDroits(l.droits);
  const manquant = USAGES_REQUIS.find((u) => !verifierUsage(droits, u).ok);
  if (manquant) return refus("usage-non-autorise", manquant);
  if (!l.licence.trim() || !l.attribution.trim()) return refus("licence-absente");
  if (!l.controles_ok) return refus("controles-refuses");
  if (!l.donnees_archivees || (tableau && !l.tableau_archive)) return refus("fichier-absent");
  // La condition SQL des lecteurs garde le dernier mot : elle ne peut pas être plus permissive ici.
  return l.admissible ? null : refus("controles-refuses");
}

const JEUX_SQL = `
  SELECT s.cle, s.titre, s.producteur, v.id AS version, v.empreinte, v.libelle, v.periode, v.licence, v.attribution, v.droits,
    v.qualification, v.synthetique, coalesce(v.controles->>'ok' = 'true', false) AS controles_ok,
    EXISTS (SELECT 1 FROM geodata_fichiers f WHERE f.retire_le IS NULL AND f.role = 'donnees'
      AND f.empreinte = v.controles->'empreinte'->>'calculee') AS donnees_archivees,
    ${tableauArchive} AS tableau_archive, coalesce(${admissible}, false) AS admissible
  FROM geodata_sources s
  LEFT JOIN LATERAL (
    SELECT * FROM geodata_versions x WHERE x.source_id = s.id AND x.espace_id IS NULL AND x.etat = 'publiee'
    ORDER BY x.publiee_le DESC NULLS LAST, x.id LIMIT 1
  ) v ON true
  WHERE s.espace_id IS NULL AND s.cle = ANY($1::text[])`;

const CLES: readonly { cle: string; niveau: Niveau | null }[] = [
  ...(Object.entries(NIVEAUX_RECENSEMENT) as [Niveau, string][]).map(([niveau, cle]) => ({ niveau, cle })),
  { cle: CLE_WORLDPOP, niveau: null },
];

function jeu(cle: string, niveau: Niveau | null, l: LigneJeu | undefined): JeuPopulation {
  const refus = motifRefus(l, niveau !== null);
  const base = { cle, niveau, registre: null, nature: niveau === null ? "estimation" as const : "population-legale" as const };
  if (refus || !l) return { ...base, etat: "refuse", motif: refus?.motif ?? "source-absente", usage: refus?.usage ?? null, source: null };
  return {
    ...base, etat: "publie", motif: null, usage: null,
    source: {
      id: l.version!, revision: l.empreinte, titre: l.titre, fournisseur: l.producteur, version: l.libelle, periode: l.periode,
      licence: l.licence, attribution: l.attribution, droits: lireDroits(l.droits),
    },
  };
}

/** Les jeux de population, publiés ou refusés, dans un ordre fixe. GHSL reste refusé tant qu'aucun produit n'est qualifié. */
export async function jeuxPopulation(ex: Executeur): Promise<JeuPopulation[]> {
  const { rows } = await ex.query<LigneJeu>(JEUX_SQL, [CLES.map((c) => c.cle)]);
  const parCle = new Map(rows.map((r) => [r.cle, r]));
  const { preuve } = await blocageGhsl(ex);
  return [
    ...CLES.map(({ cle, niveau }) => jeu(cle, niveau, parCle.get(cle))),
    { cle: "GL-GHSL", niveau: null, nature: "estimation", etat: "refuse", motif: "qualification-requise", usage: null, source: null,
      registre: preuve && { id: preuve.id, statut: preuve.statut, niveauPreuve: preuve.niveau_preuve } },
  ];
}

/** Une donnée contradictoire devient un refus motivé ; une panne de lecture reste une erreur. */
async function saufIncoherence<T>(lire: () => Promise<T>): Promise<T | "donnees-incoherentes"> {
  try { return await lire(); } catch (e) {
    if (e instanceof DonneesIncoherentes) return "donnees-incoherentes";
    throw e;
  }
}

/** Comparaison des quatre niveaux du recensement : possible seulement si les quatre jeux sont publiés. */
export async function rapprochementPopulation(ex: Executeur, jeux: readonly JeuPopulation[]): Promise<RapprochementPopulation> {
  const versions: Partial<Record<Niveau, string>> = {};
  for (const j of jeux) if (j.niveau && j.source) versions[j.niveau] = j.source.id;
  const { royaume, regions, provinces, communes } = versions;
  if (!royaume || !regions || !provinces || !communes) return { etat: "refuse", motif: "niveau-manquant" };
  const r = await saufIncoherence(() => lireRecensement(ex, { royaume, regions, provinces, communes }));
  if (r === "donnees-incoherentes") return { etat: "refuse", motif: r };
  if (!r) return { etat: "refuse", motif: "lecture-incomplete" };
  const { periode, concordance, ecartCommunes, couvertureCommunes } = r;
  const niveaux = { royaume: r.royaume, regions: r.regions, provinces: r.provinces, communes: r.communes };
  return { etat: "publie", periode, niveaux, concordance, ecartCommunes, couvertureCommunes };
}

const UNITES_DEBUT = `
  SELECT d.niveau, o.code, coalesce(o.nom, o.code) AS nom, coalesce(p.liste, '[]'::jsonb) AS ancetres, a.valeur AS population,
    CASE WHEN a.valeur IS NULL THEN coalesce(a.motif_absence, 'non-evaluee') END AS "motifAbsence",
    i.periode, i.unite, i.titre AS definition, v.id AS "versionId"
  FROM jsonb_to_recordset($1::jsonb) d(rang int, niveau text, cle text, version text)
  JOIN geodata_sources s ON s.cle = d.cle
  JOIN geodata_versions v ON v.source_id = s.id AND v.id = d.version
  JOIN geodata_couches c ON c.version_id = v.id
  JOIN geodata_indicateurs i ON i.couche_id = c.id
  JOIN geodata_objets o ON o.couche_id = c.id
  LEFT JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = o.code
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('niveau', da.niveau, 'code', oa.code, 'nom', coalesce(oa.nom, oa.code)) ORDER BY da.rang DESC) AS liste
    FROM jsonb_to_recordset($1::jsonb) da(rang int, niveau text, version text)
    JOIN geodata_couches ca ON ca.version_id = da.version
    JOIN geodata_objets oa ON oa.couche_id = ca.id
    WHERE da.rang < d.rang AND (da.niveau = 'royaume'
      OR (da.niveau = 'regions' AND oa.code = o.proprietes->>'region')
      OR (da.niveau = 'provinces' AND oa.code = o.proprietes->>'province'))
  ) p ON true
  WHERE ${admissible} AND ${populationLegale} AND i.periode IS NOT NULL`;
/** Comparaison sans casse ni accent, des deux côtés. */
const SANS_ACCENT = (x: "$2" | "o.nom") => `translate(lower(${x}), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc')`;
const UNITES_PAR_NOM = `${UNITES_DEBUT} AND position(${SANS_ACCENT("$2")} IN ${SANS_ACCENT("o.nom")}) > 0
  ORDER BY (${SANS_ACCENT("o.nom")} = ${SANS_ACCENT("$2")}) DESC, d.rang, o.nom, o.code LIMIT $3`;
const UNITES_AU_POINT = `${UNITES_DEBUT} AND ST_Covers(o.geom, ST_SetSRID(ST_MakePoint($2, $3), 4326))
  ORDER BY d.rang DESC, o.code LIMIT $4`;

/** Plafond d'une recherche : au-delà, la réponse le dit et demande de préciser. */
export const UNITES_MAX = 50;

const cibles = (jeux: readonly JeuPopulation[]) => JSON.stringify(jeux.flatMap((j, rang) =>
  j.niveau && j.source ? [{ rang, niveau: j.niveau, cle: j.cle, version: j.source.id }] : []));

/** Population légale des unités dont le nom contient le texte cherché, dans les seuls jeux publiés. */
export async function chercherPopulation(ex: Executeur, jeux: readonly JeuPopulation[], texte: string) {
  const { rows } = await ex.query<UnitePopulation>(UNITES_PAR_NOM, [cibles(jeux), texte, UNITES_MAX + 1]);
  return { unites: rows.slice(0, UNITES_MAX), tronque: rows.length > UNITES_MAX };
}

/**
 * Population à un point : unités du recensement qui le contiennent, et estimation de la cellule WorldPop. Les deux
 * lectures restent distinctes : une estimation ne remplace ni ne complète une population légale.
 */
export async function populationAuPoint(ex: Executeur, jeux: readonly JeuPopulation[], lon: number, lat: number):
Promise<{ unites: UnitePopulation[]; estimation: EstimationPopulation }> {
  const { rows: unites } = await ex.query<UnitePopulation>(UNITES_AU_POINT, [cibles(jeux), lon, lat, UNITES_MAX]);
  const refus = (motif: MotifRefusPopulation) => ({ unites, estimation: { etat: "refuse" as const, motif } });
  const grille = jeux.find((j) => j.cle === CLE_WORLDPOP);
  if (!grille?.source) return refus(grille?.motif ?? "source-absente");
  const { id } = grille.source;
  const lue = await saufIncoherence(() => lireEstimationWorldPop(ex, id, lon, lat));
  if (lue === "donnees-incoherentes") return refus(lue);
  if (!lue) return refus("lecture-incomplete");
  return {
    unites,
    estimation: { etat: "publie", valeur: lue.valeur, unite: lue.source.unite, pasDegres: lue.pasDegres, precision: lue.source.precision_donnees },
  };
}

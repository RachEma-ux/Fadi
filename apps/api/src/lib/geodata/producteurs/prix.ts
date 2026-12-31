/**
 * Fiche « prix immobiliers » : prix demandés dans les annonces, tels que publiés par l'éditeur pour la ville entière. La
 * condition de service des prix (droits et revue en cours de validité) est la même que partout ; rien n'est calculé.
 */
import { rubrique, type RubriqueAnalyse, type SourceAnalyse, type TypeBien } from "@parcours/geodata-model";
import { AGREGATS_CONSULTABLES } from "../prix-servie.js";
import { communesDeLaZone } from "./communes.js";
import { ferme, type Declaration, type Producteur } from "./contrat.js";

export const MOTIFS_PRIX = {
  absent: "Aucun prix publié et autorisé pour les communes de cette zone.",
  commune: "Aucun prix publié et autorisé pour cette commune.",
  valeur: "Prix au m² non publié par l’éditeur.",
} as const;
const PRIX = { analyse: "prix immobiliers", methode: { id: "prix-medians-publies", version: "1" }, droits: ["stockage"] } as const satisfies Declaration;

interface Ligne extends SourceAnalyse {
  readonly code: string; readonly transaction: "vente" | "location"; readonly bien: TypeBien; readonly annonces: number;
  readonly prix: number | null; readonly approximatif: boolean | null;
}
/** Dernière édition consultable de chaque commune ; une ligne de quartier n'a pas de limite publiée, elle n'est pas reprise. */
const SQL_PRIX = `SELECT l.* FROM (
    SELECT a.code_rattache AS code, a.transaction, a.ordre, a.type_bien AS bien, a.nombre_annonces AS annonces,
      a.prix_m2::float8 AS prix, a.prix_m2_approximatif AS approximatif, s.titre AS nom, NULL::text AS edition,
      to_char(v.publiee_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "publieeLe", v.id AS version, v.empreinte,
      to_char(a.periode_debut, 'DD.MM.YYYY') || ' - ' || to_char(a.periode_fin, 'DD.MM.YYYY') AS periode, v.licence, v.attribution,
      dense_rank() OVER (PARTITION BY a.code_rattache ORDER BY v.publiee_le DESC, v.id DESC) AS rang
    ${AGREGATS_CONSULTABLES} AND a.niveau_geo = 'ville' AND a.etat_rattachement = 'exact' AND a.code_rattache = ANY($1::text[])
      AND v.qualification = 'qualifiee' AND NOT v.synthetique AND v.droits->>'stockage' = 'autorise') l
  WHERE l.rang = 1 ORDER BY l.code, l.ordre`;

export const prix: Producteur = { ...PRIX, lire: async (l) => {
  const lues = await communesDeLaZone(l);
  if (typeof lues === "string") return ferme(PRIX.analyse, lues);
  const { rows } = await l.ex.query<Ligne & Record<string, unknown>>(SQL_PRIX, [lues.communes.map((c) => c.code)]);
  if (!rows.length) return ferme(PRIX.analyse, MOTIFS_PRIX.absent);
  // Vente et location se lisent séparément : une commune sans prix d'une sorte le dit dans chacune.
  const rubriques = (["vente", "location"] as const).flatMap((sorte) => lues.communes.flatMap((c): RubriqueAnalyse[] => {
    const siennes = rows.filter((r) => r.code === c.code && r.transaction === sorte);
    if (!siennes.length) return [{ ...rubrique(`prix-m2-${sorte}`, null, null, [], MOTIFS_PRIX.commune), lieu: c.nom }];
    return siennes.map((r) => {
      const source: SourceAnalyse = { nom: r.nom, edition: r.edition, publieeLe: r.publieeLe, version: r.version, empreinte: r.empreinte, periode: r.periode, licence: r.licence, attribution: r.attribution };
      return { ...rubrique(`prix-m2-${sorte}`, r.prix, sorte === "vente" ? "DH/m²" : "DH/m² par mois", [source], MOTIFS_PRIX.valeur),
        lieu: c.nom, bien: r.bien, annonces: r.annonces, ...(r.approximatif && { approximatif: true }) };
    });
  }));
  return { ...ferme(PRIX.analyse, ""), methode: PRIX.methode, portee: lues.portee, rubriques };
} };

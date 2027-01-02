/**
 * STU-369 (Studio 06) : indicateurs d'une version du registre GeoData, lus pour le diagnostic territorial.
 *
 * L'appelant a vérifié les droits de la version. Rien n'est déduit : une valeur absente garde son motif, une période non
 * publiée reste absente, et la nature de l'indicateur (effectif, part, moyenne, taux), que le registre ne porte pas, est
 * laissée à la personne. Un indicateur repris est comparé au registre à chaque enregistrement de l'étude.
 */
import { lireValeur, type MotifAbsence } from "@parcours/geodata-model";
import type { DiagnosticTerritorial } from "@parcours/domain-model";
import { requete, type Executeur } from "./geodata/acces.js";

export interface CoucheIndicateurs { readonly id: string; readonly titre: string; readonly niveau: string | null }
export interface UniteSource { readonly code: string; readonly nom: string | null; readonly niveau: string | null }
export interface IndicateurSource {
  readonly id: string;
  readonly titre: string;
  readonly unite: string;
  readonly periode: string | null;
  readonly valeur: number | null;
  readonly motifAbsence: MotifAbsence | null;
}

/** Unités montrées pour une recherche ; au-delà, la réponse le dit et la personne précise. */
export const UNITES_MONTREES = 20;

export async function lireUnitesSource(ex: Executeur, version: string, couche: string | undefined, recherche: string): Promise<{
  couches: CoucheIndicateurs[]; unites: UniteSource[]; tronque: boolean;
} | null> {
  const couches = await requete<{ id: string; titre: string; niveau: string | null }>(`
    SELECT c.id, c.titre, c.niveau FROM geodata_couches c
     WHERE c.version_id = $1 AND EXISTS (SELECT 1 FROM geodata_indicateurs i WHERE i.couche_id = c.id)
     ORDER BY c.titre, c.id`, [version], ex);
  if (couche === undefined) return { couches, unites: [], tronque: false };
  if (!couches.some((c) => c.id === couche)) return null;
  // Recherche littérale : `strpos` ne lit ni « % » ni « _ » comme des jokers.
  const unites = await requete<{ code: string; nom: string | null; niveau: string | null }>(`
    SELECT code, nom, niveau FROM geodata_objets
     WHERE couche_id = $1 AND ($2 = '' OR strpos(lower(coalesce(nom, '')), lower($2)) > 0 OR code = $2)
     ORDER BY (code = $2 OR lower(coalesce(nom, '')) = lower($2)) DESC, nom, code LIMIT $3`, [couche, recherche, UNITES_MONTREES + 1], ex);
  return { couches, unites: unites.slice(0, UNITES_MONTREES), tronque: unites.length > UNITES_MONTREES };
}

export async function lireIndicateursUnite(ex: Executeur, version: string, couche: string, code: string): Promise<{
  unite: UniteSource; publieeLe: string | null; indicateurs: IndicateurSource[];
} | null> {
  const [unite] = await requete<UniteSource & { publiee_le: Date | null }>(`
    SELECT o.code, o.nom, o.niveau, v.publiee_le FROM geodata_objets o
      JOIN geodata_couches c ON c.id = o.couche_id JOIN geodata_versions v ON v.id = c.version_id
     WHERE c.id = $1 AND c.version_id = $2 AND o.code = $3`, [couche, version, code], ex);
  if (!unite) return null;
  const lignes = await requete<{ id: string; titre: string; unite: string; periode: string | null; valeur: number | null; motif: string | null }>(`
    SELECT i.id, i.titre, i.unite, i.periode, a.valeur, coalesce(a.motif_absence, CASE WHEN a.valeur IS NULL THEN 'non-appariee' END) AS motif
      FROM geodata_indicateurs i LEFT JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = $2
     WHERE i.couche_id = $1 ORDER BY i.nature DESC, i.ordre, i.titre, i.id`, [couche, code], ex);
  return {
    unite: { code: unite.code, nom: unite.nom, niveau: unite.niveau },
    publieeLe: unite.publiee_le?.toISOString() ?? null,
    indicateurs: lignes.map(({ motif, valeur, periode, ...i }) => ({ ...i, periode: periode?.trim() || null, ...lireValeur(valeur, motif) })),
  };
}

/** Identifiants des indicateurs repris dont la définition, l'unité, la période ou la valeur n'est pas celle du registre. */
export async function indicateursDifferents(ex: Executeur, diagnostic: DiagnosticTerritorial): Promise<string[]> {
  const repris = diagnostic.indicateurs.flatMap((i) => (i.geodata && i.valeur.etat === "observee" ? [{ ...i, geodata: i.geodata, valeur: i.valeur }] : []));
  if (repris.length === 0) return [];
  const lignes = await requete<{ rang: number; titre: string; unite: string; periode: string | null; valeur: number | null }>(`
    SELECT r.rang, i.titre, i.unite, i.periode, a.valeur
      FROM jsonb_to_recordset($1::jsonb) AS r(rang int, version text, couche text, indicateur text, code text)
      JOIN geodata_couches c ON c.id = r.couche AND c.version_id = r.version
      JOIN geodata_indicateurs i ON i.id = r.indicateur AND i.couche_id = c.id
      JOIN geodata_objets o ON o.couche_id = c.id AND o.code = r.code
      JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = o.code`,
  [JSON.stringify(repris.map(({ geodata: g, valeur }, rang) => ({ rang, version: valeur.source.id, couche: g.couche, indicateur: g.indicateur, code: g.code })))], ex);
  const lues = new Map(lignes.map((l) => [l.rang, l]));
  return repris.filter((i, rang) => {
    const l = lues.get(rang);
    const publiee = l?.periode?.trim();
    return !l || l.valeur !== i.valeur.valeur || l.unite.trim() !== i.valeur.unite || l.titre.trim() !== i.definition || (publiee ? publiee !== i.periode : false);
  }).map((i) => i.id);
}

import { calculTerritorial, lireValeur, seriePeriode, type MesureTerritoriale, type ValeurIndicateur } from "@parcours/geodata-model";
import { VERSION_CONSULTABLE, type Executeur } from "./acces.js";

interface UniteEpinglee { versionId: string; coucheId: string; code: string }
interface Observation extends UniteEpinglee { indicateurId: string }
export type DemandeTerritoriale =
  | { operation: "surface-m2"; zone: UniteEpinglee }
  | { operation: "densite-km2"; zone: Observation }
  | { operation: "ratio" | "evolution-pourcent"; zone: Observation; reference: Observation };

interface Ligne {
  empreinte: string;
  aire: number;
  definition: string | null;
  unite: string | null;
  periode: string | null;
  valeur: number | null;
  motif: string | null;
  meme_emprise: boolean;
  incomplet: boolean;
  sans_contour: number | null;
}

/** Contour d'une entrée : incomplet si la source le dit ; nombre d'entités publiées sans contour quand elle le donne. */
export interface Contour { readonly incomplet: boolean; readonly sansContour: number | null }

/** Terme d'un calcul, écrit à côté du résultat : le dénominateur et son année se lisent toujours (rang = entrée citée). */
export interface Operande { readonly mesure: ValeurIndicateur; readonly unite: string | null; readonly rang: number; readonly contour: Contour }

/** Cause d'un calcul non fait alors que ses deux termes sont lus : le motif la dit, jamais « mesure absente ». */
export type CauseCalcul = "periode-non-reconnue" | "denominateur-nul";

/** Un seul instantané pour les deux lectures et les droits. L'espace provient de la session.
 * L'absence de résultat ne distingue pas une référence inexistante d'une référence interdite.
 * Aucun prorata de population sur une intersection partielle. */
export async function statistiqueTerritoriale(ex: Executeur, espaceId: string, demande: DemandeTerritoriale) {
  const { operation, zone } = demande;
  const cible = (z: UniteEpinglee) => ({
    version: z.versionId, couche: z.coucheId, code: z.code,
    indicateur: "indicateurId" in z ? z.indicateurId : null,
  });
  const zones = [cible(zone)];
  if (operation === "ratio" || operation === "evolution-pourcent") {
    if (!demande.reference) return null;
    zones.push(cible(demande.reference));
  } else if (operation !== "surface-m2" && operation !== "densite-km2") return null;
  if (operation !== "surface-m2" && zones.some(z => !z.indicateur)) return null;
  const { rows } = await ex.query<Ligne>(`
    WITH lectures AS (
      SELECT cible.rang, v.empreinte, o.geom,
        (o.proprietes->>'contour_complet' = 'false'
          OR o.proprietes->>'entites_sans_contour' ~ '^[1-9][0-9]*$') IS TRUE AS incomplet,
        CASE WHEN o.proprietes->>'entites_sans_contour' ~ '^[0-9]{1,9}$' THEN (o.proprietes->>'entites_sans_contour')::int END AS sans_contour,
        i.unite, i.periode, a.valeur, a.motif_absence AS motif,
        jsonb_build_array(v.source_id, o.code, i.titre, i.nature, i.methode, i.denominateur,
          i.description, i.famille, i.modalite, i.milieu, i.sexe)::text AS definition
      FROM jsonb_to_recordset($2::jsonb) cible(rang int, version text, couche text, code text, indicateur text)
      JOIN geodata_versions v ON v.id = cible.version
      JOIN geodata_couches c ON c.version_id = v.id AND c.id = cible.couche
      JOIN geodata_objets o ON o.couche_id = c.id AND o.code = cible.code
      LEFT JOIN geodata_indicateurs i ON i.couche_id = c.id AND i.id = cible.indicateur
      LEFT JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = o.code
      WHERE ${VERSION_CONSULTABLE("v", "$1")} AND v.qualification = 'qualifiee'
        AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'
        AND (cible.indicateur IS NULL OR i.id IS NOT NULL)
        AND GeometryType(o.geom) IN ('POLYGON', 'MULTIPOLYGON') AND ST_IsValid(o.geom) AND NOT ST_IsEmpty(o.geom)
    )
    SELECT l.empreinte, ST_Area(l.geom::geography) AS aire, l.definition, l.unite, l.periode,
      l.valeur, l.motif, l.incomplet, l.sans_contour, ST_Equals(l.geom, origine.geom) AS meme_emprise
    FROM lectures l JOIN lectures origine ON origine.rang = 0 ORDER BY l.rang`,
    [espaceId, JSON.stringify(zones.map((z, rang) => ({ ...z, rang })))]);
  const premiere = rows[0];
  if (!premiere || rows.length !== zones.length) return null;
  const entrees = rows.map((r, i) => ({ ...zones[i]!, empreinte: r.empreinte, periode: r.periode }));
  // Une population publiée pour toute une unité ne décrit pas son seul contour disponible.
  const aire = premiere.incomplet ? lireValeur(null, "hors-couverture")
    : lireValeur(premiere.aire > 0 ? premiere.aire : null, null);
  // Contour partiel. Un même objet lu deux fois (deux indicateurs de la même unité, même version et couche) ne compte
  // qu'une fois ; deux éditions ne s'additionnent pas : chaque terme garde le nombre de son édition, et le résultat ne
  // donne un nombre que s'il n'y a qu'un objet incomplet.
  const contours: Contour[] = rows.map((r) => ({ incomplet: r.incomplet, sansContour: r.incomplet ? r.sans_contour : null }));
  const objetsIncomplets = new Map(rows.flatMap((r, i) => r.incomplet
    ? [[`${zones[i]!.version}|${zones[i]!.couche}|${zones[i]!.code}`, r.sans_contour] as const] : []));
  const contour: Contour = { incomplet: objetsIncomplets.size > 0, sansContour: objetsIncomplets.size === 1 ? [...objetsIncomplets.values()][0]! : null };
  if (operation === "surface-m2")
    return { operation, entrees, mesure: aire, unite: "m²", operandes: [] as Operande[], contour, cause: null as CauseCalcul | null };
  const observation = (r: Ligne): MesureTerritoriale => ({
    emprise: zone.coucheId, definition: r.definition ?? "",
    date: r.periode ?? "", unite: r.unite ?? "", mesure: lireValeur(r.valeur, r.motif),
  });
  const a = observation(premiere);
  const b = operation === "densite-km2"
    ? { ...a, definition: "ST_Area(geography)", unite: "m²", mesure: aire }
    : observation(rows[1]!);
  const mesure = rows.some(r => r.incomplet) ? lireValeur(null, "hors-couverture") : rows.some(r => !r.meme_emprise)
    ? lireValeur(null, "non-comparable") : calculTerritorial(operation, a, b);
  // Deux termes lus et pourtant aucun résultat : la période (vide ou d'une forme non reconnue) ou un dénominateur nul.
  const cause: CauseCalcul | null = mesure.valeur !== null || mesure.motifAbsence !== "non-evaluee"
    || a.mesure.valeur === null || b.mesure.valeur === null ? null
    : !seriePeriode(a.date) || !seriePeriode(b.date) ? "periode-non-reconnue"
    : b.mesure.valeur === 0 ? "denominateur-nul" : null;
  const unite = operation === "ratio" ? "1" : operation === "evolution-pourcent" ? "%" : a.unite ? a.unite + "/km²" : null;
  // Numérateur puis dénominateur, tels que lus (une absence garde son motif, jamais zéro) ; la surface en km².
  const surfaceKm2: ValeurIndicateur = aire.valeur === null ? aire : lireValeur(aire.valeur / 1_000_000, null);
  const operandes: Operande[] = [
    { mesure: a.mesure, unite: a.unite || null, rang: 0, contour: contours[0]! },
    operation === "densite-km2" ? { mesure: surfaceKm2, unite: "km²", rang: 0, contour: contours[0]! }
      : { mesure: b.mesure, unite: b.unite || null, rang: 1, contour: contours[1]! },
  ];
  return { operation, entrees, mesure, unite, operandes, contour, cause };
}

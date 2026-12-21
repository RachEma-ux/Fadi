import { z } from "zod";
import {
  canonique, classer, COULEUR_ABSENTE, couleurCategorie, lireValeur, type ContexteDiagramme, type CoucheComposee,
  type DefinitionDiagramme, type GeometrieCoucheDiagramme, type LectureGeometrieDiagramme,
  type RefusGeometrieDiagramme, type ResultatAnalytiqueDiagramme,
} from "@parcours/geodata-model";
import { categoriesDeCouche } from "../../routes/geodata/consultation.js";
import type { Executeur } from "./acces.js";
import type { SourceGlbDiagramme } from "./glb-diagramme.js";
import { BUDGET_GDE } from "./intersection-gde.js";

export interface ResultatGeometriqueRelu {
  readonly reference: ResultatAnalytiqueDiagramme;
  readonly objets: unknown;
}

export type VerdictGeometrie =
  | { etat: "indisponible"; refus: RefusGeometrieDiagramme[] }
  | { etat: "disponible"; geometries: LectureGeometrieDiagramme; sources: SourceGlbDiagramme[] };

export const MOTIFS_GEOMETRIE = {
  preuve: "La géométrie 3D qualifiée est indisponible.",
  surface: "Ce calque ne contient pas de surfaces qualifiées pour la vue 3D.",
  triangulation: "Les surfaces de ce calque ne peuvent pas être triangulées dans les limites de l’aperçu.",
} as const;

const objetsLocaux = z.array(z.object({
  coucheId: z.string().min(1), code: z.string().min(1), dimension: z.int().min(0).max(2),
  contact: z.boolean(), wkbLocal: z.string().regex(/^(?:[0-9a-f]{2})+$/),
})).max(BUDGET_GDE.objets);
type ObjetLocal = z.infer<typeof objetsLocaux>[number];

async function trianguler(db: Executeur, objets: readonly ObjetLocal[], limite: number) {
  const { rows } = await db.query<{ ordre: number; positions: number[] }>(`
    WITH entrees AS MATERIALIZED (
      SELECT ordre::int, ST_GeomFromWKB(decode(wkb, 'hex')) AS g
      FROM unnest($1::text[]) WITH ORDINALITY AS entree(wkb, ordre)
    ), triangles AS (
      SELECT e.ordre, p.path, ST_ExteriorRing(p.geom) AS anneau
      FROM entrees e CROSS JOIN LATERAL ST_Dump(ST_TriangulatePolygon(CASE
        WHEN ST_NDims(e.g)=2 AND ST_GeometryType(e.g) IN ('ST_Polygon', 'ST_MultiPolygon') AND ST_IsValid(e.g) THEN e.g END)) p
      ORDER BY e.ordre, p.path LIMIT $2
    )
    SELECT ordre, ARRAY[
      ST_X(ST_PointN(anneau,1)), ST_Y(ST_PointN(anneau,1)),
      ST_X(ST_PointN(anneau,2)), ST_Y(ST_PointN(anneau,2)),
      ST_X(ST_PointN(anneau,3)), ST_Y(ST_PointN(anneau,3))
    ] AS positions FROM triangles ORDER BY ordre, path`, [objets.map(o => o.wkbLocal), limite + 1]);
  if (rows.length > limite) return null;
  const surfaces: { positions: number[]; triangles: number[] }[] = objets.map(() => ({ positions: [], triangles: [] }));
  for (const r of rows) {
    const s = surfaces[r.ordre - 1];
    if (!s || r.positions.length !== 6 || r.positions.some(p => !Number.isFinite(p))) return null;
    const premier = s.positions.length / 2;
    s.positions.push(...r.positions);
    s.triangles.push(premier, premier + 1, premier + 2);
  }
  return surfaces.every(s => s.triangles.length) ? { surfaces, triangles: rows.length } : null;
}

async function couleurs(db: Executeur, k: CoucheComposee, codes: readonly string[]) {
  const style = k.style;
  if (style.mode === "simple") return () => style.couleur;
  if (style.mode === "categories") {
    const categories = await categoriesDeCouche(k.coucheId, db);
    const rangs = new Map(categories.map(c => [c.code, couleurCategorie(c.rang)]));
    return (code: string) => rangs.get(code) ?? COULEUR_ABSENTE;
  }
  if (style.mode === "thematique") {
    const { rows } = await db.query<{ code: string; valeur: number | string | null; motif_absence: string | null }>(`
      SELECT v.code, v.valeur, v.motif_absence FROM geodata_valeurs v
      JOIN geodata_indicateurs i ON i.id=v.indicateur_id
      WHERE i.id=$1 AND i.couche_id=$2 AND v.code=ANY($3::text[])`, [style.indicateurId, k.coucheId, codes]);
    const valeurs = new Map(rows.map(v => [v.code, lireValeur(v.valeur === null ? null : Number(v.valeur), v.motif_absence)]));
    return (code: string) => {
      const v = valeurs.get(code);
      const rang = v ? classer(v, style.seuils) : "absente";
      return rang === "absente" ? COULEUR_ABSENTE : style.couleurs[rang] ?? COULEUR_ABSENTE;
    };
  }
  return null;
}

/** Bâtit les maillages dans le repère du résultat L02 relu, à partir de ses WKB et des styles de la révision. */
export async function lireGeometriesQualifiees(db: Executeur, definition: DefinitionDiagramme, contexte: ContexteDiagramme,
  resultat: ResultatGeometriqueRelu | undefined, nom: string): Promise<VerdictGeometrie> {
  const indisponible = (): VerdictGeometrie => ({ etat: "indisponible", refus: [{ coucheId: null, titre: nom, motif: MOTIFS_GEOMETRIE.preuve }] });
  if (!contexte.verdict || !resultat || !definition.resultats.some(r => canonique(r) === canonique(resultat.reference)))
    return indisponible();
  const objets = objetsLocaux.safeParse(resultat.objets);
  if (!objets.success) return indisponible();
  const calques = definition.presentation.carte.couches.filter(k => k.visible && k.opacite > 0);
  if (!calques.length) return indisponible();
  const { rows: [postgis] } = await db.query<{ compatible: boolean }>(
    "SELECT to_regprocedure('st_triangulatepolygon(geometry)') IS NOT NULL AS compatible");
  if (!postgis?.compatible) return indisponible();
  const { rows } = await db.query<{ couche_id: string; version_id: string; source_id: string; titre: string; titre_source: string; producteur: string }>(`
    SELECT c.id AS couche_id, v.id AS version_id, s.id AS source_id, c.titre, s.titre AS titre_source, s.producteur
    FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id JOIN geodata_sources s ON s.id=v.source_id
    WHERE c.id=ANY($1::text[]) AND v.etat='publiee' AND (v.espace_id IS NULL OR v.espace_id=$2)`,
  [calques.map(k => k.coucheId), contexte.portee.espaceId]);
  const parCouche = new Map<string, ObjetLocal[]>();
  for (const objet of objets.data) {
    const liste = parCouche.get(objet.coucheId) ?? [];
    liste.push(objet);
    parCouche.set(objet.coucheId, liste);
  }
  const maillages: GeometrieCoucheDiagramme[] = [];
  const sources: SourceGlbDiagramme[] = [];
  const refus: RefusGeometrieDiagramme[] = [];
  let trianglesRestants = Math.floor(BUDGET_GDE.sommets / 3);
  for (const k of calques) {
    const metadata = rows.find(r => r.couche_id === k.coucheId && r.version_id === k.versionId);
    const justificatif = contexte.couches.find(c => c.coucheId === k.coucheId && c.versionId === k.versionId);
    const repere = justificatif?.source.spatial.repereLocal;
    const qualifier = (motif: string) => refus.push({ coucheId: k.coucheId, titre: metadata?.titre ?? nom, motif });
    if (!metadata || !justificatif || !repere || !("transformation" in repere)) {
      qualifier(MOTIFS_GEOMETRIE.preuve);
      continue;
    }
    const stock = parCouche.get(k.coucheId);
    if (!stock?.length || stock.some(o => o.dimension !== 2 || o.contact) || new Set(stock.map(o => o.code)).size !== stock.length) {
      qualifier(MOTIFS_GEOMETRIE.surface);
      continue;
    }
    const couleur = await couleurs(db, k, stock.map(o => o.code));
    if (!couleur) { qualifier(MOTIFS_GEOMETRIE.surface); continue; }
    const triangulation = await trianguler(db, stock, trianglesRestants);
    if (!triangulation) { qualifier(MOTIFS_GEOMETRIE.triangulation); continue; }
    trianglesRestants -= triangulation.triangles;
    const { id, version, empreinte } = resultat.reference;
    maillages.push({
      coucheId: k.coucheId, versionId: k.versionId, empreinteSource: justificatif.source.empreinte,
      repere, elevation: { mode: "planimetrique" }, resultatLocal: { id, version, empreinte },
      objets: stock.map((o, i) => ({ id: o.code, couleur: couleur(o.code), ...triangulation.surfaces[i]! })),
    });
    sources.push({ source: justificatif.source, titreCalque: metadata.titre, licence: justificatif.licence, attribution: justificatif.attribution,
      provenance: { sourceId: metadata.source_id, titre: metadata.titre_source, producteur: metadata.producteur } });
  }
  return refus.length ? { etat: "indisponible", refus } : {
    etat: "disponible", sources, geometries: { referenceVerdict: contexte.verdict.reference, couches: maillages },
  };
}

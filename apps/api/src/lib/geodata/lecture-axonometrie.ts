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
import { triangulerIsole } from "./triangulation-isolee.js";
import { lirePolygonesWkb, sommetsDesPolygones, SOMMETS_PAR_OBJET, type Surface } from "./triangulation-wkb.js";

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
  // Relecture E-27 de 10983732 : le refus nomme sa vraie cause.
  decoupage: "Les surfaces de ce calque ne se découpent pas en triangles fidèles à leur contour.",
  sommets: "Les surfaces de ce calque dépassent le nombre de sommets admis par l’aperçu.",
  delai: "Le calcul des surfaces de ce calque a dépassé le délai de l’aperçu.",
  indisponible: "Le calcul des surfaces est indisponible pour le moment. Réessayez.",
} as const;



const objetsLocaux = z.array(z.object({
  coucheId: z.string().min(1), code: z.string().min(1), dimension: z.int().min(0).max(2),
  contact: z.boolean(), wkbLocal: z.string().regex(/^(?:[0-9a-f]{2})+$/),
})).max(BUDGET_GDE.objets);
type ObjetLocal = z.infer<typeof objetsLocaux>[number];

type CauseRefus = "sommets" | "decoupage" | "delai" | "indisponible";
type Triangulation = { surfaces: Surface[]; triangles: number };

/**
 * Triangulations gardées pour un même résultat L02 (référence canonique, empreinte comprise) et un même calque : les
 * WKB d'une version relue ne changent pas. Retrait de la plus ancienne insertion à partir de 16 entrées.
 */
const cacheTriangulations = new Map<string, Triangulation>();
const CACHE_MAX = 16;

/** Sommets lus avant le calcul ; `null` si un WKB est illisible. */
function compterSommets(objets: readonly ObjetLocal[]): { total: number; max: number } | null {
  let total = 0, max = 0;
  for (const o of objets) {
    const polygones = lirePolygonesWkb(o.wkbLocal);
    if (!polygones?.length) return null;
    const n = sommetsDesPolygones(polygones);
    total += n; max = Math.max(max, n);
  }
  return { total, max };
}

/**
 * Triangulation en TypeScript (règle 7 : `ST_TriangulatePolygon` exige GEOS 3.11, absent de l'image PostGIS de la CI),
 * hors du fil des requêtes, dans la limite de triangles restante ; sinon la cause du refus.
 */
async function trianguler(cle: string, objets: readonly ObjetLocal[], limite: number): Promise<Triangulation | CauseRefus> {
  const garde = cacheTriangulations.get(cle);
  if (garde) return garde.triangles > limite ? "sommets" : garde;
  const issue = await triangulerIsole({ wkb: objets.map(o => o.wkbLocal), limiteTriangles: limite });
  if (!issue.ok) return issue.cause === "triangulation" ? "decoupage" : issue.cause === "limite" ? "sommets" : issue.cause;
  if (cacheTriangulations.size >= CACHE_MAX) cacheTriangulations.delete(cacheTriangulations.keys().next().value!);
  const t = { surfaces: issue.surfaces, triangles: issue.triangles };
  cacheTriangulations.set(cle, t);
  return t;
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
  let sommetsRestants = BUDGET_GDE.sommets;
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
    const sommets = compterSommets(stock);
    if (!sommets) { qualifier(MOTIFS_GEOMETRIE.decoupage); continue; }
    if (sommets.max > SOMMETS_PAR_OBJET || sommets.total > sommetsRestants) { qualifier(MOTIFS_GEOMETRIE.sommets); continue; }
    sommetsRestants -= sommets.total;
    const triangulation = await trianguler(`${canonique(resultat.reference)}|${k.coucheId}`, stock, trianglesRestants);
    if (typeof triangulation === "string") { qualifier(MOTIFS_GEOMETRIE[triangulation]); continue; }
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

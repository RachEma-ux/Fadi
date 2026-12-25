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
import { cacheTriangulations, CalculTriangulationRequis, type BesoinTriangulation, type IssueCalque } from "./triangulation-calques.js";
import { compterSommetsWkb, lireLignesWkb, SOMMETS_PAR_OBJET } from "./triangulation-wkb.js";

export interface ResultatGeometriqueRelu {
  readonly reference: ResultatAnalytiqueDiagramme;
  readonly objets: unknown;
}

export type VerdictGeometrie =
  | { etat: "indisponible"; refus: RefusGeometrieDiagramme[] }
  | { etat: "disponible"; geometries: LectureGeometrieDiagramme; sources: SourceGlbDiagramme[] };

export const MOTIFS_GEOMETRIE = {
  preuve: "La géométrie 3D qualifiée est indisponible.",
  surface: "Ce calque ne contient ni surfaces ni lignes qualifiées pour la vue 3D.",
  triangulation: "Les surfaces de ce calque ne peuvent pas être triangulées dans les limites de l’aperçu.",
  // Relecture E-27 de 10983732 : le refus nomme sa vraie cause.
  decoupage: "Les surfaces de ce calque ne se découpent pas en triangles fidèles à leur contour.",
  sommets: "Les surfaces de ce calque dépassent le nombre de sommets admis par l’aperçu.",
  delai: "Le calcul des surfaces de ce calque a dépassé le délai de l’aperçu.",
  memoire: "Le calcul des surfaces de ce calque dépasse la mémoire admise par l’aperçu.",
  indisponible: "Le calcul des surfaces est indisponible pour le moment. Réessayez.",
} as const;



const objetsLocaux = z.array(z.object({
  coucheId: z.string().min(1), code: z.string().min(1), dimension: z.int().min(0).max(2),
  contact: z.boolean(), wkbLocal: z.string().regex(/^(?:[0-9a-f]{2})+$/),
})).max(BUDGET_GDE.objets);
type ObjetLocal = z.infer<typeof objetsLocaux>[number];

/** Sommets lus avant le calcul ; `null` si un WKB est illisible. */
function compterSommets(objets: readonly ObjetLocal[]): { total: number; max: number } | null {
  let total = 0, max = 0;
  for (const o of objets) {
    const n = compterSommetsWkb(o.wkbLocal);
    if (n === null) return null;
    total += n; max = Math.max(max, n);
  }
  return { total, max };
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
/**
 * `calculs` : issues calculées hors transaction pour cette lecture (seconde passe) ; absent à la première passe, une
 * triangulation qui manque lève `CalculTriangulationRequis` (aucun calcul dans la transaction).
 */
export { calculerTriangulations, CalculTriangulationRequis, type IssueCalque } from "./triangulation-calques.js";

export async function lireGeometriesQualifiees(db: Executeur, definition: DefinitionDiagramme, contexte: ContexteDiagramme,
  resultat: ResultatGeometriqueRelu | undefined, nom: string, calculs?: ReadonlyMap<string, IssueCalque>): Promise<VerdictGeometrie> {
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
  const besoins: BesoinTriangulation[] = [];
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
    if (!stock?.length || stock.some(o => o.dimension < 1 || o.contact) || new Set(stock.map(o => o.code)).size !== stock.length) {
      qualifier(MOTIFS_GEOMETRIE.surface);
      continue;
    }
    const couleur = await couleurs(db, k, stock.map(o => o.code));
    if (!couleur) { qualifier(MOTIFS_GEOMETRIE.surface); continue; }
    // Voies et cours d'eau (GEO-110) : une ligne se lit telle quelle, sans triangulation ni largeur supposée.
    const lignes = new Map(stock.flatMap(o => o.dimension === 1 ? [[o.code, lireLignesWkb(o.wkbLocal)] as const] : []));
    const surfaces = stock.filter(o => o.dimension === 2);
    const sommets = [...lignes.values()].includes(null) ? null : compterSommets(surfaces);
    for (const l of lignes.values()) if (l && sommets) {
      sommets.total += l.positions.length / 2;
      sommets.max = Math.max(sommets.max, l.positions.length / 2);
    }
    if (!sommets) { qualifier(MOTIFS_GEOMETRIE.decoupage); continue; }
    if (sommets.max > SOMMETS_PAR_OBJET || sommets.total > sommetsRestants) { qualifier(MOTIFS_GEOMETRIE.sommets); continue; }
    sommetsRestants -= sommets.total;
    const cleCalque = `${canonique(resultat.reference)}|${k.coucheId}`;
    const issue = !surfaces.length ? { surfaces: [], triangles: 0 } : cacheTriangulations.get(cleCalque) ?? calculs?.get(cleCalque);
    if (!issue) {
      if (calculs) qualifier(MOTIFS_GEOMETRIE.indisponible);
      else besoins.push({ cle: cleCalque, wkb: surfaces.map(o => o.wkbLocal) });
      continue;
    }
    const triangulation = typeof issue !== "string" && issue.triangles > trianglesRestants ? "sommets" : issue;
    if (typeof triangulation === "string") { qualifier(MOTIFS_GEOMETRIE[triangulation]); continue; }
    trianglesRestants -= triangulation.triangles;
    const formes = new Map(surfaces.map((o, i) => [o.code, triangulation.surfaces[i]!]));
    const { id, version, empreinte } = resultat.reference;
    maillages.push({
      coucheId: k.coucheId, versionId: k.versionId, empreinteSource: justificatif.source.empreinte,
      repere, elevation: { mode: "planimetrique" }, resultatLocal: { id, version, empreinte },
      objets: stock.map(o => ({ id: o.code, couleur: couleur(o.code), ...(lignes.get(o.code) ?? formes.get(o.code)!) })),
    });
    sources.push({ source: justificatif.source, titreCalque: metadata.titre, licence: justificatif.licence, attribution: justificatif.attribution,
      provenance: { sourceId: metadata.source_id, titre: metadata.titre_source, producteur: metadata.producteur } });
  }
  // Tout ce qui manque est demandé d'un coup, après les contrôles : la transaction se ferme avant le calcul.
  if (besoins.length && !refus.length) throw new CalculTriangulationRequis(besoins);
  return refus.length ? { etat: "indisponible", refus } : {
    etat: "disponible", sources, geometries: { referenceVerdict: contexte.verdict.reference, couches: maillages },
  };
}

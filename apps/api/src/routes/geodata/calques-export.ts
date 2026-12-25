/**
 * Objets, couleurs et légende d'un calque vectoriel à exporter, lus dans une emprise (GDE-L05, GEO-107). Les droits sont
 * jugés avant par l'appelant : ce module ne décide de rien et n'omet rien en silence (`null` : trop d'objets).
 */
import {
  classer, colorationIndicateur, COULEUR_ABSENTE, couleurCategorie, legende, type CalqueExport, type CoucheComposee, type EntreeLegende, type GeometrieExport, type ValeurIndicateur,
} from "@parcours/geodata-model";
import type { Executeur } from "../../lib/geodata/acces.js";
import { attributionAvecMentions } from "../../lib/geodata/mentions-licence.js";
import { categoriesDeCouche } from "./consultation.js";

/** Borne des objets lus par calque dans le cadre ; au-delà, refus motivé (aucun objet omis en silence). */
export const OBJETS_MAX_EXPORT = 5000;
/** Entrées de légende par calque catégorisé dans le cartouche. */
const LEGENDE_MAX = 12;
/** Couleur d'une couche sans style rendu à l'écran (ancien style thématique, D-GD-32). */
const COULEUR_UNIE = "#2b8cbe";

export async function lireCalqueExport(
  db: Executeur, k: CoucheComposee, r: { titre: string; attribution: string; licence: string },
  [ouest, sud, est, nord]: readonly [number, number, number, number],
  /**
   * Carte entière : la couche est colorée comme à l'écran, selon l'indicateur actif s'il y en a un (D-GD-55), et
   * limitée aux `codes` que montre l'écran (zone d'étude, découpage) ; les tracés sont allégés de ce que la feuille ne
   * peut pas montrer (`tolerance`, en degrés).
   */
  carte?: { indicateurId: string | null; langue: "fr" | "en"; tolerance: number; codes: readonly string[] | null },
): Promise<CalqueExport | null> {
  // Dix décimales de degré (un centième de millimètre) : sept décalaient les objets d'un centimètre, visible au 1:100.
  // La propriété, l'opérateur et la valeur restent des paramètres, y compris pour une clé JSON.
  const { rows: objets } = await db.query(`SELECT code,
      ST_AsGeoJSON(ST_ClipByBox2D(CASE WHEN $10::float8 > 0 THEN ST_SimplifyPreserveTopology(geom, $10::float8) ELSE geom END, ST_MakeEnvelope($2, $3, $4, $5, 4326)), 10) AS g
    FROM (
      SELECT o.code, o.geom, CASE $7::text
        WHEN 'nom' THEN coalesce(o.nom, '')
        WHEN 'code' THEN o.code
        ELSE coalesce(o.proprietes ->> $7::text, '')
      END AS attribut
      FROM geodata_objets o WHERE o.couche_id = $1 AND o.geom && ST_MakeEnvelope($2, $3, $4, $5, 4326)
    ) AS candidats
    WHERE ($7::text IS NULL
       OR ($8::text = 'egal' AND lower(attribut) = lower($9::text))
       OR ($8::text = 'contient' AND lower(attribut) LIKE '%' || lower($9::text) || '%'))
      AND ($11::text[] IS NULL OR code = ANY($11::text[]))
    ORDER BY code LIMIT $6`,
  [k.coucheId, ouest, sud, est, nord, OBJETS_MAX_EXPORT + 1,
    k.filtre?.propriete ?? null, k.filtre?.operateur ?? null, k.filtre?.valeur ?? null, carte?.tolerance ?? 0,
    carte?.codes ?? null]);
  if (objets.length > OBJETS_MAX_EXPORT) return null;
  const style = k.style;
  let couleur: (code: string) => string = () => COULEUR_ABSENTE;
  let entrees: { libelle: string; couleur: string }[] = [];
  let titre = r.titre;
  const lireValeurs = async (indicateurId: string) => {
    const { rows } = await db.query(`SELECT v.code, v.valeur, v.motif_absence FROM geodata_valeurs v JOIN geodata_indicateurs i ON i.id = v.indicateur_id WHERE i.id = $1 AND i.couche_id = $2`, [indicateurId, k.coucheId]);
    return new Map<string, ValeurIndicateur>(rows.map((v) => [String(v.code), v.valeur === null ? { valeur: null, motifAbsence: v.motif_absence } : { valeur: Number(v.valeur), motifAbsence: null }]));
  };
  const actif = carte?.indicateurId ? (await db.query(`SELECT titre, unite FROM geodata_indicateurs WHERE id = $1 AND couche_id = $2`, [carte.indicateurId, k.coucheId])).rows[0] : undefined;
  const coloration = actif && colorationIndicateur(await lireValeurs(carte!.indicateurId!), actif.unite, carte!.indicateurId!, k.classement, carte!.langue);
  if (coloration) {
    couleur = (code) => coloration.couleurs.get(code) ?? COULEUR_ABSENTE;
    titre = `${r.titre} — ${actif.titre}${actif.unite ? ` (${actif.unite})` : ""}`;
    entrees = coloration.entrees.map((e: EntreeLegende) => ({ libelle: `${e.libelle} (${e.effectif})`, couleur: e.couleur }));
  } else if (style.mode === "simple" || (carte && style.mode === "thematique")) {
    const unie = style.mode === "simple" ? style.couleur : COULEUR_UNIE;
    couleur = () => unie;
    entrees = [{ libelle: r.titre, couleur: unie }];
  } else if (style.mode === "categories") {
    const categories = await categoriesDeCouche(k.coucheId);
    const rangs = new Map(categories.map((c) => [c.code, couleurCategorie(c.rang)]));
    couleur = (code) => rangs.get(code) ?? COULEUR_ABSENTE;
    // Légende : les catégories présentes dans le cadre (au plus 12), le reste compté, jamais omis en silence.
    const presentes = categories.filter((c) => objets.some((o) => String(o.code) === c.code));
    entrees = presentes.slice(0, LEGENDE_MAX).map((c) => ({ libelle: c.nom ?? c.code, couleur: couleurCategorie(c.rang) }));
    if (presentes.length > LEGENDE_MAX) entrees.push({ libelle: `Autres catégories : ${presentes.length - LEGENDE_MAX}`, couleur: COULEUR_ABSENTE });
    if (objets.some((o) => !rangs.has(String(o.code)))) entrees.push({ libelle: "Catégorie non évaluée", couleur: COULEUR_ABSENTE });
  } else if (style.mode === "thematique") {
    const { rows: [indicateur] } = await db.query<{ unite: string | null }>(`SELECT unite FROM geodata_indicateurs WHERE id = $1 AND couche_id = $2`, [style.indicateurId, k.coucheId]);
    const parCode = await lireValeurs(style.indicateurId);
    couleur = (code) => {
      const v = parCode.get(code);
      const rang = v ? classer(v, style.seuils) : "absente";
      return rang === "absente" ? COULEUR_ABSENTE : style.couleurs[rang] ?? COULEUR_ABSENTE;
    };
    const presents = objets.flatMap((o): ValeurIndicateur[] => { const v = parCode.get(String(o.code)); return v ? [v] : []; });
    entrees = legende(presents, style.seuils, style.couleurs, (n) => `${n} ${indicateur?.unite ?? ""}`.trim())
      .map((e) => ({ libelle: e.libelle, couleur: e.couleur }));
  }
  return {
    coucheId: k.coucheId, versionId: k.versionId, titre, opacite: k.opacite, ...(coloration ? { contour: "#ffffff" } : {}), legende: entrees,
    attribution: attributionAvecMentions(r.attribution), licence: r.licence,
    objets: objets.filter((o) => o.g).map((o) => ({ code: String(o.code), geometrie: JSON.parse(o.g as string) as GeometrieExport, couleur: couleur(String(o.code)) })),
  };
}

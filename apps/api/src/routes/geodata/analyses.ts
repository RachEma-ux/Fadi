/**
 * X-228. Routes des analyses du territoire : chaque calcul déjà écrit et testé (G08, G13, G12, G15, G16, G24) est lu
 * tel quel et rendu dans la forme commune `geodata.analyse/1` (packages/geodata-model/src/analyses-territoire.ts),
 * partagée avec le catalogue Studio 05. Aucun calcul n'est refait ici, aucune valeur n'est fournie par le code : sans
 * donnée qualifiée, la rubrique est « non évalué » avec le motif et les pièces manquantes du calcul.
 */
import { Router } from "express";
import { z } from "zod";
import {
  FORME_ANALYSE, rubrique, type NomAnalyse, type PorteeAnalyse, type ResultatAnalyse, type RubriqueAnalyse,
  type SourceAnalyse,
} from "@parcours/geodata-model";
import { espacePersonnel, introuvable, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { statistiqueTerritoriale, type DemandeTerritoriale } from "../../lib/geodata/statistiques-territoriales.js";

export const analysesRouter = Router();

const resultat = (analyse: NomAnalyse, methode: ResultatAnalyse["methode"], portee: PorteeAnalyse | null,
  rubriques: readonly RubriqueAnalyse[]): ResultatAnalyse =>
  ({ forme: FORME_ANALYSE, analyse, mention: analyse === "environnement" ? "non réglementaire" : null, methode, portee, rubriques });

// ——— G08 statistiques territoriales ———

const id = z.string().trim().min(1).max(200);
const unite = z.strictObject({ versionId: id, coucheId: id, code: id });
const observation = unite.extend({ indicateurId: id });
const demandeStatistique = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("surface-m2"), zone: unite }),
  z.strictObject({ operation: z.literal("densite-km2"), zone: observation }),
  z.strictObject({ operation: z.enum(["ratio", "evolution-pourcent"]), zone: observation, reference: observation }),
]);

/** Motifs d'absence de G08 (valeurs.ts), repris tels quels : jamais remplacés par un zéro. */
const MOTIF_STATISTIQUE: Record<string, string> = {
  "hors-couverture": "Contour incomplet : la valeur publiée pour l'unité ne décrit pas son seul contour disponible.",
  "non-comparable": "Mesures non comparables : emprise, période, définition ou unité différentes.",
  "non-evaluee": "Mesure absente ou incomplète dans la version lue.",
};

interface Citation { rang: number; version: string; licence: string; attribution: string; nom: string | null; niveau: string | null }

export type Statistique = NonNullable<Awaited<ReturnType<typeof statistiqueTerritoriale>>>;

/** Rend G08 dans la forme commune. La portée est l'unité entière publiée (jamais un prorata d'intersection). */
export function resultatStatistique(s: Statistique, citations: readonly Citation[]): ResultatAnalyse {
  const sources: SourceAnalyse[] = s.entrees.map((e, rang) => {
    const c = citations.find(x => x.rang === rang);
    return { version: e.version, empreinte: e.empreinte, periode: e.periode, licence: c?.licence ?? "", attribution: c?.attribution ?? "" };
  });
  const zone = s.entrees[0]!;
  const c0 = citations.find(x => x.rang === 0);
  const portee: PorteeAnalyse | null = c0?.nom && c0.niveau
    ? { genre: "territoire", code: zone.code, nom: c0.nom, niveau: c0.niveau } : null;
  const motif = MOTIF_STATISTIQUE[s.mesure.motifAbsence ?? "non-evaluee"] ?? s.mesure.motifAbsence ?? MOTIF_STATISTIQUE["non-evaluee"]!;
  return resultat("statistiques", { id: `g08.${s.operation}`, version: "1" }, portee,
    [rubrique(s.operation, s.mesure.valeur, s.unite, s.mesure.valeur === null ? [] : sources, motif)]);
}

async function citations(ex: Executeur, s: Statistique): Promise<Citation[]> {
  const { rows } = await ex.query<Citation>(`
    SELECT cible.rang, v.id AS version, v.licence, v.attribution, o.nom, coalesce(o.niveau, c.niveau) AS niveau
    FROM jsonb_to_recordset($1::jsonb) cible(rang int, version text, couche text, code text)
    JOIN geodata_versions v ON v.id = cible.version
    JOIN geodata_couches c ON c.version_id = v.id AND c.id = cible.couche
    JOIN geodata_objets o ON o.couche_id = c.id AND o.code = cible.code
    ORDER BY cible.rang`, [JSON.stringify(s.entrees.map((e, rang) => ({ rang, ...e })))]);
  return rows;
}

analysesRouter.post("/analyses/statistiques", async (req, res) => {
  const saisie = demandeStatistique.safeParse(req.body);
  if (!saisie.success) { res.status(400).json({ motif: "parametres-invalides" }); return; }
  const espace = (await espacePersonnel(req.user!.id)).id;
  const lu = await transaction(async (c) => {
    const s = await statistiqueTerritoriale(c, espace, saisie.data as DemandeTerritoriale);
    return s ? resultatStatistique(s, await citations(c, s)) : null;
  }, "lecture-coherente");
  // L'absence ne distingue pas une référence inexistante d'une référence interdite (G08).
  if (!lu) return introuvable(res);
  res.json(lu);
});

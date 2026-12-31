import { Router, type Response } from "express";
import { composerCatalogue, diagrammeZone, lireDefinitionDiagramme, composerPlan, validerComposition, FORMAT_DIAGRAMME,
  type DefinitionDiagramme, type PreuveCatalogue } from "@parcours/geodata-model";
import { erreur, espacePersonnel, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { ArchiveCatalogueInvalide, lireArchiveCatalogue } from "../../lib/geodata/catalogue-reference.js";
import { decouperGDE } from "../../lib/geodata/decoupage-gde.js";
import { RefusDecoupage } from "../../lib/geodata/perimetre-gde.js";
import { calculBorne } from "../../lib/geodata/calcul-borne.js";
import { analysesDeLaZone, analysesFermees, MOTIF_DELAI, MOTIF_OCCUPE } from "../../lib/geodata/producteurs/index.js";
import { lireZoneAnalyse } from "../../lib/geodata/producteurs/zone.js";
import { StockageTerrain } from "../../lib/geodata/terrain/stockage.js";
import { pool } from "../../db/client.js";
import { etatsDeVersions } from "./cartes.js";

import { preuvesPourCatalogue } from "./diagrammes.js";
import { z } from "zod";

const selection = z.strictObject({
  zoneId: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
  revision: z.int().positive(),
  carte: z.unknown(),
});

/** Une sélection sans définition ne peut amorcer le catalogue que si un
 * résultat exact et unique existe pour la zone et la composition courantes.
 * Le même calcul refait depuis une autre carte de même contenu (chaque « Préparer la vue 3D » crée la sienne) reste un seul
 * résultat : le plus récent sert. Deux résultats qui diffèrent n'en désignent aucun.
 * Aucune géométrie de résultat n'est transmise au client. */
async function retrouver(db: Executeur, espace: string, auteur: string, valeur: unknown) {
  const saisie = selection.safeParse(valeur);
  if (!saisie.success) return null;
  const validation = validerComposition(saisie.data.carte);
  if (!validation.ok) return null;
  const carte = validation.composition;
  const { rows } = await db.query(`SELECT DISTINCT ON (md5((d.resultat - 'composition')::text)) d.reference, d.resultat->'zone' AS zone,
    d.resultat->'composition' AS composition, d.resultat->'methode' AS methode,
    d.resultat->'sources' AS sources, d.resultat->'toleranceM' AS tolerance
    FROM geodata_decoupages d JOIN geodata_cartes c ON c.espace_id=d.espace_id
      AND c.id=d.resultat->'composition'->>'carteId'
      AND c.revision::text=d.resultat->'composition'->>'revision'
    WHERE d.espace_id=$1 AND d.auteur_id=$2 AND d.revision=$3
      AND d.resultat->'zone'->>'zoneId'=$4 AND c.etat='active' AND c.composition=$5::jsonb
    ORDER BY md5((d.resultat - 'composition')::text), d.cree_le DESC, d.id LIMIT 2`, [espace,auteur,saisie.data.revision,saisie.data.zoneId,JSON.stringify(carte)]);
  const r = rows[0];
  if (rows.length !== 1 || !r || !Array.isArray(r.sources)) return null;
  // La définition initiale est adossée à la référence L02. La relecture
  // vérifie ensuite l'empreinte, la zone, les sources et les autorisations.
  return lireDefinitionDiagramme({
    format: FORMAT_DIAGRAMME, id: r.reference.id, revision: saisie.data.revision,
    gabarit: { id: "superposition", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone: r.zone, composition: r.composition, methode: r.methode },
    sources: r.sources.map(({ coucheId, versionId, empreinte, analytique, spatial }: DefinitionDiagramme["sources"][number]) =>
      ({ coucheId, versionId, empreinte, analytique, spatial })),
    decoupage: { mode: "zone", tolerance: r.tolerance, unite: "m" },
    disponibilite: { etat: "disponible" }, resultats: [r.reference],
    presentation: { carte, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  });
}

/** Seul raccord analytique de cette base : superposition des surfaces L02.
 * Le client désigne un calcul immuable, jamais ses valeurs, sa qualification ou ses droits. */
async function superposition(db: Executeur, espaceId: string, auteur: string, d: DefinitionDiagramme,
  annule: () => boolean): Promise<PreuveCatalogue | null> {
  if (d.gabarit.id !== "superposition" || d.gabarit.version !== "1" ||
      !d.sources.every(s => s.analytique) || d.resultats.length !== 1) return null;
  const versionsPubliees = async (ids: string[]) => {
    const etats = await etatsDeVersions(espaceId,ids,db);
    return ids.every(id => etats.get(id)?.etat === "publiee");
  };
  // L02 vérifie l'appartenance à l'espace, la révision de carte et de zone, les
  // empreintes d'entrées, du résultat et des sources. Aucun calcul à la relecture.
  const { reference, resultat } = await decouperGDE(db, { espaceId, cloisonId: auteur, versionsPubliees }, d, true, annule);
  if (!Number.isFinite(resultat.aireCouverteM2) || !resultat.uniteAire) return null;
  const couches = d.presentation.carte.couches;
  const controle = await preuvesPourCatalogue(db, espaceId, d.presentation.carte);
  if (!controle || controle.length !== d.sources.length) return null;
  const sources: PreuveCatalogue["sources"] = [];
  const visibles = [];
  for (const [i, r] of controle.entries()) {
    const k = couches[i];
    if (!k?.visible || k.opacite <= 0 || k.filtre ||
        !d.sources.some(s => s.coucheId === r.coucheId && s.versionId === r.versionId && s.empreinte === r.source.empreinte) ||
        !resultat.objets.some((o: { coucheId: string }) => o.coucheId === r.coucheId)) return null;
    const ref = { coucheId: r.coucheId, versionId: r.versionId, empreinte: r.source.empreinte };
    visibles.push({ ...ref, qualification: r.qualification, crs: r.source.spatial.crsSource });
    sources.push({ ...ref, attribution: r.attribution, licence: r.licence });
  }
  const { zoneId, revision } = d.demande.zone;
  const { rows: [zone] } = await db.query(`SELECT ST_AsGeoJSON(geom,7)::json AS geometrie
    FROM geodata_zones WHERE id=$1 AND espace_id=$2 AND revision=$3 AND NOT geometrie_reparee`,
    [zoneId, espaceId, revision]);
  const plan = zone && diagrammeZone({ id: zoneId, revision, geometrie: zone.geometrie });
  if (!plan || !Number.isFinite(plan.barreMetres) || !(plan.barreMetres > 0)) return null;
  if (!composerPlan(d.gabarit.id, true, visibles, false, d.gabarit.version).ok) return null;
  return { gabarit: d.gabarit, methode: d.demande.methode, resultat: reference, unite: resultat.uniteAire, sources };
}

const REPRISES = 5, PAUSE_REPRISE_MS = 300;

/**
 * Analyses de la zone affichée par l'hôte, lues hors de la transaction du découpage : chacune échoue seule, toutes dans le
 * délai commun. Une autre zone choisie coupe la demande précédente ; le temps qu'elle s'arrête, celle-ci patiente.
 */
async function analyser(espaceId: string, auteur: string, valeur: unknown, res: Response) {
  const saisie = selection.safeParse(valeur);
  const zone = saisie.success ? await lireZoneAnalyse(pool, espaceId, saisie.data.zoneId, saisie.data.revision) : null;
  if (!zone) return [];
  const stockage = StockageTerrain.depuisEnvironnement();
  for (let essai = 0; ; essai++) {
    const issue = await calculBorne(auteur, res, (client) => analysesDeLaZone({ ex: client as unknown as Executeur, stockage, zone }, undefined, client));
    if (issue.etat === "fait") return issue.valeur;
    if (issue.etat === "abandonne") return [];
    if (issue.etat === "delai") return analysesFermees(MOTIF_DELAI);
    if (essai === REPRISES) return analysesFermees(MOTIF_OCCUPE);
    await new Promise((suite) => setTimeout(suite, PAUSE_REPRISE_MS));
  }
}

export function catalogueThematiqueRouter() {
  const router = Router();
  router.post("/catalogue-thematique", async (req,res) => {
    const auteur = req.user!.id;
    const { id } = await espacePersonnel(auteur);
    const d = lireDefinitionDiagramme(req.body?.definition);
    if (req.body?.definition !== null && !d) return erreur(res,422,"definition","Définition de diagramme invalide.");
    res.setHeader("Cache-Control","private, no-store");
    try {
      const analyses = await analyser(id, auteur, req.body?.selection, res);
      if (res.destroyed) return;
      const catalogue = await transaction(async db => {
        await db.query("SET LOCAL statement_timeout = '10s'");
        const archive = await lireArchiveCatalogue(db);
        let preuve: PreuveCatalogue | null = null;
        const candidat = d ?? await retrouver(db,id,auteur,req.body.selection);
        if (candidat) {
          try {
            preuve = await superposition(db,id,auteur,candidat,() => res.destroyed);
          } catch (e) {
            if (!(e instanceof RefusDecoupage)) throw e;
          }
        }
        const catalogue = composerCatalogue(archive,preuve,"Aucun résultat qualifié pour cette sélection.",analyses);
        return candidat && catalogue.familles.some(f => f.disponible && f.preuve)
          ? { ...catalogue, definition: candidat } : catalogue;
      });
      res.json(catalogue);
    } catch (e) {
      if (e instanceof ArchiveCatalogueInvalide) return erreur(res,503,"archive","Référence du catalogue indisponible.");
      throw e;
    }
  });
  return router;
}

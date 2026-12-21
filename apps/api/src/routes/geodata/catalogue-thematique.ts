import { Router } from "express";
import { composerCatalogue, diagrammeZone, lireDefinitionDiagramme, lireDroits, verifierUsage,
  type DefinitionDiagramme, type PreuveCatalogue } from "@parcours/geodata-model";
import { erreur, espacePersonnel, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { ArchiveCatalogueInvalide, lireArchiveCatalogue } from "../../lib/geodata/catalogue-reference.js";
import { decouperGDE } from "../../lib/geodata/decoupage-gde.js";
import { RefusDecoupage } from "../../lib/geodata/perimetre-gde.js";
import { etatsDeVersions } from "./cartes.js";

export type MoteurCatalogue = (definition: DefinitionDiagramme,
  visibles: { coucheId: string; versionId: string; qualification: string; empreinte: string; crs: string }[]) => boolean;

/** Seul raccord analytique de cette base : superposition des surfaces L02.
 * Le client désigne un calcul immuable, jamais ses valeurs, sa qualification ou ses droits. */
async function superposition(db: Executeur, espaceId: string, auteur: string, d: DefinitionDiagramme,
  moteur: MoteurCatalogue, annule: () => boolean): Promise<PreuveCatalogue | null> {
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
  const { rows } = await db.query(`SELECT c.id, v.id AS version, v.qualification, v.crs_source AS crs,
    v.empreinte, v.droits, v.licence, v.attribution FROM geodata_couches c
    JOIN geodata_versions v ON v.id=c.version_id
    WHERE c.id=ANY($1::text[]) AND v.etat='publiee' AND (v.espace_id IS NULL OR v.espace_id=$2)
    FOR SHARE OF c,v`, [d.sources.map(s => s.coucheId), espaceId]);
  const couches = d.presentation.carte.couches;
  if (rows.length !== d.sources.length || couches.length !== rows.length) return null;
  const sources: PreuveCatalogue["sources"] = [];
  const visibles = [];
  for (const s of d.sources) {
    const r = rows.find(l => l.id === s.coucheId && l.version === s.versionId && l.empreinte === s.empreinte);
    if (!r || r.qualification !== "qualifiee" ||
        !couches.some(c => c.coucheId === s.coucheId && c.versionId === s.versionId && c.visible && c.opacite > 0 && !c.filtre) ||
        !resultat.objets.some((o: { coucheId: string }) => o.coucheId === s.coucheId)) return null;
    const droits = lireDroits(r.droits);
    for (const usage of ["consultation","stockage","calcul","telechargement"] as const) {
      if (!verifierUsage(droits, usage).ok) return null;
    }
    visibles.push({ coucheId: s.coucheId, versionId: s.versionId, qualification: r.qualification, empreinte: r.empreinte, crs: r.crs });
    sources.push({ coucheId: s.coucheId, versionId: s.versionId, empreinte: s.empreinte,
      attribution: r.attribution, licence: r.licence });
  }
  const { zoneId, revision } = d.demande.zone;
  const { rows: [zone] } = await db.query(`SELECT ST_AsGeoJSON(geom,7)::json AS geometrie
    FROM geodata_zones WHERE id=$1 AND espace_id=$2 AND revision=$3 AND NOT geometrie_reparee`,
    [zoneId, espaceId, revision]);
  const plan = zone && diagrammeZone({ id: zoneId, revision, geometrie: zone.geometrie });
  if (!plan || !Number.isFinite(plan.barreMetres) || !(plan.barreMetres > 0)) return null;
  visibles.sort((a,b) => couches.findIndex(c => c.coucheId === a.coucheId) - couches.findIndex(c => c.coucheId === b.coucheId));
  if (!moteur(d, visibles)) return null;
  return { gabarit: d.gabarit, methode: d.demande.methode, resultat: reference, unite: resultat.uniteAire, sources };
}

export function catalogueThematiqueRouter(moteur?: MoteurCatalogue) {
  const router = Router();
  router.post("/catalogue-thematique", async (req,res) => {
    const auteur = req.user!.id;
    const { id } = await espacePersonnel(auteur);
    const d = lireDefinitionDiagramme(req.body?.definition);
    if (req.body?.definition !== null && !d) return erreur(res,422,"definition","Définition de diagramme invalide.");
    try {
      const catalogue = await transaction(async db => {
        await db.query("SET LOCAL statement_timeout = '10s'");
        const archive = await lireArchiveCatalogue(db);
        let preuve: PreuveCatalogue | null = null;
        if (d && moteur) {
          try {
            preuve = await superposition(db,id,auteur,d,moteur,() => res.destroyed);
          } catch (e) {
            if (!(e instanceof RefusDecoupage)) throw e;
          }
        }
        return composerCatalogue(archive,preuve,"Aucun résultat qualifié pour cette sélection.");
      });
      res.json(catalogue);
    } catch (e) {
      if (e instanceof ArchiveCatalogueInvalide) return erreur(res,503,"archive","Référence du catalogue indisponible.");
      throw e;
    }
  });
  return router;
}

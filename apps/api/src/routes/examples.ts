import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { rangerFichier } from "../lib/stockage-objet/index.js";
import { atelierCommands, parcels, programmeCases, programmeRepartitions, projects, projectSteps, stepFiles } from "../db/schema.js";
import { hashOf, parcelSnapshotFromNative, summarize, type NativeParcelDomain } from "../lib/parcel-transmission.js";
import { repartitionFromCase, type ProgrammeCase } from "@parcours/domain-model";
import { polygonArea } from "@parcours/core-geometry";
import { randomUUID } from "node:crypto";
import { CONTRAT_COMMANDES, TYPE_RESTAURER, importerModeleNatif } from "@parcours/atelier-model";
import { remplacerModele } from "../lib/atelier-modele.js";
import { requireAuth } from "../middleware/require-auth.js";
import { catalogue } from "../lib/catalogues-db.js";
import { newId } from "../lib/ids.js";
import { ensureOwnerParticipation } from "../lib/project-access-db.js";
import { stampStepFingerprints } from "../lib/project-archive.js";
import { applyExampleDecisions } from "../lib/example-decisions.js";
import { estProjetExempleP118, installerExempleStudio } from "../lib/studio-exemple.js";
import {
  PARCOURS_STEPS,
  exampleAttachment,
  exampleBaseDocumentContent,
  exampleBaseDocuments,
  exampleBuildingType,
  exampleNativeModel,
  exampleHarmonyDossier,
  exampleProgrammeCase,
  exampleRegistryName,
  exampleSiteObservations,
  exampleStepContents,
  listParcoursExamples,
} from "../data/parcours.js";

export const examplesRouter = Router();
examplesRouter.use(requireAuth);

/**
 * Bibliothèque d'exemples : des projets-sources extraits d'un prototype
 * antérieur (voir apps/api/src/data), pas des données inventées pour la
 * démonstration. `GET` liste ce qui est importable ; `POST .../import`
 * copie l'exemple dans un nouveau projet appartenant à l'utilisateur —
 * une copie, jamais une référence partagée, pour que l'utilisateur puisse
 * ensuite la modifier librement sans affecter l'exemple d'origine.
 */
examplesRouter.get("/", (_req, res) => {
  res.json(listParcoursExamples());
});

examplesRouter.post("/:exampleId/import", async (req, res) => {
  const exampleId = req.params.exampleId as string;
  const registry = exampleRegistryName(exampleId);
  const contents = exampleStepContents(exampleId);
  if (!registry || !contents) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  const id = newId("proj");
  const atelier = exampleNativeModel(exampleId);
  const buildingType = exampleBuildingType(exampleId);

  const created = await db.transaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({
        id,
        ownerId: req.user!.id,
        code: registry.code,
        name: registry.name,
        sourceExampleId: exampleId,
        // Présentation protégée de l'exemple résolu (prototype `demoP118V81.mode = "reference"`) : une copie de travail s'obtient par « Essayer une autre répartition en copie ».
        exampleMode: "reference",
        sourceAttachment: exampleAttachment(exampleId) ?? null,
        // Le modèle architectural importé compte comme une première révision
        // du projet (pas une révision par objet : ce n'est pas une suite de
        // commandes utilisateur, voir docs/architecture.md — « le chargement
        // initial n'est pas une action utilisateur annulable »).
        modelRevision: atelier ? 1 : 0,
        // Données du site de l'exemple (étape 01) : côté d'approche, contextes, source, repère de travail.
        siteObservations: (exampleSiteObservations(exampleId) as unknown as Record<string, unknown> | null) ?? null,
        // Dossier Harmony de l'exemple (observations, références directionnelles, fiches de locaux, revue de conception), tel quel.
        harmony: exampleHarmonyDossier(exampleId)?.harmony ?? null,
      })
      .returning();
    if (!project) throw new Error("project insert returned nothing");
    // Participation du propriétaire (lot OP-PONT : écrite ici, autrefois par le déclencheur du miroir).
    await ensureOwnerParticipation(tx, id, req.user!.id);
    await tx.insert(projectSteps).values(
      PARCOURS_STEPS.map((def) => {
        const content = contents[def.number]!;
        return { projectId: id, stepNumber: def.number, status: content.status, content: { ...content } };
      }),
    );

    const programmeCaseFile = exampleProgrammeCase(exampleId);
    if (programmeCaseFile) {
      // Le cas de programme résolu de l'exemple (`Parcours.ProgrammeCase`,
      // 74 fiches d'espaces, révision 6) devient le programme appliqué du
      // projet importé ; la répartition est chargée depuis ses fiches
      // (mode « cas »), comme `updateRepartition` du prototype.
      const pc = programmeCaseFile.programme as unknown as ProgrammeCase;
      await tx.insert(programmeCases).values({ projectId: id, revision: pc.revision, caseId: pc.caseId, scenarioId: pc.scenarioId, data: pc as unknown as Record<string, unknown> });
      const rep = repartitionFromCase(pc);
      await tx.insert(programmeRepartitions).values({ projectId: id, type: rep.type, baseArea: rep.baseArea, mode: rep.mode, custom: rep.custom, components: buildingType?.components ?? [] });
    } else if (buildingType) {
      const referentiel = await catalogue("programme-repartition");
      // Type et composantes déclarés par l'exemple : c'est d'eux que dépend le
      // profil Harmonie (« Formation & bureaux ») et la répartition par type.
      await tx.insert(programmeRepartitions).values({
        projectId: id,
        type: buildingType.type,
        baseArea: referentiel.defaults.baseArea ?? null,
        mode: referentiel.defaults.mode,
        custom: {},
        components: buildingType.components,
      });
    }

    if (atelier) {
      // Le modèle typé de l'Atelier (cahier §6) : import à sens unique du jeu natif de l'exemple, sans arrondi,
      // à la révision 1 ; le rapport d'import est conservé dans le journal des commandes.
      const d = atelier.domains;
      const { modele, rapport } = importerModeleNatif({ nativeId: atelier.nativeId, registry: atelier.registry as never, domains: { levels: d["levels"], floorDesign: d["floorDesign"], nativeParcel: d["nativeParcel"], buildingFootprint: d["buildingFootprint"], ui: d["ui"] } });
      await remplacerModele(tx, id, modele, atelier.nativeId, 1);
      const journalId = randomUUID();
      await tx.insert(atelierCommands).values({ id: journalId, projectId: id, requestId: `import-exemple-${journalId}`, kind: "commande", contract: CONTRAT_COMMANDES, label: "Import de l'exemple P.118", baseRevision: 0, resultRevision: 1, commands: [{ type: "interne.import-natif", params: { nativeId: atelier.nativeId } }], inverse: { type: TYPE_RESTAURER, params: { diff: { avant: {}, crees: {} } } }, effets: { crees: Object.keys(modele.objets), modifies: [], supprimes: [], problemes: rapport.problemes, referencesAReparer: [], niveauxTouches: Object.keys(modele.niveaux) }, reponse: { revision: 1, journalId, rapport }, inverseOf: null, authorId: req.user!.id, createdAt: new Date() });
      // La parcelle de l'exemple ouverte dans l'outil Parcelle (étape 01) :
      // le fichier que `parcelSnapshot()` du prototype dérivait du modèle natif.
      const np = d["nativeParcel"] as NativeParcelDomain | undefined;
      const footprint = (d["buildingFootprint"] as { vertices?: [number, number][] } | undefined)?.vertices ?? null;
      if (np) {
        // Emprise de travail : celle du modèle (DALLES-P118, 671,908 m² ; 673 m² avant le recalage), au millimètre carré.
        const workingFootprintArea = footprint && footprint.length >= 3 ? String(Math.round(polygonArea(footprint) * 1000) / 1000) : "";
        const snapshot = parcelSnapshotFromNative(np, registry.name, { footprint, workingFootprintArea });
        const parcelId = randomUUID();
        await tx.insert(parcels).values({ projectId: id, id: parcelId, number: 1, name: snapshot.name, crs: snapshot.crs, parcelNumber: snapshot.parcelNumber ?? "", data: snapshot as Record<string, unknown>, revision: 1 });
        await tx
          .update(projects)
          .set({
            parcelsInitialized: true,
            parcelTransmission: {
              status: "linked",
              reason: "Parcelle liée au modèle ; bornes / contexte transmis, aucune capacité ni autorisation inventée.",
              at: new Date().toISOString(),
              signature: hashOf(snapshot),
              nativeId: atelier.nativeId,
              parcelId,
              parcel: summarize(snapshot),
            },
          })
          .where(eq(projects.id, id));
      }
    }

    // « Documents de base intégrés » (SEED888_FILES) : les deux fichiers de l'exemple deviennent des sources
    // des étapes 01 (118_officiel.kmz) et 02 (ZONE-I-5.pdf), octets conservés.
    const base = exampleBaseDocuments(exampleId);
    if (base) {
      const addedAt = new Date();
      for (const doc of base.files) {
        const content = exampleBaseDocumentContent(doc);
        const range = await rangerFichier("step_files", content, doc.type);
        await tx.insert(stepFiles).values({ id: randomUUID(), projectId: id, stepNumber: doc.stepNumber, name: doc.name, type: doc.type, size: content.length, content: range.content, objetCle: range.objetCle, empreinte: range.sha256, addedAt });
      }
    }

    // Arbitrages de l'exemple (`makeProject` du prototype) : parti illustré adapté avec la décision du récit, autres partis
    // écartés, locaux des étapes 10 / 11 adaptés avec leurs réponses — sur les propositions calculées du modèle importé.
    const stepProject = { id, name: project.name, siteObservations: project.siteObservations, harmony: project.harmony };
    await applyExampleDecisions(tx, stepProject, exampleId);
    // Empreintes de péremption (« À réexaminer ») : les propositions générées
    // et les choix retenus de l'exemple sont datés des données importées —
    // site, programme, modèle, intentions — pour que seuls des changements
    // ultérieurs les signalent.
    await stampStepFingerprints(tx, stepProject);

    return project;
  });

  // Étude exemple de Studio (P.118) : installée APRÈS la validation de l'import, par le contrat de commandes Studio
  // (ses propres transactions, `lib/studio-exemple.ts`). Choix le plus sûr : un échec n'annule pas l'import (le projet
  // reste valable et complet) ; il est journalisé, et le propriétaire relance l'installation depuis la page Studio du
  // projet (`POST /projects/:id/studio/exemple`, idempotente, reprend où elle s'est arrêtée). La réponse le dit :
  // `studio: { installe }` (exemple P.118 seulement ; absent pour un exemple sans étude Studio).
  if (estProjetExempleP118(exampleId)) {
    let installe = false;
    try { await installerExempleStudio(id, req.user!.id); installe = true; }
    catch (error) {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: "warn", message: `exemple Studio non installé pour ${id} : ${error instanceof Error ? error.message : String(error)}` }));
    }
    res.status(201).json({ ...created, studio: { installe } });
    return;
  }

  res.status(201).json(created);
});

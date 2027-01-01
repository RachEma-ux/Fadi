import { beforeEach, describe, expect, it, vi } from "vitest";
/**
 * Étude exemple Studio du P.118 (`lib/studio-exemple.ts`) — sans base : base simulée en mémoire
 * (`testing/studio-base-simulee.ts`, garde DB fermée, aucune connexion). Vrai convertisseur, vraies fonctions
 * `createStudioStudy` / `createStudioVariant` / `submitStudioCommands`. Couvre : état de l'exemple lu dans le marquage
 * explicite (`absente | partielle | complete`), reprise d'une installation INTERROMPUE (deux points d'interruption, sans
 * doublon), chemin « déjà complète » en lecture seule (aucun 423 pendant le verrou d'un autre compte), correspondance
 * niveau ↔ variante par `creationRequestId`, préfixe réservé refusé aux identifiants de requête du client, installation
 * partielle d'une autre version de la conversion non reprise.
 */
vi.mock("../db/client.js", async () => ({ db: (await import("../testing/studio-base-simulee.js")).baseSimulee() }));
vi.mock("../lib/owned-project.js", async (original) => (await import("../testing/studio-base-simulee.js")).accesSimule(await original<typeof import("../lib/owned-project.js")>()));
vi.mock("../lib/step-rows.js", () => ({ lockProject: vi.fn(async () => undefined) }));
vi.mock("../lib/atelier-exact.js", () => ({ TYPE_CREER_EXACT: "solideExact.creer", revaliderSolidesExacts: vi.fn() }));
vi.mock("../lib/atelier-events.js", () => ({ EVENEMENT_COMMANDE_VALIDEE: "atelier.commande.validee", enregistrerEvenement: vi.fn() }));
vi.mock("../lib/atelier-modele.js", () => ({ chargerModele: vi.fn(), creerModeleVide: vi.fn(), persisterDifferentiel: vi.fn() }));
vi.mock("../lib/atelier-refexterne.js", () => ({ controlerRattachements: vi.fn() }));

import { lotsDeCommandes } from "@parcours/atelier-model/studio-exemples";
import { STUDIO_CONTRACT } from "@parcours/atelier-model";
import { db } from "../db/client.js";
import { projects, studioRevisions, studioStudies, studioVariants, type StudioExampleInstall } from "../db/schema.js";
import { banc, initialiserProjet } from "../testing/studio-base-simulee.js";
import { createStudioStudy, createStudioVariant, readStudioContext, StudioRequestError, submitStudioCommands } from "./studio-commands.js";
import { conversionExempleP118, empreinteConversionP118, etatExempleStudio, installerExempleStudio, STUDIO_EXEMPLE_P118 } from "./studio-exemple.js";
import { setStudioStudyArchived } from "./studio-variantes.js";

const refus = async (p: Promise<unknown>): Promise<{ status: number; body: Record<string, unknown> }> => {
  try { await p; } catch (e) { if (e instanceof StudioRequestError) return { status: e.status, body: e.body }; throw e; }
  throw new Error("refus attendu");
};
const lignes = (t: unknown) => banc.lignes.get(t) ?? [];
const etudeExemple = () => lignes(studioStudies).find((s) => (s["exampleInstall"] as { exampleId?: string } | null)?.exampleId === STUDIO_EXEMPLE_P118.exampleId);
const revisionsDe = (studyId: string) => {
  const variantes = new Set(lignes(studioVariants).filter((v) => v["studyId"] === studyId).map((v) => v["id"]));
  return lignes(studioRevisions).filter((r) => variantes.has(r["variantId"]));
};
const { conversion, prefixe, version, empreinte } = conversionExempleP118();
const lotsAttendus = conversion.niveaux.reduce((n, c) => n + lotsDeCommandes(c.commandes).length, 0);

beforeEach(() => {
  initialiserProjet();
  const p = lignes(projects).find((x) => x["id"] === "p")!;
  p["sourceExampleId"] = STUDIO_EXEMPLE_P118.exampleId;
});

describe("Étude exemple Studio P.118 (base simulée)", () => {
  it("préfixe versionné : exemple, version du convertisseur et empreinte de la conversion", () => {
    expect(prefixe).toBe(`${STUDIO_EXEMPLE_P118.requete}.v${version}.${empreinte}`);
    expect(empreinte).toMatch(/^[0-9a-f]{12}$/);
    expect(empreinteConversionP118(conversion)).toBe(empreinte);
  });

  it("l'empreinte couvre les niveaux refusés : un refus de plus change l'empreinte (P3)", () => {
    const refuse = { niveauId: "fantome", nom: "fantome", rapport: { convertis: [], absents: [], refus: [{ famille: "niveau", id: "fantome", raison: "niveau annoncé sans plan ; niveau refusé en entier" }], conventions: [] } };
    expect(empreinteConversionP118({ ...conversion, niveauxRefuses: [...conversion.niveauxRefuses, refuse] })).not.toBe(empreinte);
    const autreMotif = { ...refuse, rapport: { ...refuse.rapport, refus: [{ ...refuse.rapport.refus[0]!, raison: "autre motif" }] } };
    expect(empreinteConversionP118({ ...conversion, niveauxRefuses: [refuse] })).not.toBe(empreinteConversionP118({ ...conversion, niveauxRefuses: [autreMotif] }));
    expect(prefixe.length).toBeLessThan(80);
  });

  it("projet hors exemple : état null, installation 409 exemple_indisponible", async () => {
    lignes(projects).find((x) => x["id"] === "p")!["sourceExampleId"] = null;
    expect(await etatExempleStudio("p", "proprietaire")).toBeNull();
    expect((await refus(installerExempleStudio("p", "proprietaire"))).body).toMatchObject({ error: "exemple_indisponible" });
  });

  it("installation interrompue puis reprise (deux interruptions) : partielle, partielle, complète, sans doublon", async () => {
    expect(await etatExempleStudio("p", "proprietaire")).toEqual({ etat: "absente", studyId: null });

    // 1. Interruption au premier lot de commandes : étude et variantes créées, aucun lot.
    banc.panneSur = studioVariants;
    await expect(installerExempleStudio("p", "proprietaire")).rejects.toThrow("panne simulée");
    banc.panneSur = null;
    const etude = etudeExemple()!;
    expect(etude).toBeDefined();
    expect(etude["exampleInstall"]).toMatchObject({ exampleId: STUDIO_EXEMPLE_P118.exampleId, version, empreinte, prefixe, complete: false });
    expect((etude["exampleInstall"] as { rapport: { niveaux: unknown[] } }).rapport.niveaux).toHaveLength(conversion.niveaux.length);
    expect(etude["creationRequestId"]).toBe(prefixe);
    expect(await etatExempleStudio("p", "proprietaire")).toEqual({ etat: "partielle", studyId: etude["id"] });
    expect(lignes(studioVariants).filter((v) => v["studyId"] === etude["id"])).toHaveLength(conversion.niveaux.length);
    const racinesAvantReprise = structuredClone(revisionsDe(etude["id"] as string));
    expect(racinesAvantReprise).toHaveLength(conversion.niveaux.length);

    // Pendant l'état partiel, le verrou d'édition d'un autre compte s'oppose à la reprise (423), rien n'est écrit.
    const avant = banc.ecritures;
    expect((await refus(installerExempleStudio("p", "proprietaire-verrou"))).status).toBe(423);
    expect(banc.ecritures).toBe(avant);

    // 2. Interruption après le dernier lot, avant le marquage « complète ».
    banc.panneSur = studioStudies;
    await expect(installerExempleStudio("p", "proprietaire")).rejects.toThrow("panne simulée");
    banc.panneSur = null;
    expect(await etatExempleStudio("p", "proprietaire")).toMatchObject({ etat: "partielle" });
    const apresLots = revisionsDe(etude["id"] as string).length;
    expect(apresLots).toBe(conversion.niveaux.length + lotsAttendus);

    // 3. Reprise : tout est rejoué, rien n'est réécrit (mêmes révisions), l'étude est marquée complète.
    const r = await installerExempleStudio("p", "proprietaire");
    expect(r.created).toBe(true);
    expect(r.etude.study.id).toBe(etude["id"]);
    expect(revisionsDe(etude["id"] as string)).toHaveLength(apresLots);
    expect(lignes(studioStudies).filter((s) => s["exampleInstall"])).toHaveLength(1);
    expect(etudeExemple()!["exampleInstall"]).toMatchObject({ complete: true, empreinte });
    expect(await etatExempleStudio("p", "proprietaire")).toEqual({ etat: "complete", studyId: etude["id"] });
    // Lecteur : même état (lecture), installation refusée (403).
    expect(await etatExempleStudio("p", "lecteur")).toMatchObject({ etat: "complete" });
    expect((await refus(installerExempleStudio("p", "editeur"))).status).toBe(403);

    // Les révisions initiales et toutes les têtes gardent les implantations exactes après les lots et leur rejeu.
    const variantes = lignes(studioVariants).filter((v) => v["studyId"] === etude["id"]);
    const racines = revisionsDe(r.etude.study.id).filter((revision) => revision["parentRevisionId"] === null);
    expect(racines).toEqual(racinesAvantReprise);
    for (const [i, n] of r.rapport.niveaux.entries()) {
      const v = variantes.find((x) => x["id"] === n.variantId)!;
      const attendu = conversion.niveaux[i]!;
      const racine = racines.find((x) => x["variantId"] === v["id"])!;
      expect(v["name"]).toBe(attendu.nom);
      if (i === 0) expect(v["id"]).toBe(etude["initialVariantId"]);
      else expect(v["creationRequestId"]).toBe(`${prefixe}:${n.niveauId}`);
      expect(racine["envelope"]).toBeNull();
      const scope = { projectId: "p", studyId: r.etude.study.id, variantId: v["id"] as string };
      const historique = await readStudioContext(db, scope, "lecteur", racine["id"] as string);
      const tete = await readStudioContext(db, scope, "lecteur");
      expect(attendu.poteauxSource).toHaveLength(20);
      expect(historique.revision.document.poteauxSource).toEqual(attendu.poteauxSource);
      expect(tete.revision.document.poteauxSource).toEqual(attendu.poteauxSource);
      expect(attendu.locauxSource.length).toBeGreaterThan(0);
      expect(historique.revision.document.locauxSource).toEqual(attendu.locauxSource);
      expect(tete.revision.document.locauxSource).toEqual(attendu.locauxSource);
      expect(historique.canWrite).toBe(false);
      expect(tete.revision.document.architecture?.some((it) => it.type === "column")).toBe(false);
    }
    const tete = variantes.find((v) => v["id"] === r.rapport.niveaux[1]!.variantId)!;
    expect(lignes(studioRevisions).find((x) => x["id"] === tete["headRevisionId"])!["requestId"]).toBe(`${prefixe}:${conversion.niveaux[1]!.niveauId}:${lotsDeCommandes(conversion.niveaux[1]!.commandes).length}`);
  });

  it("déjà complète : renvoyée en lecture seule, même pendant le verrou d'édition d'un autre compte (aucun 423, rien écrit)", async () => {
    const r1 = await installerExempleStudio("p", "proprietaire");
    const ecritures = banc.ecritures;
    const r2 = await installerExempleStudio("p", "proprietaire-verrou");
    expect(r2.created).toBe(false);
    expect(r2.etude.study.id).toBe(r1.etude.study.id);
    expect(banc.ecritures).toBe(ecritures);
    // Rapport : celui enregistré avec l'installation, variantes retrouvées par creationRequestId.
    expect(r2.rapport.niveaux.map((n) => n.variantId)).toEqual(r1.rapport.niveaux.map((n) => n.variantId));
    expect(r2.rapport.niveaux.every((n) => n.variantId)).toBe(true);
    expect(r2.rapport).toMatchObject({ version, empreinte });
    expect(r2.rapport.niveaux[1]!.rapport.absents).toEqual(r1.rapport.niveaux[1]!.rapport.absents);

    // La réutilisation forcée d'une clé d'installation avec une autre donnée de source est un conflit.
    const marquage = etudeExemple()!["exampleInstall"] as StudioExampleInstall;
    const premier = conversion.niveaux[0]!;
    const second = conversion.niveaux[1]!;
    expect((await refus(createStudioStudy("p", "proprietaire", STUDIO_EXEMPLE_P118.nom, prefixe, {
      ecriture: "installation-exemple", exampleInstall: marquage, nomVarianteInitiale: premier.nom,
      initialisationExemple: { poteauxSource: premier.poteauxSource.slice(1) },
    }))).body).toMatchObject({ error: "request_conflict" });
    expect((await refus(createStudioStudy("p", "proprietaire", STUDIO_EXEMPLE_P118.nom, prefixe, {
      ecriture: "installation-exemple", exampleInstall: marquage, nomVarianteInitiale: premier.nom,
      initialisationExemple: { poteauxSource: premier.poteauxSource, locauxSource: premier.locauxSource.slice(1) },
    }))).body).toMatchObject({ error: "request_conflict" });
    expect((await refus(createStudioVariant("p", r1.etude.study.id, "proprietaire", second.nom, `${prefixe}:${second.niveauId}`,
      undefined, "installation-exemple", { poteauxSource: second.poteauxSource.slice(1) }))).body).toMatchObject({ error: "request_conflict" });
    expect(banc.ecritures).toBe(ecritures);

    const scope = { projectId: "p", studyId: r1.etude.study.id, variantId: r1.etude.study.initialVariantId };
    const avantArchive = await readStudioContext(db, scope, "proprietaire");
    await setStudioStudyArchived("p", scope.studyId, "proprietaire", true);
    const archive = await readStudioContext(db, scope, "proprietaire", avantArchive.revision.id);
    expect(archive).toMatchObject({ archived: true, canWrite: false, revision: avantArchive.revision });
    await setStudioStudyArchived("p", scope.studyId, "proprietaire", false);
    expect((await readStudioContext(db, scope, "proprietaire")).revision).toEqual(avantArchive.revision);
  });

  it("installation v2 complète : conserve la révision sans poteaux de source et son rapport", async () => {
    const ancien = { version: 2, empreinte: "0123456789ab" };
    const ancienPrefixe = `${STUDIO_EXEMPLE_P118.requete}.v${ancien.version}.${ancien.empreinte}`;
    const niveau = conversion.niveaux[0]!;
    const rapport = {
      ...ancien, niveaux: [{ niveauId: niveau.niveauId, nom: niveau.nom, variantId: null, elevation: niveau.elevation,
        rapport: { absents: [{ famille: "columns", nombre: 20, raison: "Poteaux non convertis (version 2)." }] } }],
    };
    const creation = await createStudioStudy("p", "proprietaire", STUDIO_EXEMPLE_P118.nom, ancienPrefixe, {
      ecriture: "installation-exemple",
      exampleInstall: { ...ancien, exampleId: STUDIO_EXEMPLE_P118.exampleId, prefixe: ancienPrefixe, complete: true, rapport },
    });
    const ecritures = banc.ecritures;
    const installation = await installerExempleStudio("p", "proprietaire");
    expect(installation).toMatchObject({ created: false, etude: { study: { id: creation.study.id } }, rapport: ancien });
    expect(installation.rapport.niveaux).toEqual([{ ...rapport.niveaux[0], variantId: creation.variant.id }]);
    const contexte = await readStudioContext(db, { projectId: "p", studyId: creation.study.id, variantId: creation.variant.id }, "lecteur");
    expect(contexte.revision.document).toEqual(creation.revision.document);
    expect(contexte.revision.document).not.toHaveProperty("poteauxSource");
    expect(banc.ecritures).toBe(ecritures);
  });

  it("installation v4 complète (LOD-S2, sans niveaux) : rendue telle quelle, aucun niveau ajouté en silence (LOD-S3)", async () => {
    expect(conversion.version).toBe(7);
    const ancien = { version: 4, empreinte: "abcdef012345" };
    const ancienPrefixe = `${STUDIO_EXEMPLE_P118.requete}.v${ancien.version}.${ancien.empreinte}`;
    const niveau = conversion.niveaux[0]!;
    const rapport = { ...ancien, niveaux: [{ niveauId: niveau.niveauId, nom: niveau.nom, variantId: null, elevation: niveau.elevation, rapport: { absents: [] } }] };
    const creation = await createStudioStudy("p", "proprietaire", STUDIO_EXEMPLE_P118.nom, ancienPrefixe, {
      ecriture: "installation-exemple",
      exampleInstall: { ...ancien, exampleId: STUDIO_EXEMPLE_P118.exampleId, prefixe: ancienPrefixe, complete: true, rapport },
    });
    const ecritures = banc.ecritures;
    const installation = await installerExempleStudio("p", "proprietaire");
    expect(installation).toMatchObject({ created: false, etude: { study: { id: creation.study.id } }, rapport: ancien });
    const contexte = await readStudioContext(db, { projectId: "p", studyId: creation.study.id, variantId: creation.variant.id }, "lecteur");
    expect(contexte.revision.document).toEqual(creation.revision.document);
    expect(contexte.revision.document.niveaux ?? []).toEqual([]);
    expect(banc.ecritures).toBe(ecritures);
  });

  it("installation v5 complète (LOD-S3, façades d'avant la reprise) : rendue telle quelle, aucune façade changée en silence (Façade P.118)", async () => {
    expect(conversion.version).toBe(7);
    const ancien = { version: 5, empreinte: "0123456789ab" };
    const ancienPrefixe = `${STUDIO_EXEMPLE_P118.requete}.v${ancien.version}.${ancien.empreinte}`;
    const niveau = conversion.niveaux[0]!;
    const rapport = { ...ancien, niveaux: [{ niveauId: niveau.niveauId, nom: niveau.nom, variantId: null, elevation: niveau.elevation, rapport: { absents: [] } }] };
    const creation = await createStudioStudy("p", "proprietaire", STUDIO_EXEMPLE_P118.nom, ancienPrefixe, {
      ecriture: "installation-exemple",
      exampleInstall: { ...ancien, exampleId: STUDIO_EXEMPLE_P118.exampleId, prefixe: ancienPrefixe, complete: true, rapport },
    });
    const ecritures = banc.ecritures;
    const installation = await installerExempleStudio("p", "proprietaire");
    expect(installation).toMatchObject({ created: false, etude: { study: { id: creation.study.id } }, rapport: ancien });
    expect(installation.rapport.niveaux[0]!.rapport).not.toHaveProperty("facade");
    const contexte = await readStudioContext(db, { projectId: "p", studyId: creation.study.id, variantId: creation.variant.id }, "lecteur");
    expect(contexte.revision.document).toEqual(creation.revision.document);
    expect(banc.ecritures).toBe(ecritures);
  });

  it("installation v6 complète (sans espaces déclarés) : rendue telle quelle, aucun espace ajouté en silence", async () => {
    expect(conversion.version).toBe(7);
    const ancien = { version: 6, empreinte: "0123456789ab" };
    const ancienPrefixe = `${STUDIO_EXEMPLE_P118.requete}.v${ancien.version}.${ancien.empreinte}`;
    const niveau = conversion.niveaux[0]!;
    const rapport = { ...ancien, niveaux: [{ niveauId: niveau.niveauId, nom: niveau.nom, variantId: null, elevation: niveau.elevation, rapport: { absents: [] } }] };
    const creation = await createStudioStudy("p", "proprietaire", STUDIO_EXEMPLE_P118.nom, ancienPrefixe, {
      ecriture: "installation-exemple",
      exampleInstall: { ...ancien, exampleId: STUDIO_EXEMPLE_P118.exampleId, prefixe: ancienPrefixe, complete: true, rapport },
    });
    const ecritures = banc.ecritures;
    const installation = await installerExempleStudio("p", "proprietaire");
    expect(installation).toMatchObject({ created: false, etude: { study: { id: creation.study.id } }, rapport: ancien });
    expect(installation.rapport.niveaux[0]!.rapport).not.toHaveProperty("locaux");
    const contexte = await readStudioContext(db, { projectId: "p", studyId: creation.study.id, variantId: creation.variant.id }, "lecteur");
    expect(contexte.revision.document).toEqual(creation.revision.document);
    expect(contexte.revision.document).not.toHaveProperty("locauxSource");
    expect(banc.ecritures).toBe(ecritures);
  });

  it("installation partielle d'une autre version de la conversion : non reprise (409 exemple_version_changee)", async () => {
    banc.panneSur = studioVariants;
    await expect(installerExempleStudio("p", "proprietaire")).rejects.toThrow("panne simulée");
    banc.panneSur = null;
    const e = etudeExemple()!;
    e["exampleInstall"] = { ...(e["exampleInstall"] as object), empreinte: "000000000000" };
    expect((await refus(installerExempleStudio("p", "proprietaire"))).body).toMatchObject({ error: "exemple_version_changee" });
    expect(lignes(studioStudies).filter((s) => s["exampleInstall"])).toHaveLength(1);
  });

  it("préfixe réservé : refusé dans les identifiants de requête du client (étude, variante, lot), sans écriture", async () => {
    const ecritures = banc.ecritures;
    for (const id of [prefixe, `${STUDIO_EXEMPLE_P118.requete}:x`, "EXEMPLE-STUDIO-autre"]) {
      expect((await refus(createStudioStudy("p", "editeur", "Étude", id))).body).toMatchObject({ code: "request_id_reserve" });
      expect((await refus(createStudioVariant("p", "s", "editeur", "Variante", id))).body).toMatchObject({ code: "request_id_reserve" });
      const lot = { contractVersion: STUDIO_CONTRACT, requestId: id, baseRevisionId: "r1", commands: [{ toolId: "studio.dessin.ligne", params: { id: "z", type: "line", start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } }] };
      expect((await refus(submitStudioCommands({ projectId: "p", studyId: "s", variantId: "v" }, "editeur", lot))).status).toBe(400);
    }
    const initialisationExemple = { poteauxSource: conversion.niveaux[0]!.poteauxSource };
    expect((await refus(createStudioStudy("p", "proprietaire", "Étude", "etude-ordinaire-1", { initialisationExemple }))).body)
      .toMatchObject({ error: "invalid_input", path: "poteauxSource" });
    expect((await refus(createStudioVariant("p", "s", "proprietaire", "Variante", "variante-ordinaire-1",
      undefined, "modify", initialisationExemple))).body).toMatchObject({ error: "invalid_input", path: "poteauxSource" });
    expect(banc.ecritures).toBe(ecritures);
    // Un identifiant ordinaire reste admis pour une étude ordinaire.
    await expect(createStudioStudy("p", "editeur", "Étude", "etude-ordinaire-1")).resolves.toMatchObject({ replayed: false });
  });
});

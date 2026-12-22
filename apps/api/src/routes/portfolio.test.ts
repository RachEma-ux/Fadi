import { randomUUID } from "node:crypto";
import {
  FORMAT_K4, type ContratK4, type ContenuK5, type ContexteHandoffK5, type HandoffEtude,
  type PublicationHandoffK5, type ReferencePortfolio, type ValidationsPortfolio,
} from "@parcours/domain-model";
import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { grantShare, revokeShare } from "../lib/project-access-db.js";
import type { AutoritePortfolio } from "../lib/transmission-studio-parcours.js";
import { attachUser } from "../middleware/require-auth.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { creerPortfolioRouter } from "./portfolio.js";

const h = (caractere: string) => caractere.repeat(64);
const nonQualifiee = { qualifiee: false, sourceIndisponible: false };
const qualifiee = { qualifiee: true, sourceIndisponible: false };
const expurgee = { qualifiee: true, sourceIndisponible: true };

function autoriteDeRecette(dossier: string, destinataireId: string) {
  const contrat: ContratK4 = {
    format: FORMAT_K4, dossier, decision: "decision-4",
    modeles: [{ ref: { origine: "atelier", id: "modele", revision: 17 }, sha256: h("a") }], livrables: [],
  };
  const contexte: ContexteHandoffK5 = {
    dossier, projetStudio: dossier, auteurId: destinataireId, destinataireId,
    espaceSource: "espace-recette", requeteId: "demande-recette", usage: "consultation", etape: 8,
  };
  const publication = { id: "publication-recette", revision: "r1" };
  const remise: HandoffEtude = {
    format: "studio.parcours-handoff/1",
    publication,
    transfert: {
      format: "fadi.private-transfer/1", requeteId: contexte.requeteId, ressource: publication,
      espaceSource: contexte.espaceSource, destinataireId, usage: contexte.usage,
    },
    preuves: [{ id: "preuve", revision: "r1" }],
    artefacts: [{ fichier: { id: "artefact", revision: "r1" }, sha256: h("b") }],
    permissions: [{ id: "permission", revision: "r1" }],
    recu: null,
  };
  const etude = { projet: dossier, etude: "etude", variante: "variante", revision: "r1" };
  const contenu: ContenuK5 = {
    dossier, projetStudio: dossier, decision: "decision-5",
    etudes: [{ ref: etude, empreinte: h("c") }],
    conclusions: [{ id: "conclusion", source: etude, texte: "Conclusion privée de recette.", empreinte: h("d") }],
  };
  const source: PublicationHandoffK5 = {
    publication, projetStudio: dossier, espaceSource: contexte.espaceSource, auteurId: contexte.auteurId,
    workStatus: "approuve", diffusionStatus: "diffuse",
    empreinteManifeste: h("e"), empreinteManifesteApprouvee: h("e"), contenu,
    preuves: remise.preuves, artefacts: remise.artefacts, permissions: remise.permissions,
  };
  const droitsExacts = <T>(reference: T): T => reference;
  const droits = { auteur: droitsExacts, destinataire: droitsExacts };
  const etat = { k5Retiree: false };
  const autorite: AutoritePortfolio = {
    familles: ["k4", "k5"],
    identifiants: async (_tx, c) => c.dossier === dossier
      ? [{ famille: "k4", decision: contrat.decision }, { famille: "k5", decision: contenu.decision }]
      : [],
    async decision(_tx, c, id) {
      if (c.dossier !== dossier) return null;
      if (id.famille === "k4" && id.decision === contrat.decision) {
        return { famille: "k4", decision: { id: contrat.decision, dossier, etat: "approuvee", modeles: contrat.modeles, livrables: contrat.livrables } };
      }
      if (id.famille === "k5" && id.decision === contenu.decision) {
        return { famille: "k5", decision: {
          publication, empreinteManifeste: source.empreinteManifeste, auteurId: contexte.auteurId,
          destinataireId, usage: contexte.usage, etape: contexte.etape,
          decision: { id: contenu.decision, etat: etat.k5Retiree ? "retiree" : "approuvee", dossier,
            projetStudio: dossier, etudes: contenu.etudes, conclusions: contenu.conclusions },
        } };
      }
      return null;
    },
    async droits(_tx, c, id) {
      if (c.dossier !== dossier) return null;
      return id.famille === "k4" ? { famille: "k4", references: droits } : {
        famille: "k5", contexte, droitsHandoff: droits, droitsK5: droits,
        etape: (numero) => numero === contexte.etape ? { number: numero } : null,
      };
    },
    async source(_tx, c, id) {
      if (c.dossier !== dossier) return null;
      return id.famille === "k4" ? {
        famille: "k4", contrat,
        presentation: { reference: contrat.modeles[0]!, titre: "Maquette de recette", chemin: `/projets/${dossier}?module=documents` },
      } : {
        famille: "k5", handoff: remise, publication: source,
        presentation: { reference: contenu.etudes[0]!, titre: "Étude privée de recette",
          chemin: `/studio/projets/${dossier}/etudes/etude/variantes/variante?revision=r1` },
      };
    },
  };
  return { autorite, etat };
}

let autorite: AutoritePortfolio;
const app = express();
const produit = createApp();
app.use("/produit", produit);
app.use("/projects/:projectId/portfolio", express.json(), attachUser, (req, res, next) =>
  creerPortfolioRouter(autorite)(req, res, next));
app.use(produit);

beforeEach(() => resetTestDatabase(pool, ["users", "sessions", "projects"]));
afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
  } finally {
    await pool.end();
  }
});

async function compte(nom: string) {
  const client = request.agent(app);
  const email = `p01-${nom}-${randomUUID()}@example.com`;
  const inscription = await inscrire(client, email, "correct-horse-battery");
  expect(inscription.status).toBe(201);
  return { client, id: inscription.body.id as string, email };
}

async function dossierDeRecette() {
  const proprietaire = await compte("proprietaire");
  const creation = await proprietaire.client.post("/projects").send({ code: "P01", name: "Dossier de recette P01" });
  expect(creation.status).toBe(201);
  const dossier = creation.body.id as string;
  const fixture = autoriteDeRecette(dossier, proprietaire.id);
  autorite = fixture.autorite;
  const chemin = `/projects/${dossier}/portfolio`;
  return { proprietaire, dossier, chemin, etat: fixture.etat };
}

async function references(f: Awaited<ReturnType<typeof dossierDeRecette>>) {
  const validation = await f.proprietaire.client.get(f.chemin + "/validations");
  expect(validation.status).toBe(200);
  const { etat, elements, familles } = validation.body as ValidationsPortfolio;
  expect(etat).toBe("disponible");
  expect(familles).toEqual({ k4: qualifiee, k5: qualifiee });
  expect(elements.map((e) => e.ref.famille)).toEqual(["k4", "k5"]);
  return [elements[0]!.ref, elements[1]!.ref] as const;
}

function poster(f: Awaited<ReturnType<typeof dossierDeRecette>>, parent: number | null, sources: readonly ReferencePortfolio[], demande = randomUUID()) {
  return f.proprietaire.client.post(f.chemin + "/versions").send({ demande, parent, sources });
}

describe("P01 · Portfolio privé et historique (DB-3)", () => {
  it("isole le montage de recette ; en production seule la famille K5 de Studio 06 est qualifiée (L08c)", async () => {
    const f = await dossierDeRecette();
    const [k4] = await references(f);
    const prod = "/produit" + f.chemin;
    const anonyme = await request(app).get(prod);
    expect(anonyme.status).toBe(401);

    const vue = await f.proprietaire.client.get(prod);
    expect(vue.status).toBe(200);
    expect(vue.headers["cache-control"]).toBe("private, no-store");
    expect(String(vue.headers["vary"]).split(/,\s*/)).toContain("Cookie");
    expect(vue.body).toEqual({
      etat: "disponible", peutEnregistrer: true, tete: null, versions: [],
      familles: { k4: nonQualifiee, k5: qualifiee },
    });
    // Aucune décision Studio 06 approuvée pour ce dossier : rien à proposer ; une référence K4 n'est pas acceptée.
    expect((await f.proprietaire.client.get(prod + "/validations")).body).toEqual({
      etat: "disponible", elements: [], familles: { k4: nonQualifiee, k5: qualifiee },
    });
    const ecriture = await f.proprietaire.client.post(prod + "/versions").send({ demande: randomUUID(), parent: null, sources: [k4] });
    expect(ecriture.status).toBe(409);
    expect(ecriture.body).toEqual({ error: "source_indisponible" });
    expect((await f.proprietaire.client.get(prod)).body.versions).toEqual([]);
    const historique = await poster(f, null, [k4]);
    expect(historique.status).toBe(201);
    const version = await f.proprietaire.client.get(prod + "/versions/1");
    expect(version.status).toBe(200);
    expect(version.body).toEqual({
      version: historique.body, elements: [],
      familles: { k4: { qualifiee: false, sourceIndisponible: true }, k5: qualifiee },
    });
  });

  it("sérialise les propositions, conserve les deux révisions exactes et requalifie au rejeu", async () => {
    const f = await dossierDeRecette();
    const [k4, k5] = await references(f);
    const demande = randomUUID();
    const identiques = await Promise.all([poster(f, null, [k4, k5], demande), poster(f, null, [k5, k4], demande)]);
    expect(identiques.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(identiques[0]!.body).toEqual(identiques[1]!.body);
    expect(identiques[0]!.body).toMatchObject({ version: 1, parent: null });
    expect((await poster(f, null, [k4], demande)).body).toEqual({ error: "version_concurrente" });
    expect((await poster(f, null, [k4, k5])).body).toEqual({ error: "version_concurrente" });
    expect((await poster(f, 1, [{ ...k5, sha256: h("0") }])).body).toEqual({ error: "source_indisponible" });

    const cheminV1 = f.chemin + "/versions/1";
    const v1 = await f.proprietaire.client.get(cheminV1);
    expect(v1.status).toBe(200);
    expect(v1.body.elements).toMatchObject([{ ref: k4 }, { ref: k5, conclusions: ["Conclusion privée de recette."] }]);
    const rivales = await Promise.all([poster(f, 1, [k4]), poster(f, 1, [k5])]);
    expect(rivales.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await f.proprietaire.client.get(f.chemin)).body).toMatchObject({
      tete: 2, versions: [{ version: 2, parent: 1 }, { version: 1, parent: null }],
    });
    expect((await f.proprietaire.client.get(cheminV1)).body).toEqual(v1.body);

    f.etat.k5Retiree = true;
    const filtre = await f.proprietaire.client.get(cheminV1);
    expect(filtre.status).toBe(200);
    expect(filtre.body).toEqual({ version: v1.body.version, elements: [v1.body.elements[0]], familles: { k4: qualifiee, k5: expurgee } });
    expect((await poster(f, null, [k4, k5], demande)).body).toEqual({ error: "source_indisponible" });

    const { rows } = await pool.query(
      "SELECT version, parent, sources FROM portfolio_projet_versions WHERE dossier_id = $1 ORDER BY version", [f.dossier],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ version: 1, parent: null, sources: [k4, k5] });
  });

  it("relit le dossier, le rôle et le destinataire dans la portée de chaque requête", async () => {
    const f = await dossierDeRecette();
    const [k4, k5] = await references(f);
    const lecteur = await compte("lecteur");
    const tiers = await compte("tiers");
    await db.transaction((tx) => grantShare(tx, {
      projectId: f.dossier, userId: lecteur.id, role: "lecteur", invitedBy: f.proprietaire.email,
    }));
    expect((await poster(f, null, [k4, k5])).status).toBe(201);
    expect((await lecteur.client.get(f.chemin)).body.peutEnregistrer).toBe(false);
    const lecture = await lecteur.client.get(f.chemin + "/versions/1");
    expect(lecture.status).toBe(200);
    expect(lecture.body).toMatchObject({ elements: [{ ref: k4 }], familles: { k4: qualifiee, k5: expurgee } });
    expect(lecture.body.elements).toHaveLength(1);
    const p = { demande: randomUUID(), parent: 1, sources: [k4] };
    expect((await lecteur.client.post(f.chemin + "/versions").send(p)).status).toBe(403);
    expect((await tiers.client.get(f.chemin + "/versions/1")).status).toBe(404);
    expect((await tiers.client.post(f.chemin + "/versions").send(p)).status).toBe(404);
    const editeur = await compte("editeur");
    await db.transaction((tx) => grantShare(tx, {
      projectId: f.dossier, userId: editeur.id, role: "editeur", invitedBy: f.proprietaire.email,
    }));
    const reservation = "/projects/" + f.dossier + "/lock";
    expect((await f.proprietaire.client.put(reservation)).status).toBe(200);
    expect((await editeur.client.post(f.chemin + "/versions").send(p)).status).toBe(423);
    expect((await f.proprietaire.client.delete(reservation)).status).toBe(204);
    expect((await editeur.client.post(f.chemin + "/versions").send(p)).status).toBe(201);
    await db.transaction((tx) => revokeShare(tx, f.dossier, editeur.id));
    expect((await editeur.client.post(f.chemin + "/versions").send(p)).status).toBe(404);

    await db.transaction((tx) => revokeShare(tx, f.dossier, lecteur.id));
    expect((await lecteur.client.get(f.chemin + "/versions/1")).status).toBe(404);

    await pool.query("UPDATE projects SET example_mode = 'reference' WHERE id = $1", [f.dossier]);
    expect((await f.proprietaire.client.get(f.chemin)).body).toMatchObject({
      etat: "non-evalue", versions: [], peutEnregistrer: false, familles: { k4: nonQualifiee, k5: nonQualifiee },
    });
    expect((await f.proprietaire.client.get(f.chemin + "/versions/1")).status).toBe(404);
    expect((await f.proprietaire.client.post(f.chemin + "/versions").send(p)).status).toBe(403);
  });

  it("résiste aux droits réappliqués à la restauration et purge par suppression du dossier natif", async () => {
    const f = await dossierDeRecette();
    const [k4] = await references(f);
    expect((await poster(f, null, [k4])).status).toBe(201);
    expect((await poster(f, 1, [k4])).status).toBe(201);
    // Le rôle DB-3 dispose des droits de table que l'initialisation réapplique à la restauration.
    // Le pool masque les détails du SGBD : les privilèges de départ et la cascade vérifient les refus observables.
    const { rows } = await pool.query(`
      SELECT has_table_privilege('portfolio_projet_versions', 'UPDATE') AS modification,
             has_table_privilege('portfolio_projet_versions', 'DELETE') AS suppression`);
    expect(rows).toEqual([{ modification: true, suppression: true }]);
    await expect(pool.query(
      "UPDATE portfolio_projet_versions SET sha256 = $2 WHERE dossier_id = $1", [f.dossier, h("f")],
    )).rejects.toMatchObject({ code: "QUERY_FAILED" });
    await expect(pool.query(
      "DELETE FROM portfolio_projet_versions WHERE dossier_id = $1 AND version = 2", [f.dossier],
    )).rejects.toMatchObject({ code: "QUERY_FAILED" });
    expect((await f.proprietaire.client.get(f.chemin)).body.versions).toHaveLength(2);
    expect((await pool.query("DELETE FROM projects WHERE id = $1", [f.dossier])).rowCount).toBe(1);
    expect((await pool.query("SELECT version FROM portfolio_projet_versions WHERE dossier_id = $1", [f.dossier])).rows).toEqual([]);
    expect((await f.proprietaire.client.get(f.chemin)).status).toBe(404);
  });
});

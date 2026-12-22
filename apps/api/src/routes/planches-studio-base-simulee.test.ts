import { beforeEach, describe, expect, it, vi } from "vitest";
/** Lecture des Planches par Studio (IP-1b), routes réelles, base simulée : sans PostgreSQL, elle tourne à chaque CI. */
const planches = vi.hoisted(() => ({ lignes: [] as { id: string; proprietaire_id: string; nom: string; version: number; modifie_le: Date; modele: unknown }[] }));
vi.mock("../db/client.js", () => ({
  pool: { query: vi.fn(async (_sql: string, [compte, id]: [string, string?]) => ({ rows: planches.lignes.filter((l) => l.proprietaire_id === compte && (id === undefined || l.id === id)).map((l) => ({ ...l, modele: JSON.stringify(l.modele), niveaux: 0, vide: false })) })) },
}));
vi.mock("../middleware/require-auth.js", async () => (await import("../testing/studio-base-simulee.js")).authSimulee());

import express from "express";
import request from "supertest";
import { creerGroupeDepuisFaces, marquerSiteImporte, modeleVide, poserMurs, v3, type Modele } from "@parcours/sandbox-planche-model";
import { STUDIO_CONTRAT_ENTETE } from "../lib/studio-contrats.js";
import { CONTRAT_PLANCHE_IMPORT, CONTRAT_PLANCHES_LISTER, planchesStudioRouter } from "./planches-studio.js";

const app = express().use("/studio/api/planches", planchesStudioRouter);
const lire = (chemin: string, compte = "a") => request(app).get(`/studio/api/planches${chemin}`).set("x-acteur", compte);
function dessin(x = 0): Modele {
  const r = poserMurs(modeleVide(), [[v3(x, 0, 0), v3(x + 5, 0, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" });
  if (!r.ok) throw new Error(r.erreur);
  return creerGroupeDepuisFaces(r.modele, [[[v3(x + 1, 1, 0), v3(x + 2, 1, 0), v3(x + 2, 2, 0)]]], { nom: "Union", tolerance: 1e-6 }).modele;
}
const ranger = (id: string, modele: unknown, proprietaire_id = "a") => planches.lignes.push({ id, proprietaire_id, nom: id, version: 1, modifie_le: new Date("2026-12-22T08:00:00Z"), modele: JSON.parse(JSON.stringify(modele)) });
beforeEach(() => { planches.lignes.length = 0; });

describe("Planches lues par Studio, base simulée", () => {
  it("compte exigé ; chacun ne liste et ne lit que ses Planches, sous leur contrat, jamais mises en cache", async () => {
    ranger("p1", dessin()); ranger("p2", dessin(), "b");
    for (const chemin of ["", "/p1/import"]) expect((await request(app).get(`/studio/api/planches${chemin}`)).status).toBe(401);
    const liste = await lire("");
    expect(liste.body.planches.map((p: { id: string }) => p.id)).toEqual(["p1"]);
    expect([liste.headers[STUDIO_CONTRAT_ENTETE.toLowerCase()], liste.headers["cache-control"]]).toEqual([CONTRAT_PLANCHES_LISTER.id, "private, no-store"]);
    expect(CONTRAT_PLANCHES_LISTER.reponse!.safeParse(liste.body).error).toBeUndefined();
    const autre = await lire("/p2/import"), absente = await lire("/p9/import"), illisible = await lire("/%20/import");
    expect([autre.status, absente.status, illisible.status]).toEqual([404, 404, 404]);
    expect(autre.body).toEqual(absente.body);
    expect((await lire("/p1/import").set(STUDIO_CONTRAT_ENTETE, "studio-api-planche-import/9")).status).toBe(400);
  });

  it("copie ou refus : chaque réponse et chaque motif suivent le contrat ; un volume sans classe part à part si le dessin a contenu un site", async () => {
    ranger("libre", dessin()); ranger("site", marquerSiteImporte(dessin())); ranger("vide", modeleVide()); ranger("loin", dessin(600_000)); ranger("casse", { racine: 1 });
    const corps = async (id: string) => {
      const r = await lire(`/${id}/import`);
      expect([r.status, r.headers[STUDIO_CONTRAT_ENTETE.toLowerCase()]]).toEqual([200, CONTRAT_PLANCHE_IMPORT.id]);
      expect(CONTRAT_PLANCHE_IMPORT.reponse!.safeParse(r.body).error, id).toBeUndefined();
      return r.body;
    };
    const libre = await corps("libre"), site = await corps("site");
    expect(libre).toMatchObject({ statut: "pret", objets: 2 });
    expect(libre.aVerifier).toBeUndefined();
    expect(site).toMatchObject({ statut: "pret", objets: 1, aVerifier: { nombre: 1, noms: ["Union"] } });
    const outils = (l: { toolId: string }[]) => l.map((c) => c.toolId);
    expect(outils([...site.commandes, ...site.aVerifier.commandes])).toEqual(outils(libre.commandes));
    expect([(await corps("vide")).motif, (await corps("loin")).motif, (await corps("casse")).motif]).toEqual(["vide", "position", "illisible"]);
  });
});

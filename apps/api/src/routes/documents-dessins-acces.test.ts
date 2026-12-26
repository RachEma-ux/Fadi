/** X-435 : le verdict sur le dessin doit être celui de l'accès relu sous verrou. Aucun accès à une base. */
import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { drawingExports, projects } from "../db/schema.js";
import { loadProjectAccess, projectAccessRefusal, projectOr404 } from "../lib/owned-project.js";
import { documentsRouter } from "./documents.js";

const memoire = vi.hoisted(() => ({
  select: vi.fn(), transaction: vi.fn(), verrou: vi.fn(), contexte: vi.fn(), ranger: vi.fn(),
}));
vi.mock("../db/client.js", () => ({ db: memoire }));
vi.mock("../lib/step-rows.js", () => ({ lockProject: memoire.verrou }));
vi.mock("../lib/design-context.js", () => ({ loadDesignContext: memoire.contexte }));
vi.mock("../lib/stockage-objet/index.js", () => ({ rangerFichier: memoire.ranger }));
vi.mock("../middleware/require-auth.js", () => ({
  requireAuth: ((req, _res, next) => { Object.assign(req, { user: { id: "acteur" } }); next(); }) satisfies RequestHandler,
}));
vi.mock("../lib/owned-project.js", async (original) => {
  const acces = await original<typeof import("../lib/owned-project.js")>();
  return { ...acces, projectOr404: vi.fn(acces.projectOr404), loadProjectAccess: vi.fn(acces.loadProjectAccess),
    projectAccessRefusal: vi.fn(acces.projectAccessRefusal) };
});

const app = express().use("/projects/:projectId/documents", documentsRouter);
const contenu = Buffer.from("mur;m1\n");
const envoyer = () => request(app).post("/projects/p1/documents/dessins")
  .set("Content-Type", "application/octet-stream").set("X-File-Name", "quantites.csv")
  .set("X-Model-Revision", "1").send(contenu);

// La garde d'entrée et la relecture utilisent la vraie décision, avec deux instantanés distincts.
// Un lecteur ayant le droit d'exporter n'a pas pour autant le droit d'enregistrer le dessin.
function lecture(role: "editeur" | "lecteur", modelRevision = 1) {
  const project = { id: "p1", modelRevision, editingLock: null, exampleMode: "reference" };
  const acces = { project, role, canExport: true, portees: [] };
  const lignes = (row: unknown) => ({ where: () => ({ limit: async () => [row] }) });
  return () => ({ from: () => ({ ...lignes(project), leftJoin: () => lignes(acces) }) });
}

const valeurs = vi.fn();
const tx = {
  select: lecture("editeur"),
  insert: vi.fn(() => ({ values: valeurs })),
  update: vi.fn(() => ({ set: () => ({ where: vi.fn() }) })),
};
beforeEach(() => {
  vi.clearAllMocks();
  memoire.select.mockImplementation(lecture("editeur"));
  memoire.transaction.mockImplementation((operation) => operation(tx));
  memoire.contexte.mockResolvedValue({ analysis: { nativeHash: "empreinte" } });
  memoire.ranger.mockResolvedValue({ content: contenu, objetCle: null, sha256: "sha256" });
});

function verifierRelecture() {
  expect(vi.mocked(projectOr404).mock.calls.at(-1)?.slice(2)).toEqual(["write"]);
  expect(memoire.verrou).toHaveBeenCalledExactlyOnceWith(tx, "p1");
  expect(memoire.verrou).toHaveBeenCalledBefore(vi.mocked(loadProjectAccess));
  expect(loadProjectAccess).toHaveBeenCalledExactlyOnceWith("p1", "acteur", tx);
  expect(vi.mocked(projectAccessRefusal).mock.calls[0]?.slice(1)).toEqual(["acteur", "write"]);
}

function sansProduction() {
  expect(memoire.contexte).not.toHaveBeenCalled();
  expect(memoire.ranger).not.toHaveBeenCalled();
  expect(tx.insert).not.toHaveBeenCalled();
  expect(tx.update).not.toHaveBeenCalled();
}

describe("X-435 : enregistrement d'un dessin sous verrou", () => {
  it.each([1, 2])("restitue le refus d'entrée si l'éditeur devient lecteur, même avant le contrôle de r%i", async (revision) => {
    memoire.select.mockImplementationOnce(lecture("lecteur"));
    const entree = await envoyer();
    expect(entree.status).toBe(403);
    expect(entree.body).toMatchObject({ error: "forbidden", role: "lecteur" });
    expect(memoire.transaction).not.toHaveBeenCalled();
    tx.select = lecture("lecteur", revision);
    const apres = await envoyer();
    expect(apres.status).toBe(entree.status);
    expect(apres.body).toEqual(entree.body);
    sansProduction();
    verifierRelecture();
  });

  it("enregistre le dessin à la révision relue si l'écriture reste permise", async () => {
    tx.select = lecture("editeur");
    const reponse = await envoyer();
    expect(reponse.status).toBe(201);
    expect(reponse.body).toMatchObject({ modelRevision: 1, nativeHash: "empreinte" });
    verifierRelecture();
    expect(projectAccessRefusal).toHaveBeenCalledBefore(memoire.contexte);
    expect(memoire.contexte).toHaveBeenCalledExactlyOnceWith(tx, expect.objectContaining({ id: "p1", modelRevision: 1 }), expect.any(String));
    expect(memoire.ranger).toHaveBeenCalledExactlyOnceWith("drawing_exports", contenu, "application/octet-stream");
    expect(tx.insert).toHaveBeenCalledExactlyOnceWith(drawingExports);
    expect(valeurs).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      id: reponse.body.id, projectId: "p1", createdBy: "acteur", content: contenu, modelRevision: 1, nativeHash: "empreinte",
    }));
    expect(tx.update).toHaveBeenCalledExactlyOnceWith(projects);
  });

  it("refuse la révision périmée sans divulguer la révision courante", async () => {
    tx.select = lecture("editeur", 2);
    const reponse = await envoyer();
    expect(reponse.status).toBe(409);
    expect(reponse.body).toMatchObject({ error: "conflit", motif: "revision", revision: 1 });
    expect(reponse.body).not.toHaveProperty("revisionCourante");
    sansProduction();
    verifierRelecture();
  });
});

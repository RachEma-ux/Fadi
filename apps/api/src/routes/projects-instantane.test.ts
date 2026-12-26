import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FORBIDDEN_MESSAGE, loadProjectAccess, projectAccessRefusal, projectOr404, SUPPORT_NO_EXPORT } from "../lib/owned-project.js";
import { projectsRouter } from "./projects.js";

type Acces = "editeur" | "lecteur-autorise" | "lecteur" | "support" | "absent";

// Les routes, les décisions d'accès et la file des copies restent réelles. Seules les données changent
// entre l'admission et l'instantané de lecture. Relire le projet seul ne donne jamais son rôle.
const banc = vi.hoisted(() => {
  function connexion(modelRevision: number) {
    const project = { id: "p", name: modelRevision === 1 ? "Ancien" : "Renommé", exampleMode: null, modelRevision };
    const acces = vi.fn<() => Acces>(() => "editeur");
    const select = () => {
      let jointure: "projet" | "acces" | "support" = "projet";
      return {
        from() { return this; },
        where() { return this; },
        leftJoin() { jointure = "acces"; return this; },
        innerJoin() { jointure = "support"; return this; },
        async limit() {
          if (jointure === "projet") return [project];
          const droit = acces();
          if (jointure === "support") return droit === "support" ? [{ id: "accord" }] : [];
          if (droit === "absent") return [];
          const role = droit === "support" ? null : droit === "lecteur-autorise" ? "lecteur" : droit;
          return [{ project, role, canExport: droit === "lecteur-autorise" || role === "editeur" }];
        },
      };
    };
    return { select, acces };
  }
  const entree = connexion(1);
  const lecture = connexion(2);
  const ecriture = {};
  const transaction = vi.fn((action: (tx: object) => Promise<unknown>, options?: { accessMode?: string }) =>
    action(options?.accessMode === "read only" ? lecture : ecriture));
  const exporter = vi.fn(async (_tx: unknown, project: { name: string }, _date: string, _options: object) => ({ project }));
  const importer = vi.fn(async (_tx: unknown, _compte: string, archive: { project: { name: string } }) =>
    ({ project: { id: "copie", code: "C", name: archive.project.name }, warnings: [] }));
  return { entree, lecture, ecriture, transaction, exporter, importer, tracer: vi.fn(), contexte: vi.fn() };
});

vi.mock("../db/client.js", () => ({
  db: { select: banc.entree.select, transaction: banc.transaction },
  pool: { query: async () => ({ rows: [] }) }, // aucune position de terrain
}));
vi.mock("../lib/owned-project.js", async original => {
  const acces = await original<typeof import("../lib/owned-project.js")>();
  return {
    ...acces, projectOr404: vi.fn(acces.projectOr404), loadProjectAccess: vi.fn(acces.loadProjectAccess),
    projectAccessRefusal: vi.fn(acces.projectAccessRefusal),
  };
});
vi.mock("../lib/project-archive.js", () => ({ exportProjectArchive: banc.exporter, importProjectArchive: banc.importer }));
vi.mock("../lib/archive-signing-key.js", () => ({ currentSigningKey: vi.fn() }));
vi.mock("../lib/documents.js", () => ({ archiveHash: () => "empreinte", recordProducedDocument: banc.tracer }));
vi.mock("../lib/step-context.js", () => ({ loadStepContext: banc.contexte }));

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.user = {
    id: "u", email: "u@example.invalid", displayName: null, platformRole: "user", status: "active",
    mfaEnabled: false, mfaVerified: false, emailVerified: true, sessionId: "session",
  };
  next();
});
app.use("/projects", projectsRouter);

beforeEach(() => {
  vi.clearAllMocks();
  banc.entree.acces.mockReturnValue("editeur");
  banc.lecture.acces.mockReturnValue("editeur");
});

function verifierInstantane() {
  expect(banc.transaction).toHaveBeenNthCalledWith(1, expect.any(Function), { isolationLevel: "repeatable read", accessMode: "read only" });
  expect(vi.mocked(projectOr404).mock.calls.at(-1)?.[2]).toBe("export");
  expect(loadProjectAccess).toHaveBeenCalledExactlyOnceWith("p", "u", banc.lecture);
  expect(vi.mocked(projectAccessRefusal).mock.calls[0]?.slice(1)).toEqual(["u", "export"]);
  expect(banc.lecture.acces).toHaveBeenCalled();
}

describe.each(["archive", "copies"] as const)("export du projet dans l'instantané de /%s", route => {
  const appeler = () => route === "archive" ? request(app).get("/projects/p/archive") : request(app).post("/projects/p/copies").send({ name: "Variante" });

  it.each([
    ["lecteur", 403, { error: "forbidden", role: "lecteur", message: FORBIDDEN_MESSAGE.export }],
    ["support", 403, { ...SUPPORT_NO_EXPORT, role: "support" }],
    ["absent", 404, { error: "not_found" }],
  ] as const)("restitue le refus d'entrée si l'accès devient %s, sans produire ni créer", async (acces, statut, corps) => {
    banc.entree.acces.mockReturnValue(acces);
    const refuse = await appeler();
    expect([refuse.status, refuse.body]).toEqual([statut, corps]);
    expect(banc.transaction).not.toHaveBeenCalled();

    banc.entree.acces.mockReturnValue("editeur");
    banc.lecture.acces.mockReturnValue(acces);
    const relu = await appeler();
    expect([relu.status, relu.body]).toEqual([refuse.status, refuse.body]);
    expect(relu.headers["content-disposition"]).toBeUndefined();
    verifierInstantane();
    expect(banc.transaction).toHaveBeenCalledTimes(1);
    for (const action of [banc.exporter, banc.contexte, banc.tracer, banc.importer]) expect(action).not.toHaveBeenCalled();
  });
});

it.each([["editeur", true], ["lecteur-autorise", false]] as const)(
  "archive avec l'audience du rôle relu (%s), même après admission comme éditeur", async (acces, equipe) => {
    banc.lecture.acces.mockReturnValue(acces);
    const r = await request(app).get("/projects/p/archive");
    expect(r.status).toBe(200);
    expect(r.body.project.modelRevision).toBe(2);
    expect(banc.exporter).toHaveBeenCalledWith(banc.lecture, expect.objectContaining({ id: "p" }), expect.any(String), expect.objectContaining({ teamThreads: equipe }));
    verifierInstantane();
    expect(projectAccessRefusal).toHaveBeenCalledBefore(banc.exporter);
    expect(banc.contexte).toHaveBeenCalledWith(banc.lecture, expect.objectContaining({ modelRevision: 2 }));
    expect(banc.tracer).toHaveBeenCalledTimes(1);
    expect(banc.importer).not.toHaveBeenCalled();
  },
);

it.each([
  [{ name: "Variante" }, "Variante"],
  [{}, "Renommé — copie"],
] as const)("copie autorisée sans Studio : %o donne le nom %s", async (saisie, nom) => {
  banc.lecture.acces.mockReturnValue("lecteur-autorise");
  const r = await request(app).post("/projects/p/copies").send(saisie);
  expect(r.status).toBe(201);
  expect(r.body).toEqual({ id: "copie", code: "C", name: nom, warnings: [] });
  verifierInstantane();
  expect(banc.transaction).toHaveBeenCalledTimes(2);
  expect(projectAccessRefusal).toHaveBeenCalledBefore(banc.exporter);
  expect(banc.exporter).toHaveBeenCalledExactlyOnceWith(banc.lecture, expect.objectContaining({ id: "p", modelRevision: 2 }),
    expect.any(String), expect.objectContaining({ includeStudio: false }));
  expect(banc.importer).toHaveBeenCalledExactlyOnceWith(banc.ecriture, "u",
    expect.objectContaining({ project: expect.objectContaining({ name: nom }) }), expect.any(String));
  expect(banc.tracer).not.toHaveBeenCalled();
});

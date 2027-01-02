import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { entreesVarianteCanoniques } from "@parcours/domain-model";
import { sqlRatioVarianteConservee } from "../lib/studio05-variante-conservee.js";

// Pilote SQL simulé : la suite sur base (DB-3) est dans geodata.test.ts (Comparer, étape 2).
const pilote = vi.hoisted(() => ({ query: vi.fn(), calcul: vi.fn() }));
vi.mock("../db/client.js", () => ({
  pool: { query: pilote.query, connect: async () => ({ query: pilote.query, release: () => undefined }) },
}));
vi.mock("../middleware/require-auth.js", () => ({
  requireAuth: (req: express.Request, res: express.Response, next: express.NextFunction) =>
    req.user ? next() : void res.sendStatus(401),
}));
vi.mock("./geodata/ratio-spatial.js", () => ({ calculerRatioSpatial: vi.fn() }));
vi.mock("./geodata/ratio-variante.js", () => ({ calculerRatioVariante: pilote.calcul }));
vi.mock("./geodata/consultation.js", () => ({ coucheConsultable: vi.fn() }));
import { empreinteEntrees } from "./analyse-sites-resultats.js";
import { METHODES_ADMISES } from "../lib/studio05-autorite-variantes.js";
import { studio05MesuresVariantesRouter, studio05MethodesComparaisonRouter } from "./analyse-sites-mesures-variantes.js";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  const user = req.get("x-test-user");
  if (user) req.user = { id: user } as NonNullable<typeof req.user>;
  next();
});
app.use("/methodes-comparaison", studio05MethodesComparaisonRouter);
app.use(studio05MesuresVariantesRouter);

const entrees = {
  perimetre: { id: "p", revision: 2 }, variante: { id: "va", revision: 1 },
  couche: { id: "c1", version: "v1", empreinte: "c".repeat(64) },
};
const corps = { requeteId: "7f9c2b1e-3d4a-4b5c-8d6e-9f0a1b2c3d4e", entrees };
const cle = empreinteEntrees(entreesVarianteCanoniques(entrees));
const mesure = { etat: "mesure", numerateurM2: 66, denominateurM2: 96, nonClasseM2: 30, pourcentage: 68.75, precision: 0.03, couverture: 1 };
const configuration = (role = "zone-etude", geometrie = { id: "p", revision: "2" }) => ({ contexteSite: { perimetres: [{ role, geometrie }] } });

function base({ etude = { tete: 3, configuration: configuration() } as unknown, rejeu = [] as unknown[], insere = true, existant = [] as unknown[] } = {}) {
  pilote.query.mockImplementation(async (sql: string) => ({
    rows: sql.includes("FROM studio05_etudes e") ? (etude ? [etude] : [])
      : sql.includes("INSERT INTO studio05_resultats") ? (insere ? [{ id: "x" }] : [])
      : sql.includes("requete_id = $2") ? rejeu : sql.includes("empreinte_entrees = $3") ? existant : [],
  }));
}
const envoyer = (corpsEnvoye: unknown = corps, chemin = "/7/versions/3/mesures-variantes") =>
  request(app).post(chemin).set("x-test-user", "a").send(corpsEnvoye as object);
const ecritures = () => pilote.query.mock.calls.filter(([sql]) => String(sql).includes("INSERT INTO"));

beforeEach(() => {
  vi.resetAllMocks();
  pilote.calcul.mockResolvedValue({ statut: 200, mesure });
  base();
});

describe("POST /:id/versions/:revision/mesures-variantes", () => {
  it("refuse une valeur du client, un périmètre pris comme variante et un chemin invalide avant toute lecture", async () => {
    await envoyer({ ...corps, pourcentage: 99 }).expect(400);
    await envoyer({ ...corps, entrees: { ...entrees, variante: { id: "p", revision: 2 } } }).expect(400);
    await envoyer(corps, "/abc/versions/3/mesures-variantes").expect(404);
    await request(app).post("/7/versions/3/mesures-variantes").send(corps).expect(401);
    expect(pilote.query).not.toHaveBeenCalled();
  });

  it("écrit un résultat figé qui désigne la variante et le périmètre, sans représentation", async () => {
    const { body } = await envoyer().expect(201);
    expect(pilote.calcul).toHaveBeenCalledWith(expect.anything(), "a", {
      perimetre: entrees.perimetre, variante: entrees.variante, couche: { id: "c1", versionId: "v1", empreinte: entrees.couche.empreinte },
    }, undefined);
    expect(body).toEqual({ resultat: expect.objectContaining({ methode: { id: "emprise-couche-sur-variante", revision: "1" }, couverture: 1, empreinteEntrees: cle }) });
    expect(ecritures()).toHaveLength(1);
    expect(ecritures()[0]![1]!.slice(1, 13)).toEqual(["7", 3, corps.requeteId, "emprise-couche-sur-variante/1", "p", 2, "va", 1, "c1", "v1", entrees.couche.empreinte, cle]);
    expect(String(pilote.query.mock.calls[0]![0])).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ");
  });

  it("révision 2 : lit le contour gardé avec l'étude et s'enregistre à part ; sans contour, rien n'est mesuré", async () => {
    pilote.calcul.mockResolvedValue({ statut: 200, mesure, contourConserve: true });
    const { body } = await envoyer({ ...corps, methode: "2" }).expect(201);
    expect(body.resultat.limites.at(-1)).toBe("contour de la variante : révision 1, copie gardée avec l'étude");
    expect(pilote.calcul.mock.calls[0]![3]).toEqual({ sql: sqlRatioVarianteConservee, valeurs: ["7"] });
    expect(body.resultat).toMatchObject({ methode: { id: "emprise-couche-sur-variante", revision: "2" } });
    expect(body.resultat.empreinteEntrees).not.toBe(cle);
    expect(ecritures()[0]![1]![4]).toBe("emprise-couche-sur-variante/2");
    await envoyer({ ...corps, methode: "3" }).expect(400);
    pilote.calcul.mockResolvedValue({ statut: 409, motif: "Contour absent.", zoneId: "va", nonConservee: true });
    expect((await envoyer({ ...corps, methode: "2" }).expect(409)).body).toMatchObject({ error: "contour_non_conserve", message: "Contour absent." });
    expect(ecritures()).toHaveLength(1);
  });

  it("annonce les seules méthodes admises, à un compte connecté", async () => {
    const lire = () => request(app).get("/methodes-comparaison");
    await lire().expect(401);
    const { body } = await lire().set("x-test-user", "a").expect(200);
    expect(body).toEqual({ methodes: [...METHODES_ADMISES] });
  });

  it("n'accepte que la révision courante et sa zone d'étude", async () => {
    const refus = async (etude: unknown, code: string) => {
      base({ etude });
      expect((await envoyer().expect(409)).body.error).toBe(code);
    };
    await refus({ tete: 4, configuration: configuration() }, "revision_conflict");
    await refus({ tete: 3, configuration: configuration("comparaison") }, "zone_outside_study");
    await refus({ tete: 3, configuration: configuration("zone-etude", { id: "p", revision: "1" }) }, "zone_outside_study");
    await refus({ tete: 3, configuration: {} }, "zone_outside_study");
    base({ etude: null });
    await envoyer().expect(404);
    expect(pilote.calcul).not.toHaveBeenCalled();
    expect(ecritures()).toHaveLength(0);
  });

  it("rejoue la même requête, refuse la même requête sur d'autres entrées, et rend le résultat déjà mesuré", async () => {
    const ligne = { revision: 3, empreinte_entrees: cle, resultat: { format: "x" } };
    base({ rejeu: [ligne] });
    expect((await envoyer().expect(200)).body).toEqual({ resultat: { format: "x" } });
    expect((await envoyer({ ...corps, entrees: { ...entrees, variante: { id: "vb", revision: 1 } } }).expect(409)).body.error).toBe("request_conflict");
    expect(pilote.calcul).not.toHaveBeenCalled();
    base({ insere: false, existant: [ligne] });
    expect((await envoyer().expect(200)).body).toEqual({ resultat: { format: "x" } });
  });

  it.each([
    [{ statut: 404 }, 404, "not_found", undefined],
    [{ statut: 404, zoneId: "va" }, 404, "variante_indisponible", "Cette variante n’est plus disponible."],
    [{ statut: 409, motif: "m", zoneId: "va" }, 409, "revision_conflict", "La variante a changé depuis sa sélection."],
    [{ statut: 409, motif: "m", zoneId: "p" }, 409, "revision_conflict", "m"],
    [{ statut: 403, motif: "m" }, 403, "usage_refuse", "m"],
    [{ statut: 422, motif: "m" }, 422, "source_incompatible", "m"],
    [{ statut: 200, mesure: { etat: "indisponible", motif: "hors_perimetre" } }, 409, "variant_outside_study", "La variante sort de la zone d’étude."],
    [{ statut: 200, mesure: { etat: "indisponible", motif: "denominateur" } }, 409, "result_unavailable", "La mesure n’est pas disponible pour ces entrées."],
  ])("n'écrit rien et donne le motif : %j", async (calcul, statut, code, message) => {
    pilote.calcul.mockResolvedValue(calcul);
    const { body } = await envoyer().expect(statut);
    expect(body.error).toBe(code);
    if (message) expect(body.message).toBe(message);
    expect(ecritures()).toHaveLength(0);
  });
});

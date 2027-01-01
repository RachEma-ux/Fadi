import express from "express";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { cleCalculScenario, FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique } from "@parcours/domain-model";
import { studio06PublicationsRouter } from "./analyse-economique-publications.js";

// ECO-L08c, P3 : liste HTTP réelle, session et réponses SQL en mémoire.
const query = vi.hoisted(() => vi.fn());
vi.mock("../db/client.js", () => ({ pool: { query } }));
const app = express().use((req, _res, next) => {
  Object.assign(req, { user: { id: "proprietaire" } });
  next();
}).use(studio06PublicationsRouter);

const ancienne: EtudeEconomique = {
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux programmes", responsable: "recette", perimetre: "Test",
  usage: null, rattachement: { type: "autonome" }, sources: [],
  conventions: { devise: null, dateReference: null, taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null },
  scenarios: ["A", "B"].map((id) => ({ id, nom: id, revision: 1, programme: null, postes: [], hypotheses: [] })),
};
const tete = { ...ancienne, scenarios: [{ ...ancienne.scenarios[0]!, revision: 2 }] };
const a = { scenario: "A", cle: cleCalculScenario(ancienne, "A") };
const b = { scenario: "B", cle: cleCalculScenario(ancienne, "B") };
const actuelle = { scenario: "A", cle: cleCalculScenario(tete, "A") };

it.each([
  { cas: "entrée nulle", cles: [null] },
  { cas: "objet vide", cles: [{}] },
  { cas: "clé absente", cles: [{ scenario: "A" }] },
  { cas: "clé non textuelle", cles: [{ scenario: "A", cle: 1 }] },
  { cas: "clé vide", cles: [{ scenario: "A", cle: " " }] },
  { cas: "clé tronquée", cles: [{ scenario: "A", cle: "{" }] },
  { cas: "entrées de calcul absentes", cles: [{ scenario: "A", cle: "{}" }] },
  { cas: "clé non canonique", cles: [{ scenario: "A", cle: " " + a.cle }] },
  { cas: "clé de B attribuée à A", cles: [{ scenario: "A", cle: b.cle }] },
  { cas: "scénario étranger à la sélection", cles: [b] },
  { cas: "dernière clé illisible", cles: [a, {}], scenarios: ["A", "B"] },
  { cas: "ordre inversé", cles: [b, a], scenarios: ["A", "B"] },
  { cas: "doublon", cles: [a, a], scenarios: ["A", "A"] },
])("GET publications : seule la situation de la ligne illisible est non évaluée ($cas)", async ({ cles, scenarios = ["A"] }) => {
  const ligne = (id: string, revision: number, scenarios: string[]) => ({
    id, revision, scenarios, empreinte: id.padStart(64, "0"), publie_le: "2026-12-21T00:00:00Z",
  });
  const recente = ligne("3", 2, ["A"]);
  const illisible = ligne("2", 1, scenarios);
  const historique = ligne("1", 1, ["A", "B"]);
  query.mockReset()
    .mockResolvedValueOnce({ rows: [{ projet_id: null }] })
    .mockResolvedValueOnce({ rows: [
      { ...recente, cles: [actuelle] }, { ...illisible, cles }, { ...historique, cles: [a, b] },
    ] })
    .mockResolvedValueOnce({ rows: [{ revision: 2, document: tete }] })
    // Seule la ligne illisible est relue, pour dire si elle s'ouvre.
    .mockResolvedValueOnce({ rows: [] });

  const { body } = await request(app).get("/1/publications").expect(200);
  const attendue = ({ publie_le, ...p }: ReturnType<typeof ligne>, situation: unknown) => ({ ...p, publieLe: publie_le, situation, refus: null });
  expect(body).toEqual({ publications: [
    attendue(recente, { etat: "a-jour" }),
    attendue(illisible, { etat: "non-evaluee", motif: "publication-illisible" }),
    attendue(historique, { etat: "revision-posterieure", scenariosModifies: ["A"], scenariosRetires: ["B"] }),
  ] });
  expect(query).toHaveBeenCalledTimes(4);
});

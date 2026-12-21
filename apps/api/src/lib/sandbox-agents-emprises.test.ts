import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, empreintePlanche, modeleVide, v3 } from "@parcours/sandbox-planche-model";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: { query } }));
import { gestionnairesMcpPlanche } from "./sandbox-agents.js";
const modele = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
const date = new Date("2026-12-20T12:00:00Z");
const fiche = { id: "a4", nom: "Plan A", version: 4, modifie_le: date, modele };
const a = gestionnairesMcpPlanche({ proprietaireId: "A", jetonId: "ja", portee: "a4" });

beforeEach(() => query.mockReset());
describe("A15.1 · emprises de la version enregistrée", () => {
  it("calcule sur la version enregistrée, rend version et empreinte, n'écrit que le journal", async () => {
    query.mockResolvedValueOnce({ rows: [fiche] }).mockResolvedValueOnce({ rows: [] });
    const r = await a.appelerOutil("planche_emprises", { plancheId: "a4", objets: ["absent"] });
    expect(r).toEqual({ erreur: false, contenu: { id: "a4", nom: "Plan A", version: 4, modifieLe: date.toISOString(),
      source: "version_enregistree", empreinte: empreintePlanche(modele), unite: "m", coordonnees: "locales_planche", etat: "evalue",
      dessin: { min: v3(0, 0, 0), max: v3(4, 3, 0), dimensions: { x: 4, y: 3, z: 0 } },
      objets: [{ id: "absent", etat: "introuvable" }], objetsOmis: 0 } });
    expect(r.contenu).not.toHaveProperty("modele");
    expect(query.mock.calls).toHaveLength(2);
    expect(query.mock.calls[0]?.[0]).toMatch(/^SELECT .*proprietaire_id = \$1 AND id = \$2$/);
    expect(query.mock.calls[0]?.[1]).toEqual(["A", "a4"]);
    expect(query.mock.calls[1]?.[0]).toMatch(/^INSERT INTO sandbox_agents_journal/);
    expect(query.mock.calls[1]?.[1]?.slice(1)).toEqual(["A", "ja", "agent", "outil.appeler", "planche_emprises", "a4"]);
  });
  it("modèle illisible : non évalué, aucune emprise", async () => {
    query.mockResolvedValueOnce({ rows: [{ ...fiche, modele: {} }] }).mockResolvedValueOnce({ rows: [] });
    const r = await a.appelerOutil("planche_emprises", { plancheId: "a4" });
    expect(r).toMatchObject({ erreur: false, contenu: { version: 4, etat: "non_evalue", motif: "modele_non_lisible" } });
    expect(r.contenu).not.toHaveProperty("dessin");
  });
  it("hors portée : refus, journal anonyme sans lire de Planche", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    expect(await a.appelerOutil("planche_emprises", { plancheId: "b1" })).toMatchObject({ erreur: true, contenu: { error: "not_found" } });
    expect(query.mock.calls).toHaveLength(1);
    expect(query.mock.calls[0]?.[0]).toMatch(/^INSERT INTO sandbox_agents_journal/);
    expect(query.mock.calls[0]?.[1]?.at(-1)).toBeNull();
  });
});

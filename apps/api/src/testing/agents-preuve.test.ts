/**
 * Preuve des parties d'une proposition d'agent (F23, relecture E-27) : une seule fois, hors du fil des requêtes. Aucune
 * base : les réponses SQL sont simulées, le dessin et le travailleur sont les vrais.
 */
import { monitorEventLoopDelay } from "node:perf_hooks";
import { describe, expect, it, vi } from "vitest";

const { requetes, simulations, etat } = vi.hoisted(() => ({ requetes: [] as string[], simulations: { nombre: 0 }, etat: { modele: "", version: 1 } }));
vi.mock("../db/client.js", () => ({ pool: { query: async (sql: string) => {
  requetes.push(sql);
  if (sql.includes("sandbox_agents_fractionnements")) return { rows: [] };
  if (sql.includes("modele::text")) return { rows: [{ modele: etat.modele }] };
  if (sql.includes("sandbox_planches")) return { rows: [{ version: etat.version, incarnation: "i", nom_jeton: "Essai", ...(sql.includes("p.modele") ? { modele: JSON.parse(etat.modele) } : {}) }] };
  return { rows: [], rowCount: 1 };
} } }));
vi.mock("@parcours/sandbox-planche-model", async (original) => {
  const m = await original<typeof import("@parcours/sandbox-planche-model")>();
  return { ...m, simulerPropositionAgent: (...a: Parameters<typeof m.simulerPropositionAgent>) => { simulations.nombre++; return m.simulerPropositionAgent(...a); } };
});
const { ajouterRectangle, lireDemandeProposition, modeleVide, v3 } = await import("@parcours/sandbox-planche-model");
const { gestionnairesMcpPlanche, listerPropositionsAgent } = await import("../lib/sandbox-agents.js");
const { prouverIsole } = await import("../lib/agents-preuve/preuve-isolee.js");

function dessin(faces: number, deplacements: number) {
  let m = modeleVide();
  for (let i = 0; i < faces; i++) m = ajouterRectangle(m, v3((i % 40) * 10, Math.floor(i / 40) * 10, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
  const ids = Object.keys(m.racine.faces).slice(0, deplacements);
  const lot = { versionBase: 1, demande: "Déplacer", portee: { genre: "selection", ids: [...ids, ...Object.keys(m.racine.aretes).slice(0, 4 * deplacements)] },
    proposition: { contrat: "planche-actions/1", nom: "Essai", actions: ids.map((id) => ({ action: "deplacer", params: { elements: [id], vecteur: [0, 0, 1] } })) } };
  return { modele: JSON.stringify(m), lot, demande: lireDemandeProposition(lot)! };
}

describe("Preuve des parties d'une proposition d'agent", () => {
  it("prouve une fois au dépôt ; relire la liste ne simule rien et ne lit pas le dessin", async () => {
    const { modele, lot } = dessin(3, 3);
    etat.modele = modele;
    const agent = gestionnairesMcpPlanche({ proprietaireId: "c", jetonId: "j", portee: null });
    expect((await agent.appelerOutil("planche_proposer", { plancheId: "p", lot })).contenu).toMatchObject({ etat: "attente" });
    await vi.waitFor(async () => expect((await listerPropositionsAgent("c", "p"))[0]).toMatchObject({ preuve: "separable" }), { timeout: 30_000, interval: 50 });
    simulations.nombre = 0;
    requetes.length = 0;
    for (let i = 0; i < 2; i++) expect((await listerPropositionsAgent("c", "p"))[0]).toMatchObject({ perimee: false, ensembles: [{ indice: 0 }, { indice: 1 }, { indice: 2 }] });
    expect(simulations.nombre).toBe(0);
    expect(requetes.filter((q) => /\bmodele\b/.test(q))).toEqual([]);
    etat.version = 2;
    const [perimee] = await listerPropositionsAgent("c", "p");
    expect(perimee).toMatchObject({ perimee: true });
    expect(perimee).not.toHaveProperty("ensembles");
  }, 60_000);

  it("laisse répondre l'API pendant une preuve longue, et l'arrête à son échéance", async () => {
    const { modele, demande } = dessin(120, 7);
    // Travailleur déjà lancé : la mesure ne porte que sur la preuve.
    await prouverIsole("a", async () => dessin(2, 2));
    const attente = monitorEventLoopDelay({ resolution: 5 });
    const debut = performance.now();
    attente.enable();
    const preuve = await prouverIsole("a", async () => ({ modele, demande }), 1_500);
    attente.disable();
    expect(preuve).toEqual({ etat: "trop-longue" });
    expect(performance.now() - debut).toBeGreaterThan(1_000);
    expect(attente.max / 1e6).toBeLessThan(500);
  }, 60_000);

  it("sert les comptes à tour de rôle", async () => {
    const petit = dessin(2, 2), ordre: string[] = [];
    const demander = (compte: string) => prouverIsole(compte, async () => { ordre.push(compte); return petit; });
    await Promise.all([demander("a"), demander("a"), demander("a"), demander("b")]);
    expect(ordre).toEqual(["a", "a", "b", "a"]);
  }, 60_000);
});

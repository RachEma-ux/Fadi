import { describe, expect, it } from "vitest";
import { adresseServeurAgents, commandeRelaisLocal } from "./agents-client";
import { dateAgent, ligneJournalAgent, usageAgent } from "./panneau-agents";

const evenement = (x: Partial<Parameters<typeof ligneJournalAgent>[0]>) => ({ id: "e", nomJeton: "Assistant portable", acteur: "agent" as const, action: "outil.appeler" as const, outil: "planche_lire", plancheId: "maison", nomPlanche: "Maison Morel", le: new Date(2026, 10, 29, 18, 52).toISOString(), ...x });

describe("Boîte « Agents » de la Planche (F23, lot 1)", () => {
  it("adresse du serveur et commande du relais local, depuis l'origine de la page", () => {
    expect(adresseServeurAgents("https://fadi.example/")).toBe("https://fadi.example/mcp/planche");
    expect(commandeRelaisLocal("https://fadi.example")).toBe("FADI_MCP_URL=https://fadi.example/mcp/planche FADI_MCP_JETON=fadi_pl_… node apps/api/scripts/studio-mcp-stdio.mjs");
  });

  it("dates et dernier usage comme sur la maquette", () => {
    expect(dateAgent(new Date(2026, 11, 15, 10, 0).toISOString())).toBe("15.12.2026");
    const maintenant = new Date(2026, 10, 29, 20, 0);
    expect(usageAgent(new Date(2026, 10, 29, 18, 52).toISOString(), maintenant)).toBe("aujourd’hui 18 h 52");
    expect(usageAgent(new Date(2026, 10, 27, 9, 5).toISOString(), maintenant)).toBe("27.11.2026");
    expect(usageAgent(null, maintenant)).toBe("jamais");
  });

  it("une ligne du journal par lecture de l'agent", () => {
    expect(ligneJournalAgent(evenement({}))).toBe("18 h 52 · Assistant portable : a lu la Planche Maison Morel");
    expect(ligneJournalAgent(evenement({ outil: "planche_lister", nomPlanche: null }))).toBe("18 h 52 · Assistant portable : a listé vos Planches");
    expect(ligneJournalAgent(evenement({ nomJeton: null, nomPlanche: null }))).toBe("18 h 52 · a lu la Planche maison");
    expect(ligneJournalAgent(evenement({ plancheId: null, nomPlanche: null }))).toBe("18 h 52 · Assistant portable : a demandé une Planche hors de sa portée ou absente du serveur");
  });
});

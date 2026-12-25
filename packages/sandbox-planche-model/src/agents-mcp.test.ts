import { describe, expect, it } from "vitest";
import {
  JOURS_JETON_AGENT, OUTILS_MCP_PLANCHE, PREFIXE_JETON_AGENT_PLANCHE, SERVEUR_MCP_PLANCHE, VERSIONS_PROTOCOLE_MCP_PLANCHE,
  argumentsMcpPlancheInvalides, dansPorteeJeton, traiterMessageMcpPlanche, type GestionnairesMcpPlanche,
} from "./agents-mcp.js";

const appels: { nom: string; args: unknown }[] = [];
const g: GestionnairesMcpPlanche = {
  appelerOutil: async (nom, args) => {
    appels.push({ nom, args });
    return { contenu: { ok: nom }, erreur: false };
  },
};
const req = (method: string, params?: unknown, id: string | number = 1) => ({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });

describe("Agents de la Planche — serveur MCP (partie pure)", () => {
  it("n'expose que des outils de lecture et la proposition sans écriture, avec schémas stricts", () => {
    expect(OUTILS_MCP_PLANCHE.map((o) => o.name)).toEqual(["planche_lister", "planche_lire", "planche_quantites", "planche_emprises", "planche_selection", "planche_capture", "planche_catalogue", "planche_proposer", "planche_proposition_etat", "planche_apercu_proposition", "planche_proposer_script", "planche_presentation_lire", "planche_presentation_proposer"]);
    for (const o of OUTILS_MCP_PLANCHE) {
      expect(o.annotations).toEqual({ readOnlyHint: !["planche_proposer","planche_proposer_script","planche_presentation_proposer"].includes(o.name), destructiveHint: ["planche_proposer","planche_proposer_script","planche_presentation_proposer"].includes(o.name), idempotentHint: !["planche_selection", "planche_capture", "planche_proposer", "planche_proposer_script", "planche_presentation_proposer"].includes(o.name), openWorldHint: false });
      expect(o.inputSchema["additionalProperties"]).toBe(false);
    }
    expect(PREFIXE_JETON_AGENT_PLANCHE).toBe("fadi_pl_");
    expect(JOURS_JETON_AGENT).toEqual({ defaut: 30, min: 1, max: 90 });
  });

  it("initialize : version demandée si connue, sinon la plus récente ; nom du serveur", async () => {
    const r = await traiterMessageMcpPlanche(req("initialize", { protocolVersion: "2025-03-26" }), g);
    expect(r).toMatchObject({ id: 1, result: { protocolVersion: "2025-03-26", serverInfo: SERVEUR_MCP_PLANCHE } });
    const s = await traiterMessageMcpPlanche(req("initialize", { protocolVersion: "1999-01-01" }), g);
    expect(s).toMatchObject({ result: { protocolVersion: VERSIONS_PROTOCOLE_MCP_PLANCHE[0] } });
    expect(await traiterMessageMcpPlanche(req("ping"), g)).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });

  it("tools/list puis tools/call : l'appel valide passe au gestionnaire, le résultat est rendu en texte et structuré", async () => {
    const l = await traiterMessageMcpPlanche(req("tools/list"), g);
    expect(l && "result" in l && (l.result as { tools: { name: string }[] }).tools.map((t) => t.name)).toEqual(["planche_lister", "planche_lire", "planche_quantites", "planche_emprises", "planche_selection", "planche_capture", "planche_catalogue", "planche_proposer", "planche_proposition_etat", "planche_apercu_proposition", "planche_proposer_script", "planche_presentation_lire", "planche_presentation_proposer"]);
    appels.length = 0;
    const r = await traiterMessageMcpPlanche(req("tools/call", { name: "planche_lire", arguments: { plancheId: "brouillon" } }, "a"), g);
    expect(appels).toEqual([{ nom: "planche_lire", args: { plancheId: "brouillon" } }]);
    expect(r).toEqual({ jsonrpc: "2.0", id: "a", result: { content: [{ type: "text", text: JSON.stringify({ ok: "planche_lire" }) }], structuredContent: { ok: "planche_lire" }, isError: false } });
  });

  it("A15.1 emprises : lecture seule, liste d'objets bornée et contrôlée avant le gestionnaire", async () => {
    const o = OUTILS_MCP_PLANCHE.find((x) => x.name === "planche_emprises")!;
    expect(o.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    expect(argumentsMcpPlancheInvalides(o, { plancheId: "a4" })).toBeNull();
    expect(argumentsMcpPlancheInvalides(o, { plancheId: "a4", objets: ["o1", "o2"] })).toBeNull();
    // Même motif que studio_emprises : ^[A-Za-z0-9._:-]+$.
    expect(argumentsMcpPlancheInvalides(o, { plancheId: "a4", objets: ["o1", "d12", "a.b_c:d-e"] })).toBeNull();
    expect((o.inputSchema as { properties: { objets: { items: { pattern: string } } } }).properties.objets.items.pattern).toBe("^[A-Za-z0-9._:-]+$");
    for (const objets of [[], "o1", [1], [""], ["x".repeat(65)], ["o 1"], ["o1", "o/2"], ["o1\n"], Array.from({ length: 201 }, (_, i) => "o" + i)])
      expect(argumentsMcpPlancheInvalides(o, { plancheId: "a4", objets })).toMatch(/^objets : /);
    expect(argumentsMcpPlancheInvalides(o, { plancheId: "a4", rayon: 2 })).toBe("arguments inconnus : rayon");
    appels.length = 0;
    const r = await traiterMessageMcpPlanche(req("tools/call", { name: "planche_emprises", arguments: { plancheId: "a4", objets: [3] } }), g);
    expect(r).toMatchObject({ error: { code: -32602 } });
    expect(appels).toEqual([]);
  });

  it("quantités : outil en lecture seule, arguments stricts et résultat structuré du même gestionnaire", async () => {
    const nom = "planche_quantites";
    expect(OUTILS_MCP_PLANCHE.find((o) => o.name === nom)?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    appels.length = 0;
    await traiterMessageMcpPlanche(req("tools/call", { name: nom, arguments: { plancheId: "A4", unite: "km" } }), g);
    expect(appels).toEqual([]);
    expect(await traiterMessageMcpPlanche(req("tools/call", { name: nom, arguments: { plancheId: "A4" } }), g)).toMatchObject({ result: { structuredContent: { ok: nom }, isError: false } });
    expect(appels).toEqual([{ nom, args: { plancheId: "A4" } }]);
  });

  it.each([
    ["outil inconnu", { name: "planche_ecrire", arguments: {} }, -32602],
    ["argument inconnu", { name: "planche_lister", arguments: { tout: true } }, -32602],
    ["argument manquant", { name: "planche_lire", arguments: {} }, -32602],
    ["identifiant mal formé", { name: "planche_lire", arguments: { plancheId: "../autre" } }, -32602],
    ["arguments non objet", { name: "planche_lire", arguments: [] }, -32602],
  ])("refuse sans appeler le gestionnaire : %s", async (_cas, params, code) => {
    appels.length = 0;
    const r = await traiterMessageMcpPlanche(req("tools/call", params), g);
    expect(r && "error" in r && r.error.code).toBe(code);
    expect(appels).toEqual([]);
  });

  it("méthode inconnue, requête mal formée, notification", async () => {
    expect(await traiterMessageMcpPlanche(req("resources/list"), g)).toMatchObject({ error: { code: -32601 } });
    expect(await traiterMessageMcpPlanche([], g)).toMatchObject({ id: null, error: { code: -32600 } });
    expect(await traiterMessageMcpPlanche({ jsonrpc: "1.0", id: 1, method: "ping" }, g)).toMatchObject({ error: { code: -32600 } });
    expect(await traiterMessageMcpPlanche({ jsonrpc: "2.0", method: "notifications/initialized" }, g)).toBeNull();
  });

  it("portée : une Planche, ou toutes ; contrôle des arguments réutilisable", () => {
    expect(dansPorteeJeton(null, "a")).toBe(true);
    expect(dansPorteeJeton("a", "a")).toBe(true);
    expect(dansPorteeJeton("a", "b")).toBe(false);
    expect(argumentsMcpPlancheInvalides(OUTILS_MCP_PLANCHE[1]!, { plancheId: "x".repeat(65) })).toBe("plancheId : identifiant attendu");
    expect(argumentsMcpPlancheInvalides(OUTILS_MCP_PLANCHE[1]!, { plancheId: "Maison_1" })).toBeNull();
  });
});

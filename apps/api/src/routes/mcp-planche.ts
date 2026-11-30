/**
 * Serveur MCP de la Planche (famille F23, lot 1), transport HTTP « Streamable HTTP » en mode réponse JSON
 * (`POST /mcp/planche` ; partie pure : `packages/sandbox-planche-model/src/agents-mcp.ts`, gestionnaires :
 * `lib/sandbox-agents.ts`). Même forme que le serveur de Studio (`routes/mcp-studio.ts`) :
 *  - authentification par **jeton d'agent de la Planche** seulement (`Authorization: Bearer fadi_pl_…`) ; un cookie de
 *    session est ignoré ;
 *  - un en-tête `Origin` étranger est refusé (protection contre le rebinding DNS, exigée par la spécification MCP) ;
 *  - `GET` et `DELETE` : 405 (aucun flux serveur, aucune session MCP à fermer).
 * Le transport stdio est le relais commun `apps/api/scripts/studio-mcp-stdio.mjs`, pointé sur cette route.
 */
import express, { Router, type Request, type Response } from "express";
import { traiterMessageMcpPlanche } from "@parcours/sandbox-planche-model";
import { gestionnairesMcpPlanche, resoudreJetonAgentPlanche } from "../lib/sandbox-agents.js";

export function plancheMcpRouter(origines: readonly string[]): Router {
  const admises = new Set(origines.map((o) => o.trim().replace(/\/$/, "")).filter(Boolean));
  const r = Router();
  r.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  r.use(express.json({ limit: "64kb" }));
  const nonAdmis = (_req: Request, res: Response) => { res.setHeader("Allow", "POST"); res.status(405).json({ error: "method_not_allowed" }); };
  r.get("/", nonAdmis);
  r.delete("/", nonAdmis);
  r.post("/", async (req, res, next) => {
    try {
      const origine = req.get("origin");
      if (origine && !admises.has(origine) && origine !== `${req.protocol}://${req.get("host")}`) { res.status(403).json({ error: "origin_refused" }); return; }
      const ctx = await resoudreJetonAgentPlanche(req.get("authorization"));
      if (!ctx) { res.setHeader("WWW-Authenticate", 'Bearer realm="fadi-planche-mcp"'); res.status(401).json({ error: "agent_token_required" }); return; }
      const g = gestionnairesMcpPlanche(ctx);
      const corps: unknown = req.body;
      if (Array.isArray(corps)) {
        const reponses = (await Promise.all(corps.slice(0, 50).map((m) => traiterMessageMcpPlanche(m, g)))).filter((x) => x !== null);
        if (reponses.length === 0) { res.status(202).end(); return; }
        res.json(reponses);
        return;
      }
      const reponse = await traiterMessageMcpPlanche(corps, g);
      if (reponse === null) { res.status(202).end(); return; }
      res.json(reponse);
    } catch (err) { next(err); }
  });
  return r;
}

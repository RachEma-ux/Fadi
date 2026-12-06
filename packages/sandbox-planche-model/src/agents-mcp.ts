/**
 * Agents de la Planche, lot 1 (famille F23 « IA et assistants », point 44 validé par le maître d'ouvrage le
 * 29 novembre 2026) : partie pure du **serveur d'agents** de la Planche par le protocole MCP (Model Context Protocol,
 * JSON-RPC 2.0) — outils exposés, schémas d'entrée, contrôle des arguments et traitement d'un message (`initialize`,
 * `ping`, `tools/list`, `tools/call`, notifications), les gestionnaires étant injectés par le serveur. Même forme que
 * l'adaptateur de Studio (`atelier-model/src/studio/agents/mcp.ts`).
 *
 * Règles :
 *  - l'agent est l'assistant **de la personne**, branché par un jeton qu'elle a créé ; il lit la version de la Planche
 *    **enregistrée sur le serveur**, jamais la copie du navigateur ;
 *  - le jeton a une **portée** : une Planche, ou toutes les Planches du compte ; une Planche hors de la portée est
 *    introuvable pour l'agent ;
 *  - au lot 1, l'agent **lit seulement** (lister, lire) ; les propositions viennent au lot 3, par le catalogue fermé
 *    du lot 0 (`agents-planche.ts`) ; aucun outil n'écrit ;
 *  - aucun appel par mouvement du pointeur : chaque appel est un acte explicite de l'agent.
 * Pur : ni réseau, ni base, ni horloge.
 */
import { IDENTIFIANT_PLANCHE } from "./enregistrement-serveur.js";

/** Préfixe des jetons d'agent de la Planche (maquette 1b) ; seule l'empreinte est gardée par le serveur. */
export const PREFIXE_JETON_AGENT_PLANCHE = "fadi_pl_";
/** Validité d'un jeton en jours : 30 par défaut, de 1 à 90 (point 44). */
export const JOURS_JETON_AGENT = Object.freeze({ defaut: 30, min: 1, max: 90 });
export const MAX_NOM_JETON_AGENT = 80;

export const VERSIONS_PROTOCOLE_MCP_PLANCHE = Object.freeze(["2025-06-18", "2025-03-26", "2024-11-05"] as const);
export const SERVEUR_MCP_PLANCHE = Object.freeze({ name: "fadi-planche", title: "Planche Fadi", version: "1.0.0" });
/** Chemin de la route MCP de la Planche sur le serveur de Fadi. */
export const CHEMIN_MCP_PLANCHE = "/mcp/planche";

export type NomOutilMcpPlanche = "planche_lister" | "planche_lire" | "planche_quantites" | "planche_selection" | "planche_capture";

export interface OutilMcpPlanche {
  readonly name: NomOutilMcpPlanche;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly annotations: { readonly readOnlyHint: boolean; readonly destructiveHint: boolean; readonly idempotentHint: boolean; readonly openWorldHint: false };
}

const identifiantPlanche = { type: "string", minLength: 1, maxLength: 64, pattern: IDENTIFIANT_PLANCHE.source } as const;
const lecture = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export const OUTILS_MCP_PLANCHE: readonly OutilMcpPlanche[] = Object.freeze([
  {
    name: "planche_lister",
    title: "Lister les Planches",
    description: "Planches enregistrées sur le serveur dans la portée du jeton (identifiant, nom, version, date de modification), sans le dessin.",
    inputSchema: { type: "object", additionalProperties: false, properties: {}, required: [] },
    annotations: lecture,
  },
  {
    name: "planche_lire",
    title: "Lire une Planche",
    description: "Version enregistrée sur le serveur d'une Planche de la portée : nom, version, date et dessin (faces, arêtes, objets, en mètres). Ce que la personne n'a pas encore enregistré n'y est pas.",
    inputSchema: { type: "object", additionalProperties: false, properties: { plancheId: identifiantPlanche }, required: ["plancheId"] },
    annotations: lecture,
  },
  {
    name: "planche_quantites",
    title: "Lire les quantités d’une Planche",
    description: "Métrés natifs de la version enregistrée, dans la portée du jeton : longueurs, surfaces et volumes. Une quantité non évaluée est nulle au sens JSON, jamais remplacée par zéro.",
    inputSchema: { type: "object", additionalProperties: false, properties: { plancheId: identifiantPlanche }, required: ["plancheId"] },
    annotations: lecture,
  },
  ...(["selection", "capture"] as const).map((genre): OutilMcpPlanche => ({
    name: genre === "selection" ? "planche_selection" : "planche_capture",
    title: genre === "selection" ? "Demander la sélection courante" : "Demander une capture de la vue courante",
    description: "Lecture ponctuelle soumise à l’accord de la personne dans la boîte Agents de cette Planche. Sans demandeId, demande la lecture ; avec l’identifiant rendu, lit le résultat une seule fois.",
    inputSchema: { type: "object", additionalProperties: false, properties: { plancheId: identifiantPlanche,
      demandeId: { type: "string", maxLength: 36, pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$" } }, required:["plancheId"] },
    annotations: { ...lecture, idempotentHint:false },
  })),
] as OutilMcpPlanche[]);

/** Liste `tools/list` (champs MCP). */
export function listeOutilsMcpPlanche(): OutilMcpPlanche[] {
  return OUTILS_MCP_PLANCHE.map((o) => ({ ...o }));
}

/** Contrôle des arguments contre le schéma de l'outil (objet strict, clés requises, identifiants) ; message ou null. */
export function argumentsMcpPlancheInvalides(outil: OutilMcpPlanche, args: unknown): string | null {
  if (!args || typeof args !== "object" || Array.isArray(args)) return "arguments : objet attendu";
  const s = outil.inputSchema as { properties: Record<string, { type?: string; pattern?: string; maxLength?: number }>; required: string[] };
  const a = args as Record<string, unknown>;
  const inconnus = Object.keys(a).filter((k) => !(k in s.properties));
  if (inconnus.length) return `arguments inconnus : ${inconnus.join(", ")}`;
  const manquants = s.required.filter((k) => !(k in a));
  if (manquants.length) return `arguments manquants : ${manquants.join(", ")}`;
  for (const [k, p] of Object.entries(s.properties)) {
    if (!(k in a) || p.type !== "string") continue;
    const v = a[k];
    if (typeof v !== "string" || v.length < 1 || v.length > (p.maxLength ?? 128) || !new RegExp(p.pattern ?? ".").test(v)) return `${k} : identifiant attendu`;
  }
  return null;
}

/** Portée d'un jeton : une Planche (son identifiant) ou toutes les Planches du compte (`null`). */
export type PorteeJetonAgent = string | null;
/** Une Planche est-elle dans la portée du jeton ? */
export const dansPorteeJeton = (portee: PorteeJetonAgent, plancheId: string): boolean => portee === null || portee === plancheId;

export interface ResultatOutilMcpPlanche {
  readonly contenu: unknown;
  readonly erreur: boolean;
  readonly imagePng?: string;
}
export interface GestionnairesMcpPlanche {
  appelerOutil: (nom: NomOutilMcpPlanche, args: Readonly<Record<string, unknown>>) => Promise<ResultatOutilMcpPlanche>;
}

type IdJsonRpc = string | number | null;
const reponse = (id: IdJsonRpc, result: unknown) => ({ jsonrpc: "2.0" as const, id, result });
const erreur = (id: IdJsonRpc, code: number, message: string) => ({ jsonrpc: "2.0" as const, id, error: { code, message } });
export type ReponseMcpPlanche = ReturnType<typeof reponse> | ReturnType<typeof erreur>;

const INSTRUCTIONS =
  "Planche Fadi : planche_lister donne les Planches de votre portée, planche_lire la version enregistrée sur le serveur d’une Planche. planche_quantites donne ses métrés. Vous lisez seulement : rien n’est écrit dans la Planche par ce serveur.";

/** Un message JSON-RPC 2.0 ; `null` pour une notification (aucune réponse). */
export async function traiterMessageMcpPlanche(message: unknown, g: GestionnairesMcpPlanche): Promise<ReponseMcpPlanche | null> {
  if (!message || typeof message !== "object" || Array.isArray(message)) return erreur(null, -32600, "Requête JSON-RPC invalide");
  const m = message as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  const id: IdJsonRpc = typeof m.id === "string" || typeof m.id === "number" ? m.id : null;
  const notification = !("id" in m);
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string" || (!notification && id === null)) return notification ? null : erreur(id, -32600, "Requête JSON-RPC invalide");
  if (notification) return null;
  const params = (m.params && typeof m.params === "object" && !Array.isArray(m.params) ? m.params : {}) as Record<string, unknown>;
  switch (m.method) {
    case "initialize": {
      const demandee = params["protocolVersion"];
      const version = (VERSIONS_PROTOCOLE_MCP_PLANCHE as readonly unknown[]).includes(demandee) ? demandee : VERSIONS_PROTOCOLE_MCP_PLANCHE[0];
      return reponse(id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVEUR_MCP_PLANCHE, instructions: INSTRUCTIONS });
    }
    case "ping":
      return reponse(id, {});
    case "tools/list":
      return reponse(id, { tools: listeOutilsMcpPlanche() });
    case "tools/call": {
      const nom = params["name"];
      const outil = OUTILS_MCP_PLANCHE.find((o) => o.name === nom);
      if (!outil) return erreur(id, -32602, `Outil inconnu : ${String(nom)}`);
      const args = params["arguments"] ?? {};
      const invalide = argumentsMcpPlancheInvalides(outil, args);
      if (invalide) return erreur(id, -32602, invalide);
      const r = await g.appelerOutil(outil.name, args as Record<string, unknown>);
      return reponse(id, { content: [{ type: "text", text: JSON.stringify(r.contenu) }, ...(r.imagePng===undefined?[]:[{type:"image",data:r.imagePng,mimeType:"image/png"}])], structuredContent: r.contenu, isError: r.erreur });
    }
    default:
      return erreur(id, -32601, `Méthode inconnue : ${m.method}`);
  }
}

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
import { CATALOGUE_AGENT,schemaAction } from "./agents-planche.js";
import { estActionNative,GROUPES_ACTIONS_NATIVES } from "./agents-actions-natives.js";
import { lireDemandeProposition,lireDemandeScriptAgent } from "./agents-propositions.js";
import { IDENTIFIANT_PLANCHE } from "./enregistrement-serveur.js";
import { lireDemandePresentation } from "./agents-presentation.js";
import { DEMANDE_MAX, ESSAIS_MAX, HYPOTHESES_MAX, HYPOTHESE_MAX } from "./proposition-presentation.js";
import { TEXTE_PLAN_MAX } from "./plan-de-vol.js";
import { INTERRUPTEURS_AMBIANCE } from "./presentation.js";
import { MAX_OBJETS_EMPRISES } from "./agents-emprises.js";

/** Préfixe des jetons d'agent de la Planche (maquette 1b) ; seule l'empreinte est gardée par le serveur. */
export const PREFIXE_JETON_AGENT_PLANCHE = "fadi_pl_";
/** Validité d'un jeton en jours : 30 par défaut, de 1 à 90 (point 44). */
export const JOURS_JETON_AGENT = Object.freeze({ defaut: 30, min: 1, max: 90 });
export const MAX_NOM_JETON_AGENT = 80;

export const VERSIONS_PROTOCOLE_MCP_PLANCHE = Object.freeze(["2025-06-18", "2025-03-26", "2024-11-05"] as const);
export const SERVEUR_MCP_PLANCHE = Object.freeze({ name: "fadi-planche", title: "Planche Fadi", version: "1.0.0" });
/** Chemin de la route MCP de la Planche sur le serveur de Fadi. */
export const CHEMIN_MCP_PLANCHE = "/mcp/planche";

export type NomOutilMcpPlanche = "planche_lister" | "planche_lire" | "planche_quantites" | "planche_emprises" | "planche_selection" | "planche_capture" | "planche_catalogue" | "planche_proposer" | "planche_proposition_etat" | "planche_proposer_script" | "planche_presentation_lire" | "planche_presentation_proposer" | "planche_apercu_proposition";

export interface OutilMcpPlanche {
  readonly name: NomOutilMcpPlanche;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly annotations: { readonly readOnlyHint: boolean; readonly destructiveHint: boolean; readonly idempotentHint: boolean; readonly openWorldHint: false };
}

/** Identifiant d'objet demandé à `planche_emprises` : même motif que `studio_emprises` ; les occurrences (« o » suivi d'un entier) s'y conforment. */
const MOTIF_ID_OBJET = /^[A-Za-z0-9._:-]+$/;
const identifiantPlanche = { type: "string", minLength: 1, maxLength: 64, pattern: IDENTIFIANT_PLANCHE.source } as const;
const point = { type: "object", additionalProperties: false, required: ["x", "y", "z"], properties: { x: { type: "number" }, y: { type: "number" }, z: { type: "number" } } } as const;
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
  {
    // A15.1 (agent spatial IA, extension 12 ; décisions D1 et D2 du 20 décembre 2026) : calcul serveur sur la version
    // enregistrée, en lecture seule ; plancheId, version et empreinte rendus pour la traçabilité.
    name: "planche_emprises",
    title: "Lire les emprises d’une Planche",
    description: "Boîtes englobantes de la version enregistrée, dans la portée du jeton : le dessin entier et les objets de la racine (tous, au plus 200, ou ceux demandés), en mètres, coordonnées locales de la Planche. Rend version et empreinte. Un objet inconnu est « introuvable », un objet sans géométrie « vide », jamais une boîte nulle.",
    inputSchema: { type: "object", additionalProperties: false, properties: { plancheId: identifiantPlanche,
      objets: { type: "array", minItems: 1, maxItems: MAX_OBJETS_EMPRISES, items: { type: "string", minLength: 1, maxLength: 64, pattern: MOTIF_ID_OBJET.source } } }, required: ["plancheId"] },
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
  {
    name:"planche_catalogue",title:"Consulter le catalogue fermé",description:"Actions autorisées dans une proposition, sans exécution.",
    inputSchema:{type:"object",additionalProperties:false,properties:{},required:[]},annotations:lecture,
  },
  {
    name:"planche_proposer",title:"Proposer un lot d’actions",
    description:"Prépare une proposition sur la version enregistrée. Rien n’est appliqué sans décision de la personne dans sa Planche.",
    inputSchema:{type:"object",additionalProperties:false,properties:{
      plancheId:identifiantPlanche,lot:{type:"object",additionalProperties:false,required:["versionBase","portee","demande","proposition"],properties:{
        versionBase:{type:"integer",minimum:1},portee:{type:"object"},demande:{type:"string",maxLength:1000},
        proposition:{type:"object",description:"Contrat planche-actions/1 ; appeler planche_catalogue pour les signatures."},
      }},
    },required:["plancheId","lot"]},annotations:{...lecture,readOnlyHint:false,destructiveHint:true,idempotentHint:false},
  },
  {
    name:"planche_proposition_etat",title:"Lire l’état d’une proposition",description:"Statut de la proposition de ce jeton.",
    inputSchema:{type:"object",additionalProperties:false,properties:{plancheId:identifiantPlanche,propositionId:{type:"string",maxLength:36,
      pattern:"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"}},required:["plancheId","propositionId"]},annotations:lecture,
  },
  {
    name:"planche_apercu_proposition",title:"Voir l’aperçu d’une proposition",
    description:"Image PNG, vue de dessus, d’une proposition en attente de ce jeton : ce qu’elle créerait, modifierait ou supprimerait dans la version enregistrée. Rien n’est écrit ni enregistré. Un script n’a pas d’aperçu : aucun de ses gestes n’est calculé avant l’accord.",
    inputSchema:{type:"object",additionalProperties:false,properties:{plancheId:identifiantPlanche,propositionId:{type:"string",maxLength:36,
      pattern:"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"}},required:["plancheId","propositionId"]},annotations:lecture,
  },
  {
    name:"planche_proposer_script",title:"Proposer un script à lire",
    description:"Dépose un script du catalogue fermé, une commande planche.* par ligne et arguments JSON. Aucun JavaScript libre, aucun calcul avant accord humain.",
    inputSchema:{type:"object",additionalProperties:false,properties:{
      plancheId:identifiantPlanche,lot:{type:"object",additionalProperties:false,required:["versionBase","portee","demande","nom","script"],properties:{
        versionBase:{type:"integer",minimum:1},portee:{type:"object"},demande:{type:"string",maxLength:1000},
        nom:{type:"string",maxLength:80},script:{type:"string",maxLength:8000},hypotheses:{type:"array"},
      }},
    },required:["plancheId","lot"]},annotations:{...lecture,readOnlyHint:false,destructiveHint:true,idempotentHint:false},
  },
  {
    name: "planche_presentation_lire", title: "Lire la présentation d’une Planche",
    description: "Plan de vol accepté (plans, durées, stations, visées, textes), ambiance et chiffres du dessin qu’un texte peut citer, sur la version enregistrée. Coordonnées en mètres, relatives à la visée du premier plan. La position du terrain n’est jamais donnée.",
    inputSchema: { type: "object", additionalProperties: false, properties: { plancheId: identifiantPlanche }, required: ["plancheId"] },
    annotations: lecture,
  },
  {
    name: "planche_presentation_proposer", title: "Proposer une présentation",
    description: `Propose des changements au plan de vol accepté et à l’ambiance. Lire d’abord planche_presentation_lire : reprendre sa version (versionBase), le rang de chaque plan et ses coordonnées. Un texte ne cite que des nombres présents dans les chiffres lus. Rien n’est écrit sans l’accord de la personne. Une nouvelle proposition remplace la précédente, ${ESSAIS_MAX} essais au plus avant sa décision.`,
    inputSchema: { type: "object", additionalProperties: false, required: ["plancheId", "lot"], properties: { plancheId: identifiantPlanche,
      lot: { type: "object", additionalProperties: false, required: ["versionBase", "demande", "plans"], properties: {
        versionBase: { type: "integer", minimum: 1 },
        demande: { type: "string", minLength: 1, maxLength: DEMANDE_MAX, description: "Demande de la personne, telle qu’écrite." },
        plans: { type: "array", items: { type: "object", additionalProperties: false, required: ["plan"], properties: {
          plan: { type: "integer", minimum: 0, description: "Rang rendu par planche_presentation_lire." },
          duree: { type: "number", exclusiveMinimum: 0 }, position: point, cible: point, texte: { type: ["string", "null"], maxLength: TEXTE_PLAN_MAX } } } },
        ambiance: { type: "object", additionalProperties: false, properties: Object.fromEntries(INTERRUPTEURS_AMBIANCE.map((k) => [k, { type: "boolean" }])) },
        hypotheses: { type: "array", maxItems: HYPOTHESES_MAX, items: { type: "string", minLength: 1, maxLength: HYPOTHESE_MAX } },
      } },
    } },
    annotations: { ...lecture, readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  },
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
  const inconnus = Object.keys(a).filter((k) => !Object.hasOwn(s.properties,k));
  if (inconnus.length) return `arguments inconnus : ${inconnus.join(", ")}`;
  const manquants = s.required.filter((k) => !Object.hasOwn(a,k));
  if (manquants.length) return `arguments manquants : ${manquants.join(", ")}`;
  for (const [k, p] of Object.entries(s.properties)) {
    if (!Object.hasOwn(a,k) || p.type !== "string") continue;
    const v = a[k];
    if (typeof v !== "string" || v.length < 1 || v.length > (p.maxLength ?? 128) || !new RegExp(p.pattern ?? ".").test(v)) return `${k} : identifiant attendu`;
  }
  if (outil.name === "planche_emprises" && Object.hasOwn(a, "objets")) {
    const o = a["objets"];
    if (!Array.isArray(o) || o.length < 1 || o.length > MAX_OBJETS_EMPRISES || !o.every((x) => typeof x === "string" && x.length >= 1 && x.length <= 64 && MOTIF_ID_OBJET.test(x)))
      return `objets : liste de 1 à ${MAX_OBJETS_EMPRISES} identifiants attendue`;
  }
  if (outil.name === "planche_presentation_proposer") return lireDemandePresentation(a["lot"]) ? null : "lot : proposition de présentation invalide";
  if(outil.name==="planche_proposer"){
    const v=lireDemandeProposition(a["lot"]);
    return !v||v.script!==undefined?"lot : proposition invalide":null;
  }
  return outil.name==="planche_proposer_script"&&!lireDemandeScriptAgent(a["lot"])?"lot : script proposé invalide":null;
}

export const catalogueMcpProposition=()=>CATALOGUE_AGENT.map(a=>({action:a.id,titre:a.titre,description:a.description,params:schemaAction(a),rend:a.rend, groupe:estActionNative(a.id)?GROUPES_ACTIONS_NATIVES[a.id]:"dessin", approbationRequise:true}));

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
  "Planche Fadi : planche_lister donne les Planches de votre portée, planche_lire la version enregistrée sur le serveur d’une Planche. planche_quantites donne ses métrés, planche_emprises ses boîtes englobantes. planche_presentation_lire et planche_presentation_proposer servent au plan de vol de la présentation. Vous pouvez proposer un lot et voir son effet avec planche_apercu_proposition ; seul le propriétaire peut confirmer l’application dans sa Planche.";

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

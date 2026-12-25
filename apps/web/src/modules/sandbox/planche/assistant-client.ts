/**
 * Client de l'assistant intégré de la Planche (F23.6) : seul appelant de `/sandbox/agents/assistant`. Le Sandbox
 * n'importe pas le client d'API de l'application (frontière STUDIO_BOUNDARY) : appel direct, même origine, avec la session.
 */
export type DemandeAssistant = { planche: string; version: number; incarnation: string; projet: string; texte: string; classification: "publique" | "interne" };
type EngagementAssistant = { apercu: string; texte: string; projet: string; classification: DemandeAssistant["classification"]; destinataire: string; retentionMinutes: number; plafondCentimes: number; devise: string };
type ReglagesAssistant = { service: string; plafondCentimes: number; devise: string; retentionMinutes: number };
/** Projet du compte, réduit à ce que l'assistant lit (choix du projet destinataire). */
export type ProjetAssistant = { id: string; name: string; role: string };

/** Refus du serveur ou absence de réponse : `code` reprend le champ `error` de la réponse, `reessayerDansS` son délai s'il est donné. */
export class ErreurAssistant extends Error {
  constructor(readonly code: string, readonly reessayerDansS: number | null = null) {
    super(code);
  }
}

const racine = "/sandbox/agents/assistant";
async function appel<T>(adresse: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(adresse, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ErreurAssistant("hors-ligne");
  }
  if (r.status === 204) return undefined as T;
  const corps = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok) {
    const delai = corps?.["retryAfterSeconds"];
    throw new ErreurAssistant(typeof corps?.["error"] === "string" ? corps["error"] : `http_${r.status}`,
      typeof delai === "number" && Number.isFinite(delai) && delai > 0 ? delai : null);
  }
  return corps as T;
}
const envoyer = <T>(route: string, body: unknown, method = "POST", keepalive = false) => appel<T>(racine + route, { method, body: JSON.stringify(body), keepalive });
export const assistantClient = {
  etat: () => appel<{ configure: boolean; administration: boolean }>(racine + "/etat"),
  projets: async () => (await appel<ProjetAssistant[]>("/projects")).filter(p => p.role === "proprietaire" || p.role === "editeur"),
  apercu: (d: DemandeAssistant) => envoyer<EngagementAssistant>("/apercu", d),
  refuser: (apercu: string) => envoyer<void>("/refuser", { apercu }, "POST", true),
  generer: (d: DemandeAssistant, apercu: string) => envoyer<{ texte: string; hypotheses: string[]; propositionEnAttente: boolean }>("/generer", { ...d, apercu, accord: true }),
  reglages: () => appel<{ reglages: ReglagesAssistant | null; services: {id: string; destinataire: string; retentionMinutes: number; devise: string}[]; quotaConfigure: boolean }>(racine + "/reglages"),
  sauvegarder: (reglages: ReglagesAssistant | null) => envoyer<void>("/reglages", { reglages }, "PUT"),
};

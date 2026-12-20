import { api, apiRequest } from "../../../lib/api";

export type DemandeAssistant = { planche: string; version: number; incarnation: string; projet: string; texte: string; classification: "publique" | "interne" };
type EngagementAssistant = { apercu: string; texte: string; projet: string; classification: DemandeAssistant["classification"]; destinataire: string; retentionMinutes: number; plafondCentimes: number; devise: string };
type ReglagesAssistant = { service: string; plafondCentimes: number; devise: string; retentionMinutes: number };
const racine = "/sandbox/agents/assistant";
const envoyer = <T>(route: string, body: unknown, method = "POST", keepalive = false) => apiRequest<T>(racine + route, { method, body: JSON.stringify(body), keepalive });
export const assistantClient = {
  etat: () => apiRequest<{ configure: boolean; administration: boolean }>(racine + "/etat"),
  projets: async () => (await api.listProjects()).filter(p => p.role === "proprietaire" || p.role === "editeur"),
  apercu: (d: DemandeAssistant) => envoyer<EngagementAssistant>("/apercu", d),
  refuser: (apercu: string) => envoyer<void>("/refuser", { apercu }, "POST", true),
  generer: (d: DemandeAssistant, apercu: string) => envoyer<{ texte: string; hypotheses: string[]; propositionEnAttente: boolean }>("/generer", { ...d, apercu, accord: true }),
  reglages: () => apiRequest<{ reglages: ReglagesAssistant | null; services: {id: string; destinataire: string; retentionMinutes: number; devise: string}[] }>(racine + "/reglages"),
  sauvegarder: (reglages: ReglagesAssistant | null) => envoyer<void>("/reglages", { reglages }, "PUT"),
};

/**
 * Dessiner à plusieurs — canal WebSocket des sessions de dessin (cas 4, lot C1, étape 6), monté par la même montée de
 * protocole que le canal du Studio (`temps-reel-canal.ts` : drapeau, origine de l'application, session de compte
 * vérifiées avant toute ouverture), sur le chemin `/temps-reel-dessin`.
 */
import type { WebSocket } from "ws";
import { resolveSession } from "./auth.js";
import { HubDessin, type DependancesDessin } from "./dessin-hub.js";
import { droitDansSession, participantsDe } from "./dessin-sessions.js";

const journal: DependancesDessin["journal"] = (niveau, message, details = {}) => {
  // eslint-disable-next-line no-console
  console[niveau === "info" ? "log" : niveau](JSON.stringify({ level: niveau, message, ...details }));
};

export const dependancesDessin: DependancesDessin = {
  maintenant: () => Date.now(),
  async verifierCompte(jeton) {
    const u = await resolveSession(jeton);
    return u ? { userId: u.id } : null;
  },
  droit: (sessionId, userId) => droitDansSession(sessionId, userId),
  participants: (sessionId) => participantsDe(sessionId),
  journal,
};

let hubCourant: HubDessin | null = null;
export function hubDessin(): HubDessin | null { return hubCourant; }

/** Démarre le répartiteur (appelé par `attacherTempsReel` quand le drapeau est posé) ; rend son arrêt. */
export function demarrerHubDessin(d: DependancesDessin = dependancesDessin): { hub: HubDessin; arreter: () => void } {
  const hub = new HubDessin(d);
  hubCourant = hub;
  return { hub, arreter: () => { hub.arreter(); if (hubCourant === hub) hubCourant = null; } };
}

/** Branche une prise acceptée sur le répartiteur. */
export function brancherDessin(hub: HubDessin, ws: WebSocket, jeton: string, userId: string): void {
  const c = hub.ouvrir({ envoyer: (t) => ws.send(t), fermer: (code, raison) => ws.close(code, raison), enAttente: () => ws.bufferedAmount, ping: () => ws.ping() }, jeton, userId);
  if (!c) return;
  ws.on("error", () => ws.terminate());
  ws.on("pong", () => hub.pong(c));
  ws.on("message", (data, binaire) => { if (!binaire) void hub.recevoir(c, data as Buffer); });
  ws.on("close", () => void hub.fermee(c));
}

/**
 * Accès aux messages anglais de la couche d'ergonomie (`messages-en.ts`), inscrits au démarrage d'une page en anglais
 * (`lib/i18n/demarrer.ts`). Module léger : il ne contient aucun message. Les essais (Vitest) le remplacent par
 * `messages-en-acces.essais.ts`, qui lit `messages-en.ts` directement (alias dans `vitest.config.ts`).
 */
import type { CleMessage } from "./messages";

let anglais: Record<CleMessage, string> | null = null;

export function inscrireMessagesAnglais(messages: Record<CleMessage, string>): void {
  anglais = messages;
}

export function messagesAnglais(): Record<CleMessage, string> | null {
  return anglais;
}

/** Double d'essai de `messages-en-acces.ts` : les messages anglais sont toujours là (alias de `vitest.config.ts`). */
import type { CleMessage } from "./messages";
import { EN } from "./messages-en";

export function inscrireMessagesAnglais(_messages: Record<CleMessage, string>): void {}

export function messagesAnglais(): Record<CleMessage, string> {
  return EN;
}

/** Côté lecteur d'une lecture à part (`lecture-a-part.ts`) : reçoit le fichier, rend une réponse. */
import type { MessageLecteur } from "./lecture-a-part.js";
import { emballer } from "./listes-a-part.js";

/** Lit le fichier reçu et envoie la réponse ; l'API arrête ensuite le processus. */
export async function repondreAPart<D, R>(lire: (octets: Buffer, donnees: D) => Promise<R> | R): Promise<void> {
  // L'API s'est arrêtée : plus personne n'attend la réponse.
  process.once("disconnect", () => process.exit());
  const morceaux: Buffer[] = [];
  for await (const m of process.stdin) morceaux.push(m as Buffer);
  const { reponse, suites } = emballer(await lire(Buffer.concat(morceaux), JSON.parse(process.argv[2] ?? "{}") as D));
  const envoyer = (m: MessageLecteur) => process.send?.(m);
  envoyer({ reponse, suites: suites.length });
  for (const suite of suites) envoyer({ suite });
}

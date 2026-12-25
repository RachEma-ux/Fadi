/**
 * Sonde de vie du travailleur terrain (`node apps/api/dist/terrain-sonde-vie.js`), sonde Docker du service
 * terrain-worker : code 0 si la boucle `--continu` avance (ou si le travailleur est ponctuel), 1 sinon. Le message va
 * dans le journal de santé du conteneur (`docker inspect`). Ni base ni réseau. Voir `lib/battement-travailleur.ts`.
 */
import { readFileSync } from "node:fs";
import { cheminBattement, tourMaxS, travailleurContinuPresent, verdictBattement } from "../lib/battement-travailleur.js";

let contenu: string | null = null;
try { contenu = readFileSync(cheminBattement(), "utf8"); } catch { contenu = null; }
const v = verdictBattement(contenu, { continu: travailleurContinuPresent(), maintenant: new Date(), tourMaxS: tourMaxS() });
console.log(v.message);
process.exit(v.vivant ? 0 : 1);

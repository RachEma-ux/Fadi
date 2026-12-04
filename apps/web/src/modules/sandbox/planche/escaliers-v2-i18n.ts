import { traduireTexteInterface } from "../../../lib/i18n";
import type { ReponseActionPanneau } from "./extensions-installees";

/** L’iframe sandboxée n’est pas parcourue par le traducteur du document hôte. */
export async function traduireReponseEscalierPourCarte(reponse: ReponseActionPanneau, langue: string): Promise<ReponseActionPanneau> {
  if (reponse.ok || langue !== "en") return reponse;
  return { ...reponse, detail: await traduireTexteInterface(reponse.detail, langue) };
}

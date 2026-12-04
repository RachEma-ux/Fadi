import { Traducteur } from "../../../lib/i18n/traduire";
import type { ReponseActionPanneau } from "./extensions-installees";

let dictionnaire: Promise<Traducteur> | undefined;

/** L’iframe sandboxée n’est pas parcourue par le traducteur du document hôte. */
export async function traduireReponseEscalierPourCarte(reponse: ReponseActionPanneau, langue: string): Promise<ReponseActionPanneau> {
  if (reponse.ok || langue !== "en") return reponse;
  dictionnaire ??= import("../../../lib/i18n/en.json").then(({ default: anglais }) => new Traducteur(anglais));
  return { ...reponse, detail: (await dictionnaire).traduire(reponse.detail) };
}

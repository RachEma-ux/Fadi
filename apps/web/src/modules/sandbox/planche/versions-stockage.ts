/**
 * Cas 2 du catalogue, lot 7 : registre des versions d'une Planche (jalons, émissions et partages) et contenus figés des
 * jalons, rangés dans ce navigateur comme les Planches elles-mêmes (`localStore`, clés propres à Sandbox). Un contenu
 * de jalon est relu contre son empreinte : modifié, il est refusé (`lireContenuJalon`).
 * F19, jalons sur le compte : un contenu absent de ce navigateur (Planche ouverte depuis un autre appareil) est relu du
 * serveur, contrôlé par la même empreinte, puis rangé ici.
 */
import { lireContenuJalon, lireRegistreVersions, poserJalon, registreVide, serialiserRegistreVersions, type Jalon, type Modele, type RegistreVersions } from "@parcours/sandbox-planche-model";
import { localStore } from "../../../lib/local-store";
import { lireJalonServeur } from "./planches-client";

export const CLE_VERSIONS = "sandbox-planche-versions";
export const CLE_JALON = "sandbox-planche-jalon";

const cleRegistre = (planche: string) => `${CLE_VERSIONS}/${planche}`;
const cleJalon = (planche: string, jalon: string) => `${CLE_JALON}/${planche}/${jalon}`;

export async function chargerRegistre(planche: string): Promise<RegistreVersions> {
  return lireRegistreVersions(await localStore.getValueChecked(cleRegistre(planche))) ?? registreVide();
}

export async function enregistrerRegistre(planche: string, r: RegistreVersions): Promise<void> {
  await localStore.setValueChecked(cleRegistre(planche), serialiserRegistreVersions(r));
}

export async function enregistrerContenuJalon(planche: string, jalon: string, contenu: string): Promise<void> {
  await localStore.setValueChecked(cleJalon(planche, jalon), contenu);
}

/** Modèle figé d'un jalon, ou `null` s'il manque ou si son contenu ne correspond plus à l'empreinte. */
export async function chargerJalon(planche: string, j: Jalon): Promise<Modele | null> {
  const ici = lireContenuJalon(j, await localStore.getValueChecked(cleJalon(planche, j.id)));
  if (ici) return ici;
  const contenu = await lireJalonServeur(planche, j.id);
  const m = lireContenuJalon(j, contenu);
  if (m && contenu) await localStore.setValueChecked(cleJalon(planche, j.id), contenu).catch(() => undefined);
  return m;
}

/** Contenu figé d'un jalon tel que rangé ici (texte), pour l'envoyer au serveur ; `null` s'il manque. */
export async function contenuJalonIci(planche: string, jalon: string): Promise<string | null> {
  return localStore.getValueChecked(cleJalon(planche, jalon));
}

/**
 * Met un dessin de côté avant qu'une autre version ne le remplace : jalon de la Planche, relu avant de répondre. Le même
 * dessin déjà gardé n'est pas rangé deux fois. Lève une erreur si le jalon n'a pas pu être écrit : rien ne doit alors être remplacé.
 */
export async function mettreDeCote(planche: string, m: Modele, o: { readonly nom: string; readonly date: string; readonly id: string }): Promise<RegistreVersions> {
  const r = await chargerRegistre(planche);
  const pose = poserJalon(r, m, o);
  for (const j of r.jalons) if (j.empreinte === pose.jalon.empreinte && lireContenuJalon(j, await contenuJalonIci(planche, j.id))) return r;
  await enregistrerContenuJalon(planche, pose.jalon.id, pose.contenu);
  if (!lireContenuJalon(pose.jalon, await contenuJalonIci(planche, pose.jalon.id))) throw new Error("jalon illisible");
  await enregistrerRegistre(planche, pose.registre);
  return pose.registre;
}

/** Retire le registre et les jalons d'une Planche supprimée. */
export async function supprimerVersions(planche: string): Promise<void> {
  const r = await chargerRegistre(planche).catch(() => registreVide());
  for (const j of r.jalons) await localStore.removeValue(cleJalon(planche, j.id)).catch(() => undefined);
  await localStore.removeValue(cleRegistre(planche)).catch(() => undefined);
}

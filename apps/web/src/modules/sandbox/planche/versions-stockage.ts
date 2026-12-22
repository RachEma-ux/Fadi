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

/** Pourquoi un jalon ne se relit pas : son contenu manque ou a changé, ou le compte n'a pas pu être lu. */
export type CauseJalonIllisible = "contenu" | "injoignable";

/** Modèle figé d'un jalon, relu ici puis sur le compte ; sinon la raison. */
export async function relireJalon(planche: string, j: Jalon): Promise<{ readonly modele: Modele } | { readonly modele: null; readonly cause: CauseJalonIllisible }> {
  const ici = lireContenuJalon(j, await localStore.getValueChecked(cleJalon(planche, j.id)));
  if (ici) return { modele: ici };
  const { contenu, joint } = await lireJalonServeur(planche, j.id);
  const m = lireContenuJalon(j, contenu);
  if (!m) return { modele: null, cause: joint ? "contenu" : "injoignable" };
  if (contenu) await localStore.setValueChecked(cleJalon(planche, j.id), contenu).catch(() => undefined);
  return { modele: m };
}

/** Modèle figé d'un jalon, ou `null` s'il manque ou si son contenu ne correspond plus à l'empreinte. */
export const chargerJalon = async (planche: string, j: Jalon): Promise<Modele | null> => (await relireJalon(planche, j)).modele;

/** Contenu figé d'un jalon tel que rangé ici (texte), pour l'envoyer au serveur ; `null` s'il manque. */
export async function contenuJalonIci(planche: string, jalon: string): Promise<string | null> {
  return localStore.getValueChecked(cleJalon(planche, jalon));
}

/** Jalon dont le contenu, relu dans ce navigateur, a cette empreinte ; `null` s'il n'y en a pas. */
export async function jalonDuContenu(planche: string, r: RegistreVersions, empreinte: string): Promise<Jalon | null> {
  for (const j of r.jalons) if (j.empreinte === empreinte && lireContenuJalon(j, await contenuJalonIci(planche, j.id))) return j;
  return null;
}

/**
 * Met un dessin de côté avant qu'une autre version ne le remplace : jalon de la Planche, relu avant de répondre. Le même
 * dessin déjà gardé n'est pas rangé deux fois : le jalon qui le garde est rendu (`cree` faux).
 * Lève une erreur si le jalon n'a pas pu être écrit : rien ne doit alors être remplacé.
 */
export async function garderDessin(
  planche: string,
  m: Modele,
  o: { readonly nom: string; readonly date: string; readonly id: string; readonly altitudeZero?: number | null },
): Promise<{ readonly registre: RegistreVersions; readonly jalon: Jalon; readonly cree: boolean }> {
  const r = await chargerRegistre(planche);
  const pose = poserJalon(r, m, o);
  const deja = await jalonDuContenu(planche, r, pose.jalon.empreinte);
  if (deja) return { registre: r, jalon: deja, cree: false };
  await enregistrerContenuJalon(planche, pose.jalon.id, pose.contenu);
  if (!lireContenuJalon(pose.jalon, await contenuJalonIci(planche, pose.jalon.id))) throw new Error("jalon illisible");
  await enregistrerRegistre(planche, pose.registre);
  return { registre: pose.registre, jalon: pose.jalon, cree: true };
}

/** `garderDessin`, pour qui n'a besoin que du registre. */
export const mettreDeCote = async (planche: string, m: Modele, o: { readonly nom: string; readonly date: string; readonly id: string }): Promise<RegistreVersions> =>
  (await garderDessin(planche, m, o)).registre;

/** Retire le registre et les jalons d'une Planche supprimée. */
export async function supprimerVersions(planche: string): Promise<void> {
  const r = await chargerRegistre(planche).catch(() => registreVide());
  for (const j of r.jalons) await localStore.removeValue(cleJalon(planche, j.id)).catch(() => undefined);
  await localStore.removeValue(cleRegistre(planche)).catch(() => undefined);
}

import { accord, type ModeleAtelier } from "@parcours/atelier-model";

/** Ce que l'export lit du client de l'Atelier. */
export interface ClientExport {
  readonly demarrage: Promise<void>;
  envoyer(): Promise<unknown>;
  relireServeur(revision?: number): Promise<unknown>;
  getSnapshot(): { readonly etat: ModeleAtelier; readonly revisionServeur: number; readonly lots: readonly unknown[] };
}

/** Les lots locaux partent d'abord : l'échange porte sur la révision du serveur, qui doit être celle de l'écran. */
export async function synchroniser(client: ClientExport): Promise<void> {
  await client.demarrage;
  await client.envoyer();
  const reste = client.getSnapshot().lots.length;
  if (reste) throw new Error(`${accord(reste, "modification pas encore enregistrée", "modifications pas encore enregistrées")} sur le serveur : synchronisez avant l'échange.`);
}

/** Le modèle peut être modifié par un autre membre pendant l'export : au-delà, l'export s'arrête et le dit. */
const ESSAIS = 3;

/**
 * Fichier produit par le serveur et modèle local de la **même révision** : le rapport se calcule sur le second, il doit
 * décrire le premier. Si le serveur a avancé, le modèle est relu ; s'il avance encore, le fichier est redemandé.
 */
export async function fichierEtModele<F extends { readonly revision: number }>(client: ClientExport, produire: () => Promise<F>): Promise<{ readonly fichier: F; readonly etat: ModeleAtelier }> {
  for (let essai = 0; essai < ESSAIS; essai++) {
    await synchroniser(client);
    const fichier = await produire();
    if (client.getSnapshot().revisionServeur !== fichier.revision) await client.relireServeur();
    const { etat, revisionServeur, lots } = client.getSnapshot();
    if (revisionServeur === fichier.revision && lots.length === 0) return { fichier, etat };
  }
  throw new Error("Le modèle change pendant l'export : aucun fichier n'a été enregistré. Relancez l'export.");
}

/** Lecteur à part des fichiers de l'Atelier : un fichier, une réponse. */
import { memoireMoteur } from "./memoire-moteur.js";
import { ErreurNuage, lireNuage } from "@parcours/atelier-model";
import { ErreurExacte, MoteurExact, type SolideStepLu } from "@parcours/geometry-exact";
import { lireIfc } from "./atelier-ifc.js";
import { BORNES_IFC_SERVEUR, controlerLectureIfc } from "./ifc-bornes.js";
import { repondreAPart } from "./lecteur-a-part.js";
import type { DemandeAtelier, ReponseAtelier } from "./atelier-lectures.js";

const texte = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function lire(octets: Buffer, d: DemandeAtelier): Promise<ReponseAtelier<unknown>> {
  if (d.genre === "nuage") {
    try {
      return { ok: true, lecture: lireNuage(d.nom, octets, d.plafond) };
    } catch (err) {
      return { ok: false, message: err instanceof ErreurNuage ? err.message : `Nuage illisible : ${texte(err)}` };
    }
  }
  if (d.genre === "ifc") {
    try {
      return { ok: true, lecture: controlerLectureIfc(await lireIfc(octets)) };
    } catch (err) {
      return { ok: false, message: `Fichier IFC illisible : ${texte(err)}` };
    }
  }
  const moteur = await MoteurExact.charger();
  let solides: readonly SolideStepLu[];
  try {
    solides = moteur.lireSolidesStep(new TextDecoder().decode(octets));
  } catch (err) {
    // Le message du noyau commence par le nom du champ refusé, qui n'est pas pour l'utilisateur.
    return { ok: false, message: `Fichier STEP illisible : ${err instanceof ErreurExacte ? err.message.slice(err.chemin.length + 3) : texte(err)}` };
  }
  // Même borne de géométrie que pour un IFC : la réponse passe en entier dans la mémoire de l'API.
  if (solides.reduce((n, s) => n + s.maillage.indices.length / 3, 0) > BORNES_IFC_SERVEUR.triangles) return { ok: false, memoire: true };
  return solides.length ? { ok: true, lecture: solides } : { ok: false, message: "Le fichier STEP ne contient aucun solide." };
}

await repondreAPart(async (octets, demande: DemandeAtelier): Promise<ReponseAtelier<unknown>> => {
  const reponse = await lire(octets, demande);
  // Une lecture arrêtée faute de mémoire se dit comme telle, quel que soit le message du moteur.
  return memoireMoteur.atteinte && !reponse.ok ? { ok: false, memoire: true } : reponse;
});

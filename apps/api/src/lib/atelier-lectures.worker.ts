/** Lecteur à part des fichiers de l'Atelier : un fichier, une réponse. */
import { memoireMoteur } from "./memoire-moteur.js";
import { ErreurNuage, lireNuage } from "@parcours/atelier-model";
import { ErreurExacte, MoteurExact } from "@parcours/geometry-exact";
import { lireIfc, UniteIfcADemander } from "./atelier-ifc.js";
import { BORNES_IFC_SERVEUR, controlerLectureIfc, FichierIfcAbime, LectureIfcRefusee, TRIANGLES } from "./ifc-bornes.js";
import { repondreAPart } from "./lecteur-a-part.js";
import type { DemandeAtelier, LectureStep, ReponseAtelier } from "./atelier-lectures.js";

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
      return { ok: true, lecture: controlerLectureIfc(await lireIfc(octets, BORNES_IFC_SERVEUR, d.metres)) };
    } catch (err) {
      if (err instanceof UniteIfcADemander) return { ok: false, message: err.message, unite: { motif: err.motif, taille: err.taille } };
      // Une borne dépassée n'est pas un défaut du fichier.
      if (err instanceof FichierIfcAbime) return { ok: false, message: `Fichier IFC illisible : ${err.message}` };
      if (err instanceof LectureIfcRefusee) return { ok: false, tropLourd: true, message: `Fichier IFC refusé : ${err.message}` };
      return { ok: false, message: `Fichier IFC illisible : ${texte(err)}` };
    }
  }
  const moteur = await MoteurExact.charger();
  let lecture: LectureStep;
  try {
    lecture = moteur.lireSolidesStep(new TextDecoder().decode(octets));
  } catch (err) {
    // Le message du noyau commence par le nom du champ refusé, qui n'est pas pour l'utilisateur.
    return { ok: false, message: `Fichier STEP illisible : ${err instanceof ErreurExacte ? err.message.slice(err.chemin.length + 3) : texte(err)}` };
  }
  // Même borne de géométrie que pour un IFC : la réponse passe en entier dans la mémoire de l'API.
  const triangles = lecture.solides.reduce((n, s) => n + s.maillage.indices.length / 3, 0);
  if (triangles > BORNES_IFC_SERVEUR.triangles) return { ok: false, tropLourd: true, message: `Fichier STEP refusé : ${TRIANGLES(triangles, BORNES_IFC_SERVEUR.triangles)}` };
  return lecture.solides.length ? { ok: true, lecture } : { ok: false, message: "Le fichier STEP ne contient aucun solide." };
}

await repondreAPart(async (octets, demande: DemandeAtelier): Promise<ReponseAtelier<unknown>> => {
  const reponse = await lire(octets, demande);
  // Une lecture arrêtée faute de mémoire se dit comme telle, quel que soit le message du moteur.
  return memoireMoteur.atteinte && !reponse.ok ? { ok: false, memoire: true } : reponse;
});

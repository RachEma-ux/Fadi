/**
 * Lecteur 3D de l'Atelier : compose le lecteur de scène avec l'initialisation WebGL2/WebGPU du noyau.
 * Les hôtes exclusivement WebGL2 composent directement le lecteur de scène et la fabrique WebGL2.
 */
import { creerMoteur, type Moteur3d, type MoteurCree, type OptionsCreation } from "./initialisation";
import { LecteurScene3D, type RenduLecteur } from "./lecteur-scene";

export type { MesuresLecteur, OptionsLecteur, RenduLecteur } from "./lecteur-scene";

export class Lecteur3D<R extends RenduLecteur = RenduLecteur> extends LecteurScene3D<R> {
  /** Crée le moteur sur le canevas (WebGPU si demandé et ouvert, sinon WebGL2 avec repli déclaré). */
  async demarrer(demande: Moteur3d, options: OptionsCreation = {}): Promise<MoteurCree<R>> {
    const cree = await creerMoteur<R>(this.canvas, demande, options);
    this.installerMoteur(cree.rendu, cree.moteur);
    return cree;
  }
}

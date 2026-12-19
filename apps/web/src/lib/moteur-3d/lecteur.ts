/**
 * Lecteur 3D générique (ADR-MOTEUR3D-01, étape 5 ; voie A, lot A5c) : scène, caméras perspective et parallèle, moteur
 * (WebGL2, WebGPU en option, `initialisation.ts`), taille du canevas, rendu à la demande (aucune boucle continue), mesures
 * de rendu et capture PNG. Les hôtes le composent : l'Atelier (`Scene3D`) aujourd'hui, le lecteur de présentation C2
 * ensuite (ADR-MOTEUR3D-02, par un adaptateur Planche). Les lots (`lots.ts`), les caméras (`cameras.ts`), la navigation et
 * la désignation sont des pièces voisines du noyau.
 *
 * Ni React ni module de l'application : three.js seulement.
 */
import * as THREE from "three";
import { ajusterCameraParallele } from "./cameras";
import { creerMoteur, type Moteur3d, type MoteurCree, type OptionsCreation, type RenduMoteur } from "./initialisation";

/** Moteur rendu par le lecteur : il expose ses compteurs de la dernière image. */
export interface RenduLecteur extends RenduMoteur {
  info: { render: { calls: number; triangles: number } };
}

/** Mesures tenues par le lecteur (l'hôte peut passer un objet plus large, qu'il expose à ses recettes). */
export interface MesuresLecteur {
  /** Temps CPU de chaque rendu (ms), 600 derniers. */
  rendus: number[];
  appels: number;
  triangles: number;
  moteur: Moteur3d;
}

export interface OptionsLecteur {
  champDeVisionDeg: number;
  proche?: number;
  lointain?: number;
  /** Objet de mesures à tenir à jour (identité conservée). */
  mesures?: MesuresLecteur;
  /** Planification d'une image (par défaut `requestAnimationFrame`) ; injectable pour les tests. */
  planifier?: (f: () => void) => number;
  annulerPlan?: (n: number) => void;
  maintenant?: () => number;
}

const RENDUS_GARDES = 600;

export class Lecteur3D<R extends RenduLecteur = RenduLecteur> {
  readonly scene = new THREE.Scene();
  readonly perspective: THREE.PerspectiveCamera;
  readonly parallele = new THREE.OrthographicCamera(-10, 10, 10, -10, -5000, 5000);
  /** Caméra courante (perspective ou parallèle). */
  camera: THREE.Camera;
  moteur: R | null = null;
  largeur = 1;
  hauteur = 1;
  /** Demi-largeur de la vue parallèle (m). */
  echelleParallele = 20;
  readonly mesures: MesuresLecteur;
  /** Appelé après chaque image rendue à la demande. */
  onRendu: (() => void) | null = null;
  private demande = 0;
  private readonly planifier: (f: () => void) => number;
  private readonly annulerPlan: (n: number) => void;
  private readonly maintenant: () => number;

  constructor(readonly canvas: HTMLCanvasElement, options: OptionsLecteur) {
    this.perspective = new THREE.PerspectiveCamera(options.champDeVisionDeg, 1, options.proche ?? 0.1, options.lointain ?? 5000);
    this.camera = this.perspective;
    this.mesures = options.mesures ?? { rendus: [], appels: 0, triangles: 0, moteur: "webgl2" };
    this.planifier = options.planifier ?? ((f) => requestAnimationFrame(f));
    this.annulerPlan = options.annulerPlan ?? ((n) => cancelAnimationFrame(n));
    this.maintenant = options.maintenant ?? (() => performance.now());
  }

  /** Crée le moteur sur le canevas (WebGPU si demandé et ouvert, sinon WebGL2 avec repli déclaré). */
  async demarrer(demande: Moteur3d, options: OptionsCreation = {}): Promise<MoteurCree<R>> {
    const cree = await creerMoteur<R>(this.canvas, demande, options);
    this.moteur = cree.rendu;
    this.mesures.moteur = cree.moteur;
    this.moteur.setPixelRatio(Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1));
    return cree;
  }

  /** Redimensionne le canevas et les caméras. Un hôte qui cadence ses images peut éviter la demande de rendu. */
  redimensionner(w: number, h: number, options: { styles?: boolean; rendre?: boolean } = {}): void {
    this.largeur = Math.max(1, w);
    this.hauteur = Math.max(1, h);
    this.moteur?.setSize(this.largeur, this.hauteur, options.styles ?? false);
    this.perspective.aspect = this.largeur / this.hauteur;
    this.perspective.updateProjectionMatrix();
    this.ajusterParallele();
    if (options.rendre !== false) this.rendre();
  }

  ajusterParallele(): void {
    ajusterCameraParallele(this.parallele, this.echelleParallele, this.largeur, this.hauteur);
  }

  /** Demande une image (une seule en attente à la fois) ; mesure son temps, ses appels de dessin et ses triangles. */
  rendre(): void {
    if (this.demande || !this.moteur) return;
    this.demande = this.planifier(() => {
      this.demande = 0;
      this.rendreImage();
    });
  }

  /** Dessine et mesure l'image courante. L'hôte peut fournir une passe composée sur sa scène et sa caméra. */
  rendreImage(dessiner?: () => void): void {
    const moteur = this.moteur;
    if (!moteur) return;
    const t = this.maintenant();
    if (dessiner) dessiner();
    else moteur.render(this.scene, this.camera);
    const ms = this.maintenant() - t;
    this.mesures.rendus.push(ms);
    if (this.mesures.rendus.length > RENDUS_GARDES) this.mesures.rendus.shift();
    this.mesures.appels = moteur.info.render.calls;
    this.mesures.triangles = moteur.info.render.triangles;
    this.onRendu?.();
  }

  /** Rendu immédiat puis lecture du canevas dans la même tâche (le tampon WebGL n'est pas conservé au-delà). */
  capturer(): Promise<Blob | null> {
    if (!this.moteur) return Promise.resolve(null);
    this.moteur.render(this.scene, this.camera);
    return new Promise((resolve) => this.canvas.toBlob((b) => resolve(b), "image/png"));
  }

  /** Annule l'image en attente et libère le moteur (les objets de la scène restent à l'hôte). */
  liberer(): void {
    if (this.demande) this.annulerPlan(this.demande);
    this.demande = 0;
    const moteur = this.moteur;
    this.moteur = null;
    moteur?.dispose();
  }
}

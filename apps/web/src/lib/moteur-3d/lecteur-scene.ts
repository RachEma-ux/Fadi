/**
 * Scène, caméras et rendu du lecteur générique (ADR-MOTEUR3D-01, étape 5).
 * Les hôtes apportent leur moteur. Le lecteur C2 autonome n'a ainsi aucune dépendance d'exécution vers WebGPU.
 */
import * as THREE from "three";
import { ajusterCameraParallele } from "./cameras";
import type { Moteur3d, RenduMoteur } from "./initialisation";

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

interface RenduEmprunte<R> {
  readonly scene: THREE.Scene;
  readonly perspective: THREE.PerspectiveCamera;
  readonly moteur: R;
}

const RENDUS_GARDES = 600;

export class LecteurScene3D<R extends RenduLecteur = RenduLecteur> {
  readonly scene: THREE.Scene;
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

  /** Lors d'un aperçu intégré, l'hôte garde la propriété de la scène, de la caméra et du moteur. */
  constructor(readonly canvas: HTMLCanvasElement, options: OptionsLecteur, private readonly emprunt?: RenduEmprunte<R>) {
    this.scene = emprunt?.scene ?? new THREE.Scene();
    this.perspective = emprunt?.perspective ?? new THREE.PerspectiveCamera(options.champDeVisionDeg, 1, options.proche ?? 0.1, options.lointain ?? 5000);
    this.moteur = emprunt?.moteur ?? null;
    this.camera = this.perspective;
    this.mesures = options.mesures ?? { rendus: [], appels: 0, triangles: 0, moteur: "webgl2" };
    this.planifier = options.planifier ?? ((f) => requestAnimationFrame(f));
    this.annulerPlan = options.annulerPlan ?? ((n) => cancelAnimationFrame(n));
    this.maintenant = options.maintenant ?? (() => performance.now());
  }

  /** Reçoit le moteur ouvert par l'hôte et prend en charge son affichage et sa libération. */
  installerMoteur(rendu: R, moteur: Moteur3d): void {
    this.moteur = rendu;
    this.mesures.moteur = moteur;
    rendu.setPixelRatio(Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1));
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

  /** Annule l'image en attente et libère le moteur détenu par le lecteur. */
  liberer(): void {
    if (this.demande) this.annulerPlan(this.demande);
    this.demande = 0;
    const moteur = this.moteur;
    this.moteur = null;
    if (moteur !== this.emprunt?.moteur) moteur?.dispose();
  }
}

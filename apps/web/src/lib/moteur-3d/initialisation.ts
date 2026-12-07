/**
 * Initialisation commune du moteur 3D (ADR-MOTEUR3D-01, étape 4 ; voie A, lot A4) : WebGL2 par défaut, WebGPU seulement en
 * option, avec un **repli WebGL2 déclaré** (jamais silencieux). Deux pièces :
 *
 * - `choisirMoteur` décide, sans créer de contexte, quel moteur retenir. Les conditions sont contrôlées dans cet ordre, la
 *   première qui manque donnant la raison du repli : le navigateur expose WebGPU (`navigator.gpu`) et rend un adaptateur ;
 *   la règle de l'hôte l'autorise (pour Studio, la règle F.1-01, passée en paramètre) ; la vue sait rendre ce moteur.
 * - `creerMoteur` crée le moteur three.js sur un canevas : `WebGPURenderer` (chargé à la demande) si WebGPU est demandé et
 *   s'ouvre, sinon `WebGLRenderer`, en disant pourquoi il a replié.
 *
 * Ni React ni module de l'application : three.js seulement (règle `lib/moteur-3d` de `scripts/frontieres.json`). L'accès au
 * GPU est injecté (`navigator.gpu` ou un double de test).
 */
import * as THREE from "three";

export type Moteur3d = "webgl2" | "webgpu";
export type RaisonRepli = "webgpu-absent" | "adaptateur-absent" | "erreur-webgpu" | "regle" | "moteur-non-rendu";

export interface ChoixMoteur {
  demande: Moteur3d;
  moteur: Moteur3d;
  /** Repli déclaré (WebGPU demandé, WebGL2 retenu) ; null sans repli. */
  repli: { raison: RaisonRepli; detail: string } | null;
}

/** Accès minimal à WebGPU (sous-ensemble de `navigator.gpu`). */
export interface AccesGpu { requestAdapter(options?: { featureLevel?: string }): Promise<unknown | null> }

/**
 * Options de la sonde d'adaptateur : les mêmes que celles de `WebGPURenderer` (three r186, `WebGPUBackend.init`), qui
 * demande le niveau « compatibility ». Sonder en « core » écarterait un appareil que three.js sait ouvrir.
 */
export const OPTIONS_ADAPTATEUR = { featureLevel: "compatibility" } as const;

/** Création abandonnée en cours (l'hôte a libéré la scène avant que le moteur n'existe) : le canevas n'a pas été touché. */
export class MoteurAbandonne extends Error {
  constructor() { super("création du moteur abandonnée avant de toucher le canevas"); this.name = "MoteurAbandonne"; }
}

/** Verdict d'une règle propre à l'hôte (ex. F.1-01 de Studio) ; `detail` dit pourquoi elle refuse. */
export interface VerdictRegle { autorisee: boolean; detail: string }

export interface OptionsChoix {
  /** Moteur retenu sans condition et cible du repli (WebGL2 par défaut). */
  defaut?: Moteur3d;
  /** Règle de l'hôte, évaluée seulement si WebGPU est demandé et disponible. Absente : aucune restriction. */
  regle?: () => VerdictRegle;
  /** Moteurs que la vue sait rendre. Absent : les deux. */
  rendus?: ReadonlySet<Moteur3d>;
}

const TOUS: ReadonlySet<Moteur3d> = new Set<Moteur3d>(["webgl2", "webgpu"]);

/** Accès à `navigator.gpu` du navigateur courant, ou `undefined` (rendu serveur, navigateur sans WebGPU). */
export function gpuDuNavigateur(): AccesGpu | undefined {
  return typeof navigator !== "undefined" ? (navigator as Navigator & { gpu?: AccesGpu }).gpu : undefined;
}

export async function choisirMoteur(demande: Moteur3d, gpu: AccesGpu | undefined | null, options: OptionsChoix = {}): Promise<ChoixMoteur> {
  const defaut = options.defaut ?? "webgl2";
  if (demande === defaut) return { demande, moteur: defaut, repli: null };
  const repli = (raison: RaisonRepli, detail: string): ChoixMoteur => ({ demande, moteur: defaut, repli: { raison, detail } });
  if (!gpu) return repli("webgpu-absent", "navigator.gpu absent");
  let adaptateur: unknown = null;
  try { adaptateur = await gpu.requestAdapter(OPTIONS_ADAPTATEUR); } catch (e) { return repli("erreur-webgpu", messageErreur(e)); }
  if (!adaptateur) return repli("adaptateur-absent", "requestAdapter() → null");
  if (options.regle) {
    const v = options.regle();
    if (!v.autorisee) return repli("regle", v.detail);
  }
  if (!(options.rendus ?? TOUS).has(demande)) return repli("moteur-non-rendu", demande);
  return { demande, moteur: demande, repli: null };
}

/** Sous-ensemble commun de `WebGLRenderer` et `WebGPURenderer` employé par les vues. */
export interface RenduMoteur {
  setPixelRatio(r: number): void;
  setSize(w: number, h: number, styles?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
  localClippingEnabled: boolean;
}

export interface MoteurCree<R extends RenduMoteur = RenduMoteur> {
  moteur: Moteur3d;
  rendu: R;
  /** Repli déclaré quand WebGPU était demandé ; null sinon. */
  repli: { raison: "webgpu-absent" | "adaptateur-absent" | "erreur-webgpu"; detail: string } | null;
}

export interface OptionsCreation {
  antialias?: boolean;
  powerPreference?: WebGLPowerPreference;
  preserveDrawingBuffer?: boolean;
  /** Accès au GPU (par défaut `navigator.gpu`) : sa présence conditionne l'essai de WebGPU. */
  gpu?: AccesGpu | null;
  /** Création de WebGPU injectable (tests) ; par défaut `three/webgpu`, chargé à la demande. */
  ouvrirWebGpu?: (canvas: HTMLCanvasElement, antialias: boolean) => Promise<RenduMoteur>;
  /**
   * Vrai quand l'hôte a renoncé à ce moteur (scène libérée, autre génération demandée). Contrôlé après la sonde de
   * l'adaptateur, seule attente avant de toucher le canevas : un moteur abandonné ne prend alors jamais le contexte
   * d'une scène plus récente (`MoteurAbandonne` est levée).
   */
  abandonne?: () => boolean;
  /** Création de WebGL2 injectable (tests) ; par défaut `THREE.WebGLRenderer`. */
  ouvrirWebGl2?: (canvas: HTMLCanvasElement, parametres: THREE.WebGLRendererParameters) => RenduMoteur;
}

/**
 * `WebGPURenderer` replie de lui-même sur son moteur WebGL2 quand WebGPU ne s'ouvre pas. Ce moteur de repli **fonctionne** :
 * il est gardé tel quel, mais déclaré comme WebGL2 avec repli. Il ne faut jamais le libérer pour en créer un autre sur le
 * même canevas : sa libération perd le contexte WebGL (`WEBGL_lose_context`) et le moteur suivant n'aurait plus rien pour
 * dessiner (revue de Dot sur #754, Chromium sans adaptateur GPU).
 */
export function estRepliSilencieux(rendu: RenduMoteur & { backend?: { isWebGPUBackend?: boolean } }): boolean {
  return rendu.backend !== undefined && rendu.backend.isWebGPUBackend !== true;
}

async function ouvrirWebGpuThree(canvas: HTMLCanvasElement, antialias: boolean): Promise<RenduMoteur> {
  const module = await import("three/webgpu");
  const r = new module.WebGPURenderer({ canvas, antialias });
  await r.init();
  return r as unknown as RenduMoteur;
}

/**
 * Crée le moteur sur le canevas : WebGPU si demandé, exposé par le navigateur, doté d'un adaptateur et ouvert sans erreur ;
 * sinon WebGL2, avec la raison du repli. L'adaptateur est demandé **avant** de toucher le canevas : sans adaptateur, le
 * canevas reste vierge pour `WebGLRenderer`. Le type du rendu est laissé à l'hôte (`R`), qui sait quelle partie de l'API
 * three.js il emploie.
 */
export async function creerMoteur<R extends RenduMoteur = RenduMoteur>(canvas: HTMLCanvasElement, demande: Moteur3d, options: OptionsCreation = {}): Promise<MoteurCree<R>> {
  const antialias = options.antialias ?? true;
  let repli: MoteurCree["repli"] = null;
  if (demande === "webgpu") {
    const gpu = "gpu" in options ? options.gpu : gpuDuNavigateur();
    if (!gpu) repli = { raison: "webgpu-absent", detail: "navigator.gpu absent" };
    else {
      let adaptateur: unknown = null;
      try { adaptateur = await gpu.requestAdapter(OPTIONS_ADAPTATEUR); } catch (e) { repli = { raison: "erreur-webgpu", detail: messageErreur(e) }; }
      if (options.abandonne?.()) throw new MoteurAbandonne();
      if (!repli && !adaptateur) repli = { raison: "adaptateur-absent", detail: "requestAdapter() → null" };
      if (!repli) {
        try {
          const rendu = await (options.ouvrirWebGpu ?? ouvrirWebGpuThree)(canvas, antialias);
          if (estRepliSilencieux(rendu)) {
            return { moteur: "webgl2", rendu: rendu as R, repli: { raison: "erreur-webgpu", detail: "WebGPU non ouvert : moteur de repli WebGL2 de three/webgpu" } };
          }
          return { moteur: "webgpu", rendu: rendu as R, repli: null };
        } catch (e) {
          repli = { raison: "erreur-webgpu", detail: messageErreur(e) };
        }
      }
    }
  }
  const parametres: THREE.WebGLRendererParameters = { canvas, antialias };
  if (options.powerPreference) parametres.powerPreference = options.powerPreference;
  if (options.preserveDrawingBuffer) parametres.preserveDrawingBuffer = true;
  const rendu = options.ouvrirWebGl2 ? options.ouvrirWebGl2(canvas, parametres) : (new THREE.WebGLRenderer(parametres) as unknown as RenduMoteur);
  return { moteur: "webgl2", rendu: rendu as R, repli };
}

function messageErreur(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

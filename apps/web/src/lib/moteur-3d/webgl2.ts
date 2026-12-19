/** Fabrique WebGL2 du noyau, indépendante du chemin d'ouverture WebGPU. */
import * as THREE from "three";

export interface OptionsWebGl2 {
  antialias?: boolean;
  powerPreference?: WebGLPowerPreference;
  preserveDrawingBuffer?: boolean;
}

export function parametresWebGl2(canvas: HTMLCanvasElement, options: OptionsWebGl2): THREE.WebGLRendererParameters {
  const parametres: THREE.WebGLRendererParameters = { canvas, antialias: options.antialias ?? true };
  if (options.powerPreference) parametres.powerPreference = options.powerPreference;
  if (options.preserveDrawingBuffer) parametres.preserveDrawingBuffer = true;
  return parametres;
}

export function creerMoteurWebGl2(canvas: HTMLCanvasElement, options: OptionsWebGl2 = {}): THREE.WebGLRenderer {
  return new THREE.WebGLRenderer(parametresWebGl2(canvas, options));
}

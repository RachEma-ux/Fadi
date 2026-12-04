/** (F10, lot 2) Hachures de poché dans le repère d'une coupe active. */
import type { FamilleHachure, Modele, MotifHachure } from "@parcours/sandbox-planche-model";
import * as THREE from "three";

const ECHELLE_PAR_DEFAUT = 50;

/** Dénominateur nominal de la scène, sinon l'ancien repli au 1:50. Le zoom ne modifie pas le motif. */
export function echellePoche(n?: number): number {
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : ECHELLE_PAR_DEFAUT;
}

/** La règle existante du poché 3D est conservée : motif de la matière coupée, sinon aplat. */
export function motifPoche(m: Modele, matiere: string | null): MotifHachure | undefined {
  const id = matiere ? m.annotations?.materiaux[matiere]?.motif : undefined;
  return id ? m.annotations?.motifs?.[id] : undefined;
}

/** Convertit les unités papier du motif en mètres de modèle, sans modifier son angle ni son ordre. */
export function famillePoche(f: FamilleHachure, echelle: number) {
  const k = echellePoche(echelle) / 1000;
  const a = ((f.angle % 360) * Math.PI) / 180;
  const tirets = f.tirets.map((t) => Math.max(Math.abs(t), 0.05) * k);
  return {
    direction: new THREE.Vector2(Math.cos(a), Math.sin(a)),
    origine: new THREE.Vector2(f.x0 * k, f.y0 * k),
    pas: Math.abs(f.dy) * k,
    glissement: f.dx * k,
    demiTrait: 0.065 * k,
    tirets,
    periode: tirets.reduce((s, t) => s + t, 0) * (tirets.length % 2 ? 2 : 1),
  };
}

/**
 * Un seul maillage partagé par l'aplat et ses familles. Le masque périodique découpe chaque famille dans les
 * triangles du poché (trous compris), sans créer de segments proportionnels à la densité ou à la taille du modèle.
 * Les motifs .pat suivent la même alternance de longueurs que les sorties SVG/PDF.
 */
export function materiauFamillePoche(f: FamilleHachure, echelle: number): THREE.MeshBasicMaterial {
  const p = famillePoche(f, echelle);
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.pocheOrigine = { value: p.origine };
    s.uniforms.pocheDirection = { value: p.direction };
    s.uniforms.pochePas = { value: p.pas };
    s.uniforms.pocheGlissement = { value: p.glissement };
    s.uniforms.pocheDemiTrait = { value: p.demiTrait };
    s.uniforms.pocheTirets = { value: Float32Array.from({ length: 32 }, (_, i) => p.tirets[i] ?? 0) };
    s.uniforms.pocheNbTirets = { value: p.tirets.length };
    s.uniforms.pochePeriode = { value: p.periode };
    s.vertexShader = "varying vec2 pochePoint;\n" + s.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\npochePoint = uv;");
    s.fragmentShader = `
      varying vec2 pochePoint;
      uniform vec2 pocheOrigine, pocheDirection;
      uniform float pochePas, pocheGlissement, pocheDemiTrait, pochePeriode;
      uniform float pocheTirets[32];
      uniform int pocheNbTirets;
    ` + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec2 qPoche = pochePoint - pocheOrigine;
      float lPoche = dot(qPoche, pocheDirection);
      float yPoche = dot(qPoche, vec2(-pocheDirection.y, pocheDirection.x));
      float rangPoche = floor(yPoche / pochePas + 0.5);
      // Garde au moins un fragment pour un trait plus fin qu'un pixel.
      if (abs(yPoche - rangPoche * pochePas) > max(pocheDemiTrait, 0.5 * fwidth(yPoche))) discard;
      if (pocheNbTirets > 0) {
        float phasePoche = mod(lPoche - rangPoche * pocheGlissement, pochePeriode);
        bool encrePoche = true;
        // Une série impaire se déroule deux fois, comme stroke-dasharray.
        for (int i = 0; i < 64; i++) {
          int j = i % pocheNbTirets;
          phasePoche -= pocheTirets[j];
          if (phasePoche < 0.0) break;
          encrePoche = !encrePoche;
        }
        if (!encrePoche) discard;
      }
    `);
  };
  return m;
}

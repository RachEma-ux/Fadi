/**
 * Ciel selon l'heure (F4-011) et reflets propres à chaque pièce (X-359) du lecteur de présentation. Le ciel est calculé sur
 * l'appareil ; les reflets sont la scène elle-même, vue depuis la pièce visitée. Rien ne s'ajoute à la présentation envoyée.
 */
import { imageCiel } from "@parcours/sandbox-planche-model";
import * as THREE from "three";

export interface CielLecteur {
  readonly texture: THREE.DataTexture;
  /** Couleur de l'horizon, pour la brume. */
  readonly horizon: THREE.Color;
}

/** `moyenne` : luminance moyenne de la voûte ; `soleil` : direction vers le soleil, repère de la scène ; `largeur` : finesse de l'image. */
export function creerCiel(soleil: readonly [number, number, number], moyenne: number, largeur: number): CielLecteur {
  const c = imageCiel(soleil, moyenne, largeur, largeur / 2);
  const d = new Uint16Array(4 * c.largeur * c.hauteur);
  for (let i = 0; i < c.largeur * c.hauteur; i++) {
    for (let k = 0; k < 3; k++) d[4 * i + k] = THREE.DataUtils.toHalfFloat(c.pixels[3 * i + k]!);
    d[4 * i + 3] = 0x3c00;
  }
  const t = new THREE.DataTexture(d, c.largeur, c.hauteur, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.needsUpdate = true;
  return { texture: t, horizon: new THREE.Color(...c.horizon) };
}

/**
 * Le reflet n'ajoute aucune lumière diffuse : celle des pièces est déjà calculée. Sur une matière transparente, il reste
 * visible là où elle laisse passer la vue, comme sur une vitre.
 *
 * Un reflet est pris d'un seul point : loin de lui, ou derrière un mur, il montrerait trop de ciel. Là où la lumière calculée
 * de l'endroit est plus faible que celle vue de ce point, le reflet baisse d'autant. Une surface polie garde son image.
 */
export function preparerReflet(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "") + `
#if defined( USE_LIGHTMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  float ici = luminance( lightMapIrradiance ), autour = luminance( getIBLIrradiance( geometryNormal ) );
  radiance *= mix( 1.0, min( 1.0, ici / max( autour, 0.0001 ) ), smoothstep( 0.05, 0.3, material.roughness ) );
#endif`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
#ifndef OPAQUE
  float reflet = 0.04 + 0.96 * pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 5.0 );
  reflet *= 1.0 - material.roughness;
  float couvre = 1.0 - ( 1.0 - diffuseColor.a ) * ( 1.0 - reflet );
  gl_FragColor = vec4( ( ( totalDiffuse + totalEmissiveRadiance ) * diffuseColor.a + totalSpecular ) / max( couvre, 0.001 ), couvre );
#endif`);
  };
  mat.customProgramCacheKey = () => "fadi-reflet";
}

/** Pièces dont le reflet reste en mémoire : les dernières vues. */
const REFLETS_GARDES = 8;

export interface Reflets {
  /** Pose les reflets du plan montré ; `piece` : point de vue dans la pièce, `null` = le ciel. */
  montrer(plan: number, piece: THREE.Vector3 | null): void;
  liberer(): void;
}

export function creerReflets(renderer: THREE.WebGLRenderer, scene: THREE.Scene, ciel: THREE.Texture, taille: number): Reflets {
  const generateur = new THREE.PMREMGenerator(renderer);
  const dehors = generateur.fromEquirectangular(ciel);
  const pieces = new Map<number, THREE.WebGLRenderTarget>();
  return {
    montrer(plan, piece) {
      let r = piece ? pieces.get(plan) : dehors;
      if (!r) {
        const intensite = scene.backgroundIntensity;
        scene.environment = dehors.texture;
        scene.backgroundIntensity = 1;
        r = generateur.fromScene(scene, 0, 0.05, 500, { size: taille, position: piece! });
        scene.backgroundIntensity = intensite;
      }
      if (piece) {
        // La plus récente en dernier : au-delà de la limite, la plus ancienne part.
        pieces.delete(plan);
        pieces.set(plan, r);
        const [ancien] = pieces.keys();
        if (pieces.size > REFLETS_GARDES) {
          pieces.get(ancien!)!.dispose();
          pieces.delete(ancien!);
        }
      }
      scene.environment = r.texture;
    },
    liberer() {
      scene.environment = null;
      dehors.dispose();
      pieces.forEach((x) => x.dispose());
      generateur.dispose();
    },
  };
}

import * as THREE from "three";
import type { EclairageLecteur } from "@parcours/sandbox-planche-model";

/**
 * Pièces découvertes par un calque animé (X-425). La lumière des pièces est calculée bâtiment fermé : quand un étage se
 * lève ou qu'un toit se cache, ce qu'il couvrait reprend l'éclairage ordinaire du ciel. Ce qui reste couvert garde sa lumière.
 *
 * Une carte des hauteurs par calque, plus une pour ce qui ne bouge pas, vue de dessus et au repos, est dessinée une seule
 * fois. Un point est découvert s'il était sous l'une d'elles et qu'aucune de celles qui le couvraient n'est restée avec lui.
 */
const COTE = 1024;
/** Écart vertical (m) sous lequel une face touche ce qui la couvre. */
const CONTACT = 0.15;
/** Écart (m) entre deux calques au bout duquel l'éclairage ordinaire est entier. */
const PLEIN = 1.5;

export interface PoseCalque { readonly visible: boolean; readonly decalageM: number }

const HAUTEUR = {
  vertexShader: "uniform vec2 coin, taille; uniform vec2 hauteurs; varying float h; void main() { vec4 p = modelMatrix * vec4(position, 1.0); h = p.y - hauteurs.x + 1.0; gl_Position = vec4((p.xz - coin) / taille * 2.0 - 1.0, 1.0 - 2.0 * h / (hauteurs.y - hauteurs.x + 2.0), 1.0); }",
  fragmentShader: "varying float h; void main() { gl_FragColor = vec4(h, 0.0, 0.0, 1.0); }",
};

const opaque = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]).some((x) => !x.transparent);

/**
 * À appeler une fois la carte de lumière posée, avant tout mouvement ; `null` si l'appareil ne sait pas dessiner ces cartes, ou au-delà
 * de `max` calques : chaque point en lirait trop, la lumière calculée est alors gardée partout.
 */
export function preparerDecouvert(renderer: THREE.WebGLRenderer, racine: THREE.Object3D, calques: readonly string[], calqueDe: (o: THREE.Object3D) => string | undefined, ecl: EclairageLecteur, max: number) {
  if (!calques.length || calques.length > max || !["EXT_color_buffer_float", "EXT_color_buffer_half_float"].some((x) => renderer.extensions.has(x))) return null;
  const maillages: { m: THREE.Mesh; rang: number }[] = [], boite = new THREE.Box3();
  racine.updateMatrixWorld(true);
  racine.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    maillages.push({ m, rang: calques.indexOf(calqueDe(m) ?? "") + 1 });
    boite.expandByObject(m, false);
  });
  if (boite.isEmpty()) return null;
  boite.expandByScalar(0.5);
  const coin = new THREE.Vector2(boite.min.x, boite.min.z), taille = new THREE.Vector2(boite.max.x - boite.min.x, boite.max.z - boite.min.z);
  const n = calques.length + 1;
  const cote = Math.min(COTE, Math.max(256, Math.floor(COTE / Math.sqrt(n / 4))));
  const cartes = new THREE.WebGLArrayRenderTarget(cote, cote, n, { format: THREE.RedFormat, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const dessin = new THREE.ShaderMaterial({ ...HAUTEUR, side: THREE.DoubleSide, uniforms: { coin: { value: coin }, taille: { value: taille }, hauteurs: { value: new THREE.Vector2(boite.min.y, boite.max.y) } } });
  const avant = { couleur: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), cible: renderer.getRenderTarget() };
  const camera = new THREE.Camera();
  renderer.setClearColor(0x000000, 0);
  for (let k = 0; k < n; k++) {
    const vueDeDessus = new THREE.Scene();
    for (const { m, rang } of maillages) {
      if (rang !== k || !opaque(m)) continue;
      const copie = new THREE.Mesh(m.geometry, dessin);
      copie.matrixAutoUpdate = false;
      copie.matrix.copy(m.matrixWorld);
      copie.frustumCulled = false;
      vueDeDessus.add(copie);
    }
    renderer.setRenderTarget(cartes, k);
    renderer.clear();
    renderer.render(vueDeDessus, camera);
  }
  renderer.setRenderTarget(avant.cible);
  renderer.setClearColor(avant.couleur, avant.alpha);
  dessin.dispose();

  const communs = {
    fadiCartes: { value: cartes.texture }, fadiCoin: { value: coin }, fadiTaille: { value: taille }, fadiBas: { value: boite.min.y },
    fadiDecalage: { value: new Array<number>(n).fill(0) }, fadiCache: { value: new Array<number>(n).fill(0) }, fadiClarte: { value: 1 },
    fadiCiel: { value: new THREE.Color(ecl.hemisphere.ciel).multiplyScalar(ecl.hemisphere.intensite) }, fadiSol: { value: new THREE.Color(ecl.hemisphere.sol).multiplyScalar(ecl.hemisphere.intensite) },
  };
  // Un matériau par calque : le même mur, levé ou resté en place, ne se découvre pas pareil.
  const materiaux = new Map<string, THREE.Material>();
  const poser = (mat: THREE.Material, rang: number): THREE.Material => {
    const cle = `${mat.uuid}:${rang}`;
    let x = materiaux.get(cle);
    if (!x) {
      x = mat.clone();
      // La coupe d'étage est un plan partagé, qui change à chaque image : `clone` en ferait une copie figée.
      x.clippingPlanes = mat.clippingPlanes;
      // Le raccord des reflets, posé avant celui-ci, reste en place : il lit la lumière ainsi corrigée.
      x.onBeforeCompile = (shader, r) => {
        mat.onBeforeCompile(shader, r);
        Object.assign(shader.uniforms, communs, { fadiSoi: { value: rang } });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 fadiPoint;")
          .replace("#include <project_vertex>", "#include <project_vertex>\nfadiPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 fadiPoint;
uniform mediump sampler2DArray fadiCartes;
uniform vec2 fadiCoin, fadiTaille;
uniform float fadiBas, fadiClarte, fadiDecalage[${n}], fadiCache[${n}];
uniform vec3 fadiCiel, fadiSol;
uniform int fadiSoi;
float fadiDecouvert(vec3 normale) {
  vec3 q = fadiPoint + normale * 0.12;
  float h = q.y - fadiDecalage[fadiSoi] - fadiBas + ${(1 + CONTACT).toFixed(2)};
  vec2 uv = (q.xz - fadiCoin) / fadiTaille, pas = 0.75 / vec2(textureSize(fadiCartes, 0).xy);
  float couvert = 0.0, reste = 0.0;
  for (int k = 0; k < ${n}; k++) {
    float part = k == fadiSoi ? 0.0 : fadiCache[k] > 0.5 ? 1.0 : smoothstep(0.0, ${PLEIN.toFixed(1)}, abs(fadiDecalage[k] - fadiDecalage[fadiSoi]));
    float c = 0.25 * (step(h, texture(fadiCartes, vec3(uv + pas, float(k))).r) + step(h, texture(fadiCartes, vec3(uv - pas, float(k))).r)
      + step(h, texture(fadiCartes, vec3(uv + vec2(pas.x, -pas.y), float(k))).r) + step(h, texture(fadiCartes, vec3(uv + vec2(-pas.x, pas.y), float(k))).r));
    couvert = max(couvert, c);
    reste = max(reste, c * (1.0 - part));
  }
  return max(0.0, couvert - reste);
}`).replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps).replace("irradiance += lightMapIrradiance;", `
  vec3 fadiNormale = inverseTransformDirection(geometryNormal, viewMatrix);
  lightMapIrradiance = mix(lightMapIrradiance, max(lightMapIrradiance, mix(fadiSol, fadiCiel, 0.5 + 0.5 * fadiNormale.y) / fadiClarte), fadiDecouvert(fadiNormale));
  irradiance += lightMapIrradiance;`);
      };
      x.customProgramCacheKey = () => `fadi-decouvert-${n}|${mat.customProgramCacheKey()}`;
      materiaux.set(cle, x);
    }
    return x;
  };
  for (const { m, rang } of maillages) m.material = Array.isArray(m.material) ? m.material.map((x) => poser(x, rang)) : poser(m.material, rang);

  return {
    /** Suit les calques là où ils sont ; `clarte` : exposition du plan, rapportée à l'exposition ordinaire. */
    suivre(pose: (id: string) => PoseCalque | undefined, clarte: number) {
      calques.forEach((id, i) => {
        const p = pose(id);
        communs.fadiDecalage.value[i + 1] = p?.decalageM ?? 0;
        communs.fadiCache.value[i + 1] = p && !p.visible ? 1 : 0;
      });
      communs.fadiClarte.value = clarte;
    },
    liberer() {
      cartes.dispose();
    },
  };
}

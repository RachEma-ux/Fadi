interface Triangles {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
}

/** Équation nx * x + ny * y + nz * z = d, à partir des points métriques du lot.
 * Chaque sommet du triangle reçoit le même plan, dans l’ordre de dessin. */
export function plansDesTriangles(maillages: readonly Triangles[]): Float32Array {
  const plans = new Float32Array(maillages.reduce((n, objet) => n + objet.indices.length, 0) * 4);
  let suivant = 0;
  for (const { positions, indices } of maillages) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3;
      const [x, y, z] = [positions[a]!, positions[a + 1]!, positions[a + 2]!];
      const ux = positions[b]! - x, uy = positions[b + 1]! - y, uz = positions[b + 2]! - z;
      const vx = positions[c]! - x, vy = positions[c + 1]! - y, vz = positions[c + 2]! - z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const norme = Math.hypot(nx, ny, nz);
      // Un triangle devenu dégénéré garde la profondeur du rasteriseur.
      if (!(norme > 0)) { suivant += 12; continue; }
      const diviseur = Math.sign(nx || ny || nz) * norme;
      const normaleX = nx / diviseur || 0, normaleY = ny / diviseur || 0, normaleZ = nz / diviseur || 0;
      const d = (normaleX * x + normaleY * y + normaleZ * z) || 0;
      for (let sommet = 0; sommet < 3; sommet++) {
        plans[suivant++] = normaleX;
        plans[suivant++] = normaleY;
        plans[suivant++] = normaleZ;
        plans[suivant++] = d;
      }
    }
  }
  return plans;
}

export const DECLARATIONS_PLAN_SOMMET = `
attribute vec4 fadiPlanTriangle;
flat varying vec4 fadiPlanVue;
uniform float fadiFuite;
`;

export const TRANSFORMER_PLAN_SOMMET = `
vec3 fadiNormaleVue = mat3(viewMatrix) * fadiPlanTriangle.xyz;
float fadiDistanceScene = fadiPlanTriangle.w + dot(fadiPlanTriangle.xyz, modelMatrix[3].xyz);
// Vue à points de fuite : le plan est exprimé depuis l'œil, d'où partent tous les rayons.
fadiDistanceScene += fadiFuite * dot(fadiNormaleVue, viewMatrix[3].xyz);
fadiPlanVue = vec4(fadiNormaleVue, fadiDistanceScene);
`;

export const DECLARATIONS_PLAN_FRAGMENT = `
flat varying vec4 fadiPlanVue;
uniform vec4 fadiPixelVersVue;
uniform vec2 fadiVueVersProfondeur;
uniform float fadiFuite;
`;

/** L’intersection avec le pixel donne la profondeur de la face, indépendamment
 * des trois sommets choisis pour couvrir ce pixel et de l’échelle de dessin.
 * À points de fuite, `fadiPointVue` est la pente du rayon, et la profondeur suit l'inverse de l'éloignement. */
export const EVALUER_PLAN_FRAGMENT = `
vec2 fadiPointVue = gl_FragCoord.xy * fadiPixelVersVue.xy + fadiPixelVersVue.zw;
float fadiZVue = fadiFuite > 0.5
  ? (dot(fadiPlanVue.xy, fadiPointVue) - fadiPlanVue.z) / fadiPlanVue.w
  : (fadiPlanVue.w - dot(fadiPlanVue.xy, fadiPointVue)) / fadiPlanVue.z;
float fadiProfondeur = fadiZVue * fadiVueVersProfondeur.x + fadiVueVersProfondeur.y;
gl_FragDepth = fadiProfondeur >= 0.0 && fadiProfondeur <= 1.0 ? fadiProfondeur : gl_FragCoord.z;
`;

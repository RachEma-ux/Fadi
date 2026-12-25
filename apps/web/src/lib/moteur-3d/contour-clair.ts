import * as THREE from "three";

/** En dessous de ce contraste, une surface se confond avec le fond : elle reçoit un contour. */
const CONTRASTE_MIN = 1.5;

const luminance = (rvb: readonly number[]) => {
  const [r, v, b] = rvb.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) as [number, number, number];
  return 0.2126 * r + 0.7152 * v + 0.0722 * b;
};

/** Vrai si la couleur, vue à travers son opacité sur le fond, ne s'en distingue presque pas. */
export function seConfondAvecLeFond(couleur: string, opacite: number, fond: string): boolean {
  const lire = (c: string) => new THREE.Color(c).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const c = lire(couleur), f = lire(fond);
  const vue = luminance([c.r * opacite + f.r * (1 - opacite), c.g * opacite + f.g * (1 - opacite), c.b * opacite + f.b * (1 - opacite)]);
  const derriere = luminance([f.r, f.g, f.b]);
  return (Math.max(vue, derriere) + 0.05) / (Math.min(vue, derriere) + 0.05) < CONTRASTE_MIN;
}

/** Bords de chaque objet, sans les arêtes de triangulation ; deux objets voisins gardent chacun le leur. */
export function bordsDesObjets(objets: readonly { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> }[]): THREE.BufferGeometry {
  const morceaux = objets.map(({ positions, indices }) => {
    const surface = new THREE.BufferGeometry();
    surface.setAttribute("position", new THREE.Float32BufferAttribute(Array.from(positions), 3));
    surface.setIndex(Array.from(indices));
    const bords = new THREE.EdgesGeometry(surface);
    const points = bords.getAttribute("position").array as Float32Array;
    surface.dispose();
    bords.dispose();
    return points;
  });
  const tous = new Float32Array(morceaux.reduce((n, m) => n + m.length, 0));
  let debut = 0;
  for (const m of morceaux) { tous.set(m, debut); debut += m.length; }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(tous, 3));
}

/**
 * Trait de contour : ramené d'un rien vers la caméra pour ne pas scintiller sur sa propre surface, et sans écrire la
 * profondeur, pour qu'un calque supérieur posé au même niveau le recouvre comme il recouvre la surface.
 */
export function materiauContour(couleur: string): THREE.LineBasicMaterial {
  const materiau = new THREE.LineBasicMaterial({ color: couleur, depthWrite: false });
  materiau.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  gl_Position.z -= 2e-4 * gl_Position.w;");
  };
  return materiau;
}

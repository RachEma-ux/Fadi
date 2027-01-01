/**
 * Vue 3D du relief relié (SRC-169), chargée à la demande : lecteur commun du moteur, WebGL2, orbite. Le maillage est fait
 * une fois par reçu ; couleur, exagération verticale et caméra ne changent que le matériau, l'échelle ou le point de vue
 * (SRC-168), ce que les compteurs exposés à la recette permettent de contrôler.
 */
import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PALETTE_ALTITUDE, type ThemeContexte } from "@parcours/geodata-model";
import { LecteurScene3D, type MesuresLecteur } from "../../../../lib/moteur-3d/lecteur-scene";
import { libererObjet, vider } from "../../../../lib/moteur-3d/ressources-gpu";
import { creerMoteurWebGl2 } from "../../../../lib/moteur-3d/webgl2";
import type { ContextePrepare } from "./contexte-source";
import { COULEURS_CONTEXTE, couleursAltitude, type MaillageSurface } from "./surface-3d";

export interface MesuresRelief extends MesuresLecteur { maillages: number; volumes: number }
declare global {
  interface Window {
    /** Mesures de la vue 3D de Source ouverte, lues par sa recette. */
    fadiMesuresRelief?: MesuresRelief;
  }
}
export type ArretVue = "webgl2" | "contexte-perdu" | "rendu";
export interface CommandesVue { cadrer(): void; tourner(sens: 1 | -1): void; zoomer(facteur: number): void }
export interface ReglagesVue { readonly couleur: "altitude" | "unie"; readonly exageration: number }

function monter(canvas: HTMLCanvasElement, maillage: MaillageSurface, arreter: (motif: ArretVue) => void) {
  let actif = true;
  const mesures: MesuresRelief = { rendus: [], appels: 0, triangles: 0, moteur: "webgl2", maillages: 0, volumes: 0 };
  const lecteur = new LecteurScene3D(canvas, {
    champDeVisionDeg: 40, mesures,
    planifier: (rappel) => requestAnimationFrame(() => {
      if (!actif) return;
      try { rappel(); } catch { detruire(); arreter("rendu"); }
    }),
  });
  const monde = new THREE.Group();
  let orbite: OrbitControls | undefined, observation: ResizeObserver | undefined;
  const perdu = (e: Event) => { e.preventDefault(); detruire(); arreter("contexte-perdu"); };
  function detruire() {
    if (!actif) return;
    actif = false;
    observation?.disconnect();
    canvas.removeEventListener("webglcontextlost", perdu);
    orbite?.dispose();
    lecteur.scene.remove(monde);
    libererObjet(monde);
    lecteur.liberer();
    if (window.fadiMesuresRelief === mesures) delete window.fadiMesuresRelief;
  }
  let moteur: ReturnType<typeof creerMoteurWebGl2>;
  try { moteur = creerMoteurWebGl2(canvas); } catch { detruire(); arreter("webgl2"); return null; }
  try {
    canvas.addEventListener("webglcontextlost", perdu);
    lecteur.installerMoteur(moteur, "webgl2");
    moteur.setClearAlpha(0);
    window.fadiMesuresRelief = mesures;
    const geometrie = new THREE.BufferGeometry();
    geometrie.setAttribute("position", new THREE.BufferAttribute(maillage.positions, 3));
    geometrie.setIndex(new THREE.BufferAttribute(maillage.indices, 1));
    const couleur = new THREE.Color(), lues = couleursAltitude(maillage);
    for (let i = 0; i < lues.length; i += 3) couleur.setRGB(lues[i]!, lues[i + 1]!, lues[i + 2]!, THREE.SRGBColorSpace).toArray(lues, i);
    geometrie.setAttribute("color", new THREE.BufferAttribute(lues, 3));
    geometrie.computeVertexNormals();
    mesures.maillages++;
    const materiau = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    monde.add(new THREE.Mesh(geometrie, materiau));
    const contexte = new THREE.Group();
    monde.add(contexte);
    const soleil = new THREE.DirectionalLight(0xffffff, 2.2);
    soleil.position.set(-1, 1, 1.2);
    lecteur.scene.add(monde, new THREE.HemisphereLight(0xffffff, 0xffffff, 1.3), soleil);
    const camera = lecteur.perspective;
    camera.up.set(0, 0, 1);
    const controle = orbite = new OrbitControls(camera, canvas);
    // Le relief est une surface : la vue reste au-dessus de l'horizon.
    controle.maxPolarAngle = Math.PI * 0.49;
    controle.addEventListener("change", () => lecteur.rendre());
    const sphere = new THREE.Sphere(), boite = new THREE.Box3();
    function cadrer() {
      boite.setFromObject(monde).getBoundingSphere(sphere);
      controle.maxDistance = Infinity; controle.minDistance = 0;
      const rayon = Math.max(sphere.radius, 1e-3);
      // La plus courte distance d'où les huit coins de la boîte tiennent dans l'image, avec une marge de 6 %.
      const vers = new THREE.Vector3(-0.55, -1, 0.75).normalize();
      const droite = new THREE.Vector3().crossVectors(camera.up, vers).normalize(), haut = new THREE.Vector3().crossVectors(vers, droite);
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.94, tanH = tanV * camera.aspect;
      let distance = 0;
      for (let i = 0; i < 8; i++) {
        const coin = new THREE.Vector3(i & 1 ? boite.max.x : boite.min.x, i & 2 ? boite.max.y : boite.min.y, i & 4 ? boite.max.z : boite.min.z).sub(sphere.center);
        distance = Math.max(distance, coin.dot(vers) + Math.max(Math.abs(coin.dot(droite)) / tanH, Math.abs(coin.dot(haut)) / tanV));
      }
      controle.target.copy(sphere.center);
      camera.position.copy(vers).multiplyScalar(distance).add(sphere.center);
      camera.near = rayon / 100; camera.far = rayon * 40;
      controle.minDistance = rayon / 20; controle.maxDistance = rayon * 15;
      camera.updateProjectionMatrix();
      controle.update();
      lecteur.rendre();
    }
    let cadre = false;
    const taille = () => {
      if (!actif || !canvas.clientWidth || !canvas.clientHeight) return;
      lecteur.redimensionner(canvas.clientWidth, canvas.clientHeight);
      if (!cadre) { cadre = true; cadrer(); }
    };
    observation = new ResizeObserver(taille);
    observation.observe(canvas);
    taille();
    return {
      cadrer, detruire,
      tourner(sens: 1 | -1) {
        camera.position.sub(controle.target).applyAxisAngle(camera.up, sens * Math.PI / 12).add(controle.target);
        controle.update();
      },
      zoomer(facteur: number) {
        const ecart = camera.position.clone().sub(controle.target);
        ecart.setLength(THREE.MathUtils.clamp(ecart.length() / facteur, controle.minDistance, controle.maxDistance));
        camera.position.copy(controle.target).add(ecart);
        controle.update();
      },
      /** Volumes entre leurs deux cotes relevées ; une ancre sans volume élevé reste un repère au sol. */
      poserContexte(c: ContextePrepare | null) {
        vider(contexte);
        const base = maillage.altitudeBase;
        for (const v of c?.volumes ?? []) {
          const forme = new THREE.Shape(v.contour.map(([x, y]) => new THREE.Vector2(x, y)));
          const corps = new THREE.ExtrudeGeometry(forme, { depth: v.haut - v.bas, bevelEnabled: false });
          const mesh = new THREE.Mesh(corps, new THREE.MeshLambertMaterial({ color: COULEURS_CONTEXTE[v.theme], side: THREE.DoubleSide }));
          mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(corps), new THREE.LineBasicMaterial({ color: 0x173b43 })));
          mesh.position.z = v.bas - base;
          mesh.userData["theme"] = v.theme;
          contexte.add(mesh);
        }
        for (const a of c?.ancres ?? []) {
          const point = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([a.x, a.y, a.z - base], 3)),
            new THREE.PointsMaterial({ color: 0x173b43, size: 7, sizeAttenuation: false, depthTest: false }));
          point.userData["theme"] = a.theme;
          contexte.add(point);
        }
        mesures.volumes = c?.volumes.length ?? 0;
        lecteur.rendre();
      },
      montrer(masques: ReadonlySet<ThemeContexte>) {
        for (const o of contexte.children) o.visible = !masques.has(o.userData["theme"] as ThemeContexte);
        lecteur.rendre();
      },
      regler({ couleur: c, exageration }: ReglagesVue) {
        const parAltitude = c === "altitude";
        if (materiau.vertexColors !== parAltitude) { materiau.vertexColors = parAltitude; materiau.needsUpdate = true; }
        materiau.color.set(parAltitude ? 0xffffff : PALETTE_ALTITUDE[3]);
        monde.scale.z = exageration;
        lecteur.rendre();
      },
    };
  } catch { detruire(); arreter("rendu"); return null; }
}

export function VueRelief3D({ maillage, contexte, masques, reglages, onArret, commandes, libelle }: {
  readonly maillage: MaillageSurface; readonly contexte: ContextePrepare | null; readonly masques: ReadonlySet<ThemeContexte>; readonly reglages: ReglagesVue; readonly onArret: (motif: ArretVue) => void;
  readonly commandes: Ref<CommandesVue>; readonly libelle: string;
}) {
  const canevas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof monter>>(null);
  const arret = useRef(onArret);
  useLayoutEffect(() => { arret.current = onArret; }, [onArret]);
  useLayoutEffect(() => {
    const s = monter(canevas.current!, maillage, (m) => arret.current(m));
    scene.current = s;
    return () => { scene.current = null; s?.detruire(); };
  }, [maillage]);
  useLayoutEffect(() => { scene.current?.regler(reglages); }, [reglages, maillage]);
  useLayoutEffect(() => { scene.current?.poserContexte(contexte); }, [contexte, maillage]);
  useLayoutEffect(() => { scene.current?.montrer(masques); }, [masques, contexte, maillage]);
  useImperativeHandle(commandes, () => ({
    cadrer: () => scene.current?.cadrer(), tourner: (s) => scene.current?.tourner(s), zoomer: (f) => scene.current?.zoomer(f),
  }), []);
  return <canvas ref={canevas} className="gd-source-relief-canevas" role="img" aria-label={libelle} />;
}

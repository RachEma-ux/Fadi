import { useLayoutEffect, useRef } from "react";
import rotationGauche from "@tabler/icons/outline/rotate.svg";
import rotationDroite from "@tabler/icons/outline/rotate-clockwise.svg";
import zoomAvant from "@tabler/icons/outline/zoom-in.svg";
import zoomArriere from "@tabler/icons/outline/zoom-out.svg";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LecteurScene3D } from "../../../lib/moteur-3d/lecteur-scene";
import { geometrieDuLot, regrouperEnLots } from "../../../lib/moteur-3d/lots";
import { tablePicking, type TablePicking } from "../../../lib/moteur-3d/picking";
import { libererObjet } from "../../../lib/moteur-3d/ressources-gpu";
import { creerMoteurWebGl2 } from "../../../lib/moteur-3d/webgl2";
import { choisirImpactVisible } from "../etat/selection-axonometrie";
import type { ObjetAxonometrie, VueAxonometrie } from "../etat/adaptateur-axonometrie";
import { MESSAGES_AXONOMETRIE as texte } from "./diagramme/messages";
import { IconeTabler } from "./IconeTabler";

type Scene = Extract<VueAxonometrie, { etat: "disponible" }>;
type MotifRendu = "webgl2" | "contexte-perdu" | "rendu";

// Le passage couleur tolère l'arrondi de deux triangulations coplanaires.
// Cette marge est en unités du tampon de profondeur, sans terme de pente
// ni multiplication par le rang. Le tampon conserve la profondeur la plus proche.
const MARGE_PROFONDEUR = 24;

type Props = {
  vue: Scene;
  selection: string | null;
  selectionner(id: string | null): void;
  replier(motif: MotifRendu): void;
};

function origineLocale(vue: Scene): THREE.Vector3 {
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const point = new THREE.Vector3();
  for (const calque of vue.calques) for (const objet of calque.objets) {
    for (let i = 0; i < objet.positions.length; i += 3) {
      point.set(objet.positions[i]!, objet.positions[i + 1]!, objet.positions[i + 2]!);
      min.min(point);
      max.max(point);
    }
  }
  return min.multiplyScalar(0.5).add(max.multiplyScalar(0.5));
}

const rapprocher = (objet: ObjetAxonometrie, origine: THREE.Vector3) => {
  const offsets = [origine.x, origine.y, origine.z];
  const positions = objet.positions.map((v, i) => v - offsets[i % 3]!);
  if (positions.some(v => !Number.isFinite(Math.fround(v)))) throw new RangeError("Coordonnées hors du rendu WebGL2");
  return { ...objet, positions };
};

function monterScene(canvas: HTMLCanvasElement, vue: Scene, selectionner: Props["selectionner"], replier: Props["replier"]) {
  let actif = true;
  const lecteur = new LecteurScene3D(canvas, {
    champDeVisionDeg: 45,
    planifier: rappel => requestAnimationFrame(() => {
      if (!actif) return;
      try { rappel(); }
      catch { detruire(); replier("rendu"); }
    }),
  });
  const monde = new THREE.Group();
  const objets = new Map<string, { objet: ObjetAxonometrie; calque: THREE.Group }>();
  const tables = new Map<THREE.Object3D, TablePicking>();
  const raycast = new THREE.Raycaster();
  const coord = new THREE.Vector2();
  const boite = new THREE.Box3();
  const centre = new THREE.Vector3();
  const direction = new THREE.Vector3(1, -1, 1).normalize();
  const calquesOpaques = vue.calques.filter(calque => calque.objets.some(objet => objet.opacite === 1)).length;
  const materiauProfondeur = calquesOpaques > 1
    ? new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
    : undefined;
  const passesProfondeur: THREE.Mesh[] = [];
  let moteur: ReturnType<typeof creerMoteurWebGl2> | undefined;
  let orbite: OrbitControls | undefined;
  let observation: ResizeObserver | undefined;
  let surbrillance: THREE.Mesh | undefined;
  let pointer: { id: number; x: number; y: number } | undefined;

  function perdreContexte(e: Event) {
    e.preventDefault();
    detruire();
    replier("contexte-perdu");
  }
  function debut(e: PointerEvent) {
    pointer = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : undefined;
  }
  function annulerClic() { pointer = undefined; }
  function deplacement(e: PointerEvent) {
    if (pointer?.id === e.pointerId && Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 5)
      annulerClic();
  }
  function fin(e: PointerEvent) {
    const origine = pointer;
    pointer = undefined;
    if (!origine || origine.id !== e.pointerId || Math.hypot(e.clientX - origine.x, e.clientY - origine.y) > 5) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    selectionAuPoint(2 * (e.clientX - rect.left) / rect.width - 1, 1 - 2 * (e.clientY - rect.top) / rect.height);
  }
  function selectionAuPoint(x: number, y: number) {
    coord.set(x, y);
    lecteur.camera.updateMatrixWorld();
    monde.updateMatrixWorld();
    raycast.setFromCamera(coord, lecteur.parallele);
    // Three renvoie les intersections par distance croissante. Résoudre les
    // identifiants avant le départage, sans retrier ensuite dans le noyau.
    const impacts = raycast.intersectObjects([...tables.keys()]);
    selectionner(choisirImpactVisible(impacts, impact => {
      if (impact.faceIndex == null) return null;
      const id = tables.get(impact.object)?.resoudre(impact.faceIndex);
      return id != null && objets.has(id) ? id : null;
    }));
  }
  function detruire() {
    if (!actif) return;
    actif = false;
    observation?.disconnect();
    canvas.removeEventListener("webglcontextlost", perdreContexte);
    canvas.removeEventListener("pointerdown", debut);
    canvas.removeEventListener("pointermove", deplacement);
    canvas.removeEventListener("pointerup", fin);
    canvas.removeEventListener("pointercancel", annulerClic);
    orbite?.dispose();
    lecteur.scene.remove(monde);
    // Les deux passes partagent la géométrie. La passe couleur en reste propriétaire.
    for (const passe of passesProfondeur) passe.removeFromParent();
    materiauProfondeur?.dispose();
    libererObjet(monde);
    lecteur.liberer();
  }

  canvas.addEventListener("webglcontextlost", perdreContexte);
  try {
    moteur = creerMoteurWebGl2(canvas);
  } catch {
    detruire();
    replier("webgl2");
    return null;
  }
  try {
    lecteur.installerMoteur(moteur, "webgl2");
    lecteur.camera = lecteur.parallele;
    lecteur.parallele.up.set(0, 0, 1);
    lecteur.scene.add(monde);
    const origine = origineLocale(vue);
    for (const calque of vue.calques) {
      const groupe = new THREE.Group();
      monde.add(groupe);
      const maillages = calque.objets.map(objet => rapprocher(objet, origine));
      for (const objet of maillages) objets.set(objet.objetId, { objet, calque: groupe });
      for (const lot of regrouperEnLots(maillages, objet => objet.couleur + ":" + objet.opacite)) {
        const { couleur, opacite } = lot.maillages[0]!;
        const opaque = opacite === 1;
        const geometrie = geometrieDuLot(lot);
        if (opaque && materiauProfondeur) {
          const passe = new THREE.Mesh(geometrie, materiauProfondeur);
          passe.renderOrder = -1;
          passesProfondeur.push(passe);
          groupe.add(passe);
        }
        const materiau = new THREE.MeshBasicMaterial({
          color: couleur, opacity: opacite, transparent: !opaque, depthWrite: opaque && !materiauProfondeur,
          side: THREE.DoubleSide, polygonOffset: !!materiauProfondeur, polygonOffsetUnits: -MARGE_PROFONDEUR,
        });
        const mesh = new THREE.Mesh(geometrie, materiau);
        mesh.renderOrder = calque.rangVisible;
        tables.set(mesh, tablePicking(vue.referenceVerdict,
          lot.maillages.map(objet => ({ id: objet.objetId, triangles: objet.indices.length / 3 }))));
        groupe.add(mesh);
      }
    }

    const controle = orbite = new OrbitControls(lecteur.parallele, canvas);
    controle.minZoom = 0.02;
    controle.maxZoom = 100;
    controle.addEventListener("change", () => lecteur.rendre());
    let demiVue = lecteur.echelleParallele;
    const echellePourTaille = (w: number, h: number) => demiVue * Math.max(1, w / Math.max(1, h));
    const taille = () => {
      if (!actif) return;
      const { clientWidth, clientHeight } = canvas;
      lecteur.echelleParallele = echellePourTaille(clientWidth, clientHeight);
      lecteur.redimensionner(clientWidth, clientHeight);
    };
    function cadrer() {
      boite.setFromObject(monde).getCenter(centre);
      const rayon = Math.max(boite.getBoundingSphere(new THREE.Sphere()).radius, Number.EPSILON);
      controle.target.copy(centre);
      lecteur.parallele.position.copy(centre).addScaledVector(direction, rayon * 3);
      lecteur.parallele.zoom = 1;
      lecteur.parallele.near = Math.max(0, rayon);
      lecteur.parallele.far = rayon * 6;
      demiVue = rayon * 1.12;
      lecteur.echelleParallele = echellePourTaille(lecteur.largeur, lecteur.hauteur);
      lecteur.ajusterParallele();
      controle.update();
      lecteur.rendre();
    }
    function tourner(sens: 1 | -1) {
      const camera = lecteur.parallele;
      camera.position.sub(controle.target).applyAxisAngle(camera.up, sens * Math.PI / 12).add(controle.target);
      controle.update();
    }
    function zoomer(facteur: number) {
      const camera = lecteur.parallele;
      camera.zoom = Math.max(controle.minZoom, Math.min(controle.maxZoom, camera.zoom * facteur));
      camera.updateProjectionMatrix();
      lecteur.rendre();
    }
    function choisir(id: string | null) {
      if (surbrillance) {
        surbrillance.removeFromParent();
        libererObjet(surbrillance);
        surbrillance = undefined;
      }
      const cible = id === null ? undefined : objets.get(id);
      if (cible) {
        const lot = regrouperEnLots([cible.objet], () => cible.objet.objetId)[0]!;
        surbrillance = new THREE.Mesh(geometrieDuLot(lot), new THREE.MeshBasicMaterial({
          color: 0x173b43, wireframe: true, depthTest: false,
        }));
        surbrillance.renderOrder = Infinity;
        cible.calque.add(surbrillance);
      }
      lecteur.rendre();
    }
    canvas.addEventListener("pointerdown", debut);
    canvas.addEventListener("pointermove", deplacement);
    canvas.addEventListener("pointerup", fin);
    canvas.addEventListener("pointercancel", annulerClic);
    observation = new ResizeObserver(taille);
    observation.observe(canvas);
    taille();
    cadrer();
    return { cadrer, tourner, zoomer, choisir, selectionAuCentre: () => selectionAuPoint(0, 0), detruire };
  } catch {
    detruire();
    replier("rendu");
    return null;
  }
}

/** Ce module est chargé par l'aperçu lorsque la 3D a été demandée et autorisée. */
export function DiagrammeAxonometrie({ vue, selection, selectionner, replier }: Props) {
  const canevas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof monterScene>>(null);
  const actions = useRef({ selectionner, replier });
  useLayoutEffect(() => { actions.current = { selectionner, replier }; }, [selectionner, replier]);
  useLayoutEffect(() => {
    const controle = monterScene(canevas.current!, vue, id => actions.current.selectionner(id),
      motif => actions.current.replier(motif));
    scene.current = controle;
    return () => {
      scene.current = null;
      controle?.detruire();
    };
  }, [vue]);
  useLayoutEffect(() => { scene.current?.choisir(selection); }, [selection, vue]);
  return <div data-gd-axonometrie>
    <div className="gd-diagramme-actions" role="group" aria-label={texte.navigation}>
      <button type="button" onClick={() => scene.current?.tourner(1)}>
        <img src={rotationGauche} alt="" width="18" height="18" /> {texte.gauche}
      </button>
      <button type="button" onClick={() => scene.current?.tourner(-1)}>
        <img src={rotationDroite} alt="" width="18" height="18" /> {texte.droite}
      </button>
      <button type="button" onClick={() => scene.current?.zoomer(1.25)}>
        <img src={zoomAvant} alt="" width="18" height="18" /> {texte.rapprocher}
      </button>
      <button type="button" onClick={() => scene.current?.zoomer(1 / 1.25)}>
        <img src={zoomArriere} alt="" width="18" height="18" /> {texte.eloigner}
      </button>
      <button type="button" onClick={() => scene.current?.cadrer()}><IconeTabler nom="focus-2" /> {texte.cadrer}</button>
      <button type="button" onClick={() => scene.current?.selectionAuCentre()}>
        <IconeTabler nom="vector" /> {texte.selectionCentre}
      </button>
    </div>
    <canvas ref={canevas} className="gd-diagramme-canevas" role="img" aria-label={texte.projection} />
    {vue.calques.some(c => c.elevation.mode === "planimetrique" && c.objets.length > 0) && <p>{texte.altitude}</p>}
  </div>;
}

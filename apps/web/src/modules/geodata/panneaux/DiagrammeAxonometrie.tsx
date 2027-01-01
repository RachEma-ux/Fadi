import { poseNarrative, type Instant } from "../etat/pose-narrative";
import { RecitDiagramme, SansRecit, type NomDeCouche } from "./diagramme/RecitDiagramme";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import rotationGauche from "@tabler/icons/outline/rotate.svg";
import rotationDroite from "@tabler/icons/outline/rotate-clockwise.svg";
import zoomAvant from "@tabler/icons/outline/zoom-in.svg";
import zoomArriere from "@tabler/icons/outline/zoom-out.svg";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LecteurScene3D, type MesuresLecteur } from "../../../lib/moteur-3d/lecteur-scene";
import { geometrieDuLot, regrouperEnLots } from "../../../lib/moteur-3d/lots";
import { tablePicking, type TablePicking } from "../../../lib/moteur-3d/picking";
import { libererObjet } from "../../../lib/moteur-3d/ressources-gpu";
import { bordsDesObjets, materiauContour, seConfondAvecLeFond } from "../../../lib/moteur-3d/contour-clair";
import { creerMoteurWebGl2 } from "../../../lib/moteur-3d/webgl2";
import { choisirImpactVisible } from "../etat/selection-axonometrie";
import {
  DECLARATIONS_PLAN_FRAGMENT, DECLARATIONS_PLAN_SOMMET, EVALUER_PLAN_FRAGMENT, plansDesTriangles, TRANSFORMER_PLAN_SOMMET,
} from "../etat/profondeur-axonometrie";
import type { ObjetAxonometrie, RepereAxonometrie, VueAxonometrie } from "../etat/adaptateur-axonometrie";
import { animerEclatement, decalagesEclates } from "../etat/eclatement-diagramme";
import { MESSAGES_AXONOMETRIE as texte } from "./diagramme/messages";
import { PresentationEclatee, type PresentationCalquesEclates } from "./diagramme/PresentationEclatee";
import type { SectionsOuvertes } from "./diagramme/SectionPliable";
import { ReperesAxonometrie, type ReperesVue, usePlacementReperes } from "./diagramme/ReperesAxonometrie";
import { IconeTabler } from "./IconeTabler";

type Scene = Extract<VueAxonometrie, { etat: "disponible" }>;
declare global {
  interface Window {
    /** Mesures de l'aperçu ouvert (appels de dessin, triangles, temps de rendu), lues par la recette GDE-L13. */
    fadiMesuresDiagramme?: MesuresLecteur;
  }
}

type MotifRendu = "webgl2" | "contexte-perdu" | "rendu";

type Props = {
  vue: Scene;
  selection: string | null;
  selectionner(id: string | null): void;
  replier(motif: MotifRendu): void;
  nomDe: NomDeCouche;
  sections: SectionsOuvertes;
  reperes?: ReperesVue;
} & (
  | { presentation?: undefined; modifierPresentation?: undefined }
  | { presentation: PresentationCalquesEclates; modifierPresentation(presentation: PresentationCalquesEclates): void }
);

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
  const groupes: { id: string; rang: number; objet: THREE.Group }[] = [];
  const objets = new Map<string, { objet: ObjetAxonometrie; calque: THREE.Group }>();
  const tables = new Map<THREE.Object3D, TablePicking>();
  const raycast = new THREE.Raycaster();
  const coord = new THREE.Vector2();
  const boite = new THREE.Box3();
  const centre = new THREE.Vector3();
  const direction = new THREE.Vector3(1, -1, 1).normalize();
  const pixelVersVue = { value: new THREE.Vector4() };
  const vueVersProfondeur = { value: new THREE.Vector2() };
  let moteur: ReturnType<typeof creerMoteurWebGl2> | undefined;
  let orbite: OrbitControls | undefined;
  let observation: ResizeObserver | undefined;
  let animation: ReturnType<typeof animerEclatement> | undefined;
  let surbrillance: THREE.Mesh | undefined;
  let pointer: { id: number; x: number; y: number } | undefined;
  let reperes: { id: string; coucheId: string; point: THREE.Vector3 }[] = [];
  let poserRepere: ((id: string, point: readonly [number, number] | null) => void) | undefined;
  let voilerRepere: ((id: string, voile: boolean) => void) | undefined;
  let attente: ReturnType<typeof setTimeout> | undefined;
  let tolerance = 0;
  const projete = new THREE.Vector3();

  // Les repères gardent leur taille en pixels : ils sont posés au-dessus de l’image, à chaque rendu, d’après le
  // calque qui les porte. Ils suivent donc son écartement et disparaissent avec lui.
  function placer() {
    for (const { id, coucheId, point } of reperes) {
      const calque = groupes.find(g => g.id === coucheId)?.objet;
      if (!calque?.visible) { poserRepere?.(id, null); continue; }
      projete.copy(point).add(calque.position).applyMatrix4(lecteur.camera.matrixWorldInverse).applyMatrix4(lecteur.camera.projectionMatrix);
      const dedans = Math.abs(projete.x) <= 1 && Math.abs(projete.y) <= 1 && Math.abs(projete.z) <= 1;
      poserRepere?.(id, dedans ? [(projete.x + 1) / 2 * canvas.clientWidth, (1 - projete.y) / 2 * canvas.clientHeight] : null);
    }
    // Savoir ce qui passe devant demande un lancer de rayon par repère : une seule fois, la vue arrêtée.
    clearTimeout(attente);
    if (reperes.length) attente = setTimeout(voiler, 120);
  }
  function voiler() {
    if (!actif) return;
    monde.updateMatrixWorld();
    const versCamera = lecteur.camera.getWorldDirection(new THREE.Vector3()).negate();
    for (const { id, coucheId, point } of reperes) {
      const sien = groupes.find(g => g.id === coucheId);
      if (!sien?.objet.visible) continue;
      raycast.set(projete.copy(point).add(sien.objet.position).addScaledVector(versCamera, -tolerance), versCamera);
      const autres = groupes.filter(g => g !== sien && g.objet.visible).flatMap(g => [...tables.keys()].filter(m => m.parent === g.objet));
      // Au même niveau, le calque de rang supérieur est dessiné par-dessus ; sinon, seul compte ce qui est devant.
      voilerRepere?.(id, raycast.intersectObjects(autres).some(({ distance, object }) => distance > 2 * tolerance
        || (groupes.find(g => g.objet === object.parent)?.rang ?? -1) > sien.rang));
    }
  }
  lecteur.onRendu = placer;

  // Le canvas reçoit la vue orthographique complète. Les dimensions ici
  // sont celles du tampon WebGL et prennent aussi en compte le pixel ratio.
  lecteur.scene.onBeforeRender = (_, __, camera) => {
    const p = camera.projectionMatrix.elements;
    const v = camera.matrixWorldInverse.elements;
    // L’intersection est exprimée par rapport à l’origine de la scène.
    // Incorporer la translation caméra dans les constantes en double précision
    // évite de l’ajouter à la distance du plan dans le shader.
    pixelVersVue.value.set(2 / (canvas.width * p[0]!), 2 / (canvas.height * p[5]!),
      (-1 - p[12]!) / p[0]! - v[12]!, (-1 - p[13]!) / p[5]! - v[13]!);
    vueVersProfondeur.value.set(0.5 * p[10]!, 0.5 + 0.5 * (p[14]! + p[10]! * v[14]!));
  };

  function calculerProfondeur(materiau: THREE.MeshBasicMaterial) {
    materiau.onBeforeCompile = shader => {
      shader.uniforms["fadiPixelVersVue"] = pixelVersVue;
      shader.uniforms["fadiVueVersProfondeur"] = vueVersProfondeur;
      shader.vertexShader = DECLARATIONS_PLAN_SOMMET + shader.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\n" + TRANSFORMER_PLAN_SOMMET);
      shader.fragmentShader = DECLARATIONS_PLAN_FRAGMENT + shader.fragmentShader.replace("#include <logdepthbuf_fragment>",
        EVALUER_PLAN_FRAGMENT);
    };
  }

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
    const impacts = raycast.intersectObjects([...tables.keys()].filter(mesh => mesh.parent?.visible));
    selectionner(choisirImpactVisible(impacts, impact => {
      if (impact.faceIndex == null) return null;
      const id = tables.get(impact.object)?.resoudre(impact.faceIndex);
      return id != null && objets.has(id) ? id : null;
    }));
  }
  let restaurerAvantLiberation: (() => void) | undefined;
  function detruire() {
    if (!actif) return;
    actif = false;
    observation?.disconnect();
    canvas.removeEventListener("webglcontextlost", perdreContexte);
    canvas.removeEventListener("pointerdown", debut);
    canvas.removeEventListener("pointermove", deplacement);
    canvas.removeEventListener("pointerup", fin);
    canvas.removeEventListener("pointercancel", annulerClic);
    clearTimeout(attente);
    animation?.liberer();
    restaurerAvantLiberation?.();
    orbite?.dispose();
    lecteur.scene.remove(monde);
    libererObjet(monde);
    lecteur.liberer();
    if (window.fadiMesuresDiagramme === lecteur.mesures) delete window.fadiMesuresDiagramme;
    // Un canevas retiré garde son contexte jusqu’au ramasse-miettes, et le navigateur n’en admet qu’une quinzaine.
    // Un canevas encore affiché (changement de vue) réutilise le sien.
    const rendu = moteur;
    setTimeout(() => { if (rendu && !canvas.isConnected) rendu.forceContextLoss(); });
  }

  canvas.addEventListener("webglcontextlost", perdreContexte);
  try {
    moteur = creerMoteurWebGl2(canvas);
    // WebGL efface en noir opaque : le fond de la scène est celui que la feuille de style donne au canevas.
    lecteur.scene.background = new THREE.Color(getComputedStyle(canvas).backgroundColor);
  } catch {
    detruire();
    replier("webgl2");
    return null;
  }
  try {
    lecteur.installerMoteur(moteur, "webgl2");
    window.fadiMesuresDiagramme = lecteur.mesures;
    lecteur.camera = lecteur.parallele;
    lecteur.parallele.up.set(0, 0, 1);
    lecteur.scene.add(monde);
    const origine = origineLocale(vue);
    const { color: encre, backgroundColor: fond } = getComputedStyle(canvas);
    for (const calque of vue.calques) {
      const groupe = new THREE.Group();
      monde.add(groupe);
      groupes.push({ id: calque.coucheId, rang: calque.rang, objet: groupe });
      const maillages = calque.objets.map(objet => rapprocher(objet, origine));
      for (const objet of maillages) objets.set(objet.objetId, { objet, calque: groupe });
      for (const lot of regrouperEnLots(maillages, objet => objet.couleur + ":" + objet.opacite)) {
        const { couleur, opacite } = lot.maillages[0]!;
        const indexee = geometrieDuLot(lot);
        // Un sommet peut appartenir à plusieurs plans. Garder l’ordre original
        // des triangles permet à la table de désignation de rester valable.
        const geometrie = indexee.toNonIndexed();
        indexee.dispose();
        geometrie.setAttribute("fadiPlanTriangle", new THREE.BufferAttribute(plansDesTriangles(lot.maillages), 4));
        const materiau = new THREE.MeshBasicMaterial({
          color: couleur, opacity: opacite, transparent: opacite < 1, depthWrite: opacite === 1, side: THREE.DoubleSide,
        });
        calculerProfondeur(materiau);
        const mesh = new THREE.Mesh(geometrie, materiau);
        mesh.renderOrder = calque.rangVisible;
        groupe.add(mesh);
        if (opacite > 0 && seConfondAvecLeFond(couleur, opacite, fond)) {
          const contour = new THREE.LineSegments(bordsDesObjets(lot.maillages), materiauContour(encre));
          // Juste après sa surface, donc avant le calque suivant ; une surface translucide se dessine en second.
          contour.material.transparent = materiau.transparent;
          contour.renderOrder = calque.rangVisible + 0.5;
          groupe.add(contour);
        }
        tables.set(mesh, tablePicking(vue.referenceVerdict,
          lot.maillages.map(objet => ({ id: objet.objetId, triangles: objet.indices.length / 3 }))));
      }
    }
    const rangs = groupes.map(groupe => groupe.rang);
    const transition = animation = animerEclatement({
      maintenant: () => performance.now(),
      demander: f => requestAnimationFrame(f),
      annuler: id => cancelAnimationFrame(id),
    }, espacementM => {
      for (const groupe of groupes) groupe.objet.position.z = espacementM === 0 ? 0 : groupe.rang * espacementM;
      // La pose mémorisée correspond à l'image effectivement envoyée au moteur.
      try { lecteur.rendreImage(); }
      catch { detruire(); replier("rendu"); }
    });
    function espacer(espacementM: number, mouvementReduit: boolean): boolean {
      const decalages = decalagesEclates(rangs, espacementM);
      if (!decalages || decalages.some(z => !Number.isFinite(Math.fround(z)))) return false;
      return transition.fixer(espacementM, mouvementReduit);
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
      tolerance = rayon * 1e-6;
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
    const camera = lecteur.parallele;
    function capturer(espacementM: number) {
      const axe = camera.position.clone().sub(controle.target);
      return {
        cible: controle.target.clone(), position: camera.position.clone(), orientation: camera.quaternion.clone(), distance: axe.length(),
        zoom: camera.zoom, demiVue, near: camera.near, far: camera.far, espacementM,
        camera: {
          azimutDeg: THREE.MathUtils.radToDeg(Math.atan2(axe.y, axe.x)),
          elevationDeg: THREE.MathUtils.radToDeg(Math.atan2(axe.z, Math.hypot(axe.x, axe.y))),
          zoom: 1,
        },
      };
    }
    let initiale: ReturnType<typeof capturer> | undefined;
    restaurerAvantLiberation = () => {
      if (!initiale) return;
      // Ne pas appeler controle.update(), espacer() ni rendre() après retrait.
      controle.target.copy(initiale.cible);
      camera.position.copy(initiale.position);
      camera.quaternion.copy(initiale.orientation);
      camera.zoom = initiale.zoom;
      camera.near = initiale.near;
      camera.far = initiale.far;
      demiVue = initiale.demiVue;
      lecteur.echelleParallele = echellePourTaille(lecteur.largeur, lecteur.hauteur);
      lecteur.ajusterParallele();
      camera.updateMatrixWorld();
      for (const groupe of groupes) {
        groupe.objet.visible = true;
        groupe.objet.position.z = groupe.rang * initiale.espacementM;
      }
    };
    function raconter(instant: Instant | null, espacementM: number) {
      if (!actif || !vue.narration) return false;
      if (!instant && !initiale) return true;
      const depart = initiale ??= capturer(espacementM);
      const pose = instant ? poseNarrative(vue.narration.poses, instant, depart) : depart;
      const visibles = instant && new Set(instant.couches);
      for (const groupe of groupes) groupe.objet.visible = !visibles || visibles.has(groupe.id);
      if (surbrillance?.parent?.visible === false) selectionner(null);
      controle.target.copy(depart.cible);
      demiVue = depart.demiVue;
      lecteur.echelleParallele = echellePourTaille(lecteur.largeur, lecteur.hauteur);
      lecteur.ajusterParallele();
      if (instant) {
        const az = THREE.MathUtils.degToRad(pose.camera.azimutDeg);
        const el = THREE.MathUtils.degToRad(pose.camera.elevationDeg);
        camera.position.set(Math.cos(az)*Math.cos(el), Math.sin(az)*Math.cos(el), Math.sin(el))
          .multiplyScalar(depart.distance).add(depart.cible);
        camera.zoom = THREE.MathUtils.clamp(depart.zoom * pose.camera.zoom, controle.minZoom, controle.maxZoom);
      } else {
        camera.position.copy(depart.position);
        camera.zoom = depart.zoom;
        initiale = undefined;
      }
      camera.near = depart.near;
      camera.far = depart.far;
      camera.updateProjectionMatrix();
      controle.update();
      const ok = espacer(pose.espacementM, true);
      if (actif) lecteur.rendre();
      return ok;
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
    function reperer(liste: readonly RepereAxonometrie[], poser: NonNullable<typeof poserRepere>,
      voile: NonNullable<typeof voilerRepere>) {
      reperes = liste.map(({ annotation, position: [x, y, z] }) => ({ id: annotation.id, coucheId: annotation.coucheId,
        point: new THREE.Vector3(x - origine.x, y - origine.y, z - origine.z) }));
      poserRepere = poser;
      voilerRepere = voile;
      camera.updateMatrixWorld();
      placer();
    }
    return { reperer, raconter, cadrer, tourner, zoomer, choisir, espacer, selectionAuCentre: () => selectionAuPoint(0, 0), detruire };
  } catch {
    detruire();
    replier("rendu");
    return null;
  }
}

/** Ce module est chargé par l'aperçu lorsque la 3D a été demandée et autorisée. */
export function DiagrammeAxonometrie(props: Props) {
  return <VueAvecEclatement key={JSON.stringify([props.vue.diagrammeId, props.vue.revision])} {...props} />;
}

function VueAvecEclatement({ vue, nomDe, sections, selection, selectionner, replier, reperes, presentation, modifierPresentation }: Props) {
  const canevas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof monterScene>>(null);
  const nouvelleScene = useRef(true);
  const actions = useRef({ selectionner, replier });
  const [locale, modifierLocale] = useState<PresentationCalquesEclates>(() =>
    ({ espacementM: vue.espacementM, actif: vue.espacementM > 0 }));
  const [horsCapacite, signalerHorsCapacite] = useState(false);
  const [mouvementReduit, reduireMouvement] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const reglage = presentation ?? locale;
  const cibleM = reglage.actif ? reglage.espacementM : 0;
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    function appliquer() { reduireMouvement(media.matches); }
    media.addEventListener("change", appliquer);
    appliquer();
    return () => media.removeEventListener("change", appliquer);
  }, []);
  useLayoutEffect(() => { actions.current = { selectionner, replier }; }, [selectionner, replier]);
  useLayoutEffect(() => {
    const controle = monterScene(canevas.current!, vue, id => actions.current.selectionner(id),
      motif => actions.current.replier(motif));
    nouvelleScene.current = true;
    scene.current = controle;
    return () => {
      scene.current = null;
      controle?.detruire();
    };
  }, [vue]);
  useLayoutEffect(() => {
    if (!scene.current) return;
    signalerHorsCapacite(!scene.current.espacer(cibleM, nouvelleScene.current || mouvementReduit));
    nouvelleScene.current = false;
  }, [cibleM, mouvementReduit, vue]);
  useLayoutEffect(() => { scene.current?.choisir(selection); }, [selection, vue]);
  const placement = usePlacementReperes(vue, reperes);
  useLayoutEffect(() => { scene.current?.reperer(placement.places, placement.poser, placement.voiler); },
    [placement.places, placement.poser, placement.voiler, vue]);
  const [revisionManuelle, reprendre] = useState(0);
  const raconter = useCallback((instant: Instant | null) => {
    if (scene.current) signalerHorsCapacite(!scene.current.raconter(instant, cibleM));
  }, [cibleM]);
  function regler(p: PresentationCalquesEclates) {
    if (vue.narration) {
      raconter(null);
      reprendre(n => n + 1);
    }
    (modifierPresentation ?? modifierLocale)(p);
  }
  return <div data-gd-axonometrie>
    <div className="gd-axonometrie-scene">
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
      <div className="gd-axonometrie-image">
        <canvas ref={canevas} className="gd-diagramme-canevas" role="img" aria-label={texte.projection} />
        {reperes && <ReperesAxonometrie placement={placement} reperes={reperes} />}
      </div>
      {!!placement.absents.length && <p role="status" data-gd-reperes-absents>
        <span>{texte.reperesAbsents}</span> <span translate="no">{placement.absents.map(a => a.texte).join(", ")}</span></p>}
      {vue.calques.some(c => c.elevation.mode === "planimetrique" && c.objets.length > 0) && <p>{texte.altitude}</p>}
    </div>
    {vue.narration ? <RecitDiagramme key={revisionManuelle} auDebut={revisionManuelle === 0} narration={vue.narration} calques={vue.calques} nomDe={nomDe} sections={sections}
      reduit={mouvementReduit} appliquer={raconter} /> : <SansRecit calques={vue.calques} nomDe={nomDe} sections={sections} />}
    <PresentationEclatee presentation={reglage} modifier={regler}
      horsCapacite={horsCapacite} sections={sections} />
  </div>;
}

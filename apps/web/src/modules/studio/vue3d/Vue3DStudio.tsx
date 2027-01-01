/**
 * Vue 3D de Studio (chargée à la demande) : rendu three.js de la géométrie dérivée `studioMesh3d` du brouillon courant
 * (non enregistré compris), dans le repère `local-3d` (z vers le haut, mètres). Deux navigations : orbite (orbite,
 * panoramique, zoom) ou plan (vue de dessus orthographique, panoramique et zoom) — bascule « Vue en plan (3D) », Maj+G.
 * Les objets non extrudés sont dessinés à plat (z = 0) et comptés. Sans WebGL, la vue l'annonce et garde le décompte.
 *
 * Volume libre (A.3-02) : avec l'outil Boîte, un clic sur la grille (z = 0) donne l'origine, puis les dimensions sont
 * saisies ; Prisme sur profil copie le contour d'une polyligne fermée, posé à la cote saisie ; un clic sur un solide
 * libre (ou la liste des solides) le sélectionne pour le déplacer (dx, dy, dz) ou le supprimer. Chaque geste passe par
 * les commandes `studio.solide.*` du brouillon ; aucun geste de navigation ne modifie le document.
 * Pousser / tirer interactif (geste à la SketchUp, `pousser-tirer.ts`) : avec l'outil « Pousser / tirer la face », la face
 * survolée s'allume ; on la glisse (ou clic, déplacer, clic) le long de sa normale avec un aperçu du volume, accrochée
 * aux plans des faces parallèles et au sol, sinon au centimètre ; une distance tapée est exacte, un double-clic répète
 * la dernière, Échap annule. Hors d'une face, le glisser reste l'orbite. Le geste n'envoie que les commandes existantes
 * (`studio.solide.face-decaler`, `studio.objet.extruder`).
 * Lot F1 : le prisme demande sa relation à la polyligne (référence liée, associé, copie indépendante) et sa direction
 * (+Z, −Z, vecteur) ; le solide sélectionné se modifie par ses faces (pousser / tirer, diviser), pivote autour de son axe
 * vertical, et son lien au profil (relation, état « à jour » ou « à résoudre ») est affiché et se résout explicitement.
 * Un solide lié à résoudre n'a pas de volume évalué : sa dernière géométrie reste dessinée, marquée comme telle.
 * Lot F2 : l'outil « Booléen exact » (`PanneauBooleen`) calcule union, différence ou intersection de deux solides par le
 * noyau exact (Worker OCCT chargé à l'activation de l'outil) ; les solides exacts sont dessinés depuis le maillage du
 * noyau conservé dans le document (aucun noyau chargé pour les afficher), désignables et supprimables.
 * X.1-05 : surfaces libres NURBS (`PanneauSurfaces`) — créer une grille de pôles, modifier un pôle et son poids (liste
 * ou clic sur son repère), épaissir en solide exact par le noyau (surface conservée) ; nappe dessinée depuis le
 * maillage d'affichage dérivé, polygone de contrôle et pôles de la surface sélectionnée.
 * Coupe horizontale (A.3-07, Maj+K) : `couperStudio` à la cote saisie, dessinée en surimpression dérivée, non
 * modifiable, chaque contour rattaché à son solide. Studio n'importe aucun module de l'Atelier.
 * Maillage en tâche de fond (D.1/D.2, `taches/`) : le maillage tourne dans le groupe de Workers ; le maillage
 * précédent reste affiché jusqu'au suivant et un maillage remplacé n'est jamais affiché. Ressources GPU libérées à
 * chaque reconstruction et au démontage (`ressources-gpu.ts`, D.3-02) ; compteurs exposés sur le canevas.
 *
 * Projections versionnées et invalidation minimale (lot C.2, `projections.ts` du modèle) : entre le document du cache
 * et le document courant, `projectionsAInvalider` désigne les seuls objets à remailler (et leurs dépendants : hôte et
 * ouvertures d'un mur, cotes liées, objets visés par une apparence) ; le Worker ne maille qu'eux
 * (`maillage.3d.objets`), les autres morceaux sont repris du cache, et l'assemblage rend exactement `studioMesh3d`.
 * Reconstruction complète quand l'exactitude l'exige (calques modifiés, ampleur). Côté GPU (`scene-rendu.ts`), chaque
 * objet three.js est rangé sous la clé de contenu de son morceau et son aspect : seuls les objets dont la signature
 * change sont reconstruits (et les remplacés libérés) ; murs et volumes extrudés sont fusionnés en lots stables dont la
 * table de désignation (`picking.ts`) résout un clic vers le bon identifiant, jamais vers un objet supprimé.
 *
 * Visualisation (lot E.5, `scenes/`) : scènes enregistrées (caméra relevée de la vue, calques montrés, mode
 * d'affichage), rappelées sans modifier le modèle ; apparence d'affichage (couleur, finition) d'un calque ou d'un
 * objet, appliquée au rendu seulement ; « Exporter le rendu PNG » : image du canevas WebGL avec sa provenance (bloc
 * `iTXt` : étude, variante, révision affichée, scène, date, « rendu du modèle »). La barre transmet ses outils
 * `studio.scene.*` / `studio.apparence.*` et la commande `exporter-png` par `demande`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mesurerRendu3d } from "../chargement/mesures-studio";
import {
  couperStudio, projectionsAInvalider, studioAssemblerMaillage, studioDocumentToutVisible, studioFiltrerMaillageScene, studioFusionnerMorceaux, studioMaillerObjets,
  studioLienSolide, studioNomFichierRendu, studioProvenanceRendu, studioScenes, studioValeurCoteFace, studioVersionProjection, studioVolumeSolide, type StudioSolid,
  type StudioCacheMaillage, type StudioCameraScene, type StudioCommand, type StudioCoupe, type StudioDocument, type StudioFinitionAffichage, type StudioInvalidation, type StudioMesh3d,
  type StudioModeAffichage, type StudioMorceauMaillage, type StudioScene, accord } from "@parcours/atelier-model";
import { decompte3d } from "./decompte-3d";
import { useDocumentDeCalcul } from "../taches/document-de-calcul";
import { empreinteDe } from "../taches/empreinte";
import { useTache } from "../taches/useTache";
import { MESSAGES_TACHE } from "../taches/messages";
import { compteGpu, libererObjet, libererTexturesPartagees, texturesPartagees, vider } from "../../../lib/moteur-3d/ressources-gpu";
import { compterReconstruits, impactDe, SceneRendu } from "./scene-rendu";
import { rendreVisible3d } from "./visibilite-rendu-3d";
import { entreesArchitecture, entreesContenu, entreesLibres, type Lecture } from "./entrees-scene";
import { designer } from "../../../lib/moteur-3d/picking";
import { creerMoteurWebGl2 } from "../../../lib/moteur-3d/webgl2";
import { basculerMembre, commandeDeplacerGroupe, commandeEchelleGroupe, commandePivoterGroupe, commandeSupprimerGroupe, membresGroupe } from "./groupe-3d";
import {
  descriptionReduction, ETAT_QUALITE_INITIAL, observerTrame, paliersApplicables, PALIERS_QUALITE, rapportPixels, reglageEffectif, reglageQualite,
  type CapacitesRendu, type EtatQualite, type ReglageQualite,
} from "./qualite-rendu";
import { PresentationSansMsaa } from "./presentation";
import { CouvertureTypes3d } from "./CouvertureTypes3d";
import { etatProjection3d, LIBELLES_DOMAINES, type SourceProjection } from "./etat-projection";
import { traceGeste } from "../taches/trace-geste";
import { architectureDesignable, estOuverture, solidesDesignables } from "./designation";
import { NomObjet } from "../NomObjet";
import { nomsObjets } from "../noms-objets";
import { Icon } from "../../../components/Icon";
import { estSelectionnable } from "../planche2d/calques";
import { NOMBRES } from "../../../lib/i18n";
import {
  AXES_PIVOT, auCentimetre, BOITE_VIDE, commandeBoite, commandeCoteFace, commandeDeplacementSolide, commandeDivision, descriptionCoteFace, commandeEchelle3d, commandeFace, commandePivot, commandePrisme, commandeResolution, DEPLACEMENT_VIDE,
  type AxePivot,
  descriptionLien, descriptionSolide, FACE_VIDE, facesDe, PRISME_VIDE, profilsFermes, RELATIONS_PRISME,
  type ValeursBoite, type ValeursDeplacement, type ValeursFace, type ValeursPrisme,
} from "./volume-libre";
import { CLE_PROVENANCE_PNG, dimensionsPng, insererTextePng } from "./scenes/png";
import {
  apercuPousser, centreFace, cleFace, commandePousserTirer, facesPoussables, inferer, lireDistanceSaisie, positionSurNormale, toucherFace,
  type FacePoussable, type P3, type Rayon,
} from "./pousser-tirer";
import { descriptionOperande, PanneauBooleen } from "./PanneauBooleen";
import { PanneauSurfaces } from "./PanneauSurfaces";
import { PanneauSubdivisions } from "./PanneauSubdivisions";
import { descriptionSubdivision } from "./surfaces-ui";
import { descriptionSurface } from "./surfaces-ui";
import { PanneauVisualisation } from "./scenes/PanneauVisualisation";
import {
  calquesVisualisation, cameraScene, commandeApparence, commandeMiseAJourScene, commandeNouvelleScene, commandeRetraitApparence, commandeSuppressionScene,
  apparenceDe, hautCamera, MODE_INITIAL, prochainNomScene, type DemandeVue3d,
} from "./scenes/scenes-ui";
import "./vue3d.css";
import { choisirMoteur3d, texteMoteur3d, type AccesGpu, type ChoixMoteur3d } from "./moteur-3d";
import { useNommeRevision } from "../variante/NomRevision";

export type Navigation3d = "orbite" | "plan";

export interface Vue3DStudioProps {
  doc: StudioDocument;
  /** Outil actif de la barre (les outils `studio.solide.*` agissent ici). */
  outil?: string;
  modifiable?: boolean;
  navigation?: Navigation3d;
  /** Coupe horizontale affichée. */
  coupe?: boolean;
  /** Solide libre sélectionné. */
  selection?: string | null;
  /** Calque des solides créés (absent : calque implicite). */
  layerId?: string;
  surSelection?: (id: string | null) => void;
  /** Applique un lot au brouillon ; faux si le modèle le refuse (l'éditeur affiche le refus). */
  surCommandes?: (cs: StudioCommand[]) => boolean;
  /** Mur ou ouverture sélectionné(e) (A.4) : même identifiant que sur la planche 2D. */
  selectionArchitecture?: string | null;
  surSelectionArchitecture?: (id: string | null) => void;
  /** Outil de visualisation ou commande `exporter-png` transmis par la barre ; `surDemandeTraitee` le consomme. */
  demande?: DemandeVue3d | null;
  surDemandeTraitee?: () => void;
  /** Passage orbite / plan demandé par le rappel d'une scène (perspective / orthographique). */
  surNavigation?: (n: Navigation3d) => void;
  /** Provenance du rendu : étude, variante, révision affichée ; `nonEnregistre` : le brouillon diffère de la révision. */
  provenance?: { etude: { id: string; nom: string }; variante: { id: string; nom: string }; revisionId: string; nonEnregistre: boolean; auteur?: { id: string; email: string } | null };
  /**
   * Espace de travail : panneaux de la vue (saisie des solides, solides libres, murs et ouvertures, scènes et rendus,
   * coupe) rendus dans ce conteneur du panneau latéral (portail React : l'état reste celui de la vue). Absent : sous la vue.
   */
  hotePanneaux?: HTMLElement | null;
  /** Panneau « Scènes, apparence et rendus » montré (domaine Visualisation, rendu et immersion) ; vrai par défaut. */
  visualisation?: boolean;
  /** La vue remplit la hauteur de son conteneur (canevas de l'espace de travail) au lieu d'un rapport fixe. */
  remplir?: boolean;
  /**
   * Session en direct (Issue #283) : caméra du présentateur à poser (suivi), réappliquée quand `n` change. Une caméra
   * orthographique demande la navigation « plan », une perspective l'orbite (`surNavigation`).
   */
  cameraPartagee?: { camera: StudioCameraScene; n: number } | null;
  /** Caméra de cette vue déplacée (navigation) : le présentateur la partage. */
  surCameraLocale?: (c: StudioCameraScene) => void;
  /** Pointeur de cette vue dans le repère `local-3d` (premier objet touché, sinon le sol z = 0) ; null quand il sort. */
  surPointeur3d?: (p: { x: number; y: number; z: number } | null) => void;
  /** Pointeurs des autres participants (session en direct) : marques nommées, jamais une donnée du document. */
  pointeurs3d?: readonly { userId: string; nom: string; x: number; y: number; z: number }[];
  /**
   * Illustration depuis la vue (lot F) : rendu du modèle capturé (PNG portant sa provenance `fadi:rendu`), transmis à
   * l'espace de travail qui ouvre la boîte « Illustration ». Rien n'est envoyé ni modifié ici.
   */
  surIllustration?: (c: { png: Uint8Array; provenance: ReturnType<typeof studioProvenanceRendu> }) => void;
}

interface Moteur {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  perspective: THREE.PerspectiveCamera;
  plan: THREE.OrthographicCamera;
  camera: THREE.Camera;
  controls: OrbitControls | null;
  contenu: THREE.Group;
  libres: THREE.Group;
  /** Murs (vides compris) et ouvertures (A.4), désignables. */
  architecture: THREE.Group;
  surimpression: THREE.Group;
  /** Aperçu du pousser / tirer (face survolée, face déplacée), jamais une donnée du document. */
  apercu: THREE.Group;
  /** Pointeurs des autres participants (session en direct). */
  presence: THREE.Group;
  /** Scènes de rendu incrémentales (C.2) des trois groupes. */
  rendus: { contenu: SceneRendu; libres: SceneRendu; architecture: SceneRendu };
  /** Dégradation sûre sous charge (TR-EX-057) : état de la politique, réglage appliqué, présentation sans MSAA. */
  qualite: EtatQualite;
  reglage: ReglageQualite;
  presentation: PresentationSansMsaa | null;
  /** Vrai pendant l'export PNG : la qualité complète est tenue, la politique n'observe pas. */
  qualiteTenue: boolean;
  /** Charge simulée (ms ajoutées à chaque rendu) : recette seulement (`__fadiVue3d.charge`), nulle sinon. */
  charge: number;
  appliquerQualite: (r: ReglageQualite) => void;
  rendre: () => void;
  /** Caméra déplacée (navigation, rappel) : la scène active est réévaluée. */
  surCamera: () => void;
}

/**
 * Leviers de la dégradation sûre (TR-EX-057, `qualite-rendu.ts`) : la scène de la vue (lumière hémisphérique et soleil
 * sans ombre portée) ne calcule aucune ombre — le palier « ombres » est donc sans objet et sauté ; résolution de
 * présentation (rapport de pixels) et anti-crénelage (`presentation.ts`) sont actionnés.
 */
const CAPACITES_RENDU: CapacitesRendu = Object.freeze({ ombres: false, antiCrenelage: true });

/** Teinte d'une personne (même suite que la surimpression 2D) : complète son nom, ne le remplace jamais. */
const TEINTES_PRESENCE = ["#b4005a", "#005fb4", "#007a3d", "#8a4b00", "#5a2db4", "#00707a"];
const teintePresence = (userId: string) => TEINTES_PRESENCE[[...userId].reduce((n, c) => n + c.charCodeAt(0), 0) % TEINTES_PRESENCE.length]!;

const nombre = (v: number) => v.toLocaleString(NOMBRES, { maximumFractionDigits: 3 });

/** Maillage affiché tant que le premier calcul n'est pas rendu (rien n'est cadré dessus). */
const MAILLAGE_VIDE: StudioMesh3d = Object.freeze({
  frame: "local-3d", units: "m", source: { frame: "local-2d", conversion: "(x, y) → (x, y, z)" }, solids: [], outlines: [], nonExtruded: 0, hidden: 0, bounds: null,
}) as StudioMesh3d;

/** Caméra relevée de la vue (repère de rendu = `local-3d`, conversion `cameraScene`). */
function cameraCourante(m: Moteur): StudioCameraScene {
  const t = m.controls?.target ?? new THREE.Vector3();
  if (m.camera === m.plan) return cameraScene("orthographic", m.plan.position, t, (m.plan.top - m.plan.bottom) / m.plan.zoom);
  return cameraScene("perspective", m.perspective.position, t, m.perspective.fov);
}

/** Pose une caméra enregistrée sur la caméra active (la navigation correspondante est déjà posée). */
function poserCamera(m: Moteur, c: StudioCameraScene) {
  const distance = Math.hypot(c.position.x - c.target.x, c.position.y - c.target.y, c.position.z - c.target.z);
  if (c.projection === "orthographic") {
    const el = m.renderer.domElement, aspect = Math.max(el.width, 1) / Math.max(el.height, 1), demi = c.height / 2;
    Object.assign(m.plan, { left: -demi * aspect, right: demi * aspect, top: demi, bottom: -demi, zoom: 1, near: 0.01, far: Math.max(distance * 10, 1000) });
    const haut = hautCamera(c.position, c.target);
    m.plan.position.set(c.position.x, c.position.y, c.position.z);
    m.plan.up.set(haut.x, haut.y, haut.z);
    m.plan.lookAt(c.target.x, c.target.y, c.target.z);
    m.plan.updateProjectionMatrix();
  } else {
    m.perspective.fov = c.fov;
    m.perspective.position.set(c.position.x, c.position.y, c.position.z);
    m.perspective.near = Math.max(distance / 1000, 0.001); m.perspective.far = Math.max(distance * 100, 1000);
    m.perspective.updateProjectionMatrix();
  }
  m.controls?.target.set(c.target.x, c.target.y, c.target.z);
  m.controls?.update();
  m.rendre();
}

/** Surimpression dérivée de la coupe : segments à la cote du plan, toujours visibles, jamais sélectionnables. */
/** Geste de pousser / tirer en cours : face saisie, point et position de départ le long de la normale, distance. */
interface GestePousser {
  face: FacePoussable;
  point: P3;
  s0: number;
  distance: number;
  reference: string | null;
  /** « glisser » : bouton tenu ; « suivi » : après un clic, la face suit le pointeur jusqu'au clic suivant. */
  mode: "glisser" | "suivi";
  x0: number;
  y0: number;
  /** Position du pointeur dans le canevas (étiquette de distance). */
  ecran: { x: number; y: number };
}
interface GestionPousser {
  enGeste: () => boolean;
  bas: (e: PointerEvent) => boolean;
  bouge: (e: PointerEvent) => void;
  haut: (e: PointerEvent) => boolean;
  double: (e: MouseEvent) => void;
}
const ecranDe = (m: Moteur, e: { clientX: number; clientY: number }) => {
  const r = m.renderer.domElement.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

/** Triangles d'un polygone plan (projeté sur son plan, triangulé par three) : remplissage de l'aperçu. */
function remplissagePolygone(pts: readonly P3[], n: P3): THREE.BufferGeometry {
  const N = new THREE.Vector3(n.x, n.y, n.z).normalize();
  const a = Math.abs(N.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(a, N).normalize(), v = new THREE.Vector3().crossVectors(N, u);
  const plans = pts.map((p) => { const w = new THREE.Vector3(p.x, p.y, p.z); return new THREE.Vector2(w.dot(u), w.dot(v)); });
  const tri = THREE.ShapeUtils.triangulateShape(plans, []);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z])), 3));
  g.setIndex(tri.flat());
  return g;
}

/** Aperçu du pousser / tirer : face visée allumée (rouge si refusée), ou face d'arrivée et volume balayé du geste. */
function construireApercu(m: Moteur, visee: FacePoussable | null, geste: GestePousser | null) {
  vider(m.apercu);
  const face = geste?.face ?? visee;
  if (!face) return;
  const couleur = face.refus ? 0xc0392b : 0x1f6feb;
  const ligne = (pts: readonly P3[], c: number, fermee = true) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    const l = fermee ? new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: c, depthTest: false })) : new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, depthTest: false }));
    l.renderOrder = 10;
    m.apercu.add(l);
  };
  const remplir = (pts: readonly P3[], n: P3, opacite: number) => {
    const mat = new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: opacite, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const o = new THREE.Mesh(remplissagePolygone(pts, n), mat);
    o.renderOrder = 9;
    m.apercu.add(o);
  };
  if (!geste) { remplir(face.polygone, face.normale, 0.3); ligne(face.polygone, couleur); return; }
  const { depart, arrivee } = apercuPousser(face, geste.distance);
  ligne(depart, 0x6b7a80);
  remplir(arrivee, face.normale, 0.35);
  ligne(arrivee, couleur);
  if (geste.distance !== 0) {
    // Faces balayées (volume ajouté ou retiré) et arêtes qui relient la face de départ à la face d'arrivée.
    for (let i = 0; i < depart.length; i++) {
      const j = (i + 1) % depart.length, quad = [depart[i]!, depart[j]!, arrivee[j]!, arrivee[i]!];
      const e1 = new THREE.Vector3(quad[1]!.x - quad[0]!.x, quad[1]!.y - quad[0]!.y, quad[1]!.z - quad[0]!.z), e2 = new THREE.Vector3(quad[3]!.x - quad[0]!.x, quad[3]!.y - quad[0]!.y, quad[3]!.z - quad[0]!.z);
      const nq = new THREE.Vector3().crossVectors(e1, e2);
      if (nq.lengthSq() > 0) remplir(quad, { x: nq.x, y: nq.y, z: nq.z }, 0.15);
    }
    ligne(depart.flatMap((p, i) => [p, arrivee[i]!]), couleur, false);
  }
}

function construireCoupe(m: Moteur, coupe: StudioCoupe | null) {
  vider(m.surimpression);
  if (!coupe || !coupe.segments.length) return;
  const z = coupe.source.plan.z;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(coupe.segments.flatMap((s) => [s.start.x, s.start.y, z, s.end.x, s.end.y, z])), 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc0392b, depthTest: false }));
  l.renderOrder = 10;
  m.surimpression.add(l);
}

function emprise(mesh: StudioMesh3d) {
  const b = mesh.bounds ?? { min: { x: -5, y: -5, z: 0 }, max: { x: 5, y: 5, z: 0 } };
  const centre = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
  return { b, centre, taille: Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, 1) };
}

function cadrer(m: Moteur, mesh: StudioMesh3d) {
  const { b, centre, taille } = emprise(mesh);
  if (m.camera === m.plan) {
    const el = m.renderer.domElement, aspect = Math.max(el.width, 1) / Math.max(el.height, 1);
    const demi = Math.max(b.max.y - b.min.y, (b.max.x - b.min.x) / aspect, 2) * 0.6;
    Object.assign(m.plan, { left: -demi * aspect, right: demi * aspect, top: demi, bottom: -demi, zoom: 1, near: 0.01, far: taille * 100 + 1000 });
    m.plan.position.set(centre.x, centre.y, b.max.z + taille * 10 + 10);
    m.plan.up.set(0, 1, 0);
    m.plan.lookAt(centre.x, centre.y, 0);
    m.plan.updateProjectionMatrix();
    m.controls?.target.set(centre.x, centre.y, 0);
  } else {
    m.controls?.target.copy(centre);
    m.perspective.position.set(centre.x + taille * 1.2, centre.y - taille * 1.6, centre.z + taille * 1.1);
    m.perspective.near = taille / 1000; m.perspective.far = taille * 100;
    m.perspective.updateProjectionMatrix();
  }
  m.controls?.update();
  m.rendre();
}

/** Contrôles de la caméra active : orbite complète, ou plan (rotation coupée, glisser = panoramique). */
function poserControles(m: Moteur, navigation: Navigation3d) {
  m.controls?.dispose();
  m.camera = navigation === "plan" ? m.plan : m.perspective;
  const c = new OrbitControls(m.camera, m.renderer.domElement);
  if (navigation === "plan") {
    c.enableRotate = false;
    c.screenSpacePanning = true;
    c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
  }
  c.addEventListener("change", m.rendre);
  c.addEventListener("change", m.surCamera);
  m.controls = c;
}

/** Plan de maillage d'un document : cache de départ, invalidation, objets à mailler (null : tous). */
interface PlanMaillage { doc: StudioDocument; base: StudioCacheMaillage | null; invalidation: StudioInvalidation; ids: string[] | null }
/** Maillage assemblé : cache par objet, maillage complet, révision d'entrée et bilan du remaillage. */
interface Assemble { cache: StudioCacheMaillage; mesh: StudioMesh3d; revision: string; remailles: number; invalidation: StudioInvalidation }
/** Plans gardés en attente de leur résultat (une rafale de commandes en périme la plupart). */
const PLANS_GARDES = 16;
let sansCle = 0;

/** Impact d'un rayon three.js (objet seul, triangle d'un lot, exemplaire instancié — C.2-02) : `impactDe`. */
const impact = impactDe;

/** Centre à l'écran (coordonnées client) de l'objet `id` du maillage affiché ; null s'il n'est pas affiché. */
function centreEcran(m: Moteur, mesh: StudioMesh3d, id: string): { x: number; y: number } | null {
  const e = [...mesh.solids, ...(mesh.freeSolids ?? []), ...(mesh.exacts ?? []), ...(mesh.surfaces ?? []), ...(mesh.subdivisions ?? []), ...(mesh.architecture ?? []), ...(mesh.occurrences ?? [])].find((x) => x.id === id);
  if (!e || !e.vertices.length) return null;
  const b = new THREE.Box3().setFromPoints(e.vertices.map((v) => new THREE.Vector3(v.x, v.y, v.z)));
  const c = b.getCenter(new THREE.Vector3()).project(m.camera);
  const r = m.renderer.domElement.getBoundingClientRect();
  return { x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
}

function Champ({ nom, libelle, valeur, surValeur, requis = true }: { nom: string; libelle: string; valeur: number; surValeur: (v: number) => void; requis?: boolean }) {
  return <label>{libelle}
    <input type="number" step="any" required={requis} name={nom} value={Number.isFinite(valeur) ? valeur : ""} onChange={(e) => surValeur(e.target.value === "" ? Number.NaN : e.target.valueAsNumber)} />
  </label>;
}

export function Vue3DStudio({ doc, outil, modifiable = false, navigation = "orbite", coupe = false, selection = null, layerId, surSelection, surCommandes, selectionArchitecture = null, surSelectionArchitecture, demande = null, surDemandeTraitee, surNavigation, provenance, hotePanneaux, visualisation: avecVisualisation = true, remplir = false, cameraPartagee = null, surCameraLocale, surPointeur3d, pointeurs3d, surIllustration }: Vue3DStudioProps) {
  const hote = useRef<HTMLDivElement>(null);
  const moteur = useRef<Moteur | null>(null);
  const cadre = useRef(false);
  /** Objet à cadrer dès que le maillage le porte. */
  const aCadrer = useRef<string | null>(null);
  const [indisponible, setIndisponible] = useState(false);
  // Moteur (TR-EX-056) : WebGL2 par défaut ; WebGPU demandé en option, repli WebGL2 déclaré avec sa raison (`moteur-3d.ts`).
  const [webgpuDemande, setWebgpuDemande] = useState(false);
  const [choix3d, setChoix3d] = useState<ChoixMoteur3d>({ demande: "webgl2", moteur: "webgl2", repli: null });
  useEffect(() => {
    let actif = true;
    void choisirMoteur3d(webgpuDemande ? "webgpu" : "webgl2", typeof navigator !== "undefined" ? (navigator as Navigator & { gpu?: AccesGpu }).gpu : undefined).then((c) => { if (actif) setChoix3d(c); });
    return () => { actif = false; };
  }, [webgpuDemande]);
  const [boite, setBoite] = useState<ValeursBoite>(BOITE_VIDE);
  const [prisme, setPrisme] = useState<ValeursPrisme>(PRISME_VIDE);
  const [deplacement, setDeplacement] = useState<ValeursDeplacement>(DEPLACEMENT_VIDE);
  const [face, setFace] = useState<ValeursFace>(FACE_VIDE);
  const [division, setDivision] = useState<ValeursFace>(FACE_VIDE);
  // Cote de face 3D (INV-013) : deux faces du solide choisi ; `rattacher` = identifiant d'une cote existante à rattacher.
  const [coteFaces, setCoteFaces] = useState<{ a: string; b: string; rattacher: string }>({ a: "", b: "", rattacher: "" });
  const [pivot, setPivot] = useState(Number.NaN);
  // A.3-03 : axe du pivot (vertical ou axes horizontaux du solide) et échelle 3D (point fixe en plan, facteur).
  const [axePivot, setAxePivot] = useState<AxePivot>("z");
  const [echelle3d, setEchelle3d] = useState({ x: Number.NaN, y: Number.NaN, facteur: Number.NaN });
  // EX-005 : groupe de solides libres édités ensemble (sélection de l'éditeur, jamais une donnée du document).
  const [groupe, setGroupe] = useState<ReadonlySet<string>>(() => new Set());
  const [groupeDeplacement, setGroupeDeplacement] = useState(DEPLACEMENT_VIDE);
  const [groupeRotation, setGroupeRotation] = useState({ x: Number.NaN, y: Number.NaN, angle: Number.NaN });
  const [groupeEchelle, setGroupeEchelle] = useState({ x: Number.NaN, y: Number.NaN, facteur: Number.NaN });
  const [coteCoupe, setCoteCoupe] = useState(Number.NaN);
  // X.1-05 : pôle choisi de la surface sélectionnée (liste du panneau ou clic sur son repère).
  const [poleSurface, setPoleSurface] = useState<{ i: number; j: number } | null>(null);
  // Sommet de contrôle choisi de la surface de subdivision sélectionnée.
  const [sommetSubdivision, setSommetSubdivision] = useState<number | null>(null);
  const [erreur, setErreur] = useState("");
  // Visualisation (lot E.5) : scène choisie, calques montrés par la vue (null : visibilité du dessin), mode, apparence.
  const [sceneChoisie, setSceneChoisie] = useState<string | null>(null);
  const [calquesMontres, setCalquesMontres] = useState<string[] | null>(null);
  const [mode, setMode] = useState<StudioModeAffichage>(MODE_INITIAL);
  const [nomScene, setNomScene] = useState("");
  const [cibleApparence, setCibleApparence] = useState("");
  const [couleur, setCouleur] = useState("#888888");
  const [finition, setFinition] = useState<StudioFinitionAffichage | "">("");
  const [statut, setStatut] = useState("");
  const [cameraVersion, setCameraVersion] = useState(0);
  // Palier de qualité appliqué (TR-EX-057) : l'indicateur « Qualité d'affichage réduite » le suit.
  const [palierQualite, setPalierQualite] = useState(0);
  const enAttente = useRef<StudioScene | null>(null);
  // Session en direct : la dernière fonction de partage, et un garde pendant qu'on pose la caméra suivie (aucun écho).
  const surCameraLocaleRef = useRef(surCameraLocale);
  surCameraLocaleRef.current = surCameraLocale;
  const applicationPartagee = useRef(false);
  const surPointeur3dRef = useRef(surPointeur3d);
  surPointeur3dRef.current = surPointeur3d;
  const pointeurs3dRef = useRef(pointeurs3d);
  pointeurs3dRef.current = pointeurs3d;
  const etiquettes = useRef(new Map<string, HTMLElement>());
  // La scène active ne se réévalue au fil de la navigation que lorsqu'une scène est choisie et montrée.
  const suiviCamera = useRef(false);
  // Maillage en tâche de fond (D.2) : avec une scène montrée, le Worker maille le document « tous calques affichés »
  // (copie de vue, mémorisée pour garder la même empreinte), puis la scène ne garde que ses calques (`studioFiltrerMaillageScene`).
  const montreScene = calquesMontres !== null;
  const docMaillage = useDocumentDeCalcul(useMemo(() => (montreScene ? studioDocumentToutVisible(doc) : doc), [doc, montreScene]));
  const empreinte = empreinteDe(docMaillage);
  // Invalidation minimale (C.2) : plan de maillage du document courant, relatif au dernier cache assemblé ; le Worker ne
  // maille que les objets invalidés (tous pour une reconstruction complète). Plans gardés par révision, le temps que leur
  // résultat arrive.
  const base = useRef<Assemble | null>(null);
  const plans = useRef(new Map<string, PlanMaillage>());
  const plan = useMemo<PlanMaillage>(() => {
    const b = base.current;
    const invalidation = projectionsAInvalider(b?.cache.doc ?? null, docMaillage);
    return { doc: docMaillage, base: b?.cache ?? null, invalidation, ids: invalidation.complet ? null : invalidation.ids };
  }, [docMaillage]);
  // Révision source de chaque plan (EX-051) : révision serveur de la variante au moment de la demande et brouillon.
  const sourceCourante: SourceProjection = { revisionServeur: provenance?.revisionId ?? "", brouillon: provenance?.nonEnregistre ?? false, revisionSession: empreinte.revision };
  const sources = useRef(new Map<string, SourceProjection>());
  // Même géométrie sous une révision plus récente (couleur, scène) : sa source suit.
  sources.current.set(empreinte.revision, sourceCourante);
  if (!plans.current.has(empreinte.revision)) {
    plans.current.set(empreinte.revision, plan);
    for (const k of plans.current.keys()) if (plans.current.size > PLANS_GARDES) { plans.current.delete(k); sources.current.delete(k); }
  }
  const maillage = useTache<{ document: StudioDocument; ids: string[] | null }, StudioMorceauMaillage[]>(
    { cle: "studio.maillage-3d", classe: "fond", nature: "maillage.3d.objets", charge: { document: docMaillage, ids: plan.ids }, empreinte },
    { initial: () => studioMaillerObjets(docMaillage, plan.ids) },
  );
  const dernier = useRef<Assemble | null>(null);
  const assemble = useMemo<Assemble | null>(() => {
    const p = maillage.revision === null ? undefined : plans.current.get(maillage.revision);
    if (!maillage.valeur || !p || maillage.revision === null) return dernier.current;
    const cache = studioFusionnerMorceaux(p.base, p.doc, p.invalidation, maillage.valeur);
    return { cache, mesh: studioAssemblerMaillage(p.doc, cache.morceaux), revision: maillage.revision, remailles: maillage.valeur.length, invalidation: p.invalidation };
  }, [maillage.valeur, maillage.revision]);
  dernier.current = assemble;
  useEffect(() => { if (assemble) base.current = assemble; }, [assemble]);
  // OrbitControls accroche un écouteur au `document` et le retire de la racine de son canevas : à la fermeture, React
  // détache le DOM avant les nettoyages de `useEffect`, la racine n'est plus le document et l'écouteur resterait,
  // retenant contrôles et canevas (TEST-037). Le nettoyage d'un effet de mise en page passe avant ce détachement.
  useLayoutEffect(() => () => { moteur.current?.controls?.disconnect(); }, []);
  const brut = assemble?.mesh ?? MAILLAGE_VIDE;
  const version = useMemo(() => (assemble ? studioVersionProjection(assemble.cache.doc, "maillage-3d", assemble.revision) : null), [assemble]);
  const mesh = useMemo(() => (calquesMontres && brut !== MAILLAGE_VIDE ? studioFiltrerMaillageScene(brut, calquesMontres) : brut), [brut, calquesMontres]);
  /** Le maillage affiché est celui du document courant (pas un maillage antérieur encore affiché pendant le calcul). */
  const maillageAJour = maillage.valeur !== undefined && maillage.revision === empreinte.revision;
  // État identifié de la projection (EX-051, INV-006, EX-016) : révision source du résultat affiché, état dérivé, domaines
  // périmés. Un résultat d'une autre révision reste affiché comme « dernière image », jamais comme « à jour ».
  const sourceAffichee: SourceProjection | null = !assemble ? null : assemble.revision === empreinte.revision ? sourceCourante : sources.current.get(assemble.revision) ?? null;
  // EX-008 : la scène est invalidée quand sa révision source canonique change (mutation accusée par le serveur).
  const revisionCanonique = provenance && !provenance.nonEnregistre ? provenance.revisionId : null;
  useEffect(() => { if (revisionCanonique) traceGeste.noter("scene", { revision: revisionCanonique }); }, [revisionCanonique]);
  const nommerRevision = useNommeRevision();
  const etatProjection = etatProjection3d({
    indisponible, echec: maillage.message, tache: maillage.etat, courante: sourceCourante, affichee: sourceAffichee,
    docCourant: docMaillage, docAffiche: assemble?.cache.doc ?? null,
  }, nommerRevision);
  const scenes = studioScenes(doc);
  const calquesVue = calquesMontres ?? calquesVisualisation(doc).filter((c) => c.visible).map((c) => c.id);
  suiviCamera.current = sceneChoisie !== null && calquesMontres !== null;
  const solides = doc.solides ?? [];
  const exacts = doc.exacts ?? [];
  const choisi = solides.find((s) => s.id === selection) ?? null;
  const choisiExact = exacts.find((s) => s.id === selection) ?? null;
  // Lien de chaque solide à sa polyligne source, relu du document courant (jamais stocké) ; volume non évalué à résoudre.
  const lienDe = (s: StudioSolid) => studioLienSolide(doc, s);
  const volumeTexte = (s: StudioSolid) => (lienDe(s)?.etat === "a-resoudre" ? "volume non évalué" : `${nombre(studioVolumeSolide(s))} m³`);
  const lienChoisi = choisi ? lienDe(choisi) : null;
  const facesChoisi = choisi ? facesDe(choisi) : [];
  const resultatCoupe = useMemo(() => (coupe && Number.isFinite(coteCoupe) ? couperStudio(doc, { z: coteCoupe }) : null), [doc, coupe, coteCoupe]);
  const profils = profilsFermes(doc);
  // ——— Pousser / tirer interactif (geste à la SketchUp) ———
  const pousserActif = outil === "studio.solide.face-decaler" && modifiable;
  const facesPousser = useMemo(() => (pousserActif ? facesPoussables(doc, mesh) : []), [pousserActif, doc, mesh]);
  const facesPousserRef = useRef(facesPousser);
  facesPousserRef.current = facesPousser;
  const [geste, setGeste] = useState<GestePousser | null>(null);
  const gesteRef = useRef<GestePousser | null>(null);
  const [visee, setVisee] = useState<FacePoussable | null>(null);
  const viseeRef = useRef<FacePoussable | null>(null);
  const [derniere, setDerniere] = useState<number | null>(null);
  const [saisiePousser, setSaisiePousser] = useState("");
  const champPousser = useRef<HTMLInputElement>(null);
  const poserGeste = (g: GestePousser | null) => { gesteRef.current = g; setGeste(g); };
  const viser = (f: FacePoussable | null) => {
    if (viseeRef.current && f && cleFace(viseeRef.current.cible) === cleFace(f.cible)) return;
    if (!f && !viseeRef.current) return;
    viseeRef.current = f; setVisee(f);
  };
  /** Fin du geste (validé ou annulé) : l'orbite reprend, l'aperçu s'efface. */
  const finirGeste = () => { poserGeste(null); const m = moteur.current; if (m?.controls) m.controls.enabled = true; };
  function validerPousser(face: FacePoussable, d: number) {
    finirGeste();
    envoyer(commandePousserTirer(doc, face, d), () => {
      setDerniere(d); setSaisiePousser("");
      if (face.cible.genre === "solide") surSelection?.(face.cible.id);
    });
  }
  /** Rayon du pointeur dans le repère `local-3d` (celui de la scène three.js). */
  const rayonDe = (m: Moteur, e: { clientX: number; clientY: number }): Rayon => {
    const r = m.renderer.domElement.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), m.camera);
    const o = rc.ray.origin, d = rc.ray.direction;
    return { origine: { x: o.x, y: o.y, z: o.z }, direction: { x: d.x, y: d.y, z: d.z } };
  };
  /**
   * Face saisissable réellement vue : un objet rendu plus proche sur le rayon (calque verrouillé, solide exact,
   * architecture…) la masque, et le geste ne doit pas modifier l'objet caché derrière.
   */
  const toucherVisible = (m: Moteur, rayon: Rayon) => {
    const t = toucherFace(facesPousserRef.current, rayon);
    if (!t) return null;
    const o = rayon.origine, dr = rayon.direction;
    const dFace = Math.hypot(t.point.x - o.x, t.point.y - o.y, t.point.z - o.z);
    const rc = new THREE.Raycaster(new THREE.Vector3(o.x, o.y, o.z), new THREE.Vector3(dr.x, dr.y, dr.z).normalize());
    const visible = (x: THREE.Object3D | null): boolean => { for (let n = x; n; n = n.parent) if (!n.visible) return false; return true; };
    const devant = rc.intersectObjects([m.contenu, m.libres, m.architecture], true)
      .find((h) => h.object instanceof THREE.Mesh && visible(h.object));
    return devant && devant.distance < dFace - Math.max(1e-3, dFace * 1e-4) ? null : t;
  };
  /** Tolérance d'inférence : 10 pixels à l'écran, ramenés en mètres au point saisi. */
  const tolerance = (m: Moteur, p: P3): number => {
    const h = Math.max(m.renderer.domElement.clientHeight, 1);
    if (m.camera === m.plan) return (10 * (m.plan.top - m.plan.bottom)) / m.plan.zoom / h;
    const dist = m.perspective.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z));
    return (10 * 2 * dist * Math.tan((m.perspective.fov * Math.PI) / 360)) / h;
  };
  const gestionPousser = useRef<GestionPousser>({ enGeste: () => false, bas: () => false, bouge: () => {}, haut: () => false, double: () => {} });
  gestionPousser.current = {
    enGeste: () => gesteRef.current !== null,
    bas(e) {
      const m = moteur.current;
      if (!pousserActif || !m || e.button !== 0) return false;
      if (gesteRef.current?.mode === "suivi") return true; // le clic qui suit valide (au relâchement)
      const t = toucherVisible(m, rayonDe(m, e));
      if (!t) return false;
      if (t.face.refus) { setErreur(t.face.refus); return true; }
      setErreur("");
      if (m.controls) m.controls.enabled = false;
      const s0 = positionSurNormale(rayonDe(m, e), t.point, t.face.normale) ?? 0;
      (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
      poserGeste({ face: t.face, point: t.point, s0, distance: 0, reference: null, mode: "glisser", x0: e.clientX, y0: e.clientY, ecran: ecranDe(m, e) });
      return true;
    },
    bouge(e) {
      const m = moteur.current;
      if (!m) return;
      const g = gesteRef.current;
      if (g) {
        const s = positionSurNormale(rayonDe(m, e), g.point, g.face.normale);
        const inf = s === null ? { distance: g.distance, reference: g.reference } : inferer(g.face, s - g.s0, facesPousserRef.current, tolerance(m, g.point));
        poserGeste({ ...g, distance: inf.distance, reference: inf.reference, ecran: ecranDe(m, e) });
        return;
      }
      if (!pousserActif || e.buttons) return;
      const t = toucherVisible(m, rayonDe(m, e));
      viser(t?.face ?? null);
      // Sur une face, le geste est le pousser / tirer ; ailleurs, le glisser reste l'orbite.
      if (m.controls) m.controls.enabled = !t;
    },
    haut(e) {
      const g = gesteRef.current;
      if (!g || e.button !== 0) return false;
      const deplace = Math.hypot(e.clientX - g.x0, e.clientY - g.y0) >= 5;
      // Un clic sans glisser passe en suivi : la face suit le pointeur jusqu'au clic suivant (geste de SketchUp).
      if (g.mode === "glisser" && !deplace) { poserGeste({ ...g, mode: "suivi" }); return true; }
      if (g.distance === 0) { finirGeste(); return true; }
      validerPousser(g.face, g.distance);
      return true;
    },
    double(e) {
      const m = moteur.current;
      if (!pousserActif || !m || derniere === null) return;
      const t = toucherFace(facesPousserRef.current, rayonDe(m, e));
      if (t && !t.face.refus) validerPousser(t.face, derniere);
    },
  };
  // L'outil quitté (ou la lecture seule) : geste annulé, orbite rendue, plus de face visée.
  useEffect(() => {
    if (pousserActif) return;
    if (gesteRef.current) finirGeste();
    viser(null);
    const m = moteur.current; if (m?.controls) m.controls.enabled = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pousserActif]);
  // Clavier pendant l'outil (capture : avant les raccourcis de l'éditeur) : un chiffre ouvre la saisie de la distance
  // (« - » aussi pendant un geste : hors geste, il reste le zoom arrière) ; Échap annule le geste en cours.
  useEffect(() => {
    if (!pousserActif) return;
    const touche = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape" && gesteRef.current) { e.preventDefault(); e.stopPropagation(); finirGeste(); return; }
      if ((e.target as Element | null)?.closest?.("input,textarea,select,[contenteditable=true],[role=dialog]")) return;
      if (/^[0-9.,]$/.test(e.key) || (e.key === "-" && gesteRef.current)) {
        e.preventDefault(); e.stopPropagation();
        setSaisiePousser(e.key);
        champPousser.current?.focus();
      }
    };
    window.addEventListener("keydown", touche, true);
    return () => window.removeEventListener("keydown", touche, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pousserActif]);
  // Aperçu : face visée allumée, ou face déplacée avec le volume balayé.
  useEffect(() => {
    const m = moteur.current; if (!m) return;
    construireApercu(m, geste ? null : visee, geste);
    m.rendre();
  }, [geste, visee]);
  function saisirPousser(e: FormEvent) {
    e.preventDefault();
    const d = lireDistanceSaisie(saisiePousser);
    if (d === null) { setErreur("Distance non reconnue : tapez par exemple 1,20 ou 120 cm (négative : vers l’intérieur)."); return; }
    const face = gesteRef.current?.face ?? viseeRef.current;
    if (!face) { setErreur("Survolez d’abord, dans la vue 3D, la face à pousser ou à tirer."); return; }
    validerPousser(face, d);
  }
  function repeterPousser() {
    const face = viseeRef.current;
    if (derniere === null || !face) { setErreur("Survolez d’abord la face à laquelle répéter la dernière distance."); return; }
    validerPousser(face, derniere);
  }

  // Le clic sur la planche lit l'état courant (outil, droits) sans réinstaller les écouteurs.
  const clic = useRef<(e: PointerEvent) => void>(() => {});
  clic.current = (e: PointerEvent) => {
    const m = moteur.current; if (!m) return;
    const r = m.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rayon = new THREE.Raycaster();
    rayon.setFromCamera(ndc, m.camera);
    if (outil === "studio.solide.boite" && modifiable) {
      const p = rayon.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
      if (p) { setBoite((v) => ({ ...v, x: auCentimetre(p.x), y: auCentimetre(p.y), z: 0 })); setErreur(""); }
      return;
    }
    // X.1-05 : avec « Modifier la surface », un clic sur le repère d'un pôle de la surface sélectionnée le choisit.
    if (outil === "studio.surface.modifier") {
      const s = (doc.surfaces ?? []).find((x) => x.id === selection);
      const h = s ? rayon.intersectObjects(m.libres.children, false).find((x) => x.object.userData.surface === s.id && typeof x.object.userData.pole === "number") : undefined;
      if (s && h) { const k = h.object.userData.pole as number; setPoleSurface({ i: Math.floor(k / s.colonnes), j: k % s.colonnes }); return; }
      const sd = (doc.subdivisions ?? []).find((x) => x.id === selection);
      const hs = sd ? rayon.intersectObjects(m.libres.children, false).find((x) => x.object.userData.subdivision === sd.id && typeof x.object.userData.sommet === "number") : undefined;
      if (sd && hs) { setSommetSubdivision(hs.object.userData.sommet as number); return; }
    }
    // Désignation (C.2-02, C.2-03) : objet seul par son identifiant, lot par sa table (triangle → identifiant) ; un
    // identifiant absent du document courant (objet supprimé, maillage affiché encore antérieur) laisse passer l'objet
    // derrière, jamais un identifiant périmé. Seuls les objets d'un calque affiché et déverrouillé se désignent
    // (`designation.ts`, comme sur la planche 2D) : solides libres, murs, ouvertures (calque de leur mur).
    const touche = designer(rayon.intersectObjects(m.libres.children, false).filter((h) => h.object instanceof THREE.Mesh).map(impact), solidesDesignables(doc));
    // Mur ou ouverture (A.4) : l'ouverture, boîte du vide, l'emporte sur le mur qu'elle traverse.
    const designable = architectureDesignable(doc, new Set((mesh.architecture ?? []).map((a) => a.id)));
    const ouverture = estOuverture(doc);
    const impacts = rayon.intersectObjects(m.architecture.children, false).filter((h) => h.object instanceof THREE.Mesh).map(impact);
    const archi = designer(impacts, (id) => designable(id) && ouverture(id)) ?? designer(impacts, designable);
    if (archi && (!touche || archi.distance <= touche.distance)) { surSelectionArchitecture?.(archi.id); return; }
    surSelection?.(touche?.id ?? null);
  };

  useEffect(() => {
    const el = hote.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      const canvas = document.createElement("canvas");
      canvas.style.display = "block";
      renderer = creerMoteurWebGl2(canvas, { antialias: true, preserveDrawingBuffer: true });
    } catch { setIndisponible(true); return; }
    renderer.setPixelRatio(rapportPixels(window.devicePixelRatio || 1, PALIERS_QUALITE[0]!));
    renderer.domElement.setAttribute("data-studio-vue3d-canvas", "");
    renderer.domElement.setAttribute("aria-label", "Vue 3D du dessin");
    renderer.domElement.setAttribute("role", "img");
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf6f9f9);
    const perspective = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
    perspective.up.set(0, 0, 1); // repère local-3d : z vers le haut
    const plan = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.01, 1000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb0bcc0, 1.6));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.4);
    soleil.position.set(4, -6, 10);
    scene.add(soleil);
    const grille = new THREE.GridHelper(40, 40, 0xbfcfd3, 0xdde6e8);
    grille.rotation.x = Math.PI / 2; // plan XY du repère local-3d
    scene.add(grille);
    const contenu = new THREE.Group(), libres = new THREE.Group(), architecture = new THREE.Group(), surimpression = new THREE.Group(), presence = new THREE.Group(), apercu = new THREE.Group();
    scene.add(contenu, libres, architecture, surimpression, presence, apercu);
    const m: Moteur = {
      renderer, scene, perspective, plan, camera: perspective, controls: null, contenu, libres, architecture, surimpression, presence, apercu,
      rendus: { contenu: new SceneRendu(contenu), libres: new SceneRendu(libres), architecture: new SceneRendu(architecture) },
      qualite: ETAT_QUALITE_INITIAL, reglage: PALIERS_QUALITE[0]!, presentation: null, qualiteTenue: false, charge: 0,
      // Réglages de présentation seulement : ni le document, ni la désignation, ni aucune tolérance ne sont touchés.
      appliquerQualite: (voulu) => {
        const r = reglageEffectif(voulu, CAPACITES_RENDU);
        m.reglage = r;
        renderer.shadowMap.enabled = CAPACITES_RENDU.ombres && r.ombres;
        renderer.setPixelRatio(rapportPixels(window.devicePixelRatio || 1, r));
        if (!r.antiCrenelage && !m.presentation) m.presentation = new PresentationSansMsaa();
        if (r.antiCrenelage && m.presentation) { m.presentation.liberer(); m.presentation = null; }
        const d = renderer.domElement.dataset;
        d.studioQualitePalier = String(paliersApplicables(CAPACITES_RENDU).findIndex((p) => p.ombres === r.ombres && p.resolution === r.resolution && p.antiCrenelage === r.antiCrenelage));
        d.studioPixelRatio = String(renderer.getPixelRatio());
        d.studioAntiCrenelage = r.antiCrenelage ? "oui" : "non";
      },
      rendre: () => {
        const t0 = performance.now();
        // Rendu à la demande (TR-EX-056) : aucune boucle d'animation ; chaque trame rendue est comptée (recette).
        renderer.domElement.dataset.studioRendus = String(Number(renderer.domElement.dataset.studioRendus ?? "0") + 1);
        mesurerRendu3d(() => {
          if (m.charge > 0) { const fin = performance.now() + m.charge; while (performance.now() < fin) { /* charge simulée (recette) */ } }
          const rendreScene = () => {
            if (m.presentation) m.presentation.rendre(renderer, scene, m.camera); else renderer.render(scene, m.camera);
          };
          // La capture utilise la scène complète. Si des ombres portées sont activées, leurs
          // contributeurs hors champ restent disponibles pour les passes du moteur.
          const soumis = m.qualiteTenue || renderer.shadowMap.enabled ? (rendreScene(), null) : rendreVisible3d(
            m.camera, renderer.domElement.width, renderer.domElement.height,
            [m.rendus.contenu, m.rendus.libres, m.rendus.architecture], rendreScene,
          );
          if (soumis === null) delete renderer.domElement.dataset.studioObjetsLotsSoumis;
          else renderer.domElement.dataset.studioObjetsLotsSoumis = String(soumis);
        });
        // Dégradation sûre (TR-EX-057) : la durée de la trame nourrit la politique ; un changement de palier est appliqué
        // à la présentation et annoncé (jamais silencieux), puis vaut pour les trames suivantes.
        if (!m.qualiteTenue) {
          const suivant = observerTrame(m.qualite, performance.now() - t0, CAPACITES_RENDU);
          const change = suivant.palier !== m.qualite.palier;
          m.qualite = suivant;
          if (change) { m.appliquerQualite(reglageQualite(suivant, CAPACITES_RENDU)); setPalierQualite(suivant.palier); }
        }
        // Compteurs GPU (recette D.3-02) : ils reviennent à leur ligne de base après chaque reconstruction.
        // Ressources de la scène : celles de la présentation dégradée (TR-EX-057), temporaires, n'en font pas partie.
        const c = compteGpu(renderer), p = m.presentation?.ressources ?? { geometries: 0, textures: 0 };
        renderer.domElement.dataset.studioGpuGeometries = String(c.geometries - p.geometries);
        renderer.domElement.dataset.studioGpuTextures = String(c.textures - p.textures);
        // Caméra rendue (recette A.3-05) : position, cible et ouverture relevées à chaque trame ; jamais le document.
        renderer.domElement.dataset.studioCamera = JSON.stringify(cameraCourante(m));
        // Étiquettes des pointeurs distants : leur point 3D projeté sur le canevas à chaque rendu.
        const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
        for (const p of pointeurs3dRef.current ?? []) {
          const el = etiquettes.current.get(p.userId); if (!el) continue;
          const v = new THREE.Vector3(p.x, p.y, p.z).project(m.camera);
          const visible = v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
          el.style.display = visible ? "" : "none";
          el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
        }
      },
      surCamera: () => { if (suiviCamera.current) setCameraVersion((v) => v + 1); if (!applicationPartagee.current) surCameraLocaleRef.current?.(cameraCourante(m)); },
    };
    moteur.current = m;
    m.appliquerQualite(PALIERS_QUALITE[0]!);
    poserControles(m, navigation);
    const taille = () => {
      // Canevas de l'espace : la hauteur du conteneur (fixée par la mise en page, jamais par le canevas lui-même).
      const w = Math.max(el.clientWidth, 1), h = el.dataset.studioRemplir !== undefined && el.clientHeight >= 160 ? el.clientHeight : Math.max(Math.round(w * 0.62), 240);
      renderer.setSize(w, h);
      perspective.aspect = w / h; perspective.updateProjectionMatrix();
      const demi = (plan.top - plan.bottom) / 2;
      plan.left = -demi * (w / h); plan.right = demi * (w / h); plan.updateProjectionMatrix();
      m.rendre();
    };
    // Un clic (sans glisser) pose ou sélectionne ; un glisser reste un geste de navigation.
    let bas: { x: number; y: number } | null = null;
    // Pousser / tirer : saisi en phase de capture, avant l'orbite, pour qu'une face saisie ne fasse pas tourner la vue.
    const pousserBas = (e: PointerEvent) => { if (gestionPousser.current.bas(e)) { e.stopImmediatePropagation(); bas = null; } };
    const pousserBouge = (e: PointerEvent) => gestionPousser.current.bouge(e);
    const pousserDouble = (e: MouseEvent) => gestionPousser.current.double(e);
    const pointeurBas = (e: PointerEvent) => { if (!gestionPousser.current.enGeste()) bas = { x: e.clientX, y: e.clientY }; };
    const pointeurHaut = (e: PointerEvent) => {
      if (gestionPousser.current.haut(e)) { bas = null; return; }
      if (bas && e.button === 0 && Math.hypot(e.clientX - bas.x, e.clientY - bas.y) < 5) clic.current(e);
      bas = null;
    };
    // Pointeur partagé (session en direct) : objet touché, sinon le sol ; rien n'est calculé hors session. Le lancer de
    // rayon est borné à une image (requestAnimationFrame) : le canal n'envoie de toute façon qu'un pointeur par 100 ms.
    const rayonPointeur = new THREE.Raycaster(), sol = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), surSol = new THREE.Vector3(), ndcPointeur = new THREE.Vector2();
    let dernierEvenement: PointerEvent | null = null, imagePrevue = 0;
    const calculerPointeur = () => {
      imagePrevue = 0;
      const e = dernierEvenement, f = surPointeur3dRef.current;
      if (!e || !f) return;
      const r = renderer.domElement.getBoundingClientRect();
      ndcPointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      rayonPointeur.setFromCamera(ndcPointeur, m.camera);
      const impact = rayonPointeur.intersectObjects([...libres.children, ...architecture.children, ...contenu.children], false).find((x) => x.object instanceof THREE.Mesh);
      const p = impact?.point ?? rayonPointeur.ray.intersectPlane(sol, surSol);
      // Un sol vu en rasant donne des coordonnées démesurées : au-delà d'un kilomètre, le pointeur est masqué.
      const valide = p && [p.x, p.y, p.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6);
      f(valide ? { x: p.x, y: p.y, z: p.z } : null);
    };
    const pointeurBouge = (e: PointerEvent) => {
      if (!surPointeur3dRef.current) return;
      dernierEvenement = e;
      if (!imagePrevue) imagePrevue = requestAnimationFrame(calculerPointeur);
    };
    const pointeurSorti = () => { dernierEvenement = null; if (imagePrevue) { cancelAnimationFrame(imagePrevue); imagePrevue = 0; } surPointeur3dRef.current?.(null); };
    renderer.domElement.addEventListener("pointerdown", pousserBas, true);
    renderer.domElement.addEventListener("pointermove", pousserBouge);
    renderer.domElement.addEventListener("dblclick", pousserDouble);
    renderer.domElement.addEventListener("pointermove", pointeurBouge);
    renderer.domElement.addEventListener("pointerleave", pointeurSorti);
    renderer.domElement.addEventListener("pointerdown", pointeurBas);
    renderer.domElement.addEventListener("pointerup", pointeurHaut);
    const obs = typeof ResizeObserver === "function" ? new ResizeObserver(taille) : null;
    obs?.observe(el);
    taille();
    return () => {
      obs?.disconnect();
      if (imagePrevue) cancelAnimationFrame(imagePrevue);
      renderer.domElement.removeEventListener("pointerdown", pousserBas, true);
      renderer.domElement.removeEventListener("pointermove", pousserBouge);
      renderer.domElement.removeEventListener("dblclick", pousserDouble);
      renderer.domElement.removeEventListener("pointermove", pointeurBouge);
      renderer.domElement.removeEventListener("pointerleave", pointeurSorti);
      renderer.domElement.removeEventListener("pointerdown", pointeurBas);
      renderer.domElement.removeEventListener("pointerup", pointeurHaut);
      m.controls?.removeEventListener("change", m.rendre);
      m.controls?.removeEventListener("change", m.surCamera);
      m.controls?.dispose();
      // Relevées avant la libération des matériaux (TEST-037 : sans quoi chaque fermeture retient ce moteur de rendu).
      const partagees = texturesPartagees(renderer, [scene]);
      m.rendus.contenu.vider(); m.rendus.libres.vider(); m.rendus.architecture.vider();
      m.presentation?.liberer(); m.presentation = null;
      vider(contenu); vider(libres); vider(architecture); vider(surimpression); vider(presence); vider(apercu);
      libererObjet(grille);
      libererTexturesPartagees(partagees);
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
      moteur.current = null;
      cadre.current = false;
    };
    // La navigation initiale est posée ici ; ses changements par l'effet suivant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pointeurs distants (session en direct) : une sphère par personne, nommée par une étiquette HTML (jamais la seule couleur).
  const clePointeurs = (pointeurs3d ?? []).map((p) => `${p.userId}:${p.x.toFixed(3)}:${p.y.toFixed(3)}:${p.z.toFixed(3)}`).join("|");
  useEffect(() => {
    const m = moteur.current; if (!m) return;
    vider(m.presence);
    for (const p of pointeurs3d ?? []) {
      const boule = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: teintePresence(p.userId) }));
      boule.position.set(p.x, p.y, p.z);
      boule.userData["pointeurDe"] = p.userId;
      m.presence.add(boule);
    }
    m.rendre();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clePointeurs]);

  // Suivi du présentateur (session en direct) : sa caméra est posée telle quelle, jamais la sélection ni le brouillon.
  useEffect(() => {
    const m = moteur.current;
    if (!m || !cameraPartagee) return;
    const voulue: Navigation3d = cameraPartagee.camera.projection === "orthographic" ? "plan" : "orbite";
    if (voulue !== navigation) {
      enAttente.current = { camera: cameraPartagee.camera } as StudioScene;
      surNavigation?.(voulue);
      return;
    }
    applicationPartagee.current = true;
    try { poserCamera(m, cameraPartagee.camera); } finally { applicationPartagee.current = false; }
    cadre.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPartagee?.n]);

  useEffect(() => {
    const m = moteur.current; if (!m) return;
    if ((navigation === "plan") === (m.camera === m.plan) && m.controls) return;
    m.controls?.removeEventListener("change", m.surCamera);
    poserControles(m, navigation);
    // Scène rappelée qui a demandé ce changement de navigation : sa caméra, sinon le cadrage.
    if (enAttente.current) { poserCamera(m, enAttente.current.camera); enAttente.current = null; cadre.current = true; }
    else cadrer(m, mesh);
    setCameraVersion((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation]);

  useEffect(() => {
    const m = moteur.current; if (!m) return;
    const morceaux = assemble?.cache.morceaux;
    const presents = new Set([...doc.objects.map((o) => o.id), ...(doc.solides ?? []).map((o) => o.id), ...(doc.exacts ?? []).map((o) => o.id), ...(doc.surfaces ?? []).map((o) => o.id), ...(doc.subdivisions ?? []).map((o) => o.id), ...(doc.architecture ?? []).map((o) => o.id), ...(doc.occurrences ?? []).map((o) => o.id)]);
    const l: Lecture = {
      mesh, doc, mode, selection, selectionArchitecture, present: (id) => presents.has(id),
      // Clé de contenu du morceau ; à défaut (jamais pour un maillage assemblé), une clé unique force la reconstruction.
      cle: (id) => morceaux?.get(id)?.cle ?? `?${++sansCle}`,
    };
    const v = version ? `${version.revision}:${version.contenu}` : "";
    const bilans = [m.rendus.contenu.mettreAJour(entreesContenu(l), v), m.rendus.libres.mettreAJour(entreesLibres(l), v), m.rendus.architecture.mettreAJour(entreesArchitecture(l), v)];
    const el = m.renderer.domElement;
    const compte = compterReconstruits(bilans);
    el.dataset.studioRenduReconstruits = String(compte.reconstruits);
    el.dataset.studioRenduInstances = String(compte.instances);
    el.dataset.studioRenduConserves = String(bilans.reduce((n, b) => n + b.conserves, 0));
    el.dataset.studioRenduLots = String(m.rendus.contenu.taille.lots + m.rendus.architecture.taille.lots);
    if (aCadrer.current !== null) cadrerDemande();
    if (!cadre.current && mesh !== MAILLAGE_VIDE) { cadrer(m, mesh); cadre.current = true; }
    else m.rendre();
  }, [mesh, assemble, version, selection, selectionArchitecture, indisponible, doc, mode]);

  // Recette (C.2-03) : position à l'écran du centre d'un objet affiché, pour cliquer là où il est (ou était).
  useEffect(() => {
    const crochet = {
      ecran: (id: string) => { const m = moteur.current; return m ? centreEcran(m, mesh, id) : null; },
      // Recette X.1-05 : position à l'écran du pôle k d'une surface libre (pour cliquer sur son repère).
      pole: (surfaceId: string, k: number) => {
        const m = moteur.current, p = (doc.surfaces ?? []).find((x) => x.id === surfaceId)?.controle[k] ?? (doc.subdivisions ?? []).find((x) => x.id === surfaceId)?.sommets[k];
        if (!m || !p) return null;
        const c = new THREE.Vector3(p.x, p.y, p.z).project(m.camera), r = m.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
      },
      // Recette TR-EX-057 : charge simulée (ms ajoutées à chaque rendu, 0 pour l'ôter) et lecture du réglage appliqué.
      charge: (ms: number) => { const m = moteur.current; if (m) m.charge = Number.isFinite(ms) && ms > 0 ? ms : 0; },
      qualite: () => { const m = moteur.current; return m ? { palier: m.qualite.palier, changements: m.qualite.changements, ...m.reglage, pixelRatio: m.renderer.getPixelRatio() } : null; },
      rendre: (n = 1) => { const m = moteur.current; for (let i = 0; i < n && m; i++) m.rendre(); },
      // Recette du pousser / tirer : faces saisissables (clé, libellé, refus) et position à l'écran du centre d'une face.
      facesPousser: () => facesPousserRef.current.map((f) => ({ cle: cleFace(f.cible), libelle: f.libelle, refus: f.refus ?? null })),
      facePousser: (cle: string) => {
        const m = moteur.current, f = facesPousserRef.current.find((x) => cleFace(x.cible) === cle);
        if (!m || !f) return null;
        const c = centreFace(f), v = new THREE.Vector3(c.x, c.y, c.z).project(m.camera), r = m.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
    };
    (globalThis as { __fadiVue3d?: unknown }).__fadiVue3d = crochet;
    return () => { if ((globalThis as { __fadiVue3d?: unknown }).__fadiVue3d === crochet) delete (globalThis as { __fadiVue3d?: unknown }).__fadiVue3d; };
  }, [mesh, doc, facesPousser]);

  useEffect(() => {
    const m = moteur.current; if (!m) return;
    construireCoupe(m, resultatCoupe);
    m.rendre();
  }, [resultatCoupe]);

  // ——— Visualisation (lot E.5) ———
  /** Scène dont la vue courante est exactement le réglage (caméra, calques montrés, mode) ; null sinon. */
  const sceneActive = (() => {
    void cameraVersion;
    const m = moteur.current;
    if (!m || calquesMontres === null) return null;
    const cam = JSON.stringify(cameraCourante(m));
    return scenes.find((s) => s.id === sceneChoisie && s.displayMode === mode && JSON.stringify(s.camera) === cam
      && JSON.stringify([...s.visibleLayers].sort()) === JSON.stringify([...calquesMontres].sort()))?.id ?? null;
  })();
  function choisirScene(id: string) {
    const s = scenes.find((x) => x.id === id);
    setSceneChoisie(id);
    if (s) setNomScene(s.name);
  }
  function rappeler(s: StudioScene) {
    setSceneChoisie(s.id); setNomScene(s.name); setCalquesMontres([...s.visibleLayers]); setMode(s.displayMode); setErreur("");
    const voulue: Navigation3d = s.camera.projection === "orthographic" ? "plan" : "orbite";
    const m = moteur.current;
    if (voulue !== navigation) {
      if (!surNavigation) { setErreur("Cette scène demande une autre navigation : basculez la vue en plan (Maj+G), puis rappelez-la."); return; }
      enAttente.current = s;
      surNavigation(voulue);
    } else if (m) { poserCamera(m, s.camera); cadre.current = true; setCameraVersion((v) => v + 1); }
    setStatut("Scène rappelée : la vue suit son réglage, le modèle n’est pas modifié.");
  }
  function reglages() { return { nom: nomScene.trim() || prochainNomScene(doc), calques: calquesVue, mode }; }
  /** Cadre un objet demandé d'un autre panneau (IP-4a) ; il attend, s'il le faut, que le maillage le porte. */
  function cadrerDemande() {
    const m = moteur.current, id = aCadrer.current, s = id === null ? undefined : mesh.subdivisions?.find((x) => x.id === id);
    if (!m || !s) return;
    aCadrer.current = null;
    cadre.current = true;
    const de = (f: (...v: number[]) => number) => ({ x: s.vertices.reduce((t, v) => f(t, v.x), s.vertices[0]!.x), y: s.vertices.reduce((t, v) => f(t, v.y), s.vertices[0]!.y), z: s.vertices.reduce((t, v) => f(t, v.z), s.vertices[0]!.z) });
    cadrer(m, { ...mesh, bounds: { min: de(Math.min), max: de(Math.max) } });
  }
  function visualisation(action: string) {
    if (action.startsWith("cadrer:")) { aCadrer.current = action.slice("cadrer:".length); cadrerDemande(); return; }
    const m = moteur.current;
    const mutation = action !== "studio.scene.rappeler" && action !== "exporter-png" && action !== "illustration";
    if (mutation && !modifiable) { setErreur("Lecture seule : les scènes et les apparences ne se modifient pas ici."); return; }
    switch (action) {
      case "studio.scene.creer": {
        if (!m) { setErreur("Vue 3D indisponible : la caméra ne peut pas être relevée."); return; }
        const id = crypto.randomUUID();
        const r = reglages();
        envoyer(commandeNouvelleScene(id, r, cameraCourante(m)), () => { setSceneChoisie(id); setNomScene(r.nom); setCalquesMontres([...r.calques]); setStatut("Scène ajoutée au brouillon. Enregistrez pour la conserver."); });
        return;
      }
      case "studio.scene.modifier":
        if (!m) { setErreur("Vue 3D indisponible : la caméra ne peut pas être relevée."); return; }
        envoyer(commandeMiseAJourScene(doc, sceneChoisie, reglages(), cameraCourante(m)), () => { setCalquesMontres([...calquesVue]); setStatut("Scène mise à jour dans le brouillon."); });
        return;
      case "studio.scene.rappeler": {
        const s = scenes.find((x) => x.id === sceneChoisie) ?? (scenes.length === 1 ? scenes[0] : undefined);
        if (!s) { setErreur("Choisissez d’abord la scène à rappeler."); return; }
        rappeler(s);
        return;
      }
      case "studio.scene.supprimer":
        envoyer(commandeSuppressionScene(doc, sceneChoisie), () => { setSceneChoisie(null); setStatut("Scène supprimée du brouillon."); });
        return;
      case "studio.apparence.definir":
        envoyer(commandeApparence(doc, cibleApparence, couleur, finition, () => crypto.randomUUID()), () => setStatut("Apparence d’affichage appliquée : la géométrie n’a pas changé."));
        return;
      case "studio.apparence.retirer":
        envoyer(commandeRetraitApparence(doc, cibleApparence), () => setStatut("Apparence d’affichage retirée."));
        return;
      case "exporter-png": void exporterPng(); return;
      case "illustration": void illustrer(); return;
    }
  }
  const raisonRendu = indisponible ? "Vue 3D indisponible : aucun rendu ne peut être tiré du canevas."
    : !provenance ? "Provenance inconnue : le rendu n’est pas exporté."
    : !provenance.auteur ? "Auteur inconnu : le rendu n’est pas exporté (la provenance porte son auteur)."
    : provenance.nonEnregistre ? "Enregistrez d’abord : le rendu porte sur une révision enregistrée, pas sur les modifications non enregistrées."
    : !maillageAJour ? "Maillage en cours de calcul : le rendu attend la géométrie du document affiché." : null;
  /** Rendu du modèle de la vue (qualité complète), PNG portant sa provenance ; null : indisponible (raison affichée). */
  async function capturerRendu(): Promise<{ png: Uint8Array; provenance: ReturnType<typeof studioProvenanceRendu>; actif: boolean } | null> {
    const m = moteur.current;
    if (!m || !provenance || raisonRendu) { setErreur(raisonRendu ?? "Vue 3D indisponible."); return null; }
    try {
      const actif = scenes.find((s) => s.id === sceneActive) ?? null;
      const p = studioProvenanceRendu({
        etude: provenance.etude, variante: provenance.variante, revisionId: provenance.revisionId,
        scene: actif ? { id: actif.id, nom: actif.name } : null, date: new Date(), camera: cameraCourante(m), auteur: provenance.auteur ?? null,
      });
      const reglage = m.reglage;
      m.qualiteTenue = true;
      let blob: Blob | null;
      try {
        m.appliquerQualite(PALIERS_QUALITE[0]!);
        m.rendre();
        blob = await new Promise<Blob | null>((ok) => m.renderer.domElement.toBlob(ok, "image/png"));
      } finally {
        m.appliquerQualite(reglage);
        m.qualiteTenue = false;
        m.rendre();
      }
      if (!blob) throw new Error("canevas vide");
      return { png: insererTextePng(new Uint8Array(await blob.arrayBuffer()), CLE_PROVENANCE_PNG, JSON.stringify(p)), provenance: p, actif: !!actif };
    } catch { setErreur("Rendu impossible : le canevas n’a pas pu être lu."); return null; }
  }
  async function illustrer() {
    const c = await capturerRendu();
    if (!c) return;
    setErreur("");
    setStatut("Rendu du modèle capturé pour l’illustration : le modèle n’est pas modifié.");
    surIllustration?.({ png: c.png, provenance: c.provenance });
  }
  async function exporterPng() {
    const m = moteur.current;
    if (!m || !provenance || raisonRendu) { setErreur(raisonRendu ?? "Vue 3D indisponible."); return; }
    try {
      const actif = scenes.find((s) => s.id === sceneActive) ?? null;
      const contexte = {
        etude: provenance.etude, variante: provenance.variante, revisionId: provenance.revisionId,
        scene: actif ? { id: actif.id, nom: actif.name } : null, date: new Date(), camera: cameraCourante(m), auteur: provenance.auteur ?? null,
      };
      // Le rendu exporté est toujours en qualité complète (la dégradation ne vaut que pour la présentation à l'écran).
      const reglage = m.reglage;
      m.qualiteTenue = true;
      let blob: Blob | null;
      try {
        m.appliquerQualite(PALIERS_QUALITE[0]!);
        m.rendre();
        blob = await new Promise<Blob | null>((ok) => m.renderer.domElement.toBlob(ok, "image/png"));
      } finally {
        m.appliquerQualite(reglage);
        m.qualiteTenue = false;
        m.rendre();
      }
      if (!blob) throw new Error("canevas vide");
      const png = new Uint8Array(await blob.arrayBuffer());
      const p = studioProvenanceRendu({ ...contexte, parametres: { ...dimensionsPng(png), qualite: "complète" } });
      const octets = insererTextePng(png, CLE_PROVENANCE_PNG, JSON.stringify(p));
      const url = URL.createObjectURL(new Blob([octets as BlobPart], { type: "image/png" }));
      const lien = document.createElement("a");
      lien.href = url; lien.download = studioNomFichierRendu(p); lien.hidden = true;
      document.body.append(lien); lien.click(); lien.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setErreur("");
      setStatut(actif ? "Rendu du modèle exporté (PNG), provenance incluse : scène rappelée." : "Rendu du modèle exporté (PNG), provenance incluse : vue courante, sans scène.");
    } catch { setErreur("Export du rendu impossible : le canevas n’a pas pu être lu."); }
  }
  // Demande de la barre (outil ou commande), traitée une fois puis rendue.
  useEffect(() => {
    if (!demande) return;
    visualisation(demande.action);
    surDemandeTraitee?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demande?.n]);

  function envoyer(r: ReturnType<typeof commandeBoite>, apres: () => void) {
    if ("erreur" in r) { setErreur(r.erreur); return; }
    setErreur("");
    if (surCommandes?.(r.commandes)) apres();
  }
  function poserBoite(e: FormEvent) {
    e.preventDefault();
    const id = crypto.randomUUID();
    envoyer(commandeBoite(boite, id, layerId), () => { surSelection?.(id); setBoite((v) => ({ ...BOITE_VIDE, rotation: v.rotation })); });
  }
  function poserPrisme(e: FormEvent) {
    e.preventDefault();
    const id = crypto.randomUUID();
    envoyer(commandePrisme(doc, prisme, id, layerId), () => surSelection?.(id));
  }
  function deplacer(e: FormEvent) {
    e.preventDefault();
    envoyer(commandeDeplacementSolide(choisi?.id ?? null, deplacement), () => setDeplacement(DEPLACEMENT_VIDE));
  }
  function pousser(e: FormEvent) {
    e.preventDefault();
    envoyer(commandeFace(choisi?.id ?? null, face), () => setFace((v) => ({ ...v, distance: Number.NaN })));
  }
  function diviser(e: FormEvent) {
    e.preventDefault();
    envoyer(commandeDivision(choisi?.id ?? null, division), () => setDivision(FACE_VIDE));
  }
  function coter(e: FormEvent) {
    e.preventDefault();
    const id = coteFaces.rattacher || crypto.randomUUID();
    const existante = (doc.cotesFaces ?? []).find((c) => c.id === coteFaces.rattacher);
    envoyer(commandeCoteFace(id, choisi?.id ?? null, coteFaces, existante?.layerId ?? choisi?.layerId), () => setCoteFaces({ a: "", b: "", rattacher: "" }));
  }
  function pivoter(e: FormEvent) {
    e.preventDefault();
    envoyer(commandePivot(choisi?.id ?? null, pivot, axePivot), () => setPivot(Number.NaN));
  }
  function mettreAEchelle(e: FormEvent) {
    e.preventDefault();
    envoyer(commandeEchelle3d(choisi ? [choisi.id] : [], { x: echelle3d.x, y: echelle3d.y }, echelle3d.facteur), () => setEchelle3d({ x: Number.NaN, y: Number.NaN, facteur: Number.NaN }));
  }
  const membres = membresGroupe(doc, groupe);
  const editerGroupe = (r: ReturnType<typeof commandeDeplacerGroupe>, apres: () => void) => envoyer(r, apres);
  function supprimer() {
    const id = choisi?.id ?? choisiExact?.id;
    if (!id) return;
    envoyer({ commandes: [{ toolId: "studio.solide.supprimer", params: { ids: [id] } }] }, () => surSelection?.(null));
  }

  const libres = (mesh.freeSolids?.length ?? 0) + (mesh.exacts?.length ?? 0);
  const architecture = mesh.architecture ?? [];
  const noms = useMemo(() => nomsObjets(doc), [doc]);
  return (
    <section className="studio-vue3d" aria-label="Vue 3D" data-studio-vue3d data-studio-maillage={maillage.etat} data-studio-maillage-revision={maillage.revision ?? ""} data-studio-revision-courante={empreinte.revision}
      data-studio-projection-version={version ? `${version.revision}:${version.contenu}` : ""} data-studio-remailles={assemble?.remailles ?? ""} data-studio-invalidation={assemble ? (assemble.invalidation.complet ? `complet:${assemble.invalidation.raison}` : "partiel") : ""} data-studio-volumes={mesh.solids.length} data-studio-non-extrudes={mesh.nonExtruded} data-studio-solides-libres={libres} data-studio-surfaces-libres={mesh.surfaces?.length ?? 0} data-studio-subdivisions={mesh.subdivisions?.length ?? 0} data-studio-occurrences-3d={mesh.occurrences?.length ?? 0} data-studio-architecture-3d={architecture.length} data-studio-navigation={navigation}
      data-studio-affichage={mode} data-studio-scene-active={sceneActive ?? ""} data-studio-calques-montres={calquesMontres?.join(" ") ?? ""}
      data-studio-source-revision={etatProjection.sourceRevisionId ?? ""} data-studio-revision-serveur-courante={provenance?.revisionId ?? ""} data-studio-etat-derive={etatProjection.etat.etat}
      data-studio-domaines-perimes={etatProjection.domainesPerimes.join(" ")}>
      <p className="studio-vue3d-projection" role="status" data-studio-vue3d-projection>
        <span>Révision source</span>{" : "}{sourceAffichee ? <><span translate="no" title={sourceAffichee.revisionServeur} data-studio-source-revision-texte>{nommerRevision(sourceAffichee.revisionServeur)}</span>{sourceAffichee.brouillon && <>{" "}<span>(brouillon non enregistré)</span></>}</> : <span>aucune</span>}
        {" · "}<span title={etatProjection.etat.etat === "a-jour" ? sourceCourante.revisionServeur : undefined} data-studio-etat-derive-libelle>{etatProjection.libelle}</span>
        {etatProjection.domainesPerimes.length > 0 && <>{" · "}<span data-studio-perimes><span>Données périmées</span>{" : "}{etatProjection.domainesPerimes.map((d, i) => <span key={d}>{i > 0 ? ", " : ""}<span>{LIBELLES_DOMAINES[d]}</span></span>)}</span></>}
      </p>
      <div className="studio-vue3d-bandeau">
        <span role="status" data-studio-vue3d-decompte>{decompte3d(mesh).map((t, i) => <span key={t}>{i > 0 ? " · " : ""}<span>{t}</span></span>)}</span>
        <button type="button" onClick={() => { const m = moteur.current; if (m) cadrer(m, mesh); }} disabled={indisponible}>Recadrer la vue 3D</button>
        <label className="studio-vue3d-case"><input type="checkbox" checked={webgpuDemande} onChange={(e) => setWebgpuDemande(e.target.checked)} data-studio-webgpu-demande /> WebGPU (essai)</label>
        <span role="status" data-studio-moteur-3d={choix3d.moteur} data-studio-moteur-3d-repli={choix3d.repli?.raison ?? ""}>{texteMoteur3d(choix3d)}</span>
      </div>
      {maillage.message && <p className="studio-alert" role="alert" data-studio-maillage-erreur>{maillage.message}</p>}
      {palierQualite > 0 && (() => {
        const r = reglageQualite({ palier: palierQualite, trames: [], changements: 0 }, CAPACITES_RENDU);
        return <p className="studio-info studio-vue3d-qualite" role="status" data-studio-qualite-reduite={palierQualite}>
          <span>Qualité d’affichage réduite sous charge</span>{" : "}
          {descriptionReduction(r, CAPACITES_RENDU).map((t, i) => <span key={t}>{i > 0 ? ", " : ""}<span>{t}</span></span>)}
          {" ; "}<span>accrochage et tolérances inchangés</span>
        </p>;
      })()}
      {maillage.valeur === undefined && !maillage.message && <p className="studio-hint" role="status">{MESSAGES_TACHE.enCours}</p>}
      {indisponible && <p className="studio-alert" role="alert" data-studio-vue3d-indisponible>Vue 3D indisponible : WebGL n’est pas pris en charge par ce navigateur.</p>}
      <div ref={hote} className="studio-vue3d-hote" data-studio-vue3d-outil={outil} data-studio-remplir={remplir ? "" : undefined}
        title={navigation === "plan"
          ? "Repère local 3D : z vers le haut, en mètres. Vue en plan : glisser : déplacer ; molette : zoom."
          : "Repère local 3D : z vers le haut, en mètres. Glisser : orbite ; clic droit ou Maj + glisser : déplacer ; molette : zoom."}>
        {(pointeurs3d ?? []).map((p) => <span key={p.userId} className="studio-vue3d-pointeur" data-tr-pointeur-3d={p.userId} aria-hidden="true" translate="no"
          style={{ color: teintePresence(p.userId), display: "none" }} ref={(el) => { if (el) etiquettes.current.set(p.userId, el); else etiquettes.current.delete(p.userId); }}>{p.nom}</span>)}
        {geste && <span className="studio-vue3d-pousser-etiquette" data-studio-pousser-etiquette={geste.distance} aria-hidden="true"
          style={{ transform: `translate(${geste.ecran.x}px, ${geste.ecran.y}px)` }}>{`${nombre(geste.distance)} m`}{geste.reference && <small>{geste.reference}</small>}</span>}
      </div>
      {!remplir && <p className="studio-hint">{navigation === "plan"
        ? "Repère local 3D : z vers le haut, en mètres. Vue en plan : glisser : déplacer ; molette : zoom."
        : "Repère local 3D : z vers le haut, en mètres. Glisser : orbite ; clic droit ou Maj + glisser : déplacer ; molette : zoom."}</p>}
      {erreur && <p className="studio-alert" role="alert" data-studio-volume-erreur>{erreur}</p>}
      {statut && <p className="studio-info" role="status" data-studio-visualisation-statut>{statut}</p>}
      {(() => { const panneauVisualisation = avecVisualisation && <PanneauVisualisation doc={doc} modifiable={modifiable} sceneChoisie={sceneChoisie} sceneActive={sceneActive} nom={nomScene} calques={calquesVue} mode={mode}
        cible={cibleApparence} couleur={couleur} finition={finition} rendu={{ possible: !raisonRendu, raison: raisonRendu }}
        surChoix={choisirScene} surNom={setNomScene} surCalques={(ids) => setCalquesMontres(ids)} surMode={setMode} surVueDessin={() => { setCalquesMontres(null); setMode(MODE_INITIAL); setSceneChoisie(null); setStatut(""); }}
        surCible={(c) => { setCibleApparence(c); const a = apparenceDe(doc, c); if (a) { setCouleur(a.color); setFinition(a.finish ?? ""); } }} surCouleur={setCouleur} surFinition={setFinition} surAction={visualisation} />;
      // Espace de travail (domaine Visualisation) : les scènes et rendus en tête du panneau latéral.
      const panneaux = <>
      {hotePanneaux && panneauVisualisation}

      {outil === "studio.solide.boite" && <form className="studio-vue3d-formulaire" onSubmit={poserBoite} data-studio-boite aria-labelledby="studio-boite-titre">
        <h3 id="studio-boite-titre"><Icon name="studio-solid-box" size={18} /> Boîte</h3>
        <p className="studio-hint">Cliquez sur la grille pour placer l’origine (coin inférieur), puis saisissez les dimensions. Aucune dimension n’est proposée.</p>
        <fieldset disabled={!modifiable}>
          <legend>Placement et dimensions, en mètres</legend>
          <Champ nom="boite-x" libelle="Origine x (m)" valeur={boite.x} surValeur={(x) => setBoite({ ...boite, x })} />
          <Champ nom="boite-y" libelle="Origine y (m)" valeur={boite.y} surValeur={(y) => setBoite({ ...boite, y })} />
          <Champ nom="boite-z" libelle="Origine z (m)" valeur={boite.z} surValeur={(z) => setBoite({ ...boite, z })} />
          <Champ nom="boite-rotation" libelle="Rotation autour de z (°)" valeur={boite.rotation} surValeur={(rotation) => setBoite({ ...boite, rotation })} />
          <Champ nom="boite-largeur" libelle="Largeur selon x (m)" valeur={boite.largeur} surValeur={(largeur) => setBoite({ ...boite, largeur })} />
          <Champ nom="boite-profondeur" libelle="Profondeur selon y (m)" valeur={boite.profondeur} surValeur={(profondeur) => setBoite({ ...boite, profondeur })} />
          <Champ nom="boite-hauteur" libelle="Hauteur selon z (m)" valeur={boite.hauteur} surValeur={(hauteur) => setBoite({ ...boite, hauteur })} />
          <button type="submit" data-studio-poser-boite>Poser la boîte</button>
        </fieldset>
      </form>}

      {outil === "studio.solide.prisme" && <form className="studio-vue3d-formulaire" onSubmit={poserPrisme} data-studio-prisme aria-labelledby="studio-prisme-titre">
        <h3 id="studio-prisme-titre"><Icon name="studio-solid-prism" size={18} /> Prisme sur profil</h3>
        <p className="studio-hint">Le contour d’une polyligne fermée sert de profil ; choisissez la relation du prisme à cette polyligne et la direction d’extrusion. Rien n’est choisi d’office.</p>
        <fieldset disabled={!modifiable}>
          <legend>Profil, cote et hauteur, en mètres</legend>
          <label>Profil (polyligne fermée)
            <select name="prisme-profil" value={prisme.profil} onChange={(e) => setPrisme({ ...prisme, profil: e.target.value })} data-studio-prisme-profil>
              <option value="">Choisir un profil…</option>
              {profils.map((p, i) => <option key={p.id} value={p.id}>{`Polyligne fermée ${i + 1} (${p.points.length} sommets)`}</option>)}
            </select>
          </label>
          {profils.length === 0 && <p className="studio-hint">Aucune polyligne fermée dans le dessin.</p>}
          <Champ nom="prisme-cote" libelle="Cote de base z (m)" valeur={prisme.cote} surValeur={(cote) => setPrisme({ ...prisme, cote })} />
          <Champ nom="prisme-hauteur" libelle="Hauteur (m)" valeur={prisme.hauteur} surValeur={(hauteur) => setPrisme({ ...prisme, hauteur })} />
          <Champ nom="prisme-rotation" libelle="Rotation autour de z (°)" valeur={prisme.rotation} surValeur={(rotation) => setPrisme({ ...prisme, rotation })} />
          <label>Relation au profil
            <select name="prisme-relation" required value={prisme.relation} onChange={(e) => setPrisme({ ...prisme, relation: e.target.value as ValeursPrisme["relation"] })} data-studio-prisme-relation>
              <option value="">Choisir la relation…</option>
              {RELATIONS_PRISME.map((r) => <option key={r.valeur} value={r.valeur}>{r.libelle}</option>)}
            </select>
          </label>
          {prisme.relation && <p className="studio-hint" data-studio-prisme-relation-aide>{RELATIONS_PRISME.find((r) => r.valeur === prisme.relation)?.aide}</p>}
          <label>Direction d’extrusion
            <select name="prisme-direction" required value={prisme.direction} onChange={(e) => setPrisme({ ...prisme, direction: e.target.value as ValeursPrisme["direction"] })} data-studio-prisme-direction>
              <option value="">Choisir la direction…</option>
              <option value="+z">Vers le haut (+Z, normale du plan)</option>
              <option value="-z">Vers le bas (−Z)</option>
              <option value="vecteur">Vecteur saisi (dx, dy, dz)</option>
            </select>
          </label>
          {prisme.direction === "vecteur" && <>
            <Champ nom="prisme-dx" libelle="Direction dx" valeur={prisme.dx} surValeur={(dx) => setPrisme({ ...prisme, dx })} />
            <Champ nom="prisme-dy" libelle="Direction dy" valeur={prisme.dy} surValeur={(dy) => setPrisme({ ...prisme, dy })} />
            <Champ nom="prisme-dz" libelle="Direction dz" valeur={prisme.dz} surValeur={(dz) => setPrisme({ ...prisme, dz })} />
          </>}
          <button type="submit" data-studio-poser-prisme>Poser le prisme</button>
        </fieldset>
      </form>}

      {outil === "studio.solide.booleen" && <PanneauBooleen doc={doc} revision={empreinte.revision} modifiable={modifiable} surCommandes={surCommandes} surSelection={surSelection} />}

      <PanneauSurfaces doc={doc} outil={outil} revision={empreinte.revision} modifiable={modifiable} selection={selection} {...(layerId ? { layerId } : {})}
        pole={poleSurface} surPole={setPoleSurface} {...(surCommandes ? { surCommandes } : {})} {...(surSelection ? { surSelection } : {})} />
      <PanneauSubdivisions doc={doc} outil={outil} revision={empreinte.revision} modifiable={modifiable} selection={selection} {...(layerId ? { layerId } : {})}
        sommet={sommetSubdivision} surSommet={setSommetSubdivision} {...(surCommandes ? { surCommandes } : {})} {...(surSelection ? { surSelection } : {})} />

      {outil === "studio.solide.face-decaler" && <form className="studio-vue3d-formulaire" onSubmit={saisirPousser} data-studio-pousser-tirer aria-labelledby="studio-pousser-titre">
        <h3 id="studio-pousser-titre"><Icon name="studio-solid-push-pull" size={18} /> Pousser / tirer</h3>
        <p className="studio-hint">Survolez une face : elle s’allume. Glissez-la le long de sa normale (ou cliquez, déplacez, cliquez) : elle s’accroche aux plans des autres faces et au sol, sinon avance au centimètre. Tapez une distance puis Entrée pour une valeur exacte ; double-cliquez une face pour répéter la dernière distance ; Échap annule. Un contour fermé à plat tiré devient un objet extrudé. Hors d’une face, le glisser fait tourner la vue.</p>
        <p role="status" data-studio-pousser-etat={geste ? "geste" : visee ? "visee" : "aucune"}>{geste
          ? `${geste.face.libelle} : ${nombre(geste.distance)} m${geste.reference ? ` · ${geste.reference}` : ""}`
          : visee ? `Face visée : ${visee.libelle}${visee.refus ? ` — ${visee.refus}` : ""}` : "Aucune face visée."}</p>
        <fieldset disabled={!modifiable}>
          <legend>Distance, en mètres</legend>
          <label>Distance (positive vers l’extérieur ; « 1,20 », « 120 cm », « -0,5 »)
            <input ref={champPousser} name="pousser-distance" value={saisiePousser} inputMode="decimal" autoComplete="off" spellCheck={false} data-studio-pousser-saisie
              onChange={(e) => setSaisiePousser(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setSaisiePousser(""); finirGeste(); champPousser.current?.blur(); } }} />
          </label>
          <button type="submit" data-studio-pousser-valider><Icon name="studio-solid-push-pull" size={18} /> Appliquer la distance</button>
          <button type="button" onClick={repeterPousser} disabled={derniere === null} data-studio-pousser-repeter>{derniere === null ? "Répéter la dernière distance" : `Répéter la dernière distance (${nombre(derniere)} m)`}</button>
          {geste && <button type="button" onClick={finirGeste} data-studio-pousser-annuler>Annuler le geste</button>}
        </fieldset>
      </form>}

      {!choisi && outil && ["studio.solide.face-diviser", "studio.solide.pivoter", "studio.solide.resoudre", "studio.solide.cote-face"].includes(outil) && <p className="studio-hint" data-studio-face-indice>Sélectionnez d’abord, dans la vue 3D ou la liste des solides, le solide à modifier.</p>}

      {(solides.length > 0 || exacts.length > 0) && <div className="studio-vue3d-solides" data-studio-solides>
        <h3>Solides libres</h3>
        <ul>
          {exacts.map((s) => (
            <li key={s.id}>
              <button type="button" aria-pressed={s.id === selection} onClick={() => surSelection?.(s.id === selection ? null : s.id)} data-studio-solide={s.id} data-studio-solide-type="exact" data-studio-solide-operation={s.operation}
                data-studio-solide-operandes={s.operation === "epaississement" ? s.surface.id : s.operation === "solidification" ? s.subdivision.id : s.operandes.map((o) => o.id).join(" ")}>
                <Icon name={s.operation === "epaississement" ? "studio-surface-thicken" : s.operation === "solidification" ? "studio-surface-solidify" : "studio-solid-boolean"} size={16} /> {`${descriptionOperande(s)} (noyau exact)`}
              </button>
            </li>
          ))}
          {solides.map((s) => (
            <li key={s.id}>
              <button type="button" aria-pressed={s.id === selection} onClick={() => surSelection?.(s.id === selection ? null : s.id)} data-studio-solide={s.id} data-studio-solide-type={s.type}
                data-studio-solide-relation={lienDe(s)?.relation ?? ""} data-studio-solide-lien={lienDe(s)?.etat ?? ""} data-studio-solide-bascule={s.placement.basculement ? "oui" : "non"}>
                {`${descriptionSolide(s, nombre)} · ${volumeTexte(s)}`}
              </button>
              <label className="studio-hint"><input type="checkbox" checked={groupe.has(s.id)} onChange={() => setGroupe((g) => basculerMembre(g, s.id))} data-studio-groupe-membre={s.id} />Dans le groupe</label>
              {lienDe(s) && <span className="studio-hint" data-studio-solide-lien-texte={s.id}>{descriptionLien(lienDe(s)!)}</span>}
            </li>
          ))}
        </ul>
        {choisiExact && <div data-studio-exact-choisi={choisiExact.id} aria-label="Solide exact sélectionné">
          {choisiExact.operation === "epaississement"
            ? <p>{`Sélection : ${descriptionOperande(choisiExact)}, ${accord(choisiExact.resultat.faces, "face")}, surface conservée : ${descriptionSurface(choisiExact.surface, nombre)}`}</p>
            : choisiExact.operation === "solidification"
            ? <p>{`Sélection : ${descriptionOperande(choisiExact)}, ${accord(choisiExact.resultat.faces, "face")}, surface conservée : ${descriptionSubdivision(choisiExact.subdivision, nombre)}`}</p>
            : <p>{`Sélection : ${descriptionOperande(choisiExact)}, ${accord(choisiExact.resultat.faces, "face")}, opérandes conservés : ${choisiExact.operandes.map((o) => descriptionOperande(o)).join(" ; ")}`}</p>}
          <p className="studio-hint">{choisiExact.operation === "epaississement" || choisiExact.operation === "solidification"
            ? "Solide exact : son brep est celui du noyau exact ; il ne se déplace ni ne se modifie par ses faces. Annulez l’épaississement pour retrouver la surface."
            : "Solide exact : son brep est celui du noyau exact ; il ne se déplace ni ne se modifie par ses faces. Annulez le booléen pour retrouver ses opérandes."}</p>
          <fieldset disabled={!modifiable}>
            <legend>Solide exact</legend>
            <button type="button" onClick={supprimer} data-studio-supprimer-solide><Icon name="studio-solid-delete" size={18} /> Supprimer le solide</button>
          </fieldset>
        </div>}
        {choisi && <form onSubmit={deplacer} data-studio-solide-choisi={choisi.id} aria-label="Solide sélectionné">
          <p>{lienChoisi?.etat === "a-resoudre"
            ? `Sélection : ${descriptionSolide(choisi, nombre)}, origine (${nombre(choisi.placement.origin.x)} ; ${nombre(choisi.placement.origin.y)} ; ${nombre(choisi.placement.origin.z)}) m, volume non évalué`
            : `Sélection : ${descriptionSolide(choisi, nombre)}, origine (${nombre(choisi.placement.origin.x)} ; ${nombre(choisi.placement.origin.y)} ; ${nombre(choisi.placement.origin.z)}) m, volume ${nombre(studioVolumeSolide(choisi))} m³`}</p>
          <fieldset disabled={!modifiable}>
            <legend>Déplacer le solide, en mètres</legend>
            <Champ nom="solide-dx" libelle="dx (m)" valeur={deplacement.dx} surValeur={(dx) => setDeplacement({ ...deplacement, dx })} />
            <Champ nom="solide-dy" libelle="dy (m)" valeur={deplacement.dy} surValeur={(dy) => setDeplacement({ ...deplacement, dy })} />
            <Champ nom="solide-dz" libelle="dz (m)" valeur={deplacement.dz} surValeur={(dz) => setDeplacement({ ...deplacement, dz })} />
            <button type="submit" data-studio-deplacer-solide><Icon name="studio-solid-move" size={18} /> Déplacer le solide</button>
            <button type="button" onClick={supprimer} data-studio-supprimer-solide><Icon name="studio-solid-delete" size={18} /> Supprimer le solide</button>
          </fieldset>
        </form>}
        {choisi && <form onSubmit={pousser} data-studio-face-decaler={choisi.id} aria-label="Pousser / tirer une face">
          <fieldset disabled={!modifiable}>
            <legend>Pousser / tirer une face, en mètres</legend>
            <label>Face
              <select name="face-decaler" required value={facesChoisi.some((f) => f.valeur === face.face) ? face.face : ""} onChange={(e) => setFace({ ...face, face: e.target.value })} data-studio-face-choix>
                <option value="">Choisir la face…</option>
                {facesChoisi.map((f) => <option key={f.valeur} value={f.valeur}>{f.libelle}</option>)}
              </select>
            </label>
            <Champ nom="face-distance" libelle="Distance (m, positive vers l’extérieur)" valeur={face.distance} surValeur={(distance) => setFace({ ...face, distance })} />
            <button type="submit" data-studio-pousser-face><Icon name="studio-solid-push-pull" size={18} /> Pousser / tirer la face</button>
          </fieldset>
        </form>}
        {choisi && <form onSubmit={diviser} data-studio-face-diviser={choisi.id} aria-label="Diviser une face">
          <fieldset disabled={!modifiable}>
            <legend>Diviser une face latérale, en mètres</legend>
            <label>Face latérale
              <select name="face-diviser" required value={facesChoisi.some((f) => f.valeur === division.face) ? division.face : ""} onChange={(e) => setDivision({ ...division, face: e.target.value })} data-studio-division-choix>
                <option value="">Choisir la face…</option>
                {facesChoisi.filter((f) => f.laterale).map((f) => <option key={f.valeur} value={f.valeur}>{f.libelle}</option>)}
              </select>
            </label>
            <Champ nom="division-distance" libelle="Distance depuis le début de l’arête (m)" valeur={division.distance} surValeur={(distance) => setDivision({ ...division, distance })} />
            {lienChoisi?.relation === "reference-liee" && <p className="studio-hint">Prisme en référence liée : l’arête de la polyligne source est divisée ; ses cotes sont réattachées si c’est prouvé, sinon marquées « à résoudre ».</p>}
            <button type="submit" data-studio-diviser-face><Icon name="studio-solid-split-face" size={18} /> Diviser la face</button>
          </fieldset>
        </form>}
        {choisi && <form onSubmit={coter} data-studio-cote-face={choisi.id} aria-label="Coter deux faces du solide">
          <fieldset disabled={!modifiable}>
            <legend>{coteFaces.rattacher ? "Rattacher la cote de face à deux faces" : "Coter deux faces parallèles"}</legend>
            <label>Première face
              <select name="cote-face-a" required value={coteFaces.a} onChange={(e) => setCoteFaces({ ...coteFaces, a: e.target.value })} data-studio-cote-face-a>
                <option value="">Choisir la face…</option>
                {facesChoisi.map((f) => <option key={f.valeur} value={f.valeur}>{f.libelle}</option>)}
              </select>
            </label>
            <label>Seconde face
              <select name="cote-face-b" required value={coteFaces.b} onChange={(e) => setCoteFaces({ ...coteFaces, b: e.target.value })} data-studio-cote-face-b>
                <option value="">Choisir la face…</option>
                {facesChoisi.map((f) => <option key={f.valeur} value={f.valeur}>{f.libelle}</option>)}
              </select>
            </label>
            <p className="studio-hint">La cote suit la face poussée, tirée, déplacée ou pivotée. Si la face cotée est divisée, aucune des deux moitiés n’est choisie à votre place : la cote passe « à résoudre » et se rattache ici.</p>
            <button type="submit" data-studio-coter-faces><Icon name="studio-solid-face-dimension" size={18} /> {coteFaces.rattacher ? "Rattacher la cote" : "Coter les faces"}</button>
          </fieldset>
        </form>}
        {(doc.cotesFaces?.length ?? 0) > 0 && <div data-studio-cotes-faces="">
          <h4>Cotes de faces 3D</h4>
          <ul>
            {(doc.cotesFaces ?? []).map((c) => {
              const s = solides.find((x) => x.id === c.solidId);
              return <li key={c.id} data-studio-cote-face-etat={c.toResolve ? "a-resoudre" : "rattachee"} data-studio-cote-face-id={c.id}>
                <span>{descriptionCoteFace(c, studioValeurCoteFace(solides, c), nombre, s)}</span>
                <button type="button" disabled={!modifiable || !s} aria-pressed={coteFaces.rattacher === c.id} onClick={() => { if (s) surSelection?.(s.id); setCoteFaces({ a: "", b: "", rattacher: coteFaces.rattacher === c.id ? "" : c.id }); }} data-studio-cote-face-rattacher={c.id}>Rattacher</button>
              </li>;
            })}
          </ul>
        </div>}
        {choisi && <form onSubmit={pivoter} data-studio-pivoter={choisi.id} aria-label="Pivoter le solide">
          <fieldset disabled={!modifiable}>
            <legend>Pivoter autour d’un axe passant par l’origine</legend>
            <label>Axe
              <select name="pivot-axe" value={axePivot} onChange={(e) => setAxePivot(e.target.value as AxePivot)} data-studio-pivot-axe>
                {AXES_PIVOT.map((a) => <option key={a.valeur} value={a.valeur}>{a.libelle}</option>)}
              </select>
            </label>
            <Champ nom="pivot-angle" libelle="Angle (°, sens trigonométrique)" valeur={pivot} surValeur={setPivot} />
            <button type="submit" data-studio-pivoter-solide><Icon name="studio-solid-rotate" size={18} /> Pivoter le solide</button>
          </fieldset>
        </form>}
        {choisi && <form onSubmit={mettreAEchelle} data-studio-echelle-3d={choisi.id} aria-label="Mettre le solide à l’échelle">
          <fieldset disabled={!modifiable}>
            <legend>Mettre à l’échelle (dimensions et volume)</legend>
            <Champ nom="echelle-x" libelle="Point fixe x (m)" valeur={echelle3d.x} surValeur={(x) => setEchelle3d({ ...echelle3d, x })} />
            <Champ nom="echelle-y" libelle="Point fixe y (m)" valeur={echelle3d.y} surValeur={(y) => setEchelle3d({ ...echelle3d, y })} />
            <Champ nom="echelle-facteur" libelle="Facteur" valeur={echelle3d.facteur} surValeur={(facteur) => setEchelle3d({ ...echelle3d, facteur })} />
            <button type="submit" data-studio-echelle-3d-appliquer><Icon name="studio-scale" size={18} /> Mettre à l’échelle</button>
          </fieldset>
        </form>}
        {membres.length >= 2 && <div className="studio-vue3d-groupe" data-studio-groupe={membres.join(" ")}>
          <h4>{`Groupe de ${membres.length} solides`}</h4>
          <form onSubmit={(e) => { e.preventDefault(); editerGroupe(commandeDeplacerGroupe(membres, groupeDeplacement), () => setGroupeDeplacement(DEPLACEMENT_VIDE)); }} aria-label="Déplacer le groupe" data-studio-groupe-deplacer>
            <fieldset disabled={!modifiable}>
              <legend>Déplacer le groupe, en mètres</legend>
              <Champ nom="groupe-dx" libelle="dx (m)" valeur={groupeDeplacement.dx} surValeur={(dx) => setGroupeDeplacement({ ...groupeDeplacement, dx })} />
              <Champ nom="groupe-dy" libelle="dy (m)" valeur={groupeDeplacement.dy} surValeur={(dy) => setGroupeDeplacement({ ...groupeDeplacement, dy })} />
              <Champ nom="groupe-dz" libelle="dz (m)" valeur={groupeDeplacement.dz} surValeur={(dz) => setGroupeDeplacement({ ...groupeDeplacement, dz })} />
              <button type="submit" data-studio-groupe-deplacer-appliquer><Icon name="studio-move" size={18} /> Déplacer le groupe</button>
            </fieldset>
          </form>
          <form onSubmit={(e) => { e.preventDefault(); editerGroupe(commandePivoterGroupe(membres, { x: groupeRotation.x, y: groupeRotation.y }, groupeRotation.angle), () => setGroupeRotation({ x: Number.NaN, y: Number.NaN, angle: Number.NaN })); }} aria-label="Pivoter le groupe" data-studio-groupe-pivoter>
            <fieldset disabled={!modifiable}>
              <legend>Pivoter le groupe autour d’un axe vertical</legend>
              <Champ nom="groupe-cx" libelle="Centre x (m)" valeur={groupeRotation.x} surValeur={(x) => setGroupeRotation({ ...groupeRotation, x })} />
              <Champ nom="groupe-cy" libelle="Centre y (m)" valeur={groupeRotation.y} surValeur={(y) => setGroupeRotation({ ...groupeRotation, y })} />
              <Champ nom="groupe-angle" libelle="Angle (°, sens trigonométrique)" valeur={groupeRotation.angle} surValeur={(angle) => setGroupeRotation({ ...groupeRotation, angle })} />
              <button type="submit" data-studio-groupe-pivoter-appliquer><Icon name="studio-solid-rotate" size={18} /> Pivoter le groupe</button>
            </fieldset>
          </form>
          <form onSubmit={(e) => { e.preventDefault(); editerGroupe(commandeEchelleGroupe(membres, { x: groupeEchelle.x, y: groupeEchelle.y }, groupeEchelle.facteur), () => setGroupeEchelle({ x: Number.NaN, y: Number.NaN, facteur: Number.NaN })); }} aria-label="Mettre le groupe à l’échelle" data-studio-groupe-echelle>
            <fieldset disabled={!modifiable}>
              <legend>Mettre le groupe à l’échelle (volumes compris)</legend>
              <Champ nom="groupe-ex" libelle="Point fixe x (m)" valeur={groupeEchelle.x} surValeur={(x) => setGroupeEchelle({ ...groupeEchelle, x })} />
              <Champ nom="groupe-ey" libelle="Point fixe y (m)" valeur={groupeEchelle.y} surValeur={(y) => setGroupeEchelle({ ...groupeEchelle, y })} />
              <Champ nom="groupe-facteur" libelle="Facteur" valeur={groupeEchelle.facteur} surValeur={(facteur) => setGroupeEchelle({ ...groupeEchelle, facteur })} />
              <button type="submit" data-studio-groupe-echelle-appliquer><Icon name="studio-scale" size={18} /> Mettre le groupe à l’échelle</button>
            </fieldset>
          </form>
          <button type="button" disabled={!modifiable} onClick={() => editerGroupe(commandeSupprimerGroupe(membres), () => setGroupe(new Set()))} data-studio-groupe-supprimer>Supprimer le groupe</button>
          <button type="button" onClick={() => setGroupe(new Set())} data-studio-groupe-vider>Vider le groupe</button>
        </div>}
        {choisi && lienChoisi && <div className="studio-vue3d-lien" data-studio-lien-solide={choisi.id} data-studio-lien-etat={lienChoisi.etat} data-studio-lien-relation={lienChoisi.relation}>
          <h4><Icon name="studio-solid-link" size={16} /> Profil source</h4>
          <p role="status">{descriptionLien(lienChoisi)} <NomObjet noms={noms} id={lienChoisi.objectId} /></p>
          {lienChoisi.relation !== "copie-independante" && <fieldset disabled={!modifiable}>
            <legend>Résoudre le lien du solide</legend>
            <button type="button" disabled={lienChoisi.etat !== "a-resoudre" || lienChoisi.motif !== "source-modifiee"} onClick={() => envoyer(commandeResolution(choisi.id, "mettre-a-jour"), () => {})} data-studio-lien-mettre-a-jour>Mettre à jour depuis la source</button>
            <button type="button" onClick={() => envoyer(commandeResolution(choisi.id, "detacher"), () => {})} data-studio-lien-detacher>Détacher (copie indépendante)</button>
          </fieldset>}
        </div>}
      </div>}

      {architecture.length > 0 && <div className="studio-vue3d-solides" data-studio-architecture-vue3d="">
        <h3><Icon name="studio-wall" size={18} /> Murs et ouvertures</h3>
        <p className="studio-hint">Cliquez un mur ou une ouverture (ou choisissez-le ici) : il se modifie dans le panneau Architecture, comme depuis la planche 2D.</p>
        <ul>
          {architecture.map((a) => (
            <li key={a.id}>
              <button type="button" aria-pressed={a.id === selectionArchitecture} disabled={!estSelectionnable(doc, a.layerId)} onClick={() => surSelectionArchitecture?.(a.id === selectionArchitecture ? null : a.id)} data-studio-architecture-3d-objet={a.id} data-studio-type={a.type}>
                <Icon name={a.type === "wall" ? "studio-wall" : a.type === "ladder" ? "studio-ladder" : a.type === "opening" ? "studio-opening" : "studio-structure"} size={16} /> <NomObjet noms={noms} id={a.id} />
              </button>
            </li>
          ))}
        </ul>
      </div>}

      {!hotePanneaux && panneauVisualisation}

      <CouvertureTypes3d />
      {coupe && <div className="studio-vue3d-coupe" data-studio-coupe data-studio-coupe-z={Number.isFinite(coteCoupe) ? coteCoupe : ""} data-studio-coupe-segments={resultatCoupe?.segments.length ?? 0}
        data-studio-coupe-sources={resultatCoupe?.sources.map((s) => s.id).join(" ") ?? ""}>
        <h3><Icon name="studio-section-plane" size={18} /> Coupe horizontale</h3>
        <Champ nom="coupe-z" libelle="Cote de coupe z (m)" valeur={coteCoupe} surValeur={setCoteCoupe} />
        <p role="status">{resultatCoupe
          ? `Coupe dérivée à z = ${nombre(resultatCoupe.source.plan.z)} m : ${accord(resultatCoupe.segments.length, "segment issu", "segments issus")} de ${accord(resultatCoupe.sources.length, "solide")}, non modifiable.`
          : "Saisissez la cote du plan de coupe : aucune cote n’est proposée."}</p>
        {resultatCoupe && resultatCoupe.sources.length > 0 && <ul data-studio-coupe-provenance>
          {resultatCoupe.sources.map((s) => <li key={s.id} data-studio-coupe-source={s.id}>{`Contour de ${accord(s.segments, "segment")}, provenance : solide ${s.id}`}</li>)}
        </ul>}
        {resultatCoupe && resultatCoupe.exactsNonCoupes.length > 0 && <p role="note" data-studio-coupe-exacts-non-coupes={resultatCoupe.exactsNonCoupes.join(" ")}>
          {`Section non dérivée pour ${accord(resultatCoupe.exactsNonCoupes.length, "solide exact", "solides exacts")} dont une face horizontale est dans le plan de coupe : ${resultatCoupe.exactsNonCoupes.join(", ")}.`}</p>}
      </div>}
      </>; return hotePanneaux ? createPortal(<div className="studio-vue3d-panneaux" data-studio-vue3d-panneaux>{panneaux}</div>, hotePanneaux) : panneaux; })()}
    </section>
  );
}

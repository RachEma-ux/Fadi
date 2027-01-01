/**
 * Lecteur de présentation (cas 4, lot C2, volet P, étape 3 ; maquettes `C2-Presentation/maquettes/p3/c2-p3a-lecteur-
 * ordinateur.png` et `c2-p3b-lecteur-telephone.png`, point 59 validé le 29.11.2026). Plein écran au-dessus de la Planche :
 * il ne lit que la scène préparée (.glb compressé meshopt, chargé par le chargeur glTF de Three.js), rejoue la progression
 * unique du plan de vol (lissée), pose les étiquettes des locaux du plan courant, dit le plan (numéro, titre, texte libre),
 * et se pilote à la molette, au doigt, au clavier, par les points des plans et les boutons Précédent / Suivant ; Échap
 * rend la Planche. Version complète sur ordinateur, allégée sur téléphone ou sous 30 images par seconde. Lumière neutre,
 * sans post-traitement ni son : l'ambiance est l'étape 4.
 */
import { type CreditAbord, mouvementDuPlan, add, optiqueRedressee, type VueLecteur, dureeRetour, facteurEnsemble, vueDuRetour, type Exploration, approcherExploration, cameraExploration, deplacerExploration, ouvrirExploration, toucheExploration, tournerExploration, CLE_CIEL_UNIFORME, eclairageUniforme, directionSoleilLecteur, eclairageDuCalcul, eclairementDuPixel, echelleDeLumiere, etapeLecteur, expositionEntre, lumiereDeLaScene, cleDuPlan, creerOccultation, matiereCache, rangerEtiquettes, type EtiquetteScene, type ObjetEtiquete, type RectangleEcran, dansOuverture, objetDuPlan, seTouchent, type PublicationPresentation, type PlanScene, type Vec3, type SceneLecteur, IMAGES_PAR_SECONDE_MIN, amortir, chiffresLecteur, cameraLecteur, cameraLecteurSansTransition, FORMAT_REFERENCE_LECTEUR, pointsExtremes, cadrageLecteur, cadrerLeve, cadrerVolume, amortirCadrage, type CadrageLecteur, reculerCamera, coupeLecteur, decomposerGlb, defilerLecteur, eclairageLecteur, lireSceneLecteur, planCourantLecteur, progressionDuPlan, toucheLecteur, versRepereGltf } from "@parcours/sandbox-planche-model";
import { brancherCalquesLecteur } from "./lecteur-calques";
import { preparerDecouvert } from "./lecteur-decouvert";
import { annonceFiche, ficheDe, FicheObjetVue } from "./fiche-objet";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { creerCiel, creerReflets, preparerReflet, type Reflets } from "./ciel-reflets";
import { NOMBRES, nombreEcran } from "../../../lib/i18n";
import { LecteurScene3D } from "../../../lib/moteur-3d/lecteur-scene";
import { suivreAllegement, type Allegement } from "../../../lib/moteur-3d/allegement";
import { libererZonesLointaines, OCTETS_ZONES_MAX, ordonnerZones, regrouperObjets, zonerScene } from "../../../lib/moteur-3d/niveaux-de-detail";
import { creerMoteurWebGl2 } from "../../../lib/moteur-3d/webgl2";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { type ComposeurLiberable, libererComposeur } from "./liberer-effets";
import { texteCreditsLecteur } from "./panneau-publication-abords";
import { messageCalcul } from "./message-calcul";
import { effetsAmbianceC2, profilRenduEffectif, type ProfilRendu } from "../../../lib/moteur-3d/profils";

type Version = "complete" | "allegee";

/** Molette : progression par pixel ; doigt : un peu plus vif (le geste est court). */
const PAR_PIXEL_MOLETTE = 0.0006;
const PAR_PIXEL_DOIGT = 0.002;
/** Écart entre le point d'une étiquette et son texte (px ; le point est posé par `.planche-lecteur-etiquette::before`). */
const ECART_POINT = 14;
/** Air gardé entre deux étiquettes, et autour des textes et boutons de l'écran (px). */
const AIR = 8;
/** Textes et boutons que les étiquettes ne recouvrent pas. */
const OCCUPES = ".planche-lecteur-marque, .planche-lecteur-haut > *, .planche-lecteur-points, .planche-lecteur-scene, .planche-lecteur-defiler, .planche-lecteur-nav button";
const borner = (x: number, max: number) => Math.min(max, Math.max(-max, x));

const deux = (x: number) => x.toLocaleString(NOMBRES, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const metres = (x: number) => x.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function titrePlanLecteur(p: PlanScene): string {
  if (p.nature === "local") return p.nom ?? t("planche.lecteur.titre.local-absent");
  if (p.nature === "niveau") return p.nom ? t("planche.vol.titre.niveau", { niveau: p.nom }) : t("planche.vol.titre.niveau-absent");
  if (p.nature === "scene") return p.nom ?? t("planche.vol.titre.scene-absente");
  return t(`planche.vol.titre.${p.nature}`);
}

/** Nom d'un plan dans la liste : une vue d'ensemble y porte son texte, sans quoi deux vues différentes auraient le même nom. */
const nomDansLaListe = (p: PlanScene) => (p.nature === "ensemble" && p.texte ? p.texte : titrePlanLecteur(p));

function texteChiffres(c: { readonly niveaux: number; readonly locaux: number; readonly surface: number | null }): string {
  const parties: string[] = [];
  if (c.niveaux > 0) parties.push(c.niveaux === 1 ? t("planche.lecteur.chiffres.niveau") : t("planche.lecteur.chiffres.niveaux", { n: String(c.niveaux) }));
  parties.push(c.locaux === 1 ? t("planche.lecteur.chiffres.local") : t("planche.lecteur.chiffres.locaux", { n: String(c.locaux) }));
  parties.push(c.surface === null ? t("planche.lecteur.chiffres.sans-surface") : t("planche.lecteur.chiffres.surface", { surface: deux(c.surface) }));
  parties.push(t("planche.lecteur.chiffres.source"));
  return parties.join(" · ");
}

/** Triangles d'un maillage, placés dans la scène : neuf nombres par triangle (occultation des étiquettes). */
function trianglesPlaces(m: THREE.Mesh): Float32Array {
  const p = m.geometry.getAttribute("position");
  const ordre = m.geometry.getIndex();
  const n = ordre?.count ?? p.count;
  const r = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) v.fromBufferAttribute(p, ordre ? ordre.getX(i) : i).applyMatrix4(m.matrixWorld).toArray(r, i * 3);
  return r;
}

/** Ombre du soleil sur tout le bâtiment. */
function ombrer(soleil: THREE.DirectionalLight): void {
  soleil.castShadow = true;
  soleil.shadow.bias = -0.0005;
  soleil.shadow.normalBias = 0.03;
  soleil.shadow.mapSize.set(2048, 2048);
  Object.assign(soleil.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 200 });
}

/** Carte de lumière de la scène, prête pour les matériaux (seconde série de coordonnées). */
async function carteDeLumiere(p: NonNullable<ReturnType<typeof lumiereDeLaScene>>): Promise<THREE.DataTexture> {
  const { largeur, hauteur } = p.lumiere;
  // Les pixels sont des nombres, pas une couleur : aucune conversion.
  const image = await createImageBitmap(new Blob([p.image as Uint8Array<ArrayBuffer>], { type: p.type }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = document.createElement("canvas");
  c.width = largeur;
  c.height = hauteur;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  image.close();
  const pixels = g.getImageData(0, 0, largeur, hauteur).data, d = new Uint16Array(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    eclairementDuPixel(pixels, i).forEach((v, k) => void (d[i + k] = THREE.DataUtils.toHalfFloat(v)));
    d[i + 3] = 0x3c00;
  }
  const t = new THREE.DataTexture(d, largeur, hauteur, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.channel = 1;
  t.repeat.set(...echelleDeLumiere(p.lumiere));
  t.needsUpdate = true;
  return t;
}

/** Étiquettes montrées au plan courant : le local visité, les locaux de l'étage traversé, tous pour la vue d'ensemble. */
function etiquettesDuPlan(p: PlanScene | undefined, e: EtiquetteScene): boolean {
  if (!p) return false;
  if (p.nature === "local") return e.local === p.ref;
  if (p.nature === "niveau") return p.nom !== undefined && e.niveau === p.nom;
  return p.nature === "ensemble";
}

/** Ambiance de l'étape 4 (maquettes p3a à p3c et p4) : interrupteurs de la Planche, soleil de la vue, sons par plan. */
export interface AmbianceLecteur {
  readonly environnement: boolean;
  readonly halo: boolean;
  readonly etalonnage: boolean;
  readonly etiquettes: boolean;
  readonly son: boolean;
  /** Direction du soleil (repère de la Planche, vers le soleil) ; `null` = pas de soleil (nuit, non saisi). */
  readonly soleil: { readonly x: number; readonly y: number; readonly z: number } | null;
  /** Son de chaque plan, par clé stable du plan (`cleDuPlan`) : adresse data:. */
  readonly sons: Readonly<Record<string, string>>;
  /** X-360 : crédits des abords servis avec la version « avec abords » (absents sinon). */
  readonly credits?: readonly CreditAbord[];
}
const AMBIANCE_NEUTRE: AmbianceLecteur = { environnement: false, halo: false, etalonnage: false, etiquettes: true, son: false, soleil: null, sons: {} };

/** Ambiance d'une présentation publiée (étape 5) : interrupteurs, soleil et sons figés à la publication. */
export function ambianceDePublication(p: Pick<PublicationPresentation, "ambiance" | "soleil" | "sons" | "abords">): AmbianceLecteur {
  return { ...p.ambiance, soleil: p.soleil, sons: Object.fromEntries(Object.entries(p.sons).map(([k, x]) => [k, x.donnees])), credits: p.abords?.credits ?? [] };
}

/** Luminance linéaire d'une couleur `0xRRGGBB`. */
const luminance = (hex: number) => {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
/** Clarté du ciel par temps clair, rapportée à la lumière du soleil : celle du fond suit celle des façades, du jour au soir. */
const PART_DU_CIEL = 0.25;
/** Brume du ciel calculé (m) : le lointain seulement, le bâtiment garde ses couleurs. */
const BRUME_CIEL = { proche: 60, lointain: 260 };

/** Grain fin, vignettage et teinte du soir (écrits dans le dépôt, sans bibliothèque). */
const PASSE_ETALONNAGE = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, clarte: { value: 1 } },
  vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader:
    "uniform sampler2D tDiffuse;uniform float t,clarte;varying vec2 vUv;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t)*43758.5453);}void main(){vec4 c=texture2D(tDiffuse,vUv);float v=smoothstep(0.95,0.25,length(vUv-.5));c.rgb*=mix(.72,1.,v);c.rgb*=vec3(1.04,.99,.93);c.rgb+=(h(vUv*1000.)-.5)*.05/clarte;gl_FragColor=c;}",
};

interface ProfilsLecteur {
  readonly ouvert: boolean;
  readonly profil: ProfilRendu;
  readonly planDeVol: boolean;
  readonly onOuvrir: () => void;
  readonly onFermer: () => void;
  readonly onChoisir: (profil: ProfilRendu) => void;
}

interface PropsLecteur {
  readonly charger: (v: Version) => Promise<Uint8Array>;
  readonly versionInitiale: Version;
  readonly telephone: boolean;
  readonly onQuitter: () => void;
  readonly onVersion?: (v: Version) => void;
  readonly ambiance?: AmbianceLecteur;
  readonly afficherProfils?: (props: ProfilsLecteur) => ReactNode;
  readonly profilInitial?: ProfilRendu;
  /** « Lire ce plan » : joue le mouvement de ce seul plan à l'ouverture, puis rend la main. */
  readonly planInitial?: number;
}

export function LecteurPresentation({ charger, versionInitiale, telephone, onQuitter, onVersion,
  ambiance = AMBIANCE_NEUTRE, afficherProfils, profilInitial = "technique", planInitial }: PropsLecteur) {
  const profilsRendu = afficherProfils !== undefined;
  const amb = useRef(ambiance);
  amb.current = ambiance;
  const [sonActif, setSonActif] = useState(false);
  const [effets, setEffets] = useState<string>("");
  const [mentions, setMentions] = useState<string | null>(null);
  const hote = useRef<HTMLDivElement>(null);
  const couche = useRef<HTMLDivElement>(null);
  const barre = useRef<HTMLElement>(null);
  const visee = useRef(0);
  const planJoue = useRef(false);
  const mediaMouvement = useRef(false);
  const [mouvementReduit, setMouvementReduit] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualiser = () => {
      mediaMouvement.current = media.matches;
      setMouvementReduit(media.matches);
    };
    actualiser();
    media.addEventListener("change", actualiser);
    return () => media.removeEventListener("change", actualiser);
  }, []);
  const [version, setVersion] = useState<Version>(versionInitiale);
  // Le système reprend parfois la carte graphique, page en arrière-plan sur un téléphone. Au retour, la scène se refait au
  // même endroit : les ombres et les cartes dessinées une seule fois étaient perdues.
  const [reprise, reprendreScene] = useState(0);
  const [scene, setScene] = useState<SceneLecteur | null>(null);
  const [profil, setProfil] = useState<ProfilRendu>(profilInitial);
  // Repliée, la liste ne montre que les points et le nom du plan en cours : le bâtiment reste visible.
  const [listeOuverte, ouvrirListe] = useState(false);
  // Fiche ouverte : rang de l'étiquette touchée, locaux puis objets (PLA-366).
  const [touche, setTouche] = useState<number | null>(null);
  const toucheRef = useRef(touche);
  toucheRef.current = touche;
  const croix = useRef<HTMLButtonElement | null>(null);
  /** Début du geste sur une étiquette : au-delà de quelques pixels, il fait défiler ou tourner et n'ouvre rien. */
  const appui = useRef<{ x: number; y: number; ecart: number } | null>(null);
  const [profilsOuverts, setProfilsOuverts] = useState(false);
  const planDeVol = (scene?.plans.length ?? 0) > 0;
  const profilRef = useRef<ProfilRendu>("technique");
  profilRef.current = profilsRendu ? profilRenduEffectif(profil, { analyseQualifiee: false, planDeVol }) : "technique";
  const profilsOuvertsRef = useRef(false);
  profilsOuvertsRef.current = profilsRendu && profilsOuverts;
  useEffect(() => {
    if (profilsRendu) return;
    setProfil("technique");
    setProfilsOuverts(false);
  }, [profilsRendu]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [plan, setPlan] = useState(0);
  // Exploration libre : la progression du récit attend où elle est ; le retour ramène la vue au récit sans à-coup.
  const [libre, setLibre] = useState<Exploration["mode"] | null>(null);
  const exploration = useRef<Exploration | null>(null);
  const retour = useRef<{ mode: Exploration["mode"]; depart: VueLecteur; k: number } | null>(null);
  /** Vue montrée à la dernière image, avec le plan et la progression du récit. */
  const posee = useRef<(VueLecteur & { rang: number; progression: number; droites: number }) | null>(null);
  /** Part des verticales droites de la vue que l'exploration a quittée. */
  const departDroites = useRef(0);
  const quitter = useRef(onQuitter);
  quitter.current = onQuitter;
  const signaler = useRef(onVersion);
  signaler.current = onVersion;

  useEffect(() => {
    const el = hote.current;
    if (!el) return;
    let fini = false;
    let id = 0;
    const canvas = document.createElement("canvas");
    canvas.className = "planche-lecteur-rendu";
    const lecteur = new LecteurScene3D<THREE.WebGLRenderer>(canvas, { champDeVisionDeg: 50, proche: 0.05, lointain: 2000 });
    const scene3 = lecteur.scene;
    const camera = lecteur.perspective;
    let composer: (ComposeurLiberable & { render(): void; setSize(w: number, h: number): void }) | null = null;
    let reflets: Reflets | null = null;
    let decouvert: ReturnType<typeof preparerDecouvert> = null;
    let allegement: Allegement | null = null;
    let passeHalo: { threshold: number } | null = null;
    let passeGrain: { uniforms: { t: { value: number }; clarte: { value: number } } } | null = null;
    const dessinerAvecEffets = () => composer?.render();
    const coupe = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const taille = () => {
      const r = el.getBoundingClientRect();
      lecteur.redimensionner(r.width, r.height, { styles: true, rendre: false });
      composer?.setSize(r.width, r.height);
    };
    const libererMaillages = (racine: THREE.Object3D) => {
      racine.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
          (x as THREE.MeshStandardMaterial).map?.dispose();
          (x as THREE.MeshStandardMaterial).lightMap?.dispose();
          x.dispose();
        });
      });
    };
    // Changement de version : la dernière image reste à l'écran jusqu'au premier dessin de la nouvelle.
    let derniereImage: HTMLCanvasElement | null = el.querySelector("canvas[data-planche-lecteur-image]");
    let dessinee = false;
    const garderImage = () => {
      if (!dessinee || !canvas.width || !canvas.height) return;
      const image = document.createElement("canvas");
      image.width = canvas.width;
      image.height = canvas.height;
      image.className = "planche-lecteur-rendu planche-lecteur-image";
      image.dataset["plancheLecteurImage"] = "";
      image.getContext("2d")?.drawImage(canvas, 0, 0);
      canvas.after(image);
    };
    const nettoyer = () => {
      fini = true;
      garderImage();
      cancelAnimationFrame(id);
      window.removeEventListener("resize", taille);
      if (composer) libererComposeur(composer);
      composer = null;
      reflets?.liberer();
      decouvert?.liberer();
      allegement?.liberer();
      lecteur.liberer();
      libererMaillages(scene3);
      if (scene3.background instanceof THREE.Texture) scene3.background.dispose();
      canvas.remove();
    };
    void (async () => {
      try {
        const renderer = creerMoteurWebGl2(canvas, { antialias: true, preserveDrawingBuffer: true });
        ordonnerZones(renderer);
        lecteur.installerMoteur(renderer, "webgl2");
        el.prepend(canvas);
        canvas.addEventListener("webglcontextlost", () => { dessinee = false; });
        canvas.addEventListener("webglcontextrestored", () => { if (!fini) reprendreScene((n) => n + 1); });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.localClippingEnabled = true;
        scene3.background = new THREE.Color(0x2c2c2c);
        const a = amb.current;
        const avecEffets = version === "complete";
        taille();
        window.addEventListener("resize", taille);
        const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("three/addons/loaders/GLTFLoader.js"), import("three/addons/libs/meshopt_decoder.module.js")]);
        const octets = await charger(version);
        if (fini) return;
        const decompose = decomposerGlb(octets);
        const s = lireSceneLecteur(decompose.json);
        if (!s) throw new Error("format");
        const credit = (decompose.json as { asset?: { copyright?: unknown } }).asset?.copyright;
        setMentions(typeof credit === "string" ? credit : null);
        const soleilVu = a.environnement && a.soleil !== null && a.soleil.z > 0;
        // P.118 bis : ciel, brume, lumière d'ambiance et soleil suivent la hauteur du soleil de la vue (jour, crépuscule,
        // nuit) ; le ciel du soir des maquettes p3a à p3c ne vaut plus que pour un soleil bas ou absent.
        // Copie sans la position du terrain : elle porte la lumière d'un ciel uniforme, sans soleil (X-357).
        const portee = lumiereDeLaScene(decompose);
        const uniforme = portee?.lumiere.cle === CLE_CIEL_UNIFORME && a.soleil === null;
        const ecl = uniforme ? eclairageUniforme(a.environnement) : eclairageLecteur(a.environnement, a.soleil);
        const halo = a.halo ? ecl.halo : null;
        const vers = directionSoleilLecteur(a.environnement, a.soleil);
        // Ciel selon l'heure (F4-011), quand le soleil de la vue est levé et connu ; sinon le dégradé.
        const cielCalcule = soleilVu ? creerCiel(vers, (PART_DU_CIEL * ecl.soleil.intensite * luminance(ecl.soleil.couleur)) / Math.PI, telephone ? 128 : 256) : null;
        if (cielCalcule) scene3.background = cielCalcule.texture;
        else if (ecl.ciel) {
          const ciel = document.createElement("canvas");
          ciel.width = 4;
          ciel.height = 256;
          const cg = ciel.getContext("2d");
          if (cg) {
            const gr = cg.createLinearGradient(0, 0, 0, 256);
            for (const arret of ecl.ciel) gr.addColorStop(arret.position, arret.couleur);
            cg.fillStyle = gr;
            cg.fillRect(0, 0, 4, 256);
            const tex = new THREE.CanvasTexture(ciel);
            tex.colorSpace = THREE.SRGBColorSpace;
            scene3.background = tex;
          }
        }
        const brume = cielCalcule ? { couleur: cielCalcule.horizon, ...BRUME_CIEL } : ecl.brume;
        if (brume) scene3.fog = new THREE.Fog(brume.couleur, brume.proche, brume.lointain);
        const ambiante = new THREE.HemisphereLight(ecl.hemisphere.ciel, ecl.hemisphere.sol, ecl.hemisphere.intensite);
        scene3.add(ambiante);
        renderer.toneMappingExposure = ecl.exposition;
        if (a.environnement && !telephone && !uniforme) {
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        }
        const soleil = new THREE.DirectionalLight(ecl.soleil.couleur, ecl.soleil.intensite);
        soleil.position.set(...vers).multiplyScalar(soleilVu ? 60 : 1);
        if (renderer.shadowMap.enabled && soleilVu) ombrer(soleil);
        scene3.add(soleil);
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.parseAsync(octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer, "");
        if (fini) {
          libererMaillages(gltf.scene);
          return;
        }
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
            mat.clippingPlanes = [coupe];
            // P.118 bis : les étages coupés ne portent plus d'ombre dans les locaux qu'ils ne cachent plus.
            mat.clipShadows = true;
            mat.side = THREE.DoubleSide;
            // Un sol texturé se voit en rasant : sans ce filtre, son motif devient flou au loin.
            const map = (mat as THREE.MeshStandardMaterial).map;
            if (map) map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            // Un métal ne montre que ce qu'il reflète : sans ciel ni pièce à refléter, il serait noir hors du soleil. Il garde
            // alors sa couleur et sa rugosité ; son métal reste écrit dans la scène. Une face sans matière d'une scène publiée
            // avant le matériau neutre de la présentation reçoit le métal par défaut de glTF, sans nom : il n'est jamais montré.
            const std = mat as THREE.MeshStandardMaterial;
            const refletsPrevus = cielCalcule !== null && avecEffets;
            if (std.isMeshStandardMaterial && (!refletsPrevus || (std.metalness === 1 && !std.metalnessMap && !std.name))) std.metalness = 0;
            if (refletsPrevus && std.isMeshStandardMaterial) preparerReflet(std);
          }
        });
        scene3.add(gltf.scene);
        const calqueDe = (o: THREE.Object3D | null): string | undefined => (o ? ((o.userData as { fadi?: { calquePresentation?: string } }).fadi?.calquePresentation ?? calqueDe(o.parent)) : undefined);
        gltf.scene.updateMatrixWorld(true);
        // Un calque animé garde ses objets : ils se lèvent ou se cachent avec lui.
        const anime = (o: THREE.Object3D) => (o.userData as { fadi?: { calquePresentation?: string } }).fadi?.calquePresentation !== undefined;
        regrouperObjets(gltf.scene, anime);
        // Lumière des pièces (X-357), calculée à la préparation pour cet éclairage-ci : elle remplace la lumière d'ambiance.
        // Un autre ciel ou un autre soleil que ceux du calcul : la scène garde l'éclairage ordinaire.
        const lumiere = portee && (uniforme || portee.lumiere.cle === eclairageDuCalcul(ecl, vers)?.cle) ? portee.lumiere : null;
        if (lumiere) {
          const carte = await carteDeLumiere(portee!);
          if (fini) {
            carte.dispose();
            libererMaillages(gltf.scene);
            return;
          }
          scene3.remove(ambiante);
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) (mat as THREE.MeshStandardMaterial).lightMap = carte;
          });
          if (s.animationCalquesC2) decouvert = preparerDecouvert(renderer, gltf.scene, s.animationCalquesC2.calques.map((c) => c.id), calqueDe, ecl, avecEffets ? 15 : 8);
          // Le soleil direct n'est pas dans la carte. La scène et le soleil ne bougent pas : l'ombre ne se redessine que si la
          // coupe d'étage change, ce qu'un téléphone peut suivre. Un ciel uniforme n'a ni soleil ni ombre portée.
          if (!uniforme) {
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            renderer.shadowMap.autoUpdate = false;
            renderer.shadowMap.needsUpdate = true;
            ombrer(soleil);
          }
        }
        // Ambiance : les baies gardent leurs réglages GLB pour le profil Architectural.
        const emissions = new Map<THREE.MeshStandardMaterial, { couleur: THREE.Color; intensite: number }>();
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          if (renderer.shadowMap.enabled) {
            // Avec la lumière des pièces, le soleil traverse les vitres, comme dans le calcul.
            m.castShadow = !lumiere || (Array.isArray(m.material) ? m.material : [m.material]).some((x) => !x.transparent || matiereCache(x.opacity));
            m.receiveShadow = true;
          }
          if (halo && avecEffets)
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
              const std = mat as THREE.MeshStandardMaterial;
              if (std.transparent && std.opacity < 1 && std.emissive) {
                if (!emissions.has(std)) emissions.set(std, { couleur: std.emissive.clone(), intensite: std.emissiveIntensity });
                std.emissive.set(0xffb966);
                std.emissiveIntensity = halo.vitres;
              }
            }
        });
        if ((halo || a.etalonnage) && avecEffets) {
          const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }] = await Promise.all([
            import("three/addons/postprocessing/EffectComposer.js"),
            import("three/addons/postprocessing/RenderPass.js"),
            import("three/addons/postprocessing/UnrealBloomPass.js"),
            import("three/addons/postprocessing/ShaderPass.js"),
            import("three/addons/postprocessing/OutputPass.js"),
          ]);
          if (fini) return;
          const r = el.getBoundingClientRect();
          const c = new EffectComposer(renderer);
          c.addPass(new RenderPass(scene3, camera));
          if (halo) c.addPass((passeHalo = new UnrealBloomPass(new THREE.Vector2(r.width, r.height), halo.force, 0.6, halo.seuil)));
          if (a.etalonnage) {
            const g = new ShaderPass(PASSE_ETALONNAGE);
            passeGrain = g as unknown as NonNullable<typeof passeGrain>;
            c.addPass(g);
          }
          c.addPass(new OutputPass());
          c.setSize(r.width, r.height);
          composer = c;
        }
        // Étiquettes : nœuds de la scène, posés au centre des locaux (repère glTF après la racine).
        // Celles des objets (porte d'entrée, baies) suivent, dans l'ordre de `lireSceneLecteur` : celui des nœuds.
        const poses: { local?: string; montree: (p: PlanScene | undefined) => boolean; priorite: number; p: THREE.Vector3; ouverture?: { coins: THREE.Vector3[]; dedans: (q: { x: number; y: number; z: number }) => boolean } }[] = [];
        const objets: typeof poses = [];
        gltf.scene.traverse((o) => {
          const { etiquette: e, objet } = (o.userData as { fadi?: { etiquette?: EtiquetteScene; objet?: ObjetEtiquete } }).fadi ?? {};
          // Posée à hauteur des yeux (1,2 m au-dessus du sol du local), sous la coupe de l'étage.
          if (e) poses.push({ local: e.local, montree: (p) => etiquettesDuPlan(p, e), priorite: e.surface ?? 0, p: o.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.2, 0)) });
          // Un objet cède sa place à un local.
          if (objet) {
            const l = objet.largeur / 2, h = objet.hauteur / 2, inverse = o.matrixWorld.clone().invert();
            objets.push({
              ...(objet.local ? { local: objet.local } : {}), montree: (p) => objetDuPlan(p, objet), priorite: -1 / (objet.largeur * objet.hauteur), p: o.getWorldPosition(new THREE.Vector3()),
              ouverture: {
                coins: [[-l, -h], [l, -h], [l, h], [-l, h]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(o.matrixWorld)),
                dedans: (q) => dansOuverture(objet, new THREE.Vector3(q.x, q.y, q.z).applyMatrix4(inverse)),
              },
            });
          }
        });
        const eclairees = poses.slice(0, ecl.lampes.max);
        poses.push(...objets);
        // Une étiquette ne s'affiche que si son local se voit depuis la caméra (22 décembre 2026) : ni toiture ni mur devant.
        // Chaque calque animé cache les étiquettes de là où il se trouve ; caché, il n'en cache aucune.
        const caches = new Map<string | undefined, Float32Array[]>();
        if (a.etiquettes && poses.length)
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            const mat = m.isMesh ? (Array.isArray(m.material) ? m.material[0] : m.material) : undefined;
            if (!mat || (mat.transparent && !matiereCache(mat.opacity))) return;
            const calque = calqueDe(m), lots = caches.get(calque) ?? [];
            lots.push(trianglesPlaces(m));
            caches.set(calque, lots);
          });
        const occultations = [...caches].map(([calque, lots]) => ({ calque, occultation: creerOccultation(lots) }));
        const tailles: { l: number; h: number }[] = [];
        let occupes: RectangleEcran[] = [];
        let occupesLus = -Infinity;
        /** Nom du plan en cours, sorti de la liste repliée : il s'efface devant une étiquette. */
        let nomDuPlan: RectangleEcran | null = null;
        const lampes = new Map<string, THREE.PointLight>();
        for (const x of eclairees) {
          const l = new THREE.PointLight(0xffc07a, ecl.lampes.intensite, 9, 1.6);
          l.position.copy(x.p).add(new THREE.Vector3(0, 0.8, 0));
          scene3.add(l);
          lampes.set(x.local!, l);
        }
        scene3.updateMatrixWorld(true);
        const calquesAnimables = brancherCalquesLecteur(s, gltf.scene, lampes);
        camera.fov = s.vol.champDeVision;
        camera.updateProjectionMatrix();
        const noterEffets = (postTraitement: boolean) => {
          setEffets([a.environnement && "ciel", a.environnement && ecl.moment, cielCalcule && "ciel-calcule", reflets && "reflets", soleil.castShadow && "ombres", lumiere && "lumiere", postTraitement && composer && halo && "halo", postTraitement && composer && a.etalonnage && "grain"].filter(Boolean).join(" "));
        };
        // Reflets propres à chaque pièce (X-359) : la version allégée, celle du téléphone, garde le ciel sans eux.
        if (cielCalcule && avecEffets) reflets = creerReflets(renderer, scene3, cielCalcule.texture, telephone ? 128 : 256);
        let refletsDe = -1;
        let postTraitement = true;
        noterEffets(postTraitement);
        setScene(s);
        // Boucle : progression lissée vers la visée ; étiquettes et barre posées sans rendu React.
        let courante = -1;
        if (planInitial !== undefined && !planJoue.current && s.plans[planInitial]) {
          planJoue.current = true;
          const m = mouvementDuPlan(s.vol, planInitial);
          courante = m.debut;
          // Au premier plan, la fin du mouvement touche le plan suivant : on s'arrête juste avant.
          visee.current = planInitial === 0 && s.plans.length > 1 ? m.fin * (1 - 1e-6) : m.fin;
        }
        let derniere = performance.now();
        let planAffiche = -1;
        let temoinCamera = "";
        let derniereProgression = "";
        let temoinCalques: string | null = null;
        // Arrivée : cadrage voulu et cadrage montré ; le bâtiment tient dans la place que laissent les textes.
        const premier = s.plans[0]?.nature === "arrivee" ? cameraLecteur(s, 0) : null;
        // Par calque animé, une seule fois, avant tout mouvement ; `undefined` : ce qui ne bouge pas.
        const parCalque = new Map<string | undefined, Vec3[]>();
        if (premier || calquesAnimables || s.plans.some((x) => x.nature === "ensemble"))
          for (const calque of [undefined, ...(calquesAnimables ? s.animationCalquesC2!.calques.map((c) => c.id) : [])])
            parCalque.set(calque, pointsExtremes((voir) => {
              const v = new THREE.Vector3();
              gltf.scene.traverse((o) => {
                const m = o as THREE.Mesh, p = m.isMesh ? m.geometry.getAttribute("position") : null;
                if (!p || (calquesAnimables ? calqueDe(m) : undefined) !== calque) return;
                // Repère de la Planche, comme la caméra du plan de vol.
                for (let k = 0; k < p.count; k++) voir(v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld).x, -v.z, v.y);
              });
            }).filter(Boolean));
        const extremes = [...parCalque.values()].flat();
        /** Le bâtiment et ses calques là où ce plan les mène ; `null` si rien ne s'y écarte. */
        const leves = new Map<PlanScene, Vec3[] | null>();
        const extremesLeves = (x: PlanScene): Vec3[] | null => {
          if (!leves.has(x)) {
            const poses = calquesAnimables?.arrivee(x).filter((c) => c.visible && Math.abs(c.decalageM) > 1e-3) ?? [];
            leves.set(x, poses.length ? [...extremes, ...poses.flatMap((c) => (parCalque.get(c.calqueId) ?? []).map((q) => ({ ...q, z: q.z + c.decalageM })))] : null);
          }
          return leves.get(x)!;
        };
        // Vue d'ensemble sur un écran en hauteur : distance calculée une fois par plan et par taille d'écran.
        const ensembles = new Map<string, number | null>();
        const distanceEnsemble = (r: { width: number; height: number }) => (x: PlanScene): number | null => {
          const cle = `${s.plans.indexOf(x)}:${r.width}:${r.height}`;
          if (!ensembles.has(cle)) ensembles.set(cle, facteurEnsemble({ position: x.position, cible: x.cible, champ: s.vol.champDeVision, largeur: r.width, hauteur: r.height, verticales: x.verticales === true }, extremesLeves(x) ?? extremes));
          return ensembles.get(cle)!;
        };
        // Un écran large garde dans l'image ce qui se lève et ce qui reste ; le téléphone recule déjà la vue d'ensemble.
        const cadresLeves = new Map<string, CadrageLecteur | null>();
        const cadreLeve = (r: { width: number; height: number }) => (x: PlanScene): CadrageLecteur | null => {
          const points = extremesLeves(x);
          if (!points || (r.height > r.width && x.nature === "ensemble")) return null;
          const cle = `${s.plans.indexOf(x)}:${r.width}:${r.height}`;
          if (!cadresLeves.has(cle)) cadresLeves.set(cle, cadrerLeve({ position: x.position, cible: x.cible, champ: s.vol.champDeVision, largeur: r.width, hauteur: r.height, verticales: x.verticales === true }, points));
          return cadresLeves.get(cle)!;
        };
        // Une fois la scène entière lue (étiquettes, cadrage) : elle ne se dessine plus que par zones visibles (PLA-302).
        zonerScene(gltf.scene, anime);
        gltf.scene.updateMatrixWorld(true);
        // Sans simplificateur, la scène reste exacte.
        void suivreAllegement(gltf.scene).then((x) => (fini ? x?.liberer() : (allegement = x)), () => undefined);
        let cadreVoulu: CadrageLecteur | null = null;
        let cadreMontre: CadrageLecteur | null = null;
        let images = 0;
        let debut = performance.now();
        let mesure = version === "complete";
        const pas = (maintenant: number) => {
          if (fini) return;
          const dt = Math.min(0.1, (maintenant - derniere) / 1000);
          derniere = maintenant;
          const reduit = mediaMouvement.current;
          courante = reduit || courante < 0 ? visee.current : amortir(courante, visee.current, dt);
          const r = el.getBoundingClientRect();
          // L'arrivée se cadre dans la place laissée par les textes ; sur un écran étroit, la vue d'ensemble recule (plan de vol inchangé).
          // En mouvement réduit, il est celui de la station du plan affiché : la caméra reste fixe et ne sort pas des locaux.
          const station = reduit ? progressionDuPlan(s, planCourantLecteur(s, courante)) : courante;
          const rang = planCourantLecteur(s, courante);
          // Textes et boutons de l'écran : relus quatre fois par seconde, ils ne bougent qu'au changement de plan ou de taille.
          if (maintenant - occupesLus > 250) {
            const place = (x: Element): RectangleEcran => {
              const b = x.getBoundingClientRect();
              return { x0: b.left - r.left - AIR, y0: b.top - r.top - AIR, x1: b.right - r.left + AIR, y1: b.bottom - r.top + AIR };
            };
            occupes = [...el.querySelectorAll(OCCUPES)].map(place);
            const nom = el.querySelector(".planche-lecteur-points.est-repliee .est-courant > span");
            nomDuPlan = nom && place(nom);
            // Le cadrage attend que le titre de ce plan-ci soit à l'écran.
            const pose = el.querySelector("[data-planche-lecteur-rang]")?.getAttribute("data-planche-lecteur-rang") === String(rang);
            if (pose) {
              occupesLus = maintenant;
              if (rang === 0 && premier && !exploration.current) cadreVoulu = cadrerVolume({ position: premier.position, cible: premier.cible, champ: s.vol.champDeVision, largeur: r.width, hauteur: r.height, verticales: !!premier.verticales }, extremesLeves(s.plans[0]!) ?? extremes, occupes, r.width / r.height < FORMAT_REFERENCE_LECTEUR);
            }
          }
          if (cadreVoulu) cadreMontre = cadreMontre && !reduit ? amortirCadrage(cadreMontre, cadreVoulu, dt) : cadreVoulu;
          const cadre = cadrageLecteur(s, station, r.height > 0 ? r.width / r.height : FORMAT_REFERENCE_LECTEUR, cadreMontre, distanceEnsemble(r), cadreLeve(r));
          const recul = cadre.facteur;
          const brute = reduit ? cameraLecteurSansTransition(s, courante) : cameraLecteur(s, courante);
          const recule = brute && reculerCamera(brute, recul);
          const recit = recule && { position: recule.position, cible: recule.cible, champ: s.vol.champDeVision };
          const droites = brute?.verticales ?? 0;
          const libre = exploration.current, r0 = retour.current;
          if (r0 && recit) {
            r0.k += reduit ? 1 : dt / dureeRetour(r0.depart, recit);
            if (r0.k >= 1) retour.current = null;
          }
          const cam = libre ? { ...cameraExploration(libre), champ: libre.champ } : recit && retour.current ? vueDuRetour(retour.current.mode, retour.current.depart, recit, retour.current.k) : recit;
          // Verticales droites : l'exploration garde celles de la vue qu'elle quitte, le retour rejoint celles du récit.
          const part = libre ? departDroites.current : retour.current ? departDroites.current + (droites - departDroites.current) * retour.current.k : droites;
          posee.current = cam && { ...cam, rang, progression: courante, droites: part };
          const optique = cam && part > 0 ? optiqueRedressee({ position: cam.position, cible: cam.cible, champDeVision: cam.champ }, part) : null;
          const champ = optique?.champ ?? cam?.champ ?? s.vol.champDeVision;
          const glisse = cadre.dy + (optique ? (optique.decalage / (2 * Math.tan((champ * Math.PI) / 360))) * r.height : 0);
          if (cadre.dx || glisse) camera.setViewOffset(r.width, r.height, -cadre.dx, -glisse, r.width, r.height);
          else if (camera.view?.enabled) camera.clearViewOffset();
          if (camera.fov !== champ) {
            camera.fov = champ;
            camera.updateProjectionMatrix();
          }
          if (scene3.fog instanceof THREE.Fog && brume) {
            scene3.fog.near = brume.proche * recul;
            scene3.fog.far = brume.lointain * recul;
          }
          if (cam) {
            camera.position.set(...versRepereGltf(cam.position));
            camera.lookAt(...versRepereGltf(optique ? add(cam.position, optique.avant) : cam.cible));
            // De loin, la profondeur ne distingue plus deux surfaces à quelques millimètres : le plan proche avance avec la visée.
            const proche = Math.max(0.05, 0.005 * Math.hypot(cam.cible.x - cam.position.x, cam.cible.y - cam.position.y, cam.cible.z - cam.position.z));
            if (Math.abs(proche - camera.near) > 0.02 * camera.near) {
              camera.near = proche;
              camera.updateProjectionMatrix();
            }
          }
          // Témoin observable (A6b) : position ET orientation de la caméra réellement posées (après lookAt), et progression,
          // écrits seulement au changement. L'orientation (quaternion) fait voir une visée qui bouge à position fixe
          // (revue Codex A de #759).
          const q = camera.quaternion;
          const temoin = `${camera.position.x.toFixed(3)},${camera.position.y.toFixed(3)},${camera.position.z.toFixed(3)}|${q.x.toFixed(5)},${q.y.toFixed(5)},${q.z.toFixed(5)},${q.w.toFixed(5)}`;
          if (temoin !== temoinCamera) {
            temoinCamera = temoin;
            el.setAttribute("data-planche-lecteur-camera", temoin);
          }
          const temoinProgression = courante.toFixed(4);
          if (temoinProgression !== derniereProgression) {
            derniereProgression = temoinProgression;
            el.setAttribute("data-planche-lecteur-progression", temoinProgression);
          }
          const calquesPoses = calquesAnimables?.poser(courante, reduit);
          if (typeof calquesPoses === "string" && calquesPoses !== temoinCalques) {
            temoinCalques = calquesPoses;
            el.setAttribute("data-planche-lecteur-calques", calquesPoses);
            // Un objet levé ou caché change les ombres du soleil.
            if (lumiere) renderer.shadowMap.needsUpdate = true;
          }
          const c = coupeLecteur(s, courante);
          if (lumiere) {
            if (coupe.constant !== (c ?? 1e9)) renderer.shadowMap.needsUpdate = true;
            const e = etapeLecteur(s, courante);
            renderer.toneMappingExposure = ecl.exposition * expositionEntre(lumiere.expositions, e.plan, e.part);
            if (calquesAnimables) decouvert?.suivre(calquesAnimables.pose, renderer.toneMappingExposure / ecl.exposition);
            // Le ciel garde sa couleur : seules les pièces changent d'exposition. Sans effets, Three.js le fait déjà pour le dégradé.
            scene3.backgroundIntensity = cielCalcule || (postTraitement && composer) ? ecl.exposition / renderer.toneMappingExposure : 1;
          }
          coupe.constant = c ?? 1e9;
          // Halo et grain s'ajoutent avant l'exposition : ils se règlent sur l'image exposée, sinon une pièce sombre les amplifie.
          const clarte = renderer.toneMappingExposure / ecl.exposition;
          if (passeHalo && halo) passeHalo.threshold = halo.seuil / clarte;
          if (halo && postTraitement) for (const mat of emissions.keys()) mat.emissiveIntensity = halo.vitres / clarte;
          if (passeGrain) passeGrain.uniforms.clarte.value = clarte;
          if (passeGrain) passeGrain.uniforms.t.value = reduit ? 0 : (maintenant / 1000) % 100;
          const effetsVoulus = effetsAmbianceC2(profilRef.current);
          if (postTraitement !== effetsVoulus) {
            postTraitement = effetsVoulus;
            for (const [mat, origine] of emissions) {
              if (postTraitement) mat.emissive.set(0xffb966);
              else mat.emissive.copy(origine.couleur);
              mat.emissiveIntensity = postTraitement && halo ? halo.vitres : origine.intensite;
            }
            noterEffets(postTraitement);
            images = 0;
            debut = maintenant;
            mesure = version === "complete";
          }
          if (reflets && rang !== refletsDe) {
            refletsDe = rang;
            const vue = ["local", "entree"].includes(s.plans[rang]?.nature ?? "") ? cameraLecteur(s, progressionDuPlan(s, rang)) : null;
            reflets.montrer(rang, vue && new THREE.Vector3(...versRepereGltf(vue.position)));
          }
          allegement?.ajuster(camera, canvas.height);
          lecteur.rendreImage(postTraitement && composer ? dessinerAvecEffets : undefined);
          libererZonesLointaines(renderer, telephone ? OCTETS_ZONES_MAX.telephone : OCTETS_ZONES_MAX.ordinateur);
          const i = planCourantLecteur(s, courante);
          if (i !== planAffiche) {
            planAffiche = i;
            setPlan(i);
          }
          dessinee = true;
          if (derniereImage) {
            derniereImage.remove();
            derniereImage = null;
          }
          if (barre.current) barre.current.style.width = `${(courante * 100).toFixed(2)}%`;
          const div = couche.current?.children;
          if (div) {
            const garde = (q: { y: number }) => c === null || q.y < c;
            const vues = poses.flatMap((x, k) => {
              const d = div[k] as HTMLElement | undefined;
              if (!d) return [];
              const suivi = x.local ? calquesAnimables?.parLocal(x.local) : undefined;
              const leve = suivi?.decalageM ?? 0, place = x.p.clone();
              place.y += leve;
              const v = place.clone().project(camera);
              const visible = a.etiquettes && suivi?.visible !== false && x.montree(s.plans[i]) && garde(place) && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1
                // Une ouverture coupée par le bord de l'écran, ou vue de trop près pour y tenir, n'est pas étiquetée.
                && (x.ouverture?.coins ?? []).every((q) => { const w = q.clone(); w.y += leve; w.project(camera); return w.z < 1 && Math.abs(w.x) <= 1 && Math.abs(w.y) <= 1; })
                && !occultations.some(({ calque, occultation }) => {
                  const pose = calque ? calquesAnimables?.pose(calque) : undefined, dy = pose?.decalageM ?? 0;
                  const a0 = { x: camera.position.x, y: camera.position.y - dy, z: camera.position.z };
                  return pose?.visible !== false && occultation.masque(a0, { x: place.x, y: place.y - dy, z: place.z }, (q) => garde({ y: q.y + dy }) && !x.ouverture?.dedans({ x: q.x, y: q.y + dy - leve, z: q.z }));
                });
              d.style.display = visible ? "" : "none";
              if (!visible) return [];
              const t = (tailles[k] ??= { l: d.offsetWidth, h: d.offsetHeight });
              const point = ((v.x + 1) / 2) * r.width;
              const y = ((1 - v.y) / 2) * r.height;
              // À droite de son point ; à gauche si le bord ou un texte de l'écran l'en empêche ; sinon elle s'efface.
              const libre = (x0: number) => x0 >= 0 && x0 + t.l <= r.width && !occupes.some((o) => seTouchent(o, { x0, x1: x0 + t.l, y0: y - t.h / 2, y1: y + t.h / 2 }));
              const droite = point + ECART_POINT, gauche = point - ECART_POINT - t.l;
              const aGauche = !libre(droite) && libre(gauche);
              d.classList.toggle("est-a-gauche", aGauche);
              if (!aGauche && !libre(droite)) {
                d.style.display = "none";
                return [];
              }
              return [{ d, t, priorite: k === toucheRef.current ? Infinity : x.priorite, gauche: aGauche ? gauche : droite, y }];
            });
            const large = (q: { l: number; h: number }) => ({ l: q.l + AIR, h: q.h + AIR });
            const formes = rangerEtiquettes(vues.map((x) => ({ x: x.gauche + x.t.l / 2, y: x.y, priorite: x.priorite, entier: large(x.t), court: large(x.t) })));
            let cede = false;
            for (const [k, x] of vues.entries()) {
              if (formes[k] === "aucune") x.d.style.display = "none";
              else {
                x.d.style.transform = `translate(${x.gauche}px, ${x.y}px) translate(0, -50%)`;
                cede ||= nomDuPlan !== null && seTouchent(nomDuPlan, { x0: x.gauche, x1: x.gauche + x.t.l, y0: x.y - x.t.h / 2, y1: x.y + x.t.h / 2 });
              }
            }
            el.querySelector(".planche-lecteur-points")?.toggleAttribute("data-planche-lecteur-cede", cede);
          }
          // Fluidité : mesurée sur les deux premières secondes de la version complète.
          if (mesure) {
            images++;
            const ecoule = (maintenant - debut) / 1000;
            if (ecoule >= 2) {
              mesure = false;
              if (images / ecoule < IMAGES_PAR_SECONDE_MIN) {
                setVersion("allegee");
                signaler.current?.("allegee");
                return;
              }
            }
          }
          id = requestAnimationFrame(pas);
        };
        id = requestAnimationFrame(pas);
      } catch (e) {
        if (!fini) setErreur(t("planche.lecteur.erreur", { erreur: messageCalcul(e) }));
      }
    })();
    return nettoyer;
  }, [charger, version, reprise]);

  const explorer = () => {
    const vue = posee.current;
    const p = vue && scene?.plans[vue.rang];
    if (!scene || !vue || !p) return;
    visee.current = vue.progression;
    retour.current = null;
    departDroites.current = vue.droites;
    exploration.current = ouvrirExploration(vue, p.nature, scene.vol.champDeVision);
    setLibre(exploration.current.mode);
    hote.current?.focus({ preventScroll: true });
  };
  const reprendre = () => {
    const x = exploration.current;
    if (!x) return;
    retour.current = { mode: x.mode, depart: { ...cameraExploration(x), champ: x.champ }, k: 0 };
    exploration.current = null;
    setLibre(null);
    hote.current?.focus({ preventScroll: true });
  };
  const fermerFiche = () => {
    const d = touche === null ? null : (couche.current?.children[touche] as HTMLElement | undefined);
    setTouche(null);
    // Le clavier revient à l'étiquette d'où il vient ; disparue, au lecteur.
    (d && d.style.display !== "none" ? d : hote.current)?.focus({ preventScroll: true });
  };
  const toucher = (rang: number) => (e: { detail: number }) => {
    // Un geste qui s'est éloigné puis revient reste un geste.
    if (e.detail > 0 && appui.current && appui.current.ecart > 8) return;
    if (touche === rang) return fermerFiche();
    setTouche(rang);
    ouvrirListe(false);
  };
  const gestes = useRef({ explorer, reprendre, fermerFiche });
  gestes.current = { explorer, reprendre, fermerFiche };
  // Un autre plan : la fiche ne le concerne plus.
  useEffect(() => {
    if (croix.current && croix.current === document.activeElement) hote.current?.focus({ preventScroll: true });
    setTouche(null);
  }, [plan]);

  // Molette, doigt, clavier.
  useEffect(() => {
    const el = hote.current;
    if (!el || !scene) return;
    const surMolette = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("[data-planche-profils]")) return;
      e.preventDefault();
      if (exploration.current) exploration.current = approcherExploration(exploration.current, Math.exp(borner(e.deltaY, 120) * 0.001));
      else visee.current = defilerLecteur(visee.current, e.deltaY, PAR_PIXEL_MOLETTE);
    };
    let doigt: number | null = null;
    // Exploration : un pointeur tourne ; le bouton droit déplace ; deux doigts approchent et déplacent.
    const pointeurs = new Map<number, { x: number; y: number }>();
    const deplacer = (x: Exploration, dx: number, dy: number) => {
      const parPixel = (2 * x.distance * Math.tan((x.champ * Math.PI) / 360)) / Math.max(1, el.clientHeight);
      return deplacerExploration(x, -dx * parPixel, dy * parPixel);
    };
    const explorerDuDoigt = (e: PointerEvent, x: Exploration): Exploration => {
      const avant = pointeurs.get(e.pointerId);
      if (!avant) return x;
      const ici = { x: e.clientX, y: e.clientY };
      pointeurs.set(e.pointerId, ici);
      const dx = ici.x - avant.x, dy = ici.y - avant.y;
      const autre = [...pointeurs].find(([id]) => id !== e.pointerId)?.[1];
      if (autre) {
        const ecart = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - autre.x, p.y - autre.y));
        return deplacer(approcherExploration(x, ecart(avant) / ecart(ici)), dx / 2, dy / 2);
      }
      if (e.buttons & 2) return deplacer(x, dx, dy);
      const angle = (x.champ * Math.PI) / 180 / Math.max(1, el.clientHeight);
      // Autour : le bâtiment suit le doigt ; sur place : le décor suit le doigt.
      return x.mode === "autour" ? tournerExploration(x, -dx * 0.006, -dy * 0.006) : tournerExploration(x, dx * angle, dy * angle);
    };
    const sansMenu = (e: Event) => { if (exploration.current) e.preventDefault(); };
    const surAppui = (e: PointerEvent) => {
      // Une étiquette se touche, mais laisse passer le geste qui commence sur elle.
      if ((e.target as HTMLElement).closest("button:not(.planche-lecteur-etiquette), [data-planche-profils]")) return;
      appui.current = { x: e.clientX, y: e.clientY, ecart: 0 };
      doigt = e.clientY;
      pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const surGlisse = (e: PointerEvent) => {
      // Relâchement jamais reçu (fenêtre quittée) : une souris sans bouton appuyé ne tient plus rien.
      if (e.pointerType === "mouse" && e.buttons === 0) return surLache(e);
      const a = appui.current;
      if (a) a.ecart = Math.max(a.ecart, Math.hypot(e.clientX - a.x, e.clientY - a.y));
      if (exploration.current) return void (exploration.current = explorerDuDoigt(e, exploration.current));
      if (pointeurs.has(e.pointerId)) pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (doigt === null) return;
      visee.current = defilerLecteur(visee.current, doigt - e.clientY, PAR_PIXEL_DOIGT);
      doigt = e.clientY;
    };
    const surLache = (e: PointerEvent) => {
      doigt = null;
      pointeurs.delete(e.pointerId);
    };
    const surTouche = (e: KeyboardEvent) => {
      if (profilsOuvertsRef.current && e.key === "Escape") return;
      if ((e.target as HTMLElement | null)?.closest?.("[data-planche-profils]")) return;
      // Avec Ctrl, Cmd ou Alt : au navigateur (agrandir la page), jamais à la Planche dessous.
      if (e.ctrlKey || e.metaKey || e.altKey) return void e.stopPropagation();
      // Entrée et Espace sont au bouton atteint au clavier.
      if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement | null)?.closest?.(".planche-lecteur-etiquette, [data-planche-lecteur-fiche]")) return void e.stopPropagation();
      if (e.key === "Escape" && toucheRef.current !== null) {
        gestes.current.fermerFiche();
        e.preventDefault();
        return void e.stopPropagation();
      }
      const x = exploration.current;
      const suite = x && toucheExploration(x, e.key);
      if (e.key.toLowerCase() === "e") {
        if (!e.repeat) gestes.current[x ? "reprendre" : "explorer"]();
      } else if (suite) exploration.current = suite;
      else if (e.key === "Escape") {
        if (x) gestes.current.reprendre();
        else quitter.current();
      } else if (x) return void e.stopPropagation();
      else {
        const v = toucheLecteur(scene, visee.current, e.key);
        // Lecture seule : aucune autre touche n'atteint la Planche dessous (Annuler, Supprimer, raccourcis).
        if (v === null) return void e.stopPropagation();
        visee.current = v;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("wheel", surMolette, { passive: false });
    el.addEventListener("pointerdown", surAppui);
    window.addEventListener("pointermove", surGlisse);
    window.addEventListener("pointerup", surLache);
    window.addEventListener("pointercancel", surLache);
    el.addEventListener("contextmenu", sansMenu);
    window.addEventListener("keydown", surTouche, true);
    return () => {
      el.removeEventListener("wheel", surMolette);
      el.removeEventListener("pointerdown", surAppui);
      window.removeEventListener("pointermove", surGlisse);
      window.removeEventListener("pointerup", surLache);
      window.removeEventListener("pointercancel", surLache);
      el.removeEventListener("contextmenu", sansMenu);
      window.removeEventListener("keydown", surTouche, true);
    };
  }, [scene]);

  useEffect(() => {
    hote.current?.focus({ preventScroll: true });
  }, []);

  // Son d'ambiance par plan : coupé au premier affichage (règle des navigateurs), fondu entre les plans.
  const audios = useRef(new Map<string, HTMLAudioElement>());
  const cleCourante = scene?.plans[plan] ? cleDuPlan(scene.plans[plan]!) : null;
  const avecSon = ambiance.son && Object.keys(ambiance.sons).length > 0;
  useEffect(() => {
    if (!avecSon) return;
    const m = audios.current;
    for (const [cle, url] of Object.entries(ambiance.sons))
      if (!m.has(cle)) {
        const au = new Audio(url);
        au.loop = true;
        au.volume = 0;
        m.set(cle, au);
      }
    const minuteur = window.setInterval(() => {
      for (const [cle, au] of m) {
        const cible = sonActif && cle === cleCourante ? 1 : 0;
        const v = au.volume + Math.sign(cible - au.volume) * Math.min(0.1, Math.abs(cible - au.volume));
        au.volume = Math.min(1, Math.max(0, v));
        if (cible > 0 && au.paused) void au.play().catch(() => undefined);
        if (cible === 0 && au.volume === 0 && !au.paused) au.pause();
      }
    }, 60);
    return () => window.clearInterval(minuteur);
  }, [avecSon, ambiance.sons, sonActif, cleCourante]);
  useEffect(() => {
    const m = audios.current;
    return () => {
      for (const au of m.values()) au.pause();
      m.clear();
    };
  }, []);
  const n = scene?.plans.length ?? 0;
  const p = scene?.plans[plan];
  const aller = (v: number) => void (visee.current = v);
  const chiffres = scene ? chiffresLecteur(scene) : null;
  const fiche = scene && touche !== null ? ficheDe(scene, touche) : null;
  const bouton = (rang: number) => ({ className: `planche-lecteur-etiquette${rang === touche ? " est-choisie" : ""}`, "aria-expanded": rang === touche, onClick: toucher(rang) });
  const versionTexte = t(version === "complete" ? "planche.lecteur.version.complete" : "planche.lecteur.version.allegee");
  // La scène porte déjà les mentions du terrain : ses crédits ne sont pas répétés.
  const credits = texteCreditsLecteur((ambiance.credits ?? []).filter((c) => !mentions || c.role !== "terrain"));
  return (
    <div ref={hote} className={`planche-lecteur${telephone ? " est-telephone" : ""}${effets.split(" ").some((x) => ["jour", "crepuscule", "uniforme"].includes(x)) ? " est-voile" : ""}`} role="dialog" aria-modal="true" data-planche-lecteur-libre={libre ?? undefined} aria-label={t("planche.lecteur.titre")} tabIndex={-1} data-planche-lecteur={scene ? "pret" : erreur ? "erreur" : "chargement"} data-planche-lecteur-version={version} data-planche-lecteur-effets={effets} data-planche-lecteur-mouvement={mouvementReduit ? "reduit" : "standard"} data-planche-lecteur-plan={scene ? plan + 1 : undefined}>
      <div ref={couche} className="planche-lecteur-etiquettes" role="group" aria-label={t("planche.lecteur.objets")}>
        {scene?.etiquettes.map((e, i) => (
          <button key={e.local} type="button" {...bouton(i)} style={{ display: "none" }} translate="no" data-planche-lecteur-etiquette={e.numero}>
            <b>{e.niveau ? t("planche.lecteur.etiquette.local", { niveau: e.niveau, numero: e.numero }) : t("planche.lecteur.etiquette.local-sans-niveau", { numero: e.numero })}</b>
            {e.surface === null ? t("planche.lecteur.etiquette.non-evaluee", { nom: e.nom }) : t("planche.lecteur.etiquette.surface", { nom: e.nom, surface: nombreEcran(deux(e.surface)) })}
          </button>
        ))}
        {scene?.objets.map((o, i) => {
          const tete = o.nature === "baie" ? t("planche.lecteur.etiquette.baie") : o.facade ? t(`planche.lecteur.etiquette.facade.${o.facade}`) : o.niveau;
          return (
            <button key={`${o.nature}-${o.repere}-${i}`} type="button" {...bouton(scene.etiquettes.length + i)} style={{ display: "none" }} translate="no" data-planche-lecteur-objet={`${o.nature}:${o.repere}`}>
              {tete && <b>{tete}</b>}
              {o.nature === "entree" ? t("planche.lecteur.etiquette.entree") : t("planche.lecteur.etiquette.dimensions", { largeur: nombreEcran(metres(o.largeur)), hauteur: nombreEcran(metres(o.hauteur)) })}
            </button>
          );
        })}
      </div>
      <p className="sr-only" role="status" data-planche-lecteur-annonce>{fiche ? annonceFiche(fiche) : ""}</p>
      <div className="planche-lecteur-marque" translate="no">{scene?.nom}</div>
      <div className="planche-lecteur-haut">
        {avecSon && (
          <button type="button" aria-pressed={sonActif} aria-label={t(sonActif ? "planche.lecteur.couper-son" : "planche.lecteur.activer-son")} onClick={() => setSonActif(!sonActif)} data-planche-lecteur-son={sonActif ? "actif" : "coupe"}>
            <IconeSandbox nom={sonActif ? "lecteurSon" : "lecteurMuet"} />
            {!telephone && t(sonActif ? "planche.lecteur.son" : "planche.lecteur.activer-son")}
          </button>
        )}
        {!telephone && <span className="planche-lecteur-pastille">{versionTexte}</span>}
        <button type="button" onClick={() => quitter.current()} aria-label={t("planche.lecteur.quitter")} data-planche-lecteur-quitter>
          <IconeSandbox nom="lecteurQuitter" />
          {!telephone && <> {t("planche.lecteur.quitter")}{!libre && !fiche && <> <kbd>{t("planche.lecteur.echap")}</kbd></>}</>}
        </button>
      </div>
      {scene && afficherProfils?.({
        ouvert: profilsOuverts, profil, planDeVol,
        onOuvrir: () => setProfilsOuverts(true), onFermer: () => setProfilsOuverts(false), onChoisir: setProfil,
      })}
      {(!scene || erreur) && <p className="planche-lecteur-attente" role="status">{erreur ?? t("planche.lecteur.chargement")}</p>}
      {scene && n > 0 && !libre && (
        <nav className={`planche-lecteur-points${telephone || listeOuverte ? "" : " est-repliee"}`} aria-label={t("planche.lecteur.plans")}>
          {!telephone && (
            <button type="button" className="planche-lecteur-replier" aria-expanded={listeOuverte} aria-label={t(listeOuverte ? "planche.lecteur.plans.replier" : "planche.lecteur.plans.deplier")} title={t(listeOuverte ? "planche.lecteur.plans.replier" : "planche.lecteur.plans.deplier")} onClick={() => ouvrirListe(!listeOuverte)} data-planche-lecteur-liste={listeOuverte ? "ouverte" : "repliee"}>
              <IconeSandbox nom={listeOuverte ? "lecteurSuivant" : "lecteurPrecedent"} />
            </button>
          )}
          {scene.plans.map((x, i) => (
            <button key={i} type="button" className={i === plan ? "est-courant" : undefined} aria-current={i === plan ? "step" : undefined} aria-label={t("planche.lecteur.aller", { n: String(i + 1), titre: nomDansLaListe(x) })} title={listeOuverte ? undefined : nomDansLaListe(x)} onClick={() => aller(progressionDuPlan(scene, i))} data-planche-lecteur-point={i + 1}>
              {!telephone && (listeOuverte || i === plan) && <span>{nomDansLaListe(x)}</span>}
              <i />
            </button>
          ))}
        </nav>
      )}
      {scene && p && (
        <div className="planche-lecteur-scene" data-planche-lecteur-scene={p.nature} data-planche-lecteur-rang={plan}>
          {fiche ? (
            <FicheObjetVue fiche={fiche} croix={croix} onFermer={fermerFiche} />
          ) : libre ? (
            <>
              <div className="planche-lecteur-numero">{t("planche.lecteur.explorer.etat")}</div>
              <h2>{titrePlanLecteur(p)}</h2>
              <p>{t(`planche.lecteur.aide.${libre}${telephone ? ".doigt" : ""}`)}</p>
            </>
          ) : plan === 0 && p.nature === "arrivee" ? (
            <>
              <h2 className="planche-lecteur-nom" translate="no">{scene.nom}</h2>
              {chiffres && chiffres.locaux > 0 && <p data-planche-lecteur-chiffres>{texteChiffres(chiffres)}</p>}
            </>
          ) : (
            <>
              <div className="planche-lecteur-numero">
                {t("planche.lecteur.plan", { i: String(plan + 1), n: String(n) })}
                {telephone && ` · ${t(version === "complete" ? "planche.lecteur.version.court.complete" : "planche.lecteur.version.court.allegee")}`}
              </div>
              <h2>{titrePlanLecteur(p)}</h2>
              {p.texte && <p data-planche-lecteur-texte>{p.texte}</p>}
            </>
          )}
        </div>
      )}
      {scene && plan === 0 && !libre && <div className="planche-lecteur-defiler">{t("planche.lecteur.defiler")}</div>}
      {scene && libre && (
        <div className="planche-lecteur-nav">
          <button type="button" onClick={reprendre} data-planche-lecteur-reprendre>
            <IconeSandbox nom="lecteurReprendre" />
            {t("planche.lecteur.reprendre")}
            {!telephone && !fiche && <kbd>{t("planche.lecteur.echap")}</kbd>}
          </button>
        </div>
      )}
      {scene && n > 0 && !libre && (
        <div className="planche-lecteur-nav">
          <button type="button" aria-label={t("planche.lecteur.precedent")} disabled={plan <= 0} onClick={() => aller(toucheLecteur(scene, visee.current, "ArrowLeft") ?? 0)} data-planche-lecteur-precedent>
            <IconeSandbox nom="lecteurPrecedent" />
            {!telephone && t("planche.lecteur.precedent")}
          </button>
          <button type="button" title={t("planche.lecteur.explorer.titre")} aria-keyshortcuts="E" onClick={explorer} data-planche-lecteur-explorer>
            <IconeSandbox nom="lecteurExplorer" />
            {t("planche.lecteur.explorer")}
          </button>
          <button type="button" aria-label={t("planche.lecteur.suivant")} disabled={plan >= n - 1} onClick={() => aller(toucheLecteur(scene, visee.current, "ArrowRight") ?? 1)} data-planche-lecteur-suivant>
            {!telephone && t("planche.lecteur.suivant")}
            <IconeSandbox nom="lecteurSuivant" />
          </button>
        </div>
      )}
      {scene && (mentions || credits) && (
        <p className="planche-lecteur-mentions" translate="no">
          {mentions && <span data-planche-lecteur-mentions>{mentions}</span>}
          {credits && <span data-planche-lecteur-credits>{credits}</span>}
        </p>
      )}
      <div className="planche-lecteur-progression" aria-hidden="true">
        <i ref={barre} />
      </div>
    </div>
  );
}

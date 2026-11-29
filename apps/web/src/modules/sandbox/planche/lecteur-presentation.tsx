/**
 * Lecteur de présentation (cas 4, lot C2, volet P, étape 3 ; maquettes `C2-Presentation/maquettes/p3/c2-p3a-lecteur-
 * ordinateur.png` et `c2-p3b-lecteur-telephone.png`, point 59 validé le 29.11.2026). Plein écran au-dessus de la Planche :
 * il ne lit que la scène préparée (.glb compressé meshopt, chargé par le chargeur glTF de Three.js), rejoue la progression
 * unique du plan de vol (lissée), pose les étiquettes des locaux du plan courant, dit le plan (numéro, titre, texte libre),
 * et se pilote à la molette, au doigt, au clavier, par les points des plans et les boutons Précédent / Suivant ; Échap
 * rend la Planche. Version complète sur ordinateur, allégée sur téléphone ou sous 30 images par seconde. Lumière neutre,
 * sans post-traitement ni son : l'ambiance est l'étape 4.
 */
import { type EtiquetteScene, type PlanScene, type SceneLecteur, IMAGES_PAR_SECONDE_MIN, amortir, chiffresLecteur, cameraLecteur, coupeLecteur, decomposerGlb, defilerLecteur, lireSceneLecteur, planCourantLecteur, progressionDuPlan, toucheLecteur, versRepereGltf } from "@parcours/sandbox-planche-model";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { LOCALE } from "../../../lib/i18n";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

type Version = "complete" | "allegee";

/** Molette : progression par pixel ; doigt : un peu plus vif (le geste est court). */
const PAR_PIXEL_MOLETTE = 0.0006;
const PAR_PIXEL_DOIGT = 0.002;

const deux = (x: number) => x.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function titrePlanLecteur(p: PlanScene): string {
  if (p.nature === "local") return p.nom ?? t("planche.lecteur.titre.local-absent");
  if (p.nature === "niveau") return p.nom ? t("planche.vol.titre.niveau", { niveau: p.nom }) : t("planche.vol.titre.niveau-absent");
  return t(`planche.vol.titre.${p.nature}`);
}

function texteChiffres(c: { readonly niveaux: number; readonly locaux: number; readonly surface: number | null }): string {
  const parties: string[] = [];
  if (c.niveaux > 0) parties.push(c.niveaux === 1 ? t("planche.lecteur.chiffres.niveau") : t("planche.lecteur.chiffres.niveaux", { n: String(c.niveaux) }));
  parties.push(c.locaux === 1 ? t("planche.lecteur.chiffres.local") : t("planche.lecteur.chiffres.locaux", { n: String(c.locaux) }));
  parties.push(c.surface === null ? t("planche.lecteur.chiffres.sans-surface") : t("planche.lecteur.chiffres.surface", { surface: deux(c.surface) }));
  parties.push(t("planche.lecteur.chiffres.source"));
  return parties.join(" · ");
}

/** Étiquettes montrées au plan courant : le local visité, les locaux de l'étage traversé, tous pour la vue d'ensemble. */
function etiquettesDuPlan(p: PlanScene | undefined, e: EtiquetteScene): boolean {
  if (!p) return false;
  if (p.nature === "local") return e.local === p.ref;
  if (p.nature === "niveau") return p.nom !== undefined && e.niveau === p.nom;
  return p.nature === "ensemble";
}

export function LecteurPresentation({ charger, versionInitiale, telephone, onQuitter, onVersion }: { charger: (v: Version) => Promise<Uint8Array>; versionInitiale: Version; telephone: boolean; onQuitter: () => void; onVersion?: (v: Version) => void }) {
  const hote = useRef<HTMLDivElement>(null);
  const couche = useRef<HTMLDivElement>(null);
  const barre = useRef<HTMLElement>(null);
  const visee = useRef(0);
  const [version, setVersion] = useState<Version>(versionInitiale);
  const [scene, setScene] = useState<SceneLecteur | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [plan, setPlan] = useState(0);
  const quitter = useRef(onQuitter);
  quitter.current = onQuitter;
  const signaler = useRef(onVersion);
  signaler.current = onVersion;

  useEffect(() => {
    const el = hote.current;
    if (!el) return;
    let fini = false;
    let id = 0;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.localClippingEnabled = true;
    renderer.domElement.className = "planche-lecteur-rendu";
    el.prepend(renderer.domElement);
    const scene3 = new THREE.Scene();
    scene3.background = new THREE.Color(0x2c2c2c);
    scene3.add(new THREE.HemisphereLight(0xffffff, 0x55524c, 1.5));
    const soleil = new THREE.DirectionalLight(0xffffff, 1.6);
    soleil.position.set(-20, 30, 26);
    scene3.add(soleil);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2000);
    const coupe = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const taille = () => {
      const r = el.getBoundingClientRect();
      renderer.setSize(r.width, r.height);
      camera.aspect = r.width / Math.max(1, r.height);
      camera.updateProjectionMatrix();
    };
    taille();
    window.addEventListener("resize", taille);
    const nettoyer = () => {
      fini = true;
      cancelAnimationFrame(id);
      window.removeEventListener("resize", taille);
      renderer.dispose();
      scene3.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      renderer.domElement.remove();
    };
    void (async () => {
      try {
        const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("three/addons/loaders/GLTFLoader.js"), import("three/addons/libs/meshopt_decoder.module.js")]);
        const octets = await charger(version);
        if (fini) return;
        const s = lireSceneLecteur(decomposerGlb(octets).json);
        if (!s) throw new Error("format");
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.parseAsync(octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer, "");
        if (fini) return;
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
            mat.clippingPlanes = [coupe];
            mat.side = THREE.DoubleSide;
          }
        });
        scene3.add(gltf.scene);
        gltf.scene.updateMatrixWorld(true);
        // Étiquettes : nœuds de la scène, posés au centre des locaux (repère glTF après la racine).
        const poses: { e: EtiquetteScene; p: THREE.Vector3 }[] = [];
        gltf.scene.traverse((o) => {
          const e = (o.userData as { fadi?: { etiquette?: EtiquetteScene } }).fadi?.etiquette;
          // Posée à hauteur des yeux (1,2 m au-dessus du sol du local), sous la coupe de l'étage.
          if (e) poses.push({ e, p: o.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.2, 0)) });
        });
        camera.fov = s.vol.champDeVision;
        camera.updateProjectionMatrix();
        setScene(s);
        // Boucle : progression lissée vers la visée ; étiquettes et barre posées sans rendu React.
        let courante = -1;
        let derniere = performance.now();
        let planAffiche = -1;
        let images = 0;
        const debut = performance.now();
        let mesure = version === "complete";
        const pas = (maintenant: number) => {
          if (fini) return;
          const dt = Math.min(0.1, (maintenant - derniere) / 1000);
          derniere = maintenant;
          courante = courante < 0 ? visee.current : amortir(courante, visee.current, dt);
          const cam = cameraLecteur(s, courante);
          if (cam) {
            camera.position.set(...versRepereGltf(cam.position));
            camera.lookAt(...versRepereGltf(cam.cible));
          }
          const c = coupeLecteur(s, courante);
          coupe.constant = c ?? 1e9;
          renderer.render(scene3, camera);
          const i = planCourantLecteur(s, courante);
          if (i !== planAffiche) {
            planAffiche = i;
            setPlan(i);
          }
          if (barre.current) barre.current.style.width = `${(courante * 100).toFixed(2)}%`;
          const r = el.getBoundingClientRect();
          const div = couche.current?.children;
          if (div)
            poses.forEach((x, k) => {
              const d = div[k] as HTMLElement | undefined;
              if (!d) return;
              const visible = etiquettesDuPlan(s.plans[i], x.e) && (c === null || x.p.y < c);
              const v = x.p.clone().project(camera);
              const dedans = visible && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
              d.style.display = dedans ? "" : "none";
              if (dedans) d.style.transform = `translate(${((v.x + 1) / 2) * r.width}px, ${((1 - v.y) / 2) * r.height}px) translate(0, -50%)`;
            });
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
        if (!fini) setErreur(t("planche.lecteur.erreur", { erreur: e instanceof Error ? e.message : String(e) }));
      }
    })();
    return nettoyer;
  }, [charger, version]);

  // Molette, doigt, clavier.
  useEffect(() => {
    const el = hote.current;
    if (!el || !scene) return;
    const surMolette = (e: WheelEvent) => {
      e.preventDefault();
      visee.current = defilerLecteur(visee.current, e.deltaY, PAR_PIXEL_MOLETTE);
    };
    let doigt: number | null = null;
    const surAppui = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      doigt = e.clientY;
    };
    const surGlisse = (e: PointerEvent) => {
      if (doigt === null) return;
      visee.current = defilerLecteur(visee.current, doigt - e.clientY, PAR_PIXEL_DOIGT);
      doigt = e.clientY;
    };
    const surLache = () => void (doigt = null);
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") quitter.current();
      else {
        const v = toucheLecteur(scene, visee.current, e.key);
        if (v === null) return;
        visee.current = v;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("wheel", surMolette, { passive: false });
    el.addEventListener("pointerdown", surAppui);
    window.addEventListener("pointermove", surGlisse);
    window.addEventListener("pointerup", surLache);
    window.addEventListener("keydown", surTouche, true);
    return () => {
      el.removeEventListener("wheel", surMolette);
      el.removeEventListener("pointerdown", surAppui);
      window.removeEventListener("pointermove", surGlisse);
      window.removeEventListener("pointerup", surLache);
      window.removeEventListener("keydown", surTouche, true);
    };
  }, [scene]);

  useEffect(() => {
    hote.current?.focus({ preventScroll: true });
  }, []);

  const n = scene?.plans.length ?? 0;
  const p = scene?.plans[plan];
  const aller = (v: number) => void (visee.current = v);
  const chiffres = scene ? chiffresLecteur(scene) : null;
  const versionTexte = t(version === "complete" ? "planche.lecteur.version.complete" : "planche.lecteur.version.allegee");
  return (
    <div ref={hote} className={`planche-lecteur${telephone ? " est-telephone" : ""}`} role="dialog" aria-modal="true" aria-label={t("planche.lecteur.titre")} tabIndex={-1} data-planche-lecteur={scene ? "pret" : erreur ? "erreur" : "chargement"} data-planche-lecteur-version={version} data-planche-lecteur-plan={scene ? plan + 1 : undefined}>
      <div ref={couche} className="planche-lecteur-etiquettes" aria-hidden="true">
        {scene?.etiquettes.map((e) => (
          <div key={e.local} className="planche-lecteur-etiquette" style={{ display: "none" }} data-planche-lecteur-etiquette={e.numero}>
            <b>{e.niveau ? t("planche.lecteur.etiquette.local", { niveau: e.niveau, numero: e.numero }) : t("planche.lecteur.etiquette.local-sans-niveau", { numero: e.numero })}</b>
            {e.surface === null ? t("planche.lecteur.etiquette.non-evaluee", { nom: e.nom }) : t("planche.lecteur.etiquette.surface", { nom: e.nom, surface: deux(e.surface) })}
          </div>
        ))}
      </div>
      <div className="planche-lecteur-marque">{scene?.nom}</div>
      <div className="planche-lecteur-haut">
        {!telephone && <span className="planche-lecteur-pastille">{versionTexte}</span>}
        <button type="button" onClick={() => quitter.current()} aria-label={t("planche.lecteur.quitter")} data-planche-lecteur-quitter>
          <IconeSandbox nom="lecteurQuitter" />
          {!telephone && <> {t("planche.lecteur.quitter")} <kbd>{t("planche.lecteur.echap")}</kbd></>}
        </button>
      </div>
      {!scene && <p className="planche-lecteur-attente" role="status">{erreur ?? t("planche.lecteur.chargement")}</p>}
      {scene && n > 0 && (
        <nav className="planche-lecteur-points" aria-label={t("planche.lecteur.plans")}>
          {scene.plans.map((x, i) => (
            <button key={i} type="button" className={i === plan ? "est-courant" : undefined} aria-current={i === plan ? "step" : undefined} aria-label={t("planche.lecteur.aller", { n: String(i + 1), titre: titrePlanLecteur(x) })} onClick={() => aller(progressionDuPlan(scene, i))} data-planche-lecteur-point={i + 1}>
              {!telephone && <span>{titrePlanLecteur(x)}</span>}
              <i />
            </button>
          ))}
        </nav>
      )}
      {scene && p && (
        <div className="planche-lecteur-scene" data-planche-lecteur-scene={p.nature}>
          {plan === 0 && p.nature === "arrivee" ? (
            <>
              <h2 className="planche-lecteur-nom">{scene.nom}</h2>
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
      {scene && plan === 0 && <div className="planche-lecteur-defiler">{t("planche.lecteur.defiler")}</div>}
      {scene && n > 0 && (
        <div className="planche-lecteur-nav">
          <button type="button" aria-label={t("planche.lecteur.precedent")} disabled={plan <= 0} onClick={() => aller(toucheLecteur(scene, visee.current, "ArrowLeft") ?? 0)} data-planche-lecteur-precedent>
            <IconeSandbox nom="lecteurPrecedent" />
            {!telephone && t("planche.lecteur.precedent")}
          </button>
          <button type="button" aria-label={t("planche.lecteur.suivant")} disabled={plan >= n - 1} onClick={() => aller(toucheLecteur(scene, visee.current, "ArrowRight") ?? 1)} data-planche-lecteur-suivant>
            {!telephone && t("planche.lecteur.suivant")}
            <IconeSandbox nom="lecteurSuivant" />
          </button>
        </div>
      )}
      <div className="planche-lecteur-progression" aria-hidden="true">
        <i ref={barre} />
      </div>
    </div>
  );
}

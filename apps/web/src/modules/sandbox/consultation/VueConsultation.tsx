/**
 * Vue d'une Planche en lecture seule : nom et version toujours visibles, scènes, vue 3D, barre Orbiter / Mesurer /
 * Cadrer. Servie par la page d'un lien de consultation (`PageConsultation`, cas 4, étape 7d) et par la Planche montrée aux
 * membres d'un projet. Rien n'est écrit ; ce composant n'appelle aucun serveur lui-même.
 */
import { geometrieVisible, ombresDuLien, inferer, type Modele, type PointClient, type Scene, type Vec3, type TableFuseauSolaire, type VueOutil, definitionsFaceCamera } from "@parcours/sandbox-planche-model";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { NAVIGATION_DEFAUT } from "../etat-ui";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { TRIADE_DEFAUT } from "../planche/triade";
import { PanneauOmbresLien } from "./PanneauOmbresLien";
import { VisiteClient } from "./VisiteClient";
import { VuePlanche, type RappelsVuePlanche } from "../planche/vue-planche";
import "../sandbox.css";
import "./page-consultation.css";

type Mode = "orbiter" | "mesurer";

/** Longueur affichée à 2 décimales ; « ≈ » quand l'arrondi change la valeur (au-delà du micromètre). */
export function texteMesure(d: number, locale: string = NOMBRES): string {
  const arrondi = Math.round(d * 100) / 100;
  const texte = arrondi.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${Math.abs(arrondi - d) > 1e-6 ? "≈ " : ""}${texte} m`;
}

/** Instrumentation de la recette (lecture seule) : projection écran de la vue. */
/** Accès de recette : projection à l'écran et (F12, lot 5c) source chargée de chaque texture. */
interface AccesRecetteConsultation {
  /** Position de l'œil dans le dessin. */
  readonly oeil: () => Vec3;
  readonly versEcran: (p: Vec3) => { x: number; y: number } | null;
  readonly sourcesTextures: () => Record<string, string | null>;
}
const fenetreRecette = (): { fadiConsultation?: AccesRecetteConsultation } => window as unknown as { fadiConsultation?: AccesRecetteConsultation };

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export interface ProprietesVueConsultation {
  readonly nom: string;
  /** Ligne sous le nom : version et date. */
  readonly mention: string;
  readonly mesure: boolean;
  readonly modele: Modele;
  /** Textures hors du dessin ; absent : elles gardent la couleur unie de leur matière. Identité stable attendue. */
  readonly textures?: RappelsVuePlanche["resoudreTexture"];
  /** Page d'un client : ni axes ni plans de niveau ; les noms des niveaux restent. */
  readonly client?: boolean;
  /** Heures légales du lieu, lues par le lien ; absent : pas d'étude d'ombres. Identité stable attendue. */
  readonly lireFuseau?: (zone: string, annee: number) => Promise<TableFuseauSolaire | null>;
  readonly dossier?: ReactNode;
  readonly retour?: ReactNode;
}

const AUCUN_POINT: readonly PointClient[] = [];

export function VueConsultation({ nom, mention, mesure, modele, textures, lireFuseau, client = false, dossier, retour }: ProprietesVueConsultation) {
  const [mode, setMode] = useState<Mode>("orbiter");
  const [sceneActive, setSceneActive] = useState<string | null>(null);
  const [points, setPoints] = useState<readonly Vec3[]>([]);
  const [visite, setVisite] = useState<{ readonly vue: VuePlanche; readonly zone: HTMLElement } | null>(null);
  // Montrée à la première entrée seulement ; rien n'est gardé sur l'appareil.
  const [aide, setAide] = useState(true);
  const boutonVisite = useRef<HTMLButtonElement | null>(null);
  const donneesVisite = client ? modele.annotations?.visiteClient : undefined;
  const ombres = useMemo(() => (lireFuseau ? ombresDuLien(modele) : null), [lireFuseau, modele]);
  const [vueOmbres, setVueOmbres] = useState<VuePlanche | null>(null);
  const boutonOmbres = useRef<HTMLButtonElement | null>(null);
  const hoteRef = useRef<HTMLDivElement | null>(null);
  const vueRef = useRef<VuePlanche | null>(null);
  const modeRef = useRef<Mode>("orbiter");
  modeRef.current = mode;
  const pointsRef = useRef<readonly Vec3[]>([]);
  pointsRef.current = points;

  const geometrie = useMemo(() => geometrieVisible(modele), [modele]);
  const scenes: readonly Scene[] = useMemo(() => Object.values(modele.annotations?.scenes ?? {}), [modele]);

  // Vue 3D : créée une fois le dessin lu ; les événements ne servent qu'à la mesure (lecture seule).
  useEffect(() => {
    const hote = hoteRef.current;
    if (!hote) return;
    const v = new VuePlanche(hote, {
      evenement: (ev) => {
        if (modeRef.current !== "mesurer" || (ev.genre !== "clic" && ev.genre !== "survol")) return;
        const inference = inferer({ rayon: ev.rayon, tolerance: ev.tolerance, geometrie: definitionsFaceCamera(modele).size ? geometrieVisible(modele, { camera: v.pointDeVue() }) : geometrie });
        if (ev.genre === "survol") return afficher(v, pointsRef.current, inference);
        const avant = pointsRef.current.length >= 2 ? [] : pointsRef.current;
        const suite = [...avant, inference.point];
        setPoints(suite);
        afficher(v, suite, null);
      },
      // La mesure ne lit que les clics : un geste abandonné ne laisse rien.
      abandon: () => undefined,
      outilCamera: () => (modeRef.current === "orbiter" ? "orbite" : null),
      navigation: () => NAVIGATION_DEFAUT,
      ...(textures ? { resoudreTexture: textures } : {}),
    });
    vueRef.current = v;
    fenetreRecette().fadiConsultation = { versEcran: (p) => v.versEcran(p), sourcesTextures: () => v.sourcesTextures(), oeil: () => v.etatCamera().position };
    if (client) v.majOptions({ axes: false, plansNiveaux: false });
    v.majModele(modele);
    const e = v.emprise();
    if (e) v.cadrer(e);
    v.rendre();
    return () => {
      setVisite(null);
      setVueOmbres(null);
      v.detruire();
      vueRef.current = null;
      delete fenetreRecette().fadiConsultation;
    };
  }, [modele, geometrie, textures, client]);

  const visiter = useCallback(() => {
    if (!vueRef.current || !hoteRef.current) return;
    setMode("orbiter");
    setPoints([]);
    setVueOmbres(null);
    vueRef.current.majSurcouche(null, []);
    vueRef.current.poserTriade({ ...TRIADE_DEFAUT, visible: false }, "");
    setVisite({ vue: vueRef.current, zone: hoteRef.current });
  }, []);
  const quitter = useCallback(() => {
    vueRef.current?.poserTriade(TRIADE_DEFAUT, "");
    setVisite(null);
    setAide(false);
    requestAnimationFrame(() => boutonVisite.current?.focus({ preventScroll: true }));
  }, []);
  const basculerOmbres = useCallback(() => setVueOmbres((v) => (v ? null : vueRef.current)), []);
  const fermerOmbres = useCallback(() => {
    setVueOmbres(null);
    boutonOmbres.current?.focus({ preventScroll: true });
  }, []);
  // Sur ordinateur, le panneau prend le coin du repère des axes, qui en change. La vue d'ensemble se cadre dans la place qui
  // reste, tant que la personne n'a pas bougé la vue elle-même.
  const cadrage = useRef<string | null>(null);
  const degager = useCallback(() => {
    const v = vueRef.current, p = hoteRef.current?.parentElement?.querySelector<HTMLElement>("[data-consultation-ombres]"), e = v?.emprise();
    if (!v || !p || !e || (cadrage.current !== null && cadrage.current !== JSON.stringify(v.etatCamera()))) return;
    const large = window.innerWidth > 700;
    v.cadrer(e, { gauche: 0, droite: large ? p.offsetWidth + 24 : 0, haut: 0, bas: large ? 0 : p.offsetHeight });
    cadrage.current = JSON.stringify(v.etatCamera());
  }, []);
  const sceneRef = useRef(sceneActive);
  sceneRef.current = sceneActive;
  useEffect(() => {
    if (!vueOmbres) return;
    if (window.innerWidth > 700) vueOmbres.poserTriade({ ...TRIADE_DEFAUT, coin: "haut-gauche" }, "");
    cadrage.current = sceneRef.current === null ? null : "scène";
    degager();
    return () => { if (vueRef.current === vueOmbres) vueOmbres.poserTriade(TRIADE_DEFAUT, ""); };
  }, [vueOmbres, degager]);
  useEffect(() => {
    if (!ombres || visite) return;
    const touche = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, select, textarea")) return;
      if (e.key.toLowerCase() === "o") basculerOmbres();
      else if (e.key === "Escape" && vueOmbres) fermerOmbres();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [ombres, visite, vueOmbres, basculerOmbres, fermerOmbres]);
  useEffect(() => {
    if (!donneesVisite || visite) return;
    const touche = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== "v" || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, select, textarea")) return;
      e.preventDefault();
      visiter();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [donneesVisite, visite, visiter]);

  const afficher = (v: VuePlanche, pts: readonly Vec3[], inference: ReturnType<typeof inferer> | null) => {
    const etiquettes = pts.length === 2 ? [{ point: { x: (pts[0]!.x + pts[1]!.x) / 2, y: (pts[0]!.y + pts[1]!.y) / 2, z: (pts[0]!.z + pts[1]!.z) / 2 }, texte: texteMesure(distance(pts[0]!, pts[1]!)) }] : [];
    const vue: VueOutil = { consigne: "", mesures: null, inference, selection: [], survol: [], erreur: null, apercu: { lignes: pts.length === 2 ? [[pts[0]!, pts[1]!]] : [], faces: [], points: [...pts], etiquettes, teinte: "#1a5fd6" } };
    v.majSurcouche(vue, []);
  };

  const choisirMode = (m: Mode) => {
    setMode(m);
    setPoints([]);
    vueRef.current?.majSurcouche(null, []);
  };
  const cadrer = () => {
    const v = vueRef.current;
    const e = v?.emprise();
    if (v && e) v.cadrer(e);
    setSceneActive(null);
  };
  const appliquer = (s: Scene) => {
    vueRef.current?.appliquerScene(s);
    setSceneActive(s.id);
  };

  const longueur = points.length === 2 ? texteMesure(distance(points[0]!, points[1]!)) : null;
  return (
    <main className="consultation sandbox-planche" data-consultation="pret" data-consultation-mesure={mesure ? "permise" : "interdite"} data-consultation-en-visite={visite ? "" : undefined}>
      <header className="consultation-tete">
        <h1 data-consultation-nom translate="no">{nom}</h1>
        <p data-consultation-version>{mention}</p>
        {retour}
      </header>
      <nav className="consultation-scenes" aria-label={t("consultation.scenes")}>
        <button type="button" className={sceneActive === null ? "est-actif" : ""} onClick={cadrer} data-consultation-scene="ensemble">{t("consultation.vue-ensemble")}</button>
        {scenes.map((s) => (
          <button key={s.id} type="button" className={sceneActive === s.id ? "est-actif" : ""} onClick={() => appliquer(s)} data-consultation-scene={s.id} translate="no">{s.nom}</button>
        ))}
      </nav>
      <div className="consultation-vue" ref={hoteRef} data-planche-vue>
        {mode === "mesurer" && (
          <p className="consultation-consigne" data-consultation-consigne>
            {longueur ? <strong data-consultation-longueur>{longueur}</strong> : t(points.length === 1 ? "consultation.mesure.second" : "consultation.mesure.consigne")} <small>{t("consultation.mesure.aide")}</small>
          </p>
        )}
        {donneesVisite && !visite && !vueOmbres && (
          <button ref={boutonVisite} type="button" className="consultation-visiter" onClick={visiter} aria-keyshortcuts="v" title={`${t("consultation.visiter")} (V)`} data-consultation-visiter>
            <Pictogramme picto={{ nom: "walk", source: "tabler", teinte: "camera" }} />{t("consultation.visiter")}
          </button>
        )}
        {ombres && lireFuseau && vueOmbres && <PanneauOmbresLien ombres={ombres} vue={vueOmbres} lireFuseau={lireFuseau} onTaille={degager} onFermer={fermerOmbres} />}
        {donneesVisite && visite && <VisiteClient donnees={donneesVisite} points={modele.annotations?.pointsClient ?? AUCUN_POINT} vue={visite.vue} zone={visite.zone} aide={aide} onAide={setAide} onQuitter={quitter} />}
      </div>
      {dossier}
      <footer className="consultation-barre" role="toolbar">
        <button type="button" aria-pressed={mode === "orbiter"} onClick={() => choisirMode("orbiter")} data-consultation-mode="orbiter">{t("consultation.orbiter")}</button>
        {(mesure || !client) && <button type="button" aria-pressed={mode === "mesurer"} disabled={!mesure} title={mesure ? undefined : t("consultation.mesure.interdite")} onClick={() => choisirMode("mesurer")} data-consultation-mode="mesurer">{t("consultation.mesurer")}</button>}
        {ombres && <button ref={boutonOmbres} type="button" aria-pressed={vueOmbres !== null} aria-keyshortcuts="o" title={`${t("consultation.ombres")} (O)`} onClick={basculerOmbres} data-consultation-ombres-ouvrir>{t("consultation.ombres")}</button>}
        <button type="button" onClick={cadrer} data-consultation-cadrer>{t("consultation.cadrer")}</button>
      </footer>
    </main>
  );
}

/**
 * Points d'intérêt et textes d'étape à l'écran (mission « Fadi face à Unreal », lot 7b, PLA-356, PLA-345, PLA-366 ; maquette
 * `analyses/missions/unreal-maquettes/lot-7b-points-v1.png`, visa du 25.12.2026). Le même composant sert la visite de la
 * Planche, le lien du client et la présentation : il ne lit que des `PointClient`, jamais le dessin.
 *
 * Le nom et le texte de l'auteur s'affichent comme du texte simple. Le lien s'ouvre dans un nouvel onglet et ne dit pas au
 * site ouvert d'où l'on vient : l'adresse d'une visite partagée contient son jeton.
 */
import { rangerEtiquettes, siteDuLien, type DimensionsPoint, type PointClient } from "@parcours/sandbox-planche-model";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import "./points-visite-ecran.css";

export type TonVisite = "sombre" | "clair";
const picto = (nom: string) => <Pictogramme picto={{ nom, source: "tabler", teinte: "camera" }} />;

/** Point à l'écran : place en pixels de la zone de visite et distance (m) ; `vue` nulle = derrière, caché ou trop loin. */
export interface PointEcran {
  /** Rang dans la liste de l'auteur. */
  readonly rang: number;
  readonly nom: string;
  readonly vue: { readonly x: number; readonly y: number; readonly distance: number } | null;
}

/** Place déjà prise à l'écran, par le nom d'une porte : centre et taille en pixels. */
export interface Reserve {
  readonly x: number;
  readonly y: number;
  readonly l: number;
  readonly h: number;
}

const COTE = 44;
/** Au téléphone, trois noms au plus ; les autres points gardent leur icône. */
export const NOMS_POINTS_TELEPHONE = 3;

/** Forme de chaque point : nom entier, icône seule ou rien ; les plus proches d'abord, sans chevauchement. */
export function formesDesPoints(points: readonly PointEcran[], largeurZone: number, telephone: boolean, reserves: readonly Reserve[] = []): { readonly forme: "entier" | "court" | "aucune"; readonly x: number; readonly y: number }[] {
  const largeur = (p: PointEcran) => Math.min(largeurZone - 16, 50 + p.nom.length * 8);
  const vus = points.flatMap((p, i) => (p.vue ? [{ i, p, ...p.vue }] : [])).sort((a, b) => a.distance - b.distance);
  const formes = rangerEtiquettes([...reserves.map((r) => ({ x: r.x, y: r.y, priorite: Infinity, entier: r, court: r })), ...vus.map((v, k) => {
    const court = { l: COTE + 8, h: COTE + 8 };
    const entier = !telephone || k < NOMS_POINTS_TELEPHONE ? { l: largeur(v.p) + 8, h: COTE + 8 } : court;
    const l = entier.l / 2;
    return { x: Math.min(largeurZone - l, Math.max(l, v.x)), y: v.y, priorite: -v.distance, entier, court };
  })]).slice(reserves.length);
  const r: { forme: "entier" | "court" | "aucune"; x: number; y: number }[] = points.map(() => ({ forme: "aucune", x: 0, y: 0 }));
  vus.forEach((v, k) => {
    const nomme = formes[k] === "entier" && (!telephone || k < NOMS_POINTS_TELEPHONE);
    const l = (nomme ? largeur(v.p) : COTE) / 2 + 8;
    r[v.i] = { forme: formes[k] === "aucune" ? "aucune" : nomme ? "entier" : "court", x: Math.min(largeurZone - l, Math.max(l, v.x)), y: v.y };
  });
  return r;
}

/** Points de la pièce, en liste dans l'ordre de l'auteur ; ceux qu'on ne voit pas restent atteignables au clavier. */
export function PointsVisite({ points, reserves, largeurZone, telephone, ouvert, onOuvrir }: {
  readonly points: readonly PointEcran[];
  readonly reserves?: readonly Reserve[];
  readonly largeurZone: number;
  readonly telephone: boolean;
  /** Rang du point dont la fiche est ouverte. */
  readonly ouvert: number | null;
  readonly onOuvrir: (rang: number) => void;
}) {
  if (!points.length) return null;
  const formes = formesDesPoints(points, largeurZone, telephone, reserves);
  return (
    <ul className="visite-points" aria-label={t("planche.visite.points.liste")}>
      {points.map((p, i) => {
        const f = formes[i]!;
        const horsVue = f.forme === "aucune";
        return (
          <li key={p.rang}>
            <button type="button" className="visite-point" translate="no" data-visite-point={p.rang} data-hors-vue={horsVue ? "" : undefined} aria-expanded={p.rang === ouvert}
              style={horsVue ? undefined : { left: f.x, top: f.y }} aria-label={p.nom} title={f.forme === "court" ? p.nom : undefined} onClick={() => onOuvrir(p.rang)}>
              {picto("info-circle")}{f.forme !== "court" && <span translate="no">{p.nom}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const nombre = (v: number, decimales: number) => new Intl.NumberFormat(NOMBRES, { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(v);
const DIMENSIONS = ["longueur", "largeur", "hauteur", "epaisseur", "surface"] as const satisfies readonly (keyof DimensionsPoint)[];

/** Cadre commun : le foyer y entre à l'ouverture, Échap le ferme en premier, puis le foyer revient d'où il venait. */
function Cadre({ genre, ton, titre, sousTitre, action, enfants, pied, onFermer }: {
  readonly genre: "point" | "etape";
  readonly ton: TonVisite;
  readonly titre: string;
  readonly sousTitre: string;
  readonly action: ReactNode;
  readonly enfants: ReactNode;
  readonly pied: ReactNode;
  readonly onFermer?: () => void;
}) {
  const id = useId();
  const racine = useRef<HTMLElement>(null);
  const fermer = useRef(onFermer);
  fermer.current = onFermer;
  const modal = onFermer !== undefined;
  useEffect(() => {
    if (!modal) return;
    const avant = document.activeElement;
    racine.current?.querySelector<HTMLElement>("header button")?.focus({ preventScroll: true });
    const cible = racine.current?.closest("dialog") ?? document;
    const touche = (e: Event) => {
      if ((e as globalThis.KeyboardEvent).key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      fermer.current?.();
    };
    cible.addEventListener("keydown", touche, true);
    return () => {
      cible.removeEventListener("keydown", touche, true);
      if (avant instanceof HTMLElement && avant.isConnected) avant.focus({ preventScroll: true });
    };
  }, [modal]);
  return (
    <section ref={racine} className="visite-fiche" data-visite-fiche={genre} data-ton={ton} aria-labelledby={id}>
      <header>
        <div aria-live="polite">
          <h3 id={id} translate="no">{titre}</h3>
          {sousTitre && <small translate="no">{sousTitre}</small>}
        </div>
        {action}
      </header>
      <div className="visite-fiche-corps">{enfants}</div>
      <footer>{pied}</footer>
    </section>
  );
}

/** Pas d'une liste. Au bout, il reste au clavier : désactivé, il garderait le foyer sans plus transmettre Échap. */
function Pas({ fin, onAller, className, children }: { readonly fin: boolean; readonly onAller: () => void; readonly className?: string; readonly children: ReactNode }) {
  return <button type="button" className={className} aria-disabled={fin} onClick={fin ? undefined : onAller}>{children}</button>;
}

const lieu = (p: PointClient) => [p.niveau, p.local].filter(Boolean).join(" · ");

/** Fiche d'un point : texte de l'auteur, dimensions lues dans le dessin, lien. Une donnée absente n'a pas de ligne. */
export function FichePointVisite({ point, numero, total, ton, onFermer, onAller }: {
  readonly point: PointClient;
  /** Place dans la liste, à partir de 1. */
  readonly numero: number;
  readonly total: number;
  readonly ton: TonVisite;
  readonly onFermer: () => void;
  readonly onAller: (sens: -1 | 1) => void;
}) {
  const site = point.lien ? siteDuLien(point.lien) : null;
  const dimensions = DIMENSIONS.flatMap((d) => (point.dimensions[d] === undefined ? [] : [[d, point.dimensions[d]] as const]));
  return (
    <Cadre genre="point" ton={ton} titre={point.nom} sousTitre={lieu(point)} onFermer={onFermer}
      action={<button type="button" aria-label={t("planche.visite.points.fermer")} title={t("planche.visite.points.fermer")} data-visite-fiche-fermer="" onClick={onFermer}>{picto("x")}</button>}
      enfants={<>
        {point.texte && <p className="visite-fiche-texte" translate="no">{point.texte}</p>}
        {dimensions.length > 0 && (
          <div className="visite-fiche-lu">
            {t("planche.visite.points.lu")}
            <dl>{dimensions.map(([d, v]) => <div key={d} style={{ display: "contents" }}><dt>{t(`planche.visite.points.${d}`)}</dt><dd>{nombre(v, 2)} {d === "surface" ? "m²" : "m"}</dd></div>)}</dl>
          </div>
        )}
        {site && (
          <a href={point.lien} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" data-visite-fiche-lien="">
            {picto("external-link")}<span>{t("planche.visite.points.lien")}<small translate="no">{site}</small></span>
          </a>
        )}
      </>}
      pied={total > 1 && <>
        <Pas fin={numero <= 1} onAller={() => onAller(-1)}>{picto("arrow-left")}{t("planche.visite.points.precedent")}</Pas>
        <small>{t("planche.visite.points.rang", { numero: String(numero), total: String(total) })}</small>
        <Pas fin={numero >= total} onAller={() => onAller(1)}>{t("planche.visite.points.suivant")}{picto("arrow-right")}</Pas>
      </>} />
  );
}

/** Texte d'une étape guidée : posé en bas en y allant et pendant l'arrêt, sans prendre le foyer. */
export function TexteEtapeVisite({ point, numero, total, ton, enPause, onPause, onAller, onTerminer }: {
  readonly point: Pick<PointClient, "nom" | "texte">;
  readonly numero: number;
  readonly total: number;
  readonly ton: TonVisite;
  /** Trajet vers l'étape : en pause ou non ; `null` à l'arrêt, où le même bouton termine la visite guidée. */
  readonly enPause: boolean | null;
  readonly onPause: () => void;
  readonly onAller: (sens: -1 | 1) => void;
  readonly onTerminer: () => void;
}) {
  const pause = t(enPause === null ? "planche.visite.points.terminer" : enPause ? "planche.visite.reprendre" : "planche.visite.pause");
  return (
    <Cadre genre="etape" ton={ton} titre={point.nom} sousTitre={t("planche.visite.points.etape", { numero: String(numero), total: String(total) })}
      action={<button type="button" aria-label={pause} title={pause} aria-pressed={enPause ?? undefined} data-visite-etape-bouton={enPause === null ? "terminer" : "pause"} onClick={enPause === null ? onTerminer : onPause}>{picto(enPause === null ? "x" : enPause ? "player-play" : "player-pause")}</button>}
      enfants={point.texte && <p className="visite-fiche-texte" translate="no">{point.texte}</p>}
      pied={<>
        <Pas fin={numero <= 1} onAller={() => onAller(-1)}>{picto("arrow-left")}{t("planche.visite.points.precedent")}</Pas>
        <Pas className="est-principal" fin={numero >= total} onAller={() => onAller(1)}>{t("planche.visite.points.continuer")}{picto("arrow-right")}</Pas>
      </>} />
  );
}

/** Ce que l'hôte de la visite sait dire d'un point : sa place dans la zone et si rien ne le cache. */
export interface RegardPoints {
  versEcran(p: PointClient["position"]): { readonly x: number; readonly y: number } | null;
  /** `porteur` : épaisseur (m) de l'objet qui porte le point ; ce qui est aussi près de lui ne le cache pas. */
  degage(p: PointClient["position"], porteur: number): boolean;
  champ(): number;
}

/** Pas (m) au-delà duquel un point est de nouveau contrôlé derrière les murs et les meubles : tourner la tête ne change rien. */
const PAS_CONTROLE = 0.25;
/** Bord bas gardé aux commandes de la visite, et part de la hauteur laissée libre par la fiche au téléphone. */
const RESERVE_BAS = 110, PART_LIBRE = 0.4;

/** Une baie porte son point en son milieu, derrière un vitrage ou un battant ; ailleurs il est posé sur la face, visible d'un seul côté. */
const porteurDe = (p: PointClient) => (p.dimensions.largeur === undefined ? 0.05 : 0.3);

/** Points d'une pièce posés dans la vue, et fiche de celui qui est ouvert. */
export function PointsDansLaVue({ points, reserves, oeil, regard, zone, telephone, ton, ouvert, onOuvrir, onRegarder }: {
  /** Points de la pièce, avec leur rang dans la liste de l'auteur. */
  readonly points: readonly { readonly rang: number; readonly point: PointClient }[];
  readonly reserves?: readonly Reserve[];
  readonly oeil: PointClient["position"];
  readonly regard: RegardPoints;
  readonly zone: { readonly largeur: number; readonly hauteur: number };
  readonly telephone: boolean;
  readonly ton: TonVisite;
  readonly ouvert: number | null;
  readonly onOuvrir: (rang: number | null) => void;
  /** Tourne le visiteur vers cette direction. */
  readonly onRegarder: (direction: PointClient["position"]) => void;
}) {
  const vus = useRef<{ cle: string; degages: Map<PointClient, boolean> }>({ cle: "", degages: new Map() });
  const cle = [oeil.x, oeil.y, oeil.z].map((v) => Math.round(v / PAS_CONTROLE)).join(" ");
  if (vus.current.cle !== cle) vus.current = { cle, degages: new Map() };
  const ecrans = points.map(({ rang, point }): PointEcran => {
    const p = regard.versEcran(point.position);
    if (!p || p.x < 0 || p.y < 0 || p.x > zone.largeur || p.y > zone.hauteur) return { rang, nom: point.nom, vue: null };
    let degage = vus.current.degages.get(point);
    if (degage === undefined) vus.current.degages.set(point, degage = regard.degage(point.position, porteurDe(point)));
    const distance = Math.hypot(point.position.x - oeil.x, point.position.y - oeil.y, point.position.z - oeil.z);
    return { rang, nom: point.nom, vue: degage ? { x: p.x, y: Math.min(p.y, zone.hauteur - RESERVE_BAS), distance } : null };
  });
  const place = points.findIndex((p) => p.rang === ouvert), actif = points[place];
  /** Ouvre la fiche ; le visiteur se tourne vers le point si elle le cacherait ou s'il ne le voit pas. */
  const ouvrir = (rang: number) => {
    onOuvrir(rang);
    const p = points.find((x) => x.rang === rang)!.point.position, vue = ecrans.find((x) => x.rang === rang)!.vue;
    const libre = telephone ? { x: zone.largeur, y: zone.hauteur * PART_LIBRE } : { x: zone.largeur - 400, y: zone.hauteur };
    if (vue && vue.x < libre.x && vue.y < libre.y) return;
    const d = { x: p.x - oeil.x, y: p.y - oeil.y, z: p.z - oeil.z }, sol = Math.hypot(d.x, d.y);
    if (sol < 0.3) return;
    // Au téléphone, le point vient au milieu de la partie libre, au-dessus de la fiche.
    const baisse = telephone ? Math.atan((1 - PART_LIBRE) * Math.tan((regard.champ() * Math.PI) / 360)) : 0;
    onRegarder({ x: d.x / sol, y: d.y / sol, z: Math.tan(Math.max(-1.3, Math.min(1.3, Math.atan2(d.z, sol) - baisse))) });
  };
  return (
    <>
      <PointsVisite points={ecrans} reserves={reserves} largeurZone={zone.largeur} telephone={telephone} ouvert={ouvert} onOuvrir={ouvrir} />
      {actif && <FichePointVisite point={actif.point} numero={place + 1} total={points.length} ton={ton} onFermer={() => onOuvrir(null)} onAller={(sens) => { const suivant = points[place + sens]; if (suivant) ouvrir(suivant.rang); }} />}
    </>
  );
}

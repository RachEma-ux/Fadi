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
import { LOCALE } from "../../../lib/i18n";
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

const COTE = 44;
/** Au téléphone, trois noms au plus ; les autres points gardent leur icône. */
export const NOMS_POINTS_TELEPHONE = 3;

/** Forme de chaque point : nom entier, icône seule ou rien ; les plus proches d'abord, sans chevauchement. */
export function formesDesPoints(points: readonly PointEcran[], largeurZone: number, telephone: boolean): { readonly forme: "entier" | "court" | "aucune"; readonly x: number; readonly y: number }[] {
  const largeur = (p: PointEcran) => Math.min(largeurZone - 16, 50 + p.nom.length * 8);
  const vus = points.flatMap((p, i) => (p.vue ? [{ i, p, ...p.vue }] : [])).sort((a, b) => a.distance - b.distance);
  const formes = rangerEtiquettes(vus.map((v, k) => {
    const court = { l: COTE + 8, h: COTE + 8 };
    const entier = !telephone || k < NOMS_POINTS_TELEPHONE ? { l: largeur(v.p) + 8, h: COTE + 8 } : court;
    const l = entier.l / 2;
    return { x: Math.min(largeurZone - l, Math.max(l, v.x)), y: v.y, priorite: -v.distance, entier, court };
  }));
  const r: { forme: "entier" | "court" | "aucune"; x: number; y: number }[] = points.map(() => ({ forme: "aucune", x: 0, y: 0 }));
  vus.forEach((v, k) => {
    const nomme = formes[k] === "entier" && (!telephone || k < NOMS_POINTS_TELEPHONE);
    const l = (nomme ? largeur(v.p) : COTE) / 2 + 8;
    r[v.i] = { forme: formes[k] === "aucune" ? "aucune" : nomme ? "entier" : "court", x: Math.min(largeurZone - l, Math.max(l, v.x)), y: v.y };
  });
  return r;
}

/** Points de la pièce, en liste dans l'ordre de l'auteur ; ceux qu'on ne voit pas restent atteignables au clavier. */
export function PointsVisite({ points, largeurZone, telephone, ouvert, onOuvrir }: {
  readonly points: readonly PointEcran[];
  readonly largeurZone: number;
  readonly telephone: boolean;
  /** Rang du point dont la fiche est ouverte. */
  readonly ouvert: number | null;
  readonly onOuvrir: (rang: number) => void;
}) {
  if (!points.length) return null;
  const formes = formesDesPoints(points, largeurZone, telephone);
  return (
    <ul className="visite-points" aria-label={t("planche.visite.points.liste")}>
      {points.map((p, i) => {
        const f = formes[i]!;
        const horsVue = f.forme === "aucune";
        return (
          <li key={p.rang}>
            <button type="button" className="visite-point" data-visite-point={p.rang} data-hors-vue={horsVue ? "" : undefined} aria-expanded={p.rang === ouvert}
              style={horsVue ? undefined : { left: f.x, top: f.y }} aria-label={p.nom} title={f.forme === "court" ? p.nom : undefined} onClick={() => onOuvrir(p.rang)}>
              {picto("info-circle")}{f.forme !== "court" && <span translate="no">{p.nom}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const nombre = (v: number, decimales: number) => new Intl.NumberFormat(LOCALE, { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(v);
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

/** Texte d'une étape guidée : posé en bas pendant l'arrêt, sans prendre le foyer. */
export function TexteEtapeVisite({ point, numero, total, ton, enPause, onPause, onAller }: {
  readonly point: Pick<PointClient, "nom" | "texte">;
  readonly numero: number;
  readonly total: number;
  readonly ton: TonVisite;
  readonly enPause: boolean;
  readonly onPause: () => void;
  readonly onAller: (sens: -1 | 1) => void;
}) {
  const pause = t(enPause ? "planche.visite.reprendre" : "planche.visite.pause");
  return (
    <Cadre genre="etape" ton={ton} titre={point.nom} sousTitre={t("planche.visite.points.etape", { numero: String(numero), total: String(total) })}
      action={<button type="button" aria-label={pause} title={pause} aria-pressed={enPause} onClick={onPause}>{picto(enPause ? "player-play" : "player-pause")}</button>}
      enfants={point.texte && <p className="visite-fiche-texte" translate="no">{point.texte}</p>}
      pied={<>
        <Pas fin={numero <= 1} onAller={() => onAller(-1)}>{picto("arrow-left")}{t("planche.visite.points.precedent")}</Pas>
        <Pas className="est-principal" fin={numero >= total} onAller={() => onAller(1)}>{t("planche.visite.points.continuer")}{picto("arrow-right")}</Pas>
      </>} />
  );
}

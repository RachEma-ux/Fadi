/**
 * Mini-plan de la visite et noms des pièces voisines (mission « Fadi face à Unreal », lot 7a, PLA-355 ; maquette
 * `analyses/missions/unreal-maquettes/lot-7a-mini-plan-v1.png`, visa du 25.12.2026). Trois états : réduit en haut à droite,
 * ouvert (plein écran au téléphone, à côté de la vue sur ordinateur), replié en un bouton.
 *
 * Le composant ne connaît ni le modèle, ni la caméra : il lit `DonneesPlanVisite` et rend la pièce choisie. L'hôte dit si
 * elle s'atteint à pied ou directement, et pourquoi sinon. Seuls les étages qui ont une pièce sont proposés.
 */
import {
  angleDuPlan, cadrerPlan, planDuNiveau, rangerEtiquettes,
  type DonneesPlanVisite, type Id, type LocalPlan, type PlanVisite, type PointMiniPlan,
} from "@parcours/sandbox-planche-model";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import "./mini-plan-visite.css";

export interface VisiteurPlan extends PointMiniPlan {
  readonly niveau: Id;
  readonly direction: PointMiniPlan;
}

/** Accès à une pièce depuis la position du visiteur ; un accès refusé dit sa raison, déjà traduite. */
export interface AccesPiece {
  readonly aPied: true | string;
  readonly direct: true | string;
}

interface Props {
  readonly donnees: DonneesPlanVisite;
  readonly visiteur: VisiteurPlan;
  /** Pièce où se trouve le visiteur ; `null` dans un dégagement. */
  readonly local: Id | null;
  readonly acces: (local: Id) => AccesPiece;
  readonly onAller: (local: Id, moyen: "aPied" | "direct") => void;
  /** Le plan s'ouvre : l'hôte ferme ce qu'il recouvrirait. */
  readonly onOuvrir?: () => void;
}

const MINI = 112;
/** Zone du plan ouvert (px) avant sa mesure à l'écran ; elle fixe aussi l'orientation du dessin. */
const OUVERT = { largeur: 360, hauteur: 440 };
const MARGE_OUVERT = 6;
/** Largeur moyenne d'un caractère et hauteur de ligne des noms, dans ces unités. */
const CARACTERE = 6.5, LIGNE = 14, LIGNE_MAX = 14;

const nomPiece = (l: Pick<LocalPlan, "nom">) => l.nom.trim() || t("planche.visite.plan.sans-nom");
const picto = (nom: string) => <Pictogramme picto={{ nom, source: "tabler", teinte: "camera" }} />;

function lignesDuNom(nom: string): string[] {
  const lignes: string[] = [];
  for (const mot of nom.split(/\s+/)) {
    const derniere = lignes.at(-1);
    if (derniere !== undefined && derniere.length + 1 + mot.length <= LIGNE_MAX) lignes[lignes.length - 1] = `${derniere} ${mot}`;
    else lignes.push(mot);
  }
  // Un séparateur rejeté en bout de ligne ne se lit pas : la coupure le remplace.
  return lignes.map((l, i) => (i < lignes.length - 1 ? l.replace(/ ·$/, "") : l));
}

interface NomPlace {
  readonly id: Id;
  readonly x: number;
  readonly y: number;
  readonly lignes: readonly string[];
}

/** Noms qui tiennent dans leur pièce, sans se chevaucher ni cacher le visiteur ; les autres se lisent en choisissant la pièce. */
function placerNoms(locaux: readonly LocalPlan[], versEcran: (p: PointMiniPlan) => PointMiniPlan, reserve: PointMiniPlan | null): NomPlace[] {
  const candidats = locaux.flatMap((l) => {
    const lignes = lignesDuNom(nomPiece(l));
    const c = versEcran(l.centre), bord = l.contours.flat().map(versEcran);
    const largeur = Math.max(...lignes.map((x) => x.length)) * CARACTERE, hauteur = lignes.length * LIGNE;
    const tient = Math.min(...bord.map((p) => p.x)) <= c.x - largeur / 2 && Math.max(...bord.map((p) => p.x)) >= c.x + largeur / 2
      && Math.min(...bord.map((p) => p.y)) <= c.y - hauteur / 2 && Math.max(...bord.map((p) => p.y)) >= c.y + hauteur / 2;
    return tient ? [{ id: l.id, lignes, ...c, l: largeur, h: hauteur }] : [];
  });
  const formes = rangerEtiquettes([
    ...(reserve ? [{ ...reserve, priorite: Infinity, entier: { l: 28, h: 28 }, court: { l: 28, h: 28 } }] : []),
    ...candidats.map((c) => ({ x: c.x, y: c.y, priorite: c.l * c.h, entier: { l: c.l, h: c.h }, court: { l: c.l, h: c.h } })),
  ]).slice(reserve ? 1 : 0);
  return candidats.filter((_, i) => formes[i] !== "aucune");
}

/** Rayon du visiteur sur le dessin, avec son halo. */
const RAYON_VISITEUR = 16;
const borner = (v: number, max: number) => Math.min(max - RAYON_VISITEUR, Math.max(RAYON_VISITEUR, v));
const ramenerAuCadre = (p: PointMiniPlan, largeur: number, hauteur: number): PointMiniPlan & { readonly hors: boolean } =>
  ({ x: borner(p.x, largeur), y: borner(p.y, hauteur), hors: p.x < 0 || p.y < 0 || p.x > largeur || p.y > hauteur });

function DessinPlan({ plan, angle, largeur, hauteur, marge, visiteur, local, choix, onChoisir }: {
  readonly plan: PlanVisite;
  readonly angle: number;
  readonly largeur: number;
  readonly hauteur: number;
  readonly marge: number;
  readonly visiteur: VisiteurPlan;
  readonly local: Id | null;
  readonly choix?: Id | null;
  /** Absent : dessin réduit, sans nom ni pièce à choisir. */
  readonly onChoisir?: (id: Id) => void;
}) {
  const cadrage = useMemo(() => cadrerPlan(plan, largeur, hauteur, marge, angle), [plan, largeur, hauteur, marge, angle]);
  if (!cadrage) return null;
  const { versEcran, cap } = cadrage;
  const chemin = (contours: LocalPlan["contours"]) => contours.map((b) => `M${b.map((p) => {
    const q = versEcran(p);
    return `${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  }).join("L")}Z`).join("");
  // Hors du dessin (dégagement sans contour, extérieur) : la flèche reste au bord, du côté où l'on est.
  const moi = visiteur.niveau === plan.niveau ? ramenerAuCadre(versEcran(visiteur), largeur, hauteur) : null;
  const angleMoi = cap(visiteur.direction);
  const pieces = plan.locaux.map((l) => {
    const attributs = { translate: "no", d: chemin(l.contours), "data-visite-plan-piece": l.id, "data-ici": l.id === local ? "" : undefined, "data-choisie": l.id === choix ? "" : undefined };
    if (!onChoisir) return <path key={l.id} {...attributs} />;
    return (
      <path key={l.id} {...attributs} role="button" tabIndex={0} aria-pressed={l.id === choix}
        aria-label={l.id === local ? t("planche.visite.plan.ici", { nom: nomPiece(l) }) : nomPiece(l)}
        onClick={() => onChoisir(l.id)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onChoisir(l.id);
        }} />
    );
  });
  return (
    <svg viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden={onChoisir ? undefined : true} role={onChoisir ? "group" : undefined} aria-label={onChoisir ? t("planche.visite.plan.pieces") : undefined}>
      {plan.degagements.map((contours, i) => <path key={i} className="visite-plan-fond" d={chemin(contours)} />)}
      <g className="visite-plan-pieces">{pieces}</g>
      {plan.passages.map((p) => {
        const q = versEcran(p.point);
        if (p.genre === "baie") return <circle key={p.id} className="visite-plan-porte" cx={q.x} cy={q.y} r={onChoisir ? 4 : 1.8} />;
        return onChoisir && p.versNiveau ? <g key={p.id} className="visite-plan-escalier" transform={`translate(${q.x - 9} ${q.y - 9}) scale(0.75)`}>{picto("stairs-up")}</g> : null;
      })}
      {onChoisir && placerNoms(plan.locaux, versEcran, moi).map((n) => (
        <text key={n.id} aria-hidden="true">
          {n.lignes.map((ligne, i) => <tspan key={i} x={n.x} y={n.y - (n.lignes.length * LIGNE) / 2 + 11 + i * LIGNE}>{ligne}</tspan>)}
        </text>
      ))}
      {moi && (
        <g className="visite-plan-visiteur" transform={`translate(${moi.x} ${moi.y}) scale(${onChoisir ? 1.2 : 0.8})`} data-visite-plan-visiteur={moi.hors ? "bord" : ""}>
          <circle r={13} />
          {angleMoi !== null && <path d="M0-9 7 7 0 3-7 7Z" transform={`rotate(${angleMoi})`} />}
        </g>
      )}
    </svg>
  );
}

const mouvementReduit = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MiniPlanVisite({ donnees, visiteur, local, acces, onAller, onOuvrir }: Props) {
  const titre = useId();
  const racine = useRef<HTMLDivElement>(null);
  const [etat, setEtat] = useState<"reduit" | "ouvert" | "replie">("reduit");
  const [niveauChoisi, setNiveauChoisi] = useState<Id | null>(null);
  const [choix, setChoix] = useState<Id | null>(null);
  const niveaux = useMemo(() => donnees.niveaux.filter((n) => donnees.locaux.some((l) => l.niveau === n.id)).sort((a, b) => a.rang - b.rang), [donnees]);
  const angle = useMemo(() => angleDuPlan(donnees, OUVERT.largeur, OUVERT.hauteur), [donnees]);
  const niveau = etat === "ouvert" ? niveauChoisi ?? visiteur.niveau : visiteur.niveau;
  const plan = useMemo(() => planDuNiveau(donnees, niveau), [donnees, niveau]);
  // Le dessin ouvert a la taille de sa place : un nom garde la même taille de lettre sur un petit écran.
  const [taille, setTaille] = useState(OUVERT);
  useEffect(() => {
    const dessin = etat === "ouvert" ? racine.current?.querySelector(":scope > svg") : null;
    if (!dessin || typeof ResizeObserver === "undefined") return;
    const mesurer = () => {
      const { width, height } = dessin.getBoundingClientRect(), largeur = Math.round(width), hauteur = Math.round(height);
      if (largeur && hauteur) setTaille((t) => (t.largeur === largeur && t.hauteur === hauteur ? t : { largeur, hauteur }));
    };
    mesurer();
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(dessin);
    return () => observateur.disconnect();
  }, [etat]);

  const horsCadre = useMemo(() => {
    const cadrage = plan && plan.niveau === visiteur.niveau ? cadrerPlan(plan, taille.largeur, taille.hauteur, MARGE_OUVERT, angle) : null;
    return cadrage ? ramenerAuCadre(cadrage.versEcran(visiteur), taille.largeur, taille.hauteur).hors : false;
  }, [plan, visiteur, angle, taille]);

  const changer = (suivant: typeof etat) => {
    setEtat(suivant);
    if (suivant === "ouvert") onOuvrir?.();
    setNiveauChoisi(null);
    setChoix(null);
  };
  const premier = useRef(true);
  useEffect(() => {
    if (premier.current) return void (premier.current = false);
    racine.current?.querySelector<HTMLElement>("[data-visite-plan-foyer]")?.focus({ preventScroll: true });
    // Rangée d'étages plus large que l'écran : celui du visiteur reste visible.
    racine.current?.querySelector("[data-visite-plan-etage][aria-pressed='true']")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [etat]);
  // Plan ouvert sur tout l'écran : ce qu'il recouvre ne se touche plus, au clavier non plus. Relu à chaque affichage, car la
  // visite pose et retire des boutons autour de lui.
  useEffect(() => {
    const d = racine.current, hote = d?.parentElement;
    if (etat !== "ouvert" || !d || !hote || d.offsetWidth < hote.clientWidth) return;
    const couverts = [...hote.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x !== d && !x.inert);
    for (const x of couverts) x.inert = true;
    return () => { for (const x of couverts) x.inert = false; };
  });
  // Touche P : ouvre et réduit le plan. L'écoute se fait sur la fenêtre de visite, qui retient les autres touches.
  useEffect(() => {
    const cible = racine.current?.closest("dialog") ?? racine.current?.ownerDocument;
    if (!cible) return;
    const touche = (e: Event) => {
      const k = e as unknown as globalThis.KeyboardEvent;
      if (k.repeat || k.key.toLowerCase() !== "p" || k.ctrlKey || k.altKey || k.metaKey || (k.target as Element | null)?.closest?.("input, select, textarea")) return;
      k.preventDefault();
      changer(etat === "ouvert" ? "reduit" : "ouvert");
    };
    cible.addEventListener("keydown", touche);
    return () => cible.removeEventListener("keydown", touche);
  }, [etat]);

  if (!niveaux.length) return null;
  if (etat === "replie") return (
    <div ref={racine} className="visite-plan" data-visite-plan="replie">
      <button type="button" className="visite-plan-rond" data-visite-plan-foyer="" aria-keyshortcuts="P" aria-label={t("planche.visite.plan.montrer")} title={t("planche.visite.plan.montrer")} onClick={() => changer("reduit")}>{picto("map-2")}</button>
    </div>
  );
  if (etat === "reduit") return (
    <div ref={racine} className="visite-plan" data-visite-plan="reduit">
      <button type="button" className="visite-plan-mini" data-visite-plan-foyer="" aria-keyshortcuts="P" aria-label={t("planche.visite.plan.ouvrir")} title={t("planche.visite.plan.ouvrir")} onClick={() => changer("ouvert")}>
        {plan ? <DessinPlan plan={plan} angle={angle} largeur={MINI} hauteur={MINI} marge={8} visiteur={visiteur} local={local} /> : picto("map-2")}
      </button>
      <button type="button" className="visite-plan-rond" aria-label={t("planche.visite.plan.replier")} title={t("planche.visite.plan.replier")} onClick={() => changer("replie")}>{picto("chevron-up")}</button>
    </div>
  );

  const piece = choix ? donnees.locaux.find((l) => l.id === choix) : undefined;
  const moyens = piece && piece.id !== local ? acces(piece.id) : null;
  const aller = (moyen: "aPied" | "direct") => {
    if (!piece) return;
    onAller(piece.id, moyen);
    changer("reduit");
  };
  const boutons = moyens ? [
    moyens.aPied === true && <button key="aPied" type="button" data-visite-plan-aller="aPied" onClick={() => aller("aPied")}>{picto("walk")}{t("planche.visite.plan.a-pied")}</button>,
    moyens.direct === true && <button key="direct" type="button" data-visite-plan-aller="direct" onClick={() => aller("direct")}>{picto("map-pin")}{t("planche.visite.plan.direct")}</button>,
  ] : [];
  if (mouvementReduit()) boutons.reverse();
  // Une même raison ne se dit qu'une fois.
  const raisons = moyens ? [...new Set([moyens.aPied, moyens.direct].filter((x): x is string => x !== true))] : [];
  return (
    <div ref={racine} className="visite-plan" data-visite-plan="ouvert" role="region" aria-labelledby={titre}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        // Échap réduit le plan ; la visite reste ouverte.
        e.preventDefault();
        e.stopPropagation();
        changer("reduit");
      }}>
      <header>
        <h3 id={titre}>{t("planche.visite.plan.titre")}</h3>
        <button type="button" className="visite-plan-rond" data-visite-plan-foyer="" aria-keyshortcuts="P" aria-label={t("planche.visite.plan.reduire")} title={t("planche.visite.plan.reduire")} onClick={() => changer("reduit")}>{picto("arrows-minimize")}</button>
      </header>
      <div className="visite-plan-etages" role="group" aria-label={t("planche.visite.niveau")}>
        {niveaux.map((n) => (
          <button key={n.id} type="button" aria-pressed={n.id === niveau} data-visite-plan-etage={n.id} onClick={() => {
            setNiveauChoisi(n.id);
            setChoix(null);
          }}><span translate="no">{n.nom}</span></button>
        ))}
      </div>
      {plan && <DessinPlan plan={plan} angle={angle} {...taille} marge={MARGE_OUVERT} visiteur={visiteur} local={local} choix={choix} onChoisir={setChoix} />}
      <footer>
        <p role="status">
          {piece ? <b translate="no">{nomPiece(piece)}</b> : t(plan ? "planche.visite.plan.choisir" : "planche.visite.plan.etage-vide")}
          {!piece && horsCadre && <span data-visite-plan-hors="">{t("planche.visite.plan.hors-cadre")}</span>}
          {piece && piece.id === local && <span>{t("planche.visite.plan.vous-etes-ici")}</span>}
          {raisons.map((r) => <span key={r} data-visite-plan-raison="">{r}</span>)}
        </p>
        {boutons}
      </footer>
    </div>
  );
}

export interface PorteVisible {
  readonly passage: string;
  /** Pièce derrière la porte. */
  readonly local: Id;
  readonly nom: string;
  /** Position de la porte à l'écran (pixels de la zone de visite) et distance au visiteur (m). */
  readonly x: number;
  readonly y: number;
  readonly distance: number;
}

const HAUTEUR_PORTE = 44;
/** Au téléphone, trois noms au plus ; au-delà la vue disparaît derrière eux. */
export const PORTES_MAX_TELEPHONE = 3;

const largeurPorte = (p: PorteVisible, largeurZone: number) => Math.min(largeurZone - 16, 46 + p.nom.length * 8);
/** Place des noms de portes montrés, pour ne rien poser dessus. */
export const placesDesPortes = (portes: readonly PorteVisible[], largeurZone: number, telephone: boolean) =>
  portesNommees(portes, largeurZone, telephone).map((p) => ({ x: p.x, y: p.y, l: largeurPorte(p, largeurZone) + 8, h: HAUTEUR_PORTE + 8 }));

/** Portes nommées à l'écran : les plus proches d'abord, sans chevauchement, entières dans la zone. */
export function portesNommees(portes: readonly PorteVisible[], largeurZone: number, telephone: boolean): PorteVisible[] {
  const largeur = (p: PorteVisible) => largeurPorte(p, largeurZone);
  const cadrees = portes.map((p) => ({ ...p, x: Math.min(largeurZone - 8 - largeur(p) / 2, Math.max(8 + largeur(p) / 2, p.x)) }))
    .sort((a, b) => a.distance - b.distance);
  const formes = rangerEtiquettes(cadrees.map((p) => {
    const taille = { l: largeur(p) + 8, h: HAUTEUR_PORTE + 8 };
    return { x: p.x, y: p.y, priorite: -p.distance, entier: taille, court: taille };
  }));
  return cadrees.filter((_, i) => formes[i] !== "aucune").slice(0, telephone ? PORTES_MAX_TELEPHONE : undefined);
}

/** Nom de la pièce voisine posé sur chaque porte vue ; le toucher y conduit. */
export function PortesVisite({ portes, largeurZone, telephone, onAller }: {
  readonly portes: readonly PorteVisible[];
  readonly largeurZone: number;
  readonly telephone: boolean;
  readonly onAller: (porte: PorteVisible) => void;
}) {
  return <>{portesNommees(portes, largeurZone, telephone).map((p) => (
    <button key={p.passage} type="button" className="visite-porte" translate="no" data-visite-porte={p.local} style={{ left: p.x, top: p.y }}
      aria-label={t("planche.visite.plan.aller-a", { nom: p.nom })} onClick={() => onAller(p)}>
      <i aria-hidden="true" /><span translate="no">{p.nom}</span>
    </button>
  ))}</>;
}

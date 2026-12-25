/**
 * Visite virtuelle du client, depuis son lien de consultation : il marche dans le dessin figé avec le doigt ou le clavier.
 * Sols, montées et noms viennent de la copie (`visiteClient`) ; rien n'est calculé depuis la géométrie, rien n'est écrit,
 * aucun serveur n'est appelé et aucune trace de la visite n'est gardée.
 */
import { ouvrirMarcheClient, type MarcheClient, type PlaceVisite, type Vec3, type VisiteClient as DonneesVisite } from "@parcours/sandbox-planche-model";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import type { VuePlanche } from "../planche/vue-planche";

const picto = (nom: string) => <Pictogramme picto={{ nom, source: "tabler", teinte: "camera" }} />;

/** Champ horizontal visé (degrés) : un téléphone tenu droit verrait sinon une fente ; borné pour ne pas déformer. */
const CHAMP_HORIZONTAL = 60, CHAMP_VERTICAL_MAX = 80;
export const champDeVisite = (largeur: number, hauteur: number): number =>
  Math.min(CHAMP_VERTICAL_MAX, (Math.atan((Math.tan((CHAMP_HORIZONTAL * Math.PI) / 360) * hauteur) / Math.max(1, largeur)) * 360) / Math.PI);

/** Pas d'une activation sans maintien (lecteur d'écran), en mètres. */
const PAS_SEUL = 0.6;
/** Vitesse du regard au clavier, en pixels équivalents par milliseconde. */
const REGARD_CLAVIER = 0.4;

interface Montee {
  readonly points: readonly Vec3[];
  readonly arrivee: PlaceVisite;
  rang: number;
  ici: Vec3;
  regard?: Vec3;
}

export interface EtatVisiteClient {
  readonly place: PlaceVisite;
  readonly direction: Vec3;
}

export function VisiteClient({ donnees, vue, zone, aide, onAide, onQuitter, plan }: {
  readonly donnees: DonneesVisite;
  readonly vue: VuePlanche;
  readonly zone: HTMLElement;
  readonly aide: boolean;
  readonly onAide: (ouverte: boolean) => void;
  readonly onQuitter: () => void;
  /** Emplacement du mini-plan, en haut à droite. */
  readonly plan?: (etat: EtatVisiteClient) => ReactNode;
}) {
  const marche = useMemo<MarcheClient | null>(() => ouvrirMarcheClient(donnees), [donnees]);
  const [etat, setEtat] = useState<EtatVisiteClient | null>(marche && { place: marche.depart, direction: marche.depart.direction });
  const place = useRef<PlaceVisite | null>(marche?.depart ?? null);
  const hote = useRef<ReturnType<VuePlanche["ouvrirHoteVisite"]> | null>(null);
  const sens = useRef(0);
  const tourne = useRef(0);
  const montee = useRef<Montee | null>(null);
  const [enMontee, setEnMontee] = useState(false);
  const image = useRef(0);
  const doigt = useRef<{ id: number; x: number; y: number } | null>(null);
  const racine = useRef<HTMLDivElement | null>(null);
  const commencer = useRef<HTMLButtonElement | null>(null);

  const suivre = useCallback(() => {
    if (place.current && hote.current) setEtat({ place: place.current, direction: hote.current.direction() });
  }, []);

  useEffect(() => {
    if (!marche) return;
    const h = vue.ouvrirHoteVisite(zone, donnees.hauteurOeil);
    hote.current = h;
    h.placer({ sol: marche.depart.point, hauteurOeil: donnees.hauteurOeil, direction: marche.depart.direction });
    const cadrer = () => { vue.champDeVision = champDeVisite(zone.clientWidth, zone.clientHeight); };
    cadrer();
    const observateur = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(cadrer);
    observateur?.observe(zone);
    racine.current?.focus({ preventScroll: true });
    return () => {
      observateur?.disconnect();
      cancelAnimationFrame(image.current);
      image.current = 0;
      sens.current = tourne.current = 0;
      montee.current = null;
      hote.current = null;
      h.restaurer();
    };
  }, [marche, vue, zone, donnees.hauteurOeil]);

  useEffect(() => { if (aide) commencer.current?.focus({ preventScroll: true }); }, [aide]);

  const marcher = useCallback((metres: number) => {
    const h = hote.current;
    if (!marche || !h || !place.current) return;
    const d = h.direction(), l = Math.hypot(d.x, d.y);
    if (!l) return;
    const suite = marche.avancer(place.current, { x: (d.x / l) * metres, y: (d.y / l) * metres });
    if (!suite) return;
    place.current = suite;
    h.placer({ sol: suite.point, hauteurOeil: donnees.hauteurOeil, direction: d });
  }, [marche, donnees.hauteurOeil]);

  /** Suit le trajet jusqu'à l'étage voisin ; le regard se tourne vers la marche suivante sans à-coup. */
  const gravir = useCallback((m: Montee, metres: number) => {
    const h = hote.current;
    if (!h) return;
    let reste = metres, vers: Vec3 | null = null;
    while (m.rang < m.points.length) {
      const p = m.points[m.rang]!, d = { x: p.x - m.ici.x, y: p.y - m.ici.y, z: p.z - m.ici.z }, l = Math.hypot(d.x, d.y, d.z);
      if (Math.hypot(d.x, d.y) > 1e-6) vers = d;
      if (reste < l) {
        m.ici = { x: m.ici.x + (d.x * reste) / l, y: m.ici.y + (d.y * reste) / l, z: m.ici.z + (d.z * reste) / l };
        break;
      }
      reste -= l;
      m.ici = p;
      m.rang++;
    }
    let cible = vers;
    const avant = h.direction(), cap = Math.atan2(avant.y, avant.x);
    if (!vers && m.regard) cible = m.regard;
    let ecart = cible ? Math.atan2(cible.y, cible.x) - cap : 0;
    ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
    const a = cap + ecart * Math.min(1, metres * (vers ? 1.5 : 3));
    h.placer({ sol: m.ici, hauteurOeil: donnees.hauteurOeil, direction: { x: Math.cos(a), y: Math.sin(a), z: 0 } });
    if (m.rang < m.points.length) return;
    place.current = m.arrivee;
    // Arrivé, il se tourne vers l'espace libre avant de reprendre la main.
    if (!m.regard && marche) {
      const d = marche.degagement(m.arrivee);
      m.regard = d;
    }
    if (vers === null && m.regard) {
      const reste = Math.atan2(m.regard.y, m.regard.x) - a;
      if (Math.abs(Math.atan2(Math.sin(reste), Math.cos(reste))) > 0.02) return;
    } else if (m.regard) return;
    montee.current = null;
    setEnMontee(false);
  }, [marche, donnees.hauteurOeil]);

  const animer = useCallback(() => {
    if (image.current) return;
    let precedent: number | null = null;
    const suivante = (temps: number) => {
      const h = hote.current;
      if (!h || (!sens.current && !tourne.current && !montee.current)) { image.current = 0; suivre(); return; }
      // Une image très en retard (page mise de côté) ne fait pas traverser une pièce d'un coup.
      const dt = precedent === null ? 16 : Math.min(100, temps - precedent);
      precedent = temps;
      const metres = Math.hypot(h.deplacement(dt).x, h.deplacement(dt).y);
      if (montee.current) gravir(montee.current, metres);
      else {
        if (tourne.current) h.regarder(tourne.current * dt * REGARD_CLAVIER, 0);
        if (sens.current) marcher(sens.current * metres);
      }
      suivre();
      image.current = requestAnimationFrame(suivante);
    };
    image.current = requestAnimationFrame(suivante);
  }, [gravir, marcher, suivre]);

  const franchir = (id: number) => {
    const trajet = marche && place.current ? marche.franchir(place.current, id) : null;
    if (!trajet) return;
    sens.current = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      place.current = trajet.arrivee;
      hote.current?.placer({ sol: trajet.arrivee.point, hauteurOeil: donnees.hauteurOeil, direction: marche!.degagement(trajet.arrivee) });
      suivre();
      return;
    }
    montee.current = { ...trajet, rang: 1, ici: trajet.points[0]! };
    setEnMontee(true);
    animer();
  };

  // Un bouton qui disparaît sous le focus (aide fermée, escalier quitté) ne coupe pas le clavier.
  useEffect(() => {
    if (document.activeElement === document.body) racine.current?.focus({ preventScroll: true });
  });

  const maintenir = (s: 1 | -1) => ({
    disabled: enMontee,
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      sens.current = s;
      animer();
    },
    onLostPointerCapture: () => { sens.current = 0; },
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
    // Un lecteur d'écran active le bouton sans le maintenir : un pas à la fois.
    onClick: (e: { detail: number }) => { if (e.detail === 0) { marcher(s * PAS_SEUL); suivre(); } },
  });

  const escaliers = marche && etat && !enMontee ? marche.escaliers(etat.place) : [];
  const clavier = (e: KeyboardEvent, appuyee: boolean) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const pas = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0, regard = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const lettre = e.key.toLowerCase();
    if (pas) sens.current = appuyee ? pas : 0;
    else if (regard) tourne.current = appuyee ? regard : 0;
    else if (!appuyee || e.repeat) return;
    else if (e.key === "Escape") { if (aide) onAide(false); else onQuitter(); }
    else if (lettre === "h") onAide(!aide);
    else if (lettre === "m" || lettre === "d") {
      const cible = escaliers.find((x) => x.sens === (lettre === "m" ? "monter" : "descendre"));
      if (cible) franchir(cible.id);
    } else return;
    e.preventDefault();
    e.stopPropagation();
    if (pas || regard) animer();
  };

  if (!marche || !etat) return null;
  const local = marche.nomLocal(etat.place), niveau = marche.nomNiveau(etat.place);
  return (
    <div ref={racine} className="consultation-visite" role="group" aria-label={t("consultation.visite")} tabIndex={-1} data-consultation-visite={enMontee ? "escalier" : "libre"}
      onKeyDown={(e) => clavier(e, true)} onKeyUp={(e) => clavier(e, false)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) sens.current = tourne.current = 0; }}>
      <div className="consultation-visite-regard" aria-hidden="true" data-consultation-visite-regard
        onPointerDown={(e) => {
          if (e.button !== 0 || doigt.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          doigt.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (doigt.current?.id !== e.pointerId || montee.current) return;
          // L'image suit le doigt : la pousser vers la droite découvre ce qui est à gauche.
          hote.current?.regarder(doigt.current.x - e.clientX, e.clientY - doigt.current.y);
          doigt.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          suivre();
        }}
        onLostPointerCapture={(e) => { if (doigt.current?.id === e.pointerId) doigt.current = null; }} />
      <div className="consultation-visite-haut">
        <button type="button" onClick={onQuitter} aria-keyshortcuts="Escape" title={`${t("consultation.visite.quitter")} (${t("consultation.visite.touche.quitter")})`} data-consultation-visite-quitter>{picto("x")}{t("consultation.visite.quitter")}</button>
        <button type="button" className="est-rond" onClick={() => onAide(!aide)} aria-expanded={aide} aria-keyshortcuts="h" aria-label={t("consultation.visite.aide")} title={`${t("consultation.visite.aide")} (H)`} data-consultation-visite-aide>{picto("help")}</button>
        {plan && <div className="consultation-visite-plan">{plan(etat)}</div>}
      </div>
      {aide && (
        <div className="consultation-visite-bulle" role="region" aria-label={t("consultation.visite.aide")} data-consultation-visite-bulle>
          <p>{picto("arrows-horizontal")}<span>{t("consultation.visite.aide.regard")}</span></p>
          <p>{picto("arrow-up")}<span>{t("consultation.visite.aide.marche")}</span></p>
          <button ref={commencer} type="button" onClick={() => { onAide(false); racine.current?.focus({ preventScroll: true }); }}>{t("consultation.visite.commencer")}</button>
        </div>
      )}
      <div className="consultation-visite-bas">
        {!aide && escaliers.map((e) => (
          <button key={e.id} type="button" className="consultation-visite-etage" translate="no" onClick={() => franchir(e.id)} aria-keyshortcuts={e.sens === "monter" ? "m" : "d"} title={`${t(e.sens === "monter" ? "consultation.visite.monter" : "consultation.visite.descendre", { niveau: e.niveau })} (${e.sens === "monter" ? "M" : "D"})`} data-consultation-visite-escalier={e.sens}>
            {picto(e.sens === "monter" ? "stairs-up" : "stairs-down")}<span>{t(e.sens === "monter" ? "consultation.visite.monter" : "consultation.visite.descendre", { niveau: e.niveau })}</span>
          </button>
        ))}
        {(niveau || local) && <p className="consultation-visite-lieu" role="status" translate="no" data-consultation-visite-lieu>{[niveau, local].filter(Boolean).join(" / ")}</p>}
        <div className="consultation-visite-marche" role="toolbar" aria-label={t("consultation.visite")}>
          <button type="button" {...maintenir(-1)} aria-keyshortcuts="ArrowDown" title={`${t("planche.visite.reculer")} (${t("consultation.visite.touche.bas")})`} data-consultation-visite-reculer>{picto("arrow-down")}{t("planche.visite.reculer")}</button>
          <button type="button" className="est-principal" {...maintenir(1)} aria-keyshortcuts="ArrowUp" title={`${t("planche.visite.avancer")} (${t("consultation.visite.touche.haut")})`} data-consultation-visite-avancer>{picto("arrow-up")}{t("planche.visite.avancer")}</button>
        </div>
      </div>
    </div>
  );
}

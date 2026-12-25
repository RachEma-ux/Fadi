/**
 * Visite virtuelle du client, depuis son lien de consultation : il marche dans le dessin figé avec le doigt ou le clavier.
 * Sols, montées et noms viennent de la copie (`visiteClient`) ; rien n'est calculé depuis la géométrie, rien n'est écrit,
 * aucun serveur n'est appelé et aucune trace de la visite n'est gardée.
 */
import { donneesPlanClient, ouvrirMarcheClient, piecesDesPoints, type MarcheClient, type PlaceVisite, type PointClient, type TrajetClient, type Vec3, type VisiteClient as DonneesVisite } from "@parcours/sandbox-planche-model";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { MiniPlanVisite, type AccesPiece } from "../planche/mini-plan-visite";
import { PointsDansLaVue, TexteEtapeVisite } from "../planche/points-visite-ecran";
import type { VuePlanche } from "../planche/vue-planche";

const picto = (nom: string) => <Pictogramme picto={{ nom, source: "tabler", teinte: "camera" }} />;

/** Champ horizontal visé (degrés) : un téléphone tenu droit verrait sinon une fente ; borné pour ne pas déformer. */
const CHAMP_HORIZONTAL = 60, CHAMP_VERTICAL_MAX = 80;
export const champDeVisite = (largeur: number, hauteur: number): number =>
  Math.min(CHAMP_VERTICAL_MAX, (Math.atan((Math.tan((CHAMP_HORIZONTAL * Math.PI) / 360) * hauteur) / Math.max(1, largeur)) * 360) / Math.PI);

/** Sous cette largeur, la fiche d'un point monte du bas de l'écran et le plan reste visible. */
const TELEPHONE = "(max-width: 760px)";
/** Pas d'une activation sans maintien (lecteur d'écran), en mètres. */
const PAS_SEUL = 0.6;
/** Vitesse du regard au clavier, en pixels équivalents par milliseconde. */
const REGARD_CLAVIER = 0.4;

interface Montee extends TrajetClient {
  rang: number;
  ici: Vec3;
  regard?: Vec3;
}

interface EtatVisiteClient {
  /** Pendant un trajet : l'étage et le point où le visiteur se trouve à cet instant. */
  readonly place: PlaceVisite;
  readonly direction: Vec3;
}

export function VisiteClient({ donnees, points, vue, zone, aide, onAide, onQuitter }: {
  readonly donnees: DonneesVisite;
  /** Points que l'auteur montre, dans son ordre. */
  readonly points: readonly PointClient[];
  readonly vue: VuePlanche;
  readonly zone: HTMLElement;
  readonly aide: boolean;
  readonly onAide: (ouverte: boolean) => void;
  readonly onQuitter: () => void;
}) {
  const marche = useMemo<MarcheClient | null>(() => ouvrirMarcheClient(donnees), [donnees]);
  const plan = useMemo(() => donneesPlanClient(donnees), [donnees]);
  const [etat, setEtat] = useState<EtatVisiteClient | null>(marche && { place: marche.depart, direction: marche.depart.direction });
  const place = useRef<PlaceVisite | null>(marche?.depart ?? null);
  const hote = useRef<ReturnType<VuePlanche["ouvrirHoteVisite"]> | null>(null);
  const sens = useRef(0);
  const tourne = useRef(0);
  const montee = useRef<Montee | null>(null);
  const [enMontee, setEnMontee] = useState(false);
  const places = useMemo(() => { const pieces = piecesDesPoints(donnees, points); return points.map((point, rang) => ({ point, rang, ...pieces[rang]! })); }, [donnees, points]);
  const [ouvert, setOuvert] = useState<number | null>(null);
  /** Rang de l'étape de la visite guidée ; `null` : visite libre. */
  const [etape, setEtape] = useState<number | null>(null);
  const [enPause, setEnPause] = useState(false);
  const arrete = useRef(false);
  const mettreEnPause = (oui: boolean) => { arrete.current = oui; setEnPause(oui); };
  const image = useRef(0);
  const doigt = useRef<{ id: number; x: number; y: number } | null>(null);
  const racine = useRef<HTMLDivElement | null>(null);
  const commencer = useRef<HTMLButtonElement | null>(null);

  /** Où est le visiteur, même au milieu d'un trajet : l'étage le plus proche de ses pieds. */
  const ici = useCallback((): PlaceVisite | null => {
    const m = montee.current;
    if (!m) return place.current;
    const ecart = (rang: number) => Math.abs(donnees.sols[rang]!.altitude - m.ici.z);
    return { sol: donnees.sols.reduce((proche, _, rang) => (ecart(rang) < ecart(proche) ? rang : proche), 0), point: m.ici };
  }, [donnees]);
  const suivre = useCallback(() => {
    const p = ici();
    if (p && hote.current) setEtat({ place: p, direction: hote.current.direction() });
  }, [ici]);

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
      if (!h || (!sens.current && !tourne.current && (!montee.current || arrete.current))) { image.current = 0; suivre(); return; }
      // Une image très en retard (page mise de côté) ne fait pas traverser une pièce d'un coup.
      const dt = precedent === null ? 16 : Math.min(100, temps - precedent);
      precedent = temps;
      const metres = Math.hypot(h.deplacement(dt).x, h.deplacement(dt).y);
      if (montee.current && !arrete.current) gravir(montee.current, metres);
      else if (!montee.current) {
        if (tourne.current) h.regarder(tourne.current * dt * REGARD_CLAVIER, 0);
        if (sens.current) marcher(sens.current * metres);
      }
      suivre();
      image.current = requestAnimationFrame(suivante);
    };
    image.current = requestAnimationFrame(suivante);
  }, [gravir, marcher, suivre]);

  const arriver = (but: PlaceVisite, direction = marche!.degagement(but)) => {
    sens.current = 0;
    montee.current = null;
    setEnMontee(false);
    mettreEnPause(false);
    place.current = but;
    hote.current?.placer({ sol: but.point, hauteurOeil: donnees.hauteurOeil, direction });
    suivre();
  };
  const parcourir = (trajet: TrajetClient | null) => {
    if (!trajet) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return arriver(trajet.arrivee);
    sens.current = 0;
    montee.current = { ...trajet, rang: 1, ici: trajet.points[0]! };
    setEnMontee(true);
    mettreEnPause(false);
    animer();
  };
  const franchir = (id: number) => parcourir(marche && place.current && marche.franchir(place.current, id));

  /** Trajet vers une pièce choisie ; sur les marches, celui en cours s'achève d'abord. */
  const trajetVers = (but: PlaceVisite): TrajetClient | null => {
    const depuis = ici(), m = montee.current;
    if (!marche || !depuis) return null;
    if (!m || marche.avancer(depuis, { x: 0, y: 0 })) return marche.rejoindre(depuis, but);
    const suite = marche.rejoindre(m.arrivee, but);
    return suite && { points: [m.ici, ...m.points.slice(m.rang), ...suite.points.slice(1)], arrivee: but };
  };
  const entrer = (local: string): PlaceVisite | null => {
    const l = plan.locaux.find((x) => x.id === local);
    return l && marche ? marche.entrer(Number(local), l.centre) : null;
  };
  // Le plan redemande les accès à chaque image : un calcul par pièce et par position.
  const accesConnus = useRef<{ cle: string; acces: AccesPiece } | null>(null);
  const acces = (local: string): AccesPiece => {
    const p = ici(), cle = [local, p?.sol, p?.point.x, p?.point.y, p?.point.z].join(" ");
    if (accesConnus.current?.cle !== cle) {
      const but = entrer(local), refus = t("planche.visite.motif.destination");
      accesConnus.current = { cle, acces: { aPied: (but !== null && trajetVers(but) !== null) || refus, direct: but !== null || refus } };
    }
    return accesConnus.current.acces;
  };

  const regarderVers = (direction: Vec3) => {
    const p = ici();
    if (!p) return;
    hote.current?.placer({ sol: p.point, hauteurOeil: donnees.hauteurOeil, direction });
    suivre();
  };
  const etapes = marche ? places.flatMap((p) => {
    const but = p.point.nature === "etape" && p.local !== null ? marche.entrer(p.local, p.point.position) : null;
    return but ? [{ ...p, but }] : [];
  }) : [];
  const ouvrirEtape = (n: number) => {
    const e = etapes[n], p = ici();
    if (!e || !p || !marche) return;
    onAide(false);
    setOuvert(null);
    setEtape(n);
    // Déjà dans la pièce : on y reste, là où l'on est.
    if (!montee.current && marche.local(p) === e.local) return;
    const trajet = trajetVers(e.but);
    if (trajet) parcourir(trajet);
    else arriver(e.but);
  };
  const terminerEtapes = () => {
    setEtape(null);
    if (!arrete.current) return;
    mettreEnPause(false);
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
    else if (e.key === "Escape") { if (aide) onAide(false); else if (etape !== null) terminerEtapes(); else onQuitter(); }
    else if (lettre === "h") onAide(!aide);
    else if (lettre === "g" && etapes.length) { if (etape === null) ouvrirEtape(0); else terminerEtapes(); }
    else if (lettre === "m" || lettre === "d") {
      const cible = escaliers.find((x) => x.sens === (lettre === "m" ? "monter" : "descendre"));
      if (cible) franchir(cible.id);
    } else return;
    e.preventDefault();
    e.stopPropagation();
    if (pas || regard) animer();
  };

  if (!marche || !etat) return null;
  const rang = marche.local(etat.place), local = marche.nomLocal(etat.place), niveau = marche.nomNiveau(etat.place);
  const telephone = window.matchMedia(TELEPHONE).matches;
  const pointsIci = places.filter((p) => p.sol === etat.place.sol && p.local === rang);
  const ficheOuverte = etape === null && pointsIci.some((p) => p.rang === ouvert);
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
        {etapes.length > 0 && <button type="button" className="est-rond" onClick={() => (etape === null ? ouvrirEtape(0) : terminerEtapes())} aria-pressed={etape !== null} aria-keyshortcuts="g" aria-label={t("planche.visite.points.guidee")} title={t("planche.visite.points.guidee")} data-consultation-visite-etapes>{picto("route")}</button>}
      </div>
      {!aide && !enMontee && etape === null && hote.current && (
        <PointsDansLaVue points={pointsIci} oeil={{ ...etat.place.point, z: etat.place.point.z + donnees.hauteurOeil }} regard={hote.current} zone={{ largeur: zone.clientWidth, hauteur: zone.clientHeight }} telephone={telephone} ton="clair" ouvert={ouvert} onOuvrir={setOuvert} onRegarder={regarderVers} />
      )}
      {etape !== null && etapes[etape] && (
        <TexteEtapeVisite point={etapes[etape].point} numero={etape + 1} total={etapes.length} ton="clair" enPause={enMontee ? enPause : null} onAller={(sens) => ouvrirEtape(etape + sens)} onTerminer={terminerEtapes}
          onPause={() => { mettreEnPause(!enPause); if (enPause) animer(); }} />
      )}
      {!ficheOuverte && <MiniPlanVisite donnees={plan} visiteur={{ ...etat.place.point, niveau: donnees.sols[etat.place.sol]!.niveau, direction: etat.direction }} local={rang === null ? null : String(rang)} acces={acces}
        onOuvrir={terminerEtapes}
        onAller={(local, moyen) => {
          const but = entrer(local);
          if (!but) return;
          onAide(false);
          if (moyen === "direct") arriver(but);
          else parcourir(trajetVers(but));
        }} />}
      {aide && (
        <div className="consultation-visite-bulle" role="region" aria-label={t("consultation.visite.aide")} data-consultation-visite-bulle>
          <p>{picto("arrows-horizontal")}<span>{t("consultation.visite.aide.regard")}</span></p>
          <p>{picto("arrow-up")}<span>{t("consultation.visite.aide.marche")}</span></p>
          <button ref={commencer} type="button" onClick={() => { onAide(false); racine.current?.focus({ preventScroll: true }); }}>{t("consultation.visite.commencer")}</button>
        </div>
      )}
      {etape === null && !(telephone && ficheOuverte) && <div className="consultation-visite-bas">
        {enMontee && <button type="button" className="consultation-visite-etage" onClick={() => { if (montee.current) arriver(montee.current.arrivee); }} data-consultation-visite-arriver>{picto("map-pin")}{t("planche.visite.plan.direct")}</button>}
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
      </div>}
    </div>
  );
}

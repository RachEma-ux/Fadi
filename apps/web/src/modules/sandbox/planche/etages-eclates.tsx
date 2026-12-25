/**
 * Étages éclatés (n° 19 complété, demande du 22 décembre 2026) : une pastille par étage, deux poignées sur l'étage pris,
 * une poignée d'écart, et le bandeau qui rassemble tout. Affichage seulement : l'état vit dans la vue ouverte (ni dans la
 * Planche, ni dans une scène) avec son propre « Annuler ». Un glisser déplace des maillages déjà construits ; le modèle
 * d'affichage n'est refait qu'au relâcher.
 */
import { type AnalyseEtages, type EtatEtagesEclates, GROUPE_TRAVERSANTS, type ModeTraversants, type Pictogramme as PictogrammeSandbox, type Vec3, decalagesEtages, groupeDeLaCote, texteAltitude } from "@parcours/sandbox-planche-model";
import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import type { VuePlanche } from "./vue-planche";

const SEPARATEUR = LANGUE_INTERFACE === "en" ? "." : ",";
const NUL: Vec3 = { x: 0, y: 0, z: 0 };
/** Aimant de la place d'origine (px). */
const AIMANT_PX = 12;
/** Pas des flèches du clavier sur une poignée (px) : la valeur en mètres suit l'échelle de la vue. */
const PAS_CLAVIER_PX = 12;

/** Vue éclatée en cours : réglage, étage pris, historique propre à la vue et avis d'une ligne. */
export interface VueEclatee {
  readonly passe: readonly EtatEtagesEclates[];
  readonly present: EtatEtagesEclates;
  readonly futur: readonly EtatEtagesEclates[];
  readonly pris: string | null;
  readonly avis: "refus" | "refus.saisie" | "image" | "rien-annuler" | null;
}

export const ouvrirVueEclatee = (ecart: number): VueEclatee => ({ passe: [], present: { ecart, deplacements: {}, traversants: "avec" }, futur: [], pris: null, avis: null });
/** Nouveau réglage : un pas de l'historique de la vue ; rien si rien ne change. */
export const reglerVueEclatee = (v: VueEclatee, present: EtatEtagesEclates): VueEclatee =>
  JSON.stringify(present) === JSON.stringify(v.present) ? { ...v, avis: null } : { ...v, passe: [...v.passe, v.present], present, futur: [], avis: null, pris: v.pris === GROUPE_TRAVERSANTS && present.traversants !== "a-part" ? null : v.pris };
export const annulerVueEclatee = (v: VueEclatee): VueEclatee => {
  const avant = v.passe[v.passe.length - 1];
  return avant ? { ...v, passe: v.passe.slice(0, -1), present: avant, futur: [v.present, ...v.futur], avis: null, pris: v.pris === GROUPE_TRAVERSANTS && avant.traversants !== "a-part" ? null : v.pris } : { ...v, avis: "rien-annuler" };
};
export const retablirVueEclatee = (v: VueEclatee): VueEclatee => {
  const apres = v.futur[0];
  return apres ? { ...v, passe: [...v.passe, v.present], present: apres, futur: v.futur.slice(1), avis: null, pris: v.pris === GROUPE_TRAVERSANTS && apres.traversants !== "a-part" ? null : v.pris } : v;
};
/** Déplacement d'un étage ; un déplacement nul rend l'étage à sa place. */
export function deplacerEtage(e: EtatEtagesEclates, groupe: string, d: Vec3): EtatEtagesEclates {
  const { [groupe]: _avant, ...autres } = e.deplacements;
  const arrondi = { x: cm(d.x), y: cm(d.y), z: cm(d.z) };
  return { ...e, deplacements: arrondi.x || arrondi.y || arrondi.z ? { ...autres, [groupe]: arrondi } : autres };
}
/** Raison qui empêche d'éclater, ou `null`. */
export const raisonNonEvaluee = (a: AnalyseEtages, niveaux: number, ecart: number | null): "niveaux" | "objets" | "hauteur" | null =>
  niveaux === 0 ? "niveaux" : a.etages.length === 0 ? "objets" : ecart === null ? "hauteur" : null;

const cm = (v: number): number => Math.round(v * 100) / 100 || 0;
const nombre = (v: number): string => v.toFixed(2).replace(".", SEPARATEUR);
const signe = (v: number): string => (Math.abs(v) < 0.005 ? "0" : `${v > 0 ? "+" : "−"}${nombre(Math.abs(v))}`);
const deCote = (d: Vec3): number => Math.hypot(d.x, d.y);
const deplaces = (e: EtatEtagesEclates): string[] => Object.keys(e.deplacements);

/** Groupes montrés par une pastille, du plus haut au plus bas ; les ouvrages mis à part viennent en tête. */
function groupesDe(a: AnalyseEtages, e: EtatEtagesEclates): { readonly id: string; readonly nom: string; readonly altitude: number | null }[] {
  return [
    ...(e.traversants === "a-part" && a.traversants.size ? [{ id: GROUPE_TRAVERSANTS, nom: t("planche.etages-eclates.ouvrages.court"), altitude: null }] : []),
    ...[...a.etages].reverse(),
  ];
}
const nomDe = (a: AnalyseEtages, id: string): string => (id === GROUPE_TRAVERSANTS ? t("planche.etages-eclates.ouvrages.court") : a.etages.find((e) => e.id === id)?.nom ?? id);

/** Phrase accordée au nombre : la clé du singulier porte « .un ». */
const accord = <C extends string>(cle: C, n: number): C | `${C}.un` => (n === 1 ? `${cle}.un` : cle);

type Glisser = { readonly axe: "plat" | "hauteur"; readonly groupe: string; readonly point: Vec3; readonly de: { x: number; y: number }; readonly base: Vec3 } | { readonly axe: "ecart"; readonly de: { x: number; y: number }; readonly base: number; readonly pas: number };

/**
 * Pastilles, traits de rappel et poignées, posés sur la vue 3D. Les positions sont écrites directement dans le style à
 * chaque rendu de la vue (`ecouterRendu`) : React ne redessine que lorsque l'état change.
 */
export function SurcoucheEtages({ vue, analyse, etat, pris, marges, onPrendre, onRegler }: {
  vue: RefObject<VuePlanche | null>;
  analyse: AnalyseEtages;
  etat: EtatEtagesEclates;
  pris: string | null;
  /** Bords libres de la vue (px) : outils, menu, bandeau et colonne. */
  marges: () => { readonly gauche: number; readonly droite: number; readonly haut: number; readonly bas: number };
  onPrendre: (groupe: string | null) => void;
  onRegler: (e: EtatEtagesEclates) => void;
}) {
  const racine = useRef<HTMLDivElement | null>(null);
  const glisser = useRef<Glisser | null>(null);
  const [apercu, setApercu] = useState<EtatEtagesEclates | null>(null);
  const montre = apercu ?? etat;
  const groupes = groupesDe(analyse, etat);
  const place = useRef<() => void>(() => undefined);
  place.current = () => {
    const el = racine.current;
    const v = vue.current;
    if (!el || !v) return;
    const { clientWidth: L, clientHeight: H } = el;
    const m = marges();
    const [gauche, haut, droite] = [m.gauche + 8, m.haut + 8, m.droite + 8];
    const bandeau = el.parentElement?.querySelector<HTMLElement>("[data-planche-etages-bandeau]");
    const bas = bandeau ? Math.max(0, el.getBoundingClientRect().bottom - bandeau.getBoundingClientRect().top + 8) : m.bas + 8;
    const boite = (sel: string) => el.querySelector<HTMLElement>(sel);
    // Pastilles : à la hauteur de leur étage, dans l'ordre, sans chevauchement, entre les bords libres.
    const lignes = groupes.map((g) => {
      const p = boite(`[data-etage-pastille="${CSS.escape(g.id)}"]`);
      const r = v.reperesEtage(g.id);
      const coins = (r?.coins ?? []).flatMap((c) => { const e = v.versEcran(c); return e ? [e] : []; });
      const ancre = coins.length ? coins.reduce((a, b) => (b.x < a.x ? b : a)) : null;
      return { g, p, ancre, h: p?.offsetHeight ?? 0, l: p?.offsetWidth ?? 0 };
    });
    const ecart = boite("[data-etages-ecart]");
    const debut = haut + (ecart ? ecart.offsetHeight + 14 : 0);
    const total = lignes.reduce((s, x) => s + x.h + 6, 0);
    let y = debut;
    const tops = lignes.map((x) => {
      const voulu = x.ancre ? x.ancre.y - x.h / 2 : y;
      const top = Math.max(y, voulu);
      y = top + x.h + 6;
      return top;
    });
    let plafond = Math.max(debut + total, H - bas);
    for (let i = lignes.length - 1; i >= 0; i--) {
      tops[i] = Math.min(tops[i]!, plafond - lignes[i]!.h - 6);
      plafond = tops[i]!;
    }
    for (const [i, x] of lignes.entries()) {
      if (!x.p) continue;
      x.p.style.transform = `translate(${gauche}px, ${tops[i]}px)`;
      const trait = el.querySelector<SVGLineElement>(`[data-etage-trait="${CSS.escape(x.g.id)}"]`);
      const point = el.querySelector<SVGCircleElement>(`[data-etage-ancre="${CSS.escape(x.g.id)}"]`);
      const vu = x.ancre !== null && x.ancre.x > gauche + x.l + 4;
      for (const s of [trait, point]) if (s) s.style.display = vu ? "" : "none";
      if (!vu || !x.ancre) continue;
      trait?.setAttribute("x1", String(gauche + x.l));
      trait?.setAttribute("y1", String(tops[i]! + x.h / 2));
      trait?.setAttribute("x2", String(x.ancre.x));
      trait?.setAttribute("y2", String(x.ancre.y));
      point?.setAttribute("cx", String(x.ancre.x));
      point?.setAttribute("cy", String(x.ancre.y));
    }
    if (ecart) ecart.style.transform = `translate(${gauche}px, ${Math.max(haut, (tops[0] ?? haut) - ecart.offsetHeight - 14)}px)`;
    // Poignées de l'étage pris : au centre de l'étage, ramenées dans la partie libre de la vue.
    const poignees = boite("[data-etage-poignees]");
    const c = pris ? v.reperesEtage(pris) : null;
    const e = c && v.versEcran(c.centre);
    if (poignees) {
      poignees.style.visibility = e ? "visible" : "hidden";
      if (e) {
        const x = Math.min(L - droite - 34, Math.max(gauche + 130, e.x));
        let yy = Math.max(haut + 88, Math.min(H - bas - 80, e.y));
        // Les deux ronds (rayon 24, le second 64 px plus haut) passent sous la triade d'orientation, jamais dessus.
        const t = v.boiteTriade();
        if (t && x + 28 > t.x && x - 28 < t.x + t.taille && yy + 28 > t.y && yy - 92 < t.y + t.taille) yy = t.y + t.taille + 92;
        poignees.style.transform = `translate(${x}px, ${yy}px)`;
        poignees.dataset["bord"] = x > L - droite - 150 ? "droite" : "centre";
      }
    }
  };
  useLayoutEffect(() => {
    place.current();
  });
  useEffect(() => {
    const v = vue.current;
    v?.ecouterRendu(() => place.current());
    return () => v?.ecouterRendu(null);
  }, [vue]);

  const ecran = (e: PointerEvent): { x: number; y: number } => {
    const r = racine.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** Montre un réglage provisoire : seuls les groupes déjà dessinés bougent. */
  const montrer = (e: EtatEtagesEclates): void => {
    const [avant, apres] = [decalagesEtages(analyse, etat), decalagesEtages(analyse, e)];
    vue.current?.glisserEtages(new Map([...apres].map(([g, d]) => { const o = avant.get(g) ?? NUL; return [g, { x: d.x - o.x, y: d.y - o.y, z: d.z - o.z }]; })));
    setApercu(e);
  };
  const finir = (garder: boolean): void => {
    if (!glisser.current) return;
    glisser.current = null;
    const e = apercu;
    setApercu(null);
    if (garder && e) onRegler(e);
    else vue.current?.glisserEtages(new Map());
  };
  /** Déplacement voulu, aimanté à la place d'origine dans la direction tenue. */
  const viser = (g: Extract<Glisser, { groupe: string }>, d: Vec3): EtatEtagesEclates => {
    const but = { x: g.base.x + d.x, y: g.base.y + d.y, z: g.base.z + d.z };
    const aimant = AIMANT_PX * (vue.current?.echelleEn(g.point) ?? 0);
    if (g.axe === "plat" && deCote(but) < aimant) return deplacerEtage(etat, g.groupe, { ...NUL, z: but.z });
    if (g.axe === "hauteur" && Math.abs(but.z) < aimant) return deplacerEtage(etat, g.groupe, { ...but, z: 0 });
    return deplacerEtage(etat, g.groupe, but);
  };
  const prendre = (e: PointerEvent, axe: "plat" | "hauteur"): void => {
    const r = pris && vue.current?.reperesEtage(pris);
    if (e.button !== 0 || !pris || !r) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    glisser.current = { axe, groupe: pris, point: r.centre, de: ecran(e), base: etat.deplacements[pris] ?? NUL };
  };
  const bouger = (e: PointerEvent): void => {
    const g = glisser.current;
    const v = vue.current;
    if (!g || !v) return;
    const a = ecran(e);
    if (g.axe === "ecart") montrer({ ...etat, ecart: Math.max(0, cm(g.base + (g.de.y - a.y) * g.pas)) });
    else montrer(viser(g, v.deplacementTenu(g.axe, g.point, g.de, a)));
  };
  const suivi = { onPointerMove: bouger, onPointerUp: () => finir(true), onPointerCancel: () => finir(false), onLostPointerCapture: () => finir(true) };
  /** Flèches : la poignée se déplace de quelques pixels, comme au doigt. */
  const clavier = (e: KeyboardEvent, axe: "plat" | "hauteur"): void => {
    const pas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const v = vue.current;
    const r = pris && v?.reperesEtage(pris);
    if (!pas || !v || !r || !pris) return;
    e.preventDefault();
    e.stopPropagation();
    const de = v.versEcran(r.centre);
    if (!de) return;
    const d = v.deplacementTenu(axe, r.centre, de, { x: de.x + pas[0]! * PAS_CLAVIER_PX, y: de.y + pas[1]! * PAS_CLAVIER_PX });
    const b = etat.deplacements[pris] ?? NUL;
    onRegler(deplacerEtage(etat, pris, { x: b.x + d.x, y: b.y + d.y, z: b.z + d.z }));
  };
  const d = pris ? montre.deplacements[pris] ?? NUL : NUL;
  return (
    <div ref={racine} className="planche-etages-surcouche" data-planche-etages-eclates={pris ?? ""} onPointerDown={(e) => e.stopPropagation()}>
      <svg aria-hidden="true">
        {groupes.map((g) => (
          <g key={g.id} className={g.id === pris ? "est-pris" : undefined}>
            <line data-etage-trait={g.id} />
            <circle r="3" data-etage-ancre={g.id} />
          </g>
        ))}
      </svg>
      {analyse.etages.length > 1 && (
        <button
          type="button"
          className="planche-etages-ecart"
          aria-label={`${t("planche.etages-eclates.ecart.long")} ${nombre(montre.ecart)} m`}
          title={t("planche.etages-eclates.ecart.long")}
          onPointerDown={(e) => {
            if (e.button !== 0 || !vue.current) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            const r = vue.current.reperesEtage(analyse.etages[analyse.etages.length - 1]!.id);
            // L'étage du haut suit le doigt : l'écart change d'autant, divisé par le nombre d'intervalles.
            glisser.current = { axe: "ecart", de: ecran(e), base: etat.ecart, pas: (r ? vue.current.echelleEn(r.centre) : 0.01) / (analyse.etages.length - 1) };
          }}
          {...suivi}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            e.stopPropagation();
            onRegler({ ...etat, ecart: Math.max(0, cm(etat.ecart + (e.key === "ArrowUp" ? 0.1 : -0.1))) });
          }}
          data-etages-ecart={montre.ecart}
        >
          <IconeSandbox nom="etageEnHauteur" />
          <span>{t("planche.etages-eclates.ecart")}<b>{nombre(montre.ecart)} m</b></span>
        </button>
      )}
      {groupes.map((g) => (
        <button key={g.id} type="button" className={`planche-etages-pastille${g.id === pris ? " est-pris" : ""}`} aria-pressed={g.id === pris} title={t("planche.etages-eclates.prendre", { etage: g.nom })} onClick={() => onPrendre(g.id === pris ? null : g.id)} data-etage-pastille={g.id}>
          <IconeSandbox nom="poignee" />
          <span><b translate="no">{g.nom}</b>{g.altitude === null ? String(analyse.traversants.size) : texteAltitude(g.altitude, SEPARATEUR)}</span>
        </button>
      ))}
      {pris && (
        <div className="planche-etages-poignees" data-etage-poignees>
          <button type="button" aria-label={t("planche.etages-eclates.en-hauteur", { etage: nomDe(analyse, pris) })} title={t("planche.etages-eclates.en-hauteur", { etage: nomDe(analyse, pris) })} onPointerDown={(e) => prendre(e, "hauteur")} {...suivi} onKeyDown={(e) => clavier(e, "hauteur")} data-etage-poignee="hauteur">
            <IconeSandbox nom="etageEnHauteur" />
          </button>
          <button type="button" aria-label={t("planche.etages-eclates.a-plat", { etage: nomDe(analyse, pris) })} title={t("planche.etages-eclates.a-plat", { etage: nomDe(analyse, pris) })} onPointerDown={(e) => prendre(e, "plat")} {...suivi} onKeyDown={(e) => clavier(e, "plat")} data-etage-poignee="plat">
            <IconeSandbox nom="etageAPlat" />
          </button>
          {(deCote(d) > 0 || d.z !== 0) && (
            <output data-etage-valeurs={`${d.x};${d.y};${d.z}`}>
              {deCote(d) > 0 && <span>{t("planche.etages-eclates.valeurs", { cote: nombre(deCote(d)) })}</span>}
              {d.z !== 0 && <span>{t("planche.etages-eclates.valeurs.hauteur", { hauteur: signe(d.z) })}</span>}
            </output>
          )}
        </div>
      )}
    </div>
  );
}

/** Bandeau de la vue éclatée : résumé d'une ligne, Annuler, Rassembler ; déplié, écart, étages et ouvrages traversants. */
/** Hauteur du bandeau sur la vue : au téléphone, la pastille du profil de rendu se pose au-dessus. */
function useHauteurBandeau(bandeau: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = bandeau.current;
    const cadre = el?.closest<HTMLElement>(".planche-vue-cadre");
    if (!el || !cadre) return;
    const mesurer = () => cadre.style.setProperty("--etages-bandeau-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    mesurer();
    const Observateur = (el.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
    const o = Observateur ? new Observateur(mesurer) : null;
    o?.observe(el);
    return () => {
      o?.disconnect();
      cadre.style.removeProperty("--etages-bandeau-h");
    };
  }, [bandeau]);
}

export function BandeauEtages({ vue, analyse, eclatee, onRegler, onPrendre, onAnnuler, onRassembler }: {
  vue: RefObject<VuePlanche | null>;
  analyse: AnalyseEtages;
  eclatee: VueEclatee;
  onRegler: (e: EtatEtagesEclates) => void;
  onPrendre: (groupe: string | null) => void;
  onAnnuler: () => void;
  onRassembler: () => void;
}) {
  const { present: e, pris, avis } = eclatee;
  const [ouvert, setOuvert] = useState(false);
  const [section, setSection] = useState<"etages" | "ouvrages" | null>(null);
  const [curseur, setCurseur] = useState<number | null>(null);
  const bouges = deplaces(e);
  const etagesBouges = bouges.filter((g) => g !== GROUPE_TRAVERSANTS).length;
  const resume = avis
    ? t(`planche.etages-eclates.${avis}`)
    : bouges.length > 1
      ? t("planche.etages-eclates.resume.deplaces", { nombre: String(bouges.length) })
      : bouges.length === 1
        ? t("planche.etages-eclates.resume.deplace", { etage: nomDe(analyse, bouges[0]!) })
        : pris
          ? t("planche.etages-eclates.resume.pris", { etage: nomDe(analyse, pris) })
          : t("planche.etages-eclates.resume", { etages: String(analyse.etages.length), ecart: nombre(e.ecart) });
  const entre = [...analyse.cotes.keys()].filter((c) => groupeDeLaCote(analyse, e, c) === "entre").length;
  // Course du curseur : jusqu'à trois fois la hauteur d'étage déclarée, ou l'écart courant s'il est plus grand.
  const maximum = Math.max(3 * (analyse.ecartInitial ?? e.ecart), e.ecart, 0.1);
  const poserCurseur = () => {
    if (curseur !== null) onRegler({ ...e, ecart: curseur });
    setCurseur(null);
  };
  const glisserEcart = (ecart: number) => {
    setCurseur(ecart);
    const [avant, apres] = [decalagesEtages(analyse, e), decalagesEtages(analyse, { ...e, ecart })];
    vue.current?.glisserEtages(new Map([...apres].map(([g, d]) => { const o = avant.get(g) ?? NUL; return [g, { x: d.x - o.x, y: d.y - o.y, z: d.z - o.z }]; })));
  };
  const bandeau = useRef<HTMLElement>(null);
  useHauteurBandeau(bandeau);
  return (
    <section ref={bandeau} className={`planche-etages-bandeau${avis === "refus" || avis === "image" ? " a-avis" : ""}`} aria-label={t("planche.etages-eclates.titre")} onPointerDown={(x) => x.stopPropagation()} data-planche-etages-bandeau>
      {ouvert && (
        <div className="planche-etages-details" data-etages-details>
          <label className="planche-etages-curseur">
            <span>{t("planche.etages-eclates.ecart.long")}</span>
            <input type="range" min={0} max={cm(maximum)} step={0.1} value={curseur ?? e.ecart} onChange={(x) => glisserEcart(Number(x.target.value))} onPointerUp={poserCurseur} onKeyUp={poserCurseur} onBlur={poserCurseur} data-etages-curseur />
            <b>{nombre(curseur ?? e.ecart)} m</b>
          </label>
          <button type="button" className="planche-etages-section" aria-expanded={section === "etages"} onClick={() => setSection(section === "etages" ? null : "etages")} data-etages-section="etages">
            <IconeSandbox nom={section === "etages" ? "menu" : "sousMenu"} />
            <b>{t("planche.etages-eclates.etages")}</b>
            <span>{etagesBouges > 0 ? t(accord("planche.etages-eclates.etages.resume", etagesBouges), { etages: String(analyse.etages.length), nombre: String(etagesBouges) }) : String(analyse.etages.length)}</span>
          </button>
          {section === "etages" && (
            <table>
              <thead><tr><th>{t("planche.etages-eclates.colonne.etage")}</th><th>{t("planche.etages-eclates.colonne.cote")}</th><th>{t("planche.etages-eclates.colonne.hauteur")}</th><th><span className="sr-only">{t("planche.etages-eclates.rassembler")}</span></th></tr></thead>
              <tbody>
                {groupesDe(analyse, e).map((g) => {
                  const d = e.deplacements[g.id];
                  return (
                    <tr key={g.id} className={g.id === pris ? "est-pris" : undefined} data-etage-ligne={g.id}>
                      <th scope="row"><button type="button" onClick={() => onPrendre(g.id)} translate="no">{g.nom}</button></th>
                      <td>{d && deCote(d) > 0 ? `${nombre(deCote(d))} m` : "0"}</td>
                      <td>{d && d.z !== 0 ? `${signe(d.z)} m` : "0"}</td>
                      <td>{d && <button type="button" onClick={() => onRegler(deplacerEtage(e, g.id, NUL))} title={t("planche.etages-eclates.remettre", { etage: g.nom })} aria-label={t("planche.etages-eclates.remettre", { etage: g.nom })} data-etage-remettre={g.id}><IconeSandbox nom="etageRemettre" /></button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {analyse.traversants.size > 0 && (
            <>
              <button type="button" className="planche-etages-section" aria-expanded={section === "ouvrages"} onClick={() => setSection(section === "ouvrages" ? null : "ouvrages")} data-etages-section="ouvrages">
                <IconeSandbox nom={section === "ouvrages" ? "menu" : "sousMenu"} />
                <b>{t("planche.etages-eclates.ouvrages")}</b>
                <span>{t(`planche.etages-eclates.ouvrages.resume.${e.traversants}`, { nombre: String(analyse.traversants.size) })}</span>
              </button>
              {section === "ouvrages" && (
                <div className="planche-etages-modes" role="radiogroup" aria-label={t("planche.etages-eclates.ouvrages")}>
                  {(["avec", "a-part", "masques"] as const satisfies readonly ModeTraversants[]).map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={e.traversants === m} onClick={() => onRegler({ ...e, traversants: m })} data-etages-ouvrages={m}>{t(`planche.etages-eclates.ouvrages.${m}`)}</button>
                  ))}
                </div>
              )}
            </>
          )}
          {entre > 0 && <p data-etages-cotes={entre}>{t(accord("planche.etages-eclates.cotes", entre), { nombre: String(entre) })}</p>}
          {analyse.sansEtage > 0 && <p data-etages-sans-etage={analyse.sansEtage}>{t(accord("planche.etages-eclates.sans-etage", analyse.sansEtage), { nombre: String(analyse.sansEtage) })}</p>}
        </div>
      )}
      <div className="planche-etages-barre">
        <IconeSandbox nom="etages" />
        <p role="status"><b>{t("planche.etages-eclates.titre")}</b><span data-etages-resume={avis ?? ""}>{resume}</span></p>
        <button type="button" onClick={onAnnuler} disabled={eclatee.passe.length === 0} title={t("planche.etages-eclates.annuler")} aria-label={t("planche.etages-eclates.annuler")} data-etages-annuler><IconeSandbox nom="retirerPoint" /></button>
        <button type="button" className="est-principal" onClick={onRassembler} title={t("planche.etages-eclates.rassembler.aide")} data-etages-rassembler><IconeSandbox nom="rassembler" />{t("planche.etages-eclates.rassembler")}</button>
        <button type="button" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)} title={t(ouvert ? "planche.etages-eclates.replier" : "planche.etages-eclates.deplier")} aria-label={t(ouvert ? "planche.etages-eclates.replier" : "planche.etages-eclates.deplier")} data-etages-deplier><IconeSandbox nom={ouvert ? "menu" : "ouvrirHaut"} /></button>
      </div>
    </section>
  );
}

/** Aucun étage à écarter : « non évalué », avec le chemin vers le panneau Niveaux. */
export function EtagesNonEvalues({ raison, onNiveaux, onFermer }: { raison: "niveaux" | "objets" | "hauteur"; onNiveaux: () => void; onFermer: () => void }) {
  const bandeau = useRef<HTMLElement>(null);
  useHauteurBandeau(bandeau);
  return (
    <section ref={bandeau} className="planche-etages-bandeau" aria-label={t("planche.etages-eclates.titre")} onPointerDown={(x) => x.stopPropagation()} data-planche-etages-non-evalues={raison}>
      <div className="planche-etages-barre">
        <IconeSandbox nom="etages" />
        <p role="status"><b>{t("planche.etages-eclates.non-evalue")}</b><span>{t(`planche.etages-eclates.non-evalue.${raison}`)}</span></p>
        <button type="button" className="est-principal" onClick={onNiveaux} data-etages-niveaux>{t("planche.etages-eclates.niveaux")}</button>
        <button type="button" onClick={onFermer} title={t("planche.etages-eclates.fermer")} aria-label={t("planche.etages-eclates.fermer")} data-etages-fermer><IconeSandbox nom="fermer" /></button>
      </div>
    </section>
  );
}

/**
 * Bouton « Vues » de la colonne du téléphone, où le bandeau n'a pas de menus : même contenu que le menu « Vues » de
 * l'ordinateur. La liste est posée hors de la colonne, qui défile.
 */
export function MenuVuesTelephone({ ancre, entree, picto, active, onChoisir, onFermer }: { ancre: HTMLElement; entree: string; picto: PictogrammeSandbox; active: boolean; onChoisir: () => void; onFermer: () => void }) {
  const liste = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    liste.current?.querySelector<HTMLElement>("button")?.focus();
    const doc = ancre.ownerDocument;
    const dehors = (e: globalThis.PointerEvent) => {
      if (!liste.current?.contains(e.target as Node) && !ancre.contains(e.target as Node)) onFermer();
    };
    doc.addEventListener("pointerdown", dehors, true);
    return () => doc.removeEventListener("pointerdown", dehors, true);
  }, [ancre, onFermer]);
  useLayoutEffect(() => {
    const parent = liste.current?.offsetParent?.getBoundingClientRect();
    const r = ancre.getBoundingClientRect();
    if (!parent || !liste.current) return;
    liste.current.style.top = `${r.top - parent.top}px`;
    liste.current.style.right = `${parent.right - r.left + 8}px`;
  }, [ancre]);
  return (
    <div
      ref={liste}
      className="planche-vues-telephone"
      role="menu"
      aria-label={t("planche.menus.vues")}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onFermer();
        ancre.focus();
      }}
      data-planche-vues-liste
    >
      <button type="button" role="menuitemcheckbox" aria-checked={active} onClick={onChoisir} data-planche-vues-entree="eclater-axonometrie">
        <Pictogramme picto={picto} />
        <span>{entree}</span>
        {active && <IconeSandbox nom="coche" />}
      </button>
    </div>
  );
}

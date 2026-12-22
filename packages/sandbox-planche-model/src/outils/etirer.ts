/**
 * Outil « Étirer » (famille F02 Modification, lot 2 ; maquettes `f02-lot2a-etirer-deux-plans.png`,
 * `f02-lot2b-etirer-fenetre.png`, `f02-lot2c-etirer-cible.png`, validées sous la délégation de Roch le 30 novembre 2026,
 * point 71) — machine pure.
 *
 * Trois modes, choisis dans le panneau (un réglage n'a pas de raccourci) :
 * - **entre deux plans** (par défaut) : deux clics posent deux plans perpendiculaires à l'axe (rouge par défaut ; flèches :
 *   → rouge, ← vert, ↑ bleu) ; l'allongement suit le curseur, ou se tape (signe − : raccourcir) ; un troisième clic,
 *   Entrée ou le bouton appliquent ;
 * - **par fenêtre** : une fenêtre tracée dans la vue (glisser, ou deux clics) prend des points ; puis un point de base et
 *   un point cible (ou une longueur dans la direction du curseur, ou « x;y;z ») ;
 * - **jusqu'à une cible** : deux clics sur deux coins opposés ; la boîte englobante de la sélection s'y cale, axe par axe
 *   (un axe verrouillé dans le panneau garde sa dimension) ; « 3,6;2;0,8 » donne les dimensions.
 * Sans sélection, un clic choisit l'objet. Un seul pas « Étirer » ; Annuler ou Échap abandonnent l'aperçu, puis Échap
 * quitte l'outil.
 */
import { type Id, type Matrice4, IDENTITE, appliquer as appliquerMatrice, composer, contexte } from "../geometrie-libre.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { saisieDuProjet } from "../saisie-projet.js";
import {
  type AxeCible,
  type BilanEtirement,
  type RegleEtirement,
  AXES_CIBLE,
  ErreurEtirer,
  boiteSelection,
  calageCible,
  calerSurCible,
  etirer,
  regleEntreDeuxPlans,
  regleParFenetre,
} from "../etirer-f02.js";
import { sommetsDeLaSelection } from "../modification-f02.js";
import { type Vec3, add, dot, len, scale, sub, v3 } from "../vecteur.js";
import { axesDeSaisie, messageErreur } from "./commun-formes.js";
import { enLocal, selectionValide, viseeElement } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { depuisContexteEdition, idsDuClic } from "./selection.js";
import { accord } from "@parcours/core-geometry/accord";

export const ID_ETIRER = "etirer";
export type ModeEtirer = "plans" | "fenetre" | "cible";
export const MODES_ETIRER: readonly ModeEtirer[] = ["plans", "fenetre", "cible"];
type P2 = { readonly x: number; readonly y: number };

export interface EtatEtirer {
  readonly mode: ModeEtirer;
  readonly axe: AxeCible;
  /** Points cliqués, dans le repère du contexte d'édition. */
  readonly p1: Vec3 | null;
  readonly p2: Vec3 | null;
  /** Point visé (contexte d'édition) et son inférence (monde). */
  readonly curseur: Vec3 | null;
  readonly inference: Inference | null;
  /** Allongement tapé dans le panneau (texte) ; `null` : il suit le curseur. */
  readonly allongement: string | null;
  /** Fenêtre : appui en cours, cadre tiré, premier coin (deux clics), fenêtre posée, point de base. */
  readonly appui: P2 | null;
  readonly cadre: { readonly de: P2; readonly a: P2 } | null;
  readonly coin: P2 | null;
  readonly fenetre: { readonly de: P2; readonly a: P2 } | null;
  readonly base: Vec3 | null;
  readonly ignorerClic: boolean;
  /** Cible : premier coin et axes verrouillés. */
  readonly c1: Vec3 | null;
  readonly verrous: readonly AxeCible[];
  readonly erreur: string | null;
  readonly note: string | null;
}

const initial = (): EtatEtirer => ({
  mode: "plans",
  axe: "x",
  p1: null,
  p2: null,
  curseur: null,
  inference: null,
  allongement: null,
  appui: null,
  cadre: null,
  coin: null,
  fenetre: null,
  base: null,
  ignorerClic: false,
  c1: null,
  verrous: [],
  erreur: null,
  note: null,
});

/** Étapes remises à zéro (changement de mode, Annuler, Échap, après une application). */
const repartir = (e: EtatEtirer): EtatEtirer => ({ ...e, p1: null, p2: null, allongement: null, appui: null, cadre: null, coin: null, fenetre: null, base: null, c1: null, erreur: null });

const VECTEURS: Readonly<Record<AxeCible, Vec3>> = { x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
const f2 = (x: number, sep: "." | ",") => x.toFixed(2).replace(".", sep);
const signe = (x: number, sep: "." | ",") => `${x < 0 ? "−" : "+"}${f2(Math.abs(x), sep)}`;
const optionsDans = (ctx: ContexteOutil) => (ctx.dans !== undefined ? { dans: ctx.dans } : {});

export const CONSIGNES_ETIRER = {
  plans1: "Étirer entre deux plans : cliquez le premier plan (flèches : changer d'axe).",
  plans2: "Étirer entre deux plans : cliquez le second plan.",
  fenetre1: "Étirer par fenêtre : tracez une fenêtre autour des points à déplacer.",
  fenetre2: "Étirer par fenêtre : cliquez le point de base.",
  cible1: "Étirer jusqu'à une cible : cliquez le premier coin de la cible.",
  selection: "Étirer : sélectionnez d'abord des objets, ou cliquez un objet.",
} as const;

/** Allongement : texte du panneau, sinon curseur projeté sur l'axe au-delà du plan 2. */
function allongementCourant(e: EtatEtirer, ctx: ContexteOutil): number | null {
  if (!e.p1 || !e.p2) return null;
  if (e.allongement !== null) return lireSigne(e.allongement, ctx);
  if (!e.curseur) return 0;
  const a = VECTEURS[e.axe];
  const sigma = dot(e.p2, a) > dot(e.p1, a) ? 1 : -1;
  return sigma * (dot(e.curseur, a) - dot(e.p2, a));
}

/** Longueur signée (mètres par défaut du projet, unité permise). */
function lireSigne(texte: string, ctx: ContexteOutil): number | null {
  const t = texte.trim().replace(/^−/, "-");
  const negatif = t.startsWith("-");
  const corps = negatif || t.startsWith("+") ? t.slice(1).trim() : t;
  if (corps === "") return null;
  const r = analyserSaisie(corps, { ...saisieDuProjet(ctx.modele), attendu: "longueur", separateurDecimal: ctx.separateurDecimal });
  return r.genre === "longueur" ? (negatif ? -r.valeur : r.valeur) : null;
}

/** Point visé : inférence (monde) ramenée au contexte d'édition. */
function viser(ctx: ContexteOutil, rayon: Rayon, tolerance: number, depart?: Vec3): { point: Vec3; inference: Inference } {
  const i = inferer({ rayon, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(depart ? { depart: depuisContexteEdition(ctx)(depart) } : {}), ...axesDeSaisie(ctx) });
  return { point: enLocal(ctx).point(i.point), inference: i };
}

const dansRect = (r: { de: P2; a: P2 }, p: P2 | null) =>
  !!p && p.x >= Math.min(r.de.x, r.a.x) && p.x <= Math.max(r.de.x, r.a.x) && p.y >= Math.min(r.de.y, r.a.y) && p.y <= Math.max(r.de.y, r.a.y);

/** Déplacement par fenêtre : base → curseur, ou longueur du panneau dans cette direction. */
function vecteurFenetre(e: EtatEtirer, ctx: ContexteOutil): Vec3 | null {
  if (!e.base || !e.curseur) return null;
  const dir = sub(e.curseur, e.base);
  if (e.allongement === null) return dir;
  const l = lireSigne(e.allongement, ctx);
  const n = len(dir);
  return l === null || n < 1e-9 ? null : scale(dir, l / n);
}

/** Règle courante, ou `null` si une étape manque ; lève `ErreurEtirer` (refus motivé). */
function regleCourante(e: EtatEtirer, ctx: ContexteOutil, deplacement?: Vec3): RegleEtirement | null {
  if (e.mode === "plans") {
    const d = allongementCourant(e, ctx);
    if (!e.p1 || !e.p2 || d === null) return null;
    return regleEntreDeuxPlans(VECTEURS[e.axe], e.p1, e.p2, d, ctx.separateurDecimal);
  }
  if (e.mode === "fenetre") {
    const f = e.fenetre;
    const v = deplacement ?? vecteurFenetre(e, ctx);
    if (!f || !v) return null;
    const monde = depuisContexteEdition(ctx);
    return regleParFenetre((p) => dansRect(f, ctx.projeterEcran?.(monde(p)) ?? null), v);
  }
  return null;
}

interface Calcul {
  readonly bilan: BilanEtirement | null;
  readonly erreur: string | null;
  readonly modele: import("../geometrie-libre.js").Modele | null;
  readonly selection: readonly Id[];
}

const texteErreur = (err: unknown) => (err instanceof ErreurEtirer ? err.message : messageErreur(err));

/** Aperçu ou application : étire une copie du modèle (rien n'est modifié tant que la transition ne rend pas le modèle). */
function calculer(e: EtatEtirer, ctx: ContexteOutil, deplacement?: Vec3, cibleC2?: Vec3, dimensions?: readonly (number | null)[]): Calcul {
  const sel = selectionValide(ctx);
  const vide: Calcul = { bilan: null, erreur: null, modele: null, selection: sel };
  try {
    if (e.mode === "cible") {
      const boite = boiteSelection(ctx.modele, sel, optionsDans(ctx));
      if (!boite) return vide;
      const c1 = dimensions ? boite.min : e.c1;
      const c2 = dimensions ? add(boite.min, v3(dimensions[0] ?? boite.max.x - boite.min.x, dimensions[1] ?? boite.max.y - boite.min.y, dimensions[2] ?? boite.max.z - boite.min.z)) : (cibleC2 ?? e.curseur);
      if (!c1 || !c2) return vide;
      const k = calageCible(boite, c1, c2, new Set(e.verrous));
      return { bilan: null, erreur: null, modele: calerSurCible(ctx.modele, sel, k.matrice, optionsDans(ctx)).modele, selection: sel };
    }
    const r = regleCourante(e, ctx, deplacement);
    if (!r) return vide;
    const res = etirer(ctx.modele, sel, r, optionsDans(ctx));
    const selection = sel.map((id) => res.extra.remplacees[id] ?? id);
    return { bilan: res.extra, erreur: null, modele: res.modele, selection };
  } catch (err) {
    return { ...vide, erreur: texteErreur(err) };
  }
}

function appliquer(e: EtatEtirer, ctx: ContexteOutil, k: Calcul): Transition<EtatEtirer> {
  if (ctx.lecture) return { etat: e };
  if (k.erreur) return { etat: { ...e, erreur: k.erreur, note: null } };
  if (!k.modele || k.modele === ctx.modele) return { etat: e };
  const b = k.bilan;
  const note = b
    ? `Étirer : ${accord(b.etires, "sommet étiré", "sommets étirés")}, ${accord(b.deplaces, "déplacé")}${b.murs.length ? ` ; ${accord(b.murs.length, "mur suivi", "murs suivis")}` : ""}${b.pliees ? ` ; ${accord(b.pliees, "face pliée", "faces pliées")}` : ""}.`
    : "Étirer : boîte calée sur la cible.";
  return { etat: { ...repartir(e), note }, modele: k.modele, operation: "Étirer", selection: k.selection };
}

/** Aucun objet ni géométrie utilisable : un clic choisit l'objet. */
const sansSelection = (ctx: ContexteOutil) => {
  const sel = selectionValide(ctx);
  const c = contexte(ctx.modele, ctx.dans);
  return sommetsDeLaSelection(ctx.modele, sel, optionsDans(ctx)).length === 0 && !sel.some((id) => c.occurrences[id]);
};

function clic(e: EtatEtirer, ev: { rayon: Rayon; tolerance: number; ecran?: P2 }, ctx: ContexteOutil): Transition<EtatEtirer> {
  if (sansSelection(ctx) && !(e.mode === "fenetre" && !e.fenetre)) {
    const { cible } = viseeElement(ctx, ev);
    if (!cible) return { etat: { ...e, erreur: null, note: CONSIGNES_ETIRER.selection } };
    return { etat: { ...e, erreur: null, note: null }, selection: idsDuClic(ctx.modele, ctx.dans, cible, 1) };
  }
  const { point } = viser(ctx, ev.rayon, ev.tolerance, e.mode === "plans" ? (e.p2 ?? e.p1 ?? undefined) : e.mode === "fenetre" ? (e.base ?? undefined) : (e.c1 ?? undefined));
  if (e.mode === "plans") {
    if (!e.p1) return { etat: { ...e, p1: point, curseur: point, erreur: null, note: null } };
    if (!e.p2) return { etat: { ...e, p2: point, curseur: point, erreur: null } };
    return appliquer(e, ctx, calculer({ ...e, curseur: point }, ctx));
  }
  if (e.mode === "fenetre") {
    if (!e.fenetre) {
      if (!ev.ecran) return { etat: e };
      if (!e.coin) return { etat: { ...e, coin: ev.ecran, erreur: null, note: null } };
      return { etat: { ...e, coin: null, fenetre: { de: e.coin, a: ev.ecran } } };
    }
    if (!e.base) return { etat: { ...e, base: point, curseur: point, erreur: null } };
    return appliquer(e, ctx, calculer(e, ctx, sub(point, e.base)));
  }
  if (!e.c1) return { etat: { ...e, c1: point, curseur: point, erreur: null, note: null } };
  return appliquer(e, ctx, calculer(e, ctx, undefined, point));
}

function saisie(e: EtatEtirer, texte: string, ctx: ContexteOutil): Transition<EtatEtirer> {
  if (e.mode === "plans") {
    if (!e.p1 || !e.p2) return { etat: { ...e, erreur: "Placez d'abord les deux plans." } };
    const d = lireSigne(texte, ctx);
    if (d === null) return { etat: { ...e, erreur: `Saisie « ${texte} » non reconnue : un allongement est attendu (signe − : raccourcir).` } };
    return appliquer(e, ctx, calculer({ ...e, allongement: texte }, ctx));
  }
  if (e.mode === "fenetre") {
    if (!e.fenetre || !e.base) return { etat: { ...e, erreur: "Tracez d'abord la fenêtre, puis cliquez le point de base." } };
    const r = analyserSaisie(texte, { ...saisieDuProjet(ctx.modele), attendu: "longueur-ou-point", separateurDecimal: ctx.separateurDecimal });
    if (r.genre === "erreur") return { etat: { ...e, erreur: r.message } };
    if (r.genre === "longueur") {
      const d = e.curseur ? sub(e.curseur, e.base) : null;
      if (!d || len(d) < 1e-9) return { etat: { ...e, erreur: "Orientez le curseur pour donner la direction." } };
      return appliquer(e, ctx, calculer(e, ctx, scale(d, r.valeur / len(d))));
    }
    if (r.genre === "point") return appliquer(e, ctx, calculer(e, ctx, r.reference === "absolue" ? sub(r.point, e.base) : r.point));
    return { etat: { ...e, erreur: `Saisie « ${texte} » non reconnue : une longueur ou « x;y;z » est attendu.` } };
  }
  const r = analyserSaisie(texte, { ...saisieDuProjet(ctx.modele), attendu: "dimensions3", separateurDecimal: ctx.separateurDecimal });
  if (r.genre !== "dimensions") return { etat: { ...e, erreur: r.genre === "erreur" ? r.message : `Saisie « ${texte} » non reconnue : des dimensions « x;y;z » sont attendues.` } };
  return appliquer(e, ctx, calculer(e, ctx, undefined, undefined, r.valeurs));
}

export const machineEtirer: MachineOutil<EtatEtirer> = {
  id: ID_ETIRER,
  initial,
  traiter(e, ev, ctx): Transition<EtatEtirer> {
    switch (ev.genre) {
      case "survol": {
        const depart = e.mode === "plans" ? (e.p2 ?? e.p1) : e.mode === "fenetre" ? e.base : e.c1;
        const v = viser(ctx, ev.rayon, ev.tolerance, depart ?? undefined);
        const coin = e.mode === "fenetre" && e.coin && ev.ecran ? { cadre: { de: e.coin, a: ev.ecran } } : {};
        return { etat: { ...e, curseur: v.point, inference: v.inference, ...coin } };
      }
      case "appui":
        if (e.mode !== "fenetre" || e.fenetre) return { etat: e };
        return { etat: { ...e, appui: ev.ecran, cadre: null } };
      case "glisser":
        if (!e.appui) return { etat: e };
        if (!e.cadre && Math.hypot(ev.ecran.x - e.appui.x, ev.ecran.y - e.appui.y) < 4) return { etat: e };
        return { etat: { ...e, cadre: { de: e.appui, a: ev.ecran } } };
      case "relache":
        if (!e.appui) return { etat: e };
        if (!e.cadre) return { etat: { ...e, appui: null } };
        return { etat: { ...e, appui: null, cadre: null, coin: null, fenetre: { de: e.cadre.de, a: ev.ecran }, ignorerClic: true, erreur: null, note: null } };
      case "clic":
        if (e.ignorerClic) return { etat: { ...e, ignorerClic: false } };
        return clic(e, ev, ctx);
      case "saisie":
        return saisie(e, ev.texte, ctx);
      case "touche": {
        if (ev.etat !== "enfoncee") return { etat: e };
        if (ev.touche === "Entree") return appliquer(e, ctx, calculer(e, ctx));
        const axe = ev.touche === "FlecheDroite" ? "x" : ev.touche === "FlecheGauche" ? "y" : ev.touche === "FlecheHaut" ? "z" : null;
        if (axe && e.mode === "plans") return { etat: { ...e, axe, erreur: null } };
        return { etat: e };
      }
      case "echap":
        if (e.p1 || e.fenetre || e.coin || e.appui || e.c1 || e.erreur || e.note) return { etat: { ...repartir(e), note: null } };
        return { etat: initial(), outilPrecedent: true };
      default:
        return { etat: e };
    }
  },
  configurer(e, option, valeur, ctx): Transition<EtatEtirer> {
    if (option === "mode" && (MODES_ETIRER as readonly string[]).includes(valeur)) return { etat: { ...repartir(e), mode: valeur as ModeEtirer, note: null } };
    if (option === "allongement") return { etat: { ...e, allongement: valeur, erreur: null } };
    if (option === "verrou" && (AXES_CIBLE as readonly string[]).includes(valeur)) {
      const a = valeur as AxeCible;
      return { etat: { ...e, verrous: e.verrous.includes(a) ? e.verrous.filter((x) => x !== a) : [...e.verrous, a] } };
    }
    if (option === "appliquer") return appliquer(e, ctx, calculer(e, ctx));
    if (option === "annuler") return { etat: { ...repartir(e), note: null } };
    return { etat: e };
  },
  vue(e, ctx): VueOutil {
    const sep = ctx.separateurDecimal;
    const k = calculer(e, ctx);
    const M = depuisContexteEdition(ctx);
    const sel = selectionValide(ctx);
    const boite = boiteSelection(ctx.modele, sel, optionsDans(ctx));
    const lignes: Vec3[][] = [];
    const pointilles: Vec3[][] = [];
    const etiquettes: { point: Vec3; texte: string }[] = [];
    const d = e.mode === "plans" ? allongementCourant(e, ctx) : null;
    // Plans limites (pointillé) : carrés perpendiculaires à l'axe, débordant de la boîte de la sélection.
    if (e.mode === "plans" && boite) {
      const a = VECTEURS[e.axe];
      const [u, w] = e.axe === "x" ? [v3(0, 1, 0), v3(0, 0, 1)] : e.axe === "y" ? [v3(1, 0, 0), v3(0, 0, 1)] : [v3(1, 0, 0), v3(0, 1, 0)];
      const centre = scale(add(boite.min, boite.max), 0.5);
      const demi = Math.max(len(sub(boite.max, boite.min)) / 2, 0.5) * 0.7;
      const plan = (p: Vec3, lib: string) => {
        const o = add(centre, scale(a, dot(sub(p, centre), a)));
        const c = [add(o, add(scale(u, -demi), scale(w, -demi))), add(o, add(scale(u, demi), scale(w, -demi))), add(o, add(scale(u, demi), scale(w, demi))), add(o, add(scale(u, -demi), scale(w, demi)))].map(M);
        pointilles.push([...c, c[0]!]);
        etiquettes.push({ point: c[3]!, texte: lib });
      };
      if (e.p1) plan(e.p1, "Plan 1");
      if (e.p2) plan(e.p2, "Plan 2");
      if (e.p1 && e.p2 && d !== null && Math.abs(d) > 1e-9) {
        const sigma = dot(e.p2, a) > dot(e.p1, a) ? 1 : -1;
        lignes.push([M(e.p2), M(add(e.p2, scale(a, sigma * d)))]);
        etiquettes.push({ point: M(add(e.p2, scale(a, sigma * d))), texte: `${signe(d, sep)} m` });
      }
    }
    if (e.mode === "fenetre" && e.base && e.curseur) lignes.push([M(e.base), M(e.curseur)]);
    let facteurs: Readonly<Record<AxeCible, number>> | null = null;
    let avant: Readonly<Record<AxeCible, number>> | null = null;
    let apres: Readonly<Record<AxeCible, number>> | null = null;
    let erreurCible: string | null = null;
    if (e.mode === "cible" && boite && e.c1 && e.curseur) {
      try {
        const c = calageCible(boite, e.c1, e.curseur, new Set(e.verrous));
        ({ facteurs, avant, apres } = c);
        const lo = v3(Math.min(e.c1.x, e.curseur.x), Math.min(e.c1.y, e.curseur.y), Math.min(e.c1.z, e.curseur.z));
        const hi = v3(Math.max(e.c1.x, e.curseur.x), Math.max(e.c1.y, e.curseur.y), Math.max(e.c1.z, e.curseur.z));
        pointilles.push(...filaire(lo, hi).map((l) => l.map(M)));
      } catch (err) {
        erreurCible = texteErreur(err);
      }
    }
    if (e.mode === "cible" && boite) lignes.push(...filaire(boite.min, boite.max).map((l) => l.map(M)));
    // Aperçu du résultat : arêtes du modèle étiré qui ont bougé, en pointillé.
    if (k.modele && k.modele !== ctx.modele) pointilles.push(...aretesBougees(ctx, k.modele));
    const zone = e.p1 && e.p2 ? Math.abs(dot(sub(e.p2, e.p1), VECTEURS[e.axe])) : null;
    const longueurAvant = boite ? dot(sub(boite.max, boite.min), VECTEURS[e.axe]) : null;
    const b = k.bilan;
    const pret = !ctx.lecture && !k.erreur && !!k.modele && k.modele !== ctx.modele;
    const consigne = (() => {
      if (sansSelection(ctx) && !(e.mode === "fenetre" && !e.fenetre)) return CONSIGNES_ETIRER.selection;
      if (e.mode === "plans") {
        if (!e.p1) return CONSIGNES_ETIRER.plans1;
        if (!e.p2) return CONSIGNES_ETIRER.plans2;
        if (k.erreur) return `Étirer : ${k.erreur}`;
        return `Étirer entre deux plans : zone de ${f2(zone ?? 0, sep)} m, allongement ${signe(d ?? 0, sep)} m (longueur ${f2((longueurAvant ?? 0) + (b && b.deplaces + b.etires > 0 ? (d ?? 0) : 0), sep)} m). Tapez une longueur ou cliquez ; Entrée : appliquer.`;
      }
      if (e.mode === "fenetre") {
        if (!e.fenetre) return CONSIGNES_ETIRER.fenetre1;
        if (!e.base) return CONSIGNES_ETIRER.fenetre2;
        if (k.erreur) return `Étirer : ${k.erreur}`;
        return `Étirer par fenêtre : ${accord(b?.objetsDeplaces ?? 0, "objet déplacé", "objets déplacés")}, ${accord(b?.objetsEtires ?? 0, "étiré")}, ${accord(b?.murs.length ?? 0, "mur suivi", "murs suivis")}. Cliquez la cible ou tapez une longueur ; Entrée : appliquer.`;
      }
      if (!e.c1) return CONSIGNES_ETIRER.cible1;
      if (erreurCible || k.erreur) return `Étirer : ${erreurCible ?? k.erreur}`;
      return `Étirer jusqu'à une cible : facteurs ${facteurs ? AXES_CIBLE.map((a) => f2(facteurs![a], sep)).join(" ; ") : "—"}. Entrée : appliquer.`;
    })();
    const libelle = e.mode === "plans" ? "Allongement" : e.mode === "fenetre" ? "Longueur" : "Facteurs";
    const valeur =
      e.mode === "plans" ? (d !== null ? f2(d, sep) : "") : e.mode === "fenetre" ? (vecteurFenetre(e, ctx) ? f2(len(vecteurFenetre(e, ctx)!), sep) : "") : facteurs ? AXES_CIBLE.map((a) => f2(facteurs![a], sep)).join(" ; ") : "";
    return {
      consigne,
      mesures: { libelle, valeur, saisie: { ...saisieDuProjet(ctx.modele), attendu: e.mode === "cible" ? "dimensions3" : e.mode === "fenetre" ? "longueur-ou-point" : "longueur", separateurDecimal: sep } },
      inference: e.inference,
      apercu: {
        lignes,
        faces: [],
        ...(pointilles.length ? { pointilles } : {}),
        ...(etiquettes.length ? { etiquettes } : {}),
        ...(e.mode === "fenetre" && (e.cadre || e.fenetre) ? { cadre: { ...(e.cadre ?? e.fenetre)!, genre: "fenetre" as const } } : {}),
      },
      selection: ctx.selection,
      survol: [],
      erreur: e.erreur,
      ...(e.note ? { note: e.note } : {}),
      etirer: {
        mode: e.mode,
        axe: e.axe,
        zone,
        allongement: e.allongement ?? (d !== null ? f2(d, sep) : e.mode === "fenetre" && e.base && e.curseur ? f2(len(sub(e.curseur, e.base)), sep) : ""),
        etires: b?.etires ?? 0,
        deplaces: b?.deplaces ?? 0,
        fixes: b?.fixes ?? 0,
        longueurAvant,
        longueurApres: longueurAvant !== null && d !== null && b && b.deplaces + b.etires > 0 ? longueurAvant + d : longueurAvant,
        pliees: b?.pliees ?? 0,
        objetsDeplaces: b?.objetsDeplaces ?? 0,
        objetsEtires: b?.objetsEtires ?? 0,
        murs: b?.murs ?? [],
        baiesDeplacees: b?.baiesDeplacees ?? 0,
        baiesGardees: b?.baiesGardees ?? 0,
        facteurs,
        avant,
        apres,
        verrous: e.verrous,
        composantPartage: b?.composantPartage ?? false,
        pret,
      },
    };
  },
};

/** Les 12 arêtes d'une boîte. */
function filaire(lo: Vec3, hi: Vec3): Vec3[][] {
  const c = (i: number) => v3(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z);
  const r: Vec3[][] = [];
  for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) r.push([c(i), c(i | b)]);
  return r;
}

/** Arêtes (monde) du contexte d'édition et des objets de la sélection qui ont bougé entre le modèle et l'aperçu. */
export function aretesBougees(ctx: ContexteOutil, apres: import("../geometrie-libre.js").Modele): Vec3[][] {
  const M = depuisContexteEdition(ctx);
  const r: Vec3[][] = [];
  const parcourir = (m: import("../geometrie-libre.js").Modele) => {
    const c = contexte(m, ctx.dans);
    const out = new Map<string, Vec3[]>();
    for (const a of Object.values(c.aretes)) {
      const pa = c.sommets[a.a]?.position;
      const pb = c.sommets[a.b]?.position;
      if (pa && pb) out.set(a.id, [pa, pb]);
    }
    return out;
  };
  const av = parcourir(ctx.modele);
  const ap = parcourir(apres);
  for (const [id, seg] of ap) {
    const s0 = av.get(id);
    if (!s0 || len(sub(s0[0]!, seg[0]!)) > 1e-9 || len(sub(s0[1]!, seg[1]!)) > 1e-9) r.push(seg.map(M));
  }
  // Objets (groupes, composants, murs) du contexte dont les arêtes ont changé : dessinés entiers, imbriqués compris.
  const cAv = contexte(ctx.modele, ctx.dans);
  const cAp = contexte(apres, ctx.dans);
  for (const o of Object.values(cAp.occurrences)) {
    const ancien = cAv.occurrences[o.id];
    const segs = aretesOccurrence(apres, o.id, IDENTITE);
    const avant = ancien ? aretesOccurrence(ctx.modele, o.id, IDENTITE) : [];
    const pareil = avant.length === segs.length && segs.every((sg, i) => len(sub(sg[0]!, avant[i]![0]!)) < 1e-9 && len(sub(sg[1]!, avant[i]![1]!)) < 1e-9);
    if (!pareil) r.push(...segs.map((sg) => sg.map(M)));
    if (r.length > 2000) break;
  }
  return r.slice(0, 2000);
}

/** Arêtes d'une occurrence (définition et imbriquées), dans le repère où `T` l'amène. */
function aretesOccurrence(m: import("../geometrie-libre.js").Modele, occ: Id, T: Matrice4, profondeur = 0): Vec3[][] {
  const c0 = Object.values(m.definitions).map((d) => d.contenu.occurrences[occ]).find((x) => x) ?? m.racine.occurrences[occ];
  const def = c0 ? m.definitions[c0.definition] : undefined;
  if (!c0 || !def || profondeur > 12) return [];
  const M = composer(T, c0.transformation);
  const r: Vec3[][] = [];
  for (const a of Object.values(def.contenu.aretes)) {
    const pa = def.contenu.sommets[a.a]?.position;
    const pb = def.contenu.sommets[a.b]?.position;
    if (pa && pb) r.push([appliquerMatrice(M, pa), appliquerMatrice(M, pb)]);
  }
  for (const x of Object.values(def.contenu.occurrences)) r.push(...aretesOccurrence(m, x.id, M, profondeur + 1));
  return r;
}

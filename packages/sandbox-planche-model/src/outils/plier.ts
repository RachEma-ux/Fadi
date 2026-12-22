/**
 * Outil « Plier » (famille F02 Modification, lot 6 ; maquettes `f02-lot6a-plier-angle.png`, `f02-lot6b-plier-rayon.png`,
 * `f02-lot6c-plier-courbe.png`, validées sous la délégation de Roch le 30 novembre 2026, point 89) — machine pure.
 *
 * Sur l'objet présélectionné. Mode (par angle, par rayon, le long d'une courbe), charnière et segments se règlent dans le
 * panneau, sans raccourci ; « 24s » tapé dans Mesures règle aussi les segments. Par angle ou par rayon, un clic choisit le
 * point fixe (le bout le plus proche reste) et la poignée au bout libre donne l'angle en glissant ; le long d'une courbe, un
 * clic sur une arête prend sa chaîne continue, parcourue depuis le bout le plus proche du clic. Aperçu ; Entrée ou le
 * bouton appliquent en un pas ; Échap remet le point fixe et la courbe, puis quitte.
 */
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import type { Modele } from "../geometrie-libre.js";
import { type CheminCopie, ErreurCopierChemin, cheminDepuisArete } from "../copier-chemin-f02.js";
import type { AxeDeformer } from "../deformer-f02.js";
import {
  type BilanPlier,
  type GeometriePliage,
  type ModePlier,
  type ReglagesPlier,
  ERREUR_PLIER_RIEN,
  ERREUR_PLIER_SEGMENTS,
  ERREUR_PLIER_VALEUR,
  ErreurPlier,
  MODES_PLIER,
  SEGMENTS_PLIER,
  anglePliage,
  geometriePliage,
  plier,
} from "../plier-f02.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { saisieDuProjet } from "../saisie-projet.js";
import { type Vec3, add, dist, dot, scale, sub } from "../vecteur.js";
import { axesDeSaisie, messageErreur } from "./commun-formes.js";
import { enLocal, selectionValide, viseeElement } from "./commun-modif.js";
import { aretesBougees } from "./etirer.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { depuisContexteEdition } from "./selection.js";
import { accord } from "@parcours/core-geometry/accord";

export const ID_PLIER = "plier";

type ModeValeur = Exclude<ModePlier, "courbe">;

export interface EtatPlier {
  readonly mode: ModePlier;
  /** Valeur par angle et par rayon, telle que tapée ou donnée par la poignée ; vide tant que rien n'est saisi. */
  readonly valeurs: Readonly<Record<ModeValeur, string>>;
  /** Charnière choisie ; `null` : l'axe moyen de la boîte. */
  readonly charniere: AxeDeformer | null;
  readonly segments: string;
  /** Point fixe cliqué (contexte d'édition) ; `null` : le bout de départ. */
  readonly pointFixe: Vec3 | null;
  readonly courbe: CheminCopie | null;
  readonly depuisFin: boolean;
  readonly glisse: boolean;
  readonly ignorerClic: boolean;
  readonly inference: Inference | null;
  readonly erreur: string | null;
  readonly note: string | null;
}

const initial = (): EtatPlier => ({
  mode: "angle",
  valeurs: { angle: "", rayon: "" },
  charniere: null,
  segments: String(SEGMENTS_PLIER),
  pointFixe: null,
  courbe: null,
  depuisFin: false,
  glisse: false,
  ignorerClic: false,
  inference: null,
  erreur: null,
  note: null,
});

const NOMS_AXE: Readonly<Record<AxeDeformer, string>> = { x: "rouge (X)", y: "vert (Y)", z: "bleu (Z)" };
const LIBELLES: Readonly<Record<ModePlier, string>> = { angle: "Angle", rayon: "Rayon", courbe: "Segments" };
const PRISE_POIGNEE = 12;

export const CONSIGNES_PLIER = {
  selection: ERREUR_PLIER_RIEN,
  courbe: "Plier : le long d'une courbe ; cliquez la courbe (sa chaîne continue). Entrée : appliquer.",
  cible: "Plier : cliquez une arête de la courbe à suivre.",
} as const;

const arrondi = (x: number, n: number, sep: "." | ",") => String(Number(x.toFixed(n))).replace(".", sep);
const nombre = (t: string) => Number(t.replace(",", "."));

/** Valeur du mode (degrés ou mètres) ; `null` si vide, `NaN` si illisible. */
export function lireValeurPlier(mode: ModeValeur, texte: string, ctx: ContexteOutil): number | null {
  const t = texte.trim();
  if (t === "") return null;
  if (mode === "angle") {
    const m = /^([+-]?\d+(?:[.,]\d+)?)\s*°?$/.exec(t);
    return m ? nombre(m[1]!) : NaN;
  }
  const signe = t.startsWith("-") ? -1 : 1;
  const r = analyserSaisie(t.replace(/^[+-]\s*/, ""), { ...saisieDuProjet(ctx.modele), attendu: "longueur", separateurDecimal: ctx.separateurDecimal });
  return r.genre === "longueur" ? signe * r.valeur : NaN;
}

interface Calcul {
  readonly reglages: ReglagesPlier | null;
  readonly geometrie: GeometriePliage | null;
  readonly bilan: BilanPlier | null;
  readonly modele: Modele | null;
  readonly erreur: string | null;
}

function reglages(e: EtatPlier, valeur: number): ReglagesPlier {
  const segments = /^\d+$/.test(e.segments.trim()) ? Number(e.segments.trim()) : NaN;
  return {
    mode: e.mode,
    valeur,
    segments,
    ...(e.charniere ? { charniere: e.charniere } : {}),
    ...(e.pointFixe ? { pointFixe: e.pointFixe } : {}),
    ...(e.courbe ? { courbe: e.courbe, depuisFin: e.depuisFin } : {}),
  };
}

function calculer(e: EtatPlier, ctx: ContexteOutil): Calcul {
  const vide: Calcul = { reglages: null, geometrie: null, bilan: null, modele: null, erreur: null };
  const sel = selectionValide(ctx);
  if (!sel.length) return vide;
  const valeur = e.mode === "courbe" ? 0 : lireValeurPlier(e.mode, e.valeurs[e.mode], ctx);
  const r = reglages(e, valeur ?? 0);
  let g: GeometriePliage;
  try {
    g = geometriePliage(ctx.modele, sel, r, ctx.dans);
  } catch (err) {
    return { ...vide, erreur: err instanceof ErreurPlier ? err.message : messageErreur(err) };
  }
  const base = { ...vide, reglages: r, geometrie: g };
  if (!Number.isInteger(r.segments) || r.segments < 1 || r.segments > 512) return { ...base, erreur: ERREUR_PLIER_SEGMENTS };
  if (e.mode === "courbe" ? !e.courbe : valeur === null) return base;
  if (Number.isNaN(valeur)) return { ...base, erreur: ERREUR_PLIER_VALEUR };
  try {
    const res = plier(ctx.modele, sel, r, { ...(ctx.dans !== undefined ? { dans: ctx.dans } : {}), separateurDecimal: ctx.separateurDecimal });
    return { ...base, bilan: res.extra, modele: res.modele };
  } catch (err) {
    return { ...base, erreur: err instanceof ErreurPlier ? err.message : messageErreur(err) };
  }
}

/** Poignée : au bout libre, sur la fibre neutre, au bord de la charnière ; elle suit le pliage en aperçu. */
function poignee(e: EtatPlier, k: Calcul): Vec3 | null {
  const g = k.geometrie;
  if (!g || e.mode === "courbe") return null;
  const droit = add(add(g.origine, scale(g.L, g.longueur)), scale(g.C, g.demiLargeur));
  const angle = k.bilan?.angle;
  if (angle === null || angle === undefined) return droit;
  const R = g.longueur / ((angle * Math.PI) / 180);
  const a = g.longueur / R;
  return add(add(g.origine, add(scale(g.L, R * Math.sin(a)), scale(g.D, R - R * Math.cos(a)))), scale(g.C, g.demiLargeur));
}

/** Valeur donnée par la poignée : rayon local coupé par le plan du pli (passant par la poignée, normal à la charnière). */
function valeurPoignee(e: EtatPlier, k: Calcul, ctx: ContexteOutil, rayon: Rayon): string | null {
  const g = k.geometrie;
  if (!g || e.mode === "courbe") return null;
  const L = enLocal(ctx);
  const o = L.point(rayon.origine);
  const d = L.vecteur(rayon.origine, rayon.direction);
  const O = add(g.origine, scale(g.C, g.demiLargeur));
  const dn = dot(d, g.C);
  if (Math.abs(dn) < 1e-9) return null;
  const P = add(o, scale(d, dot(sub(O, o), g.C) / dn));
  const lp = dot(sub(P, O), g.L);
  const hp = dot(sub(P, O), g.D);
  if (Math.hypot(lp, hp) < 1e-9) return null;
  // La corde d'un arc tangent à la longueur au départ fait la moitié de l'angle avec elle.
  const angle = ((2 * Math.atan2(hp, lp)) * 180) / Math.PI;
  const sep = ctx.separateurDecimal;
  if (Math.abs(angle) < 1e-9) return null;
  if (e.mode === "angle") return `${arrondi(angle, 1, sep)}°`;
  return `${(g.longueur / ((angle * Math.PI) / 180)).toFixed(2).replace(".", sep)} m`;
}

function appliquer(e: EtatPlier, ctx: ContexteOutil): Transition<EtatPlier> {
  if (ctx.lecture) return { etat: e };
  if (!selectionValide(ctx).length) return { etat: { ...e, erreur: null, note: ERREUR_PLIER_RIEN } };
  const k = calculer(e, ctx);
  if (k.erreur) return { etat: { ...e, erreur: k.erreur, note: null } };
  if (!k.modele || !k.bilan) return { etat: { ...e, erreur: e.mode === "courbe" ? CONSIGNES_PLIER.cible : ERREUR_PLIER_VALEUR, note: null } };
  return {
    etat: { ...e, pointFixe: null, courbe: null, depuisFin: false, glisse: false, erreur: null, note: `Plier : ${accord(k.bilan.sommets, "sommet déplacé", "sommets déplacés")}, ${accord(k.bilan.segments, "segment")}.` },
    modele: k.modele,
    operation: "Plier",
    selection: ctx.selection,
  };
}

function viser(ctx: ContexteOutil, rayon: Rayon, tolerance: number): { point: Vec3; inference: Inference } {
  const i = inferer({ rayon, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...axesDeSaisie(ctx) });
  return { point: enLocal(ctx).point(i.point), inference: i };
}

function surPoignee(e: EtatPlier, ctx: ContexteOutil, ecran: { x: number; y: number }): boolean {
  const p = poignee(e, calculer(e, ctx));
  if (!p || !ctx.projeterEcran) return false;
  const q = ctx.projeterEcran(depuisContexteEdition(ctx)(p));
  return !!q && Math.hypot(q.x - ecran.x, q.y - ecran.y) <= PRISE_POIGNEE;
}

export const machinePlier: MachineOutil<EtatPlier> = {
  id: ID_PLIER,
  initial,
  traiter(e, ev, ctx): Transition<EtatPlier> {
    switch (ev.genre) {
      case "survol":
        return { etat: { ...e, inference: viser(ctx, ev.rayon, ev.tolerance).inference } };
      case "appui":
        if (!surPoignee(e, ctx, ev.ecran)) return { etat: e };
        return { etat: { ...e, glisse: true } };
      case "glisser": {
        if (!e.glisse || e.mode === "courbe") return { etat: e };
        const t = valeurPoignee(e, calculer({ ...e, valeurs: { ...e.valeurs, [e.mode]: "" } }, ctx), ctx, ev.rayon);
        return t === null ? { etat: e } : { etat: { ...e, valeurs: { ...e.valeurs, [e.mode]: t }, erreur: null, note: null } };
      }
      case "relache":
        if (!e.glisse) return { etat: e };
        return { etat: { ...e, glisse: false, ignorerClic: true } };
      case "clic": {
        if (e.ignorerClic) return { etat: { ...e, ignorerClic: false } };
        if (!selectionValide(ctx).length) return { etat: { ...e, erreur: null, note: ERREUR_PLIER_RIEN } };
        const v = viser(ctx, ev.rayon, ev.tolerance);
        if (e.mode !== "courbe") return { etat: { ...e, pointFixe: v.point, inference: v.inference, erreur: null, note: null } };
        const { cible } = viseeElement(ctx, ev);
        if (cible?.genre !== "arete") return { etat: { ...e, erreur: null, note: CONSIGNES_PLIER.cible } };
        try {
          const courbe = cheminDepuisArete(ctx.modele, cible.id, ctx.dans !== undefined ? { dans: ctx.dans } : {});
          const fin = courbe.points[courbe.points.length - 1]!;
          const depuisFin = !courbe.ferme && dist(v.point, fin) < dist(v.point, courbe.points[0]!);
          return { etat: { ...e, courbe, depuisFin, inference: v.inference, erreur: null, note: null } };
        } catch (err) {
          return { etat: { ...e, erreur: err instanceof ErreurCopierChemin ? err.message : messageErreur(err) } };
        }
      }
      case "saisie": {
        const t = ev.texte.trim();
        const seg = /^(\d+)\s*s$/i.exec(t);
        if (seg) return { etat: { ...e, segments: seg[1]!, erreur: null } };
        if (e.mode === "courbe") return appliquer(e, ctx);
        return appliquer({ ...e, valeurs: { ...e.valeurs, [e.mode]: t }, erreur: null }, ctx);
      }
      case "touche":
        if (ev.etat === "enfoncee" && ev.touche === "Entree") return appliquer(e, ctx);
        return { etat: e };
      case "echap":
        if (e.pointFixe || e.courbe || e.erreur || e.note || e.glisse) return { etat: { ...e, pointFixe: null, courbe: null, depuisFin: false, glisse: false, erreur: null, note: null } };
        return { etat: initial(), outilPrecedent: true };
      default:
        return { etat: e };
    }
  },
  configurer(e, option, valeur, ctx): Transition<EtatPlier> {
    if (option === "mode" && (MODES_PLIER as readonly string[]).includes(valeur)) return { etat: { ...e, mode: valeur as ModePlier, erreur: null } };
    if (option === "charniere" && (valeur === "x" || valeur === "y" || valeur === "z")) return { etat: { ...e, charniere: valeur, erreur: null } };
    if (option === "segments") return { etat: { ...e, segments: valeur.trim(), erreur: null } };
    if (option === "valeur" && e.mode !== "courbe") return { etat: { ...e, valeurs: { ...e.valeurs, [e.mode]: valeur }, erreur: null } };
    if (option === "appliquer") return appliquer(e, ctx);
    if (option === "annuler") return { etat: { ...e, pointFixe: null, courbe: null, depuisFin: false, glisse: false, ...(e.mode !== "courbe" ? { valeurs: { ...e.valeurs, [e.mode]: "" } } : {}), erreur: null, note: null } };
    return { etat: e };
  },
  vue(e, ctx): VueOutil {
    const sep = ctx.separateurDecimal;
    const M = depuisContexteEdition(ctx);
    const sel = selectionValide(ctx);
    const k = calculer(e, ctx);
    const g = k.geometrie;
    const pointilles = k.modele ? aretesBougees(ctx, k.modele) : [];
    const lignes: Vec3[][] = [];
    if (e.courbe) lignes.push((e.courbe.ferme ? [...e.courbe.points, e.courbe.points[0]!] : [...e.courbe.points]).map(M));
    const h = poignee(e, k);
    const valeur = e.mode === "courbe" ? null : lireValeurPlier(e.mode, e.valeurs[e.mode], ctx);
    // Angle et rayon déduits de la valeur lue (avant les refus, qui s'affichent dans la consigne).
    let angle: number | null = null;
    let rayon: number | null = null;
    if (g && valeur !== null && !Number.isNaN(valeur) && valeur !== 0 && e.mode !== "courbe") {
      angle = anglePliage(g, { mode: e.mode, valeur });
      rayon = g.longueur / ((angle * Math.PI) / 180);
    }
    const consigne = (() => {
      if (!sel.length) return CONSIGNES_PLIER.selection;
      if (k.erreur) return k.erreur;
      if (!g) return CONSIGNES_PLIER.selection;
      if (e.mode === "courbe") return CONSIGNES_PLIER.courbe;
      if (e.mode === "rayon") return `Plier : par rayon, charnière selon le ${NOMS_AXE[g.charniere]} ; tapez le rayon (m). Entrée : appliquer.`;
      return `Plier : charnière selon le ${NOMS_AXE[g.charniere]}, ${e.pointFixe ? "point fixe cliqué" : "point fixe au bout de départ"} ; glissez la poignée ou tapez l'angle (°). Entrée : appliquer.`;
    })();
    return {
      consigne,
      mesures: {
        libelle: LIBELLES[e.mode],
        valeur: e.mode === "courbe" ? "" : e.valeurs[e.mode],
        saisie: { ...saisieDuProjet(ctx.modele), attendu: e.mode === "angle" ? "angle" : e.mode === "rayon" ? "longueur" : "segments", separateurDecimal: sep },
      },
      inference: e.inference,
      ...(h ? { references: [M(h)] } : {}),
      apercu: { lignes, faces: [], ...(pointilles.length ? { pointilles } : {}) },
      selection: ctx.selection,
      survol: [],
      erreur: e.erreur,
      ...(e.note ? { note: e.note } : {}),
      plier: {
        mode: e.mode,
        valeur: e.mode === "courbe" ? "" : e.valeurs[e.mode],
        charniere: g?.charniere ?? null,
        charniereParDefaut: e.charniere === null,
        longueurAxe: g?.longueurAxe ?? null,
        longueur: g?.longueur ?? null,
        segments: e.segments,
        pointFixeClique: !!e.pointFixe,
        angle: k.bilan?.angle ?? angle,
        rayon: k.bilan?.rayon ?? rayon,
        courbeChoisie: !!e.courbe,
        courbe: k.bilan?.courbe ?? (e.courbe ? e.courbe.points.slice(1).reduce((s, p, i) => s + dist(p, e.courbe!.points[i]!), 0) + (e.courbe.ferme ? dist(e.courbe.points[e.courbe.points.length - 1]!, e.courbe.points[0]!) : 0) : null),
        courbeAretes: e.courbe?.aretes ?? 0,
        courbeFermee: e.courbe?.ferme ?? false,
        sommets: k.bilan?.sommets ?? null,
        longues: k.bilan?.longues ?? null,
        pret: !ctx.lecture && !!k.modele,
      },
    };
  },
};

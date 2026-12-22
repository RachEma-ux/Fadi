/**
 * Outil « Déformer » (famille F02 Modification, lot 5 ; maquettes `f02-lot5b-effiler.png` et
 * `f02-lot5c-tordre-cisailler.png`, validées sous la délégation de Roch le 30 novembre 2026, point 85) — machine pure.
 *
 * Un seul outil à trois modes (Effiler, Tordre, Cisailler) sur l'objet présélectionné. Mode, profil, axe, axe de
 * glissement et tranches se règlent dans le panneau, sans raccourci. Axe par défaut : le plus long de la boîte ; point
 * fixe par défaut : le bas de la boîte (un clic en choisit un autre). La valeur vient du champ Mesures (échelle en %,
 * angle en °, décalage en m) ou de la poignée glissée dans la vue. Aperçu ; Entrée ou le bouton appliquent en un pas ;
 * Échap remet le point fixe par défaut, puis quitte.
 */
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import type { Modele } from "../geometrie-libre.js";
import {
  type AxeDeformer,
  type BilanDeformer,
  type GeometrieDeformation,
  type ModeDeformer,
  type ProfilEffiler,
  type ReglagesDeformer,
  AXES_DEFORMER,
  ERREUR_DEFORMER_RIEN,
  ERREUR_DEFORMER_TRANCHES,
  ERREUR_DEFORMER_VALEUR,
  ErreurDeformer,
  MODES_DEFORMER,
  PROFILS_EFFILER,
  TRANCHES_DEFORMER,
  axeParDefaut,
  deformer,
  geometrieDeformation,
  glissementParDefaut,
  plansDeTranches,
  regleDeformer,
} from "../deformer-f02.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { saisieDuProjet } from "../saisie-projet.js";
import { type Vec3, add, cross, dot, len, scale, sub } from "../vecteur.js";
import { axesDeSaisie, messageErreur } from "./commun-formes.js";
import { enLocal, selectionValide } from "./commun-modif.js";
import { aretesBougees } from "./etirer.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { depuisContexteEdition } from "./selection.js";
import { accord } from "@parcours/core-geometry/accord";

export const ID_DEFORMER = "deformer";

export interface EtatDeformer {
  readonly mode: ModeDeformer;
  readonly profil: ProfilEffiler;
  /** Axe choisi ; `null` : le plus long de la boîte de la sélection. */
  readonly axe: AxeDeformer | null;
  /** Axe de glissement (cisailler) ; `null` : le premier autre axe. */
  readonly glissement: AxeDeformer | null;
  /** Valeur de chaque mode, telle que tapée ou donnée par la poignée ; vide tant que rien n'est saisi. */
  readonly valeurs: Readonly<Record<ModeDeformer, string>>;
  readonly tranches: string;
  /** Point fixe cliqué (contexte d'édition) ; `null` : bas de la boîte le long de l'axe. */
  readonly pointFixe: Vec3 | null;
  /** Poignée en cours de glissement. */
  readonly glisse: boolean;
  readonly ignorerClic: boolean;
  readonly inference: Inference | null;
  readonly erreur: string | null;
  readonly note: string | null;
}

const initial = (): EtatDeformer => ({
  mode: "effiler",
  profil: "droit",
  axe: null,
  glissement: null,
  valeurs: { effiler: "", tordre: "", cisailler: "" },
  tranches: String(TRANCHES_DEFORMER),
  pointFixe: null,
  glisse: false,
  ignorerClic: false,
  inference: null,
  erreur: null,
  note: null,
});

const NOMS_AXE: Readonly<Record<AxeDeformer, string>> = { x: "rouge (X)", y: "vert (Y)", z: "bleu (Z)" };
const LIBELLES: Readonly<Record<ModeDeformer, string>> = { effiler: "Échelle", tordre: "Angle", cisailler: "Décalage" };
const UNITES: Readonly<Record<ModeDeformer, string>> = { effiler: "l'échelle (%)", tordre: "l'angle (°)", cisailler: "le décalage (m)" };
const VERBES: Readonly<Record<ModeDeformer, string>> = { effiler: "effiler selon", tordre: "tordre autour du", cisailler: "cisailler le long du" };
/** Rayon de prise de la poignée (pixels). */
const PRISE_POIGNEE = 12;

export const CONSIGNES_DEFORMER = { selection: ERREUR_DEFORMER_RIEN } as const;

const optionsDans = (ctx: ContexteOutil) => (ctx.dans !== undefined ? { dans: ctx.dans } : {});
const nombre = (t: string) => Number(t.replace(",", "."));
const arrondi = (x: number, n: number, sep: "." | ",") => String(Number(x.toFixed(n))).replace(".", sep);

/** Valeur du mode, dans l'unité du modèle (échelle 0,5 pour 50 %, degrés, mètres) ; `null` si vide, `NaN` si illisible. */
export function lireValeurDeformer(mode: ModeDeformer, texte: string, ctx: ContexteOutil): number | null {
  const t = texte.trim();
  if (t === "") return null;
  if (mode === "effiler") {
    const m = /^([+-]?\d+(?:[.,]\d+)?)\s*%?$/.exec(t);
    return m ? nombre(m[1]!) / 100 : NaN;
  }
  if (mode === "tordre") {
    const m = /^([+-]?\d+(?:[.,]\d+)?)\s*°?$/.exec(t);
    return m ? nombre(m[1]!) : NaN;
  }
  const signe = t.startsWith("-") ? -1 : 1;
  const r = analyserSaisie(t.replace(/^[+-]\s*/, ""), { ...saisieDuProjet(ctx.modele), attendu: "longueur", separateurDecimal: ctx.separateurDecimal });
  return r.genre === "longueur" ? signe * r.valeur : NaN;
}

function reglages(e: EtatDeformer, ctx: ContexteOutil, valeur: number): ReglagesDeformer {
  const sel = selectionValide(ctx);
  const axe = e.axe ?? axeParDefaut(ctx.modele, sel, ctx.dans);
  const glissement = e.glissement && e.glissement !== axe ? e.glissement : glissementParDefaut(axe);
  const tranches = /^\d+$/.test(e.tranches.trim()) ? Number(e.tranches.trim()) : NaN;
  return { mode: e.mode, profil: e.profil, axe, glissement, valeur, tranches, ...(e.pointFixe ? { pointFixe: e.pointFixe } : {}) };
}

interface Calcul {
  readonly reglages: ReglagesDeformer | null;
  readonly geometrie: GeometrieDeformation | null;
  readonly bilan: BilanDeformer | null;
  readonly modele: Modele | null;
  readonly erreur: string | null;
}

function calculer(e: EtatDeformer, ctx: ContexteOutil): Calcul {
  const vide: Calcul = { reglages: null, geometrie: null, bilan: null, modele: null, erreur: null };
  const sel = selectionValide(ctx);
  if (!sel.length) return vide;
  const valeur = lireValeurDeformer(e.mode, e.valeurs[e.mode], ctx);
  const r = reglages(e, ctx, valeur ?? (e.mode === "effiler" ? 1 : 0));
  let g: GeometrieDeformation;
  try {
    g = geometrieDeformation(ctx.modele, sel, r, ctx.dans);
  } catch (err) {
    return { ...vide, reglages: r, erreur: err instanceof ErreurDeformer ? err.message : messageErreur(err) };
  }
  const base = { ...vide, reglages: r, geometrie: g };
  if (!Number.isInteger(r.tranches) || r.tranches < 1 || r.tranches > 512) return { ...base, erreur: ERREUR_DEFORMER_TRANCHES };
  if (valeur === null) return base;
  if (Number.isNaN(valeur)) return { ...base, erreur: ERREUR_DEFORMER_VALEUR };
  try {
    const res = deformer(ctx.modele, sel, r, optionsDans(ctx));
    return { ...base, bilan: res.extra, modele: res.modele };
  } catch (err) {
    return { ...base, erreur: err instanceof ErreurDeformer ? err.message : messageErreur(err) };
  }
}

/** Position de la poignée (contexte d'édition) : à l'autre bout, déplacée par la déformation en cours. */
function poignee(k: Calcul): Vec3 | null {
  if (!k.geometrie || !k.reglages) return null;
  if (!k.bilan) return k.geometrie.poignee;
  return regleDeformer(k.geometrie, k.reglages).appliquer(k.geometrie.poignee);
}

/** Valeur donnée par la poignée glissée : rayon local coupé par le plan perpendiculaire à l'axe passant par la poignée. */
function valeurPoignee(k: Calcul, ctx: ContexteOutil, rayon: Rayon): string | null {
  const g = k.geometrie;
  const r = k.reglages;
  if (!g || !r) return null;
  const L = enLocal(ctx);
  const o = L.point(rayon.origine);
  const d = L.vecteur(rayon.origine, rayon.direction);
  const a = g.axe;
  const dn = dot(d, a);
  if (Math.abs(dn) < 1e-9) return null;
  const P = add(o, scale(d, dot(sub(g.poignee, o), a) / dn));
  const radial = (p: Vec3) => {
    const v = sub(p, g.centre);
    return sub(v, scale(a, dot(a, v)));
  };
  const sep = ctx.separateurDecimal;
  const v0 = radial(g.poignee);
  if (r.mode === "effiler") {
    const r0 = len(v0);
    if (r0 < 1e-9) return null;
    return `${arrondi((len(radial(P)) / r0) * 100, 1, sep)} %`;
  }
  if (r.mode === "tordre") {
    const v1 = radial(P);
    if (len(v1) < 1e-9) return null;
    return `${arrondi((Math.atan2(dot(cross(v0, v1), a), dot(v0, v1)) * 180) / Math.PI, 1, sep)}°`;
  }
  const gv = { x: 0, y: 0, z: 0, [r.glissement]: 1 } as Vec3;
  return `${dot(sub(P, g.poignee), gv).toFixed(2).replace(".", sep)} m`;
}

function appliquer(e: EtatDeformer, ctx: ContexteOutil): Transition<EtatDeformer> {
  if (ctx.lecture) return { etat: e };
  if (!selectionValide(ctx).length) return { etat: { ...e, erreur: null, note: ERREUR_DEFORMER_RIEN } };
  const k = calculer(e, ctx);
  if (k.erreur) return { etat: { ...e, erreur: k.erreur, note: null } };
  if (!k.modele || !k.bilan) return { etat: { ...e, erreur: ERREUR_DEFORMER_VALEUR, note: null } };
  return {
    etat: { ...e, pointFixe: null, glisse: false, erreur: null, note: `Déformer : ${accord(k.bilan.sommets, "sommet déplacé", "sommets déplacés")}, ${accord(k.bilan.tranches, "tranche")}.` },
    modele: k.modele,
    operation: "Déformer",
    selection: ctx.selection,
  };
}

function viser(ctx: ContexteOutil, rayon: Rayon, tolerance: number): { point: Vec3; inference: Inference } {
  const i = inferer({ rayon, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...axesDeSaisie(ctx) });
  return { point: enLocal(ctx).point(i.point), inference: i };
}

function surPoignee(e: EtatDeformer, ctx: ContexteOutil, ecran: { x: number; y: number }): boolean {
  const p = poignee(calculer(e, ctx));
  if (!p || !ctx.projeterEcran) return false;
  const q = ctx.projeterEcran(depuisContexteEdition(ctx)(p));
  return !!q && Math.hypot(q.x - ecran.x, q.y - ecran.y) <= PRISE_POIGNEE;
}

export const machineDeformer: MachineOutil<EtatDeformer> = {
  id: ID_DEFORMER,
  initial,
  traiter(e, ev, ctx): Transition<EtatDeformer> {
    switch (ev.genre) {
      case "survol":
        return { etat: { ...e, inference: viser(ctx, ev.rayon, ev.tolerance).inference } };
      case "appui":
        if (!surPoignee(e, ctx, ev.ecran)) return { etat: e };
        return { etat: { ...e, glisse: true } };
      case "glisser": {
        if (!e.glisse) return { etat: e };
        const t = valeurPoignee(calculer({ ...e, valeurs: { ...e.valeurs, [e.mode]: "" } }, ctx), ctx, ev.rayon);
        return t === null ? { etat: e } : { etat: { ...e, valeurs: { ...e.valeurs, [e.mode]: t }, erreur: null, note: null } };
      }
      case "relache":
        if (!e.glisse) return { etat: e };
        return { etat: { ...e, glisse: false, ignorerClic: true } };
      case "clic": {
        if (e.ignorerClic) return { etat: { ...e, ignorerClic: false } };
        if (!selectionValide(ctx).length) return { etat: { ...e, erreur: null, note: ERREUR_DEFORMER_RIEN } };
        const v = viser(ctx, ev.rayon, ev.tolerance);
        return { etat: { ...e, pointFixe: v.point, inference: v.inference, erreur: null, note: null } };
      }
      case "saisie":
        return appliquer({ ...e, valeurs: { ...e.valeurs, [e.mode]: ev.texte.trim() }, erreur: null }, ctx);
      case "touche":
        if (ev.etat === "enfoncee" && ev.touche === "Entree") return appliquer(e, ctx);
        return { etat: e };
      case "echap":
        if (e.pointFixe || e.erreur || e.note || e.glisse) return { etat: { ...e, pointFixe: null, glisse: false, erreur: null, note: null } };
        return { etat: initial(), outilPrecedent: true };
      default:
        return { etat: e };
    }
  },
  configurer(e, option, valeur, ctx): Transition<EtatDeformer> {
    if (option === "mode" && (MODES_DEFORMER as readonly string[]).includes(valeur)) return { etat: { ...e, mode: valeur as ModeDeformer, erreur: null } };
    if (option === "profil" && (PROFILS_EFFILER as readonly string[]).includes(valeur)) return { etat: { ...e, profil: valeur as ProfilEffiler, erreur: null } };
    if (option === "axe" && (AXES_DEFORMER as readonly string[]).includes(valeur)) return { etat: { ...e, axe: valeur as AxeDeformer, erreur: null } };
    if (option === "glissement" && (AXES_DEFORMER as readonly string[]).includes(valeur)) return { etat: { ...e, glissement: valeur as AxeDeformer, erreur: null } };
    if (option === "tranches") return { etat: { ...e, tranches: valeur.trim(), erreur: null } };
    if (option === "valeur") return { etat: { ...e, valeurs: { ...e.valeurs, [e.mode]: valeur }, erreur: null } };
    if (option === "appliquer") return appliquer(e, ctx);
    if (option === "annuler") return { etat: { ...e, pointFixe: null, glisse: false, valeurs: { ...e.valeurs, [e.mode]: "" }, erreur: null, note: null } };
    return { etat: e };
  },
  vue(e, ctx): VueOutil {
    const sep = ctx.separateurDecimal;
    const M = depuisContexteEdition(ctx);
    const sel = selectionValide(ctx);
    const k = calculer(e, ctx);
    const r = k.reglages;
    const pointilles = k.modele ? aretesBougees(ctx, k.modele) : [];
    const lignes: Vec3[][] = [];
    const g = k.geometrie;
    if (g && r) {
      // Axe de la déformation, du point fixe à l'autre bout (ligne du centre de la boîte).
      const pied = add(sub(g.centre, scale(g.axe, dot(g.axe, g.centre))), scale(g.axe, g.s0));
      const bout = add(sub(g.centre, scale(g.axe, dot(g.axe, g.centre))), scale(g.axe, g.s1));
      lignes.push([M(pied), M(bout)]);
    }
    const h = poignee(k);
    const tranchesEffectives = g && r && Number.isInteger(r.tranches) ? plansDeTranches(g, r, r.axe).length + 1 : 1;
    const consigne = (() => {
      if (!sel.length) return CONSIGNES_DEFORMER.selection;
      if (k.erreur) return k.erreur;
      if (!r) return CONSIGNES_DEFORMER.selection;
      const fixe = e.pointFixe ? "point fixe cliqué" : "point fixe en bas";
      return `Déformer : ${VERBES[e.mode]} ${NOMS_AXE[r.axe]}, ${fixe} ; glissez la poignée ou tapez ${UNITES[e.mode]}. Entrée : appliquer.`;
    })();
    const valeur = r ? lireValeurDeformer(e.mode, e.valeurs[e.mode], ctx) : null;
    return {
      consigne,
      mesures: { libelle: LIBELLES[e.mode], valeur: e.valeurs[e.mode], saisie: { ...saisieDuProjet(ctx.modele), attendu: e.mode === "cisailler" ? "longueur" : e.mode === "tordre" ? "angle" : "texte", separateurDecimal: sep } },
      inference: e.inference,
      ...(h ? { references: [M(h)] } : {}),
      apercu: { lignes, faces: [], ...(pointilles.length ? { pointilles } : {}) },
      selection: ctx.selection,
      survol: [],
      erreur: e.erreur,
      ...(e.note ? { note: e.note } : {}),
      deformer: {
        mode: e.mode,
        profil: e.profil,
        axe: r?.axe ?? null,
        axeParDefaut: e.axe === null,
        glissement: r?.glissement ?? null,
        valeur: e.valeurs[e.mode],
        valeurLue: valeur !== null && !Number.isNaN(valeur) ? valeur : null,
        tranches: e.tranches,
        tranchesEffectives,
        pointFixeClique: !!e.pointFixe,
        sommets: k.bilan?.sommets ?? null,
        pliees: k.bilan?.pliees ?? 0,
        composantPartage: k.bilan?.composantPartage ?? false,
        pret: !ctx.lecture && !!k.modele,
      },
    };
  },
};

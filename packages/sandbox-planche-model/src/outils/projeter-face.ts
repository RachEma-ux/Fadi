/**
 * Outil « Projeter sur une face » (famille F02 Modification, lot 5 ; maquette `f02-lot5a-projeter.png`, validée sous la
 * délégation de Roch le 30 novembre 2026, point 85) — machine pure.
 *
 * Arêtes, faces ou objets présélectionnés ; le survol d'une face en donne l'aperçu, un clic la choisit comme cible.
 * Direction (perpendiculaire à la face, ou direction de la vue au moment du clic) et résultat (groupe d'arêtes posé sur la
 * face, qui reste intacte, ou arêtes tracées dans la face) se règlent dans le panneau, sans raccourci. Entrée ou le
 * bouton appliquent en un pas ; Échap rechoisit la face, puis quitte.
 */
import type { Id, Modele } from "../geometrie-libre.js";
import {
  type DirectionProjection,
  type Projection,
  type ResultatProjection,
  ERREUR_PROJETER_SELECTION,
  ErreurProjeter,
  projeterSurFace,
} from "../projeter-face-f02.js";
import { type Vec3, normalize } from "../vecteur.js";
import { messageErreur } from "./commun-formes.js";
import { enLocal, idsSelectionnables, selectionValide, viseeElement } from "./commun-modif.js";
import { aretesBougees } from "./etirer.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { accord } from "@parcours/core-geometry/accord";

export const ID_PROJETER_FACE = "projeter-face";

export interface EtatProjeterFace {
  readonly direction: DirectionProjection;
  readonly resultat: ResultatProjection;
  /** Face cible cliquée (contexte d'édition). */
  readonly face: Id | null;
  /** Direction de la vue au clic (contexte d'édition). */
  readonly vue: Vec3 | null;
  /** Face survolée et direction de la vue au survol (aperçu avant le clic). */
  readonly survol: { readonly face: Id; readonly vue: Vec3 } | null;
  readonly erreur: string | null;
  readonly note: string | null;
}

const initial = (): EtatProjeterFace => ({ direction: "face", resultat: "groupe", face: null, vue: null, survol: null, erreur: null, note: null });

export const CONSIGNES_PROJETER_FACE = {
  selection: ERREUR_PROJETER_SELECTION,
  face: "Projeter sur une face : cliquez la face cible ; aperçu en bleu. Entrée ou Projeter : appliquer.",
  pret: "Projeter sur une face : aperçu en bleu. Entrée ou Projeter : appliquer ; Échap : rechoisir la face.",
  cible: "Cliquez une face du contexte d'édition comme cible.",
} as const;

const optionsDans = (ctx: ContexteOutil) => (ctx.dans !== undefined ? { dans: ctx.dans } : {});
const directionLocale = (ctx: ContexteOutil, r: Rayon): Vec3 => normalize(enLocal(ctx).vecteur(r.origine, r.direction));

interface Calcul {
  readonly projection: Projection | null;
  readonly modele: Modele | null;
  readonly selection: readonly Id[];
  readonly erreur: string | null;
}

function calculer(e: EtatProjeterFace, ctx: ContexteOutil, face: Id | null, vue: Vec3 | null): Calcul {
  const vide: Calcul = { projection: null, modele: null, selection: [], erreur: null };
  const sel = selectionValide(ctx);
  if (!face || !sel.length) return vide;
  try {
    const r = projeterSurFace(ctx.modele, sel, face, { direction: e.direction, ...(vue ? { vue } : {}), resultat: e.resultat }, optionsDans(ctx));
    const selection = r.extra.occurrence ? [r.extra.occurrence] : idsSelectionnables(r.rapport.crees);
    return { projection: r.extra, modele: r.modele, selection, erreur: null };
  } catch (err) {
    return { ...vide, erreur: err instanceof ErreurProjeter ? err.message : messageErreur(err) };
  }
}

const calculCourant = (e: EtatProjeterFace, ctx: ContexteOutil): Calcul =>
  e.face ? calculer(e, ctx, e.face, e.vue) : e.survol ? calculer(e, ctx, e.survol.face, e.survol.vue) : calculer(e, ctx, null, null);

function appliquer(e: EtatProjeterFace, ctx: ContexteOutil): Transition<EtatProjeterFace> {
  if (ctx.lecture || !e.face) return { etat: e };
  const k = calculer(e, ctx, e.face, e.vue);
  if (k.erreur) return { etat: { ...e, erreur: k.erreur, note: null } };
  if (!k.modele || !k.projection) return { etat: e };
  return {
    etat: { ...e, face: null, vue: null, survol: null, erreur: null, note: `Projeter sur une face : ${accord(k.projection.projetees, "arête projetée", "arêtes projetées")}, ${accord(k.projection.coupees, "coupée")} au bord.` },
    modele: k.modele,
    operation: "Projeter sur une face",
    selection: k.selection,
  };
}

export const machineProjeterFace: MachineOutil<EtatProjeterFace> = {
  id: ID_PROJETER_FACE,
  initial,
  traiter(e, ev, ctx): Transition<EtatProjeterFace> {
    switch (ev.genre) {
      case "survol": {
        if (e.face) return { etat: e };
        const { cible } = viseeElement(ctx, ev);
        const survol = cible?.genre === "face" ? { face: cible.id, vue: directionLocale(ctx, ev.rayon) } : null;
        if (survol?.face === e.survol?.face && !!survol === !!e.survol) return { etat: e };
        return { etat: { ...e, survol } };
      }
      case "clic": {
        if (!selectionValide(ctx).length) return { etat: { ...e, erreur: null, note: ERREUR_PROJETER_SELECTION } };
        const { cible } = viseeElement(ctx, ev);
        if (cible?.genre !== "face") return { etat: { ...e, erreur: null, note: CONSIGNES_PROJETER_FACE.cible } };
        return { etat: { ...e, face: cible.id, vue: directionLocale(ctx, ev.rayon), survol: null, erreur: null, note: null } };
      }
      case "touche":
        if (ev.etat === "enfoncee" && ev.touche === "Entree") return appliquer(e, ctx);
        return { etat: e };
      case "echap":
        if (e.face || e.erreur || e.note) return { etat: { ...e, face: null, vue: null, erreur: null, note: null } };
        return { etat: initial(), outilPrecedent: true };
      default:
        return { etat: e };
    }
  },
  configurer(e, option, valeur, ctx): Transition<EtatProjeterFace> {
    if (option === "direction" && (valeur === "face" || valeur === "vue")) return { etat: { ...e, direction: valeur, erreur: null } };
    if (option === "resultat" && (valeur === "groupe" || valeur === "dans")) return { etat: { ...e, resultat: valeur, erreur: null } };
    if (option === "appliquer") return appliquer(e, ctx);
    if (option === "annuler") return { etat: { ...e, face: null, vue: null, erreur: null, note: null } };
    return { etat: e };
  },
  vue(e, ctx): VueOutil {
    const sel = selectionValide(ctx);
    const k = calculCourant(e, ctx);
    const pointilles = k.modele ? aretesBougees(ctx, k.modele) : [];
    const p = k.projection;
    const consigne = (() => {
      if (!sel.length) return CONSIGNES_PROJETER_FACE.selection;
      if (k.erreur) return k.erreur;
      if (!e.face) return CONSIGNES_PROJETER_FACE.face;
      return CONSIGNES_PROJETER_FACE.pret;
    })();
    const face = e.face ?? e.survol?.face ?? null;
    return {
      consigne,
      mesures: null,
      inference: null,
      apercu: { lignes: [], faces: [], ...(pointilles.length ? { pointilles } : {}) },
      selection: ctx.selection,
      survol: face ? [face] : [],
      erreur: e.erreur,
      ...(e.note ? { note: e.note } : {}),
      projeterFace: {
        direction: e.direction,
        resultat: e.resultat,
        faceChoisie: !!e.face,
        aire: p?.aire ?? null,
        pente: p?.pente ?? null,
        projetees: p?.projetees ?? null,
        coupees: p?.coupees ?? null,
        distance: p?.distance ?? null,
        pret: !ctx.lecture && !!e.face && !!k.modele,
      },
    };
  },
};

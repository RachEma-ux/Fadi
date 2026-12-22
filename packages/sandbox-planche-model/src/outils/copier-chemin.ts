/**
 * Outil « Copier le long d'un chemin » (famille F02 Modification, lot 3 ; maquettes `f02-lot3a-chemin-pas.png`,
 * `f02-lot3b-chemin-nombre.png`, `f02-lot3c-chemin-ajuste.png`, validées sous la délégation de Roch le 30 novembre 2026,
 * point 76) — machine pure.
 *
 * Objets présélectionnés ; un clic sur une arête prend sa chaîne continue, un clic sur une face son contour. Ensuite, un
 * clic choisit un autre point de base (par défaut le centre bas de la sélection). Répartition (par pas, par nombre,
 * ajustée) et orientation (selon le chemin, fixe) se règlent dans le panneau, sans raccourci ; Mesures donne la valeur du
 * mode et l'applique. Entrée ou le bouton appliquent en un pas ; Annuler ou Échap rechoisissent le chemin, puis Échap quitte.
 */
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { saisieDuProjet } from "../saisie-projet.js";
import {
  type BilanCopierChemin,
  type CheminCopie,
  type OrientationChemin,
  type RepartitionChemin,
  ERREUR_CHEMIN_NOMBRE,
  ERREUR_CHEMIN_SELECTION,
  ErreurCopierChemin,
  REPARTITIONS_CHEMIN,
  baseParDefaut,
  cheminDepuisArete,
  cheminDepuisFace,
  copierLeLongDuChemin,
  longueurChemin,
} from "../copier-chemin-f02.js";
import { type Vec3, add, v3 } from "../vecteur.js";
import { axesDeSaisie, messageErreur } from "./commun-formes.js";
import { enLocal, selectionValide, viseeElement } from "./commun-modif.js";
import { aretesBougees } from "./etirer.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { depuisContexteEdition } from "./selection.js";
import { accord } from "@parcours/core-geometry/accord";

export const ID_COPIER_CHEMIN = "copier-chemin";

export interface EtatCopierChemin {
  readonly repartition: RepartitionChemin;
  /** Valeur de chaque mode, telle que tapée (pas, nombre, pas maximal) ; vide tant que rien n'est saisi. */
  readonly valeurs: Readonly<Record<RepartitionChemin, string>>;
  readonly orientation: OrientationChemin;
  readonly chemin: CheminCopie | null;
  /** Point de base cliqué (contexte d'édition) ; `null` : centre bas de la sélection. */
  readonly base: Vec3 | null;
  readonly curseur: Vec3 | null;
  readonly inference: Inference | null;
  readonly erreur: string | null;
  readonly note: string | null;
}

const initial = (): EtatCopierChemin => ({
  repartition: "pas",
  valeurs: { pas: "", nombre: "", ajuste: "" },
  orientation: "chemin",
  chemin: null,
  base: null,
  curseur: null,
  inference: null,
  erreur: null,
  note: null,
});

export const CONSIGNES_COPIER_CHEMIN = {
  selection: "Copier le long d'un chemin : sélectionnez d'abord les objets à copier.",
  chemin: "Copier le long d'un chemin : cliquez une arête du chemin (sa chaîne continue) ou une face (son contour).",
  cible: "Cliquez une arête ou une face pour donner le chemin.",
  valeur: { pas: "Copier le long d'un chemin : tapez un pas.", nombre: "Copier le long d'un chemin : tapez le nombre d'objets, original compris.", ajuste: "Copier le long d'un chemin : tapez un pas maximal." },
} as const;

const LIBELLES: Readonly<Record<RepartitionChemin, string>> = { pas: "Pas", nombre: "Nombre", ajuste: "Pas maximal" };
const f2 = (x: number, sep: "." | ",") => x.toFixed(2).replace(".", sep);
const optionsDans = (ctx: ContexteOutil) => (ctx.dans !== undefined ? { dans: ctx.dans } : {});

/** Valeur du mode : nombre entier pour « par nombre », sinon longueur (mètres par défaut du projet). */
function lireValeur(e: EtatCopierChemin, ctx: ContexteOutil): number | null {
  const t = e.valeurs[e.repartition].trim();
  if (t === "") return null;
  if (e.repartition === "nombre") return /^\d+$/.test(t) ? Number(t) : NaN;
  const r = analyserSaisie(t, { ...saisieDuProjet(ctx.modele), attendu: "longueur", separateurDecimal: ctx.separateurDecimal });
  return r.genre === "longueur" ? r.valeur : NaN;
}

function viser(ctx: ContexteOutil, rayon: Rayon, tolerance: number): { point: Vec3; inference: Inference } {
  const i = inferer({ rayon, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...axesDeSaisie(ctx) });
  return { point: enLocal(ctx).point(i.point), inference: i };
}

interface Calcul {
  readonly bilan: BilanCopierChemin | null;
  readonly modele: import("../geometrie-libre.js").Modele | null;
  readonly erreur: string | null;
  readonly base: Vec3 | null;
}

function calculer(e: EtatCopierChemin, ctx: ContexteOutil): Calcul {
  const sel = selectionValide(ctx);
  const base = e.base ?? baseParDefaut(ctx.modele, sel, optionsDans(ctx));
  const vide: Calcul = { bilan: null, modele: null, erreur: null, base };
  const valeur = lireValeur(e, ctx);
  if (!e.chemin || !base || valeur === null) return vide;
  if (Number.isNaN(valeur)) return { ...vide, erreur: e.repartition === "nombre" ? ERREUR_CHEMIN_NOMBRE : `Saisie « ${e.valeurs[e.repartition]} » non reconnue : une longueur est attendue.` };
  try {
    const r = copierLeLongDuChemin(ctx.modele, sel, e.chemin, { ...optionsDans(ctx), repartition: e.repartition, valeur, orientation: e.orientation, base, separateurDecimal: ctx.separateurDecimal });
    return { bilan: r.extra, modele: r.modele, erreur: null, base };
  } catch (err) {
    return { ...vide, erreur: err instanceof ErreurCopierChemin ? err.message : messageErreur(err) };
  }
}

function appliquer(e: EtatCopierChemin, ctx: ContexteOutil, k: Calcul): Transition<EtatCopierChemin> {
  if (ctx.lecture) return { etat: e };
  if (k.erreur) return { etat: { ...e, erreur: k.erreur, note: null } };
  if (!k.modele || !k.bilan) return { etat: e };
  return {
    etat: { ...e, chemin: null, base: null, erreur: null, note: `Copier le long d'un chemin : ${accord(k.bilan.copies, "copie posée.", "copies posées.")}` },
    modele: k.modele,
    operation: "Copier le long d'un chemin",
    selection: k.bilan.selection,
  };
}

export const machineCopierChemin: MachineOutil<EtatCopierChemin> = {
  id: ID_COPIER_CHEMIN,
  initial,
  traiter(e, ev, ctx): Transition<EtatCopierChemin> {
    switch (ev.genre) {
      case "survol": {
        const v = viser(ctx, ev.rayon, ev.tolerance);
        return { etat: { ...e, curseur: v.point, inference: v.inference } };
      }
      case "clic": {
        if (!selectionValide(ctx).length) return { etat: { ...e, erreur: null, note: ERREUR_CHEMIN_SELECTION } };
        if (!e.chemin) {
          const { cible } = viseeElement(ctx, ev);
          try {
            if (cible?.genre === "arete") return { etat: { ...e, chemin: cheminDepuisArete(ctx.modele, cible.id, optionsDans(ctx)), erreur: null, note: null } };
            if (cible?.genre === "face") return { etat: { ...e, chemin: cheminDepuisFace(ctx.modele, cible.id, optionsDans(ctx)), erreur: null, note: null } };
          } catch (err) {
            return { etat: { ...e, erreur: err instanceof ErreurCopierChemin ? err.message : messageErreur(err) } };
          }
          return { etat: { ...e, erreur: null, note: CONSIGNES_COPIER_CHEMIN.cible } };
        }
        const { point } = viser(ctx, ev.rayon, ev.tolerance);
        return { etat: { ...e, base: point, erreur: null, note: null } };
      }
      case "saisie": {
        const suivant = { ...e, valeurs: { ...e.valeurs, [e.repartition]: ev.texte.trim() }, erreur: null };
        if (!e.chemin) return { etat: suivant };
        return appliquer(suivant, ctx, calculer(suivant, ctx));
      }
      case "touche":
        if (ev.etat === "enfoncee" && ev.touche === "Entree") return appliquer(e, ctx, calculer(e, ctx));
        return { etat: e };
      case "echap":
        if (e.chemin || e.base || e.erreur || e.note) return { etat: { ...e, chemin: null, base: null, erreur: null, note: null } };
        return { etat: initial(), outilPrecedent: true };
      default:
        return { etat: e };
    }
  },
  configurer(e, option, valeur, ctx): Transition<EtatCopierChemin> {
    if (option === "repartition" && (REPARTITIONS_CHEMIN as readonly string[]).includes(valeur)) return { etat: { ...e, repartition: valeur as RepartitionChemin, erreur: null } };
    if (option === "valeur") return { etat: { ...e, valeurs: { ...e.valeurs, [e.repartition]: valeur }, erreur: null } };
    if (option === "orientation" && (valeur === "chemin" || valeur === "fixe")) return { etat: { ...e, orientation: valeur, erreur: null } };
    if (option === "appliquer") return appliquer(e, ctx, calculer(e, ctx));
    if (option === "annuler") return { etat: { ...e, chemin: null, base: null, erreur: null, note: null } };
    return { etat: e };
  },
  vue(e, ctx): VueOutil {
    const sep = ctx.separateurDecimal;
    const M = depuisContexteEdition(ctx);
    const sel = selectionValide(ctx);
    const k = calculer(e, ctx);
    const lignes: Vec3[][] = [];
    const pointilles: Vec3[][] = [];
    const longueur = e.chemin ? longueurChemin(e.chemin) : null;
    if (e.chemin) {
      const p = e.chemin.ferme ? [...e.chemin.points, e.chemin.points[0]!] : [...e.chemin.points];
      lignes.push(p.map(M));
    }
    if (k.base) {
      const d = 0.15;
      lignes.push([M(add(k.base, v3(-d, 0, 0))), M(add(k.base, v3(d, 0, 0)))], [M(add(k.base, v3(0, -d, 0))), M(add(k.base, v3(0, d, 0)))]);
    }
    if (k.modele) pointilles.push(...aretesBougees(ctx, k.modele));
    const b = k.bilan;
    const consigne = (() => {
      if (!sel.length) return CONSIGNES_COPIER_CHEMIN.selection;
      if (!e.chemin) return CONSIGNES_COPIER_CHEMIN.chemin;
      if (k.erreur) return `Copier le long d'un chemin : ${k.erreur}`;
      if (!b) return CONSIGNES_COPIER_CHEMIN.valeur[e.repartition];
      if (e.repartition === "pas") return `Copier le long d'un chemin : ${b.copies} copies au pas de ${f2(b.entraxe, sep)} m sur ${f2(b.longueur, sep)} m (reste ${f2(b.reste, sep)} m). Tapez un pas ; Entrée : appliquer.`;
      if (e.repartition === "nombre") return `Copier le long d'un chemin : ${b.copies + 1} objets sur ${b.ferme ? "le contour fermé" : "le chemin"} de ${f2(b.longueur, sep)} m (entraxe ${f2(b.entraxe, sep)} m). Entrée : appliquer.`;
      return `Copier le long d'un chemin : ${b.copies} copies, entraxe ajusté ${f2(b.entraxe, sep)} m sur ${f2(b.longueur, sep)} m. Entrée : appliquer.`;
    })();
    return {
      consigne,
      mesures: { libelle: LIBELLES[e.repartition], valeur: e.valeurs[e.repartition], saisie: { ...saisieDuProjet(ctx.modele), attendu: e.repartition === "nombre" ? "segments" : "longueur", separateurDecimal: sep } },
      inference: e.inference,
      apercu: { lignes, faces: [], ...(pointilles.length ? { pointilles } : {}) },
      selection: ctx.selection,
      survol: [],
      erreur: e.erreur,
      ...(e.note ? { note: e.note } : {}),
      copierChemin: {
        repartition: e.repartition,
        valeur: e.valeurs[e.repartition],
        orientation: e.orientation,
        cheminChoisi: !!e.chemin,
        longueur: b?.longueur ?? longueur,
        aretes: e.chemin?.aretes ?? 0,
        ferme: e.chemin?.ferme ?? false,
        copies: b?.copies ?? null,
        entraxe: b?.entraxe ?? null,
        reste: b?.reste ?? null,
        baseCliquee: !!e.base,
        pret: !ctx.lecture && !!k.modele,
      },
    };
  },
};

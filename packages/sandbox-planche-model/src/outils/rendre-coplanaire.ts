/**
 * Outil « Rendre coplanaire » (famille F02 Modification, lot 1c, D1-F2-066 ; maquette `f02-lot1c-coplanaire.png`
 * validée par Roch le 29 novembre 2026, point 23) — machine pure.
 *
 * Agit sur les sommets de la sélection (faces, arêtes, sommets du contexte d'édition). Plan visé : plan moyen des
 * sommets (par défaut), plan d'une face désignée d'un clic, ou plan horizontal à une altitude saisie. L'aperçu montre le
 * plan en pointillé bleu et le déplacement de chaque sommet ; Entrée (ou le bouton du panneau) applique en un pas, les
 * faces voisines qui ne restent pas planes sont pliées. Échap annule l'aperçu, puis quitte l'outil. Un composant posé
 * plusieurs fois change partout (une seule définition, décision de Roch du 29.11).
 */
import { type Id, contexte } from "../geometrie-libre.js";
import { type ModePlan, type PlanVise, ErreurCoplanaire, MODES_PLAN, apercuCoplanaire, planMoyen, rendreCoplanaire, sommetsDeLaSelection } from "../modification-f02.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { saisieDuProjet } from "../saisie-projet.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "../vecteur.js";
import { messageErreur } from "./commun-formes.js";
import { enLocal, idsSelectionnables, selectionValide, viseeElement } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Transition, VueOutil } from "./machine.js";
import { depuisContexteEdition } from "./selection.js";
import { accord } from "@parcours/core-geometry/accord";

export const ID_RENDRE_COPLANAIRE = "rendre-coplanaire";

export interface EtatRendreCoplanaire {
  readonly mode: ModePlan;
  /** Altitude saisie (texte du champ du panneau), en mètres. */
  readonly altitude: string;
  /** Plan de la face désignée (contexte d'édition) et son id, en mode « face ». */
  readonly face: { readonly id: Id; readonly plan: PlanVise } | null;
  readonly erreur: string | null;
  readonly note: string | null;
  /** Aperçu abandonné (Annuler, Échap) : plus de flèches, Entrée n'applique rien, jusqu'au prochain choix du plan. */
  readonly abandonne: boolean;
}

const initial = (): EtatRendreCoplanaire => ({ mode: "moyen", altitude: "0,00", face: null, erreur: null, note: null, abandonne: false });

export const CONSIGNE_COPLANAIRE_ABANDONNE = "Rendre coplanaire : aperçu abandonné. Choisissez le plan visé ou désignez une face ; Échap : quitter.";

export const MESSAGES_COPLANAIRE: Readonly<Record<ErreurCoplanaire["cle"], string>> = {
  sommets: "Sélectionnez au moins trois sommets (une face, ou des faces et des arêtes) avant de les rendre coplanaires.",
  "plan-moyen": "Les sommets sont alignés : aucun plan moyen unique. Désignez une face ou saisissez une altitude.",
  face: "Désignez d'un clic la face dont le plan est visé.",
  altitude: "Altitude invalide : tapez une valeur en mètres, par exemple 0,00 ou -0,15.",
};

/** Altitude saisie (mètres, signe permis) ; `null` si illisible. */
export function lireAltitude(texte: string, ctx: ContexteOutil): number | null {
  const t = texte.trim();
  const negatif = t.startsWith("-");
  const corps = negatif || t.startsWith("+") ? t.slice(1).trim() : t;
  if (corps === "") return null;
  // Le champ est en mètres (unité affichée « m ») : un nombre nu se lit en mètres, quelle que soit l'unité de saisie du projet.
  const r = analyserSaisie(corps, { ...saisieDuProjet(ctx.modele), uniteModele: "m", attendu: "longueur", separateurDecimal: ctx.separateurDecimal });
  return r.genre === "longueur" ? (negatif ? -r.valeur : r.valeur) : null;
}

/** Plan visé dans le contexte d'édition, selon le mode ; lève `ErreurCoplanaire` sans plan possible. */
function planVise(e: EtatRendreCoplanaire, ctx: ContexteOutil, sommets: readonly Id[]): PlanVise {
  if (e.mode === "face") {
    if (!e.face) throw new ErreurCoplanaire("face");
    return e.face.plan;
  }
  if (e.mode === "altitude") {
    const z = lireAltitude(e.altitude, ctx);
    if (z === null) throw new ErreurCoplanaire("altitude");
    const L = enLocal(ctx);
    const o = L.point(v3(0, 0, z));
    return { point: o, normale: normalize(cross(L.vecteur(o, v3(1, 0, 0)), L.vecteur(o, v3(0, 1, 0)))) };
  }
  const c = contexte(ctx.modele, ctx.dans);
  return planMoyen(sommets.map((s) => c.sommets[s]?.position).filter((p): p is Vec3 => !!p));
}

/** Nombre d'occurrences de la définition éditée (composant posé plusieurs fois : toutes changent). */
function occurrencesDuContexte(ctx: ContexteOutil): number {
  if (ctx.dans === undefined) return 1;
  const toutes = [ctx.modele.racine, ...Object.values(ctx.modele.definitions).map((d) => d.contenu)].flatMap((c) => Object.values(c.occurrences));
  const def = toutes.find((o) => o.id === ctx.dans)?.definition;
  return def ? toutes.filter((o) => o.definition === def).length : 1;
}

interface Calcul {
  readonly sommets: readonly Id[];
  readonly plan: PlanVise | null;
  readonly positions: ReadonlyMap<Id, Vec3>;
  readonly deplaces: number;
  readonly maximum: number;
  readonly pliees: number;
  readonly erreur: string | null;
}

/** Aperçu complet : sommets, plan, positions, et faces pliées (calculées sur une copie, sans rien modifier). */
function calculer(e: EtatRendreCoplanaire, ctx: ContexteOutil): Calcul {
  const sommets = sommetsDeLaSelection(ctx.modele, selectionValide(ctx), { ...(ctx.dans !== undefined ? { dans: ctx.dans } : {}) });
  const vide = { sommets, plan: null, positions: new Map(), deplaces: 0, maximum: 0, pliees: 0 };
  try {
    if (sommets.length < 3) throw new ErreurCoplanaire("sommets");
    const plan = planVise(e, ctx, sommets);
    const o = ctx.dans !== undefined ? { dans: ctx.dans } : {};
    const a = apercuCoplanaire(ctx.modele, sommets, plan, o);
    let pliees = 0;
    if (a.deplaces > 0) pliees = rendreCoplanaire(ctx.modele, sommets, plan, o).extra.pliees;
    return { sommets, plan, positions: a.positions, deplaces: a.deplaces, maximum: a.maximum, pliees, erreur: null };
  } catch (err) {
    return { ...vide, erreur: err instanceof ErreurCoplanaire ? MESSAGES_COPLANAIRE[err.cle] : messageErreur(err) };
  }
}

const mm = (m: number) => Math.round(m * 1000);
const LIBELLES_PLAN: Readonly<Record<ModePlan, string>> = { moyen: "le plan moyen", face: "le plan de la face désignée", altitude: "le plan horizontal" };

function appliquer(e: EtatRendreCoplanaire, ctx: ContexteOutil): Transition<EtatRendreCoplanaire> {
  if (ctx.lecture || e.abandonne) return { etat: e };
  const k = calculer(e, ctx);
  if (k.erreur || !k.plan) return { etat: { ...e, erreur: k.erreur, note: null } };
  if (k.deplaces === 0) return { etat: { ...e, erreur: null, note: "Les sommets sont déjà coplanaires : rien n'est modifié." } };
  try {
    const r = rendreCoplanaire(ctx.modele, k.sommets, k.plan, ctx.dans !== undefined ? { dans: ctx.dans } : {});
    const note = `Rendre coplanaire : ${accord(r.extra.deplaces, "sommet déplacé", "sommets déplacés")} (${mm(r.extra.maximum)} mm au plus), ${accord(r.extra.pliees, "face voisine pliée", "faces voisines pliées")}.`;
    const crees = idsSelectionnables(r.rapport.crees);
    return { etat: { ...e, erreur: null, note, face: null }, modele: r.modele, operation: "Rendre coplanaire", ...(crees.length ? { selection: [...ctx.selection, ...crees] } : {}) };
  } catch (err) {
    return { etat: { ...e, erreur: messageErreur(err), note: null } };
  }
}

/** Annuler (bouton du panneau) ou Échap : l'aperçu est abandonné, rien n'est modifié. */
const abandonner = (e: EtatRendreCoplanaire): EtatRendreCoplanaire => ({ ...e, face: null, erreur: null, note: null, abandonne: true });

export const machineRendreCoplanaire: MachineOutil<EtatRendreCoplanaire> = {
  id: ID_RENDRE_COPLANAIRE,
  initial,
  traiter(etat, ev, ctx): Transition<EtatRendreCoplanaire> {
    switch (ev.genre) {
      case "clic": {
        const { el, cible } = viseeElement(ctx, ev);
        if (etat.mode === "face") {
          // Plan d'une face désignée (clic) : face de n'importe quel contexte, ramenée au contexte d'édition.
          if (!el || el.genre !== "face") return { etat: { ...etat, erreur: MESSAGES_COPLANAIRE.face, note: null } };
          const L = enLocal(ctx);
          const p0 = el.exterieur[0] as Vec3;
          const o = L.point(p0);
          const u = normalize(sub(el.exterieur[1] as Vec3, p0));
          const w = cross(el.normale, u);
          return { etat: { ...etat, face: { id: el.id, plan: { point: o, normale: normalize(cross(L.vecteur(p0, u), L.vecteur(p0, w))) } }, erreur: null, note: null, abandonne: false } };
        }
        // Sans sélection utilisable, le clic choisit la face visée (comme les autres outils de modification).
        if (cible && cible.genre === "face" && sommetsDeLaSelection(ctx.modele, selectionValide(ctx), ctx.dans !== undefined ? { dans: ctx.dans } : {}).length < 3) {
          return { etat: { ...etat, erreur: null, note: null, abandonne: false }, selection: [cible.id] };
        }
        return { etat };
      }
      case "touche":
        if (ev.touche === "Entree" && ev.etat === "enfoncee") return appliquer(etat, ctx);
        return { etat };
      case "echap": {
        // Échap abandonne d'abord l'aperçu (ou la face désignée, le message), puis quitte l'outil.
        const k = etat.abandonne ? null : calculer(etat, ctx);
        if (!etat.abandonne && (etat.face || etat.erreur || etat.note || (k && !k.erreur && k.deplaces > 0))) return { etat: abandonner(etat) };
        return { etat: initial(), outilPrecedent: true };
      }
      default:
        return { etat };
    }
  },
  configurer(etat, option, valeur, ctx): Transition<EtatRendreCoplanaire> {
    if (option === "plan" && (MODES_PLAN as readonly string[]).includes(valeur)) return { etat: { ...etat, mode: valeur as ModePlan, erreur: null, note: null, abandonne: false } };
    if (option === "altitude") return { etat: { ...etat, mode: "altitude", altitude: valeur, erreur: null, note: null, abandonne: false } };
    if (option === "appliquer") return appliquer(etat, ctx);
    if (option === "annuler") return { etat: abandonner(etat) };
    return { etat };
  },
  vue(etat, ctx): VueOutil {
    const k: Calcul = etat.abandonne
      ? { sommets: sommetsDeLaSelection(ctx.modele, selectionValide(ctx), { ...(ctx.dans !== undefined ? { dans: ctx.dans } : {}) }), plan: null, positions: new Map(), deplaces: 0, maximum: 0, pliees: 0, erreur: null }
      : calculer(etat, ctx);
    const M = depuisContexteEdition(ctx);
    const c = (() => {
      try {
        return contexte(ctx.modele, ctx.dans);
      } catch {
        return null;
      }
    })();
    const fleches: Vec3[][] = [];
    const etiquettes: { point: Vec3; texte: string }[] = [];
    const pointilles: Vec3[][] = [];
    if (c && k.plan && !k.erreur) {
      const n = normalize(k.plan.normale);
      const mondes: Vec3[] = [];
      for (const s of k.sommets) {
        const p = c.sommets[s]?.position;
        const q = k.positions.get(s);
        if (!p || !q) continue;
        const P = M(p);
        const Q = M(q);
        mondes.push(Q);
        const d = dot(sub(q, p), n);
        if (len(sub(Q, P)) > 1e-9) fleches.push([P, Q]);
        if (Math.abs(d) >= 0.0005) etiquettes.push({ point: P, texte: `${d > 0 ? "+" : "−"}${Math.abs(mm(d))} mm` });
      }
      // Contour du plan visé : enveloppe des sommets projetés, élargie de 10 %.
      if (mondes.length >= 3) {
        const g = scale(mondes.reduce((a, b) => add(a, b), v3(0, 0, 0)), 1 / mondes.length);
        const anneau = mondes.map((p) => add(g, scale(sub(p, g), 1.1)));
        const nm = normalize(sub(M(add(k.plan.point, n)), M(k.plan.point)));
        const u0 = sub(anneau[0] as Vec3, g);
        const u = len(u0) < 1e-12 ? v3(1, 0, 0) : normalize(u0);
        const w = cross(nm, u);
        anneau.sort((a, b) => Math.atan2(dot(sub(a, g), w), dot(sub(a, g), u)) - Math.atan2(dot(sub(b, g), w), dot(sub(b, g), u)));
        pointilles.push([...anneau, anneau[0] as Vec3]);
      }
    }
    const occurrences = occurrencesDuContexte(ctx);
    const consigne = etat.abandonne
      ? CONSIGNE_COPLANAIRE_ABANDONNE
      : k.erreur
      ? `Rendre coplanaire : ${k.erreur}`
      : `Rendre coplanaire : ${k.deplaces} sommets déplacés (${mm(k.maximum)} mm au plus) vers ${LIBELLES_PLAN[etat.mode]}. Entrée : appliquer.`;
    return {
      consigne,
      mesures: null,
      inference: null,
      apercu: { lignes: fleches, faces: [], ...(pointilles.length ? { pointilles } : {}), ...(etiquettes.length ? { etiquettes } : {}) },
      selection: ctx.selection,
      survol: etat.face ? [etat.face.id] : [],
      erreur: etat.erreur,
      ...(etat.note ? { note: etat.note } : {}),
      coplanaire: {
        mode: etat.mode,
        altitude: etat.altitude,
        faceDesignee: etat.face !== null,
        sommets: k.sommets.length,
        deplaces: k.deplaces,
        maximum: k.maximum,
        pliees: k.pliees,
        composantPartage: occurrences > 1,
        pret: !etat.abandonne && !k.erreur && k.deplaces > 0 && !ctx.lecture,
      },
    };
  },
};

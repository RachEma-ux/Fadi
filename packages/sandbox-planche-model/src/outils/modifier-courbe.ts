/**
 * Outil « Modifier la courbe » (F03 Surfaces libres, lot 2 ; maquettes `f03-lot2a-deplacer.png`, `f03-lot2b-points.png`,
 * `f03-lot2c-refus.png`, `f03-lot2d-telephone.png`, point 81 validé le 30.11.2026) — machine pure.
 *
 * - Courbe choisie : la courbe libre sélectionnée est prise d'emblée ; sinon un clic sur une courbe libre la choisit
 *   (décision 5). Elle montre ses points et ses poignées.
 * - Glisser un point : il bouge, ses poignées le suivent. Glisser une poignée : l'autre poignée d'un point lisse reste
 *   alignée et garde sa longueur (décision 1). Juste après, une distance tapée au champ Mesures refait le geste à cette
 *   distance exacte, dans la direction tirée (le pas est remplacé).
 * - Clic sur la courbe entre deux points : ajoute un point (la forme ne bouge pas). Clic sur un point : le choisit ;
 *   Suppr ou Retour arrière le retire. Double-clic sur un point : angle ↔ lisse (Bézier, décision 2).
 * - Chaque geste fait un pas « Modifier la courbe ». Refus motivés sans rien changer : courbe qui se croiserait, courbe
 *   figée, courbe qui borde un volume (décision 3). Ouvrir ou fermer une courbe reste hors du lot (décision 4).
 * - Échap, clic dans le vide ou « Terminer » quittent la courbe ; l'outil reste actif.
 * - Au téléphone : boutons « Angle / lisse », « Retirer le point », « Terminer » (option `edition`).
 */
import {
  type ControleCourbe,
  ajouterPoint,
  basculerPoint,
  deplacerPoignee,
  deplacerPoint,
  echantillonner,
  plusProcheSurCourbe,
  pointsDuControle,
  retirerPoint,
  segmentsMinimum,
  transformerControle,
} from "../courbes-libres.js";
import { type Id, type Modele, MSG_MODIFIER_FIGEE, contexte, courbeLibreDeLaSelection, matriceChemin, modifierCourbe, transformerNormale } from "../geometrie-libre.js";
import type { Inference } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, dist, dot, len, normalize, scale, sub } from "../vecteur.js";
import { contexteSaisie, formaterNombre, intersectionRayonPlan, messageErreur, viserSurPlan } from "./commun-formes.js";
import { selectionValide, viseeElement } from "./commun-modif.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, OptionOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { cheminContexte, depuisContexteEdition, etapeCatalogue, optionsDans, versContexteEdition } from "./selection.js";

export const ID_MODIFIER_COURBE = "modifier-courbe";
export const ACTIONS_EDITION = ["basculer", "retirer", "terminer"] as const;
export type ActionEdition = (typeof ACTIONS_EDITION)[number];
export const OPERATION_MODIFIER_COURBE = "Modifier la courbe";
export const MSG_CHOISIR_COURBE = "Cliquez une courbe de Bézier ou une courbe par points.";
export const MSG_DISTANCE_SANS_GESTE = "Tirez d'abord un point ou une poignée, puis tapez la distance.";

const SEUIL_GLISSER_PX = 4;

type GenrePrise = "point" | "entree" | "sortie";

export interface EtatModifierCourbe {
  /** Courbe choisie par un clic ; `null` = la sélection courante, si c'est une courbe libre. */
  readonly courbe: Id | null;
  /** Point choisi (indice dans la définition). */
  readonly choisi: number | null;
  /** Geste en cours : point ou poignée saisi, position courante (monde). */
  readonly prise: { readonly genre: GenrePrise; readonly indice: number; readonly depart: Vec3; readonly position: Vec3; readonly ecran: { x: number; y: number }; readonly tire: boolean } | null;
  readonly ignorerClic: boolean;
  readonly inference: Inference | null;
  readonly texte: string | null;
  readonly erreur: string | null;
  /** Dernier geste de déplacement, refait à une distance tapée tant que rien d'autre n'a changé le modèle. */
  readonly dernier: {
    readonly avant: Modele;
    readonly apres: Modele;
    readonly courbe: Id;
    readonly nouvelle: Id | null;
    readonly controle: ControleCourbe;
    readonly genre: GenrePrise;
    readonly indice: number;
    readonly depart: Vec3;
    readonly direction: Vec3;
    readonly distance: number;
  } | null;
}

const initial = (): EtatModifierCourbe => ({ courbe: null, choisi: null, prise: null, ignorerClic: false, inference: null, texte: null, erreur: null, dernier: null });

/** Courbe active : celle choisie (si elle existe encore), sinon la courbe libre sélectionnée. */
function courbeActive(etat: EtatModifierCourbe, ctx: ContexteOutil): Id | null {
  const c = contexte(ctx.modele, ctx.dans);
  if (etat.courbe !== null) return c.courbes[etat.courbe]?.genre === "libre" ? etat.courbe : null;
  return courbeLibreDeLaSelection(ctx.modele, selectionValide(ctx), optionsDans(ctx));
}

interface Active {
  readonly id: Id;
  /** Définition en coordonnées monde ; `null` = courbe figée. */
  readonly controle: ControleCourbe | null;
  readonly plan: { readonly origine: Vec3; readonly normale: Vec3 };
  /** Courbe droite (points alignés) : sa direction ; son plan de visée est alors celui qui fait face au rayon. */
  readonly droite: Vec3 | null;
  readonly aretes: readonly Id[];
}

function active(etat: EtatModifierCourbe, ctx: ContexteOutil): Active | null {
  const id = courbeActive(etat, ctx);
  if (id === null) return null;
  const k = contexte(ctx.modele, ctx.dans).courbes[id]!;
  const D = depuisContexteEdition(ctx);
  const controle = k.controle ? transformerControle(k.controle, D) : null;
  const o = D(k.centre);
  // Normale du plan : inverse transposée de la transformation du groupe (une échelle non uniforme la tourne).
  const M = ctx.dans !== undefined ? matriceChemin(ctx.modele, cheminContexte(ctx)) : null;
  const n = M ? transformerNormale(M, k.normale) : k.normale;
  const pts = controle ? pointsDuControle(controle) : [];
  const origine = pts[0] ?? o;
  return { id, controle, plan: { origine, normale: len(n) > 0 ? normalize(n) : { x: 0, y: 0, z: 1 } }, droite: directionDroite(pts), aretes: k.aretes };
}

/** Direction d'une suite de points alignés (points et poignées) ; `null` si elle ne l'est pas. */
function directionDroite(pts: readonly Vec3[]): Vec3 | null {
  const a = pts[0];
  if (!a) return null;
  let b = a;
  for (const p of pts) if (dist(p, a) > dist(b, a)) b = p;
  const l = dist(a, b);
  if (l <= 1e-9) return null;
  const u = scale(sub(b, a), 1 / l);
  for (const p of pts) {
    const v = sub(p, a);
    if (len(sub(v, scale(u, dot(v, u)))) > 1e-9 * Math.max(1, l)) return null;
  }
  return u;
}

/**
 * Plan où viser la courbe : son plan ; pour une courbe droite, dont la normale gardée ne dit pas le plan de tracé, le
 * plan qui la contient et fait face au rayon.
 */
function planVise(a: Active, r: Rayon): { readonly origine: Vec3; readonly normale: Vec3 } {
  if (!a.droite) return a.plan;
  const n = sub(r.direction, scale(a.droite, dot(r.direction, a.droite)));
  return len(n) > 1e-9 ? { origine: a.plan.origine, normale: normalize(n) } : a.plan;
}

type Viser = Extract<EvenementOutil, { rayon: unknown }>;

/** Point ou poignée le plus proche du rayon (sur le plan de la courbe), dans la tolérance. */
function prise(a: Active, ev: Viser): { genre: GenrePrise; indice: number; point: Vec3 } | null {
  if (!a.controle) return null;
  const q = intersectionRayonPlan(ev.rayon, planVise(a, ev.rayon));
  if (!q) return null;
  let best: { genre: GenrePrise; indice: number; point: Vec3; d: number } | null = null;
  const voir = (genre: GenrePrise, indice: number, p: Vec3 | undefined) => {
    if (!p) return;
    const d = dist(p, q);
    if (d <= ev.tolerance && (!best || d < best.d - 1e-12)) best = { genre, indice, point: p, d };
  };
  if (a.controle.type === "bezier") a.controle.ancres.forEach((x, i) => voir("point", i, x.point));
  else a.controle.points.forEach((p, i) => voir("point", i, p));
  // Les poignées ne passent qu'après les points (un point couvre sa poignée confondue).
  if (!best && a.controle.type === "bezier") a.controle.ancres.forEach((x, i) => (voir("entree", i, x.entree), voir("sortie", i, x.sortie)));
  const b = best as { genre: GenrePrise; indice: number; point: Vec3 } | null;
  return b ? { genre: b.genre, indice: b.indice, point: b.point } : null;
}

function deplacer(c: ControleCourbe, genre: GenrePrise, i: number, p: Vec3): ControleCourbe {
  return genre === "point" ? deplacerPoint(c, i, p) : deplacerPoignee(c, i, genre, p);
}

/** Applique une définition (monde) à la courbe : un pas, ou un refus motivé sans rien changer. */
function appliquer(
  etat: EtatModifierCourbe,
  ctx: ContexteOutil,
  a: Active,
  controle: ControleCourbe,
  choisi: number | null,
  geste?: { genre: GenrePrise; indice: number; depart: Vec3; position: Vec3 },
): Transition<EtatModifierCourbe> {
  if (ctx.lecture) return { etat: { ...etat, prise: null } };
  try {
    const r = modifierCourbe(ctx.modele, a.id, transformerControle(controle, versContexteEdition(ctx)), optionsDans(ctx));
    const k = r.courbe ? contexte(r.modele, ctx.dans).courbes[r.courbe] : undefined;
    const d = geste ? sub(geste.position, geste.depart) : null;
    const dernier = geste && d && len(d) > 0 && a.controle
      ? { avant: ctx.modele, apres: r.modele, courbe: a.id, nouvelle: r.courbe, controle: a.controle, genre: geste.genre, indice: geste.indice, depart: geste.depart, direction: normalize(d), distance: len(d) }
      : null;
    return {
      etat: { ...etat, courbe: r.courbe, choisi, prise: null, erreur: null, texte: null, dernier },
      modele: r.modele,
      operation: OPERATION_MODIFIER_COURBE,
      selection: k ? [...k.aretes] : [],
    };
  } catch (e) {
    return { etat: { ...etat, prise: null, erreur: messageErreur(e) } };
  }
}

function action(etat: EtatModifierCourbe, ctx: ContexteOutil, x: ActionEdition): Transition<EtatModifierCourbe> {
  if (x === "terminer") return { etat: { ...initial() }, selection: [] };
  const a = active(etat, ctx);
  if (!a || etat.choisi === null) return { etat };
  if (!a.controle) return { etat: { ...etat, erreur: MSG_MODIFIER_FIGEE } };
  try {
    const c = x === "retirer" ? retirerPoint(a.controle, etat.choisi) : basculerPoint(a.controle, etat.choisi);
    return appliquer(etat, ctx, a, c, x === "retirer" ? null : etat.choisi);
  } catch (e) {
    return { etat: { ...etat, erreur: messageErreur(e) } };
  }
}

/** Courbe libre visée (arête d'une courbe libre du contexte) ; sinon null. */
function courbeVisee(ctx: ContexteOutil, ev: Viser): Id | null {
  const { cible } = viseeElement(ctx, ev);
  if (cible?.genre !== "arete") return null;
  const c = contexte(ctx.modele, ctx.dans);
  const k = c.aretes[cible.id]?.courbe;
  return k && c.courbes[k]?.genre === "libre" ? k : null;
}

export const machineModifierCourbe: MachineOutil<EtatModifierCourbe> = {
  id: ID_MODIFIER_COURBE,
  initial,
  traiter(etat0, ev, ctx): Transition<EtatModifierCourbe> {
    // Le motif d'un refus reste affiché tant que l'on ne fait rien d'autre.
    const garde = ev.genre === "survol" || ev.genre === "glisser" || ev.genre === "relache" || (ev.genre === "touche" && ev.etat === "relachee");
    const etat = garde ? etat0 : { ...etat0, erreur: null };
    switch (ev.genre) {
      case "survol": {
        const a = active(etat, ctx);
        if (!a) return { etat: { ...etat, inference: null, ignorerClic: false } };
        return { etat: { ...etat, inference: viserSurPlan(ctx, ev, planVise(a, ev.rayon), a.plan.origine, false), ignorerClic: false } };
      }
      case "appui": {
        const a = active(etat, ctx);
        const p = a ? prise(a, ev) : null;
        if (!a || !p) return { etat: { ...etat, prise: null } };
        return { etat: { ...etat, prise: { genre: p.genre, indice: p.indice, depart: p.point, position: p.point, ecran: ev.ecran, tire: false } } };
      }
      case "glisser": {
        const a = active(etat, ctx);
        if (!a || !etat.prise) return { etat };
        const plan = planVise(a, ev.rayon);
        const inference = viserSurPlan(ctx, ev, plan, etat.prise.depart, false);
        const loin = Math.hypot(ev.ecran.x - etat.prise.ecran.x, ev.ecran.y - etat.prise.ecran.y) >= SEUIL_GLISSER_PX;
        // Point accroché s'il est dans le plan de la courbe, sinon le rayon coupé par ce plan.
        const surPlan = Math.abs(dot(plan.normale, sub(inference.point, plan.origine))) <= 1e-6;
        const position = surPlan ? inference.point : (intersectionRayonPlan(ev.rayon, plan) ?? etat.prise.position);
        return { etat: { ...etat, inference, prise: { ...etat.prise, position, tire: etat.prise.tire || loin } } };
      }
      case "relache": {
        const a = active(etat, ctx);
        const pr = etat.prise;
        if (!a || !pr || !pr.tire || !a.controle || dist(pr.position, pr.depart) <= 1e-9) return { etat: { ...etat, prise: null, ignorerClic: !!pr?.tire } };
        const r = appliquer(etat, ctx, a, deplacer(a.controle, pr.genre, pr.indice, pr.position), pr.genre === "point" ? pr.indice : etat.choisi, pr);
        return { ...r, etat: { ...r.etat, ignorerClic: true } };
      }
      case "clic": {
        // Clic qui suit le relâcher d'un geste : ignoré, le motif d'un refus reste affiché.
        if (etat.ignorerClic) return { etat: { ...etat0, ignorerClic: false, prise: null } };
        const a = active(etat, ctx);
        if (a) {
          const p = prise(a, ev);
          if (ev.double) {
            if (p?.genre !== "point" || !a.controle) return { etat: { ...etat, prise: null } };
            try {
              return appliquer(etat, ctx, a, basculerPoint(a.controle, p.indice), p.indice);
            } catch (e) {
              return { etat: { ...etat, prise: null, erreur: messageErreur(e) } };
            }
          }
          if (p?.genre === "point") return { etat: { ...etat, choisi: p.indice, prise: null } };
          if (p) return { etat: { ...etat, prise: null } };
          const q = intersectionRayonPlan(ev.rayon, planVise(a, ev.rayon));
          const sur = a.controle && q ? plusProcheSurCourbe(a.controle, q) : null;
          if (a.controle && sur && sur.distance <= ev.tolerance && sur.t > 1e-3 && sur.t < 1 - 1e-3) {
            return appliquer(etat, ctx, a, ajouterPoint(a.controle, sur.travee, sur.t), sur.travee + 1);
          }
          if (!a.controle && courbeVisee(ctx, ev) === a.id) return { etat: { ...etat, prise: null, erreur: MSG_MODIFIER_FIGEE } };
        }
        const autre = courbeVisee(ctx, ev);
        if (autre !== null) {
          const k = contexte(ctx.modele, ctx.dans).courbes[autre]!;
          return { etat: { ...etat, courbe: autre, choisi: null, prise: null, dernier: null, erreur: k.controle ? null : MSG_MODIFIER_FIGEE }, selection: [...k.aretes] };
        }
        if (!a) return { etat: { ...etat, prise: null, erreur: MSG_CHOISIR_COURBE } };
        return { etat: { ...initial() }, selection: [] };
      }
      case "touche": {
        if (ev.etat !== "enfoncee") return { etat };
        if (ev.touche === "Suppr" && etat.choisi !== null) return action(etat, ctx, "retirer");
        return { etat };
      }
      case "saisie": {
        const texte = ev.texte.trim();
        if (texte === "") return { etat };
        const r = analyserSaisie(texte, contexteSaisie("longueur", ctx));
        if (r.genre === "erreur") return { etat: { ...etat, texte, erreur: r.message } };
        if (r.genre !== "longueur") return { etat: { ...etat, texte, erreur: "Tapez une distance, par exemple « 0,75 »." } };
        const d = etat.dernier;
        if (!d || d.apres !== ctx.modele) return { etat: { ...etat, texte, erreur: MSG_DISTANCE_SANS_GESTE } };
        const position = add(d.depart, scale(d.direction, r.valeur));
        const avant = { ...ctx, modele: d.avant };
        const a0 = active({ ...etat, courbe: d.courbe }, avant);
        if (!a0) return { etat: { ...etat, texte, erreur: MSG_CHOISIR_COURBE } };
        const t = appliquer({ ...etat, courbe: d.courbe }, avant, a0, deplacer(d.controle, d.genre, d.indice, position), etat.choisi, { genre: d.genre, indice: d.indice, depart: d.depart, position });
        if (!t.modele) return { etat: { ...etat, texte, erreur: t.etat.erreur } };
        return { ...t, etat: { ...t.etat, texte }, remplaceDernier: true };
      }
      case "echap":
        return { etat: { ...initial() }, selection: [] };
      default:
        return { etat };
    }
  },
  configurer(etat, option, valeur, ctx): Transition<EtatModifierCourbe> {
    if (option !== "edition" || !(ACTIONS_EDITION as readonly string[]).includes(valeur)) return { etat };
    return action({ ...etat, erreur: null }, ctx, valeur as ActionEdition);
  },
  vue(etat, ctx): VueOutil {
    const e = etapeCatalogue(ID_MODIFIER_COURBE, 0);
    const sep = ctx.separateurDecimal;
    const a = active(etat, ctx);
    const lignes: Vec3[][] = [];
    const pointilles: Vec3[][] = [];
    const points: Vec3[] = [];
    const etiquettes: { point: Vec3; texte: string }[] = [];
    let ctl = a?.controle ?? null;
    const pr = etat.prise;
    if (a?.controle && pr?.tire) {
      ctl = deplacer(a.controle, pr.genre, pr.indice, pr.position);
      // Ancien tracé en pointillé pendant le geste, nouveau tracé en trait plein.
      pointilles.push(echantillonner(a.controle, Math.max(segmentsMinimum(a.controle), a.aretes.length)));
      try {
        lignes.push(echantillonner(ctl, Math.max(segmentsMinimum(ctl), a.aretes.length)));
      } catch {
        /* définition provisoire invalide : seul l'ancien tracé reste */
      }
      etiquettes.push({ point: pr.position, texte: `Déplacement ${formaterNombre(dist(pr.position, pr.depart), 2, sep)} m` });
    }
    if (ctl) {
      if (ctl.type === "bezier") {
        for (const x of ctl.ancres) {
          points.push(x.point);
          if (x.entree) lignes.push([x.entree, x.point]), points.push(x.entree);
          if (x.sortie) lignes.push([x.point, x.sortie]), points.push(x.sortie);
        }
      } else points.push(...ctl.points);
      const choisi = etat.choisi !== null ? pointsDuControle(ctl)[etat.choisi] : undefined;
      if (choisi && !pr?.tire) etiquettes.push({ point: choisi, texte: `Point ${etat.choisi! + 1}` });
    }
    const options: OptionOutil[] = a?.controle
      ? [{
          id: "edition",
          valeur: "",
          valeurs: ACTIONS_EDITION.map((v) => ({ id: v, disponible: v === "terminer" || (etat.choisi !== null && (v === "retirer" || a.controle!.type === "bezier")) })),
        }]
      : [];
    const distance = etat.dernier && etat.dernier.apres === ctx.modele ? formaterNombre(etat.dernier.distance, 2, sep) : "";
    return {
      consigne: e.consigne ?? "",
      mesures: { libelle: e.libelleMesures ?? "Distance", valeur: etat.texte ?? (pr?.tire ? formaterNombre(dist(pr.position, pr.depart), 2, sep) : distance), saisie: contexteSaisie("longueur", ctx) },
      inference: pr?.tire ? etat.inference : null,
      apercu: { lignes, faces: [], pointilles, points, etiquettes },
      selection: a ? [...a.aretes] : ctx.selection,
      survol: [],
      erreur: etat.erreur,
      ...(options.length ? { options } : {}),
    };
  },
};

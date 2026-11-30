/**
 * Outils « Courbe de Bézier » et « Courbe par points » (F03 Surfaces libres, lot 1 ; maquettes `f03-lot1a-bezier.png`,
 * `f03-lot1b-par-points.png`, `f03-lot1c-telephone.png`, point 33 validé par Roch le 29.11.2026) — machines pures.
 *
 * - Plan de tracé fixé au premier clic (face survolée, plan de travail, ou plan verrouillé), comme Arc ; tous les points
 *   y sont posés.
 * - Bézier : un clic pose un point d'angle ; un appui-glisser pose un point lisse et tire ses deux poignées ensemble
 *   (au doigt : toucher, garder, glisser). Par points : chaque clic est un point de passage.
 * - Retour arrière (« Suppr ») retire le dernier point ; Entrée ou double-clic termine la courbe ouverte ; un clic sur
 *   le premier point la ferme (plane, elle reçoit sa face) ; Échap abandonne, rien n'est créé.
 * - Segments : « 48s » au champ Mesures, pendant le tracé ou juste après (la courbe est retracée, un pas remplacé) ;
 *   répartis selon la courbure (`courbes-libres.ts`).
 * - Au téléphone : boutons « ↶ Point », « Fermer », « Terminer » (option `trace` de la vue, valeurs à usage unique).
 */
import { type AncreBezier, type ControleCourbe, SEGMENTS_COURBE_LIBRE, echantillonner, segmentsMinimum, longueurPolyligne, transformerControle } from "../courbes-libres.js";
import { type Modele, ajouterCourbeControlee } from "../geometrie-libre.js";
import type { Inference } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, dist, scale, sub } from "../vecteur.js";
import { contexteSaisie, formaterNombre, intersectionRayonPlan, messageErreur, viserLibre, viserSurPlan } from "./commun-formes.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, OptionOutil, Transition, VueOutil } from "./machine.js";
import { etapeCatalogue, optionsDans, versContexteEdition } from "./selection.js";

export const ID_COURBE_BEZIER = "courbe-bezier";
export const ID_COURBE_POINTS = "courbe-points";
export type GenreOutilCourbe = "bezier" | "points";

/** Seuil (pixels) au-delà duquel un appui devient un point lisse tiré. */
const SEUIL_POIGNEE_PX = 4;
/** Au doigt : appui gardé (ms) avant de glisser pour tirer un point lisse ; un glisser plus tôt déplace le point visé. */
export const MAINTIEN_POINT_LISSE_MS = 350;
export const ACTIONS_TRACE = ["retirer", "fermer", "terminer"] as const;
export type ActionTrace = (typeof ACTIONS_TRACE)[number];

interface Plan {
  readonly origine: Vec3;
  readonly normale: Vec3;
}

export interface EtatCourbeLibre {
  readonly ancres: readonly AncreBezier[];
  readonly plan: Plan | null;
  /** Appui en cours (Bézier) : point posé et position écran, poignée tirée. */
  readonly appui: { readonly point: Vec3; readonly ecran: { x: number; y: number }; readonly poignee: Vec3 | null; readonly tire: boolean; readonly libre?: boolean } | null;
  readonly ignorerClic: boolean;
  readonly inference: Inference | null;
  readonly segments: number;
  readonly texte: string | null;
  readonly erreur: string | null;
  /** Dernière courbe créée, retracée par « Ns » tant que rien d'autre n'a changé le modèle. */
  readonly derniere: { readonly avant: Modele; readonly apres: Modele; readonly controle: ControleCourbe } | null;
}

const initial = (): EtatCourbeLibre => ({ ancres: [], plan: null, appui: null, ignorerClic: false, inference: null, segments: SEGMENTS_COURBE_LIBRE, texte: null, erreur: null, derniere: null });
const repos = (e: EtatCourbeLibre): EtatCourbeLibre => ({ ...e, ancres: [], plan: null, appui: null });

function controleDe(genre: GenreOutilCourbe, ancres: readonly AncreBezier[], fermee: boolean): ControleCourbe {
  return genre === "bezier" ? { type: "bezier", ancres, fermee } : { type: "points", points: ancres.map((a) => a.point), fermee };
}

/** Segments réellement utilisés : au moins un par travée, et 3 au moins. */
function segmentsPour(c: ControleCourbe, voulu: number): number {
  return Math.max(segmentsMinimum(c), voulu);
}

function viser(etat: EtatCourbeLibre, ctx: ContexteOutil, ev: Extract<EvenementOutil, { rayon: unknown }>): { inference: Inference; normale: Vec3 } {
  const dernier = etat.ancres[etat.ancres.length - 1]?.point;
  if (!etat.plan) return viserLibre(ctx, ev, dernier);
  return { inference: viserSurPlan(ctx, ev, etat.plan, dernier ?? etat.plan.origine, false), normale: etat.plan.normale };
}

function creer(genre: GenreOutilCourbe, etat: EtatCourbeLibre, ctx: ContexteOutil, fermee: boolean): Transition<EtatCourbeLibre> {
  const minimum = fermee ? 3 : 2;
  if (etat.ancres.length < minimum) return { etat: { ...etat, erreur: fermee ? "Une courbe fermée demande au moins trois points." : null } };
  if (ctx.lecture) return { etat: repos(etat) };
  const L = versContexteEdition(ctx);
  const controle = transformerControle(controleDe(genre, etat.ancres, fermee), L);
  try {
    const r = ajouterCourbeControlee(ctx.modele, controle, segmentsPour(controle, etat.segments), optionsDans(ctx));
    return {
      etat: { ...repos(etat), erreur: null, texte: null, derniere: { avant: ctx.modele, apres: r.modele, controle } },
      modele: r.modele,
      operation: libelle(genre),
    };
  } catch (e) {
    return { etat: { ...etat, erreur: messageErreur(e) } };
  }
}

const libelle = (genre: GenreOutilCourbe): string => (genre === "bezier" ? "Courbe de Bézier" : "Courbe par points");

function ajouter(genre: GenreOutilCourbe, etat: EtatCourbeLibre, ctx: ContexteOutil, a: AncreBezier, tolerance: number): Transition<EtatCourbeLibre> {
  const premier = etat.ancres[0];
  if (premier && etat.ancres.length >= 3 && dist(premier.point, a.point) <= Math.max(tolerance, 1e-6)) return creer(genre, etat, ctx, true);
  const dernier = etat.ancres[etat.ancres.length - 1];
  if (dernier && dist(dernier.point, a.point) <= 1e-6) return { etat };
  return { etat: { ...etat, ancres: [...etat.ancres, a], erreur: null, texte: null, derniere: null } };
}

function action(genre: GenreOutilCourbe, etat: EtatCourbeLibre, ctx: ContexteOutil, a: ActionTrace): Transition<EtatCourbeLibre> {
  if (a === "retirer") {
    const ancres = etat.ancres.slice(0, -1);
    return { etat: { ...etat, ancres, plan: ancres.length ? etat.plan : null, appui: null, erreur: null } };
  }
  return creer(genre, etat, ctx, a === "fermer");
}

function fabriquer(genre: GenreOutilCourbe): MachineOutil<EtatCourbeLibre> {
  const id = genre === "bezier" ? ID_COURBE_BEZIER : ID_COURBE_POINTS;
  return {
    id,
    initial,
    traiter(etat0, ev, ctx): Transition<EtatCourbeLibre> {
      // Le motif d'un refus reste affiché tant que le tracé ne reprend pas (survol, glisser et touche relâchée le gardent).
      const garde = ev.genre === "survol" || ev.genre === "glisser" || ev.genre === "relache" || (ev.genre === "touche" && ev.etat === "relachee");
      const etat = garde ? etat0 : { ...etat0, erreur: null };
      switch (ev.genre) {
        case "survol": {
          const { inference } = viser(etat, ctx, ev);
          return { etat: { ...etat, inference, ignorerClic: false } };
        }
        case "appui": {
          if (genre !== "bezier") return { etat };
          const { inference, normale } = viser(etat, ctx, ev);
          const plan = etat.plan ?? { origine: inference.point, normale };
          return { etat: { ...etat, plan, inference, appui: { point: inference.point, ecran: ev.ecran, poignee: null, tire: false } } };
        }
        case "glisser": {
          if (genre !== "bezier" || !etat.appui || !etat.plan) return { etat };
          if (etat.appui.libre) return { etat };
          const loin = Math.hypot(ev.ecran.x - etat.appui.ecran.x, ev.ecran.y - etat.appui.ecran.y) >= SEUIL_POIGNEE_PX;
          // Au doigt, glisser sans avoir gardé l'appui déplace le point visé (il est posé au relâcher, comme les autres outils).
          if (!etat.appui.tire && loin && ev.toucherDepuis !== undefined && ev.toucherDepuis < MAINTIEN_POINT_LISSE_MS) return { etat: { ...etat, appui: { ...etat.appui, libre: true } } };
          const tire = etat.appui.tire || loin;
          const poignee = intersectionRayonPlan(ev.rayon, etat.plan) ?? etat.appui.poignee;
          return { etat: { ...etat, appui: { ...etat.appui, poignee, tire } } };
        }
        case "relache": {
          if (genre !== "bezier" || !etat.appui) return { etat };
          const { point, poignee, tire } = etat.appui;
          if (!tire || !poignee || dist(point, poignee) <= 1e-6) return { etat: { ...etat, appui: null } };
          const lisse: AncreBezier = { point, sortie: poignee, entree: sub(scale(point, 2), poignee) };
          const r = ajouter(genre, { ...etat, appui: null }, ctx, lisse, ev.tolerance);
          return { ...r, etat: { ...r.etat, ignorerClic: true } };
        }
        case "clic": {
          if (etat.ignorerClic) return { etat: { ...etat, ignorerClic: false, appui: null } };
          const { inference, normale } = viser(etat, ctx, ev);
          if (ev.double) return etat.ancres.length >= 2 ? creer(genre, { ...etat, appui: null }, ctx, false) : { etat: { ...etat, appui: null } };
          const plan = etat.plan ?? { origine: inference.point, normale };
          return ajouter(genre, { ...etat, plan, inference, appui: null }, ctx, { point: inference.point }, ev.tolerance);
        }
        case "touche": {
          if (ev.etat !== "enfoncee") return { etat };
          if (ev.touche === "Entree") return etat.ancres.length >= 2 ? creer(genre, etat, ctx, false) : { etat };
          if (ev.touche === "Suppr" && etat.ancres.length > 0) return action(genre, etat, ctx, "retirer");
          return { etat };
        }
        case "saisie": {
          const texte = ev.texte.trim();
          if (texte === "") return etat.ancres.length >= 2 ? creer(genre, etat, ctx, false) : { etat };
          const r = analyserSaisie(texte, contexteSaisie("cotes", ctx));
          if (r.genre === "erreur") return { etat: { ...etat, texte, erreur: r.message } };
          if (r.genre !== "segments") return { etat: { ...etat, texte, erreur: "Tapez un nombre de segments, par exemple « 48s »." } };
          // Le champ montre « 48s » : Entrée sans rien changer termine la courbe en cours.
          if (r.nombre === etat.segments && etat.ancres.length >= 2) return creer(genre, etat, ctx, false);
          const d = etat.derniere;
          if (etat.ancres.length === 0 && d && d.apres === ctx.modele) {
            try {
              const n = segmentsPour(d.controle, r.nombre);
              echantillonner(d.controle, n);
              const m = ajouterCourbeControlee(d.avant, d.controle, n, optionsDans(ctx)).modele;
              return { etat: { ...etat, segments: r.nombre, texte, derniere: { ...d, apres: m } }, modele: m, remplaceDernier: true, operation: libelle(genre) };
            } catch (e) {
              return { etat: { ...etat, texte, erreur: messageErreur(e) } };
            }
          }
          return { etat: { ...etat, segments: r.nombre, texte } };
        }
        case "echap":
          return { etat: { ...repos(etat), texte: null, derniere: null } };
        default:
          return { etat };
      }
    },
    configurer(etat, option, valeur, ctx): Transition<EtatCourbeLibre> {
      if (option !== "trace" || !(ACTIONS_TRACE as readonly string[]).includes(valeur)) return { etat };
      return action(genre, etat, ctx, valeur as ActionTrace);
    },
    vue(etat, ctx): VueOutil {
      const e = etapeCatalogue(id, 0);
      const sep = ctx.separateurDecimal;
      const curseur = etat.inference?.point ?? null;
      const lignes: Vec3[][] = [];
      const pointilles: Vec3[][] = [];
      const points: Vec3[] = [];
      let longueur = 0;
      // Ancres posées (et le point lisse en cours de tirage) : courbe tracée en trait plein.
      const enCours = etat.appui?.tire && etat.appui.poignee ? [...etat.ancres, { point: etat.appui.point, sortie: etat.appui.poignee, entree: sub(scale(etat.appui.point, 2), etat.appui.poignee) }] : [...etat.ancres];
      if (enCours.length >= 2) {
        const c = controleDe(genre, enCours, false);
        const pts = echantillonner(c, segmentsPour(c, etat.segments));
        lignes.push(pts);
        longueur = longueurPolyligne(pts, false);
      }
      // Aperçu jusqu'au curseur, en pointillé.
      if (enCours.length >= 1 && curseur && !etat.appui?.tire) {
        const c = controleDe(genre, [...enCours, { point: curseur }], false);
        try {
          const pts = echantillonner(c, segmentsPour(c, etat.segments));
          const debut = pts.findIndex((p) => dist(p, enCours[enCours.length - 1]!.point) <= 1e-9);
          pointilles.push(pts.slice(Math.max(0, debut)));
        } catch {
          pointilles.push([enCours[enCours.length - 1]!.point, curseur]);
        }
      }
      for (const a of enCours) {
        points.push(a.point);
        if (genre === "bezier") {
          if (a.entree) lignes.push([a.entree, a.point]), points.push(a.entree);
          if (a.sortie) lignes.push([a.point, a.sortie]), points.push(a.sortie);
        }
      }
      const etiquettes = enCours.length >= 2 && curseur ? [{ point: curseur, texte: `Longueur ${formaterNombre(longueur, 2, sep)} m · ${enCours.length} points` }] : [];
      const options: OptionOutil[] = etat.ancres.length > 0 ? [{ id: "trace", valeur: "", valeurs: ACTIONS_TRACE.map((v) => ({ id: v, disponible: v === "retirer" || (v === "fermer" ? etat.ancres.length >= 3 : etat.ancres.length >= 2) })) }] : [];
      return {
        consigne: e.consigne ?? "",
        mesures: { libelle: e.libelleMesures ?? "Segments", valeur: etat.texte ?? `${etat.segments}s`, saisie: contexteSaisie("cotes", ctx) },
        inference: etat.inference,
        apercu: { lignes, faces: [], pointilles, points, etiquettes },
        selection: ctx.selection,
        survol: [],
        erreur: etat.erreur,
        ...(options.length ? { options } : {}),
      };
    },
  };
}

export const machineCourbeBezier: MachineOutil<EtatCourbeLibre> = fabriquer("bezier");
export const machineCourbePoints: MachineOutil<EtatCourbeLibre> = fabriquer("points");

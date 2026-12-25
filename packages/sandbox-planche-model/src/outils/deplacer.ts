/**
 * Outil Déplacer (cahier-planche §4.16, relevé outils-modification §2) — machine pure.
 *
 * Clic-clic (pas de glisser) : point de base (accroché de préférence), la sélection suit le curseur, clic de
 * destination ou distance + Entrée. Sans présélection, le clic choisit l'élément : face, objet (groupe / composant),
 * arête ou courbe, et un SOMMET (extrémité) ou une arête seule ÉTIRE la géométrie connectée. Ctrl : cycle Copier →
 * Tamponner → Déplacer (avant le clic) ; pendant le déplacement un appui bascule Déplacer ⇄ Copier. Flèches : → rouge,
 * ← vert, ↑ bleu (bascules), ↓ parallèle à la dernière arête survolée ; Maj maintenue : verrou de l'inférence courante.
 * Saisie : une distance (dans la direction du curseur ou de l'axe verrouillé), `[x;y;z]` absolu, `<dx;dy;dz>` relatif.
 * Après une copie : « x3 » / « 3x » = 3 copies au même pas, « /3 » = 3 intervalles ; retaper une distance ré-espace le
 * réseau ; copie + réseau + ré-espacement = un seul pas d'annulation. Tampon : chaque clic pose une copie (un pas chacun).
 * Alt : pliage des faces voisines permis (au départ) ou empêché ; la consigne dit l'état, quitter l'outil le remet à
 * « permis ». Un déplacement refusé (pliage empêché, face percée, solide qui ne serait plus juste) garde le geste en cours.
 * Lot L18 (choix Fadi déclaré, le relevé ne décrit pas leur place) : un seul groupe ou composant sélectionné montre des
 * poignées de rotation sur sa boîte englobante — 4 par face, à mi-chemin du centre de la face vers ses bords. Un clic
 * sur une poignée fait pivoter l'objet autour de la normale de cette face passant par son centre : angle au curseur
 * (accroché aux multiples de 15°) ou saisi, sens du curseur ; Échap abandonne.
 */
import { arrondirPasObjet, epaisseurPasObjet } from "../transformations-objet.js";
import { operationRejouable, pivotRelatif } from "../operations-rejouables.js";
import { type Id, type Reseau, axesDesPieces, contexte, copier, deplacer, tourner } from "../geometrie-libre.js";
import { type Inference, type ModeAlt, type Verrou, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type MesureAltitude, CONSIGNE_TAB_ALTITUDE, ERREUR_ALTITUDE_GROUPE, ERREUR_ALTITUDE_NGF, ERREUR_ALTITUDE_SAISIE, LIBELLE_MESURE_ALTITUDE, altitudeCible, boiteElements, lireAltitude, mesureSuivante, versNGF } from "../altitudes-l5.js";
import { type Vec3, AXE_Z, EPS, TOL, add, cross, dot, len, normalize, scale, sub } from "../vecteur.js";
import { type Derniere, angleSigne, contexteSaisie, corrigeable, formaterAngle, formaterLongueur, intersectionRayonPlan, mesures, messageErreur, prefixe, axesDeSaisie } from "./commun-formes.js";
import { AVIS_CONTROLE_PARTIEL, jugerDeplacement } from "../controle-deplacement.js";
import {
  type Boite,
  VECTEUR_AXE,
  axeDeToucheFleche,
  boiteDe,
  centreSelectionRejouable,
  pointsDe,
  consigneDe,
  enLocal,
  idsSelectionnables,
  libelleMesuresDe,
  reference,
  selectionValide,
  sommetEn,
  vueModif,
  viseeElement,
  type VerrouFleche,
} from "./commun-modif.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { idsDuClic, optionsDans } from "./selection.js";

export const ID_DEPLACER = "deplacer";
export type ModeDeplacement = "deplacer" | "copier" | "tampon";
const MODES_PAS_OBJET = ["libre", "100-mm", "32-mm", "panneau"] as const;
type ModePasObjet = typeof MODES_PAS_OBJET[number];

interface ParamsDeplacement {
  readonly entites: readonly Id[];
  /** Vecteur de la 1ʳᵉ copie ou du déplacement (repère du contexte d'édition). */
  readonly vecteur: Vec3;
  readonly copie: boolean;
  readonly reseau: Reseau | null;
}

export interface EtatDeplacer {
  readonly pasObjet?: ModePasObjet;
  readonly etape: 1 | 2;
  readonly mode: ModeDeplacement;
  readonly base: Vec3 | null;
  readonly entites: readonly Id[];
  /** Sommet déplacé seul (pas de copie, consigne dédiée). */
  readonly sommet: boolean;
  readonly fleche: VerrouFleche | null;
  readonly verrouMaj: Verrou | null;
  readonly modeAlt: ModeAlt;
  /** Pliage des faces voisines permis (Alt). */
  readonly pliage: boolean;
  /** Le dernier déplacement a été refusé : son motif reste lisible pendant les survols. */
  readonly refus?: boolean;
  /** Le dernier déplacement est fait, mais son solide n'a pas pu être contrôlé en entier : lisible jusqu'au geste suivant. */
  readonly partiel?: boolean;
  readonly inference: Inference | null;
  readonly areteReference: { readonly a: Vec3; readonly b: Vec3 } | null;
  readonly texte: string | null;
  readonly erreur: string | null;
  readonly derniere: Derniere<ParamsDeplacement> | null;
  /** Lot L18 : rotation par une poignée de la boîte (centre de la face, normale, point de départ, angle courant). */
  readonly rotation: { readonly entites: readonly Id[]; readonly centre: Vec3; readonly normale: Vec3; readonly depart: Vec3; readonly angle: number; readonly accroche: boolean } | null;
  /** (Cas 2, lot 5, n° 55) Ce qu'attend le champ Mesures : distance (défaut), altitude ±0,00 ou altitude NGF (Tab). */
  readonly altitude?: MesureAltitude;
}

export const ERREUR_ALTITUDE_SELECTION = "Sélectionnez d'abord ce qu'il faut poser à cette altitude.";

/** (Cas 2, lot 5, n° 55) Pose le bas des éléments (sélection, ou éléments en cours) à l'altitude tapée, verticalement. */
function saisirAltitude(e: EtatDeplacer, ctx: ContexteOutil, texte: string, mesure: Exclude<MesureAltitude, "distance">): Transition<EtatDeplacer> {
  if (ctx.dans !== undefined) return { etat: { ...e, texte, erreur: ERREUR_ALTITUDE_GROUPE } };
  const v = lireAltitude(texte);
  if (v === null) return { etat: { ...e, texte, erreur: ERREUR_ALTITUDE_SAISIE } };
  const z = altitudeCible(v, mesure, ctx.referenceNGF ?? null);
  if (z === null) return { etat: { ...e, texte, erreur: ERREUR_ALTITUDE_NGF } };
  const entites = e.etape === 2 ? e.entites : selectionValide(ctx);
  const b = entites.length ? boiteElements(ctx.modele, entites) : null;
  if (!b) return { etat: { ...e, texte, erreur: ERREUR_ALTITUDE_SELECTION } };
  const copie = e.mode !== "deplacer" && !e.sommet;
  return appliquer(e, ctx, { entites, vecteur: { x: 0, y: 0, z: z - b.min.z }, copie, reseau: copie ? { copies: 1 } : null }, texte, null, "pose");
}

/** Lot L18 : poignée de rotation d'une boîte (point monde, centre et normale de sa face). */
export interface PoigneeRotation {
  readonly point: Vec3;
  readonly centre: Vec3;
  readonly normale: Vec3;
}

/** Les 24 poignées de rotation d'une boîte : 4 par face, à mi-chemin du centre de la face vers ses bords. */
export function poigneesRotation(b: Boite): PoigneeRotation[] {
  const r: PoigneeRotation[] = [];
  const demi = { x: (b.max.x - b.min.x) / 2, y: (b.max.y - b.min.y) / 2, z: (b.max.z - b.min.z) / 2 };
  for (const axe of ["x", "y", "z"] as const) {
    const [u, w] = (["x", "y", "z"] as const).filter((k) => k !== axe) as ["x" | "y" | "z", "x" | "y" | "z"];
    for (const signe of [-1, 1]) {
      const normale = scale(VECTEUR_AXE[axe], signe);
      const centre = add(b.centre, scale(VECTEUR_AXE[axe], signe * demi[axe]));
      for (const [k, s] of [[u, 1], [u, -1], [w, 1], [w, -1]] as const) r.push({ point: add(centre, scale(VECTEUR_AXE[k], (s * demi[k]) / 2)), centre, normale });
    }
  }
  return r;
}

/** Poignée de rotation visée par un rayon (la plus proche de la caméra, à moins de 6 % de la boîte), ou `null`. */
export function poigneeVisee(b: Boite, r: Rayon): PoigneeRotation | null {
  const taille = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  const rayon = Math.max(0.02, 0.06 * taille);
  let meilleure: { p: PoigneeRotation; t: number } | null = null;
  for (const p of poigneesRotation(b)) {
    if (dot(p.normale, r.direction) >= 0) continue; // face vue de dos
    const x = intersectionRayonPlan(r, { origine: p.centre, normale: p.normale });
    if (!x || len(sub(x, p.point)) > rayon) continue;
    const t = dot(sub(x, r.origine), normalize(r.direction));
    if (!meilleure || t < meilleure.t) meilleure = { p, t };
  }
  return meilleure?.p ?? null;
}

/** Boîte de la sélection si elle est un seul groupe ou composant (poignées de rotation), sinon `null`. */
function boiteObjet(ctx: ContexteOutil): Boite | null {
  const sel = selectionValide(ctx);
  return sel.length === 1 && (sel[0] as Id).startsWith("o") ? boiteDe(pointsDe(ctx, sel)) : null;
}

const PAS_ACCROCHE = (15 * Math.PI) / 180;
const TOL_ACCROCHE = (1.5 * Math.PI) / 180;

function angleRotation(rot: NonNullable<EtatDeplacer["rotation"]>, r: Rayon): { angle: number; accroche: boolean } | null {
  const x = intersectionRayonPlan(r, { origine: rot.centre, normale: rot.normale });
  if (!x || len(sub(x, rot.centre)) <= TOL) return null;
  const a = angleSigne(sub(rot.depart, rot.centre), sub(x, rot.centre), rot.normale);
  const k = Math.round(a / PAS_ACCROCHE);
  return Math.abs(a - k * PAS_ACCROCHE) <= TOL_ACCROCHE ? { angle: k * PAS_ACCROCHE, accroche: true } : { angle: a, accroche: false };
}

function tournerPoignee(e: EtatDeplacer, ctx: ContexteOutil, angle: number, texte: string | null): Transition<EtatDeplacer> {
  const rot = e.rotation;
  if (!rot) return { etat: e };
  if (Math.abs(angle) < 1e-12) return { etat: { ...e, rotation: null, texte, erreur: "Angle nul : rien n'a été tourné." } };
  try {
    const L = enLocal(ctx);
    const centre = L.point(rot.centre);
    const axe = normalize(L.vecteur(rot.centre, rot.normale));
    const r = tourner(ctx.modele, rot.entites, centre, axe, angle, optionsDans(ctx));
    const pivot = pivotRelatif(centre, centreSelectionRejouable(ctx, rot.entites));
    return { etat: { ...retour(e), rotation: null, texte, erreur: null, derniere: null }, modele: r.modele, selection: rot.entites, operation: "Rotation",
      operationRejouable: pivot ? operationRejouable({ genre: "tourner", pivotRelatif: pivot, axe, angle, copie: false }) : null };
  } catch (err) {
    return { etat: { ...e, rotation: null, texte, erreur: messageErreur(err) } };
  }
}

function initial(): EtatDeplacer {
  return {
    etape: 1,
    mode: "deplacer",
    base: null,
    entites: [],
    sommet: false,
    fleche: null,
    verrouMaj: null,
    modeAlt: "tout",
    pliage: true,
    inference: null,
    areteReference: null,
    texte: null,
    erreur: null,
    derniere: null,
    rotation: null,
  };
}

const retour = (e: EtatDeplacer): EtatDeplacer => ({ ...e, etape: 1, mode: "deplacer", base: null, entites: [], sommet: false, fleche: null, verrouMaj: null, inference: null, rotation: null, refus: false, partiel: false });

/** Consigne de l'étape, avec l'état du pliage que bascule Alt. */
const consigneEtat = (e: EtatDeplacer, i: number): string => {
  const c = consigneDe(ID_DEPLACER, i);
  return e.pliage ? c : c.replace("Pliage : permis", "Pliage : empêché");
};

const verrouCourant = (e: EtatDeplacer): Verrou | undefined => e.verrouMaj ?? e.fleche?.verrou;

function cyclerCtrl(e: EtatDeplacer): ModeDeplacement {
  if (e.etape === 1) return e.mode === "deplacer" ? "copier" : e.mode === "copier" ? "tampon" : "deplacer";
  // Pendant le déplacement : Déplacer ⇄ Copier ; le Tampon rend la main au déplacement.
  return e.mode === "deplacer" ? "copier" : "deplacer";
}

/** Inférence de destination (point de départ = base) avec verrous et mode Alt. */
function inferer3(e: EtatDeplacer, ctx: ContexteOutil, ev: Extract<EvenementOutil, { genre: "survol" | "clic" }>): Inference {
  const v = verrouCourant(e);
  // Lot L17 : inférence « axe de pièce » — à la racine, les axes des pièces de profilé s'ajoutent aux arêtes visées
  // (extrémités, milieu, sur l'axe), comme des arêtes cachées au milieu de leur section.
  const g = geometrieVisible(ctx.modele, etatOutil(ctx));
  const axes = ctx.dans === undefined ? axesDesPieces(ctx.modele).map((x) => ({ id: `axe:${x.occurrence}`, a: x.a, b: x.b })) : [];
  return inferer({
    rayon: ev.rayon,
    tolerance: ev.tolerance,
    geometrie: axes.length ? { ...g, aretes: [...g.aretes, ...axes] } : g,
    modeAlt: e.modeAlt,
    ...axesDeSaisie(ctx),
    ...(e.base ? { depart: e.base } : {}),
    ...(v ? { verrou: v } : {}),
    ...(e.areteReference ? { areteReference: e.areteReference } : {}),
  });
}

function vecteurCurseur(e: EtatDeplacer): Vec3 | null {
  return e.base && e.inference ? sub(e.inference.point, e.base) : null;
}

/** Direction d'une distance tapée : verrou d'axe (sens du curseur, sinon +axe), sinon direction du curseur. */
function pasObjet(e: EtatDeplacer, ctx: ContexteOutil): number | null {
  if (e.pasObjet === "100-mm") return .1;
  if (e.pasObjet === "32-mm") return .032;
  return e.pasObjet === "panneau" ? epaisseurPasObjet(ctx.modele, ctx.dans, e.etape === 2 ? e.entites : selectionValide(ctx)) : null;
}
function deltaModule(e: EtatDeplacer, ctx: ContexteOutil, v: Vec3): Vec3 {
  return e.sommet ? v : arrondirPasObjet(v, pasObjet(e, ctx));
}

function directionSaisie(e: EtatDeplacer): Vec3 | null {
  const v = vecteurCurseur(e);
  const fl = e.fleche?.verrou;
  if (fl && fl.genre === "axe") {
    const a = VECTEUR_AXE[fl.axe];
    return v && len(v) > TOL && dot(v, a) < 0 ? scale(a, -1) : a;
  }
  if (fl && fl.genre === "direction") {
    const d = normalize(fl.direction);
    return v && len(v) > TOL && dot(v, d) < 0 ? scale(d, -1) : d;
  }
  return v && len(v) > TOL ? normalize(v) : null;
}

function appliquer(
  e: EtatDeplacer,
  ctx: ContexteOutil,
  p: ParamsDeplacement,
  texte: string | null,
  remplace: Derniere<ParamsDeplacement> | null,
  ordre: "pose" | "reseau",
): Transition<EtatDeplacer> {
  if (len(p.vecteur) < EPS) return { etat: { ...retour(e), texte, erreur: "Déplacement nul : rien n'a été déplacé." } };
  const base = remplace ? remplace.avant : ctx.modele;
  try {
    let r, partiel = false;
    if (p.copie) r = copier(base, p.entites, p.vecteur, p.reseau ?? { copies: 1 }, optionsDans(ctx));
    else {
      r = deplacer(base, p.entites, p.vecteur, optionsDans(ctx));
      const juge = jugerDeplacement(base, r.modele, p.entites, p.vecteur, e.pliage, ctx.dans);
      if (juge.motif) return { etat: { ...e, texte, erreur: juge.motif, refus: true } };
      partiel = juge.partiel;
    }
    const derniere = { avant: base, apres: r.modele, params: p };
    const tampon = e.mode === "tampon" && ordre === "pose";
    const nouveau: EtatDeplacer = tampon ? { ...e, texte, erreur: null, derniere } : { ...retour(e), texte, erreur: null, derniere, partiel };
    return {
      etat: nouveau,
      modele: r.modele,
      selection: p.copie ? (ordre === "reseau" ? [] : idsSelectionnables(r.rapport.crees)) : p.entites,
      operation: p.copie ? (e.mode === "tampon" ? "Tamponner" : "Copier") : "Déplacer",
      operationRejouable: operationRejouable(p.copie ? { genre: "copier", delta: p.vecteur, reseau: p.reseau ?? { copies: 1 } } : { genre: "deplacer", delta: p.vecteur }),
      ...(remplace ? { remplaceDernier: true } : {}),
    };
  } catch (err) {
    return { etat: { ...retour(e), texte, erreur: messageErreur(err) } };
  }
}

/** Entités choisies par un clic sans présélection : sommet (extrémité), arête / courbe, face, objet. */
function entitesDuClic(ctx: ContexteOutil, ev: Extract<EvenementOutil, { genre: "clic" }>, inf: Inference): { ids: Id[]; sommet: boolean } | null {
  const { el, cible } = viseeElement(ctx, ev);
  if (!el || !cible) return null;
  if (el.genre === "arete" && cible.genre === "arete" && inf.type === "extremite") {
    const s = sommetEn(ctx, inf.point);
    if (s) return { ids: [s], sommet: true };
  }
  if (cible.genre === "arete" && el.genre === "arete") {
    // Une arête seule s'étire ; une courbe (cercle, arc) se déplace entière.
    const k = idsDuClic(ctx.modele, ctx.dans, cible, 1);
    return { ids: k, sommet: false };
  }
  return { ids: idsDuClic(ctx.modele, ctx.dans, cible, 1), sommet: false };
}

function saisir(e: EtatDeplacer, ctx: ContexteOutil, texte: string): Transition<EtatDeplacer> {
  if (e.rotation) {
    const ra = analyserSaisie(texte, contexteSaisie("angle", ctx));
    if (ra.genre !== "angle") return { etat: { ...e, texte, erreur: ra.genre === "erreur" ? ra.message : `Saisie « ${texte} » non reconnue : un angle est attendu.` } };
    return tournerPoignee(e, ctx, (e.rotation.angle < 0 ? -1 : 1) * ra.radians, texte);
  }
  if (e.altitude && e.altitude !== "distance") return saisirAltitude(e, ctx, texte, e.altitude);
  const res = analyserSaisie(texte, contexteSaisie("distance-reseau", ctx));
  if (res.genre === "erreur") return { etat: { ...e, texte, erreur: res.message } };
  const L = enLocal(ctx);
  if (e.etape === 2 && e.base) {
    const copie = e.mode !== "deplacer";
    const mk = (v: Vec3): ParamsDeplacement => ({ entites: e.entites, vecteur: L.vecteur(e.base as Vec3, v), copie, reseau: copie ? { copies: 1 } : null });
    if (res.genre === "longueur") {
      const d = directionSaisie(e);
      if (!d) return { etat: { ...e, texte, erreur: "Orientez le curseur (ou verrouillez un axe avec une flèche) pour donner la direction." } };
      return appliquer(e, ctx, mk(scale(d, res.valeur)), texte, null, "pose");
    }
    if (res.genre === "point") {
      const v = res.reference === "absolue" ? sub(res.point, e.base) : res.point;
      return appliquer(e, ctx, mk(v), texte, null, "pose");
    }
    return { etat: { ...e, texte, erreur: "Faites d'abord une copie : le réseau (« x3 », « /3 ») s'applique à la copie qui vient d'être posée." } };
  }
  if (corrigeable(e.derniere, ctx)) {
    const d = e.derniere;
    if (res.genre === "reseau") {
      if (!d.params.copie) return { etat: { ...e, texte, erreur: "Le réseau suppose une copie : activez Ctrl avant de déplacer." } };
      const reseau: Reseau = res.mode === "copies" ? { copies: res.nombre } : { divisions: res.nombre };
      return appliquer(e, ctx, { ...d.params, reseau }, texte, d, "reseau");
    }
    if (res.genre === "longueur") {
      const u = normalize(d.params.vecteur);
      return appliquer(e, ctx, { ...d.params, vecteur: scale(u, res.valeur) }, texte, d, d.params.reseau && "copies" in d.params.reseau && d.params.reseau.copies > 1 ? "reseau" : "pose");
    }
    if (res.genre === "point") {
      return { etat: { ...e, texte, erreur: "Après coup, saisissez une distance ou un réseau." } };
    }
  }
  return { etat: { ...e, texte, erreur: "Cliquez d'abord pour poser le point de base." } };
}

export const machineDeplacer: MachineOutil<EtatDeplacer> = {
  id: ID_DEPLACER,
  initial,

  traiter(etat, ev, ctx): Transition<EtatDeplacer> {
    switch (ev.genre) {
      case "survol": {
        if (etat.rotation) {
          const a = angleRotation(etat.rotation, ev.rayon);
          return { etat: a ? { ...etat, rotation: { ...etat.rotation, ...a }, texte: null, erreur: null } : etat };
        }
        const i = inferer3(etat, ctx, ev);
        return { etat: { ...etat, inference: i, areteReference: reference(etat.areteReference, i, ctx), texte: null, erreur: etat.refus ? etat.erreur : null } };
      }
      case "clic": {
        if (etat.rotation) {
          const a = angleRotation(etat.rotation, ev.rayon);
          return tournerPoignee(etat, ctx, a ? a.angle : etat.rotation.angle, null);
        }
        if (etat.etape === 1 && etat.mode === "deplacer") {
          const b = boiteObjet(ctx);
          const p = b ? poigneeVisee(b, ev.rayon) : null;
          if (p) return { etat: { ...etat, rotation: { entites: selectionValide(ctx), centre: p.centre, normale: p.normale, depart: p.point, angle: 0, accroche: true }, texte: null, erreur: null, derniere: null } };
        }
        const i = inferer3(etat, ctx, ev);
        if (etat.etape === 1) {
          let entites = selectionValide(ctx);
          let sommet = false;
          let selection: readonly string[] | undefined;
          if (entites.length === 0) {
            const choix = entitesDuClic(ctx, ev, i);
            if (!choix) return { etat: { ...etat, erreur: "Cliquez sur un élément à déplacer." } };
            entites = choix.ids;
            sommet = choix.sommet;
            selection = choix.sommet ? [] : choix.ids;
          }
          return { etat: { ...etat, etape: 2, base: i.point, entites, sommet, inference: i, texte: null, erreur: null, refus: false, partiel: false, derniere: null }, ...(selection ? { selection } : {}) };
        }
        const base = etat.base as Vec3;
        const copie = etat.mode !== "deplacer" && !etat.sommet;
        const v = deltaModule(etat,ctx,sub(i.point, base));
        return appliquer({ ...etat, inference: i }, ctx, { entites: etat.entites, vecteur: enLocal(ctx).vecteur(base, v), copie, reseau: copie ? { copies: 1 } : null }, null, null, "pose");
      }
      case "saisie":
        return saisir({ ...etat, refus: false }, ctx, ev.texte);
      case "touche": {
        const t = ev.touche;
        if (t === "Maj") {
          if (ev.etat === "relachee") return { etat: { ...etat, verrouMaj: null } };
          if (etat.etape === 2 && etat.inference && !etat.verrouMaj) return { etat: { ...etat, verrouMaj: { genre: "inference", inference: etat.inference } } };
          return { etat };
        }
        if (ev.etat !== "enfoncee") return { etat };
        if (t === "Tab") return { etat: { ...etat, altitude: mesureSuivante(etat.altitude), texte: null, erreur: null } };
        if (t === "Ctrl") {
          if (etat.sommet) return { etat }; // un sommet ne se copie pas
          return { etat: { ...etat, mode: cyclerCtrl(etat), erreur: null } };
        }
        if (t === "Alt") return { etat: { ...etat, pliage: !etat.pliage, erreur: null, refus: false } };
        // Valeur tapée puis refusée : après Alt (ou une flèche), Entrée seule la reprend, sans la retaper.
        if (t === "Entree") return etat.etape === 2 && etat.texte !== null && etat.mode !== "tampon" ? saisir({ ...etat, refus: false }, ctx, etat.texte) : { etat };
        const axe = axeDeToucheFleche(t);
        if (axe) {
          if (etat.fleche?.touche === t) return { etat: { ...etat, fleche: null } };
          return { etat: { ...etat, fleche: { touche: t, verrou: { genre: "axe", axe } } } };
        }
        if (t === "FlecheBas") {
          if (etat.fleche?.touche === t) return { etat: { ...etat, fleche: null } };
          const ref = etat.areteReference;
          if (!ref) return { etat: { ...etat, erreur: "Survolez d'abord une arête : ↓ verrouille parallèlement ou perpendiculairement à elle." } };
          const par = normalize(sub(ref.b, ref.a));
          let perp = cross(AXE_Z, par);
          if (len(perp) < 1e-9) perp = cross(VECTEUR_AXE.x, par);
          perp = normalize(perp);
          const cur = vecteurCurseur(etat);
          const perpendiculaire = cur !== null && len(cur) > TOL && Math.abs(dot(cur, perp)) > Math.abs(dot(cur, par));
          const verrou: Verrou = perpendiculaire ? { genre: "direction", direction: perp, type: "perpendiculaire" } : { genre: "direction", direction: par, type: "parallele" };
          return { etat: { ...etat, fleche: { touche: t, verrou } } };
        }
        return { etat };
      }
      case "echap":
        if (etat.rotation) return { etat: { ...etat, rotation: null, texte: null, erreur: null } };
        if (etat.etape === 2) return { etat: { ...retour(etat), texte: null, erreur: null } };
        return { etat: { ...etat, mode: "deplacer", refus: false } };
      case "appui":
      case "glisser":
      case "relache":
        return { etat };
    }
  },

  configurer(etat, option, valeur, ctx) {
    if(option !== "pas-objet" || !MODES_PAS_OBJET.includes(valeur as ModePasObjet)) return {etat};
    const pas=valeur as ModePasObjet;
    const e={...etat,pasObjet:pas,erreur:null};
    if(pas === "panneau" && pasObjet(e,ctx)===null)return {etat};
    return {etat:e};
  },
  vue(etat, ctx): VueOutil {
    const sep = ctx.separateurDecimal;
    if (etat.rotation) {
      const rot = etat.rotation;
      const R = len(sub(rot.depart, rot.centre));
      const u0 = normalize(sub(rot.depart, rot.centre));
      const w0 = normalize(cross(rot.normale, u0));
      const cercle: Vec3[] = [];
      for (let i = 0; i <= 48; i++) cercle.push(add(rot.centre, add(scale(u0, R * Math.cos((2 * Math.PI * i) / 48)), scale(w0, R * Math.sin((2 * Math.PI * i) / 48)))));
      const fin = add(rot.centre, add(scale(u0, R * Math.cos(rot.angle)), scale(w0, R * Math.sin(rot.angle))));
      return vueModif({
        consigne: consigneDe(ID_DEPLACER, 7),
        mesures: mesures(libelleMesuresDe(ID_DEPLACER, 7), etat.texte ?? `${rot.accroche ? "" : "~ "}${formaterAngle(Math.abs((rot.angle * 180) / Math.PI), sep)}`, contexteSaisie("angle", ctx)),
        apercu: { lignes: [cercle, [rot.centre, rot.depart], [rot.centre, fin]], faces: [] },
        ctx,
        erreur: etat.erreur,
      });
    }
    const avecSel = selectionValide(ctx).length > 0;
    let indice: number;
    if (etat.etape === 1) indice = etat.mode === "tampon" ? 5 : etat.mode === "copier" ? 3 : avecSel ? 1 : 0;
    else indice = etat.mode === "tampon" ? 5 : etat.sommet ? 6 : etat.mode === "copier" ? 4 : 2;
    const brut = vecteurCurseur(etat);
    const v = brut ? deltaModule(etat,ctx,brut) : null;
    const valeur = etat.texte ?? (etat.etape === 2 && v ? `${prefixe(etat.inference)}${formaterLongueur(len(v), sep)}` : formaterLongueur(0, sep));
    const lignes: Vec3[][] = etat.etape === 2 && etat.base && v ? [[etat.base, add(etat.base,v)]] : [];
    // Lot L18 : poignées de rotation (petites croix dans le plan de leur face) d'un seul objet sélectionné.
    const bo = etat.etape === 1 && etat.mode === "deplacer" ? boiteObjet(ctx) : null;
    if (bo) {
      const t = Math.max(0.02, 0.06 * Math.max(bo.max.x - bo.min.x, bo.max.y - bo.min.y, bo.max.z - bo.min.z));
      for (const p of poigneesRotation(bo)) {
        const a = Math.abs(p.normale.z) > 0.5 ? VECTEUR_AXE.x : VECTEUR_AXE.z;
        const b2 = normalize(cross(p.normale, a));
        lignes.push([add(p.point, scale(a, -t)), add(p.point, scale(a, t))], [add(p.point, scale(b2, -t)), add(p.point, scale(b2, t))]);
      }
    }
    // Fantôme : contour monde des entités déplacées, translaté du vecteur courant.
    if (etat.etape === 2 && v && len(v) > TOL) {
      const c = contexte(ctx.modele, ctx.dans);
      for (const id of etat.entites) {
        const f = c.faces[id];
        if (f) lignes.push([...f.exterieur.map((s) => add((c.sommets[s] as { position: Vec3 }).position, v)), add((c.sommets[f.exterieur[0] as Id] as { position: Vec3 }).position, v)]);
        const a = c.aretes[id];
        if (a) lignes.push([add((c.sommets[a.a] as { position: Vec3 }).position, v), add((c.sommets[a.b] as { position: Vec3 }).position, v)]);
      }
    }
    // Cas 2, lot 5 (n° 55) : en altitude, Mesures montre l'altitude du bas des éléments et attend l'altitude visée.
    const alt = etat.altitude && etat.altitude !== "distance" ? etat.altitude : null;
    const entitesAlt = alt ? (etat.etape === 2 ? etat.entites : selectionValide(ctx)) : [];
    const boiteAlt = alt && entitesAlt.length && ctx.dans === undefined ? boiteElements(ctx.modele, entitesAlt) : null;
    const zAlt = boiteAlt ? (alt === "relative" ? boiteAlt.min.z : versNGF(boiteAlt.min.z, ctx.referenceNGF ?? null)) : null;
    return {...vueModif({
      consigne: alt ? `${consigneEtat(etat, indice)} · ${CONSIGNE_TAB_ALTITUDE}` : consigneEtat(etat, indice),
      mesures: alt ? mesures(LIBELLE_MESURE_ALTITUDE[alt], etat.texte ?? (zAlt === null ? "" : formaterLongueur(zAlt, sep)), contexteSaisie("longueur", ctx)) : mesures(libelleMesuresDe(ID_DEPLACER, indice), valeur, contexteSaisie("distance-reseau", ctx)),
      inference: etat.inference,
      apercu: { lignes, faces: [] },
      ctx,
      erreur: etat.erreur,
    }), ...(etat.partiel ? { note: AVIS_CONTROLE_PARTIEL } : {}), bascule: { active: !etat.pliage, texte: etat.pliage ? "Pliage : permis." : "Pliage : empêché." }, options: [{ id:"pas-objet", valeur: etat.pasObjet === "panneau" && pasObjet(etat,ctx)===null ? "libre" : etat.pasObjet ?? "libre",
      valeurs: MODES_PAS_OBJET.map(id=>({id,disponible:!etat.sommet && (id!=="panneau" ||
        epaisseurPasObjet(ctx.modele,ctx.dans,etat.etape===2?etat.entites:selectionValide(ctx)) !== null)})) }]};
  },
};

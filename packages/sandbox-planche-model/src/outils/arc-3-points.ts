/**
 * Machine Arc 3 points (cahier-planche §4.12, relevé outils-dessin §11).
 *
 * - 3 clics : départ ; 2e point par lequel l'arc passe toujours (saisie « Longueur » : distance départ → 2e
 *   point, dans la direction du curseur) ; fin (saisie « Angle » = angle balayé, degrés). Courbe sans face.
 * - Angle saisi (choix Fadi, comportement exact non relevé) : sur le cercle de l'aperçu courant (départ, 2e point,
 *   curseur) si le curseur en définit un, sinon sur le cercle dont le 2e point est le milieu de l'arc, dans le
 *   plan inféré au départ ; l'angle doit dépasser celui du 2e point (l'arc passe toujours par lui).
 * - Côtés : 12 par défaut (catalogue), Ctrl ±, « Ns » ; « Ns » juste après la création reconstruit l'arc.
 * - Alt (PL1-161), après le départ : verrouille la tangence à l'arête ou à la courbe dont le départ est l'extrémité, dans
 *   le sens qui la prolonge ; second appui : libérée. Le départ, cette tangente et le 2e point donnent alors un seul cercle :
 *   la fin est le point de ce cercle dans la direction du curseur, et l'arc passe toujours par le 2e point. Refus dit à
 *   l'écran : 2e point aligné sur la tangente, ou fin placée avant le 2e point. Plusieurs arêtes au départ : celle que le
 *   curseur prolonge le mieux. Échap et une nouvelle figure effacent le verrou.
 *   Le refus reste affiché quand on relâche Alt et quand la souris bouge, jusqu'au geste suivant (clic, touche, saisie).
 */
import { type Id, type Modele, ajouterArc, contexte } from "../geometrie-libre.js";
import type { Inference } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, AXE_Z, TOL, add, cross, dist, dot, egal, len, normalize, scale, sub } from "../vecteur.js";
import {
  type ArcGeo,
  type Derniere,
  APERCU_VIDE,
  ajusterSegments,
  angleSigne,
  arcParTroisPoints,
  arcTangent,
  axesDuPlan,
  contexteSaisie,
  corrigeable,
  cotesParDefaut,
  etape,
  finArc,
  formaterAngle,
  formaterLongueur,
  inferenceBrute,
  mesures,
  messageErreur,
  outil,
  pointsArc,
  prefixe,
  viserLibre,
  vue,
  lieuTrace,
} from "./commun-formes.js";
import { tangenteDepuisExtremite } from "./arc-2-points.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, Transition, VueOutil } from "./machine.js";
import { type LieuOuvert, depuisContexteEdition, optionsTrace } from "./selection.js";

export const ID_ARC_3_POINTS = "arc-3-points";
export const MSG_ANGLE_3P = "L'angle doit être compris strictement entre 0 et 360 degrés.";
export const MSG_PASSE_PAR = "L'arc doit passer par le deuxième point : angle trop petit.";
export const MSG_SANS_TANGENTE = "Aucune tangence possible : l'arc doit partir de l'extrémité d'une arête ou d'une courbe.";
export const MSG_TANGENCE_CONTRAIRE = "Tangence impossible : le deuxième point est aligné avec elle. Déplacez-le ou libérez la tangence (Alt).";
export const MSG_AVANT_SECOND = "L'arc doit passer par le deuxième point : placez la fin après lui.";
export const CONSIGNE_TANGENCE = "Tangence verrouillée ; Alt la libère.";

interface ParamsArc3 {
  readonly arc: ArcGeo;
  readonly cotes: number;
}

export interface EtatArc3Points {
  readonly etape: 1 | 2 | 3;
  readonly cotes: number;
  readonly normaleSurvol: Vec3;
  readonly debut: Vec3 | null;
  readonly normale: Vec3;
  /** Alt : tangente verrouillée au départ (unitaire, sens de prolongement). */
  readonly tangente: Vec3 | null;
  readonly second: Vec3 | null;
  readonly curseur: Vec3 | null;
  readonly apercu: ArcGeo | null;
  readonly inference: Inference | null;
  readonly texte: string | null;
  readonly erreur: string | null;
  readonly derniere: Derniere<ParamsArc3> | null;
}

function initial(): EtatArc3Points {
  return {
    etape: 1,
    cotes: cotesParDefaut(ID_ARC_3_POINTS),
    normaleSurvol: AXE_Z,
    debut: null,
    normale: AXE_Z,
    tangente: null,
    second: null,
    curseur: null,
    apercu: null,
    inference: null,
    texte: null,
    erreur: null,
    derniere: null,
  };
}

const retour = (e: EtatArc3Points): EtatArc3Points => ({ ...e, etape: 1, debut: null, tangente: null, second: null, curseur: null, apercu: null });

/** Angle (0 ; 2π) du point P sur l'arc a, depuis le départ. */
function angleDe(a: ArcGeo, P: Vec3): number {
  let x = angleSigne(a.depart, sub(P, a.centre), a.normale);
  if (x <= 0) x += 2 * Math.PI;
  return x;
}

/** Arc de A d'angle θ dont le 2e point P est le milieu, dans le plan de normale n0. */
export function arcMilieu(A: Vec3, P: Vec3, n0: Vec3, theta: number): ArcGeo | null {
  const d = sub(P, A);
  const L = Math.hypot(d.x, d.y, d.z);
  if (L < TOL) return null;
  const R = L / (2 * Math.sin(theta / 4));
  const gauche = normalize(cross(normalize(n0), d));
  const centre = add(scale(add(A, P), 0.5), scale(gauche, R * Math.cos(theta / 4)));
  return { centre, normale: normalize(n0), rayon: R, depart: normalize(sub(A, centre)), angle: theta };
}

/**
 * Tangentes possibles au départ `p`, dans le sens qui prolonge : celle d'un arc (comme Arc 2 points), puis celle de chaque
 * arête ou bout de courbe qui finit là. Le milieu d'une courbe n'en donne pas. Cherchées dans le contexte ouvert (la racine
 * sinon), rendues en coordonnées du monde.
 */
function tangentesAuDepart(m: Modele, p: Vec3, lieu: LieuOuvert): Vec3[] {
  const c = contexte(m, lieu.dans), monde = depuisContexteEdition({ ...lieu, modele: m });
  const s = Object.values(c.sommets).find((x) => egal(monde(x.position), p));
  if (!s) return [];
  const r: Vec3[] = [], arc = tangenteDepuisExtremite(m, p, lieu);
  if (arc) r.push(arc.tangente);
  const incidentes = Object.values(c.aretes).filter((a) => a.a === s.id || a.b === s.id);
  const parCourbe = (k: Id): number => incidentes.filter((b) => b.courbe === k).length;
  for (const a of incidentes) {
    // Un arc est déjà lu ci-dessus avec sa tangente exacte, pas celle de son dernier segment.
    if (a.courbe !== undefined && (parCourbe(a.courbe) !== 1 || c.courbes[a.courbe]?.genre === "arc")) continue;
    const autre = c.sommets[a.a === s.id ? a.b : a.a];
    if (autre) r.push(normalize(sub(monde(s.position), monde(autre.position))));
  }
  return r;
}

/** Arc du verrou, du départ au point `P` ; `null` si P est aligné avec la tangente. */
function arcVerrouille(debut: Vec3, tangente: Vec3, P: Vec3): ArcGeo | null {
  const d = sub(P, debut);
  return len(sub(d, scale(tangente, dot(d, tangente)))) <= TOL ? null : arcTangent(debut, tangente, P);
}

/** Arc du verrou qui finit dans la direction du curseur ; `null` si le curseur est au centre ou avant le 2e point. */
function finVerrouillee(base: ArcGeo, curseur: Vec3): ArcGeo | null {
  const q = sub(curseur, base.centre), dansPlan = sub(q, scale(base.normale, dot(q, base.normale)));
  if (len(dansPlan) <= TOL) return null;
  const angle = angleDe(base, add(base.centre, dansPlan));
  return angle < base.angle - 1e-9 ? null : { ...base, angle };
}

/** Aperçu de l'état pour son curseur, avec ou sans verrou. */
function apercuDe(e: EtatArc3Points): ArcGeo | null {
  if (!e.debut || !e.curseur) return null;
  if (e.etape === 2) return e.tangente ? arcVerrouille(e.debut, e.tangente, e.curseur) : null;
  if (!e.second) return null;
  if (!e.tangente) return arcParTroisPoints(e.debut, e.second, e.curseur);
  const base = arcVerrouille(e.debut, e.tangente, e.second);
  return base && finVerrouillee(base, e.curseur);
}

/** Alt : verrouille ou libère la tangence. */
function basculerTangence(etat: EtatArc3Points, ctx: ContexteOutil): EtatArc3Points {
  if (etat.tangente) {
    const libre = { ...etat, tangente: null, texte: null };
    return { ...libre, apercu: apercuDe(libre) };
  }
  const possibles = etat.debut ? tangentesAuDepart(ctx.modele, etat.debut, ctx) : [];
  if (!etat.debut || !possibles.length) return { ...etat, erreur: MSG_SANS_TANGENTE };
  const vise = etat.second ?? etat.curseur, d = vise ? sub(vise, etat.debut) : null;
  const tangente = d ? possibles.reduce((a, b) => (dot(b, d) > dot(a, d) + TOL ? b : a)) : possibles[0]!;
  if (etat.second && !arcVerrouille(etat.debut, tangente, etat.second)) return { ...etat, erreur: MSG_TANGENCE_CONTRAIRE };
  const verrouille = { ...etat, tangente, texte: null };
  return { ...verrouille, apercu: apercuDe(verrouille) };
}

function creer(etat: EtatArc3Points, ctx: ContexteOutil, p: ParamsArc3, texte: string | null, remplace: Derniere<ParamsArc3> | null): Transition<EtatArc3Points> {
  const base = remplace ? remplace.avant : ctx.modele;
  try {
    const r = ajouterArc(base, pointsArc(p.arc, p.cotes), { centre: p.arc.centre, rayon: p.arc.rayon, normale: p.arc.normale }, optionsTrace({ ...ctx, modele: base }));
    return {
      etat: { ...retour(etat), cotes: p.cotes, texte, erreur: null, derniere: { avant: base, apres: r.modele, params: p, lieu: lieuTrace(ctx) } },
      modele: r.modele,
      operation: outil(ID_ARC_3_POINTS).libelle,
      ...(remplace ? { remplaceDernier: true } : {}),
    };
  } catch (e) {
    return { etat: { ...etat, texte, erreur: messageErreur(e) } };
  }
}

function traiter(etat0: EtatArc3Points, ev: EvenementOutil, ctx: ContexteOutil): Transition<EtatArc3Points> {
  // Relâcher une touche n'est pas un geste : un refus dit à l'appui reste lisible.
  if (ev.genre === "touche" && ev.etat !== "enfoncee") return { etat: etat0 };
  const garde = ev.genre === "survol" && (etat0.erreur === MSG_SANS_TANGENTE || etat0.erreur === MSG_TANGENCE_CONTRAIRE);
  const etat: EtatArc3Points = { ...etat0, erreur: garde ? etat0.erreur : null };
  switch (ev.genre) {
    case "survol":
    case "clic": {
      const { inference, normale } = viserLibre(ctx, ev, etat.etape === 3 ? (etat.second ?? undefined) : (etat.debut ?? undefined));
      if (etat.etape === 1) {
        if (ev.genre === "survol") return { etat: { ...etat, inference, normaleSurvol: normale } };
        return { etat: { ...retour(etat), etape: 2, debut: inference.point, normale, inference, texte: null, derniere: null } };
      }
      const debut = etat.debut as Vec3;
      if (etat.etape === 2) {
        const vise: EtatArc3Points = { ...etat, inference, curseur: inference.point, texte: null };
        const apercu = apercuDe(vise);
        const suivant: EtatArc3Points = { ...vise, apercu, ...(apercu ? { erreur: null } : {}) };
        if (ev.genre === "survol" || dist(inference.point, debut) <= TOL) return { etat: suivant };
        if (etat.tangente && !suivant.apercu) return { etat: { ...suivant, erreur: MSG_TANGENCE_CONTRAIRE } };
        return { etat: { ...suivant, etape: 3, second: inference.point, curseur: null, apercu: null } };
      }
      const vise: EtatArc3Points = { ...etat, inference, curseur: inference.point, texte: null };
      const apercu = apercuDe(vise);
      // Verrou : la fin est sur le cercle, pas toujours au point accroché.
      const fin = etat.tangente && apercu ? finArc(apercu) : null;
      const suivant: EtatArc3Points = { ...vise, apercu, ...(fin && dist(fin, inference.point) > TOL ? { inference: inferenceBrute(fin) } : {}) };
      if (ev.genre === "survol") return { etat: suivant };
      if (!apercu) return { etat: etat.tangente ? { ...suivant, erreur: MSG_AVANT_SECOND } : suivant };
      return creer(suivant, ctx, { arc: apercu, cotes: etat.cotes }, null, null);
    }
    case "touche": {
      if (ev.touche === "CtrlPlus" || ev.touche === "CtrlMoins") {
        const r = ajusterSegments(etat.cotes, ev.touche === "CtrlPlus" ? 1 : -1);
        return { etat: { ...etat, cotes: r.cotes, erreur: r.erreur, texte: null } };
      }
      if (ev.touche === "Alt") return { etat: basculerTangence(etat, ctx) };
      return { etat };
    }
    case "saisie": {
      const texte = ev.texte;
      if (etat.etape === 1) {
        const r = analyserSaisie(texte, contexteSaisie("cotes", ctx));
        if (r.genre === "erreur") return { etat: { ...etat, texte, erreur: r.message } };
        if (r.genre !== "segments") return { etat: { ...etat, texte, erreur: "Saisie non reconnue." } };
        if (corrigeable(etat.derniere, ctx) && /s\s*$/i.test(texte)) {
          return creer(etat, ctx, { ...etat.derniere.params, cotes: r.nombre }, texte, etat.derniere);
        }
        return { etat: { ...etat, cotes: r.nombre, texte } };
      }
      const debut = etat.debut as Vec3;
      if (etat.etape === 2) {
        // « Ns » d'abord (la forme « longueur » du catalogue ne le couvre pas).
        const s = analyserSaisie(texte, contexteSaisie("cotes", ctx));
        if (s.genre === "segments" && /s\s*$/i.test(texte)) return { etat: { ...etat, cotes: s.nombre, texte } };
        const r = analyserSaisie(texte, contexteSaisie("longueur", ctx));
        if (r.genre === "erreur") return { etat: { ...etat, texte, erreur: r.message } };
        if (r.genre !== "longueur") return { etat: { ...etat, texte, erreur: "Saisie non reconnue." } };
        if (!(r.valeur > TOL)) return { etat: { ...etat, texte, erreur: "La longueur doit être strictement positive." } };
        const vers = etat.curseur && dist(etat.curseur, debut) > TOL ? normalize(sub(etat.curseur, debut)) : axesDuPlan(etat.normale, ctx.repere).u;
        const place = add(debut, scale(vers, r.valeur));
        if (etat.tangente && !arcVerrouille(debut, etat.tangente, place)) return { etat: { ...etat, texte, erreur: MSG_TANGENCE_CONTRAIRE } };
        return { etat: { ...etat, etape: 3, second: place, curseur: null, apercu: null, texte } };
      }
      const r = analyserSaisie(texte, contexteSaisie("angle-arc", ctx));
      if (r.genre === "erreur") return { etat: { ...etat, texte, erreur: r.message } };
      if (r.genre === "segments") return { etat: { ...etat, cotes: r.nombre, texte } };
      if (r.genre !== "angle") return { etat: { ...etat, texte, erreur: "Saisie non reconnue." } };
      const theta = Math.abs(r.radians);
      if (theta === 0 || Math.abs(r.degres) >= 360) return { etat: { ...etat, texte, erreur: MSG_ANGLE_3P } };
      const second = etat.second as Vec3;
      let a: ArcGeo | null;
      const base = etat.tangente ? arcVerrouille(debut, etat.tangente, second) : etat.apercu;
      if (base) {
        if (theta < angleDe(base, second) - 1e-12) return { etat: { ...etat, texte, erreur: MSG_PASSE_PAR } };
        a = { ...base, angle: theta };
      } else {
        a = arcMilieu(debut, second, etat.normale, theta);
      }
      if (!a) return { etat: { ...etat, texte, erreur: "Saisie non reconnue." } };
      return creer(etat, ctx, { arc: a, cotes: etat.cotes }, texte, null);
    }
    case "echap":
      return { etat: { ...retour(etat), texte: null } };
    default:
      return { etat };
  }
}

function vueArc3(etat: EtatArc3Points, ctx: ContexteOutil): VueOutil {
  const sep = ctx.separateurDecimal;
  const e = etape(ID_ARC_3_POINTS, etat.etape - 1);
  let valeur = etat.texte;
  let attendu = e.saisie?.attendu ?? "aucune";
  if (etat.etape === 1) valeur ??= String(etat.cotes);
  else if (etat.etape === 2) valeur ??= etat.debut && etat.curseur ? `${prefixe(etat.inference)}${formaterLongueur(dist(etat.debut, etat.curseur), sep)}` : "";
  else valeur ??= etat.apercu ? `${prefixe(etat.inference)}${formaterAngle((etat.apercu.angle * 180) / Math.PI, sep)}` : "";
  if (etat.etape === 1 && corrigeable(etat.derniere, ctx)) attendu = "cotes";
  let apercu = APERCU_VIDE;
  if (etat.debut) {
    const lignes: Vec3[][] = [];
    if (etat.etape === 2 && etat.curseur) lignes.push(etat.apercu ? pointsArc(etat.apercu, etat.cotes) : [etat.debut, etat.curseur]);
    if (etat.etape === 3 && etat.second) {
      const base = etat.tangente && !etat.apercu ? arcVerrouille(etat.debut, etat.tangente, etat.second) : null;
      if (etat.apercu ?? base) lignes.push(pointsArc((etat.apercu ?? base) as ArcGeo, etat.cotes));
      else lignes.push([etat.debut, etat.second]);
      if (etat.curseur && !etat.tangente) lignes.push([etat.second, etat.curseur]);
    }
    apercu = { lignes, faces: [] };
  }
  const consigne = etat.tangente ? `${e.consigne ?? ""} | ${CONSIGNE_TANGENCE}` : (e.consigne ?? "");
  return vue(consigne, mesures(e.libelleMesures, valeur, contexteSaisie(attendu, ctx)), etat.inference, apercu, ctx, etat.erreur);
}

export const MACHINE_ARC_3_POINTS: MachineOutil<EtatArc3Points> = {
  id: ID_ARC_3_POINTS,
  initial,
  traiter,
  vue: vueArc3,
};

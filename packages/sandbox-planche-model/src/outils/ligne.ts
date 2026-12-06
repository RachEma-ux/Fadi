/**
 * Outil Ligne (cahier-planche §4.4, relevés outils-dessin §4 et complements-modification §7) — machine pure.
 *
 * Étape 1 : un clic place la première extrémité. Étape 2 : segment élastique ; un clic ou une saisie au champ
 * Mesures (longueur dans la direction du curseur, négative = sens inverse ; point absolu `[x;y;z]` ou relatif
 * `<dx;dy;dz>`) crée le segment et la chaîne CONTINUE depuis son extrémité. La chaîne se termine (retour à
 * l'étape 1) quand le segment revient au départ de la chaîne ou qu'il crée une face (fermeture d'une boucle,
 * découpe d'une face). À l'étape 1, une longueur saisie corrige le dernier segment (`remplaceDernier`).
 *
 * Modificateurs : → ← ↑ verrou de direction rouge / vert / bleu, ↓ parallèle / perpendiculaire à la dernière arête
 * survolée (sans référence : longueur bloquée à 0) — bascules, 2ᵉ appui = déverrouiller ; Maj MAINTENUE = verrou de
 * l'inférence courante (le segment « Alt = … » disparaît de la consigne) ; Alt = cycle des inférences linéaires,
 * appliqué au RELÂCHEMENT. Échap : annule le segment en cours, vide Mesures, l'outil reste actif.
 */
import { centreSelectionRejouable } from "./commun-modif.js";
import { ancrageTrace, operationRejouable } from "../operations-rejouables.js";
import { axesDeSaisie, contraindreAuPlan, formaterNombre, planDeTravailDe } from "./commun-formes.js";
import { controlerRessaut, pointChanfrein, saisieDuProjet } from "../saisie-projet.js";
import { REPERE_DU_MODELE } from "../reperes.js";
import { type Modele, ajouterSegment } from "../geometrie-libre.js";
import {
  type Inference,
  type Libelle,
  type ModeAlt,
  type Verrou,
  COULEURS,
  etatOutil, geometrieVisible,
  LIBELLES_MODE_ALT,
  LIBELLE_LIGNE_CONTRAINTE,
  inferer,
  modeAltSuivant,
} from "../inference.js";
import { analyserSaisie, type ContexteSaisie } from "../saisie-vcb.js";
import { type Vec3, AXE_Z, ORIGINE, TOL, add, cross, dist, dot, egal, len, normalize, scale, sub } from "../vecteur.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, Rayon, Touche, Transition, VueOutil } from "./machine.js";
import { etapeCatalogue, optionsDans, versContexteEdition } from "./selection.js";

/** Verrou des flèches : axe, direction (↓ avec arête de référence) ou « nul » (↓ sans référence). */
export type VerrouFleche =
  | { readonly touche: Touche; readonly verrou: Verrou }
  | { readonly touche: "FlecheBas"; readonly verrou: null };

export interface EtatLigne {
  readonly etape: 1 | 2;
  readonly depart: Vec3 | null;
  readonly debutChaine: Vec3 | null;
  readonly inference: Inference | null;
  readonly fleche: VerrouFleche | null;
  readonly verrouMaj: Verrou | null;
  readonly modeAlt: ModeAlt;
  readonly areteReference: { readonly a: Vec3; readonly b: Vec3 } | null;
  /**
   * Points de référence (« depuis le point », SketchUp) : sommets déjà posés de la chaîne et derniers points survolés. Le
   * curseur s'aligne avec eux sur les axes (guides pointillés rouge / vert / bleu) comme avec le point de départ.
   */
  readonly acquis: readonly Vec3[];
  /** Texte tapé, affiché dans Mesures après validation (jusqu'au prochain mouvement). */
  readonly texte: string | null;
  readonly erreur: string | null;
  /** (Cas 2, lot 2) Note après un chanfrein : ressaut comparé au maximum saisi, ou « non évalué ». */
  readonly note?: string | null;
  /** Dernier segment terminé (correction après coup). */
  readonly dernier: { readonly modeleAvant: Modele; readonly depart: Vec3; readonly direction: Vec3 } | null;
  /** Dernier rayon reçu, pour recalculer l'inférence après un changement de verrou. */
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  /**
   * (F02, lot 1b) Second champ de la saisie « pente ; … » : hauteur (rampe de seuil, cas 2) ou longueur le long de la
   * ligne ; Tab bascule. Absent = hauteur.
   */
  readonly secondChamp?: "hauteur" | "longueur";
  /** (F02, lot 1b) Dernière ligne à pente imposée : une saisie retapée avant tout mouvement du curseur la corrige. */
  readonly pentePosee?: {
    readonly avant: EtatLigne;
    readonly modeleAvant: Modele;
    readonly horizontale: Vec3;
    readonly bulle: { readonly point: Vec3; readonly texte: string };
  } | null;
}

const ATTENDU: ContexteSaisie["attendu"] = "longueur-ou-point";

/** Longueur affichée : `2,64 m` ; « ~ » si approchée (verrouillée ou arrondie à l'affichage). */
export function formaterLongueur(v: number, sep: "." | ",", approchee: boolean): string {
  const t = v.toFixed(2);
  const approx = approchee || Math.abs(Number(t) - v) > 1e-9;
  return `${approx ? "~ " : ""}${t.replace(".", sep)} m`;
}

function verrouCourant(e: EtatLigne): Verrou | undefined {
  return e.verrouMaj ?? e.fleche?.verrou ?? undefined;
}

const LIBELLE_MEME_LONGUEUR: Libelle = { fr: "Même longueur que l'arête", en: "Same length as edge" };
const TYPES_POINT = new Set(["extremite", "milieu", "intersection", "centre", "origine"]);

/**
 * Même longueur : quand le segment en cours atteint la longueur de l'arête de référence (la dernière survolée), le point
 * est ajusté à cette longueur exacte, dans la direction courante, et signalé. Jamais sur un point accroché ni sur une
 * ligne qui ne passe pas par le départ (guide « depuis le point »), pour ne pas défaire l'inférence.
 */
function avecMemeLongueur(e: EtatLigne, i: Inference, tolerance: number): Inference {
  const ref = e.areteReference;
  if (!ref || e.etape !== 2 || !e.depart || i.verrouillee || TYPES_POINT.has(i.type)) return i;
  if (i.origineLigne && dist(i.origineLigne, e.depart) > TOL) return i;
  const L = dist(ref.a, ref.b);
  const v = sub(i.point, e.depart);
  const d = len(v);
  if (L < TOL || d < TOL || Math.abs(d - L) > tolerance * 0.8) return i;
  return { ...i, point: add(e.depart, scale(normalize(v), L)), libelle: { fr: `${i.libelle.fr ? `${i.libelle.fr} · ` : ""}${LIBELLE_MEME_LONGUEUR.fr}`, en: `${i.libelle.en ? `${i.libelle.en} · ` : ""}${LIBELLE_MEME_LONGUEUR.en}` }, memeLongueur: true };
}

function inferenceLigne(e: EtatLigne, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  return avecMemeLongueur(e, inferenceLigneBrute(e, ctx, r, tolerance), tolerance);
}

function inferenceLigneBrute(e: EtatLigne, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  if (e.etape === 2 && e.depart && e.fleche && e.fleche.verrou === null && !e.verrouMaj) {
    // ↓ sans arête de référence : longueur bloquée à 0,00 m (obs).
    return { point: e.depart, type: "parallele", couleur: COULEURS.parallele, libelle: LIBELLE_LIGNE_CONTRAINTE, verrouillee: true };
  }
  const v = verrouCourant(e);
  const i = inferer({
    rayon: r,
    tolerance,
    geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)),
    modeAlt: e.modeAlt,
    ...(e.etape === 2 && e.depart ? { depart: e.depart } : {}),
    ...(v ? { verrou: v } : {}),
    ...(e.areteReference ? { areteReference: e.areteReference } : {}),
    ...(e.etape === 2 && e.depart && e.acquis.length > 0 ? { pointsReference: e.acquis.filter((p) => dist(p, e.depart as Vec3) > TOL) } : {}),
      ...axesDeSaisie(ctx),
  });
  // Chantier Axes (AX-1) : plan de travail verrouillé — le point reste sur le plan (§ 5.3).
  const plan = planDeTravailDe(ctx);
  return plan.verrouille ? contraindreAuPlan(i, r, plan) : i;
}

/** Mémorise la dernière arête survolée (référence de ↓). */
function reference(e: EtatLigne, i: Inference, ctx: ContexteOutil): EtatLigne["areteReference"] {
  if (i.entite === undefined || !["extremite", "milieu", "sur-arete"].includes(i.type)) return e.areteReference;
  const a = geometrieVisible(ctx.modele, etatOutil(ctx)).aretes.find((x) => x.id === i.entite);
  return a ? { a: a.a, b: a.b } : e.areteReference;
}

const TYPES_ACQUIS = new Set(["extremite", "milieu", "intersection", "centre"]);
const MAX_ACQUIS = 4;

/** Ajoute un point aux références (dédoublonné, les plus récentes d'abord conservées). */
function avecAcquis(e: EtatLigne, ...pts: Vec3[]): EtatLigne {
  let l = [...e.acquis];
  for (const p of pts) l = [...l.filter((q) => dist(q, p) > TOL), p];
  return { ...e, acquis: l.slice(-MAX_ACQUIS) };
}

/** Un point inféré (extrémité, milieu…) est acquis dès qu'il est visé : le curseur pourra s'aligner dessus ensuite. */
function acquerir(e: EtatLigne, i: Inference): EtatLigne {
  return TYPES_ACQUIS.has(i.type) ? avecAcquis(e, i.point) : e;
}

/**
 * Symbole d'angle droit d'une ligne perpendiculaire à l'arête de référence : à l'endroit où le segment en cours coupe
 * cette arête (prolongée), seulement s'il le croise entre son départ et le curseur.
 */
export function angleDroitPerpendiculaire(e: EtatLigne): { sommet: Vec3; u: Vec3; v: Vec3 } | null {
  const i = e.inference;
  const ref = e.areteReference;
  if (e.etape !== 2 || !e.depart || !i || i.type !== "perpendiculaire" || !ref) return null;
  const d1 = sub(i.point, e.depart);
  const d2 = sub(ref.b, ref.a);
  if (len(d1) < TOL || len(d2) < TOL) return null;
  const w = sub(e.depart, ref.a);
  const a = dot(d1, d1);
  const b = dot(d1, d2);
  const c = dot(d2, d2);
  const den = a * c - b * b;
  if (Math.abs(den) < 1e-12) return null;
  const s = (b * dot(d2, w) - c * dot(d1, w)) / den;
  const t = (a * dot(d2, w) - b * dot(d1, w)) / den;
  const q1 = add(e.depart, scale(d1, s));
  const q2 = add(ref.a, scale(d2, t));
  if (dist(q1, q2) > 1e-4 || s <= 1e-6 || s >= 1 - 1e-6) return null;
  const versExtremiteLointaine = dist(q1, ref.a) > dist(q1, ref.b) ? sub(ref.a, q1) : sub(ref.b, q1);
  return { sommet: q1, u: normalize(versExtremiteLointaine), v: normalize(scale(d1, -1)) };
}

function recalculer(e: EtatLigne, ctx: ContexteOutil): EtatLigne {
  return e.rayon ? { ...e, inference: inferenceLigne(e, ctx, e.rayon.rayon, e.rayon.tolerance) } : e;
}

const finChaine = (e: EtatLigne): EtatLigne => ({
  ...e,
  etape: 1,
  depart: null,
  debutChaine: null,
  fleche: null,
  verrouMaj: null,
  acquis: [],
});

/** Crée le segment depart → q ; continue la chaîne ou la termine (retour au départ, face créée). */
function poser(e: EtatLigne, ctx: ContexteOutil, q: Vec3, texte: string | null): Transition<EtatLigne> {
  const depart = e.depart;
  if (!depart) return { etat: e };
  if (dist(depart, q) <= TOL) return { etat: { ...e, erreur: null } };
  const L = versContexteEdition(ctx);
  const r = ajouterSegment(ctx.modele, L(depart), L(q), optionsDans(ctx));
  const ferme = (e.debutChaine !== null && egal(q, e.debutChaine)) || r.rapport.crees.some((id) => id.startsWith("f"));
  const dernier = { modeleAvant: ctx.modele, depart, direction: normalize(sub(q, depart)) };
  const suite: EtatLigne = ferme
    ? { ...finChaine(e), dernier, texte, erreur: null, inference: null }
    : { ...avecAcquis(e, depart), depart: q, dernier, texte, erreur: null, verrouMaj: null };
  return { etat: suite, modele: r.modele, operation: "Ligne", operationRejouable: operationRejouable({ genre: "ligne", delta: sub(L(q), L(depart)), ancrage: ancrageTrace(L(depart), centreSelectionRejouable(ctx, ctx.selection)) }) };
}

function saisir(e: EtatLigne, ctx: ContexteOutil, texte: string): Transition<EtatLigne> {
  const res = analyserSaisie(texte, { ...saisieDuProjet(ctx.modele), attendu: ATTENDU, separateurDecimal: ctx.separateurDecimal });
  const avecTexte = { ...e, texte, erreur: null, note: null };
  if (res.genre === "erreur") return { etat: { ...e, texte, erreur: res.message } };
  if (res.genre === "chanfrein" && e.secondChamp === "longueur") return ligneAPente(e, ctx, texte, res.pente, res.hauteur);
  if (res.genre === "chanfrein") {
    if (res.pente < 0) return { etat: { ...e, texte, erreur: "Pente négative : pour descendre, donnez une hauteur négative." } };
    // (Cas 2, lot 2) Chanfrein : pente et hauteur, dans la direction horizontale du curseur ; ressaut signalé, jamais corrigé.
    if (e.etape !== 2 || !e.depart) return { etat: { ...e, texte, erreur: "Placez d'abord le pied du chanfrein." } };
    const vers = e.inference ? sub(e.inference.point, e.depart) : null;
    const P = vers ? pointChanfrein(e.depart, vers, res.pente, res.hauteur, (ctx.repere ?? REPERE_DU_MODELE).z) : null;
    if (!P) return { etat: { ...e, texte, erreur: "Orientez le curseur à l'horizontale pour donner la direction du chanfrein." } };
    const t = poser(e, ctx, P, texte);
    const c = controlerRessaut(ctx.modele, res.hauteur);
    const h = formaterNombre(Math.abs(res.hauteur), 3, ctx.separateurDecimal);
    const note =
      c.etat === "non-evalue"
        ? `Ressaut de ${h} m : non évalué (aucun maximum saisi dans Info modèle).`
        : c.etat === "au-dessus"
          ? `Ressaut de ${h} m au-dessus du maximum saisi (${formaterNombre(c.max, 3, ctx.separateurDecimal)} m, ${c.source}).`
          : `Ressaut de ${h} m dans le maximum saisi (${formaterNombre(c.max, 3, ctx.separateurDecimal)} m, ${c.source}).`;
    return { ...t, etat: { ...t.etat, note } };
  }
  if (res.genre === "point") {
    // (Cas 2, lot 2) « @ » : décalage depuis le point visé (désigné par le curseur, non posé).
    const vise = e.inference && e.inference.type !== "aucune" ? e.inference.point : null;
    if (res.reference === "depuis" && !vise) return { etat: { ...e, texte, erreur: "Visez d'abord le point de référence, puis tapez « @ » et le décalage." } };
    const base = res.reference === "absolue" ? ORIGINE : res.reference === "depuis" ? (vise as Vec3) : (e.depart ?? ORIGINE);
    const P = add(base, res.point);
    if (e.etape === 1) return { etat: { ...avecTexte, etape: 2, depart: P, debutChaine: P, dernier: null } };
    return poser(e, ctx, P, texte);
  }
  if (res.genre !== "longueur") return { etat: { ...e, texte, erreur: `Saisie « ${texte} » non reconnue.` } };
  if (res.valeur === 0) return { etat: { ...e, texte, erreur: "Longueur nulle : aucun segment créé." } };
  if (e.etape === 2 && e.depart) {
    const vers = e.inference ? sub(e.inference.point, e.depart) : null;
    if (!vers || len(vers) <= TOL) {
      return { etat: { ...e, texte, erreur: "Orientez le curseur pour donner la direction du segment." } };
    }
    return poser(e, ctx, add(e.depart, scale(normalize(vers), res.valeur)), texte);
  }
  // Étape 1 : correction du dernier segment terminé.
  const d = e.dernier;
  if (!d) return { etat: { ...e, texte, erreur: "Placez d'abord la première extrémité." } };
  const L = versContexteEdition({ ...ctx, modele: d.modeleAvant });
  const q = add(d.depart, scale(d.direction, res.valeur));
  const r = ajouterSegment(d.modeleAvant, L(d.depart), L(q), optionsDans(ctx));
  return { etat: avecTexte, modele: r.modele, remplaceDernier: true, operation: "Ligne", operationRejouable: operationRejouable({ genre: "ligne", delta: sub(L(q), L(d.depart)), ancrage: ancrageTrace(L(d.depart), centreSelectionRejouable({ ...ctx, modele: d.modeleAvant }, ctx.selection)) }) };
}

/**
 * (F02, lot 1b) Ligne à pente imposée et longueur donnée : « 5 % ; 3 m » trace 3 m le long de la ligne, à 5 %, dans la
 * direction horizontale du curseur ; « -2 % ; 4 m » descend. Un pas d'historique ; retapée avant tout mouvement du
 * curseur, la saisie corrige la ligne (même départ, même direction).
 */
function ligneAPente(e: EtatLigne, ctx: ContexteOutil, texte: string, pente: number, longueur: number): Transition<EtatLigne> {
  const z = normalize((ctx.repere ?? REPERE_DU_MODELE).z);
  const corr = e.pentePosee ?? null;
  const base = corr ? corr.avant : e;
  if (base.etape !== 2 || !base.depart) return { etat: { ...e, texte, erreur: "Placez d'abord le départ de la ligne." } };
  let horizontale = corr?.horizontale ?? null;
  if (!horizontale) {
    const vers = e.inference ? sub(e.inference.point, base.depart) : null;
    const h = vers ? sub(vers, scale(z, dot(vers, z))) : null;
    if (!h || len(h) <= TOL) return { etat: { ...e, texte, erreur: "Orientez le curseur à l'horizontale pour donner la direction de la ligne." } };
    horizontale = normalize(h);
  }
  const course = longueur / Math.sqrt(1 + pente * pente);
  const montee = pente * course;
  const P = add(add(base.depart, scale(horizontale, course)), scale(z, montee));
  const modeleAvant = corr ? corr.modeleAvant : ctx.modele;
  const t = poser(base, { ...ctx, modele: modeleAvant }, P, texte);
  if (!t.modele) return { etat: { ...e, texte, erreur: t.etat.erreur } };
  const sep = ctx.separateurDecimal;
  const pc = formaterNombre(pente * 100, 2, sep).replace(/[.,]?0+$/, "");
  const ecart = `${montee >= 0 ? "montée" : "descente"} ${formaterNombre(Math.abs(montee), 2, sep)} m`;
  const note = `Ligne : pente ${pc} % sur ${formaterNombre(Math.abs(longueur), 2, sep)} m (${ecart}). Tab : saisir une hauteur au lieu d'une longueur.`;
  const angle = (Math.atan(Math.abs(pente)) * 180) / Math.PI;
  const bulle = { point: P, texte: `${formaterNombre(Math.abs(pente) * 100, 1, sep)} % · ${formaterNombre(angle, 1, sep)}° · ${formaterNombre(Math.abs(longueur), 2, sep)} m` };
  return {
    ...t,
    etat: { ...t.etat, secondChamp: "longueur", note, pentePosee: { avant: base, modeleAvant, horizontale, bulle } },
    ...(corr ? { remplaceDernier: true } : {}),
  };
}

function touche(e: EtatLigne, ev: Extract<EvenementOutil, { genre: "touche" }>, ctx: ContexteOutil): EtatLigne {
  const t = ev.touche;
  // (F02, lot 1b) Tab : le second champ de « pente ; … » passe de la hauteur à la longueur, et retour.
  if (t === "Tab") return ev.etat === "enfoncee" ? { ...e, secondChamp: e.secondChamp === "longueur" ? "hauteur" : "longueur", pentePosee: null } : e;
  if (t === "Maj") {
    if (ev.etat === "relachee") return recalculer({ ...e, verrouMaj: null }, ctx);
    if (e.etape === 2 && e.inference && !e.verrouMaj) return { ...e, verrouMaj: { genre: "inference", inference: e.inference } };
    return e;
  }
  if (t === "Alt") {
    if (ev.etat !== "relachee" || e.etape !== 2) return e;
    return recalculer({ ...e, modeAlt: modeAltSuivant(e.modeAlt) }, ctx);
  }
  if (ev.etat !== "enfoncee") return e;
  if (t === "FlecheDroite" || t === "FlecheGauche" || t === "FlecheHaut") {
    if (e.fleche?.touche === t) return recalculer({ ...e, fleche: null }, ctx);
    const axe = t === "FlecheDroite" ? "x" : t === "FlecheGauche" ? "y" : "z";
    return recalculer({ ...e, fleche: { touche: t, verrou: { genre: "axe", axe } } }, ctx);
  }
  if (t === "FlecheBas") {
    if (e.fleche?.touche === t) return recalculer({ ...e, fleche: null }, ctx);
    const ref = e.areteReference;
    if (!ref) return recalculer({ ...e, fleche: { touche: "FlecheBas", verrou: null } }, ctx);
    const par = normalize(sub(ref.b, ref.a));
    let perp = cross(AXE_Z, par);
    if (len(perp) < 1e-9) perp = cross({ x: 1, y: 0, z: 0 }, par);
    perp = normalize(perp);
    // Parallèle ou perpendiculaire : la plus proche de la direction courante du curseur (choix Fadi).
    const cur = e.depart && e.inference ? sub(e.inference.point, e.depart) : null;
    const perpendiculaire = cur !== null && len(cur) > TOL && Math.abs(dot(cur, perp)) > Math.abs(dot(cur, par));
    const verrou: Verrou = perpendiculaire
      ? { genre: "direction", direction: perp, type: "perpendiculaire" }
      : { genre: "direction", direction: par, type: "parallele" };
    return recalculer({ ...e, fleche: { touche: "FlecheBas", verrou } }, ctx);
  }
  return e;
}

export const machineLigne: MachineOutil<EtatLigne> = {
  id: "ligne",
  initial: () => ({
    etape: 1,
    depart: null,
    debutChaine: null,
    inference: null,
    fleche: null,
    verrouMaj: null,
    modeAlt: "tout",
    areteReference: null,
    acquis: [],
    texte: null,
    erreur: null,
    dernier: null,
    rayon: null,
  }),

  traiter(etat, ev, ctx): Transition<EtatLigne> {
    switch (ev.genre) {
      case "survol": {
        const e0: EtatLigne = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceLigne(e0, ctx, ev.rayon, ev.tolerance);
        return { etat: { ...acquerir(e0, i), inference: i, areteReference: reference(e0, i, ctx), texte: null, erreur: null, pentePosee: null } };
      }
      case "clic": {
        const e0: EtatLigne = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance }, texte: null, erreur: null, note: null, pentePosee: null };
        const i = inferenceLigne(e0, ctx, ev.rayon, ev.tolerance);
        if (e0.etape === 1) {
          return { etat: { ...avecAcquis(e0, i.point), etape: 2, depart: i.point, debutChaine: i.point, inference: i, dernier: null } };
        }
        return poser({ ...acquerir(e0, i), inference: i }, ctx, i.point, null);
      }
      case "saisie":
        return saisir(etat, ctx, ev.texte);
      case "touche":
        return { etat: touche(etat, ev, ctx) };
      case "echap":
        return { etat: { ...finChaine(etat), texte: null, erreur: null, dernier: null, pentePosee: null } };
      case "appui":
      case "glisser":
      case "relache":
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const e = etapeCatalogue("ligne", etat.etape - 1);
    let consigne = e.consigne ?? "";
    if (etat.etape === 2) {
      const mode = LIBELLES_MODE_ALT[etat.modeAlt].fr.toLowerCase();
      consigne = consigne.replace("(toutes actives)", `(${mode})`);
      if (etat.verrouMaj) consigne = consigne.split(" | ").filter((s) => !s.startsWith("Alt =")).join(" | ");
    }
    const i = etat.inference;
    const angle = angleDroitPerpendiculaire(etat);
    const valeur =
      etat.texte ??
      (etat.etape === 2 && etat.depart && i ? formaterLongueur(dist(etat.depart, i.point), ctx.separateurDecimal, i.verrouillee) : "");
    const parLongueur = etat.secondChamp === "longueur";
    return {
      consigne,
      mesures: {
        libelle: parLongueur ? "Pente ; longueur" : (e.libelleMesures ?? "Longueur"),
        valeur,
        saisie: { attendu: ATTENDU, separateurDecimal: ctx.separateurDecimal },
        ...(parLongueur ? { aide: "Tab : hauteur" } : {}),
      },
      inference: i,
      ...(angle ? { angleDroit: angle } : {}),
      ...(i?.memeLongueur && etat.areteReference && etat.depart
        ? { egaliteLongueur: { a: [etat.areteReference.a, etat.areteReference.b] as const, b: [etat.depart, i.point] as const } }
        : {}),
      ...(etat.etape === 2 && etat.acquis.length > 0 ? { references: etat.acquis } : {}),
      apercu: {
        lignes: etat.etape === 2 && etat.depart && i ? [[etat.depart, i.point]] : [],
        faces: [],
        ...(etat.pentePosee ? { etiquettes: [etat.pentePosee.bulle] } : {}),
      },
      selection: ctx.selection,
      survol: [],
      erreur: etat.erreur,
      ...(etat.note ? { note: etat.note } : {}),
    };
  },
};

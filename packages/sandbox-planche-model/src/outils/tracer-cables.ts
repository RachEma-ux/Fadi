/**
 * Outil « Tracer les câbles » (famille F21, lot 2 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot2a-tracer-cable.png` et `f21-lot2b-cables-circuit.png`, validation n° 102 du 05.12.2026) — machine pure.
 *
 * Un clic sur un appareil le prend comme départ, un second clic sur un autre appareil comme arrivée : le chemin
 * mur-plafond-mur est calculé (`trace-cables.ts`) et s'affiche en aperçu avec ses coins en poignées. Glisser une poignée
 * déplace le coin dans le plan horizontal du passage. Le champ Mesures lit « passage ; réserve » (retombée sous le
 * plafond, réserve de longueur), le panneau aussi. « Poser » (bouton, Entrée, ou Entrée sur un champ Mesures vide) pose le
 * câble en un pas, ou enregistre le câble rouvert par « Modifier le chemin ». Aucune retombée ni réserve n'est proposée :
 * le passage part de 0 (au plafond), la réserve vide reste non saisie.
 */
import type { Id } from "../geometrie-libre.js";
import type { AppareilElectrique } from "../reseaux-electriques.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type ApercuCable, type ErreurCable, type P2Cable, apercuCable, appareilSousRayon, modifierCable, poserCable, saisieDuCable } from "../trace-cables.js";
import type { Vec3 } from "../vecteur.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_TRACER_CABLES = "tracer-cables";
export const CONSIGNE_CABLES = "Tracer les câbles : cliquez l'appareil de départ puis celui d'arrivée. Mesures : « passage ; réserve ».";
export const CONSIGNE_CABLES_ARRIVEE = "Tracer les câbles : cliquez l'appareil d'arrivée. Mesures : « passage ; réserve ».";
export const CONSIGNE_CABLES_POIGNEES = "Tracer les câbles : glissez un coin pour modifier le chemin ; Entrée pose le câble. Mesures : « passage ; réserve ».";
export const ERREUR_CABLE_SANS_APPAREIL = "Cliquez sur un appareil posé.";
export const ERREUR_CABLE_DANS_OBJET = "Un câble se trace entre appareils du modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_CABLE: Readonly<Record<ErreurCable, string>> = {
  circuit: "Choisissez le circuit du câble.",
  depart: "Appareil de départ introuvable.",
  arrivee: "Appareil d'arrivée introuvable.",
  "meme-appareil": "Le départ et l'arrivée sont le même appareil.",
  "sans-place": "Un des appareils a perdu sa place sur son mur.",
  "sans-plafond": "Ni plafond ni hauteur d'étage : le passage sous le plafond n'est pas évalué, le tracé est refusé.",
  passage: "Passage : tapez une retombée positive ou nulle, plus petite que la hauteur sous plafond.",
  reserve: "Réserve : tapez une valeur positive ou nulle, ou laissez vide.",
  coins: "Coins illisibles.",
  absent: "Câble introuvable.",
};

/** Ce que le panneau fournit à l'outil : le circuit choisi et la couleur de la balise si elle est créée. */
export interface ParametresOutilCable {
  readonly circuit: string | null;
  readonly couleurBalise: string;
  /** Appareils affichés dans la vue (étage isolé, mur masqué, balise) : seuls ceux-là se visent ; absent = tous. */
  readonly visible?: (a: AppareilElectrique) => boolean;
}

export interface EtatCable {
  readonly depart: Id | null;
  readonly arrivee: Id | null;
  /** Coins glissés ; `null` = coin calculé. */
  readonly coins: readonly P2Cable[] | null;
  /** Poignée en cours de glisser. */
  readonly glisse: number | null;
  readonly passage: number;
  readonly reserve: number | null;
  /** Câble rouvert par « Modifier le chemin » ; `null` = nouveau câble. */
  readonly edition: Id | null;
  /** Taille de dessin des poignées (m), lue de l'accrochage : jamais une dimension de projet. */
  readonly taille: number;
  readonly erreur: string | null;
}

const texte = (v: number, sep: string) => v.toFixed(2).replace(".", sep);

/** Aperçu courant : chemin, poignées et longueurs, ou le motif du refus ; `null` tant que départ ou arrivée manque. */
export function apercuOutilCable(e: EtatCable, ctx: ContexteOutil): ApercuCable | ErreurCable | null {
  if (!e.depart || !e.arrivee) return null;
  return apercuCable(ctx.modele, { circuit: ctx.parametresCable?.circuit ?? null, depart: e.depart, arrivee: e.arrivee, passage: e.passage, reserve: e.reserve, coins: e.coins });
}

/** Point du rayon dans le plan horizontal z, ou `null` (rayon parallèle, ou derrière l'œil). */
function dansLePlan(r: Rayon, z: number): P2Cable | null {
  if (Math.abs(r.direction.z) < 1e-9) return null;
  const t = (z - r.origine.z) / r.direction.z;
  if (t <= 0) return null;
  return { x: r.origine.x + r.direction.x * t, y: r.origine.y + r.direction.y * t };
}

function poser(e: EtatCable, ctx: ContexteOutil): Transition<EtatCable> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_CABLE_DANS_OBJET } };
  if (!e.depart || !e.arrivee) return { etat: { ...e, erreur: ERREUR_CABLE_SANS_APPAREIL } };
  const circuit = ctx.parametresCable?.circuit ?? null;
  const r = e.edition
    ? modifierCable(ctx.modele, e.edition, { circuit, passage: e.passage, reserve: e.reserve, coins: e.coins })
    : poserCable(ctx.modele, { circuit, depart: e.depart, arrivee: e.arrivee, passage: e.passage, reserve: e.reserve, coins: e.coins }, ctx.parametresCable?.couleurBalise ?? "#e0a100");
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_CABLE[r.erreur] } };
  return { etat: { ...e, depart: null, arrivee: null, coins: null, glisse: null, edition: null, erreur: null }, modele: r.modele, operation: e.edition ? "Modifier le chemin du câble" : "Câble électrique" };
}

/** Passage et / ou réserve lus (texte en m) ; une réserve vide redevient « non saisie ». */
function lireLongueur(v: string, ctx: ContexteOutil): number | null | string {
  const r = analyserSaisie(v, saisieDe("longueur", ctx));
  return r.genre === "longueur" ? r.valeur : r.genre === "erreur" ? r.message : "Tapez une longueur.";
}

export const machineTracerCables: MachineOutil<EtatCable> = {
  id: ID_TRACER_CABLES,
  initial: () => ({ depart: null, arrivee: null, coins: null, glisse: null, passage: 0, reserve: null, edition: null, taille: 0.1, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatCable> {
    switch (ev.genre) {
      case "survol":
        return { etat: { ...etat, taille: Math.max(ev.tolerance * 2, 1e-3) } };
      case "clic": {
        const id = appareilSousRayon(ctx.modele, ev.rayon, Math.max(ev.tolerance * 3, 1e-3), ctx.parametresCable?.visible);
        if (!id) return { etat: etat.depart && etat.arrivee ? etat : { ...etat, erreur: ERREUR_CABLE_SANS_APPAREIL } };
        if (etat.edition) return { etat };
        if (!etat.depart || (etat.depart && etat.arrivee)) return { etat: { ...etat, depart: id, arrivee: null, coins: null, erreur: null } };
        if (id === etat.depart) return { etat: { ...etat, erreur: MOTIFS_ERREUR_CABLE["meme-appareil"] } };
        return { etat: { ...etat, arrivee: id, coins: null, erreur: null } };
      }
      case "appui": {
        const ap = apercuOutilCable(etat, ctx);
        if (!ap || typeof ap === "string") return { etat };
        const q = dansLePlan(ev.rayon, ap.zPassage);
        if (!q) return { etat };
        const rayon = Math.max(ev.tolerance * 2, etat.taille);
        let meilleur: { i: number; d: number } | null = null;
        ap.coins.forEach((c, i) => {
          const d = Math.hypot(c.x - q.x, c.y - q.y);
          if (d <= rayon && (!meilleur || d < meilleur.d)) meilleur = { i, d };
        });
        const m = meilleur as { i: number; d: number } | null;
        return m ? { etat: { ...etat, glisse: m.i, coins: ap.coins } } : { etat };
      }
      case "glisser": {
        if (etat.glisse === null || !etat.coins) return { etat };
        const ap = apercuOutilCable(etat, ctx);
        if (!ap || typeof ap === "string") return { etat };
        const q = dansLePlan(ev.rayon, ap.zPassage);
        if (!q) return { etat };
        const coins = etat.coins.map((c, i) => (i === etat.glisse ? q : c));
        return { etat: { ...etat, coins, erreur: null } };
      }
      case "relache":
        return { etat: { ...etat, glisse: null } };
      case "saisie": {
        if (ev.texte.trim() === "") return poser(etat, ctx);
        const r = analyserSaisie(ev.texte, saisieDe("dimensions2", ctx));
        if (r.genre === "erreur") return { etat: { ...etat, erreur: r.message } };
        if (r.genre !== "dimensions") return { etat: { ...etat, erreur: "Tapez « passage ; réserve » (ex. 0,15 ; 0,50)." } };
        const [p, res] = r.valeurs;
        if ((p !== null && p !== undefined && p < 0) || (res !== null && res !== undefined && res < 0)) return { etat: { ...etat, erreur: MOTIFS_ERREUR_CABLE.passage } };
        return { etat: { ...etat, passage: p ?? etat.passage, reserve: res ?? etat.reserve, erreur: null } };
      }
      case "touche":
        if (ev.touche === "Entree" && ev.etat === "enfoncee" && etat.depart && etat.arrivee) return poser(etat, ctx);
        return { etat };
      case "echap":
        return { etat: { ...etat, depart: null, arrivee: null, coins: null, glisse: null, edition: null, erreur: null } };
      default:
        return { etat };
    }
  },

  /**
   * Panneau : « passage » et « reserve » (texte en m, réserve vide = non saisie), « coins-calcules » (rend le coin
   * calculé), « modifier » (identifiant d'un câble posé : le rouvre), « poser », « annuler ».
   */
  configurer(etat, option, valeur, ctx): Transition<EtatCable> {
    if (option === "annuler") return { etat: { ...etat, depart: null, arrivee: null, coins: null, glisse: null, edition: null, erreur: null } };
    if (option === "coins-calcules") return { etat: { ...etat, coins: null } };
    if (!ctx) return { etat };
    if (option === "poser") return poser(etat, ctx);
    if (option === "modifier") {
      const c = ctx.modele.annotations?.cables?.[valeur];
      if (!c) return { etat: { ...etat, erreur: MOTIFS_ERREUR_CABLE.absent } };
      const s = saisieDuCable(c);
      return { etat: { ...etat, depart: s.depart, arrivee: s.arrivee, coins: s.coins, passage: s.passage, reserve: s.reserve, edition: c.id, glisse: null, erreur: null } };
    }
    if (option === "reserve" && valeur.trim() === "") return { etat: { ...etat, reserve: null, erreur: null } };
    if (option === "passage" || option === "reserve") {
      const v = lireLongueur(valeur, ctx);
      if (typeof v === "string") return { etat: { ...etat, erreur: v } };
      if (v === null || v < 0) return { etat: { ...etat, erreur: MOTIFS_ERREUR_CABLE[option === "passage" ? "passage" : "reserve"] } };
      return { etat: option === "passage" ? { ...etat, passage: v, erreur: null } : { ...etat, reserve: v, erreur: null } };
    }
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const ap = apercuOutilCable(etat, ctx);
    const sep = ctx.separateurDecimal;
    const consigne = !etat.depart ? CONSIGNE_CABLES : !etat.arrivee ? CONSIGNE_CABLES_ARRIVEE : CONSIGNE_CABLES_POIGNEES;
    const v = vueModif({
      consigne,
      mesures: { libelle: "Passage ; réserve", valeur: `${texte(etat.passage, sep)} ; ${etat.reserve === null ? "" : texte(etat.reserve, sep)}`, saisie: saisieDe("dimensions2", ctx) },
      ctx,
      erreur: etat.erreur ?? (typeof ap === "string" ? MOTIFS_ERREUR_CABLE[ap] : null),
      inference: null,
    });
    if (!ap || typeof ap === "string") return v;
    const milieu = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
    const plus = ap.chemin.length > 2 ? milieu(ap.chemin[1]!, ap.chemin[2]!) : milieu(ap.chemin[0]!, ap.chemin[1]!);
    return {
      ...v,
      apercu: {
        ...v.apercu,
        lignes: [ap.chemin],
        points: ap.coins.map((c) => ({ x: c.x, y: c.y, z: ap.zPassage })),
        etiquettes: [{ point: plus, texte: `${texte(ap.trace, sep)} m${etat.reserve === null ? "" : ` + ${texte(etat.reserve, sep)} m`}` }],
      },
    };
  },
};

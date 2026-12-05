/**
 * Outil « Poser un appareil électrique » (famille F21, lot 1 ; maquette `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot1a-poser-appareil.png`, point 42 validé le 29.11.2026) — machine pure.
 *
 * L'appareil (genre, élément de bibliothèque, circuit, repère) vient du panneau Réseaux électriques
 * (`ContexteOutil.parametresAppareil`). Au survol, l'appareil suit le curseur sur la face du mur visée ; sa hauteur
 * depuis le sol fini et sa distance à l'angle de référence s'affichent. Un clic fixe la place ; le champ Mesures
 * (« hauteur ; distance à l'angle ») ou les champs du panneau la corrigent ; Tab change d'angle de référence. « Poser »
 * (bouton du panneau ou Entrée sur un champ Mesures vide) pose l'appareil en un pas. Aucune hauteur n'est proposée.
 */
import { type ErreurAppareil, type PlaceAppareilMur, cibleAppareilMur, controlerPoseMur, distanceALAngle, distanceDepuisAngle, placeSurMur, poserAppareilMur } from "../appareils-electriques.js";
import { mursVisibles } from "../baies.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import type { ElementAppareil, GenreAppareil } from "../reseaux-electriques.js";
import { analyserSaisie } from "../saisie-vcb.js";
import type { Vec3 } from "../vecteur.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_APPAREIL_ELECTRIQUE = "appareil-electrique";
export const CONSIGNE_APPAREIL = "Poser un appareil : cliquez sur une face. Mesures : « hauteur ; distance à l'angle ». Tab change d'angle de référence.";
export const ERREUR_APPAREIL_SANS_FACE = "Visez d'abord la face d'un mur.";
export const ERREUR_APPAREIL_DANS_OBJET = "Un appareil se pose sur un mur du modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_APPAREIL: Readonly<Record<ErreurAppareil, string>> = {
  genre: "Genre d'appareil inconnu.",
  element: "Élément de bibliothèque illisible.",
  repere: "Repère : 1 à 60 caractères.",
  "repere-pris": "Un appareil porte déjà ce repère.",
  circuit: "Circuit introuvable.",
  "mur-absent": "Mur introuvable.",
  "hors-face": "L'appareil sortirait de la face du mur ou passerait l'angle.",
  hauteur: "Hauteur : tapez une valeur.",
  "hors-mur": "L'appareil sortirait de la hauteur du mur.",
  local: "Local introuvable ou contour ouvert.",
  "sans-plafond": "Ni plafond ni hauteur d'étage : la hauteur sous plafond n'est pas évaluée.",
  retombee: "Retombée : tapez une valeur positive ou nulle, plus petite que la hauteur sous plafond.",
  trame: "Trame : de 1 à 50 luminaires par direction.",
  entraxe: "Entraxe : tapez une valeur positive, plus petite que le local.",
  recul: "Recul : tapez une valeur positive ou nulle, plus petite que la moitié du local.",
  trop: "Trame trop grande : 400 luminaires au plus.",
  vide: "Aucun point de la trame ne tombe dans le local.",
};

/** Ce que le panneau fournit à l'outil : l'appareil à poser (la place vient de la vue). */
export interface ParametresOutilAppareil {
  readonly genre: GenreAppareil;
  readonly element: ElementAppareil | null;
  readonly circuit: string | null;
  readonly repere: string;
  /** Couleur de la balise « Électricité » si elle est créée (#rrggbb), donnée par l'interface. */
  readonly couleurBalise: string;
}

export interface EtatAppareil {
  readonly inference: Inference | null;
  /** Place sous le curseur (tant qu'aucune n'est fixée). */
  readonly cible: PlaceAppareilMur | null;
  /** Place fixée par un clic, corrigée au champ Mesures ou au panneau. */
  readonly fixee: PlaceAppareilMur | null;
  readonly angle: "gauche" | "droite";
  /** Taille de dessin du symbole conventionnel (m), lue de l'accrochage : jamais une dimension de projet. */
  readonly taille: number;
  readonly erreur: string | null;
}

const texte = (v: number, sep: string) => v.toFixed(2).replace(".", sep);

function inference(ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)) });
}

function viser(ctx: ContexteOutil, point: Vec3): PlaceAppareilMur | null {
  return cibleAppareilMur(ctx.modele, point, mursVisibles(ctx.modele, geometrieVisible(ctx.modele, etatOutil(ctx))));
}

/** Place courante : fixée, sinon sous le curseur. */
export const placeAppareil = (e: EtatAppareil): PlaceAppareilMur | null => e.fixee ?? e.cible;

/** Change hauteur et / ou distance à l'angle de la place fixée (ou survolée). */
function corriger(e: EtatAppareil, ctx: ContexteOutil, hauteur: number | null, distanceAngle: number | null): Transition<EtatAppareil> {
  const p = placeAppareil(e);
  const w = p ? ctx.modele.annotations?.murs?.[p.mur] : undefined;
  if (!p || !w) return { etat: { ...e, erreur: ERREUR_APPAREIL_SANS_FACE } };
  const distance = distanceAngle === null ? p.distance : distanceDepuisAngle(p, e.angle, distanceAngle);
  const q = placeSurMur(ctx.modele, w, p.cote, distance, hauteur ?? p.hauteur);
  if (!q) return { etat: { ...e, erreur: MOTIFS_ERREUR_APPAREIL["hors-face"] } };
  return { etat: { ...e, fixee: q, erreur: null } };
}

function poser(e: EtatAppareil, ctx: ContexteOutil): Transition<EtatAppareil> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_APPAREIL_DANS_OBJET } };
  const p = placeAppareil(e);
  const a = ctx.parametresAppareil;
  if (!p || !a) return { etat: { ...e, erreur: ERREUR_APPAREIL_SANS_FACE } };
  const r = poserAppareilMur(ctx.modele, { genre: a.genre, element: a.element, circuit: a.circuit, repere: a.repere, mur: p.mur, cote: p.cote, distance: p.distance, hauteur: p.hauteur }, a.couleurBalise);
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_APPAREIL[r.erreur] } };
  return { etat: { ...e, fixee: null, cible: null, erreur: null }, modele: r.modele, operation: "Appareil électrique" };
}

/** Aperçu : symbole sur la face, cote de hauteur depuis le sol de référence et cote de distance à l'angle. */
function apercu(e: EtatAppareil, ctx: ContexteOutil): VueOutil["apercu"] {
  const p = placeAppareil(e);
  if (!p) return { lignes: [], faces: [] };
  const a = ctx.parametresAppareil;
  const L = (a?.element?.largeur ?? e.taille) / 2;
  const H = (a?.element?.hauteur ?? e.taille) / 2;
  const n = p.normale;
  const c = { x: p.point.x + n.x * 2e-3, y: p.point.y + n.y * 2e-3, z: p.point.z };
  const pt = (i: number, j: number): Vec3 => ({ x: c.x + p.u.x * i, y: c.y + p.u.y * i, z: c.z + j });
  const cadre = [pt(-L, -H), pt(L, -H), pt(L, H), pt(-L, H), pt(-L, -H)];
  // Cotes : verticale du sol de référence au centre, horizontale de l'angle de référence au centre.
  const xAngle = (p.cote === "gauche") === (e.angle === "gauche") ? p.angles.fin : p.angles.debut;
  const bas = { ...c, z: p.base.z };
  const angle = pt(xAngle - p.distance, 0);
  const sep = ctx.separateurDecimal;
  const cote = e.angle === "gauche" ? "gauche" : "droit";
  return {
    lignes: [cadre],
    faces: [cadre.slice(0, 4)],
    pointilles: [[bas, c], [angle, c]],
    etiquettes: [
      { point: { x: (bas.x + c.x) / 2, y: (bas.y + c.y) / 2, z: (bas.z + c.z) / 2 }, texte: `${texte(p.hauteur, sep)} m ${p.base.depuis === "fini" ? "depuis le sol fini" : "depuis la dalle brute"}` },
      { point: { x: (angle.x + c.x) / 2, y: (angle.y + c.y) / 2, z: c.z }, texte: `${texte(distanceALAngle(p, e.angle), sep)} m depuis l'angle ${cote}` },
    ],
  };
}

export const machineAppareilElectrique: MachineOutil<EtatAppareil> = {
  id: ID_APPAREIL_ELECTRIQUE,
  initial: () => ({ inference: null, cible: null, fixee: null, angle: "gauche", taille: 0.1, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatAppareil> {
    switch (ev.genre) {
      case "survol": {
        const i = inference(ctx, ev.rayon, ev.tolerance);
        const taille = Math.max(ev.tolerance * 2, 1e-3);
        return { etat: { ...etat, inference: i, taille, cible: etat.fixee ? etat.cible : viser(ctx, i.point) } };
      }
      case "clic": {
        const i = inference(ctx, ev.rayon, ev.tolerance);
        const c = viser(ctx, i.point);
        if (!c) return { etat: { ...etat, inference: i, cible: null, erreur: ERREUR_APPAREIL_SANS_FACE } };
        return { etat: { ...etat, inference: i, cible: c, fixee: c, erreur: null } };
      }
      case "saisie": {
        if (ev.texte.trim() === "") return placeAppareil(etat) ? poser(etat, ctx) : { etat: { ...etat, erreur: ERREUR_APPAREIL_SANS_FACE } };
        const r = analyserSaisie(ev.texte, saisieDe("dimensions2", ctx));
        if (r.genre === "erreur") return { etat: { ...etat, erreur: r.message } };
        if (r.genre !== "dimensions") return { etat: { ...etat, erreur: "Tapez « hauteur ; distance à l'angle » (ex. 0,30 ; 1,20)." } };
        const [h, d] = r.valeurs;
        if (d !== null && d !== undefined && d < 0) return { etat: { ...etat, erreur: "Distance à l'angle : tapez une valeur positive ou nulle." } };
        return corriger(etat, ctx, h ?? null, d ?? null);
      }
      case "touche":
        if (ev.touche === "Tab" && ev.etat === "enfoncee") return { etat: { ...etat, angle: etat.angle === "gauche" ? "droite" : "gauche" } };
        // Entrée sur un champ Mesures vide : la Planche envoie la touche, pas une saisie vide.
        if (ev.touche === "Entree" && ev.etat === "enfoncee" && etat.fixee) return poser(etat, ctx);
        return { etat };
      case "echap":
        return { etat: { ...etat, fixee: null, erreur: null } };
      default:
        return { etat };
    }
  },

  /** Panneau : « angle » (gauche, droite), « hauteur » et « distance » (texte en m), « poser », « annuler ». */
  configurer(etat, option, valeur, ctx): Transition<EtatAppareil> {
    if (option === "angle" && (valeur === "gauche" || valeur === "droite")) return { etat: { ...etat, angle: valeur } };
    if (option === "annuler") return { etat: { ...etat, fixee: null, erreur: null } };
    if (!ctx) return { etat };
    if (option === "poser") return poser(etat, ctx);
    if (option === "hauteur" || option === "distance") {
      const r = analyserSaisie(valeur, saisieDe("longueur", ctx));
      if (r.genre !== "longueur") return { etat: { ...etat, erreur: r.genre === "erreur" ? r.message : MOTIFS_ERREUR_APPAREIL.hauteur } };
      return option === "hauteur" ? corriger(etat, ctx, r.valeur, null) : corriger(etat, ctx, null, r.valeur);
    }
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const p = placeAppareil(etat);
    const a = ctx.parametresAppareil;
    const refus = p && a ? controlerPoseMur(ctx.modele, { genre: a.genre, element: a.element, circuit: a.circuit, repere: a.repere, mur: p.mur, cote: p.cote, distance: p.distance, hauteur: p.hauteur }) : null;
    const v = vueModif({
      consigne: CONSIGNE_APPAREIL,
      mesures: { libelle: "Hauteur ; distance", valeur: p ? `${texte(p.hauteur, ctx.separateurDecimal)} ; ${texte(distanceALAngle(p, etat.angle), ctx.separateurDecimal)}` : "", saisie: saisieDe("dimensions2", ctx), aide: "Tab : angle de référence" },
      ctx,
      erreur: etat.erreur ?? (typeof refus === "string" ? MOTIFS_ERREUR_APPAREIL[refus] : null),
      inference: etat.inference,
    });
    return { ...v, options: [{ id: "angle", valeur: etat.angle, valeurs: [{ id: "gauche", disponible: true, raccourci: "Tab" }, { id: "droite", disponible: true, raccourci: "Tab" }] }], apercu: { ...v.apercu, ...apercu(etat, ctx) } };
  },
};

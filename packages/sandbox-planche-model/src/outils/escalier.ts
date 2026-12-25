/**
 * Outil Escalier (cas 4 du catalogue des extensions, lot C1, étape 4c : D4-F5-053, escalier droit repris de l'Atelier ;
 * maquette `c1-etape-4c-escalier.png` ; statut `fadi` au catalogue) — machine pure.
 *
 * Niveaux de départ et d'arrivée, largeur, contremarches et paillasse viennent de la barre d'options
 * (`ContexteOutil.parametresEscalier`). Deux clics : le pied de la volée, puis son arrivée (ou une longueur tapée dans la
 * direction du curseur). Un pas d'historique « Escalier ». Échap annule le pied posé. Le choix « Garde-corps » de la barre
 * (aucun, rive gauche, rive droite, deux rives) pose aussi, dans le même pas, un garde-corps par rive choisie, avec les
 * valeurs de l'outil Garde-corps, comme la Rampe.
 */
import { poserEscalier, type ErreurEscalier, type ParametresEscalier } from "../escaliers.js";
import { poserGardeCorps, type ParametresGardeCorps } from "../garde-corps.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, len, normalize, scale } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { ERREUR_POSE_GARDE_CORPS, saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_ESCALIER = "escalier";
export const CONSIGNE_ESCALIER = "Cliquez le pied de la volée, puis son arrivée.";
export const CONSIGNE_ESCALIER_ARRIVEE = "Cliquez l'arrivée de la volée, ou tapez sa longueur.";
export const ERREUR_ESCALIER_PARAMETRES = "Choisissez deux niveaux et tapez une largeur, un nombre de marches et une paillasse valables dans la barre d'options.";
export const ERREUR_ESCALIER_DANS_OBJET = "Un escalier se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_ESCALIER: Readonly<Record<ErreurEscalier, string>> = {
  niveaux: "Choisissez un niveau d'arrivée plus haut que le niveau de départ.",
  "non-evaluee": "Hauteur à franchir non évaluée : donnez le sol fini des niveaux de départ et d'arrivée. L'escalier n'est pas posé.",
  longueur: "La volée doit avoir une longueur.",
  largeur: "Largeur : tapez une valeur positive.",
  contremarches: "Marches : tapez un nombre entier de contremarches, au moins 2.",
  paillasse: "Paillasse : tapez une épaisseur positive qui tient dans la volée.",
  construction: "L'escalier ne peut pas être reconstruit (modifié à la main).",
  absent: "Escalier introuvable.",
};

/** Paramètres de la barre d'options, avec les garde-corps à poser rive par rive (`valeurs` null si non valables). */
export interface ParametresOutilEscalier extends ParametresEscalier {
  readonly gardeCorps?: { readonly cotes: readonly ("gauche" | "droite")[]; readonly valeurs: ParametresGardeCorps | null };
}

export interface EtatEscalier {
  readonly pied: Vec3 | null;
  readonly inference: Inference | null;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly erreur: string | null;
}

function inferenceEscalier(e: EtatEscalier, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(e.pied ? { depart: e.pied } : {}), ...axesDeSaisie(ctx) });
}

function poser(e: EtatEscalier, ctx: ContexteOutil, b: Vec3): Transition<EtatEscalier> {
  if (ctx.lecture || !e.pied) return { etat: { ...e, pied: null } };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_ESCALIER_DANS_OBJET } };
  if (!ctx.parametresEscalier) return { etat: { ...e, erreur: ERREUR_ESCALIER_PARAMETRES } };
  const { gardeCorps: gc, ...p } = ctx.parametresEscalier;
  const r = poserEscalier(ctx.modele, e.pied, b, p);
  if (!r.ok) return { etat: { ...e, pied: null, erreur: MOTIFS_ERREUR_ESCALIER[r.erreur] } };
  let modele = r.modele;
  // Tout ou rien : un garde-corps refusé ne laisse pas l'escalier posé seul.
  for (const cote of gc?.cotes ?? []) {
    const g = gc!.valeurs && poserGardeCorps(modele, { genre: "escalier", escalier: r.id, cote }, gc!.valeurs);
    if (!g || !g.ok) return { etat: { ...e, pied: null, erreur: ERREUR_POSE_GARDE_CORPS } };
    modele = g.modele;
  }
  const occ = modele.annotations?.escaliers?.[r.id]?.occurrence;
  return { etat: { ...e, pied: null, erreur: null }, modele, ...(occ ? { selection: [occ] } : {}), operation: "Escalier" };
}

/**
 * Arrivée d'une volée dont la longueur est tapée : la direction du curseur est ramenée en plan (la volée se construit sur sa
 * seule longueur en plan, l'altitude des extrémités est celle des niveaux), ou `null` sans direction en plan.
 */
export function arriveeTapee(pied: Vec3, curseur: Vec3, longueur: number): Vec3 | null {
  const vers = { x: curseur.x - pied.x, y: curseur.y - pied.y, z: 0 };
  if (len(vers) < 1e-9) return null;
  return add(pied, scale(normalize(vers), longueur));
}

export const machineEscalier: MachineOutil<EtatEscalier> = {
  id: ID_ESCALIER,
  initial: () => ({ pied: null, inference: null, rayon: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatEscalier> {
    switch (ev.genre) {
      case "survol": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        return { etat: { ...e0, inference: inferenceEscalier(e0, ctx, ev.rayon, ev.tolerance) } };
      }
      case "clic": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceEscalier(e0, ctx, ev.rayon, ev.tolerance);
        if (!ctx.parametresEscalier) return { etat: { ...e0, inference: i, erreur: ERREUR_ESCALIER_PARAMETRES } };
        const gc = ctx.parametresEscalier.gardeCorps;
        if (gc && gc.cotes.length > 0 && !gc.valeurs) return { etat: { ...e0, inference: i, pied: null, erreur: ERREUR_POSE_GARDE_CORPS } };
        if (!e0.pied) return { etat: { ...e0, inference: i, pied: i.point, erreur: null } };
        return poser({ ...e0, inference: i }, ctx, i.point);
      }
      case "saisie": {
        if (!etat.pied) return { etat: { ...etat, erreur: "Cliquez d'abord le pied de la volée." } };
        const res = analyserSaisie(ev.texte, saisieDe("longueur", ctx));
        if (res.genre === "erreur") return { etat: { ...etat, erreur: res.message } };
        if (res.genre !== "longueur" || res.valeur <= 0) return { etat: { ...etat, erreur: "Tapez une longueur positive (ex. 3)." } };
        const b = etat.inference ? arriveeTapee(etat.pied, etat.inference.point, res.valeur) : null;
        if (!b) return { etat: { ...etat, erreur: "Orientez le curseur pour donner la direction de la volée." } };
        return poser(etat, ctx, b);
      }
      case "echap":
        return { etat: { ...etat, pied: null, erreur: null } };
      default:
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const longueur = etat.pied && etat.inference ? Math.hypot(etat.inference.point.x - etat.pied.x, etat.inference.point.y - etat.pied.y) : null;
    const base = etat.pied ? CONSIGNE_ESCALIER_ARRIVEE : CONSIGNE_ESCALIER;
    const v = vueModif({
      consigne: ctx.parametresEscalier ? base : `${base} ${ERREUR_ESCALIER_PARAMETRES}`,
      mesures: { libelle: "Longueur", valeur: longueur !== null ? longueur.toFixed(2).replace(".", ctx.separateurDecimal) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    const lignes = etat.pied && etat.inference ? [[etat.pied, etat.inference.point]] : [];
    return { ...v, references: etat.pied ? [etat.pied] : [], apercu: { ...v.apercu, lignes } };
  },
};

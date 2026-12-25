/**
 * Outil Sol et plinthes (famille F07, lot 6 ; maquette `analyses/familles/F07-Architecture/maquettes/f07-lot6a-pose.png`,
 * point 108 validé le 05.12.2026) — machine pure.
 *
 * Épaisseur du sol et hauteur par épaisseur de la plinthe viennent de la barre d'options
 * (`ContexteOutil.parametresSolPlinthes`, valeurs saisies ; un champ vide = élément non généré). Le local visé sous le
 * curseur est surligné (contour de sa face) ; un clic génère son sol et sa plinthe (ou les remplace) en un pas
 * d'annulation « Sol et plinthes ».
 */
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { type ErreurSolPlinthes, lireLocal, localSousRayon, poserSolPlinthes } from "../sols-plinthes.js";
import type { Vec3 } from "../vecteur.js";
import { vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_SOL_PLINTHES = "sol-plinthes";
export const CONSIGNE_SOL_PLINTHES = "Cliquez un local : son sol et sa plinthe sont générés en un pas. Un champ laissé vide = élément non généré. Échap quitte.";
export const ERREUR_SOL_PLINTHES_SANS_LOCAL = "Visez d'abord le sol d'un local.";
export const ERREUR_SOL_PLINTHES_DANS_OBJET = "Sol et plinthes se génèrent dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_SOL_PLINTHES: Readonly<Record<ErreurSolPlinthes, string>> = {
  sol: "Sol : tapez une épaisseur positive, ou laissez vide.",
  hauteur: "Plinthe : tapez une hauteur positive (avec l'épaisseur), ou laissez les deux vides.",
  epaisseur: "Plinthe : tapez une épaisseur positive (avec la hauteur), ou laissez les deux vides.",
  vide: "Tapez au moins l'épaisseur du sol, ou la hauteur et l'épaisseur de la plinthe.",
  "local-absent": "Local introuvable.",
  contour: "Le contour du local n'est pas fermé et horizontal.",
  "trop-epaisse": "La plinthe ne tient pas dans un angle du local : réduisez son épaisseur.",
  construction: "Sol et plinthe ne peuvent pas être régénérés (modifiés à la main).",
  absent: "Sol et plinthe introuvables.",
};

export interface EtatSolPlinthes {
  readonly inference: Inference | null;
  readonly cible: string | null;
  readonly erreur: string | null;
}

/** Inférence et local visé : seuls les locaux dont la face est visible (ni masquée, ni hors du contexte) sont visés. */
function viser(ctx: ContexteOutil, r: Rayon, tolerance: number): { readonly inference: Inference; readonly cible: string | null } {
  const geometrie = geometrieVisible(ctx.modele, etatOutil(ctx));
  const inference = inferer({ rayon: r, tolerance, geometrie });
  // Le sol d'un local importé est la face d'un objet.
  const visibles = new Set(geometrie.faces.map((f) => f.id));
  return { inference, cible: localSousRayon(ctx.modele, r, inference.point, undefined, visibles) };
}

function generer(e: EtatSolPlinthes, ctx: ContexteOutil, local: string): Transition<EtatSolPlinthes> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_SOL_PLINTHES_DANS_OBJET } };
  const p = ctx.parametresSolPlinthes;
  if (!p) return { etat: { ...e, erreur: MOTIFS_ERREUR_SOL_PLINTHES.vide } };
  const r = poserSolPlinthes(ctx.modele, local, p);
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_SOL_PLINTHES[r.erreur] } };
  const s = r.modele.annotations?.solsPlinthes?.[r.id];
  const occ = s?.occurrencePlinthe ?? s?.occurrenceSol;
  return { etat: { ...e, erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Sol et plinthes" };
}

/** Aperçu : contour (et trous) de la face du local visé, et son numéro. */
function apercu(e: EtatSolPlinthes, ctx: ContexteOutil): VueOutil["apercu"] {
  const lu = e.cible ? lireLocal(ctx.modele, e.cible) : null;
  if (!lu) return { lignes: [], faces: [] };
  const pt = (p: { x: number; y: number }): Vec3 => ({ x: p.x, y: p.y, z: lu.altitude });
  const lignes = lu.boucles.map((b) => [...b.map(pt), pt(b[0]!)]);
  const c = lu.boucles[0]!.reduce((s, p) => ({ x: s.x + p.x / lu.boucles[0]!.length, y: s.y + p.y / lu.boucles[0]!.length }), { x: 0, y: 0 });
  return { lignes, faces: [], etiquettes: [{ point: pt(c), texte: `${lu.local.numero} ${lu.local.nom}` }] };
}

export const machineSolPlinthes: MachineOutil<EtatSolPlinthes> = {
  id: ID_SOL_PLINTHES,
  initial: () => ({ inference: null, cible: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatSolPlinthes> {
    switch (ev.genre) {
      case "survol": {
        const v = viser(ctx, ev.rayon, ev.tolerance);
        return { etat: { ...etat, inference: v.inference, cible: v.cible } };
      }
      case "clic": {
        const { inference: i, cible: c } = viser(ctx, ev.rayon, ev.tolerance);
        if (!c) return { etat: { ...etat, inference: i, cible: null, erreur: ERREUR_SOL_PLINTHES_SANS_LOCAL } };
        return generer({ ...etat, inference: i, cible: c }, ctx, c);
      }
      case "echap":
        return { etat: { ...etat, erreur: null } };
      default:
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const v = vueModif({ consigne: CONSIGNE_SOL_PLINTHES, mesures: null, ctx, erreur: etat.erreur, inference: etat.inference });
    return { ...v, apercu: { ...v.apercu, ...apercu(etat, ctx) } };
  },
};

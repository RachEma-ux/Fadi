/**
 * Outil Baie (cas 4 du catalogue des extensions, lot C1, étape 2 : D4-F5-006, D4-F5-038 ; maquette
 * `c1-etape-2a-baie-pose.png` ; statut `fadi` au catalogue) — machine pure.
 *
 * Genre, largeur, hauteur, allège et vantaux viennent de la barre d'options (`ContexteOutil.parametresBaie`). La baie suit
 * le curseur le long du mur visé, centrée sous lui et gardée dans son segment, avec la cote aux deux bouts du mur. Le côté
 * du curseur par rapport à l'axe donne le côté de poussée ; Ctrl frappé seul fait passer la main de gauche à droite. Un clic
 * pose la baie ; une distance tapée la place à cette distance du bout le plus proche. Le mur est reconstruit et percé de
 * part en part, en un pas d'historique (« Baie »).
 */
import type { Mur } from "../annotations.js";
import { type ErreurBaie, mursVisibles, placementBaie, poserBaie, traceBaie } from "../baies.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { baseDesBaies, mursDuModele, segmentDeBaie, decalages, texteMurVerrouille } from "../murs.js";
import { analyserSaisie } from "../saisie-vcb.js";
import type { Vec3 } from "../vecteur.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, ModificateurSeul, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_BAIE = "baie";
export const CONSIGNE_BAIE = "Cliquez dans un mur pour poser la baie, ou tapez la distance au bout le plus proche.";
export const ERREUR_BAIE_PARAMETRES = "Tapez d'abord une largeur, une hauteur et une allège valables dans la barre d'options.";
export const ERREUR_BAIE_SANS_MUR = "Visez d'abord un mur.";
export const ERREUR_BAIE_DANS_OBJET = "Une baie se pose dans un mur du modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_BAIE: Readonly<Record<ErreurBaie, string>> = {
  "mur-absent": "Mur introuvable.",
  "mur-modifie": "Ce mur a été modifié à la main : il n'est jamais reconstruit, la baie n'y est pas posée.",
  "mur-verrouille": "Ce mur est verrouillé : il reste tel quel.",
  "baie-absente": "Baie introuvable.",
  largeur: "Largeur : tapez une valeur positive.",
  hauteur: "Hauteur : tapez une valeur positive.",
  allege: "Allège : tapez une valeur positive ou nulle.",
  distance: "La baie sortirait du mur ou passerait un angle.",
  chevauchement: "La baie chevaucherait une autre baie du mur.",
  "trop-haute": "La baie dépasserait la hauteur du mur.",
  percement: "La baie ne tient pas dans le mur construit (trop près d'un raccord).",
};

export type MainBaie = "gauche" | "droite";

export interface CibleBaie {
  readonly mur: string;
  readonly distance: number;
  readonly cote: "gauche" | "droite";
  readonly avant: number;
  readonly apres: number;
}

export interface EtatBaie {
  readonly inference: Inference | null;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly cible: CibleBaie | null;
  readonly main: MainBaie;
  readonly erreur: string | null;
}

/** Mur visé sous le point inféré (dans l'épaisseur et la hauteur du mur), et la place de la baie. */
export function cibleBaie(ctx: ContexteOutil, point: Vec3): CibleBaie | null {
  const p = ctx.parametresBaie;
  if (!p) return null;
  let meilleur: (CibleBaie & { ecart: number }) | null = null;
  // Un mur masqué, sur une balise masquée, hors de l'état des travaux ou de l'étage affichés n'est jamais visé.
  const visibles = mursVisibles(ctx.modele, geometrieVisible(ctx.modele, etatOutil(ctx)));
  for (const w of mursDuModele(ctx.modele)) {
    if (!visibles.has(w.id)) continue;
    const zp = w.axe[0]?.z ?? 0;
    if (point.z < zp - 1e-6 || point.z > zp + w.hauteur + 1e-6) continue;
    const pl = placementBaie(w, point, p.largeur);
    if (!pl) continue;
    const seg = segmentDeBaie(w, pl.distance, p.largeur);
    if (!seg) continue;
    const s = (seg.s0 + seg.s1) / 2;
    const axe = { x: seg.a.x + seg.u.x * s, y: seg.a.y + seg.u.y * s };
    const ecart = Math.hypot(point.x - axe.x, point.y - axe.y);
    if (!meilleur || ecart < meilleur.ecart) meilleur = { mur: w.id, ...pl, ecart };
  }
  if (!meilleur) return null;
  const { ecart: _e, ...c } = meilleur;
  return c;
}

function inferenceBaie(ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)) });
}

function poser(e: EtatBaie, ctx: ContexteOutil, cible: CibleBaie, distance: number): Transition<EtatBaie> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_BAIE_DANS_OBJET } };
  const p = ctx.parametresBaie;
  if (!p) return { etat: { ...e, erreur: ERREUR_BAIE_PARAMETRES } };
  const r = poserBaie(ctx.modele, cible.mur, { ...p, distance, main: e.main, cote: cible.cote });
  if (!r.ok) return { etat: { ...e, erreur: (r.mur && texteMurVerrouille(ctx.modele, r.mur)) || MOTIFS_ERREUR_BAIE[r.erreur] } };
  const occ = r.modele.annotations?.murs?.[cible.mur]?.occurrence;
  return { etat: { ...e, cible: null, erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Baie" };
}

const texte = (v: number, sep: string) => v.toFixed(2).replace(".", sep);

/** Aperçu : contour de la baie sur les deux faces du mur, tracé de plan, cotes aux deux bouts. */
function apercu(e: EtatBaie, ctx: ContexteOutil): VueOutil["apercu"] {
  const p = ctx.parametresBaie;
  const w: Mur | undefined = e.cible ? ctx.modele.annotations?.murs?.[e.cible.mur] : undefined;
  if (!p || !e.cible || !w) return { lignes: [], faces: [] };
  const seg = segmentDeBaie(w, e.cible.distance, p.largeur);
  if (!seg) return { lignes: [], faces: [] };
  const base = baseDesBaies(ctx.modele, w).z;
  const z0 = base + p.allege;
  const z1 = z0 + p.hauteur;
  const { g, d } = decalages(w);
  const L = { x: -seg.u.y, y: seg.u.x };
  const pt = (s: number, off: number, z: number): Vec3 => ({ x: seg.a.x + seg.u.x * s + L.x * off, y: seg.a.y + seg.u.y * s + L.y * off, z });
  const cadre = (off: number) => [pt(seg.s0, off, z0), pt(seg.s1, off, z0), pt(seg.s1, off, z1), pt(seg.s0, off, z1), pt(seg.s0, off, z0)];
  const face = e.cible.cote === "gauche" ? g : d;
  const t = traceBaie(ctx.modele, w, { id: "", ...p, distance: e.cible.distance, main: e.main, cote: e.cible.cote });
  const zp = w.axe[0]?.z ?? 0;
  const sep = ctx.separateurDecimal;
  // Cotes : distances aux deux bouts du mur, tracées le long du pied du mur sur le segment de la baie, côté du curseur.
  const etiquettes = [
    { point: pt(seg.s0 / 2, face, zp), texte: `${texte(e.cible.avant, sep)} m` },
    { point: pt((seg.s1 + seg.longueur) / 2, face, zp), texte: `${texte(e.cible.apres, sep)} m` },
  ];
  return {
    lignes: [cadre(g), cadre(d), ...(t ? [...t.battants.map((b) => [...b]), ...t.arcs.map((a) => [...a])] : [])],
    faces: [cadre(face).slice(0, 4)],
    pointilles: [[pt(0, face, zp), pt(seg.s0, face, zp)], [pt(seg.s1, face, zp), pt(seg.longueur, face, zp)]],
    etiquettes,
  };
}

export const machineBaie: MachineOutil<EtatBaie> = {
  id: ID_BAIE,
  initial: () => ({ inference: null, rayon: null, cible: null, main: "gauche", erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatBaie> {
    switch (ev.genre) {
      case "survol": {
        const i = inferenceBaie(ctx, ev.rayon, ev.tolerance);
        return { etat: { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance }, inference: i, cible: cibleBaie(ctx, i.point) } };
      }
      case "clic": {
        const i = inferenceBaie(ctx, ev.rayon, ev.tolerance);
        if (!ctx.parametresBaie) return { etat: { ...etat, inference: i, erreur: ERREUR_BAIE_PARAMETRES } };
        const c = cibleBaie(ctx, i.point);
        if (!c) return { etat: { ...etat, inference: i, cible: null, erreur: ERREUR_BAIE_SANS_MUR } };
        return poser({ ...etat, inference: i, cible: c }, ctx, c, c.distance);
      }
      case "saisie": {
        const c = etat.cible;
        if (!c) return { etat: { ...etat, erreur: ERREUR_BAIE_SANS_MUR } };
        const p = ctx.parametresBaie;
        if (!p) return { etat: { ...etat, erreur: ERREUR_BAIE_PARAMETRES } };
        const res = analyserSaisie(ev.texte, saisieDe("longueur", ctx));
        if (res.genre === "erreur") return { etat: { ...etat, erreur: res.message } };
        if (res.genre !== "longueur" || res.valeur < 0) return { etat: { ...etat, erreur: "Tapez une distance positive ou nulle (ex. 1,10)." } };
        const total = c.distance + p.largeur + c.apres;
        const distance = c.avant <= c.apres ? res.valeur : total - res.valeur - p.largeur;
        return poser(etat, ctx, c, distance);
      }
      case "echap":
        return { etat: { ...etat, erreur: null } };
      default:
        return { etat };
    }
  },

  configurer(etat, option, valeur): Transition<EtatBaie> {
    if (option === "main" && (valeur === "gauche" || valeur === "droite")) return { etat: { ...etat, main: valeur } };
    return { etat };
  },

  modificateurSeul(etat, touche: ModificateurSeul): Transition<EtatBaie> {
    if (touche === "Ctrl") return { etat: { ...etat, main: etat.main === "gauche" ? "droite" : "gauche" } };
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const proche = etat.cible ? Math.min(etat.cible.avant, etat.cible.apres) : null;
    const v = vueModif({
      consigne: ctx.parametresBaie ? CONSIGNE_BAIE : `${CONSIGNE_BAIE} ${ERREUR_BAIE_PARAMETRES}`,
      mesures: { libelle: "Distance", valeur: proche !== null ? texte(proche, ctx.separateurDecimal) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    return { ...v, options: [{ id: "main", valeur: etat.main, valeurs: [{ id: "gauche", disponible: true, raccourci: "Ctrl" }, { id: "droite", disponible: true, raccourci: "Ctrl" }] }], apercu: { ...v.apercu, ...apercu(etat, ctx) } };
  },
};

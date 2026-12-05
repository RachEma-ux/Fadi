/**
 * Outil Menuiserie (famille F07, lot 5 ; maquette `analyses/familles/F07-Architecture/maquettes/f07-lot5a-pose.png`,
 * point 99 validé le 05.12.2026) — machine pure.
 *
 * Dormant, ouvrant, vitrage, seuil, pose et petits-bois viennent de la barre d'options (`ContexteOutil.parametresMenuiserie`,
 * valeurs saisies, non contrôlées : leur contrôle dépend du genre de la baie visée). La baie visée sous le curseur est
 * surlignée sur les deux faces du mur ; un clic génère sa menuiserie (ou la remplace) en un pas d'annulation
 * « Menuiserie ». Une ouverture ne reçoit rien, avec son motif.
 */
import type { BaieMur, Mur } from "../annotations.js";
import { mursVisibles } from "../baies.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { type ErreurMenuiserie, type ParametresMenuiserie, poserMenuiserie } from "../menuiseries-generees.js";
import { baseDesBaies, decalages, mursDuModele, segmentDeBaie } from "../murs.js";
import type { Vec3 } from "../vecteur.js";
import { vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_MENUISERIE = "menuiserie";
export const CONSIGNE_MENUISERIE = "Cliquez une baie : la menuiserie est générée dans la baie, en un pas. Une porte est pleine ; le seuil va aux portes et portes-fenêtres ; une ouverture ne reçoit rien. Échap quitte.";
export const ERREUR_MENUISERIE_SANS_BAIE = "Visez d'abord une baie d'un mur.";
export const ERREUR_MENUISERIE_DANS_OBJET = "Une menuiserie se génère dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const MOTIFS_ERREUR_MENUISERIE: Readonly<Record<ErreurMenuiserie, string>> = {
  dormant: "Dormant : tapez une largeur positive.",
  profondeur: "Profondeur : tapez une valeur positive.",
  ouvrant: "Ouvrant : tapez une largeur positive.",
  vitrage: "Vitrage : tapez une épaisseur positive, plus petite que la profondeur.",
  seuil: "Seuil : tapez une hauteur positive ou nulle.",
  decalage: "Pose : tapez un retrait ou un recouvrement positif ou nul.",
  carreaux: "Petits-bois : tapez un nombre entier de carreaux, de 1 à 20, en largeur et en hauteur.",
  "petit-bois": "Petits-bois : tapez une largeur positive.",
  genre: "Une ouverture ne reçoit pas de menuiserie.",
  "trop-petite": "La menuiserie ne tient pas dans la baie : profils, seuil ou petits-bois trop larges.",
  "trop-profonde": "La menuiserie dépasse l'épaisseur du mur : réduisez le retrait ou la profondeur.",
  "mur-absent": "Mur introuvable.",
  "baie-absente": "Baie introuvable.",
  construction: "La menuiserie ne peut pas être régénérée (modifiée à la main).",
  absent: "Menuiserie introuvable.",
};

export interface CibleMenuiserie {
  readonly mur: string;
  readonly baie: string;
}

export interface EtatMenuiserie {
  readonly inference: Inference | null;
  readonly cible: CibleMenuiserie | null;
  readonly erreur: string | null;
}

/** Repère d'une baie : origine, direction de l'axe, normale à gauche, bornes. */
function cadreBaie(m: ContexteOutil["modele"], w: Mur, b: BaieMur) {
  const seg = segmentDeBaie(w, b.distance, b.largeur);
  if (!seg) return null;
  const { g, d } = decalages(w);
  const z0 = baseDesBaies(m, w).z + b.allege;
  return { seg, g, d, milieu: (g + d) / 2, z0, z1: z0 + b.hauteur, L: { x: -seg.u.y, y: seg.u.x } };
}

/**
 * Baie visée : celle dont le plan médian est traversé par le rayon dans son rectangle (vue 3D) ; sinon, celle dont le
 * point inféré est dans l'emprise en plan (vue de dessus) ; la plus proche de l'œil, ou du point.
 */
export function cibleMenuiserie(ctx: ContexteOutil, rayon: Rayon | null, point: Vec3 | null): CibleMenuiserie | null {
  const visibles = mursVisibles(ctx.modele, geometrieVisible(ctx.modele, etatOutil(ctx)));
  let meilleur: (CibleMenuiserie & { score: number }) | null = null;
  for (const w of mursDuModele(ctx.modele)) {
    if (!visibles.has(w.id)) continue;
    for (const b of w.baies ?? []) {
      const c = cadreBaie(ctx.modele, w, b);
      if (!c) continue;
      const o = { x: c.seg.a.x + c.L.x * c.milieu, y: c.seg.a.y + c.L.y * c.milieu };
      let score: number | null = null;
      if (rayon) {
        const den = rayon.direction.x * c.L.x + rayon.direction.y * c.L.y;
        if (Math.abs(den) > 1e-9) {
          const t = ((o.x - rayon.origine.x) * c.L.x + (o.y - rayon.origine.y) * c.L.y) / den;
          const q = { x: rayon.origine.x + rayon.direction.x * t, y: rayon.origine.y + rayon.direction.y * t, z: rayon.origine.z + rayon.direction.z * t };
          const s = (q.x - o.x) * c.seg.u.x + (q.y - o.y) * c.seg.u.y;
          if (t > 0 && s >= c.seg.s0 && s <= c.seg.s1 && q.z >= c.z0 && q.z <= c.z1) score = t;
        }
      }
      if (score === null && point) {
        const s = (point.x - c.seg.a.x) * c.seg.u.x + (point.y - c.seg.a.y) * c.seg.u.y;
        const off = (point.x - c.seg.a.x) * c.L.x + (point.y - c.seg.a.y) * c.L.y;
        if (s >= c.seg.s0 && s <= c.seg.s1 && Math.abs(off - c.milieu) <= w.epaisseur * 1.5) score = 1e6 + Math.abs(off - c.milieu);
      }
      if (score !== null && (!meilleur || score < meilleur.score)) meilleur = { mur: w.id, baie: b.id, score };
    }
  }
  if (!meilleur) return null;
  return { mur: meilleur.mur, baie: meilleur.baie };
}

function inferenceMenuiserie(ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)) });
}

function generer(e: EtatMenuiserie, ctx: ContexteOutil, cible: CibleMenuiserie): Transition<EtatMenuiserie> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_MENUISERIE_DANS_OBJET } };
  const p = ctx.parametresMenuiserie;
  if (!p) return { etat: { ...e, erreur: MOTIFS_ERREUR_MENUISERIE.dormant } };
  const r = poserMenuiserie(ctx.modele, cible.mur, cible.baie, p);
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_MENUISERIE[r.erreur] } };
  const occ = r.modele.annotations?.menuiseriesGenerees?.[r.id]?.occurrence;
  return { etat: { ...e, erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Menuiserie" };
}

/** Aperçu : contour de la baie visée sur les deux faces du mur, jour surligné du côté de poussée. */
function apercu(e: EtatMenuiserie, ctx: ContexteOutil): VueOutil["apercu"] {
  const w = e.cible ? ctx.modele.annotations?.murs?.[e.cible.mur] : undefined;
  const b = w?.baies?.find((x) => x.id === e.cible?.baie);
  const c = w && b ? cadreBaie(ctx.modele, w, b) : null;
  if (!c || !b) return { lignes: [], faces: [] };
  const pt = (s: number, off: number, z: number): Vec3 => ({ x: c.seg.a.x + c.seg.u.x * s + c.L.x * off, y: c.seg.a.y + c.seg.u.y * s + c.L.y * off, z });
  const cadre = (off: number) => [pt(c.seg.s0, off, c.z0), pt(c.seg.s1, off, c.z0), pt(c.seg.s1, off, c.z1), pt(c.seg.s0, off, c.z1), pt(c.seg.s0, off, c.z0)];
  const face = b.cote === "gauche" ? c.g : c.d;
  return { lignes: [cadre(c.g), cadre(c.d)], faces: [cadre(face).slice(0, 4)], etiquettes: [{ point: pt((c.seg.s0 + c.seg.s1) / 2, face, c.z1), texte: b.repere ?? b.id }] };
}

export const machineMenuiserie: MachineOutil<EtatMenuiserie> = {
  id: ID_MENUISERIE,
  initial: () => ({ inference: null, cible: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatMenuiserie> {
    switch (ev.genre) {
      case "survol": {
        const i = inferenceMenuiserie(ctx, ev.rayon, ev.tolerance);
        return { etat: { ...etat, inference: i, cible: cibleMenuiserie(ctx, ev.rayon, i.point) } };
      }
      case "clic": {
        const i = inferenceMenuiserie(ctx, ev.rayon, ev.tolerance);
        const c = cibleMenuiserie(ctx, ev.rayon, i.point);
        if (!c) return { etat: { ...etat, inference: i, cible: null, erreur: ERREUR_MENUISERIE_SANS_BAIE } };
        return generer({ ...etat, inference: i, cible: c }, ctx, c);
      }
      case "echap":
        return { etat: { ...etat, erreur: null } };
      default:
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const v = vueModif({ consigne: CONSIGNE_MENUISERIE, mesures: null, ctx, erreur: etat.erreur, inference: etat.inference });
    return { ...v, apercu: { ...v.apercu, ...apercu(etat, ctx) } };
  },
};

export type { ParametresMenuiserie as ParametresOutilMenuiserie };

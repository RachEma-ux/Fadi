/**
 * Outil Toiture (cas 4 du catalogue des extensions, lot C1, étape 4b : D4-F5-053, toiture reprise de l'Atelier ; maquette
 * `c1-etape-4b-toiture.png` ; statut `fadi` au catalogue) — machine pure.
 *
 * Type, pente, épaisseur et décalage de base viennent de la barre d'options (`ContexteOutil.parametresToiture`). Le contour
 * se trace point à point (un clic sur le premier point, ou Entrée, le ferme ; une longueur tapée place le point suivant
 * dans la direction du curseur), ou se lit sur les murs (option « contour » : un clic à l'intérieur d'un mur fermé prend
 * son nu intérieur). Une toiture plate est posée dès le contour fermé ; une toiture en pente demande ensuite son côté
 * d'égout (deux pans : le faîtage lui est parallèle) : un clic près d'un côté le choisit, Entrée prend le côté le plus
 * long. Un pas d'historique « Toiture ». Échap annule le contour en cours.
 */
import { coteLePlusLong, poserToiture, type ErreurToiture } from "../toitures.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, dist, len, normalize, scale, sub } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import { contourDepuisMurs } from "./dalle.js";
import type { ContexteOutil, MachineOutil, OptionOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_TOITURE = "toiture";
export const SOURCES_CONTOUR_TOITURE = ["trace", "murs"] as const;
export type SourceContourToiture = (typeof SOURCES_CONTOUR_TOITURE)[number];
export const CONSIGNE_TOITURE = "Cliquez le point suivant du contour ; Entrée ferme le contour.";
export const CONSIGNE_TOITURE_MURS = "Cliquez à l'intérieur d'un mur fermé : la toiture prend son nu intérieur.";
export const CONSIGNE_TOITURE_EGOUT = "Cliquez l'arête du faîtage, ou Entrée pour le côté le plus long.";
export const ERREUR_TOITURE_PARAMETRES = "Tapez d'abord une pente, une épaisseur et une base valables dans la barre d'options.";
export const ERREUR_TOITURE_DANS_OBJET = "Une toiture se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const ERREUR_TOITURE_SANS_MUR = "Aucun mur fermé autour de ce point.";
export const MOTIFS_ERREUR_TOITURE: Readonly<Record<ErreurToiture, string>> = {
  contour: "Contour non valable : au moins trois points, sans côtés qui se croisent.",
  convexe: "Une toiture en pente demande un contour convexe (sans angle rentrant).",
  pente: "Pente : tapez un angle entre 0 et 89 degrés.",
  epaisseur: "Épaisseur : tapez une valeur positive.",
  decalage: "Base : tapez une valeur.",
  egout: "Côté d'égout introuvable dans le contour.",
  construction: "La toiture ne peut pas être construite (toiture modifiée à la main, ou contour qu'elle ne sait pas fermer).",
  absente: "Toiture introuvable.",
};

export interface EtatToiture {
  readonly points: readonly Vec3[];
  /** Contour fermé qui attend son côté d'égout (toiture en pente). */
  readonly contour: readonly Vec3[] | null;
  /** Côté visé pendant le choix de l'égout. */
  readonly cote: number | null;
  readonly inference: Inference | null;
  readonly source: SourceContourToiture;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly erreur: string | null;
}

const dernier = (e: EtatToiture): Vec3 | null => e.points[e.points.length - 1] ?? null;
const vide = (e: EtatToiture): EtatToiture => ({ ...e, points: [], contour: null, cote: null });

function inferenceToiture(e: EtatToiture, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  const d = dernier(e);
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(d ? { depart: d } : {}), ...axesDeSaisie(ctx) });
}

/** Côté du contour le plus proche du point (en plan). */
export function coteLePlusProche(contour: readonly Vec3[], p: Vec3): number {
  let k = 0;
  let best = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i]!;
    const b = contour[(i + 1) % contour.length]!;
    const ab = { x: b.x - a.x, y: b.y - a.y };
    const l2 = ab.x * ab.x + ab.y * ab.y;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2)) : 0;
    const d = Math.hypot(p.x - (a.x + ab.x * t), p.y - (a.y + ab.y * t));
    if (d < best) {
      best = d;
      k = i;
    }
  }
  return k;
}

function poser(e: EtatToiture, ctx: ContexteOutil, contour: readonly Vec3[], egout?: number): Transition<EtatToiture> {
  const p = ctx.parametresToiture;
  if (!p) return { etat: { ...e, erreur: ERREUR_TOITURE_PARAMETRES } };
  const r = poserToiture(ctx.modele, contour, p, null, egout);
  if (!r.ok) return { etat: { ...vide(e), erreur: MOTIFS_ERREUR_TOITURE[r.erreur] } };
  const occ = r.modele.annotations?.toitures?.[r.id]?.occurrence;
  return { etat: { ...vide(e), erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Toiture" };
}

/** Contour fermé : toiture plate posée aussitôt ; en pente, on attend le côté d'égout. */
function fermer(e: EtatToiture, ctx: ContexteOutil, contour: readonly Vec3[]): Transition<EtatToiture> {
  if (ctx.lecture) return { etat: vide(e) };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_TOITURE_DANS_OBJET } };
  const p = ctx.parametresToiture;
  if (!p) return { etat: { ...e, erreur: ERREUR_TOITURE_PARAMETRES } };
  if (p.type === "plate") return poser(e, ctx, contour);
  return { etat: { ...e, points: [], contour, cote: coteLePlusLong(contour), erreur: null } };
}

function ajouter(e: EtatToiture, ctx: ContexteOutil, q: Vec3): Transition<EtatToiture> {
  const d = dernier(e);
  if (d && dist(d, q) < 1e-6) return { etat: e };
  if (e.points.length >= 3 && dist(e.points[0]!, q) < 1e-6) return fermer(e, ctx, e.points);
  return { etat: { ...e, points: [...e.points, q], erreur: null } };
}

function options(e: EtatToiture): OptionOutil[] {
  return [{ id: "contour", valeur: e.source, valeurs: SOURCES_CONTOUR_TOITURE.map((id) => ({ id, disponible: true })) }];
}

export const machineToiture: MachineOutil<EtatToiture> = {
  id: ID_TOITURE,
  initial: () => ({ points: [], contour: null, cote: null, inference: null, source: "trace", rayon: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatToiture> {
    switch (ev.genre) {
      case "survol": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceToiture(e0, ctx, ev.rayon, ev.tolerance);
        return { etat: { ...e0, inference: i, ...(e0.contour ? { cote: coteLePlusProche(e0.contour, i.point) } : {}) } };
      }
      case "clic": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceToiture(e0, ctx, ev.rayon, ev.tolerance);
        if (e0.contour) return poser({ ...e0, inference: i }, ctx, e0.contour, coteLePlusProche(e0.contour, i.point));
        if (!ctx.parametresToiture) return { etat: { ...e0, inference: i, erreur: ERREUR_TOITURE_PARAMETRES } };
        if (e0.source === "murs") {
          const c = contourDepuisMurs(ctx, i.point);
          return c ? fermer({ ...e0, inference: i }, ctx, c) : { etat: { ...e0, inference: i, erreur: ERREUR_TOITURE_SANS_MUR } };
        }
        return ajouter({ ...e0, inference: i }, ctx, i.point);
      }
      case "saisie": {
        if (etat.contour) return ev.texte.trim() === "" ? poser(etat, ctx, etat.contour) : { etat };
        const d = dernier(etat);
        if (!d) return { etat: { ...etat, erreur: "Placez d'abord le premier point du contour." } };
        if (ev.texte.trim() === "") return etat.points.length >= 3 ? fermer(etat, ctx, etat.points) : { etat };
        const res = analyserSaisie(ev.texte, saisieDe("longueur", ctx));
        if (res.genre === "erreur") return { etat: { ...etat, erreur: res.message } };
        if (res.genre !== "longueur" || res.valeur <= 0) return { etat: { ...etat, erreur: "Tapez une longueur positive (ex. 3)." } };
        const vers = etat.inference ? sub(etat.inference.point, d) : null;
        if (!vers || len(vers) < 1e-9) return { etat: { ...etat, erreur: "Orientez le curseur pour donner la direction du côté." } };
        return ajouter(etat, ctx, add(d, scale(normalize(vers), res.valeur)));
      }
      case "touche": {
        if (ev.etat !== "enfoncee" || ev.touche !== "Entree") return { etat };
        if (etat.contour) return poser(etat, ctx, etat.contour);
        return etat.points.length >= 3 ? fermer(etat, ctx, etat.points) : { etat };
      }
      case "echap":
        return { etat: { ...vide(etat), erreur: null } };
      default:
        return { etat };
    }
  },

  configurer(etat, option, valeur): Transition<EtatToiture> {
    if (option === "contour" && (SOURCES_CONTOUR_TOITURE as readonly string[]).includes(valeur)) return { etat: { ...vide(etat), source: valeur as SourceContourToiture, erreur: null } };
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const d = dernier(etat);
    const longueur = d && etat.inference ? dist(d, etat.inference.point) : null;
    const base = etat.contour ? CONSIGNE_TOITURE_EGOUT : etat.source === "murs" ? CONSIGNE_TOITURE_MURS : CONSIGNE_TOITURE;
    const v = vueModif({
      consigne: ctx.parametresToiture ? base : `${base} ${ERREUR_TOITURE_PARAMETRES}`,
      mesures: { libelle: "Longueur", valeur: longueur !== null ? longueur.toFixed(2).replace(".", ctx.separateurDecimal) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    if (etat.contour) {
      const c = etat.contour;
      const k = etat.cote ?? 0;
      return { ...v, options: options(etat), references: [...c], apercu: { ...v.apercu, lignes: [[...c, c[0]!], [c[k]!, c[(k + 1) % c.length]!]], faces: [[...c]] } };
    }
    const pts = etat.inference && etat.points.length ? [...etat.points, etat.inference.point] : [...etat.points];
    const lignes = pts.length >= 2 ? [[...pts, ...(pts.length >= 3 ? [pts[0]!] : [])]] : [];
    return { ...v, options: options(etat), references: etat.points, apercu: { ...v.apercu, lignes, faces: pts.length >= 3 ? [pts] : [] } };
  },
};

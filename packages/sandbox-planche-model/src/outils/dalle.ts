/**
 * Outil Dalle (cas 4 du catalogue des extensions, lot C1, étape 4a : D4-F5-053, dalle reprise de l'Atelier ; maquette
 * `c1-etape-4a-dalle.png` ; statut `fadi` au catalogue) — machine pure.
 *
 * Épaisseur, usage et décalage du dessus viennent de la barre d'options (`ContexteOutil.parametresDalle`). Le contour se
 * donne de trois façons (option « contour ») :
 * - tracé : chaque clic ajoute un point ; une longueur tapée place le point suivant dans la direction du curseur ; un clic
 *   sur le premier point, ou Entrée, ferme le contour ;
 * - murs : un clic à l'intérieur d'un mur fermé prend son nu intérieur ; à défaut (F2-021), un clic entre des murs séparés
 *   qui se touchent prend le leur, avec l'union plane du moteur ; un écart entre deux murs n'est jamais refermé ;
 * - face : un clic sur une face horizontale du modèle prend son contour (ses trous deviennent des trémies).
 * Un contour fermé pose la dalle, en un pas d'historique (« Dalle »). Maj frappé seul passe en mode trémie : le contour
 * fermé suivant devient une trémie de la dalle qui le contient (un pas « Trémie »). Échap annule le contour en cours.
 */
import { type RefusContourMurs, contourEntreMurs, mursVisibles } from "../contour-murs.js";
import { aireSignee, dallesDuModele, modifierDalle, poserDalle, type ErreurDalle } from "../dalles.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { empreinteMur } from "../murs.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, dist, len, normalize, scale, sub } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, ModificateurSeul, OptionOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_DALLE = "dalle";
export const SOURCES_CONTOUR_DALLE = ["trace", "murs", "face"] as const;
export type SourceContourDalle = (typeof SOURCES_CONTOUR_DALLE)[number];
export const CONSIGNE_DALLE = "Cliquez le point suivant du contour ; Entrée ferme le contour. Maj : trémie.";
export const CONSIGNE_DALLE_TREMIE = "Trémie : tracez son contour dans une dalle ; Entrée le ferme. Maj : retour au contour de dalle.";
export const CONSIGNE_DALLE_MURS = "Cliquez dans une pièce entourée de murs qui se touchent : la dalle prend leur nu intérieur.";
export const CONSIGNE_DALLE_FACE = "Cliquez une face horizontale : la dalle prend son contour, ses trous deviennent des trémies.";
export const ERREUR_DALLE_PARAMETRES = "Tapez d'abord une épaisseur positive et un décalage valable dans la barre d'options.";
export const ERREUR_DALLE_DANS_OBJET = "Une dalle se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const ERREUR_DALLE_SANS_MUR = "Aucun mur fermé autour de ce point.";
export const MOTIFS_CONTOUR_MURS: Readonly<Record<RefusContourMurs, string>> = {
  aucun: ERREUR_DALLE_SANS_MUR,
  ouvert: "Aucun contour fermé autour de ce point : les murs doivent se toucher, sans écart.",
  moteur: "Le calcul entre murs séparés n'est pas encore chargé : cliquez de nouveau dans un instant.",
  altitudes: "Des murs entourent ce point à plusieurs altitudes : activez l'étage voulu, puis cliquez de nouveau.",
  modifie: "Un mur de ce contour a été modifié à la main : la dalle n'est pas posée. Tracez son contour.",
  jonction: "Une jonction de ces murs n'est pas résolue : la dalle n'est pas posée. Corrigez la jonction ou tracez le contour.",
  limite: "Trop de murs à lire : activez un étage, puis cliquez de nouveau.",
};
export const ERREUR_DALLE_SANS_FACE = "Visez une face horizontale du modèle.";
export const ERREUR_DALLE_SANS_DALLE = "La trémie doit être tracée à l'intérieur d'une dalle, à l'altitude de son dessus.";
export const ERREUR_DALLE_AMBIGUE = "Plusieurs dalles se superposent à cet endroit : la trémie n'est pas posée.";
export const MOTIFS_ERREUR_DALLE: Readonly<Record<ErreurDalle, string>> = {
  contour: "Contour non valable : au moins trois points, sans côtés qui se croisent.",
  tremie: "Trémie non valable : elle doit être entièrement dans la dalle, sans toucher une autre trémie.",
  epaisseur: "Épaisseur : tapez une valeur positive.",
  decalage: "Décalage : tapez une valeur.",
  construction: "La dalle ne peut pas être construite (dalle modifiée à la main, ou contour qu'elle ne sait pas fermer).",
  absente: "Dalle introuvable.",
};

export interface EtatDalle {
  readonly points: readonly Vec3[];
  readonly inference: Inference | null;
  readonly source: SourceContourDalle;
  readonly tremie: boolean;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly erreur: string | null;
}

type P2 = { readonly x: number; readonly y: number };
const dernier = (e: EtatDalle): Vec3 | null => e.points[e.points.length - 1] ?? null;
const vide = (e: EtatDalle): EtatDalle => ({ ...e, points: [] });

function interieur(p: P2, poly: readonly P2[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

function inferenceDalle(e: EtatDalle, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  const d = dernier(e);
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(d ? { depart: d } : {}), ...axesDeSaisie(ctx) });
}

/** Nu intérieur du mur fermé qui entoure le point, avec l'identifiant de sa source réelle. */
export function contourEtMurDepuisMurs(ctx: ContexteOutil, p: Vec3, strict = false): { contour: Vec3[]; mur: string } | "ambigu" | null {
  const tous = mursVisibles(ctx.modele);
  const mursChoisis = strict ? tous.filter((w) => ctx.selection.includes(w.occurrence)) : [];
  const candidats = mursChoisis.length ? mursChoisis : tous;
  let meilleur: { contour: Vec3[]; mur: string } | null = null;
  for (const w of candidats) {
    if (!w.ferme || (strict && ctx.etage !== undefined && ctx.modele.racine.occurrences[w.occurrence]?.niveau !== ctx.etage)) continue;
    const emp = empreinteMur(w, tous.filter((x) => x.id !== w.id));
    if (emp.erreur || emp.boucles.length < 2) continue;
    const nu = [...emp.boucles].sort((a, b) => Math.abs(aireSignee(a)) - Math.abs(aireSignee(b)))[0]!;
    if (!interieur(p, nu)) continue;
    if (strict && meilleur) return "ambigu";
    if (!meilleur || Math.abs(aireSignee(nu)) < Math.abs(aireSignee(meilleur.contour))) meilleur = { contour: [...nu], mur: w.id };
  }
  return meilleur;
}

/** Le parcours Dalle garde son choix historique de la boucle intérieure la plus petite. */
export function contourDepuisMurs(ctx: ContexteOutil, p: Vec3): Vec3[] | null {
  const source = contourEtMurDepuisMurs(ctx, p);
  return source && source !== "ambigu" ? source.contour : null;
}

/** Contour et trous d'une face horizontale de la racine visée, ou `null`. */
export function contourDepuisFace(ctx: ContexteOutil, inference: Inference | null): { contour: Vec3[]; tremies: Vec3[][] } | null {
  const f = inference?.entite ? ctx.modele.racine.faces[inference.entite] : undefined;
  if (!f || Math.abs(f.normale.z) < 1 - 1e-6) return null;
  const pos = (ids: readonly string[]) => ids.map((s) => ctx.modele.racine.sommets[s]!.position);
  return { contour: pos(f.exterieur), tremies: f.trous.map(pos) };
}

/** Pose la dalle, ou ajoute la trémie à la dalle qui la contient : un pas d'historique, la dalle sélectionnée. */
function fermer(e: EtatDalle, ctx: ContexteOutil, contour: readonly Vec3[], tremies: readonly (readonly Vec3[])[] = []): Transition<EtatDalle> {
  if (ctx.lecture) return { etat: vide(e) };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_DALLE_DANS_OBJET } };
  const p = ctx.parametresDalle;
  if (!p) return { etat: { ...e, erreur: ERREUR_DALLE_PARAMETRES } };
  if (e.tremie) {
    // La dalle hôte contient la trémie en plan et a son dessus à l'altitude du contour tracé (étages superposés).
    const z = contour[0]?.z ?? 0;
    const hotes = dallesDuModele(ctx.modele).filter((d) => Math.abs((d.contour[0]?.z ?? 0) - z) < 1e-3 && contour.every((q) => interieur(q, d.contour)));
    if (hotes.length === 0) return { etat: { ...e, erreur: ERREUR_DALLE_SANS_DALLE } };
    if (hotes.length > 1) return { etat: { ...e, erreur: ERREUR_DALLE_AMBIGUE } };
    const hote = hotes[0]!;
    const r = modifierDalle(ctx.modele, hote.id, { tremies: [...hote.tremies, contour] });
    if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_DALLE[r.erreur] } };
    const occ = r.modele.annotations?.dalles?.[r.id]?.occurrence;
    return { etat: { ...vide(e), erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Trémie" };
  }
  const r = poserDalle(ctx.modele, contour, tremies, p, null);
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_DALLE[r.erreur] } };
  const occ = r.modele.annotations?.dalles?.[r.id]?.occurrence;
  return { etat: { ...vide(e), erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Dalle" };
}

function ajouter(e: EtatDalle, ctx: ContexteOutil, q: Vec3): Transition<EtatDalle> {
  const d = dernier(e);
  if (d && dist(d, q) < 1e-6) return { etat: e };
  if (e.points.length >= 3 && dist(e.points[0]!, q) < 1e-6) return fermer(e, ctx, e.points);
  return { etat: { ...e, points: [...e.points, q], erreur: null } };
}

function options(e: EtatDalle): OptionOutil[] {
  return [{ id: "contour", valeur: e.source, valeurs: SOURCES_CONTOUR_DALLE.map((id) => ({ id, disponible: true })) }];
}

export const machineDalle: MachineOutil<EtatDalle> = {
  id: ID_DALLE,
  initial: () => ({ points: [], inference: null, source: "trace", tremie: false, rayon: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatDalle> {
    switch (ev.genre) {
      case "survol": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        return { etat: { ...e0, inference: inferenceDalle(e0, ctx, ev.rayon, ev.tolerance) } };
      }
      case "clic": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceDalle(e0, ctx, ev.rayon, ev.tolerance);
        if (!ctx.parametresDalle) return { etat: { ...e0, inference: i, erreur: ERREUR_DALLE_PARAMETRES } };
        if (e0.source === "murs" && !e0.tremie) {
          const c = contourDepuisMurs(ctx, i.point);
          if (c) return fermer({ ...e0, inference: i }, ctx, c);
          const separes = contourEntreMurs(ctx.modele, i.point, ctx.booleens?.plans, ctx.etage);
          return separes.ok ? fermer({ ...e0, inference: i }, ctx, separes.contour) : { etat: { ...e0, inference: i, erreur: MOTIFS_CONTOUR_MURS[separes.motif] } };
        }
        if (e0.source === "face" && !e0.tremie) {
          const c = contourDepuisFace(ctx, i);
          return c ? fermer({ ...e0, inference: i }, ctx, c.contour, c.tremies) : { etat: { ...e0, inference: i, erreur: ERREUR_DALLE_SANS_FACE } };
        }
        return ajouter({ ...e0, inference: i }, ctx, i.point);
      }
      case "saisie": {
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
        if (ev.etat !== "enfoncee") return { etat };
        if (ev.touche === "Entree") return etat.points.length >= 3 ? fermer(etat, ctx, etat.points) : { etat };
        return { etat };
      }
      case "echap":
        return { etat: { ...vide(etat), erreur: null } };
      default:
        return { etat };
    }
  },

  configurer(etat, option, valeur): Transition<EtatDalle> {
    if (option === "contour" && (SOURCES_CONTOUR_DALLE as readonly string[]).includes(valeur)) return { etat: { ...vide(etat), source: valeur as SourceContourDalle, erreur: null } };
    return { etat };
  },

  modificateurSeul(etat, touche: ModificateurSeul): Transition<EtatDalle> {
    if (touche === "Maj") return { etat: { ...vide(etat), tremie: !etat.tremie, erreur: null } };
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const d = dernier(etat);
    const longueur = d && etat.inference ? dist(d, etat.inference.point) : null;
    const base = etat.tremie ? CONSIGNE_DALLE_TREMIE : etat.source === "murs" ? CONSIGNE_DALLE_MURS : etat.source === "face" ? CONSIGNE_DALLE_FACE : CONSIGNE_DALLE;
    const v = vueModif({
      consigne: ctx.parametresDalle ? base : `${base} ${ERREUR_DALLE_PARAMETRES}`,
      mesures: { libelle: "Longueur", valeur: longueur !== null ? longueur.toFixed(2).replace(".", ctx.separateurDecimal) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    const pts = etat.inference && etat.points.length ? [...etat.points, etat.inference.point] : [...etat.points];
    const lignes = pts.length >= 2 ? [[...pts, ...(pts.length >= 3 ? [pts[0]!] : [])]] : [];
    return { ...v, options: options(etat), references: etat.points, apercu: { ...v.apercu, lignes, faces: pts.length >= 3 ? [pts] : [] } };
  },
};

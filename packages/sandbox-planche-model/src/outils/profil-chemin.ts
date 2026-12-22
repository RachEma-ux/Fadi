/**
 * Outil Profil le long d'un chemin (famille F07, lot 7 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot7a-pose.png`, point 110 validé le 05.12.2026, options A) — machine pure.
 *
 * La façon de suivre (chemin tracé, rive de dalle, rive d'escalier, rive de rampe), les sections et l'élément répété
 * viennent de la barre d'options (`ContexteOutil.parametresProfilChemin`). Le tracé se saisit comme celui du garde-corps :
 * clics, longueur tapée, Entrée ou double-clic termine ; une rive se suit d'un coin à l'autre ; une volée ou une rampe se
 * pose d'un clic. Un pas d'historique « Profil le long d'un chemin » ; Échap annule le tracé en cours. Avec `remplace`, le
 * chemin tracé devient celui d'un profil existant (« Modifier le chemin »), puis l'outil rend la main à Sélection.
 */
import { chainerRive, longueurEnPlan, riveEscalierVisee, riveRampeVisee, riveVisee, type GenreSourceChemin, type SourceChemin } from "../chemins.js";
import { modifierProfilChemin, poserProfilChemin, type ErreurProfilChemin, type ParametresProfilChemin } from "../profils-chemin.js";
import type { Id } from "../geometrie-libre.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, len, normalize, scale, sub } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_PROFIL_CHEMIN = "profil-chemin";
export const CONSIGNES_OUTIL_PROFIL_CHEMIN: Readonly<Record<GenreSourceChemin, string>> = {
  trace: "Cliquez les points du chemin ou tapez une longueur ; Entrée ou double-clic termine, Échap annule.",
  rive: "Clic sur une rive : elle est suivie d'un coin à l'autre ; clic sur la rive voisine pour continuer, Entrée pour finir, Échap pour annuler.",
  escalier: "Cliquez le bord libre d'une volée : le profil suit sa pente.",
  rampe: "Cliquez la rive gauche ou droite d'une rampe : le profil suit ses tronçons et ses paliers.",
};
export const ERREUR_PROFIL_CHEMIN_PARAMETRES = "Choisissez d'abord au moins une section valable dans la barre d'options.";
export const ERREUR_PROFIL_CHEMIN_DANS_OBJET = "Un profil se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const ERREUR_PROFIL_CHEMIN_RIVE = "Aucune rive de dalle ou de trémie à cet endroit.";
export const ERREUR_PROFIL_CHEMIN_RIVE_VOISINE = "Cette rive ne touche pas les rives déjà suivies.";
export const ERREUR_PROFIL_CHEMIN_ESCALIER = "Aucun bord de volée à cet endroit.";
export const ERREUR_PROFIL_CHEMIN_RAMPE = "Aucune rive de rampe à cet endroit.";
export const MOTIFS_ERREUR_PROFIL_CHEMIN: Readonly<Record<ErreurProfilChemin, string>> = {
  sections: "Choisissez au moins une section (12 au plus).",
  section: "Section illisible : contour fermé d'aire non nulle.",
  hauteur: "Hauteur : tapez une valeur positive ou nulle.",
  element: "Élément répété introuvable : choisissez un composant du projet.",
  valeur: "Élément répété : tapez un pas positif, ou un nombre d'au moins 2 par segment.",
  chemin: "Chemin illisible : au moins deux points distincts, ou un escalier dont la hauteur est évaluée.",
  "trop-d-elements": "Trop d'éléments répétés (plus de 5000) : augmentez le pas ou réduisez le nombre.",
  construction: "Le profil ne peut pas être régénéré (modifié à la main).",
  absent: "Profil introuvable.",
};

/** Paramètres de la barre d'options (valeurs valables, façon de suivre, niveau de rattachement, profil à modifier). */
export interface ParametresOutilProfilChemin {
  readonly valeurs: ParametresProfilChemin;
  readonly suivre: GenreSourceChemin;
  /** Niveau de travail (chemin tracé) ; la rive d'escalier se rattache au départ de l'escalier. */
  readonly niveau: Id | null;
  /** « Modifier le chemin » : profil dont le chemin est remplacé. */
  readonly remplace?: Id;
}

export interface EtatProfilChemin {
  readonly points: readonly Vec3[];
  readonly inference: Inference | null;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly erreur: string | null;
  /** Dalle de la première rive suivie : le profil se rattache à son niveau. */
  readonly dalle: Id | null;
}

/** Tolérance de visée d'une rive : au moins 15 cm, pour qu'une arête fine se vise sans accrochage parfait. */
const tol = (t: number) => Math.max(0.15, t * 2);

function inference(e: EtatProfilChemin, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  const d = e.points[e.points.length - 1];
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(d ? { depart: d } : {}), ...axesDeSaisie(ctx) });
}

function poser(e: EtatProfilChemin, ctx: ContexteOutil, chemin: SourceChemin): Transition<EtatProfilChemin> {
  const vide: EtatProfilChemin = { ...e, points: [], erreur: null, dalle: null };
  if (ctx.lecture) return { etat: vide };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_PROFIL_CHEMIN_DANS_OBJET } };
  const p = ctx.parametresProfilChemin;
  if (!p) return { etat: { ...e, erreur: ERREUR_PROFIL_CHEMIN_PARAMETRES } };
  if (p.remplace) {
    const r = modifierProfilChemin(ctx.modele, p.remplace, { chemin });
    if (!r.ok) return { etat: { ...vide, erreur: MOTIFS_ERREUR_PROFIL_CHEMIN[r.erreur] } };
    const occ = r.modele.annotations?.profilsChemin?.[r.id]?.occurrence;
    return { etat: vide, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Modifier le chemin du profil", outil: "selection" };
  }
  const d = e.dalle ? ctx.modele.annotations?.dalles?.[e.dalle] : undefined;
  const niveauDalle = chemin.genre === "rive" && d ? ctx.modele.racine.occurrences[d.occurrence]?.niveau : undefined;
  const r = poserProfilChemin(ctx.modele, chemin, p.valeurs, niveauDalle ?? p.niveau);
  if (!r.ok) return { etat: { ...vide, erreur: MOTIFS_ERREUR_PROFIL_CHEMIN[r.erreur] } };
  const occ = r.modele.annotations?.profilsChemin?.[r.id]?.occurrence;
  return { etat: vide, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Profil le long d'un chemin" };
}

/** Termine le chemin en cours (tracé ou rives suivies). */
function terminer(e: EtatProfilChemin, ctx: ContexteOutil): Transition<EtatProfilChemin> {
  const suivre = ctx.parametresProfilChemin?.suivre ?? "trace";
  if (e.points.length < 2 || suivre === "escalier" || suivre === "rampe") return { etat: e };
  return poser(e, ctx, { genre: suivre, points: e.points });
}

function ajouterPoint(e: EtatProfilChemin, q: Vec3): EtatProfilChemin {
  const z = e.points[0]?.z ?? q.z;
  const p = { x: q.x, y: q.y, z };
  const d = e.points[e.points.length - 1];
  if (d && Math.hypot(d.x - p.x, d.y - p.y) <= 1e-3) return e;
  return { ...e, points: [...e.points, p], erreur: null };
}

export const machineProfilChemin: MachineOutil<EtatProfilChemin> = {
  id: ID_PROFIL_CHEMIN,
  initial: () => ({ points: [], inference: null, rayon: null, erreur: null, dalle: null }),

  traiter(etat, ev, ctx): Transition<EtatProfilChemin> {
    const suivre = ctx.parametresProfilChemin?.suivre ?? "trace";
    switch (ev.genre) {
      case "survol": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        return { etat: { ...e0, inference: inference(e0, ctx, ev.rayon, ev.tolerance) } };
      }
      case "clic": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inference(e0, ctx, ev.rayon, ev.tolerance);
        const e1 = { ...e0, inference: i };
        if (!ctx.parametresProfilChemin) return { etat: { ...e1, erreur: ERREUR_PROFIL_CHEMIN_PARAMETRES } };
        if (suivre === "escalier") {
          const v = riveEscalierVisee(ctx.modele, i.point, tol(ev.tolerance));
          if (!v) return { etat: { ...e1, erreur: ERREUR_PROFIL_CHEMIN_ESCALIER } };
          return poser(e1, ctx, { genre: "escalier", escalier: v.escalier, cote: v.cote });
        }
        if (suivre === "rampe") {
          const v = riveRampeVisee(ctx.modele, i.point, tol(ev.tolerance));
          if (!v) return { etat: { ...e1, erreur: ERREUR_PROFIL_CHEMIN_RAMPE } };
          return poser(e1, ctx, { genre: "rampe", rampe: v.rampe, cote: v.cote });
        }
        if (suivre === "rive") {
          if (ev.double) return terminer(e1, ctx);
          const r = riveVisee(ctx.modele, i.point, tol(ev.tolerance));
          if (!r) return { etat: { ...e1, erreur: ERREUR_PROFIL_CHEMIN_RIVE } };
          const ch = chainerRive(e1.points, r);
          if (!ch) return { etat: { ...e1, erreur: ERREUR_PROFIL_CHEMIN_RIVE_VOISINE } };
          return { etat: { ...e1, points: ch, erreur: null, dalle: e1.dalle ?? r.dalle } };
        }
        if (ev.double && e1.points.length >= 2) return terminer(e1, ctx);
        return { etat: ajouterPoint(e1, i.point) };
      }
      case "saisie": {
        if (ev.texte.trim() === "") return terminer(etat, ctx);
        const d = etat.points[etat.points.length - 1];
        if (suivre !== "trace" || !d) return { etat: { ...etat, erreur: suivre === "trace" ? "Placez d'abord le début du chemin." : null } };
        const res = analyserSaisie(ev.texte, saisieDe("longueur", ctx));
        if (res.genre === "erreur") return { etat: { ...etat, erreur: res.message } };
        if (res.genre !== "longueur" || res.valeur <= 0) return { etat: { ...etat, erreur: "Tapez une longueur positive (ex. 3)." } };
        const vers = etat.inference ? sub(etat.inference.point, d) : null;
        const plat = vers ? { x: vers.x, y: vers.y, z: 0 } : null;
        if (!plat || len(plat) < 1e-9) return { etat: { ...etat, erreur: "Orientez le curseur pour donner la direction du chemin." } };
        return { etat: ajouterPoint(etat, add(d, scale(normalize(plat), res.valeur))) };
      }
      case "touche":
        if (ev.touche === "Entree" && ev.etat === "enfoncee") return terminer(etat, ctx);
        return { etat };
      case "echap":
        return { etat: { ...etat, points: [], erreur: null, dalle: null } };
      default:
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const suivre = ctx.parametresProfilChemin?.suivre ?? "trace";
    const curseur = etat.inference?.point ?? null;
    const dernier = etat.points[etat.points.length - 1] ?? null;
    // Longueur du tronçon en cours (tracé) ou de la dernière rive suivie.
    const troncon =
      suivre === "trace" && dernier && curseur
        ? Math.hypot(curseur.x - dernier.x, curseur.y - dernier.y)
        : etat.points.length >= 2
          ? Math.hypot(dernier!.x - etat.points[etat.points.length - 2]!.x, dernier!.y - etat.points[etat.points.length - 2]!.y)
          : null;
    const v = vueModif({
      consigne: ctx.parametresProfilChemin ? CONSIGNES_OUTIL_PROFIL_CHEMIN[suivre] : `${CONSIGNES_OUTIL_PROFIL_CHEMIN[suivre]} ${ERREUR_PROFIL_CHEMIN_PARAMETRES}`,
      mesures: { libelle: "Longueur", valeur: troncon !== null ? troncon.toFixed(2).replace(".", ctx.separateurDecimal) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    const lignes: Vec3[][] = [];
    if (etat.points.length >= 2) lignes.push([...etat.points]);
    if (suivre === "trace" && dernier && curseur) lignes.push([dernier, { ...curseur, z: dernier.z }]);
    // Rive survolée (rive de dalle) ou bord de volée survolé (rive d'escalier), montré avant le clic.
    const pointilles: Vec3[][] = [];
    if (curseur && suivre === "rive") {
      const r = riveVisee(ctx.modele, curseur, tol(etat.rayon?.tolerance ?? 0));
      if (r) pointilles.push([r.a, r.b]);
    }
    const etiquettes = etat.points.length >= 2 ? [{ point: dernier!, texte: `${longueurEnPlan(etat.points).toFixed(2).replace(".", ctx.separateurDecimal)} m` }] : [];
    return { ...v, references: [...etat.points], apercu: { ...v.apercu, lignes, pointilles, etiquettes } };
  },
};

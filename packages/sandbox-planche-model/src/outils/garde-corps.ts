/**
 * Outil Garde-corps (famille F07, lots 0 et 1 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot01a-trace.png`, point 45 validé le 29.11.2026) — machine pure.
 *
 * La façon de suivre (chemin tracé, rive de dalle, rive d'escalier) et les valeurs (hauteur, pas des poteaux, barreau,
 * vide entre barreaux, main courante) viennent de la barre d'options (`ContexteOutil.parametresGardeCorps`).
 * - Chemin tracé : chaque clic ajoute un point (à l'altitude du premier) ; une longueur tapée place le point suivant dans
 *   la direction du curseur ; Entrée ou un double-clic termine.
 * - Rive de dalle : un clic sur une rive de dalle ou de trémie la suit d'un coin à l'autre ; un clic sur la rive voisine
 *   continue ; Entrée termine.
 * - Rive d'escalier : un clic sur le bord libre d'une volée pose le garde-corps, qui suit sa pente.
 * - Rive de rampe (lot 3, point 94) : un clic sur le bord gauche ou droit d'une rampe pose le garde-corps, qui suit ses
 *   tronçons et ses paliers.
 * Un pas d'historique « Garde-corps » ; Échap annule le tracé en cours. Avec `remplace`, le chemin tracé devient celui
 * d'un garde-corps existant (« Modifier le chemin »), puis l'outil rend la main à Sélection.
 */
import { chainerRive, longueurEnPlan, riveEscalierVisee, riveRampeVisee, riveVisee, type GenreSourceChemin, type SourceChemin } from "../chemins.js";
import { modifierGardeCorps, poserGardeCorps, type ErreurGardeCorps, type ParametresGardeCorps } from "../garde-corps.js";
import type { Id } from "../geometrie-libre.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, len, normalize, scale, sub } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_GARDE_CORPS = "garde-corps";
export const CONSIGNES_OUTIL_GARDE_CORPS: Readonly<Record<GenreSourceChemin, string>> = {
  trace: "Cliquez les points du chemin ou tapez une longueur ; Entrée ou double-clic termine, Échap annule.",
  rive: "Clic sur une rive : elle est suivie d'un coin à l'autre ; clic sur la rive voisine pour continuer, Entrée pour finir, Échap pour annuler.",
  escalier: "Cliquez le bord libre d'une volée : le garde-corps suit sa pente.",
  rampe: "Cliquez la rive gauche ou droite d'une rampe : le garde-corps suit ses tronçons et ses paliers.",
};
export const ERREUR_GARDE_CORPS_PARAMETRES = "Tapez d'abord une hauteur, un pas des poteaux, un barreau, un vide entre barreaux et une main courante valables dans la barre d'options.";
export const ERREUR_GARDE_CORPS_DANS_OBJET = "Un garde-corps se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const ERREUR_GARDE_CORPS_RIVE = "Aucune rive de dalle ou de trémie à cet endroit.";
export const ERREUR_GARDE_CORPS_RIVE_VOISINE = "Cette rive ne touche pas les rives déjà suivies.";
export const ERREUR_GARDE_CORPS_ESCALIER = "Aucun bord de volée à cet endroit.";
export const ERREUR_GARDE_CORPS_RAMPE = "Aucune rive de rampe à cet endroit.";
export const MOTIFS_ERREUR_GARDE_CORPS: Readonly<Record<ErreurGardeCorps, string>> = {
  hauteur: "Hauteur : tapez une valeur positive.",
  pas: "Pas des poteaux : tapez une valeur plus grande que la main courante.",
  barreau: "Barreau : tapez une valeur positive.",
  vide: "Vide entre barreaux : tapez une valeur positive.",
  "main-courante": "Main courante : tapez une valeur positive, plus petite que la hauteur.",
  chemin: "Chemin illisible : au moins deux points distincts, ou un escalier dont la hauteur est évaluée.",
  "trop-d-elements": "Trop de poteaux et de barreaux (plus de 5000) : augmentez le pas, le barreau ou le vide.",
  construction: "Le garde-corps ne peut pas être régénéré (modifié à la main).",
  absent: "Garde-corps introuvable.",
};

/** Paramètres de la barre d'options (valeurs valables, façon de suivre, niveau de rattachement, garde-corps à modifier). */
export interface ParametresOutilGardeCorps {
  readonly valeurs: ParametresGardeCorps;
  readonly suivre: GenreSourceChemin;
  /** Niveau de travail (chemin tracé) ; la rive d'escalier se rattache au départ de l'escalier. */
  readonly niveau: Id | null;
  /** « Modifier le chemin » : garde-corps dont le chemin est remplacé. */
  readonly remplace?: Id;
}

export interface EtatGardeCorps {
  readonly points: readonly Vec3[];
  readonly inference: Inference | null;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly erreur: string | null;
  /** Dalle de la première rive suivie : le garde-corps se rattache à son niveau. */
  readonly dalle: Id | null;
}

/** Tolérance de visée d'une rive : au moins 15 cm, pour qu'une arête fine se vise sans accrochage parfait. */
const tol = (t: number) => Math.max(0.15, t * 2);

function inference(e: EtatGardeCorps, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  const d = e.points[e.points.length - 1];
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(d ? { depart: d } : {}), ...axesDeSaisie(ctx) });
}

function poser(e: EtatGardeCorps, ctx: ContexteOutil, chemin: SourceChemin): Transition<EtatGardeCorps> {
  const vide: EtatGardeCorps = { ...e, points: [], erreur: null, dalle: null };
  if (ctx.lecture) return { etat: vide };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_GARDE_CORPS_DANS_OBJET } };
  const p = ctx.parametresGardeCorps;
  if (!p) return { etat: { ...e, erreur: ERREUR_GARDE_CORPS_PARAMETRES } };
  if (p.remplace) {
    const r = modifierGardeCorps(ctx.modele, p.remplace, { chemin });
    if (!r.ok) return { etat: { ...vide, erreur: MOTIFS_ERREUR_GARDE_CORPS[r.erreur] } };
    const occ = r.modele.annotations?.gardeCorps?.[r.id]?.occurrence;
    return { etat: vide, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Modifier le chemin du garde-corps", outil: "selection" };
  }
  const d = e.dalle ? ctx.modele.annotations?.dalles?.[e.dalle] : undefined;
  const niveauDalle = chemin.genre === "rive" && d ? ctx.modele.racine.occurrences[d.occurrence]?.niveau : undefined;
  const r = poserGardeCorps(ctx.modele, chemin, p.valeurs, niveauDalle ?? p.niveau);
  if (!r.ok) return { etat: { ...vide, erreur: MOTIFS_ERREUR_GARDE_CORPS[r.erreur] } };
  const occ = r.modele.annotations?.gardeCorps?.[r.id]?.occurrence;
  return { etat: vide, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Garde-corps" };
}

/** Termine le chemin en cours (tracé ou rives suivies). */
function terminer(e: EtatGardeCorps, ctx: ContexteOutil): Transition<EtatGardeCorps> {
  const suivre = ctx.parametresGardeCorps?.suivre ?? "trace";
  if (e.points.length < 2 || suivre === "escalier" || suivre === "rampe") return { etat: e };
  return poser(e, ctx, { genre: suivre, points: e.points });
}

function ajouterPoint(e: EtatGardeCorps, q: Vec3): EtatGardeCorps {
  const z = e.points[0]?.z ?? q.z;
  const p = { x: q.x, y: q.y, z };
  const d = e.points[e.points.length - 1];
  if (d && Math.hypot(d.x - p.x, d.y - p.y) <= 1e-3) return e;
  return { ...e, points: [...e.points, p], erreur: null };
}

export const machineGardeCorps: MachineOutil<EtatGardeCorps> = {
  id: ID_GARDE_CORPS,
  initial: () => ({ points: [], inference: null, rayon: null, erreur: null, dalle: null }),

  traiter(etat, ev, ctx): Transition<EtatGardeCorps> {
    const suivre = ctx.parametresGardeCorps?.suivre ?? "trace";
    switch (ev.genre) {
      case "survol": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        return { etat: { ...e0, inference: inference(e0, ctx, ev.rayon, ev.tolerance) } };
      }
      case "clic": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inference(e0, ctx, ev.rayon, ev.tolerance);
        const e1 = { ...e0, inference: i };
        if (!ctx.parametresGardeCorps) return { etat: { ...e1, erreur: ERREUR_GARDE_CORPS_PARAMETRES } };
        if (suivre === "escalier") {
          const v = riveEscalierVisee(ctx.modele, i.point, tol(ev.tolerance));
          if (!v) return { etat: { ...e1, erreur: ERREUR_GARDE_CORPS_ESCALIER } };
          return poser(e1, ctx, { genre: "escalier", escalier: v.escalier, cote: v.cote });
        }
        if (suivre === "rampe") {
          const v = riveRampeVisee(ctx.modele, i.point, tol(ev.tolerance));
          if (!v) return { etat: { ...e1, erreur: ERREUR_GARDE_CORPS_RAMPE } };
          return poser(e1, ctx, { genre: "rampe", rampe: v.rampe, cote: v.cote });
        }
        if (suivre === "rive") {
          if (ev.double) return terminer(e1, ctx);
          const r = riveVisee(ctx.modele, i.point, tol(ev.tolerance));
          if (!r) return { etat: { ...e1, erreur: ERREUR_GARDE_CORPS_RIVE } };
          const ch = chainerRive(e1.points, r);
          if (!ch) return { etat: { ...e1, erreur: ERREUR_GARDE_CORPS_RIVE_VOISINE } };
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
    const suivre = ctx.parametresGardeCorps?.suivre ?? "trace";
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
      consigne: ctx.parametresGardeCorps ? CONSIGNES_OUTIL_GARDE_CORPS[suivre] : `${CONSIGNES_OUTIL_GARDE_CORPS[suivre]} ${ERREUR_GARDE_CORPS_PARAMETRES}`,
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

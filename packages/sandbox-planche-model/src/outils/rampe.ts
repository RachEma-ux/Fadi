/**
 * Outil Rampe (famille F07, lot 3 ; maquette `analyses/familles/F07-Architecture/maquettes/f07-lot3a-trace.png`, point 94
 * validé le 04.12.2026) — machine pure.
 *
 * Niveaux de départ et d'arrivée, largeur, pente, palier et épaisseur viennent de la barre d'options
 * (`ContexteOutil.parametresRampe`). Premier clic : le départ ; chaque clic suivant fixe la fin d'un tronçon ; le palier
 * se place de lui-même entre deux tronçons, et le tronçon suivant part tout droit ou à angle droit. Quand la hauteur
 * restante est atteinte, la rampe s'arrête au niveau d'arrivée et se pose en un pas d'annulation « Rampe ». Une longueur
 * tapée (« 6 ») fixe la fin du tronçon dans la direction du curseur ; une pente tapée (« 4,5 % ») change la pente de la
 * rampe en cours ; Entrée sans valeur pose la rampe (le dernier tronçon s'allonge jusqu'au niveau) ; Retour arrière
 * retire le dernier tronçon ; Échap annule. Le choix « Garde-corps » de la barre (aucun, rive gauche, rive droite, deux
 * rives) pose aussi, dans le même pas, un garde-corps par rive choisie, avec les valeurs de l'outil Garde-corps. Avec `remplace`, le tracé devient celui d'une rampe existante (« Modifier le
 * chemin »), puis l'outil rend la main à Sélection.
 */
import { poserGardeCorps, type ParametresGardeCorps } from "../garde-corps.js";
import type { Id, Modele } from "../geometrie-libre.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { type CalculRampe, type ErreurRampe, type ParametresRampe, calculRampe, denivele, erreurParametresRampe, modifierRampe, poserRampe, rangerPoint } from "../rampes.js";
import { analyserSaisie } from "../saisie-vcb.js";
import type { Vec3 } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_RAMPE = "rampe";
export const CONSIGNE_RAMPE = "Clic : départ, puis fin de chaque tronçon ; la rampe s'arrête au niveau d'arrivée. Tapez une longueur ou une pente (« 6 », « 4,5 % ») puis Entrée ; Retour arrière retire le dernier tronçon ; Échap annule.";
export const ERREUR_RAMPE_PARAMETRES = "Choisissez deux niveaux et tapez une largeur, une pente, un palier et une épaisseur valables dans la barre d'options.";
export const ERREUR_RAMPE_DANS_OBJET = "Une rampe se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const ERREUR_RAMPE_COURT = "Tronçon trop court : cliquez plus loin.";
export const ERREUR_RAMPE_GARDE_CORPS = "Garde-corps choisi : tapez d'abord ses valeurs dans la barre de l'outil Garde-corps, ou choisissez « aucun ».";
export const MOTIFS_ERREUR_RAMPE: Readonly<Record<ErreurRampe, string>> = {
  largeur: "Largeur : tapez une valeur positive.",
  pente: "Pente : tapez une valeur positive (ex. 5 %).",
  palier: "Palier : tapez une longueur positive, au moins égale à la largeur dans un virage.",
  epaisseur: "Épaisseur : tapez une valeur positive.",
  niveaux: "Choisissez un niveau d'arrivée plus haut que le niveau de départ.",
  "non-evaluee": "Dénivelé non évalué : donnez le sol fini des niveaux de départ et d'arrivée. La rampe n'est pas posée.",
  chemin: "Tracé illisible : au moins un tronçon d'une longueur positive.",
  angle: "Un tronçon part tout droit ou à angle droit du palier.",
  "trop-haut": "La rampe atteint le niveau d'arrivée avant le dernier tronçon : retirez un tronçon ou baissez la pente.",
  construction: "La rampe ne peut pas être régénérée (modifiée à la main).",
  absent: "Rampe introuvable.",
};

/** Paramètres de la barre d'options (valeurs valables) et rampe dont le chemin est remplacé (« Modifier le chemin »). */
export interface ParametresOutilRampe {
  readonly valeurs: ParametresRampe;
  readonly remplace?: Id;
  /** Garde-corps posés avec la rampe, rive par rive, et leurs valeurs (celles de l'outil Garde-corps, `null` si non valables). */
  readonly gardeCorps?: { readonly cotes: readonly ("gauche" | "droite")[]; readonly valeurs: ParametresGardeCorps | null };
}

export interface EtatRampe {
  /** Départ puis fin de chaque tronçon fixé (rangés par `rangerPoint`). */
  readonly points: readonly Vec3[];
  /** Pente tapée pour la rampe en cours (remplace celle de la barre), ou `null`. */
  readonly pente: number | null;
  readonly inference: Inference | null;
  readonly rayon: { readonly rayon: Rayon; readonly tolerance: number } | null;
  readonly erreur: string | null;
}

/** Valeurs de la rampe en cours : celles de la barre, pente tapée comprise. */
function valeurs(e: EtatRampe, ctx: ContexteOutil): ParametresRampe | null {
  const p = ctx.parametresRampe?.valeurs;
  if (!p) return null;
  return e.pente !== null ? { ...p, pente: e.pente } : p;
}

function inferenceRampe(e: EtatRampe, ctx: ContexteOutil, r: Rayon, tolerance: number): Inference {
  const d = e.points[e.points.length - 1];
  return inferer({ rayon: r, tolerance, geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)), ...(d ? { depart: d } : {}), ...axesDeSaisie(ctx) });
}

const vide = (e: EtatRampe): EtatRampe => ({ ...e, points: [], pente: null, erreur: null });

function poser(e: EtatRampe, ctx: ContexteOutil, points: readonly Vec3[]): Transition<EtatRampe> {
  if (ctx.lecture) return { etat: vide(e) };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_RAMPE_DANS_OBJET } };
  const p = valeurs(e, ctx);
  if (!p) return { etat: { ...e, erreur: ERREUR_RAMPE_PARAMETRES } };
  const remplace = ctx.parametresRampe?.remplace;
  if (remplace) {
    const r = modifierRampe(ctx.modele, remplace, { ...p, points });
    if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_RAMPE[r.erreur] } };
    const occ = r.modele.annotations?.rampes?.[r.id]?.occurrence;
    return { etat: vide(e), modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation: "Modifier le chemin de la rampe", outil: "selection" };
  }
  const gc = ctx.parametresRampe?.gardeCorps;
  if (gc && gc.cotes.length > 0 && !gc.valeurs) return { etat: { ...e, erreur: ERREUR_RAMPE_GARDE_CORPS } };
  const r = poserRampe(ctx.modele, points, p);
  if (!r.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_RAMPE[r.erreur] } };
  let modele: Modele = r.modele;
  for (const cote of gc?.cotes ?? []) {
    const g = poserGardeCorps(modele, { genre: "rampe", rampe: r.id, cote }, gc!.valeurs!);
    if (!g.ok) return { etat: { ...e, erreur: ERREUR_RAMPE_GARDE_CORPS } };
    modele = g.modele;
  }
  const occ = modele.annotations?.rampes?.[r.id]?.occurrence;
  return { etat: vide(e), modele, ...(occ ? { selection: [occ] } : {}), operation: "Rampe" };
}

/**
 * Tracé en cours, curseur compris (fin du tronçon à l'élastique), calculé jusqu'au niveau d'arrivée ; `null` sans niveaux
 * évalués ou sans tronçon.
 */
export function traceRampe(m: ContexteOutil["modele"], points: readonly Vec3[], p: ParametresRampe, curseur: Vec3 | null): CalculRampe | null {
  const d = denivele(m, p.depart, p.arrivee);
  if (!d.ok) return null;
  const c = curseur ? rangerPoint(points, p, curseur) : null;
  const pts = c && points.length > 0 ? [...points, c] : points;
  if (pts.length < 2) return null;
  const r = calculRampe(pts, p, d.z0, d.hauteur, true);
  return r.ok ? r.calcul : null;
}

/** Ajoute la fin d'un tronçon ; pose la rampe si ce tronçon atteint le niveau d'arrivée. */
function ajouter(e: EtatRampe, ctx: ContexteOutil, q: Vec3): Transition<EtatRampe> {
  const p = valeurs(e, ctx);
  if (!p) return { etat: { ...e, erreur: ERREUR_RAMPE_PARAMETRES } };
  if (e.points.length === 0) {
    const d = denivele(ctx.modele, p.depart, p.arrivee);
    if (!d.ok) return { etat: { ...e, erreur: MOTIFS_ERREUR_RAMPE[d.erreur] } };
    return { etat: { ...e, points: [{ x: q.x, y: q.y, z: d.z0 }], erreur: null } };
  }
  const c = rangerPoint(e.points, p, q);
  if (!c) return { etat: { ...e, erreur: ERREUR_RAMPE_COURT } };
  const pts = [...e.points, c];
  const k = traceRampe(ctx.modele, pts, p, null);
  if (!k) return { etat: { ...e, erreur: MOTIFS_ERREUR_RAMPE.chemin } };
  if (k.reste <= 1e-9) return poser({ ...e, points: pts }, ctx, pts);
  return { etat: { ...e, points: pts, erreur: null } };
}

/** Point à `longueur` de la fin du dernier tronçon (ou du départ), dans la direction du curseur. */
function pointTape(e: EtatRampe, longueur: number): Vec3 | null {
  const d = e.points[e.points.length - 1];
  const c = e.inference?.point;
  if (!d || !c) return null;
  const v = { x: c.x - d.x, y: c.y - d.y };
  const l = Math.hypot(v.x, v.y);
  if (l < 1e-9) return null;
  // Après un palier, la longueur se compte depuis le départ du tronçon : on vise loin dans la direction, `rangerPoint`
  // redresse, puis on recoupe à la longueur tapée.
  return { x: d.x + (v.x / l) * longueur, y: d.y + (v.y / l) * longueur, z: d.z };
}

const nombre = (s: string) => Number(s.replace(",", "."));

export const machineRampe: MachineOutil<EtatRampe> = {
  id: ID_RAMPE,
  initial: () => ({ points: [], pente: null, inference: null, rayon: null, erreur: null }),

  traiter(etat, ev, ctx): Transition<EtatRampe> {
    switch (ev.genre) {
      case "survol": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        return { etat: { ...e0, inference: inferenceRampe(e0, ctx, ev.rayon, ev.tolerance) } };
      }
      case "clic": {
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceRampe(e0, ctx, ev.rayon, ev.tolerance);
        const e1 = { ...e0, inference: i };
        if (!ctx.parametresRampe) return { etat: { ...e1, erreur: ERREUR_RAMPE_PARAMETRES } };
        return ajouter(e1, ctx, i.point);
      }
      case "saisie": {
        const texte = ev.texte.trim();
        if (texte === "") return etat.points.length >= 2 ? poser(etat, ctx, etat.points) : { etat };
        const pourcent = /^(\d+(?:[.,]\d+)?)\s*%$/.exec(texte);
        if (pourcent) {
          const pente = nombre(pourcent[1]!) / 100;
          if (erreurParametresRampe({ largeur: 1, palier: 1, epaisseur: 1, pente }) !== null) return { etat: { ...etat, erreur: MOTIFS_ERREUR_RAMPE.pente } };
          return { etat: { ...etat, pente, erreur: null } };
        }
        if (etat.points.length === 0) return { etat: { ...etat, erreur: "Cliquez d'abord le départ de la rampe." } };
        const res = analyserSaisie(ev.texte, saisieDe("longueur", ctx));
        if (res.genre === "erreur") return { etat: { ...etat, erreur: res.message } };
        if (res.genre !== "longueur" || res.valeur <= 0) return { etat: { ...etat, erreur: "Tapez une longueur positive (ex. 6) ou une pente (ex. 4,5 %)." } };
        const p = valeurs(etat, ctx);
        const vise = pointTape(etat, 1000);
        if (!p || !vise) return { etat: { ...etat, erreur: "Orientez le curseur pour donner la direction du tronçon." } };
        const loin = rangerPoint(etat.points, p, vise);
        if (!loin) return { etat: { ...etat, erreur: ERREUR_RAMPE_COURT } };
        // Fin du tronçon à la longueur tapée, comptée depuis son départ (sur le palier s'il y en a un).
        const k = traceRampe(ctx.modele, [...etat.points, loin], p, null);
        const t = k?.morceaux[k.morceaux.length - 1];
        if (!t) return { etat: { ...etat, erreur: MOTIFS_ERREUR_RAMPE.chemin } };
        const fin = { x: t.debut.x + t.u.x * res.valeur, y: t.debut.y + t.u.y * res.valeur, z: t.debut.z };
        return ajouter(etat, ctx, fin);
      }
      case "touche":
        if (ev.touche === "Suppr" && ev.etat === "enfoncee" && etat.points.length > 0) return { etat: { ...etat, points: etat.points.slice(0, -1), erreur: null } };
        if (ev.touche === "Entree" && ev.etat === "enfoncee" && etat.points.length >= 2) return poser(etat, ctx, etat.points);
        return { etat };
      case "echap":
        return { etat: vide(etat) };
      default:
        return { etat };
    }
  },

  vue(etat, ctx): VueOutil {
    const p = valeurs(etat, ctx);
    const curseur = etat.inference?.point ?? null;
    const k = p && etat.points.length > 0 ? traceRampe(ctx.modele, etat.points, p, curseur) : null;
    const dernier = k?.morceaux[k.morceaux.length - 1];
    const sep = (x: number) => x.toFixed(2).replace(".", ctx.separateurDecimal);
    const v = vueModif({
      consigne: ctx.parametresRampe ? CONSIGNE_RAMPE : `${CONSIGNE_RAMPE} ${ERREUR_RAMPE_PARAMETRES}`,
      mesures: { libelle: "Longueur", valeur: dernier && dernier.genre === "troncon" ? sep(dernier.longueur) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    // Dessus de chaque tronçon et palier (contour), axe du tronçon à l'élastique.
    const lignes: Vec3[][] = [];
    if (k && p) {
      for (const mo of k.morceaux) {
        const n = { x: -mo.u.y, y: mo.u.x };
        const w = p.largeur / 2;
        const c = (q: Vec3, s: number): Vec3 => ({ x: q.x + n.x * w * s, y: q.y + n.y * w * s, z: q.z });
        lignes.push([c(mo.debut, 1), c(mo.debut, -1), c(mo.fin, -1), c(mo.fin, 1), c(mo.debut, 1)]);
      }
    }
    const pointilles: Vec3[][] = dernier ? [[dernier.debut, dernier.fin]] : [];
    return { ...v, references: [...etat.points], apercu: { ...v.apercu, lignes, pointilles }, ...(k && p ? { rampe: { calcul: k, pente: p.pente } } : {}) };
  },
};

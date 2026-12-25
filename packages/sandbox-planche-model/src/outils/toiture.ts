/**
 * Outil Toiture (cas 4 du catalogue des extensions, lot C1, étape 4b : D4-F5-053, toiture reprise de l'Atelier ; maquette
 * `c1-etape-4b-toiture.png` ; statut `fadi` au catalogue) — machine pure.
 *
 * Type, pente, épaisseur et décalage de base viennent de la barre d'options (`ContexteOutil.parametresToiture`). Le contour
 * se trace point à point (un clic sur le premier point, ou Entrée, le ferme ; une longueur tapée place le point suivant
 * dans la direction du curseur), ou se lit sur les murs (option « contour » : le nu intérieur du mur fermé désigné).
 * Dans l'interface, contour → aperçu → validation, et une toiture en pente permet de désigner le côté d'égout.
 * Le parcours historique de la machine reste disponible sans l'option d'aperçu explicite. Toute pose validée vaut
 * un pas d'historique. Échap écarte contour et cible de lucarne, sans modification du dessin.
 */
import {
  altitudeEgout, altitudeFaitage, apercuLucarne, apercuToiture, coteLePlusLong, geometrieToiture, modifierToiture,
  panToitureAuPoint, poserLucarne, poserToiture, toitureDeOccurrence, type ErreurToiture, type ParametresToiture,
  type ResultatToiture, type SaisieLucarne, type Toiture,
} from "../toitures.js";
import { appliquer, contexte, positionsFace, type Modele } from "../geometrie-libre.js";
import { mursLiesToiture, texteMurVerrouille } from "../murs.js";
import { rayonFace, viser } from "./selection.js";
import { type Inference, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Vec3, add, dist, len, normalize, scale, sub } from "../vecteur.js";
import { axesDeSaisie } from "./commun-formes.js";
import { saisieDe, vueModif } from "./commun-modif.js";
import { contourEtMurDepuisMurs } from "./dalle.js";
import type { ContexteOutil, MachineOutil, OptionOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_TOITURE = "toiture";
export const SOURCES_CONTOUR_TOITURE = ["trace", "murs"] as const;
export type SourceContourToiture = (typeof SOURCES_CONTOUR_TOITURE)[number];
export const CONSIGNE_TOITURE = "Cliquez le point suivant du contour ; Entrée ferme le contour.";
export const CONSIGNE_TOITURE_MURS = "Cliquez à l'intérieur d'un mur fermé : la toiture prend son nu intérieur.";
export const CONSIGNE_TOITURE_EGOUT = "Cliquez l'arête du faîtage, ou Entrée pour le côté le plus long.";
const CONSIGNE_EGOUT_ET_VALIDATION = "Cliquez un côté d’égout, puis validez. Sans choix, le côté le plus long est retenu.";
export const ERREUR_TOITURE_PARAMETRES = "Tapez d'abord une pente, une épaisseur et une base valables dans la barre d'options.";
export const ERREUR_TOITURE_DANS_OBJET = "Une toiture se pose dans le modèle : sortez d'abord du groupe ou du composant ouvert.";
export const ERREUR_TOITURE_SANS_MUR = "Aucun mur fermé autour de ce point.";
const CONSIGNE_LUCARNE = "Cliquez un pan du toit ou saisissez sa position. Vérifiez le percement, puis posez la lucarne.";
const CONSIGNE_MODIFIER_TOITURE = "Sélectionnez une toiture native, ajustez ses paramètres et vérifiez l’aperçu avant de valider.";
const ERREUR_MUR_AMBIGU_TOITURE = "Plusieurs murs fermés entourent ce point. Isolez un étage ou sélectionnez un seul mur.";
const CONSIGNE_VALIDER_TOITURE = "Vérifiez la toiture en aperçu, puis validez dans la barre ou avec Entrée.";
export const MOTIFS_ERREUR_TOITURE: Readonly<Record<ErreurToiture, string>> = {
  contour: "Contour non valable : au moins trois points, sans côtés qui se croisent.",
  convexe: "Une toiture en pente demande un contour convexe (sans angle rentrant).",
  pente: "Pente : tapez un angle entre 0 et 89 degrés.",
  epaisseur: "Épaisseur : tapez une valeur positive.",
  decalage: "Base : tapez une valeur.",
  egout: "Côté d'égout introuvable dans le contour.",
  construction: "La toiture ne peut pas être construite (toiture modifiée à la main, ou contour qu'elle ne sait pas fermer).",
  absente: "Toiture introuvable.",
  rectangle: "Les débords et les quatre pans nécessitent un contour rectangulaire.",
  debord: "Débord : tapez une longueur positive ou nulle.",
  lucarne: "Ce percement ne peut pas être réalisé avec les paramètres indiqués.",
  pan: "Le percement doit rester entièrement à l’intérieur du pan choisi.",
  "mur-absent": "Le mur choisi n’est plus disponible.",
  "mur-modifie": "Le mur choisi a été retouché : son profil n’est pas remplacé.",
  "mur-verrouille": "Ce mur est verrouillé : il reste tel quel.",
  "mur-niveau": "Le mur et la toiture doivent appartenir au même niveau.",
  "mur-sous-toiture": "Le mur choisi ne se trouve pas entièrement sous la toiture.",
  "mur-baie": "Le nouveau profil du mur couperait une baie existante.",
  "mur-construction": "Impossible de reconstruire le mur en conservant son état.",
};

type ModeToiture = NonNullable<VueOutil["toiture"]>["mode"];

export interface EtatToiture {
  readonly mode?: ModeToiture;
  readonly murContour?: string | null;
  readonly edition?: string | null;
  /** Cible et point réellement désignés sur le pan, jamais commis au survol. */
  readonly ancrage?: { readonly toiture: string; readonly pan: number; readonly centre: Vec3 };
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
const vide = (e: EtatToiture): EtatToiture => ({ ...e, points: [], contour: null, cote: null, murContour: null });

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

const motif = (erreur: ErreurToiture): string => MOTIFS_ERREUR_TOITURE[erreur];

function cible(e: EtatToiture, ctx: ContexteOutil): Toiture | null {
  if (e.mode === "modifier") {
    const toit = e.edition ? ctx.modele.annotations?.toitures?.[e.edition] : undefined;
    return toit && ctx.selection.length === 1 && ctx.selection[0] === toit.occurrence ? toit : null;
  }
  if (e.ancrage) return ctx.modele.annotations?.toitures?.[e.ancrage.toiture] ?? null;
  return ctx.selection.length === 1 ? toitureDeOccurrence(ctx.modele, ctx.selection[0]!) : null;
}

function saisieLucarne(e: EtatToiture, ctx: ContexteOutil, toit: Toiture): SaisieLucarne | null {
  const p = ctx.parametresLucarne;
  if (!p || p.centreInvalide) return null;
  const ancrage = toit.id === e.ancrage?.toiture ? e.ancrage : undefined;
  const centre = p.centre ?? ancrage?.centre;
  if (!centre) return null;
  let pan = p.pan ?? (!p.centre ? ancrage?.pan : undefined);
  if (pan === undefined) {
    const g = geometrieToiture(toit.contour, toit.type, toit.pente, toit.egout, toit.debord);
    if (!g) return null;
    // Une coordonnée XY saisie est évaluée sur ce seul toit ; un toit voisin ne peut pas gagner le pointage.
    const modeleSelection = { ...ctx.modele, annotations: { ...ctx.modele.annotations!, toitures: { [toit.id]: toit } } };
    pan = panToitureAuPoint(modeleSelection, { ...centre, z: (toit.contour[0]?.z ?? 0) + toit.epaisseur + g.hauteur(centre) })?.pan;
  }
  return pan === undefined ? null : { type: p.type, centre, pan, largeur: p.largeur, profondeur: p.profondeur, hauteur: p.hauteur };
}

/** La désignation associe le pan à l'occurrence réellement frappée : aucun report sur une toiture voisine. */
function pointerPan(e: EtatToiture, ctx: ContexteOutil, r: Rayon): Transition<EtatToiture> {
  // (X-213) Un clic refusé retire aussi le point d'avant : son aperçu ne reste pas, et Entrée ne pose rien à cet endroit.
  const { ancrage: _precedent, ...sansAncrage } = e;
  const refuse: Transition<EtatToiture> = { etat: { ...sansAncrage, erreur: motif("pan") } };
  const el = viser(ctx.modele, r, 0, () => false, ctx.etatTravaux, ctx.etage, ctx.camera);
  const toit = el?.chemin[0] ? toitureDeOccurrence(ctx.modele, el.chemin[0]) : null;
  const t = el?.genre === "face" ? rayonFace(r, el) : null;
  if (!toit || t === null) return refuse;
  const centre = add(r.origine, scale(r.direction, t));
  const pan = panToitureAuPoint(ctx.modele, centre);
  if (!pan || pan.toiture !== toit.id) return refuse;
  return { etat: { ...e, ancrage: { ...pan, centre }, erreur: null }, selection: [toit.occurrence] };
}

function parametresAvecMurs(e: EtatToiture, ctx: ContexteOutil): ParametresToiture | undefined {
  const p = ctx.parametresToiture;
  if (!p) return undefined;
  if (e.source === "murs") {
    // Le contour provenant d’un mur ne capture jamais la sélection d’autres murs.
    const { murs: _selection, ...sansSelection } = p;
    return ctx.ajusterMurContourToiture && e.murContour ? { ...sansSelection, murs: [e.murContour] } : sansSelection;
  }
  return p;
}

function niveauPourMurs(m: Modele, p: ParametresToiture) {
  const premier = p.murs?.[0];
  const mur = premier ? m.annotations?.murs?.[premier] : undefined;
  const id = mur ? m.racine.occurrences[mur.occurrence]?.niveau : undefined;
  return id ? m.annotations?.niveaux?.[id] ?? null : null;
}

type ApercuPose = { readonly masses: NonNullable<VueOutil["toiture"]>; readonly faces: VueOutil["apercu"]["faces"]; readonly trous: NonNullable<VueOutil["apercu"]["trous"]> };

function apercuReconstruction(r: ResultatToiture, info: NonNullable<VueOutil["toiture"]>, libre: boolean, murs?: readonly string[]): ApercuPose {
  if (!r.ok) return { masses: { ...info, refus: r.erreur, ...(r.mur ? { murRefuse: r.mur } : {}) }, faces: [], trous: [] };
  const t = r.modele.annotations!.toitures![r.id]!;
  const occurrences = [
    t.occurrence, ...(t.lucarnes ?? []).map((l) => l.occurrence),
    ...(murs ?? []).map((id) => r.modele.annotations?.murs?.[id]?.occurrence).filter((o): o is string => o !== undefined),
  ];
  const faces = occurrences.flatMap((id) => {
    const o = r.modele.racine.occurrences[id];
    if (!o) return [];
    const c = contexte(r.modele, id);
    const monde = (q: Vec3) => appliquer(o.transformation, q);
    return Object.values(c.faces).map((f) => {
      const p = positionsFace(c, f);
      return { exterieur: p.exterieur.map(monde), trous: p.trous.map((b) => b.map(monde)) };
    });
  });
  return {
    masses: { ...info, pret: libre, altitudeEgout: altitudeEgout(t), altitudeFaitage: altitudeFaitage(t) },
    faces: faces.map((f) => f.exterieur), trous: faces.map((f) => f.trous),
  };
}

function appliquerToiture(e: EtatToiture, m: Modele, r: ResultatToiture, operation: string, apres: EtatToiture = vide(e)): Transition<EtatToiture> {
  if (!r.ok) return { etat: { ...e, erreur: (r.mur && texteMurVerrouille(m, r.mur)) || motif(r.erreur) } };
  const occ = r.modele.annotations?.toitures?.[r.id]?.occurrence;
  return { etat: { ...apres, erreur: null }, modele: r.modele, ...(occ ? { selection: [occ] } : {}), operation };
}

function confirmer(e: EtatToiture, ctx: ContexteOutil): Transition<EtatToiture> {
  if (ctx.lecture) return { etat: e };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_TOITURE_DANS_OBJET } };
  if (e.mode === "lucarne") {
    const toit = cible(e, ctx);
    const p = toit ? saisieLucarne(e, ctx, toit) : null;
    if (!toit || !p) return { etat: { ...e, erreur: motif("pan") } };
    const { ancrage: _retire, ...sansAncrage } = e;
    return appliquerToiture(e, ctx.modele, poserLucarne(ctx.modele, toit.id, p), "Lucarne", sansAncrage);
  }
  if (e.mode === "modifier") {
    const toit = cible(e, ctx);
    if (!toit || !ctx.parametresToiture) return { etat: { ...e, erreur: ERREUR_TOITURE_PARAMETRES } };
    return appliquerToiture(e, ctx.modele, modifierToiture(ctx.modele, toit.id, ctx.parametresToiture), "Modifier une toiture");
  }
  return e.contour ? poser(e, ctx, e.contour, ctx.apercuToitureExplicite ? (e.cote ?? undefined) : undefined) : { etat: e };
}

function poser(e: EtatToiture, ctx: ContexteOutil, contour: readonly Vec3[], egout?: number): Transition<EtatToiture> {
  const p = parametresAvecMurs(e, ctx);
  if (!p) return { etat: { ...e, erreur: ERREUR_TOITURE_PARAMETRES } };
  if (ctx.ajusterMurContourToiture && !p.murs?.length) return { etat: { ...e, erreur: motif("mur-absent") } };
  return appliquerToiture(e, ctx.modele, poserToiture(ctx.modele, contour, p, niveauPourMurs(ctx.modele, p), egout), "Toiture");
}

/** Contour fermé : aperçu et côté d'égout ; seule l'ancienne API pose aussitôt les plates. */
function fermer(e: EtatToiture, ctx: ContexteOutil, contour: readonly Vec3[]): Transition<EtatToiture> {
  if (ctx.lecture) return { etat: vide(e) };
  if (ctx.dans !== undefined) return { etat: { ...e, erreur: ERREUR_TOITURE_DANS_OBJET } };
  const p = ctx.parametresToiture;
  if (!p) return { etat: { ...e, erreur: ERREUR_TOITURE_PARAMETRES } };
  if (p.type === "plate" && !ctx.apercuToitureExplicite) return poser(e, ctx, contour);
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
        if (etat.mode === "lucarne" || etat.mode === "modifier") return { etat };
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceToiture(e0, ctx, ev.rayon, ev.tolerance);
        return { etat: { ...e0, inference: i, ...(e0.contour && !ctx.apercuToitureExplicite ? { cote: coteLePlusProche(e0.contour, i.point) } : {}) } };
      }
      case "clic": {
        if (etat.mode === "lucarne") return pointerPan(etat, ctx, ev.rayon);
        if (etat.mode === "modifier") return { etat };
        const e0 = { ...etat, rayon: { rayon: ev.rayon, tolerance: ev.tolerance } };
        const i = inferenceToiture(e0, ctx, ev.rayon, ev.tolerance);
        if (e0.contour) {
          const cote = coteLePlusProche(e0.contour, i.point);
          return ctx.apercuToitureExplicite ? { etat: { ...e0, inference: i, cote, erreur: null } } : poser({ ...e0, inference: i }, ctx, e0.contour, cote);
        }
        if (!ctx.parametresToiture) return { etat: { ...e0, inference: i, erreur: ERREUR_TOITURE_PARAMETRES } };
        if (e0.source === "murs") {
          const source = contourEtMurDepuisMurs(ctx, i.point, ctx.apercuToitureExplicite);
          if (source === "ambigu") return { etat: { ...e0, inference: i, erreur: ERREUR_MUR_AMBIGU_TOITURE } };
          return source ? fermer({ ...e0, inference: i, murContour: source.mur }, ctx, source.contour) : { etat: { ...e0, inference: i, erreur: ERREUR_TOITURE_SANS_MUR } };
        }
        return ajouter({ ...e0, inference: i }, ctx, i.point);
      }
      case "saisie": {
        if (etat.mode === "lucarne" || etat.mode === "modifier" || etat.contour) return ev.texte.trim() === "" ? confirmer(etat, ctx) : { etat };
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
        if (etat.mode === "lucarne" || etat.mode === "modifier" || etat.contour) return confirmer(etat, ctx);
        return etat.points.length >= 3 ? fermer(etat, ctx, etat.points) : { etat };
      }
      case "echap": {
        const { ancrage: _retire, ...sansAncrage } = etat;
        return { etat: { ...vide(sansAncrage), mode: "toiture", erreur: null } };
      }
      default:
        return { etat };
    }
  },

  configurer(etat, option, valeur, ctx): Transition<EtatToiture> {
    if (option === "valider") return confirmer(etat, ctx);
    if (option === "mode" && (valeur === "toiture" || valeur === "modifier" || valeur === "lucarne")) {
      const { ancrage: _retire, ...sansAncrage } = etat;
      const edition = valeur === "modifier" && ctx.selection.length === 1 ? toitureDeOccurrence(ctx.modele, ctx.selection[0]!)?.id : undefined;
      return { etat: { ...vide(sansAncrage), mode: valeur, edition: edition ?? null, inference: null, erreur: null } };
    }
    if (option === "contour" && (SOURCES_CONTOUR_TOITURE as readonly string[]).includes(valeur)) return { etat: { ...vide(etat), source: valeur as SourceContourToiture, erreur: null } };
    return { etat };
  },

  vue(etat, ctx): VueOutil {
    const d = dernier(etat);
    const longueur = d && etat.inference ? dist(d, etat.inference.point) : null;
    const mode = etat.mode ?? "toiture";
    const base = mode === "lucarne" ? CONSIGNE_LUCARNE : mode === "modifier" ? CONSIGNE_MODIFIER_TOITURE :
      etat.contour ? (ctx.parametresToiture?.type === "plate" ? CONSIGNE_VALIDER_TOITURE : ctx.apercuToitureExplicite ? CONSIGNE_EGOUT_ET_VALIDATION : CONSIGNE_TOITURE_EGOUT) :
      etat.source === "murs" ? CONSIGNE_TOITURE_MURS : CONSIGNE_TOITURE;
    const v = vueModif({
      consigne: ctx.parametresToiture || mode === "lucarne" ? base : `${base} ${ERREUR_TOITURE_PARAMETRES}`,
      mesures: mode !== "toiture" ? null : { libelle: "Longueur", valeur: longueur !== null ? longueur.toFixed(2).replace(".", ctx.separateurDecimal) : "", saisie: saisieDe("longueur", ctx) },
      ctx,
      erreur: etat.erreur,
      inference: etat.inference,
    });
    const toit = mode === "toiture" ? null : cible(etat, ctx);
    const panPointe = toit && etat.ancrage?.toiture === toit.id ? etat.ancrage.pan : null;
    const centrePointe = panPointe === null ? null : (etat.ancrage?.centre ?? null);
    const info: NonNullable<VueOutil["toiture"]> = {
      mode, cible: toit?.id ?? null, altitudeEgout: toit ? altitudeEgout(toit) : null, altitudeFaitage: toit ? altitudeFaitage(toit) : null,
      pans: toit?.type === "quatre-pans" ? 4 : toit?.type === "deux-pans" ? 2 : toit?.type === "monopente" ? 1 : 0,
      murs: mode === "toiture" ? (parametresAvecMurs(etat, ctx)?.murs?.length ?? 0) : 0,
      panPointe, centrePointe, pret: false, refus: etat.erreur === ERREUR_MUR_AMBIGU_TOITURE ? "mur-ambigu" : null,
    };
    const libre = !ctx.lecture && ctx.dans === undefined;
    if (mode === "lucarne") {
      const p = toit ? saisieLucarne(etat, ctx, toit) : null;
      if (!toit || !p) return {
        ...v, toiture: {
          ...info, refus: !ctx.parametresLucarne || ctx.parametresLucarne.centreInvalide ? "parametres" :
            etat.erreur === motif("pan") || (toit && (ctx.parametresLucarne.centre || etat.ancrage)) ? "pan" : null,
        },
      };
      const a = apercuLucarne(ctx.modele, toit.id, p);
      if (!a.ok) return { ...v, toiture: { ...info, refus: a.erreur, ...(a.mur ? { murRefuse: a.mur } : {}) } };
      return { ...v, toiture: { ...info, pret: libre }, apercu: { ...v.apercu, lignes: [[...a.ouverture, a.ouverture[0]!]], faces: a.faces } };
    }
    if (mode === "modifier") {
      if (!toit || !ctx.parametresToiture) return { ...v, toiture: info };
      const r = modifierToiture(ctx.modele, toit.id, ctx.parametresToiture);
      const p = apercuReconstruction(r, info, libre, mursLiesToiture(ctx.modele, toit.id));
      return { ...v, toiture: p.masses, apercu: { ...v.apercu, faces: p.faces, trous: p.trous } };
    }
    if (etat.contour) {
      const c = etat.contour;
      const k = etat.cote ?? 0;
      const p = parametresAvecMurs(etat, ctx);
      const lignes = [[...c, c[0]!], [c[k]!, c[(k + 1) % c.length]!]];
      const niveau = p ? niveauPourMurs(ctx.modele, p) : null;
      if (p && ctx.ajusterMurContourToiture && !p.murs?.length) {
        return { ...v, options: options(etat), references: [...c], toiture: { ...info, refus: "mur-absent" }, apercu: { ...v.apercu, lignes } };
      }
      // Même transaction pure que la pose lorsque des profils doivent être reconstruits.
      if (p?.murs?.length) {
        const a = apercuReconstruction(poserToiture(ctx.modele, c, p, niveau, k), info, libre, p.murs);
        return { ...v, options: options(etat), references: [...c], toiture: a.masses, apercu: { ...v.apercu, lignes, faces: a.faces, trous: a.trous } };
      }
      const a = p ? apercuToiture(c, p, niveau, k) : null;
      return {
        ...v, options: options(etat), references: [...c],
        toiture: a?.ok ? { ...info, pret: libre, altitudeEgout: a.altitudeEgout, altitudeFaitage: a.altitudeFaitage } : { ...info, refus: a && !a.ok ? a.erreur : "parametres" },
        apercu: { ...v.apercu, lignes, faces: a?.ok ? a.faces : [] },
      };
    }
    const pts = etat.inference && etat.points.length ? [...etat.points, etat.inference.point] : [...etat.points];
    const lignes = pts.length >= 2 ? [[...pts, ...(pts.length >= 3 ? [pts[0]!] : [])]] : [];
    return { ...v, toiture: info, options: options(etat), references: etat.points, apercu: { ...v.apercu, lignes, faces: pts.length >= 3 ? [pts] : [] } };
  },
};

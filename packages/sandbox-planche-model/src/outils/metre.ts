/**
 * Outil Mètre (cahier-planche §4.27, relevé mesure-camera-panneaux §1.1) — machine pure.
 *
 * Modes (Ctrl, cycle Lignes de guide → Points de guide → Mesure) : en mode Lignes, partir d'une ARÊTE (clic sur
 * l'arête ou son milieu) puis un clic ou une distance crée une ligne de guide INFINIE parallèle à l'arête ; partir
 * d'un point puis cliquer dans le vide crée un guide FINI ; cliquer un point existant (extrémité, milieu, centre,
 * intersection, origine) mesure seulement (aucun guide, obs) et ouvre le redimensionnement : une distance saisie
 * alors redimensionne LA PLANCHE (jamais le bâtiment ni la parcelle), après confirmation (Entrée). En mode Points,
 * le clic d'arrivée pose un point de guide ; en mode Mesure rien n'est créé. Avant tout clic, le survol d'une
 * face affiche son aire (« Aire · 10,8 m² »). Flèches = verrous d'axe (bascules), Maj maintenue = verrou de
 * l'inférence courante, Échap annule. Un lecteur (`ctx.lecture`) mesure sans rien créer (CA-MET-4).
 */
import { type Id, type Modele, modifierAnnotations as modifierGuides, redimensionner } from "../geometrie-libre.js";
import { type Inference, type Verrou, etatOutil, geometrieVisible, inferer } from "../inference.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { repeterGuide } from "../saisie-projet.js";
import { type Vec3, add, cross, dist, dot, len, normalize, scale, sub } from "../vecteur.js";
import { contexteSaisie, formaterLongueur, formaterNombre, mesures, messageErreur, prefixe, axesDeSaisie } from "./commun-formes.js";
import { type VerrouFleche, axeDeToucheFleche, consigneDe, libelleMesuresDe, reference, vueModif } from "./commun-modif.js";
import { REPERE_MODELE } from "./axes.js";
import { type AxesMesure, type HorsTout, AXES_MESURE, dessinHorsTout, horsTout, lireAxesMesure } from "./mesure-survol.js";
import { cibleDans, viser } from "./selection.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";

export const ID_METRE = "metre";
export type ModeMetre = "lignes" | "points" | "mesure";
const MODES: readonly ModeMetre[] = ["lignes", "points", "mesure"];
const POINTS_ACCROCHES = new Set(["extremite", "milieu", "intersection", "centre", "origine"]);

/**
 * (F10, lot 1) Mesure survolée en mode Mesure : dimensions hors-tout d'un groupe ou d'un composant (boîte dans les axes
 * du modèle ou de l'objet) ou longueur d'une arête. Rien n'est créé.
 */
export type MesureSurvolee =
  | { readonly genre: "objet"; readonly occurrence: Id; readonly hors: HorsTout; readonly direction: Vec3 }
  | { readonly genre: "arete"; readonly a: Vec3; readonly b: Vec3 };

export interface EtatMetre {
  readonly mode: ModeMetre;
  /** 1 : rien ; 2 : départ posé ; 3 : mesure point à point faite (redimensionnement possible). */
  readonly etape: 1 | 2 | 3;
  readonly depart: Vec3 | null;
  /** Direction de l'arête de départ (guide infini parallèle), null si le départ est un point. */
  readonly directionArete: Vec3 | null;
  readonly inference: Inference | null;
  readonly fleche: VerrouFleche | null;
  readonly verrouMaj: Verrou | null;
  readonly areteReference: { readonly a: Vec3; readonly b: Vec3 } | null;
  /** Aire de la face survolée à l'étape 1 (m²). */
  readonly aire: number | null;
  /** Mesure point à point (étape 3). */
  readonly mesure: { readonly a: Vec3; readonly b: Vec3 } | null;
  /** Redimensionnement proposé, en attente de confirmation (Entrée) ; Échap annule. */
  readonly confirmation: { readonly facteur: number; readonly de: number; readonly a: number } | null;
  readonly texte: string | null;
  readonly erreur: string | null;
  /** (Cas 2, lot 2, n° 87) Dernier guide créé et son pas depuis le départ : « x5 » le répète, « /5 » divise le pas. */
  readonly dernierGuide?: { readonly id: Id; readonly pas: Vec3 } | null;
  /** (Cas 2, lot 2, n° 27) Dernière mesure faite (guide créé ou mesure seule), décomposée par le panneau Mètre · Mesure. */
  readonly derniere?: { readonly a: Vec3; readonly b: Vec3 } | null;
  /** (F10, lot 1) Mesure sous le curseur (mode Mesure, étape 1). */
  readonly survolee?: MesureSurvolee | null;
  /** (F10, lot 1) Mesure figée par un clic : reste affichée jusqu'au clic suivant ou à Échap. */
  readonly figee?: MesureSurvolee | null;
  /** (F10, lot 1) Axes de la boîte hors-tout : modèle (défaut) ou objet ; option de la vue, mémorisée par l'interface. */
  readonly axes?: AxesMesure;
}

const initial = (): EtatMetre => ({
  mode: "lignes",
  etape: 1,
  depart: null,
  directionArete: null,
  inference: null,
  fleche: null,
  verrouMaj: null,
  areteReference: null,
  aire: null,
  mesure: null,
  confirmation: null,
  texte: null,
  erreur: null,
});

const repos = (e: EtatMetre): EtatMetre => ({ ...e, etape: 1, depart: null, directionArete: null, mesure: null, confirmation: null, verrouMaj: null, inference: null });

function verrouCourant(e: EtatMetre): Verrou | undefined {
  return e.verrouMaj ?? e.fleche?.verrou ?? undefined;
}

function inferer2(e: EtatMetre, ctx: ContexteOutil, rayon: Rayon, tolerance: number): Inference {
  const v = verrouCourant(e);
  return inferer({
    rayon,
    tolerance,
    geometrie: geometrieVisible(ctx.modele, etatOutil(ctx)),
    ...(e.depart ? { depart: e.depart } : {}),
    ...(v ? { verrou: v } : {}),
    ...(e.areteReference ? { areteReference: e.areteReference } : {}),
    ...axesDeSaisie(ctx),
  });
}

/** Aire (m²) d'une face visible (monde), trous déduits. */
function aireFace(m: Modele, id: Id): number | null {
  const f = geometrieVisible(m).faces.find((x) => x.id === id);
  if (!f) return null;
  const n = normalize(f.normale);
  const aireBoucle = (b: readonly Vec3[]): number => {
    let s = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < b.length; i++) s = add(s, cross(b[i] as Vec3, b[(i + 1) % b.length] as Vec3));
    return Math.abs(dot(s, n)) / 2;
  };
  return aireBoucle(f.exterieur) - f.trous.reduce((t, b) => t + aireBoucle(b), 0);
}

/** (F10, lot 1) Mesure survolée en mode Mesure : objet (groupe ou composant) sous le curseur, sinon arête ; null sinon. */
export function mesureSurvolee(ctx: ContexteOutil, rayon: Rayon, tolerance: number, axes: AxesMesure): MesureSurvolee | null {
  const el = viser(ctx.modele, rayon, tolerance, undefined, ctx.etatTravaux, ctx.etage, ctx.camera);
  if (!el) return null;
  const c = cibleDans(el, ctx.dans, ctx.chemin);
  if (!c) return null;
  if (c.genre === "occurrence") {
    const k = el.chemin.indexOf(c.id);
    const hors = k >= 0 ? horsTout(ctx.modele, el.chemin.slice(0, k + 1), axes) : null;
    return hors ? { genre: "objet", occurrence: c.id, hors, direction: normalize(rayon.direction) } : null;
  }
  if (el.genre === "arete") return { genre: "arete", a: el.a, b: el.b };
  return null;
}

/** Texte du champ Mesures pour une mesure survolée : « 1,20 × 0,60 × 0,75 m » ou « 0,72 m ». */
export function texteMesureSurvolee(s: MesureSurvolee, sep: "." | ","): string {
  if (s.genre === "arete") return formaterLongueur(dist(s.a, s.b), sep);
  return `${s.hors.dimensions.map((d) => formaterNombre(d, 2, sep)).join(" × ")} m`;
}

/** Couleurs de l'aperçu : bleu pour la boîte hors-tout, rouge pour l'arête (maquettes F10 lot 1). */
export const TEINTE_HORS_TOUT = "#2563eb";
export const TEINTE_ARETE_MESUREE = "#e0262b";

/** Direction de l'arête visée par une inférence « sur l'arête » ou « milieu ». */
function directionAreteDe(i: Inference, ctx: ContexteOutil): Vec3 | null {
  if (i.entite === undefined || (i.type !== "sur-arete" && i.type !== "milieu")) return null;
  const a = geometrieVisible(ctx.modele, etatOutil(ctx)).aretes.find((x) => x.id === i.entite);
  return a ? normalize(sub(a.b, a.a)) : null;
}

export function formaterAire(v: number, sep: "." | ","): string {
  return `${formaterNombre(v, v >= 10 ? 1 : 2, sep)} m²`;
}

/** Création du guide au point d'arrivée selon le mode et le départ ; null = mesure seule. */
function creer(e: EtatMetre, ctx: ContexteOutil, arrivee: Vec3, accroche: boolean): Transition<EtatMetre> {
  const depart = e.depart as Vec3;
  if (ctx.lecture || e.mode === "mesure" || dist(arrivee, depart) < 1e-9) {
    return { etat: { ...e, etape: 3, mesure: { a: depart, b: arrivee }, derniere: { a: depart, b: arrivee }, texte: null, erreur: null, confirmation: null } };
  }
  const direction = e.directionArete;
  const m = ctx.modele;
  try {
    const resultat = (() => {
      if (e.mode === "points") {
        return modifierGuides(m, (a, id) => {
          const g = id("g");
          a.guides[g] = { id: g, genre: "point", origine: arrivee };
          return g;
        });
      }
      if (direction) {
        return modifierGuides(m, (a, id) => {
          const g = id("g");
          a.guides[g] = { id: g, genre: "ligne", origine: arrivee, direction };
          return g;
        });
      }
      if (accroche) return null;
      return modifierGuides(m, (a, id) => {
        const g = id("g");
        a.guides[g] = { id: g, genre: "segment", origine: depart, fin: arrivee };
        return g;
      });
    })();
    if (!resultat) return { etat: { ...e, etape: 3, mesure: { a: depart, b: arrivee }, derniere: { a: depart, b: arrivee }, texte: null, erreur: null, confirmation: null } };
    const guide = (resultat as { extra?: unknown }).extra;
    const dernierGuide = typeof guide === "string" ? { id: guide, pas: sub(arrivee, depart) } : null;
    return { etat: { ...repos(e), texte: e.texte, erreur: null, dernierGuide, derniere: { a: depart, b: arrivee } }, modele: resultat.modele, selection: ctx.selection, operation: e.mode === "points" ? "Point de guide" : "Ligne de guide" };
  } catch (err) {
    return { etat: { ...repos(e), erreur: messageErreur(err) } };
  }
}

/** Point d'arrivée pour une distance saisie : depuis le départ, dans la direction du curseur (ou de l'axe verrouillé). */
function arriveeSaisie(e: EtatMetre, ctx: ContexteOutil, valeur: number): Vec3 | null {
  const depart = e.depart as Vec3;
  const v = verrouCourant(e);
  let d: Vec3 | null = null;
  // Verrou d'axe résolu dans le repère de saisie (Axes, R5), comme l'inférence et les saisies « [x;y;z] ».
  const R = ctx.repere ?? REPERE_MODELE;
  if (v?.genre === "axe") d = v.axe === "x" ? R.x : v.axe === "y" ? R.y : R.z;
  else if (v?.genre === "direction") d = v.direction;
  else if (e.inference) d = sub(e.inference.point, depart);
  if (!d || len(d) < 1e-12) return null;
  const u = normalize(d);
  if (e.inference && !v) {
    // Le signe suit le curseur : une valeur négative va à l'opposé.
    return add(depart, scale(u, valeur));
  }
  if (e.inference && v) {
    const s = dot(sub(e.inference.point, depart), u) < 0 ? -1 : 1;
    return add(depart, scale(u, s * valeur));
  }
  return add(depart, scale(u, valeur));
}

export const machineMetre: MachineOutil<EtatMetre> = {
  id: ID_METRE,
  initial,

  traiter(etat, ev, ctx): Transition<EtatMetre> {
    switch (ev.genre) {
      case "survol": {
        const i = inferer2(etat, ctx, ev.rayon, ev.tolerance);
        const survolee = etat.etape === 1 && etat.mode === "mesure" ? mesureSurvolee(ctx, ev.rayon, ev.tolerance, etat.axes ?? "modele") : null;
        const aire = etat.etape === 1 && !survolee && i.type === "sur-face" && i.entite !== undefined ? aireFace(ctx.modele, i.entite) : null;
        return { etat: { ...etat, inference: i, aire, survolee, areteReference: reference(etat.areteReference, i, ctx), erreur: null } };
      }
      case "clic": {
        const i = inferer2(etat, ctx, ev.rayon, ev.tolerance);
        if (etat.etape === 2 && etat.depart) {
          return creer({ ...etat, inference: i }, ctx, i.point, POINTS_ACCROCHES.has(i.type));
        }
        // (F10, lot 1) Mode Mesure, au repos : un clic sur un objet ou une arête (pas sur un point accroché) fige la mesure.
        if (etat.etape === 1 && etat.mode === "mesure" && !POINTS_ACCROCHES.has(i.type)) {
          const s = mesureSurvolee(ctx, ev.rayon, ev.tolerance, etat.axes ?? "modele");
          if (s) return { etat: { ...etat, inference: i, survolee: s, figee: s, erreur: null } };
        }
        // Étape 1 (ou 3 : nouvelle mesure) : départ.
        const directionArete = directionAreteDe(i, ctx);
        return { etat: { ...etat, etape: 2, depart: i.point, directionArete, inference: i, mesure: null, confirmation: null, aire: null, survolee: null, figee: null, texte: null, erreur: null } };
      }
      case "saisie": {
        if (etat.confirmation && ev.texte.trim() === "") {
          // Entrée seule : confirmation du redimensionnement.
          try {
            const r = redimensionner(ctx.modele, etat.confirmation.facteur);
            return { etat: { ...repos(etat), texte: null, erreur: null }, modele: r.modele, selection: [], operation: "Redimensionner la Planche" };
          } catch (err) {
            return { etat: { ...repos(etat), erreur: messageErreur(err) } };
          }
        }
        // (Cas 2, lot 2, n° 87) Après un guide : « x5 » / « 5x » le répète cinq fois au même pas, « /5 » divise le pas.
        if (etat.etape !== 2 && etat.dernierGuide && !ctx.lecture) {
          const r = analyserSaisie(ev.texte, contexteSaisie("distance-reseau", ctx));
          if (r.genre === "reseau") {
            try {
              const g = etat.dernierGuide;
              const res = repeterGuide(ctx.modele, g.id, g.pas, r.mode === "copies" ? { copies: r.nombre } : { divisions: r.nombre });
              return { etat: { ...etat, texte: null, erreur: null, dernierGuide: null }, modele: res.modele, selection: ctx.selection, operation: "Guide en réseau" };
            } catch (err) {
              return { etat: { ...etat, texte: ev.texte, erreur: messageErreur(err) } };
            }
          }
        }
        const res = analyserSaisie(ev.texte, contexteSaisie("longueur", ctx));
        if (res.genre === "erreur") return { etat: { ...etat, texte: ev.texte, erreur: res.message } };
        if (res.genre !== "longueur") return { etat: { ...etat, texte: ev.texte, erreur: `Saisie « ${ev.texte} » non reconnue.` } };
        if (etat.etape === 2 && etat.depart) {
          const p = arriveeSaisie(etat, ctx, res.valeur);
          if (!p) return { etat: { ...etat, texte: ev.texte, erreur: "Orientez le curseur (ou verrouillez un axe avec une flèche) pour donner la direction." } };
          return creer({ ...etat, texte: ev.texte }, ctx, p, false);
        }
        if (etat.etape === 3 && etat.mesure) {
          const de = dist(etat.mesure.a, etat.mesure.b);
          if (de < 1e-9) return { etat: { ...etat, texte: ev.texte, erreur: "La mesure est nulle : impossible de redimensionner." } };
          if (ctx.lecture) return { etat: { ...etat, texte: ev.texte, erreur: "Lecture seule : la Planche ne peut pas être redimensionnée." } };
          return { etat: { ...etat, texte: ev.texte, erreur: null, confirmation: { facteur: res.valeur / de, de, a: res.valeur } } };
        }
        return { etat: { ...etat, texte: ev.texte, erreur: "Cliquez d'abord le point de départ de la mesure." } };
      }
      case "touche": {
        const t = ev.touche;
        if (t === "Maj") {
          if (ev.etat === "relachee") return { etat: { ...etat, verrouMaj: null } };
          if (etat.etape === 2 && etat.inference && !etat.verrouMaj) return { etat: { ...etat, verrouMaj: { genre: "inference", inference: etat.inference } } };
          return { etat };
        }
        if (ev.etat !== "enfoncee") return { etat };
        if (t === "Ctrl") {
          const mode = MODES[(MODES.indexOf(etat.mode) + 1) % MODES.length] as ModeMetre;
          return { etat: { ...etat, mode, survolee: null, figee: null, erreur: null } };
        }
        if (t === "Entree" && etat.confirmation) return machineMetre.traiter(etat, { genre: "saisie", texte: "" }, ctx);
        const axe = axeDeToucheFleche(t);
        if (axe) {
          if (etat.fleche?.touche === t) return { etat: { ...etat, fleche: null } };
          return { etat: { ...etat, fleche: { touche: t, verrou: { genre: "axe", axe } } } };
        }
        if (t === "FlecheBas") {
          if (etat.fleche?.touche === t) return { etat: { ...etat, fleche: null } };
          const ref = etat.areteReference;
          if (!ref) return { etat: { ...etat, erreur: "Survolez d'abord une arête de référence pour la flèche ↓." } };
          return { etat: { ...etat, fleche: { touche: t, verrou: { genre: "direction", direction: normalize(sub(ref.b, ref.a)), type: "parallele" } } } };
        }
        return { etat };
      }
      case "echap":
        return { etat: { ...repos(etat), survolee: null, figee: null, texte: null, erreur: null } };
      case "appui":
      case "glisser":
      case "relache":
        return { etat };
    }
  },

  configurer(etat, option, valeur): Transition<EtatMetre> {
    if (option !== "axes") return { etat };
    const axes = lireAxesMesure(valeur);
    // La mesure figée est recalculée par le survol suivant ; on l'efface pour ne pas montrer une boîte d'autres axes.
    return { etat: { ...etat, axes, survolee: null, figee: null } };
  },

  vue(etat, ctx): VueOutil {
    const sep = ctx.separateurDecimal;
    const indiceRepos = etat.mode === "lignes" ? 0 : etat.mode === "points" ? 1 : 2;
    let consigne: string;
    let m: VueOutil["mesures"];
    if (etat.confirmation) {
      consigne = `Redimensionner la Planche : ${formaterLongueur(etat.confirmation.de, sep)} → ${formaterLongueur(etat.confirmation.a, sep)} (× ${formaterNombre(etat.confirmation.facteur, 3, sep)}). Entrée = confirmer, Échap = annuler.`;
      m = mesures(libelleMesuresDe(ID_METRE, 4), etat.texte ?? "", contexteSaisie("longueur", ctx));
    } else if (etat.etape === 1) {
      consigne =
        consigneDe(ID_METRE, indiceRepos) +
        (etat.dernierGuide && !ctx.lecture ? " Tapez « 5x » pour répéter le guide, « /5 » pour diviser." : "") +
        (etat.mode === "mesure" ? " Survolez un objet pour ses dimensions hors-tout, une arête pour sa longueur ; un clic garde la mesure, Échap l'efface." : "");
      const s = etat.survolee ?? etat.figee ?? null;
      m = s
        ? mesures(s.genre === "objet" ? "Hors-tout" : "Longueur", texteMesureSurvolee(s, sep), contexteSaisie("aucune", ctx))
        : etat.aire !== null
          ? mesures("Aire", formaterAire(etat.aire, sep), contexteSaisie("aucune", ctx))
          : mesures("Mesures", etat.texte ?? "", contexteSaisie("aucune", ctx));
    } else if (etat.etape === 2) {
      consigne = consigneDe(ID_METRE, 3);
      const d = etat.inference && etat.depart ? dist(etat.inference.point, etat.depart) : 0;
      m = mesures(libelleMesuresDe(ID_METRE, 3), etat.texte ?? `${prefixe(etat.inference)}${formaterLongueur(d, sep)}`, contexteSaisie("longueur", ctx));
    } else {
      consigne = consigneDe(ID_METRE, 4);
      const d = etat.mesure ? dist(etat.mesure.a, etat.mesure.b) : 0;
      m = mesures(libelleMesuresDe(ID_METRE, 4), etat.texte ?? formaterLongueur(d, sep), contexteSaisie("longueur", ctx));
    }
    const lignes: Vec3[][] = [];
    const etiquettes: { point: Vec3; texte: string }[] = [];
    if (etat.etape === 2 && etat.depart && etat.inference) {
      lignes.push([etat.depart, etat.inference.point]);
      etiquettes.push({ point: etat.inference.point, texte: formaterLongueur(dist(etat.inference.point, etat.depart), sep) });
      if (etat.directionArete && etat.mode === "lignes") {
        const L = 50;
        lignes.push([sub(etat.inference.point, scale(etat.directionArete, L)), add(etat.inference.point, scale(etat.directionArete, L))]);
      }
    }
    if (etat.etape === 3 && etat.mesure) {
      lignes.push([etat.mesure.a, etat.mesure.b]);
      etiquettes.push({ point: etat.mesure.b, texte: formaterLongueur(dist(etat.mesure.a, etat.mesure.b), sep) });
    }
    const metre = { derniere: etat.mesure ?? etat.derniere ?? null, guide: etat.dernierGuide ?? null };
    // (F10, lot 1) Mesure survolée et mesure figée : boîte hors-tout en bleu (arêtes cachées en tirets), arête en rouge.
    const pointilles: Vec3[][] = [];
    let teinte: string | undefined;
    if (etat.etape === 1 && etat.mode === "mesure") {
      const meme = (x: MesureSurvolee, y: MesureSurvolee) => (x.genre === "objet" && y.genre === "objet" ? x.occurrence === y.occurrence : x.genre === "arete" && y.genre === "arete" && dist(x.a, y.a) + dist(x.b, y.b) < 1e-9);
      const montrees = [etat.figee, etat.survolee].filter((x, k, t): x is MesureSurvolee => !!x && (k === 0 || !t[0] || !meme(x, t[0])));
      for (const s of montrees) {
        if (s.genre === "objet") {
          const d = dessinHorsTout(s.hors, s.direction);
          for (const [a, b] of d.vues) lignes.push([a, b]);
          for (const [a, b] of d.cachees) pointilles.push([a, b]);
          for (const e of d.etiquettes) etiquettes.push({ point: e.point, texte: formaterLongueur(s.hors.dimensions[e.axe], sep) });
          teinte = TEINTE_HORS_TOUT;
        } else {
          lignes.push([s.a, s.b]);
          etiquettes.push({ point: scale(add(s.a, s.b), 0.5), texte: formaterLongueur(dist(s.a, s.b), sep) });
          teinte ??= TEINTE_ARETE_MESUREE;
        }
      }
    }
    const apercu = { lignes, faces: [], etiquettes, ...(pointilles.length > 0 ? { pointilles } : {}), ...(teinte ? { teinte } : {}) } as VueOutil["apercu"];
    const options = etat.mode === "mesure" ? [{ id: "axes", valeur: etat.axes ?? "modele", valeurs: AXES_MESURE.map((a) => ({ id: a, disponible: true })) }] : undefined;
    return { ...vueModif({ consigne, mesures: m, inference: etat.inference, apercu, ctx, erreur: etat.erreur }), metre, ...(options ? { options } : {}) };
  },
};


/**
 * Outil « Lire la pente » (famille F02 Modification, lot 1a, D1-F2-012 ; maquette `f02-lot1a-pente.png` validée par
 * Roch le 29 novembre 2026, point 23) — machine pure, en lecture seule.
 *
 * Au survol d'une face ou d'une arête, une bulle donne la pente en pourcentage et en degrés, et une flèche dessine le
 * sens de la descente ; une face gauche (facettes reliées par des arêtes adoucies) donne la plage de ses pentes. Un clic
 * épingle la lecture (un clic dans le vide la relâche) ; Échap relâche l'épingle, puis quitte l'outil. Rien n'est modifié.
 */
import { type Id } from "../geometrie-libre.js";
import { type LecturePente, dixieme, genreLecture, lirePente } from "../modification-f02.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "../vecteur.js";
import { axeTournant, definitionsFaceCamera, objetFaceCamera, surAxeTournant } from "../face-camera.js";
import { APERCU_VIDE } from "./commun-formes.js";
import type { ContexteOutil, MachineOutil, Rayon, Transition, VueOutil } from "./machine.js";
import { type ElementScene, rayonFace, scene, viser } from "./selection.js";

export const ID_LIRE_PENTE = "lire-pente";

export interface EtatLirePente {
  readonly survol: LecturePente | null;
  readonly epingle: LecturePente | null;
}

const initial = (): EtatLirePente => ({ survol: null, epingle: null });

/** Point de l'arête [a, b] le plus proche du rayon. */
function pointSurArete(r: Rayon, a: Vec3, b: Vec3): Vec3 {
  const d = sub(b, a);
  const V = normalize(r.direction);
  const w = sub(a, r.origine);
  const aa = dot(d, d);
  const bb = dot(d, V);
  const dd = dot(d, w);
  const ee = dot(V, w);
  const den = aa - bb * bb;
  const s = den < 1e-12 || aa < 1e-12 ? 0.5 : Math.min(1, Math.max(0, (bb * ee - dd) / den));
  return add(a, scale(d, s));
}

/** Lecture de l'élément visé par le rayon, ou `null` dans le vide. */
export function lectureVisee(ctx: ContexteOutil, rayon: Rayon, tolerance: number): LecturePente | null {
  const el = viser(ctx.modele, rayon, tolerance, undefined, ctx.etatTravaux, ctx.etage, ctx.camera);
  if (!el) return null;
  // Un objet tourné vers la caméra : la pente ne dépend pas de la vue, le point épinglé non plus.
  const objet = ctx.camera && definitionsFaceCamera(ctx.modele).size ? objetFaceCamera(ctx.modele, el.chemin, ctx.camera.ouvert) : null;
  const axe = objet && axeTournant(ctx.modele, objet.definition, objet);
  const place = (p: Vec3): Vec3 => (axe ? surAxeTournant(axe, p) : p);
  if (el.genre === "arete") return lirePente(ctx.modele, el, place(pointSurArete(rayon, el.a, el.b)));
  const t = rayonFace(rayon, el);
  const point = t === null ? (el.exterieur[0] as Vec3) : add(rayon.origine, scale(normalize(rayon.direction), t));
  const cle = el.chemin.join("/");
  const normales = new Map<Id, Vec3>();
  for (const x of scene(ctx.modele, ctx.etatTravaux)) {
    if (x.genre === "face" && x.chemin.join("/") === cle) normales.set(x.id, (x as Extract<ElementScene, { genre: "face" }>).normale);
  }
  return lirePente(ctx.modele, el, place(point), (id) => normales.get(id) ?? null);
}

/** Libellé du genre lu, tel qu'affiché dans la bulle et la consigne. */
export const LIBELLES_GENRE: Readonly<Record<ReturnType<typeof genreLecture>, string>> = {
  "face-plane": "face plane",
  "face-gauche": "face gauche",
  "face-verticale": "face verticale",
  arete: "arête",
};

/** Texte de la bulle : « Pente 70,0 % · 35,0° · face plane ». */
export function texteBulle(l: LecturePente, sep: "." | ","): string {
  const genre = LIBELLES_GENRE[genreLecture(l)];
  if (l.gauche) return `Pente ${dixieme(l.gauche.min, sep)} % à ${dixieme(l.gauche.max, sep)} % · ${genre}`;
  if (l.pente === null) return `Pente — · ${dixieme(90, sep)}° · ${genre}`;
  return `Pente ${dixieme(l.pente, sep)} % · ${dixieme(l.angle, sep)}° · ${genre}`;
}

export const CONSIGNE_LIRE_PENTE = "Survolez une face ou une arête ; clic : épingler ; Échap : quitter.";

/** Consigne de la barre d'état : « Lire la pente : face plane, 70,0 % (35,0°). Survolez… ». */
export function consigneLecture(l: LecturePente | null, sep: "." | ","): string {
  if (!l) return `Lire la pente : ${CONSIGNE_LIRE_PENTE.charAt(0).toLowerCase()}${CONSIGNE_LIRE_PENTE.slice(1)}`;
  const genre = LIBELLES_GENRE[genreLecture(l)];
  const valeur = l.gauche
    ? `de ${dixieme(l.gauche.min, sep)} % à ${dixieme(l.gauche.max, sep)} %`
    : l.pente === null
      ? `${dixieme(90, sep)}° (verticale)`
      : `${dixieme(l.pente, sep)} % (${dixieme(l.angle, sep)}°)`;
  return `Lire la pente : ${genre}, ${valeur}. ${CONSIGNE_LIRE_PENTE}`;
}

/** Flèche du sens de la descente : tige et deux traits de pointe, longueur proportionnée à l'élément. */
function fleche(l: LecturePente): Vec3[][] {
  if (!l.descente) return [];
  const longueur = Math.min(2, Math.max(0.3, l.taille * 0.35));
  const bout = add(l.point, scale(l.descente, longueur));
  const lat0 = cross(l.descente, v3(0, 0, 1));
  const lat = len(lat0) < 1e-9 ? cross(l.descente, v3(1, 0, 0)) : lat0;
  const n = normalize(lat);
  const recul = scale(l.descente, -longueur * 0.2);
  return [
    [l.point, bout],
    [bout, add(add(bout, recul), scale(n, longueur * 0.12))],
    [bout, add(add(bout, recul), scale(n, -longueur * 0.12))],
  ];
}

export const machineLirePente: MachineOutil<EtatLirePente> = {
  id: ID_LIRE_PENTE,
  initial,
  traiter(etat, ev, ctx): Transition<EtatLirePente> {
    switch (ev.genre) {
      case "survol":
        return { etat: { ...etat, survol: lectureVisee(ctx, ev.rayon, ev.tolerance) } };
      case "clic": {
        const l = lectureVisee(ctx, ev.rayon, ev.tolerance);
        return { etat: { survol: l, epingle: l } };
      }
      case "echap":
        if (etat.epingle) return { etat: { ...etat, epingle: null } };
        return { etat: initial(), outilPrecedent: true };
      default:
        return { etat };
    }
  },
  vue(etat, ctx): VueOutil {
    const l = etat.epingle ?? etat.survol;
    const sep = ctx.separateurDecimal;
    const lignes = l ? fleche(l) : [];
    const etiquettes = l
      ? [
          { point: l.point, texte: texteBulle(l, sep) },
          ...(lignes[0] ? [{ point: lignes[0][1] as Vec3, texte: "sens de la descente" }] : []),
        ]
      : [];
    const ids = l ? [l.id] : [];
    return {
      consigne: consigneLecture(l, sep),
      mesures: null,
      inference: null,
      apercu: { ...APERCU_VIDE, lignes, ...(etiquettes.length ? { etiquettes } : {}) },
      selection: ctx.selection,
      survol: ids,
      erreur: null,
      pente: l ? { genre: genreLecture(l), pente: l.pente, angle: l.angle, gauche: l.gauche, epinglee: etat.epingle !== null } : null,
    };
  },
};

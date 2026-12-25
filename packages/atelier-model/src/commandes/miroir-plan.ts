/**
 * Miroir par un plan horizontal ou incliné (X-071). Le miroir par un plan vertical reste celui de deux points
 * (`transformer.miroir`). Chaque objet garde sa classe, son niveau et ses dimensions : seules sa position et son
 * orientation changent. Un objet dont l'image exacte ne s'écrit pas dans sa classe est refusé avec sa raison ; il
 * n'est jamais approché ni converti.
 *
 * `transformer.miroirPlan` { plan, copie } : `plan` = { type: "horizontal", altitude } ou
 * { type: "points", points: [3 points { x, y, z }] }, altitudes en mètres dans le projet ; `copie` garde l'original.
 */
import { BORNE_COORDONNEE } from "../bornes.js";
import { etendueDalle } from "../dalles.js";
import { cross3, empriseXY, norme3, repereElement, sub3, unit3, type V3 } from "../geometrie-3d.js";
import type { ModeleAtelier, OccurrenceQuelconque, Point3Reseau } from "../modele.js";
import { contourBois } from "../ontologies/timber/sections.js";
import { contourSection, trousSection } from "../ontologies/structure/sections.js";
import { formeLibre } from "../solides-forme.js";
import { pt, TOLERANCE_REDUCTEUR } from "../unites.js";
import { effetsVides, ErreurCommande, lire, type ContexteCommande, type ResultatCommande } from "./base.js";
import { posesDe } from "./poses.js";
import { cibles, copier } from "./transformer.js";
import { validerParams } from "./validation.js";

export type PlanMiroir = { type: "horizontal"; altitude: number } | { type: "points"; points: [V3, V3, V3] };

/** Plan prêt au calcul : un point, la normale unitaire, et s'il est horizontal. Altitudes dans le projet. */
export interface PlanSymetrie { point: V3; normale: V3; horizontal: boolean }

const r9 = (v: number) => Math.round(v * 1e9) / 1e9;
const m = (value: number) => ({ value: r9(value), unit: "m" as const });

/** Plan de symétrie, ou la raison pour laquelle la saisie n'en définit pas un. */
export function planDeSymetrie(plan: PlanMiroir): PlanSymetrie | { refus: string } {
  const valeurs = plan.type === "horizontal" ? [plan.altitude] : plan.points.flat();
  if (valeurs.some((v) => !Number.isFinite(v))) return { refus: "Le plan n'est pas entièrement renseigné." };
  if (valeurs.some((v) => Math.abs(v) > BORNE_COORDONNEE)) return { refus: `Le plan est hors borne : ${BORNE_COORDONNEE} m au plus depuis l'origine du projet.` };
  if (plan.type === "horizontal") return { point: [0, 0, plan.altitude], normale: [0, 0, 1], horizontal: true };
  const [a, b, c] = plan.points;
  const ab = sub3(b, a), ac = sub3(c, a);
  const n = cross3(ab, ac);
  // Hauteur du triangle sur son plus grand côté : trois points presque alignés ne donnent pas un plan sûr.
  const cote = Math.max(norme3(ab), norme3(ac), norme3(sub3(c, b)));
  if (cote <= TOLERANCE_REDUCTEUR || norme3(n) / cote <= TOLERANCE_REDUCTEUR) return { refus: "Les trois points sont alignés : ils ne définissent pas un plan." };
  const normale = unit3(n);
  if (Math.abs(normale[2]) < 1e-6) return { refus: "Ce plan est vertical : utiliser l'outil Miroir, en deux points dans le plan." };
  if (Math.hypot(normale[0], normale[1]) < 1e-9) return { point: a, normale: [0, 0, 1], horizontal: true };
  return { point: a, normale, horizontal: false };
}

const RAISONS: Partial<Record<OccurrenceQuelconque["classe"], string>> = {
  mur: "Un mur reste debout sur son niveau.",
  poteau: "Un poteau reste debout sur son niveau.",
  porte: "Une ouverture suit son mur.",
  fenetre: "Une ouverture suit son mur.",
  ouverture: "Une ouverture suit son mur.",
  escalier: "Un escalier monte de son niveau vers le suivant.",
  rampe: "Une rampe monte de son départ vers son arrivée.",
  echelle: "Une échelle reste debout sur sa base.",
  "mur-rideau": "Un mur-rideau reste debout sur son niveau.",
  "garde-corps": "Un garde-corps reste debout sur sa base.",
  coque: "Une coque se courbe toujours vers le haut.",
  terrain: "Un terrain garde ses altitudes relevées.",
  "nuage-de-points": "Un relevé garde ses altitudes.",
  "solide-exact": "Un solide exact ne se retourne pas ici.",
};
const SANS_HAUTEUR = "Cet objet n'a pas de position en hauteur à symétriser.";
const SEULEMENT_HORIZONTAL = "Cet objet ne suit qu'un plan horizontal.";

type Image = { objet: OccurrenceQuelconque } | { refus: string };

/** Section invariante par le retournement d'un de ses axes (contour comparé point à point, au micron). */
function symetrique(anneaux: readonly (readonly (readonly [number, number])[])[], axe: 0 | 1): boolean {
  const pts = anneaux.flat();
  return pts.every((p) => pts.some((q) => Math.abs(q[axe] + p[axe]) < 1e-6 && Math.abs(q[1 - axe]! - p[1 - axe]!) < 1e-6));
}

/** Image d'un objet, dans son niveau ; `refus` si sa classe ne peut pas porter cette image. */
export function imageParPlan(etat: ModeleAtelier, o: OccurrenceQuelconque, plan: PlanSymetrie): Image {
  const z0 = o.niveauId ? (etat.niveaux[o.niveauId]?.elevation ?? 0) : 0;
  const [px, py, pz] = plan.point;
  const [nx, ny, nz] = plan.normale;
  const alt = pz - z0;
  const direction = (v: V3): V3 => {
    if (plan.horizontal) return [v[0], v[1], -v[2]];
    const d = 2 * (v[0] * nx + v[1] * ny + v[2] * nz);
    return [v[0] - d * nx, v[1] - d * ny, v[2] - d * nz];
  };
  const point = (v: V3): V3 => {
    if (plan.horizontal) return [v[0], v[1], 2 * alt - v[2]];
    const r = direction([v[0] - px, v[1] - py, v[2] - alt]);
    return [r[0] + px, r[1] + py, r[2] + alt];
  };
  const point3 = (q: Point3Reseau): Point3Reseau => { const [x, y, z] = point([q.x, q.y, q.z]); return { x: r9(x), y: r9(y), z: r9(z) }; };
  /** Image d'une tranche [bas, haut] : son nouveau bas. */
  const basDe = (haut: number) => 2 * alt - haut;
  const plat = (params: object): Image => (plan.horizontal ? { objet: { ...o, params: { ...o.params, ...params } } as OccurrenceQuelconque } : { refus: SEULEMENT_HORIZONTAL });

  switch (o.classe) {
    case "dalle": {
      if (o.params.pente) return { refus: "La dalle est inclinée : son image monterait à l'envers." };
      if (o.params.retombee) return { refus: "La dalle a une retombée de rive, toujours tournée vers le bas." };
      const { haut } = etendueDalle(o.params);
      const bas = basDe(haut);
      return plat({ decalageBase: m(o.params.sens === "bas" ? bas + o.params.epaisseur.value : bas) });
    }
    case "toiture":
      if (o.params.type !== "plate") return { refus: "Une toiture en pente monte toujours vers son faîtage." };
      return plat({ decalageBase: m(basDe(o.params.decalageBase.value + o.params.epaisseur.value)) });
    case "solide": {
      if (o.params.profilVertical || formeLibre(o.params)) return { refus: "Le solide a un profil ou une pente qui ne se retourne pas." };
      if (!o.params.hauteur) return { refus: "La hauteur du solide n'est pas évaluée." };
      return plat({ decalageBase: m(basDe(o.params.decalageBase.value + o.params.hauteur.value)) });
    }
    case "plafond":
      return plat({ hauteur: m(basDe(o.params.hauteur.value + o.params.epaisseur.value)) });
    case "plaque":
      return plat({ z: r9(basDe(o.params.z + o.params.epaisseur.value)) });
    case "reservation":
      return plat({ z: r9(basDe(o.params.z + o.params.hauteur.value)) });
    case "panneau-clt":
      if (o.params.pose !== "plancher") return { refus: "Un panneau vertical reste debout sur sa base." };
      return plat({ z: r9(basDe(o.params.z + o.params.epaisseur.value)) });
    case "surface-libre":
      // Le sens de chaque face s'inverse avec le miroir : l'extérieur reste l'extérieur.
      return { objet: { ...o, params: { ...o.params, sommets: o.params.sommets.map(point3), faces: o.params.faces.map((f) => [...f].reverse()) } } };
    case "objet-importe": {
      const { positions, indices } = o.params.maillage;
      const pos = new Array<number>(positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        const q = point([positions[i]!, positions[i + 1]!, positions[i + 2]!]);
        pos[i] = r9(q[0]); pos[i + 1] = r9(q[1]); pos[i + 2] = r9(q[2]);
      }
      const idx = [...indices];
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
      const maillage = { positions: pos, indices: idx };
      return { objet: { ...o, params: { ...o.params, maillage, empreinte: plan.horizontal ? o.params.empreinte : empriseXY(maillage).map((q) => pt(q.x, q.y)) } } };
    }
    case "segment-reseau": {
      const sommets = o.params.sommets.map(point3);
      if (o.params.section.forme === "rectangulaire") {
        for (let i = 1; i < sommets.length; i++) {
          const a = o.params.sommets[i - 1]!, b = o.params.sommets[i]!, c = sommets[i - 1]!, d = sommets[i]!;
          const avant = repereElement([a.x, a.y, a.z], [b.x, b.y, b.z]), apres = repereElement([c.x, c.y, c.z], [d.x, d.y, d.z]);
          const n = direction(avant.n);
          if (avant.L > TOLERANCE_REDUCTEUR && Math.abs(Math.abs(n[0] * apres.n[0] + n[1] * apres.n[1] + n[2] * apres.n[2]) - 1) > 1e-9) return { refus: "La gaine rectangulaire tournerait sur elle-même." };
        }
      }
      return { objet: { ...o, params: { ...o.params, sommets } } };
    }
    case "poutre":
    case "element-bois": {
      const { a, b, za, zb } = o.params;
      const debut: V3 = [a.x, a.y, za], fin: V3 = [b.x, b.y, zb];
      const a2 = point(debut), b2 = point(fin);
      const anneaux = o.classe === "poutre" ? [contourSection(o.params.section), ...trousSection(o.params.section)] : [contourBois(o.params.section)];
      const avant = repereElement(debut, fin, o.params.rotation.value);
      const base = repereElement(a2, b2);
      const rn = direction(avant.n);
      const angle = (v: V3) => { const g = (Math.atan2(v[0] * base.w[0] + v[1] * base.w[1] + v[2] * base.w[2], v[0] * base.n[0] + v[1] * base.n[1] + v[2] * base.n[2]) * 180) / Math.PI; return g <= -180 + 1e-9 ? 180 : r9(g); };
      // Une réflexion change la main du repère : la section doit être son propre miroir selon l'un de ses deux axes.
      const possibles = [...(symetrique(anneaux, 0) ? [angle([-rn[0], -rn[1], -rn[2]])] : []), ...(symetrique(anneaux, 1) ? [angle(rn)] : [])];
      if (!possibles.length) return { refus: "Sa section n'a pas d'axe de symétrie : son image serait une autre section." };
      const rotation = possibles.sort((x, y) => Math.abs(x) - Math.abs(y))[0]!;
      return { objet: { ...o, params: { ...o.params, a: pt(r9(a2[0]), r9(a2[1])), b: pt(r9(b2[0]), r9(b2[1])), za: r9(a2[2]), zb: r9(b2[2]), rotation: { value: rotation === 0 ? 0 : rotation, unit: "deg" } } } as OccurrenceQuelconque };
    }
    default:
      return { refus: RAISONS[o.classe] ?? SANS_HAUTEUR };
  }
}

/** Plus grande coordonnée d'une image, en valeur absolue : les altitudes sans unité et les maillages compris. */
function plusLoin(o: OccurrenceQuelconque): number {
  let max = 0;
  const voir = (v: unknown): void => {
    if (typeof v === "number") { if (Math.abs(v) > max) max = Math.abs(v); } else if (Array.isArray(v)) for (const x of v) voir(x);
    else if (v && typeof v === "object") for (const x of Object.values(v)) voir(x);
  };
  const p = o.params as unknown as Record<string, unknown>;
  for (const cle of ["a", "b", "za", "zb", "z", "sommets", "decalageBase"]) voir(p[cle]);
  if (o.classe === "plafond") voir(p["hauteur"]);
  if (o.classe === "objet-importe") voir(o.params.maillage.positions);
  return max;
}

export interface BilanMiroirPlan {
  images: OccurrenceQuelconque[];
  refus: { id: string; raison: string }[];
}

/** Images des objets et raisons des refus, sans rien écrire : l'aperçu et la commande lisent le même calcul. */
export function analyserMiroirPlan(etat: ModeleAtelier, objets: readonly OccurrenceQuelconque[], plan: PlanSymetrie, copie: boolean): BilanMiroirPlan {
  const bilan: BilanMiroirPlan = { images: [], refus: [] };
  const portes = copie ? null : new Set(posesDe(etat).filter((r) => !r.params["aReparer"]).map((r) => r.sourceId));
  for (const o of objets) {
    const image = imageParPlan(etat, o, plan);
    let raison = "refus" in image ? image.refus : null;
    if (!raison && portes?.has(o.id)) raison = "Une contrainte verticale tient son altitude : garder l'original, ou la retirer d'abord.";
    if (!raison && "objet" in image) {
      if (plusLoin(image.objet) > BORNE_COORDONNEE) raison = `Son image serait hors borne : ${BORNE_COORDONNEE} m au plus depuis l'origine du projet.`;
      else {
        // L'image doit rester un objet que le modèle accepte de relire.
        try { validerParams(etat, image.objet.classe, image.objet.params as unknown as Record<string, unknown>); } catch (e) {
          if (!(e instanceof ErreurCommande)) throw e;
          raison = "Son image sortirait des valeurs admises pour cet objet.";
        }
      }
    }
    if (raison) bilan.refus.push({ id: o.id, raison });
    else if ("objet" in image) bilan.images.push(image.objet);
  }
  return bilan;
}

function lirePlan(p: Record<string, unknown>): PlanSymetrie {
  const brut = p["plan"] as Record<string, unknown> | undefined;
  if (!brut || typeof brut !== "object") throw new ErreurCommande("invalide", "plan", "plan de symétrie requis");
  let plan: PlanMiroir;
  if (lire.enumeration(brut, "type", ["horizontal", "points"] as const) === "horizontal") plan = { type: "horizontal", altitude: lire.nombre(brut, "altitude")! };
  else {
    const points = brut["points"];
    if (!Array.isArray(points) || points.length !== 3) throw new ErreurCommande("invalide", "plan.points", "trois points requis");
    plan = { type: "points", points: points.map((q) => [lire.nombre(q as Record<string, unknown>, "x")!, lire.nombre(q as Record<string, unknown>, "y")!, lire.nombre(q as Record<string, unknown>, "z")!]) as [V3, V3, V3] };
  }
  const s = planDeSymetrie(plan);
  if ("refus" in s) throw new ErreurCommande("invalide", "plan", s.refus);
  return s;
}

/** `transformer.miroirPlan` : tous les objets visés suivent, ou la commande est refusée en nommant le premier qui ne peut pas. */
export function miroirPlan(etat: ModeleAtelier, p: Record<string, unknown>, ctx: ContexteCommande, c: string[]): ResultatCommande {
  const selection = [...new Map(cibles(etat, p, c).map((o) => [o.id, o])).values()];
  const plan = lirePlan(p);
  const copie = lire.booleen(p, "copie", false);
  const { images, refus } = analyserMiroirPlan(etat, selection, plan, copie);
  if (refus.length) throw new ErreurCommande("precondition", "cibles", `${refus[0]!.id} : ${refus[0]!.raison}`);
  if (!copie) {
    const effets = effetsVides();
    const objets = { ...etat.objets };
    for (const o of images) {
      objets[o.id] = o;
      effets.modifies.push(o.id);
      if (o.niveauId) effets.niveauxTouches.push(o.niveauId);
    }
    return { etat: { ...etat, objets }, effets };
  }
  // Mêmes règles que toute copie (identifiant, verrou, groupe, fonctions de trous) ; seule la géométrie est l'image.
  const r = copier(etat, selection, { type: "translation", dx: 0, dy: 0 }, ctx);
  const objets = { ...r.etat.objets };
  for (const id of r.effets.crees) {
    const image = imageParPlan(etat, objets[id]!, plan);
    if ("objet" in image) objets[id] = image.objet;
  }
  return { etat: { ...r.etat, objets }, effets: r.effets };
}

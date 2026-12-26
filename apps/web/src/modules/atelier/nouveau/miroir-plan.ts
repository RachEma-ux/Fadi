/** Outil Miroir en 3D (X-071) : de la saisie au plan, puis au bilan. Le panneau et la vue 3D lisent le même calcul. Pur. */
import { analyserMiroirPlan, planDeSymetrie, type BilanMiroirPlan, type Commande, type ModeleAtelier, type OccurrenceQuelconque, type PlanMiroir, type PlanSymetrie } from "@parcours/atelier-model";
import type { SaisieMiroirPlan } from "./etat-ui";
import { lireSaisie } from "./panneaux/modification/modele";

export type LectureMiroir =
  | { plan: null; /** Saisie incomplète : `null` ; saisie faite mais sans plan : la raison. */ refus: string | null }
  | { plan: PlanSymetrie; bilan: BilanMiroirPlan; commande: Commande | null };

/** Plan saisi ; `null` tant qu'il manque l'altitude ou un des trois points. */
export function planSaisi(s: SaisieMiroirPlan): PlanMiroir | null {
  if (s.type === "points") return s.points.length === 3 ? { type: "points", points: s.points.map((q) => [...q]) as Extract<PlanMiroir, { type: "points" }>["points"] } : null;
  const altitude = lireSaisie(s.altitude, 1, true);
  return altitude === null ? null : { type: "horizontal", altitude };
}

function lire(etat: ModeleAtelier, selection: readonly string[], s: SaisieMiroirPlan): LectureMiroir {
  const saisi = planSaisi(s);
  if (!saisi) return { plan: null, refus: s.type === "horizontal" && s.altitude.trim() ? "Altitude non comprise : un nombre de mètres." : null };
  const plan = planDeSymetrie(saisi);
  if ("refus" in plan) return { plan: null, refus: plan.refus };
  const objets = selection.map((id) => etat.objets[id]).filter((o): o is OccurrenceQuelconque => !!o);
  const bilan = analyserMiroirPlan(etat, objets, plan, s.copie);
  return {
    plan, bilan,
    commande: bilan.images.length ? {
      type: "transformer.miroirPlan", cibles: bilan.images.map((o) => o.id),
      params: { copie: s.copie, plan: saisi.type === "horizontal" ? saisi : { type: "points", points: saisi.points.map(([x, y, z]) => ({ x, y, z })) } },
    } : null,
  };
}

let dernier: { cles: readonly unknown[]; lecture: LectureMiroir } | null = null;
/** Même calcul pour le panneau et la vue : la dernière lecture est gardée tant que ni le modèle, ni la sélection, ni la saisie ne changent. */
export function lectureMiroir(etat: ModeleAtelier, selection: readonly string[], s: SaisieMiroirPlan): LectureMiroir {
  const cles = [etat, selection, s];
  if (!dernier || dernier.cles.some((c, i) => c !== cles[i])) dernier = { cles, lecture: lire(etat, selection, s) };
  return dernier.lecture;
}

type V3 = readonly [number, number, number];
const scalaire = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Quatre coins du plan dessiné : le plan est infini, sa partie montrée déborde un peu des points donnés. */
export function coinsDuPlan(plan: PlanSymetrie, points: readonly V3[]): [V3, V3, V3, V3] | null {
  if (!points.length) return null;
  const n = plan.normale;
  // Deux directions du plan : l'horizontale, puis la ligne de plus grande pente ; x et y si le plan est horizontal.
  const pente = Math.hypot(n[0], n[1]);
  const u: V3 = plan.horizontal ? [1, 0, 0] : [-n[1] / pente, n[0] / pente, 0];
  const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const q of points) {
    const d: V3 = [q[0] - plan.point[0], q[1] - plan.point[1], q[2] - plan.point[2]];
    const a = scalaire(d, u), b = scalaire(d, v);
    u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b);
  }
  const marge = Math.max(0.5, 0.2 * Math.max(u1 - u0, v1 - v0));
  const coin = (a: number, b: number): V3 => [0, 1, 2].map((k) => plan.point[k]! + u[k]! * a + v[k]! * b) as unknown as V3;
  return [coin(u0 - marge, v0 - marge), coin(u1 + marge, v0 - marge), coin(u1 + marge, v1 + marge), coin(u0 - marge, v1 + marge)];
}

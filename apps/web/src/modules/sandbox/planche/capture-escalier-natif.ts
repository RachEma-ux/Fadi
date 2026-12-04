import type { EvenementOutil } from "@parcours/sandbox-planche-model";

type PointXY = readonly [number, number];
export type ImplantationEscalier = readonly [number, number, number, number];
export interface EtatCaptureEscalier {
  readonly pied: PointXY | null;
  readonly appui: { readonly x: number; readonly y: number } | null;
  readonly glisse: boolean;
}

export const captureEscalierInitiale: EtatCaptureEscalier = { pied: null, appui: null, glisse: false };

/** Calcul de saisie explicitement temporaire : ne reçoit ni ne modifie un modèle de Planche. */
export function avancerCaptureEscalier(
  etat: EtatCaptureEscalier,
  ev: EvenementOutil,
  solsFinis: readonly [number, number],
): { etat: EtatCaptureEscalier; points?: ImplantationEscalier } {
  if (ev.genre === "appui") return { etat: { ...etat, appui: ev.ecran, glisse: false } };
  if (ev.genre === "glisser") {
    // La vue émet chaque mouvement ; préserver les légers tremblements des clics et touchers (seuil natif : 4 px).
    const { appui } = etat;
    return { etat: !etat.glisse && appui && Math.hypot(ev.ecran.x - appui.x, ev.ecran.y - appui.y) >= 4
      ? { ...etat, glisse: true } : etat };
  }
  if (ev.genre !== "clic" || etat.glisse) return { etat };
  const { origine: o, direction: u } = ev.rayon;
  const z = solsFinis[etat.pied ? 1 : 0];
  const k = Math.abs(u.z) < 1e-9 ? -1 : (z - o.z) / u.z;
  const x = o.x + k * u.x, y = o.y + k * u.y;
  if (k < 0 || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) return { etat };
  if (!etat.pied) return { etat: { ...etat, pied: [x, y], glisse: false } };
  if (Math.hypot(x - etat.pied[0], y - etat.pied[1]) <= 1e-6) return { etat };
  return { etat, points: [etat.pied[0], etat.pied[1], x, y] };
}

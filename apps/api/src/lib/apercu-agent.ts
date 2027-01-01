/**
 * Image de l'aperçu d'une proposition d'agent (A15, manque M3 ; PLA-039) : traits en plan → PNG. Aucune écriture, aucun
 * cache, aucun fichier : l'image n'existe que dans la réponse faite à l'agent qui la demande.
 */
import { ecrirePng } from "./studio-png.js";

type P = { x: number; y: number };
export type EtatTrait = "inchange" | "avant" | "supprime" | "modifie" | "cree";
export type TraitsApercu = readonly { etat: EtatTrait; segments: [P, P][] }[];

const LARGEUR = 1024, HAUTEUR = 768;
/** Couleur, épaisseur en pixels, tirets : un état se reconnaît aussi sans la couleur. */
const STYLES: Record<EtatTrait, { rvb: [number, number, number]; epaisseur: number; tiret: boolean; dit: string }> = {
  inchange: { rvb: [170, 170, 170], epaisseur: 1, tiret: false, dit: "gris fin : inchangé" },
  avant: { rvb: [150, 110, 60], epaisseur: 1, tiret: true, dit: "brun fin en tirets : position avant la modification" },
  supprime: { rvb: [200, 30, 30], epaisseur: 3, tiret: true, dit: "rouge épais en tirets : supprimé" },
  modifie: { rvb: [210, 120, 0], epaisseur: 2, tiret: false, dit: "orange : modifié" },
  cree: { rvb: [0, 120, 60], epaisseur: 3, tiret: false, dit: "vert épais : créé" },
};
export const LEGENDE_APERCU: readonly string[] = Object.values(STYLES).map((s) => s.dit);

/** Partie du segment dans l'image (Liang-Barsky), en pixels ; null s'il n'y passe pas. */
function couper(ax: number, ay: number, bx: number, by: number): [number, number, number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax + 4], [dx, LARGEUR + 4 - ax], [-dy, ay + 4], [dy, HAUTEUR + 4 - ay]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy];
}

/** Zone à montrer : les changements et leurs abords, sinon tout le dessin ; null : aucun trait. */
export function cadrer(traits: TraitsApercu): { min: P; max: P } | null {
  const boite = (gardes: TraitsApercu) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of gardes) for (const s of t.segments) for (const p of s) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    return x0 <= x1 ? { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } } : null;
  };
  const change = boite(traits.filter((t) => t.etat !== "inchange")), c = change ?? boite(traits);
  if (!c) return null;
  // Abords : le quart de l'étendue des changements de chaque côté, 1 m au moins.
  const e = Math.max(c.max.x - c.min.x, c.max.y - c.min.y), marge = change ? Math.max(1, e / 4) : Math.max(0.5, e * 0.05);
  return { min: { x: c.min.x - marge, y: c.min.y - marge }, max: { x: c.max.x + marge, y: c.max.y + marge } };
}

/** Image de l'aperçu, ou null si rien n'est à dessiner. */
export function dessinerApercu(traits: TraitsApercu): { png: Buffer; largeur: number; hauteur: number; metresParPixel: number } | null {
  const cadre = cadrer(traits);
  if (!cadre) return null;
  const rgba = new Uint8Array(LARGEUR * HAUTEUR * 4).fill(255);
  const l = cadre.max.x - cadre.min.x, h = cadre.max.y - cadre.min.y;
  const metresParPixel = Math.max(l / LARGEUR, h / HAUTEUR);
  const cx = (cadre.min.x + cadre.max.x) / 2, cy = (cadre.min.y + cadre.max.y) / 2;
  for (const { etat, segments } of traits) {
    const { rvb, epaisseur, tiret } = STYLES[etat], d0 = -Math.floor((epaisseur - 1) / 2), d1 = d0 + epaisseur;
    let pas = 0; // la suite des tirets continue d'un segment à l'autre : une courbe est faite de segments très courts
    for (const [p, q] of segments) {
      // y du plan vers le haut, y de l'image vers le bas.
      const c = couper(LARGEUR / 2 + (p.x - cx) / metresParPixel, HAUTEUR / 2 - (p.y - cy) / metresParPixel, LARGEUR / 2 + (q.x - cx) / metresParPixel, HAUTEUR / 2 - (q.y - cy) / metresParPixel);
      if (!c) continue;
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(c[2] - c[0]), Math.abs(c[3] - c[1]))));
      for (let i = 0; i <= n; i++) {
        if (tiret && pas++ % 14 >= 8) continue;
        const x = Math.round(c[0] + ((c[2] - c[0]) * i) / n), y = Math.round(c[1] + ((c[3] - c[1]) * i) / n);
        for (let v = y + d0; v < y + d1; v++) for (let u = x + d0; u < x + d1; u++) {
          if (u < 0 || v < 0 || u >= LARGEUR || v >= HAUTEUR) continue;
          const k = (v * LARGEUR + u) * 4;
          rgba[k] = rvb[0]; rgba[k + 1] = rvb[1]; rgba[k + 2] = rvb[2];
        }
      }
    }
  }
  return { png: ecrirePng({ largeur: LARGEUR, hauteur: HAUTEUR, rgba }), largeur: LARGEUR, hauteur: HAUTEUR, metresParPixel };
}

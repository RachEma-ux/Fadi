/**
 * Ossatures bois à génération contrôlée (P2-4, DA-09-02, 07, 08) — pur. `planOssatureMur` : lisses basse et haute,
 * montants à l'entraxe (premier et dernier affleurants), montants de rive des baies, linteau et appui ; les montants
 * qui traverseraient une baie sont omis (pas de montant court, déclaré). `planCharpente` : chevrons à l'entraxe sur
 * chaque pan (de l'égout au faîtage), pannes sablières sur les rives basses, panne faîtière. Les éléments sont décrits
 * par leur axe (a → b, za, zb), leur rôle et leur section ; rien n'est dessiné avant l'accord (`ossature.generer`).
 */
import { axesCharpente } from "@parcours/core-geometry";
import type { GeometrieToiture } from "../../projection/maillage.js";
import type { Point2 } from "../../unites.js";
import type { RoleBois, SectionBois } from "../../modele.js";

export interface ElementPlanifie { role: RoleBois; a: Point2; b: Point2; za: number; zb: number; section: SectionBois; rotation: number; repere: string }
export interface BaieMur { s0: number; s1: number; zb: number; zt: number }

const P = (x: number, y: number): Point2 => ({ x: Math.round(x * 1e6) / 1e6, y: Math.round(y * 1e6) / 1e6, frame: "local", unit: "m" });
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

export function planOssatureMur(mur: { a: Point2; b: Point2 }, hauteur: number, baies: readonly BaieMur[], entraxe: number, montant: SectionBois, lisse: SectionBois): ElementPlanifie[] {
  const L = Math.hypot(mur.b.x - mur.a.x, mur.b.y - mur.a.y);
  if (L < 1e-9 || hauteur <= 0 || entraxe <= 0) return [];
  const u = { x: (mur.b.x - mur.a.x) / L, y: (mur.b.y - mur.a.y) / L };
  const angle = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  const at = (s: number) => P(mur.a.x + u.x * s, mur.a.y + u.y * s);
  const hl = lisse.hauteur.value, lm = montant.largeur.value;
  const out: ElementPlanifie[] = [];
  // Repères de débit numérotés par rôle (LI01, SA01, MO01, MO02…).
  const compteurs = new Map<RoleBois, number>();
  const rep = (role: RoleBois) => { const k = (compteurs.get(role) ?? 0) + 1; compteurs.set(role, k); return `${role.slice(0, 2).toUpperCase()}${String(k).padStart(2, "0")}`; };
  // Lisses basse et haute sur toute la longueur.
  out.push({ role: "lisse", a: at(0), b: at(L), za: r6(hl / 2), zb: r6(hl / 2), section: lisse, rotation: 0, repere: rep("lisse") });
  out.push({ role: "sabliere", a: at(0), b: at(L), za: r6(hauteur - hl / 2), zb: r6(hauteur - hl / 2), section: lisse, rotation: 0, repere: rep("sabliere") });
  // Montants : positions candidates à l'entraxe, premier et dernier affleurants.
  const positions = new Set<number>();
  for (let s = lm / 2; s < L - lm / 2 - 1e-9; s += entraxe) positions.add(r6(s));
  positions.add(r6(L - lm / 2));
  const dansBaie = (s: number) => baies.some((b) => s + lm / 2 > b.s0 + 1e-9 && s - lm / 2 < b.s1 - 1e-9);
  const montantPlein = (s: number, role: RoleBois) => out.push({ role, a: at(s), b: at(s), za: r6(hl), zb: r6(hauteur - hl), section: montant, rotation: angle, repere: rep(role) });
  for (const s of [...positions].sort((x, y) => x - y)) if (!dansBaie(s)) montantPlein(s, "montant");
  // Baies : montants de rive, linteau, appui (fenêtre).
  for (const b of [...baies].sort((x, y) => x.s0 - y.s0)) {
    const sg = r6(b.s0 - lm / 2), sd = r6(b.s1 + lm / 2);
    if (sg > lm / 2 - 1e-9 && !positions.has(sg)) montantPlein(sg, "montant");
    if (sd < L - lm / 2 + 1e-9 && !positions.has(sd)) montantPlein(sd, "montant");
    const zl = Math.min(hauteur - hl, b.zt + hl / 2);
    out.push({ role: "linteau", a: at(Math.max(0, b.s0 - lm)), b: at(Math.min(L, b.s1 + lm)), za: r6(zl), zb: r6(zl), section: lisse, rotation: 0, repere: rep("linteau") });
    if (b.zb > hl + 1e-9) out.push({ role: "appui", a: at(Math.max(0, b.s0 - lm)), b: at(Math.min(L, b.s1 + lm)), za: r6(b.zb - hl / 2), zb: r6(b.zb - hl / 2), section: lisse, rotation: 0, repere: rep("appui") });
  }
  return out;
}

/** Adaptateur Atelier : conserve le format et les unités historiques de chaque axe. */
export function planCharpente(toit: { contour: readonly Point2[]; z0: number }, geo: GeometrieToiture, entraxe: number, chevron: SectionBois, panne: SectionBois): ElementPlanifie[] {
  return axesCharpente(toit, geo, entraxe, chevron, panne)
    .map(e => ({ ...e, a: { ...e.a, frame: "local", unit: "m" }, b: { ...e.b, frame: "local", unit: "m" } }));
}

/** Cas 4, C3.4 — Pose du plan des surfaces sur une feuille, existante ou nouvelle, en un seul pas ; rien n'est posé en cas de refus. */
import { type LibellesFeuille, ajouterFenetre, composerFeuille, creerFeuille, largeurTexteFeuille, modifierFeuille } from "./feuilles.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { CATEGORIES_PLAN_MAX, planSurfaces } from "./plan-surfaces.js";

export type RefusPlanSurfaces = "illisible" | "vide" | "categories" | "feuille" | "format" | "echelle" | "place";
export interface DemandePlanSurfaces {
  readonly niveau: Id | null;
  readonly echelle: number;
  /** Feuille existante, ou la nouvelle à créer (paysage, premier format A3 à A0 où le plan tient). */
  readonly feuille: Id | { readonly numero: string; readonly nom: string; readonly projet: string };
}
export type PosePlanSurfaces = { readonly ok: true; readonly modele: Modele; readonly feuille: Id; readonly fenetre: string } | { readonly ok: false; readonly erreur: RefusPlanSurfaces };

export function poserPlanSurfaces(m: Modele, d: DemandePlanSurfaces, libelles: LibellesFeuille): PosePlanSurfaces {
  const non = (erreur: RefusPlanSurfaces) => ({ ok: false as const, erreur });
  const plan = planSurfaces(m, { niveau: d.niveau });
  if (!plan) return non("illisible");
  if (!plan.zones.length) return non("vide");
  if (plan.categories > CATEGORIES_PLAN_MAX) return non("categories");
  if (typeof d.feuille === "string") return poserSur(m, d.feuille, d, libelles);
  const c = creerFeuille(m, { numero: d.feuille.numero, nom: d.feuille.nom, cartouche: { projet: d.feuille.projet } });
  if (!c.ok) return non("feuille");
  let r: PosePlanSurfaces = non("format");
  for (const format of [3, 2, 1, 0] as const) {
    const f = modifierFeuille(c.modele, c.id, { format });
    if (!f.ok) return non("feuille");
    r = poserSur(f.modele, c.id, d, libelles);
    if (r.ok || r.erreur !== "place") return r;
  }
  return r.ok ? r : non("format");
}

function poserSur(m: Modele, feuille: Id, d: DemandePlanSurfaces, libelles: LibellesFeuille): PosePlanSurfaces {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "feuille" };
  const avant = composerFeuille(m, { ...f, reperes: true }, libelles);
  const zone = avant.zones?.dessin;
  if (!zone) return { ok: false, erreur: "format" };
  const titres = f.sortie?.style === "permis" ? (f.sortie.permis?.titres ?? 3.5) : (f.textes?.titres ?? 3.5);
  const poser = (x: number, y: number) => {
    const w = ajouterFenetre(m, feuille, { scene: null, coupe: "aucune", nature: "plan-surfaces", planSurfaces: { niveau: d.niveau }, echelle: d.echelle, x, y, cotesModele: false });
    if (!w.ok) return null;
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![feuille]!, libelles).fenetres.find((v) => v.id === w.id)!;
    return { w, c };
  };
  /** Boîte d'une vue avec son titre (mm papier). */
  const boite = (v: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number; readonly titre: string; readonly echelle: number }) =>
    ({ x: v.x, y: v.y, l: Math.max(v.largeur, largeurTexteFeuille(`00 — ${v.titre} · 1:${v.echelle}`, titres)), h: v.hauteur + 4 + titres * 2 });
  const essai = poser(zone.x, zone.y);
  if (!essai) return { ok: false, erreur: "echelle" };
  const b = boite(essai.c);
  const occupees = avant.fenetres.map(boite);
  const PAS = 5;
  const MARGE = 4;
  for (let y = zone.y + MARGE; y + b.h <= zone.y + zone.hauteur; y += PAS)
    for (let x = zone.x + MARGE; x + b.l <= zone.x + zone.largeur; x += PAS) {
      if (occupees.some((o) => x < o.x + o.l + MARGE && o.x < x + b.l + MARGE && y < o.y + o.h + MARGE && o.y < y + b.h + MARGE)) continue;
      const r = poser(x, y);
      if (r && !r.c.depasse) return { ok: true, modele: r.w.modele, feuille, fenetre: r.w.id };
    }
  return { ok: false, erreur: "place" };
}

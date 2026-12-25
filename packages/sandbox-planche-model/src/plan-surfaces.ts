/**
 * Cas 4, C3.4 — Plan des surfaces d'un niveau, posé sur une feuille : contours des locaux, une hachure par catégorie déclarée,
 * numéro, nom et surface de chaque local, légende avec le total du niveau. Tout est relu du dessin à chaque composition : la
 * fenêtre ne garde aucune surface. Une catégorie dont une part n'est pas mesurable est « non évaluée ». Les hachures sont
 * des constantes de dessin. Pur : ni DOM ni React.
 */
import type { MotifHachure } from "./annotations.js";
import type { PrimitiveFeuille } from "./feuilles.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { solDuLocal, tableauLocaux } from "./locaux.js";
import type { P2, PlanProjete, TraitProjete } from "./plan-vectoriel.js";
import { releverSurfaces } from "./planche-c3-surfaces.js";

/** Réglage de la fenêtre : le niveau montré ; `null` = les locaux sans niveau. */
export interface PlanSurfacesVue {
  readonly niveau: Id | null;
}
export function estPlanSurfacesVue(v: unknown): v is PlanSurfacesVue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const n = (v as Record<string, unknown>)["niveau"];
  return n === null || (typeof n === "string" && n.length > 0 && n.length <= 64);
}

/** Libellés du plan (français, langue source) ; l'interface fournit leur traduction. */
export const LIBELLES_PLAN_SURFACES = {
  titre: "Plan des surfaces · {niveau}",
  sansNiveau: "Sans niveau",
  sansRegle: "Sans règle saisie",
  nonEvaluee: "non évaluée",
  localSupprime: "local supprimé",
  partages: "Un local compté dans plusieurs catégories figure dans chaque total : ces totaux ne s’additionnent pas.",
};
export type LibellesPlanSurfaces = typeof LIBELLES_PLAN_SURFACES;

const ANGLES = [45, 135, 0, 90, 20, 110, 65, 155] as const;
const TIRETS: readonly (readonly number[])[] = [[], [2, 1.2], [0.4, 1.2]];
/** Pas des hachures (mm papier). */
const PAS = 2.5;
/** Au-delà, deux catégories porteraient la même hachure : le plan est refusé. */
export const CATEGORIES_PLAN_MAX = ANGLES.length * TIRETS.length;

/** Hachure d'une ou de plusieurs catégories (superposées), par leur rang dans le tableau. */
export function motifCategories(rangs: readonly number[]): MotifHachure {
  return {
    id: `surfaces-${rangs.join("-")}`, nom: "", source: { genre: "parametrique" },
    familles: rangs.map((r) => ({ angle: ANGLES[r % ANGLES.length]!, x0: 0, y0: 0, dx: 0, dy: PAS, tirets: TIRETS[Math.floor(r / ANGLES.length) % TIRETS.length]! })),
  };
}

export interface ZoneSurface {
  readonly local: Id;
  /** Numéro du local, ou son nom s'il n'a pas de numéro ; `nom` est alors vide. */
  readonly numero: string;
  readonly nom: string;
  readonly surface: number | null;
  readonly boucles: readonly (readonly P2[])[];
  /** Rangs des catégories où une part de ce local est retenue ; une part de 0 % ne hachure rien. */
  readonly rangs: readonly number[];
}
export interface LigneLegendeSurface {
  /** Rang de la catégorie dans le tableau ; `null` = locaux sans règle saisie. */
  readonly rang: number | null;
  readonly categorie: string | null;
  /** Surface retenue à ce niveau (m²) ; `null` = non évaluée. */
  readonly surface: number | null;
  /** `numero` nul : le local n'existe plus, sa règle est restée. */
  readonly locaux: readonly { readonly numero: string | null; readonly pourcentage: number }[];
}
export interface PlanSurfaces {
  readonly zones: readonly ZoneSurface[];
  readonly legende: readonly LigneLegendeSurface[];
  readonly categories: number;
  /** Un local au moins est compté dans plusieurs catégories : les totaux ne s'additionnent pas. */
  readonly partages: boolean;
  /** Toutes les surfaces de la légende sont évaluées. */
  readonly complet: boolean;
  /** L'aire des zones dessinées, relue sur leurs contours, donne les surfaces du tableau (à 0,005 m² près). */
  readonly concorde: boolean;
}

const aire = (b: readonly P2[]): number => {
  const o = b[0]!;
  return Math.abs(b.reduce((s, p, i) => {
    const q = b[(i + 1) % b.length]!;
    return s + (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
  }, 0)) / 2;
};

/** Un local lu dans un fichier peut n'avoir ni numéro, ni nom : le plan le désigne par ce qu'il a. */
const designation = (numero: string, nom: string | null) => numero.trim() || nom?.trim() || "—";

/** Zones et légende d'un niveau ; `null` si le relevé des surfaces est illisible ou si le niveau n'existe plus. */
export function planSurfaces(m: Modele, v: PlanSurfacesVue): PlanSurfaces | null {
  const bilan = releverSurfaces(m);
  if (!bilan || (v.niveau !== null && !m.annotations?.niveaux?.[v.niveau])) return null;
  const rangs = new Map([...new Set(bilan.parts.map((p) => p.categorie))].map((c, i) => [c, i]));
  const locaux = tableauLocaux(m).lignes.filter((l) => (l.niveau?.id ?? null) === v.niveau);
  // Règle dont le local a été supprimé : son niveau est inconnu, elle rend sa catégorie non évaluée à chaque niveau.
  const parts = bilan.parts.filter((p) => p.numero === null || (p.niveau === v.niveau && locaux.some((l) => l.local.id === p.local)));
  const zones = locaux.flatMap((l): ZoneSurface[] => {
    const p = l.surface === null ? null : solDuLocal(m, l.local);
    if (!p) return [];
    return [{
      local: l.local.id, numero: designation(l.local.numero, l.local.nom), nom: l.local.numero.trim() ? l.local.nom : "", surface: l.surface,
      boucles: [p.exterieur, ...p.trous].map((b) => b.map((q) => ({ x: q.x, y: q.y }))),
      rangs: parts.filter((x) => x.local === l.local.id && x.retenue !== null && x.pourcentage > 0).map((x) => rangs.get(x.categorie)!).sort((a, b) => a - b),
    }];
  });
  const legende: LigneLegendeSurface[] = [...rangs].flatMap(([categorie, rang]) => {
    const lignes = parts.filter((p) => p.categorie === categorie);
    if (!lignes.length) return [];
    return [{
      rang, categorie, surface: lignes.some((p) => p.retenue === null) ? null : lignes.reduce((s, p) => s + p.retenue!, 0),
      locaux: lignes.map((p) => ({ numero: p.numero === null ? null : designation(p.numero, p.nom), pourcentage: p.pourcentage })).sort((a, b) => a.numero === null ? 1 : b.numero === null ? -1 : a.numero.localeCompare(b.numero, "fr", { numeric: true })),
    }];
  });
  const partages = parts.some((p) => parts.some((x) => x.local === p.local && x.categorie !== p.categorie));
  const sans = locaux.filter((l) => !parts.some((p) => p.local === l.local.id));
  if (sans.length) legende.push({
    rang: null, categorie: null, surface: sans.some((l) => l.surface === null) ? null : sans.reduce((s, l) => s + l.surface!, 0),
    locaux: sans.map((l) => ({ numero: designation(l.local.numero, l.local.nom), pourcentage: 100 })),
  });
  const dessinee = new Map(zones.map((z) => [z.local, aire(z.boucles[0]!) - z.boucles.slice(1).reduce((s, b) => s + aire(b), 0)]));
  const concorde = zones.every((z) => Math.abs(dessinee.get(z.local)! - z.surface!) <= 0.005) && legende.every((l) => {
    if (l.rang === null || l.surface === null) return true;
    const lignes = parts.filter((p) => p.categorie === l.categorie);
    return Math.abs(lignes.reduce((s, p) => s + (dessinee.get(p.local) ?? NaN) * (p.pourcentage / 100), 0) - l.surface) <= 0.005;
  });
  return { zones, legende, categories: rangs.size, partages, complet: legende.every((l) => l.surface !== null), concorde };
}

/** Contours des locaux en traits de coupe ; les hachures et les textes sont posés sur le papier. */
export function projeterPlanSurfaces(p: PlanSurfaces | null): PlanProjete {
  const traits: TraitProjete[] = [];
  for (const z of p?.zones ?? []) for (const b of z.boucles) b.forEach((a, i) => traits.push({ a, b: b[(i + 1) % b.length]!, classe: "coupe" }));
  const pts = traits.map((t) => t.a);
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return { traits, poches: [], cadre: pts.length ? { min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) } } : null };
}

const dedans = (q: P2, boucles: readonly (readonly P2[])[]): boolean => {
  let r = false;
  for (const b of boucles) for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
    const a = b[i]!;
    const c = b[j]!;
    if (a.y > q.y !== c.y > q.y && q.x < ((c.x - a.x) * (q.y - a.y)) / (c.y - a.y) + a.x) r = !r;
  }
  return r;
};
/** Un côté du contour traverse-t-il le rectangle (centre, demi-largeur, demi-hauteur) ? */
const traverse = (a: P2, b: P2, c: P2, l: number, h: number): boolean => {
  let t0 = 0;
  let t1 = 1;
  for (const [o, d, demi] of [[a.x - c.x, b.x - a.x, l], [a.y - c.y, b.y - a.y, h]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(o) >= demi) return false;
      continue;
    }
    const u = (-demi - o) / d;
    const v = (demi - o) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
};
/** Centre d'une étiquette entièrement dans le local, au plus près du milieu de son emprise ; `null` si elle n'y tient pas. */
function placeEtiquette(boucles: readonly (readonly P2[])[], largeur: number, hauteur: number): P2 | null {
  const ext = boucles[0]!;
  const x0 = Math.min(...ext.map((q) => q.x));
  const x1 = Math.max(...ext.map((q) => q.x));
  const y0 = Math.min(...ext.map((q) => q.y));
  const y1 = Math.max(...ext.map((q) => q.y));
  const m = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const N = 16;
  const candidats = [m];
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) candidats.push({ x: x0 + ((x1 - x0) * i) / N, y: y0 + ((y1 - y0) * j) / N });
  candidats.sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
  return candidats.find((c) => dedans(c, boucles) && !boucles.some((b) => b.some((p, i) => traverse(p, b[(i + 1) % b.length]!, c, largeur / 2, hauteur / 2)))) ?? null;
}

const deux = (n: number, sep: string): string => n.toFixed(2).replace(".", sep);

export interface ContextePlanSurfaces {
  /** Passage de la vue (m) au papier (mm). */
  readonly X: (q: P2) => P2;
  readonly x: number;
  /** Ordonnée papier sous le dessin. */
  readonly bas: number;
  readonly taille: number;
  readonly sep: "." | ",";
  readonly libelles: LibellesPlanSurfaces;
  readonly largeurTexte: (t: string, taille: number) => number;
}
const VIGNETTE = { l: 9, h: 5 };
const LIGNE_LEGENDE = 100;

/** Hachures, étiquettes et légende (mm papier). L'étiquette est découpée dans la hachure ; trop grande, il reste le numéro. */
export function primitivesPlanSurfaces(p: PlanSurfaces, c: ContextePlanSurfaces): { readonly poches: readonly PrimitiveFeuille[]; readonly habillage: readonly PrimitiveFeuille[]; readonly largeur: number } {
  const poches: PrimitiveFeuille[] = [];
  const habillage: PrimitiveFeuille[] = [];
  const interligne = c.taille * 1.35;
  for (const z of p.zones) {
    const boucles = z.boucles.map((b) => b.map(c.X));
    const surface = z.surface === null ? c.libelles.nonEvaluee : `${deux(z.surface, c.sep)} m²`;
    let pose: { readonly o: P2; readonly textes: readonly string[]; readonly l: number; readonly h: number } | null = null;
    for (const textes of [[`${z.numero} ${z.nom}`.trim(), surface], [z.numero, surface], [z.numero]]) {
      const l = Math.max(...textes.map((t) => c.largeurTexte(t, c.taille))) + 2;
      const h = textes.length * interligne + 1;
      const o = placeEtiquette(boucles, l, h);
      if (o) {
        pose = { o, textes, l, h };
        break;
      }
    }
    if (z.rangs.length) {
      const trou = pose && [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: pose.o.x + (a! * pose.l) / 2, y: pose.o.y + (b! * pose.h) / 2 }));
      poches.push({ genre: "poche", boucles: trou ? [...boucles, trou] : boucles, motif: motifCategories(z.rangs) });
    }
    if (pose) pose.textes.forEach((texte, i) => habillage.push({ genre: "texte", x: pose.o.x, y: pose.o.y - pose.h / 2 + 0.5 + i * interligne + c.taille, taille: c.taille, texte, ancre: "milieu", ...(i === 0 ? { gras: true } : {}) }));
    else {
      // Local trop petit : le numéro est écrit à côté, relié par un trait.
      const xs = boucles[0]!.map((q) => q.x);
      const ys = boucles[0]!.map((q) => q.y);
      const o = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
      const q = { x: Math.max(...xs) + 3, y: Math.min(...ys) - 1.5 };
      habillage.push({ genre: "trait", a: o, b: q, epaisseur: 0.18, classe: "vu" }, { genre: "texte", x: q.x + 0.5, y: q.y, taille: c.taille, texte: z.numero, gras: true });
    }
  }
  let y = c.bas + 4;
  let largeur = 0;
  for (const l of p.legende) {
    const x = c.x + VIGNETTE.l + 2.5;
    const b = { x: c.x, y };
    if (l.rang !== null && p.zones.some((z) => z.rangs.includes(l.rang!))) poches.push({ genre: "poche", boucles: [[b, { x: b.x + VIGNETTE.l, y }, { x: b.x + VIGNETTE.l, y: y + VIGNETTE.h }, { x: b.x, y: y + VIGNETTE.h }]], motif: motifCategories([l.rang]) });
    habillage.push({ genre: "cadre", x: b.x, y, largeur: VIGNETTE.l, hauteur: VIGNETTE.h, epaisseur: 0.25 });
    const titre = `${l.categorie ?? c.libelles.sansRegle} · ${l.surface === null ? c.libelles.nonEvaluee : `${deux(l.surface, c.sep)} m²`}`;
    habillage.push({ genre: "texte", x, y: y + c.taille, taille: c.taille, texte: titre, gras: true });
    largeur = Math.max(largeur, x - c.x + c.largeurTexte(titre, c.taille));
    // Locaux de la catégorie, avec la part retenue quand elle n'est pas entière, sur autant de lignes qu'il faut.
    let ligne = "";
    let rang = 1;
    const ecrire = () => {
      habillage.push({ genre: "texte", x, y: y + c.taille + rang++ * interligne, taille: c.taille, texte: ligne });
      largeur = Math.max(largeur, x - c.x + c.largeurTexte(ligne, c.taille));
    };
    for (const [i, r] of l.locaux.entries()) {
      const mot = `${r.numero ?? c.libelles.localSupprime}${r.pourcentage === 100 ? "" : ` (${String(r.pourcentage).replace(".", c.sep)} %)`}${i + 1 < l.locaux.length ? ", " : ""}`;
      if (ligne && c.largeurTexte(ligne + mot, c.taille) > LIGNE_LEGENDE) {
        ecrire();
        ligne = "";
      }
      ligne += mot;
    }
    ecrire();
    y += Math.max(VIGNETTE.h, rang * interligne) + 2;
  }
  if (p.partages) {
    let ligne = "";
    const ecrire = (): void => {
      habillage.push({ genre: "texte", x: c.x, y: y + c.taille, taille: c.taille, texte: ligne });
      largeur = Math.max(largeur, c.largeurTexte(ligne, c.taille));
      y += interligne;
    };
    for (const mot of c.libelles.partages.split(" ")) {
      const suite = ligne ? `${ligne} ${mot}` : mot;
      if (ligne && c.largeurTexte(suite, c.taille) > LIGNE_LEGENDE) {
        ecrire();
        ligne = mot;
      } else ligne = suite;
    }
    ecrire();
  }
  return { poches, habillage, largeur };
}

/**
 * Opérations pures de la page GeoData sur la composition locale (aucun DOM, aucun appel serveur) : ajout, retrait, ordre,
 * visibilité, opacité, style et filtre d'une couche, et état d'enregistrement. La composition locale n'est écrite au
 * serveur que par l'action « Enregistrer » ; déplacer la carte la rend seulement « non enregistrée ».
 */
import { lireDessin, MAX_COUCHES, classer, classesDuReglage, couleurCategorie, couleurPixel, formatNombre, legende, COULEUR_ABSENTE, type LangueNombres, type ReglageClasses, type ValeurIndicateur, type DescriptionRaster, memeComposition, type CoucheComposee, type EntreeLegende, type ClassificationLue, type Composition, type DessinCouche, type FiltreCouche, type StyleCouche, type StyleEnregistre } from "@parcours/geodata-model";
import { decimalesSeuils } from "./classement-ops";

export type EtatEnregistrement =
  | { readonly etat: "nouvelle" }
  | { readonly etat: "enregistree" }
  | { readonly etat: "non-enregistree" }
  | { readonly etat: "enregistrement" }
  | { readonly etat: "erreur"; readonly message: string }
  | { readonly etat: "conflit"; readonly revisionCourante: number };

export const LIBELLES_ENREGISTREMENT: Record<EtatEnregistrement["etat"], string> = {
  nouvelle: "Carte non enregistrée",
  enregistree: "Enregistrée",
  "non-enregistree": "Modifications non enregistrées",
  enregistrement: "Enregistrement…",
  erreur: "Échec de l'enregistrement",
  conflit: "Conflit : la carte a changé ailleurs",
};

/** État d'enregistrement déduit de la composition locale et de la dernière composition relue au serveur. */
export function etatDepuis(locale: Composition, serveur: Composition | null): EtatEnregistrement {
  if (!serveur) return { etat: "nouvelle" };
  return memeComposition(locale, serveur) ? { etat: "enregistree" } : { etat: "non-enregistree" };
}

const avecCouches = (c: Composition, couches: readonly CoucheComposee[]): Composition => ({ ...c, couches });

/** Ajoute une couche au-dessus des autres ; une couche déjà présente n'est pas dupliquée. */
export function ajouterCouche(c: Composition, coucheId: string, versionId: string, style: StyleCouche): Composition {
  if (c.couches.some((k) => k.coucheId === coucheId)) return c;
  return avecCouches(c, [...c.couches, { coucheId, versionId, visible: true, opacite: 0.8, style, filtre: null }]);
}

export const retirerCouche = (c: Composition, coucheId: string): Composition => avecCouches(c, c.couches.filter((k) => k.coucheId !== coucheId));

const modifier = (c: Composition, coucheId: string, f: (k: CoucheComposee) => CoucheComposee): Composition => avecCouches(c, c.couches.map((k) => (k.coucheId === coucheId ? f(k) : k)));

export const basculerVisibilite = (c: Composition, coucheId: string) => modifier(c, coucheId, (k) => ({ ...k, visible: !k.visible }));
export const definirOpacite = (c: Composition, coucheId: string, opacite: number) => modifier(c, coucheId, (k) => ({ ...k, opacite: Math.max(0, Math.min(1, Math.round(opacite * 100) / 100)) }));
export const definirStyle = (c: Composition, coucheId: string, style: StyleCouche) => modifier(c, coucheId, (k) => ({ ...k, style }));
/** Trait et hachures d'une couche (GEO-048) ; un réglage remis à `undefined` retrouve le dessin d'origine. */
export const definirDessin = (c: Composition, coucheId: string, dessin: DessinCouche | undefined) => modifier(c, coucheId, ({ dessin: _avant, ...k }) => {
  const lu = lireDessin(dessin && Object.fromEntries(Object.entries(dessin).filter(([, v]) => v !== undefined)));
  return lu ? { ...k, dessin: lu } : k;
});
/** Applique un style gardé : couleur unie, opacité, trait et hachures ; données, filtre et libellés ne changent pas. */
export const appliquerStyleGarde = (c: Composition, coucheId: string, s: StyleEnregistre) =>
  definirDessin(definirOpacite(definirStyle(c, coucheId, { mode: "simple", couleur: s.couleur }), coucheId, s.opacite), coucheId, s.dessin);
/** Style d'une couche, prêt à être gardé ; `null` si elle n'est pas en couleur unie (le style dépendrait de ses données). */
export const styleAGarder = (k: Pick<CoucheComposee, "style" | "opacite" | "dessin">): StyleEnregistre | null =>
  k.style.mode === "simple" ? { schemaVersion: 1, couleur: k.style.couleur, opacite: k.opacite, ...(k.dessin ? { dessin: k.dessin } : {}) } : null;
export const definirFiltre = (c: Composition, coucheId: string, filtre: FiltreCouche | null) => modifier(c, coucheId, (k) => ({ ...k, filtre }));

/** Libellés d'une couche (lot C, D-GD-24) : affichés ↔ masqués ; « masqués » n'écrit aucune clé dans la composition. */
export const basculerEtiquettes = (c: Composition, coucheId: string) => modifier(c, coucheId, ({ etiquettes, ...k }) => (etiquettes ? k : { ...k, etiquettes: true as const }));

/**
 * Bouton « Libellés » de la barre d'outils (Alt+L) : sur les couches vectorielles visibles, affiche tous les libellés si
 * l'une d'elles n'en a pas, sinon les masque tous. Sans couche admissible, la composition est rendue telle quelle.
 */
export function basculerToutesEtiquettes(c: Composition, admissibles: ReadonlySet<string>): Composition {
  const cibles = c.couches.filter((k) => k.visible && admissibles.has(k.coucheId));
  if (!cibles.length) return c;
  const afficher = cibles.some((k) => !k.etiquettes);
  const ids = new Set(cibles.map((k) => k.coucheId));
  return avecCouches(c, c.couches.map((k) => {
    if (!ids.has(k.coucheId)) return k;
    const { etiquettes: _e, ...reste } = k;
    return afficher ? { ...reste, etiquettes: true as const } : reste;
  }));
}

/** Les libellés de toutes les couches vectorielles visibles sont-ils affichés ? (état du bouton de la barre d'outils) */
export const etiquettesToutesAffichees = (c: Composition, admissibles: ReadonlySet<string>): boolean => {
  const cibles = c.couches.filter((k) => k.visible && admissibles.has(k.coucheId));
  return cibles.length > 0 && cibles.every((k) => k.etiquettes);
};

/** Regroupement des points d'une couche (D-GD-40) : grappes ↔ points seuls ; « points seuls » n'écrit aucune clé. */
export const basculerRegroupement = (c: Composition, coucheId: string) => modifier(c, coucheId, ({ regrouper, ...k }) => (regrouper ? k : { ...k, regrouper: true as const }));

/**
 * Bouton « Regrouper les points » de la barre d'outils (Alt+G) : sur les couches de points visibles, regroupe tout si
 * l'une d'elles ne l'est pas, sinon rend tous les points seuls. Sans couche admissible, la composition est rendue telle quelle.
 */
export function basculerTousRegroupements(c: Composition, admissibles: ReadonlySet<string>): Composition {
  const cibles = c.couches.filter((k) => k.visible && admissibles.has(k.coucheId));
  if (!cibles.length) return c;
  const regrouper = cibles.some((k) => !k.regrouper);
  const ids = new Set(cibles.map((k) => k.coucheId));
  return avecCouches(c, c.couches.map((k) => {
    if (!ids.has(k.coucheId)) return k;
    const { regrouper: _r, ...reste } = k;
    return regrouper ? { ...reste, regrouper: true as const } : reste;
  }));
}

/** Les couches de points visibles sont-elles toutes regroupées ? (état du bouton de la barre d'outils) */
export const regroupementsTousActifs = (c: Composition, admissibles: ReadonlySet<string>): boolean => {
  const cibles = c.couches.filter((k) => k.visible && admissibles.has(k.coucheId));
  return cibles.length > 0 && cibles.every((k) => k.regrouper);
};

/** Monte (+1, vers le dessus) ou descend (−1) une couche dans l'ordre d'affichage. */
export function deplacerCouche(c: Composition, coucheId: string, sens: 1 | -1): Composition {
  const i = c.couches.findIndex((k) => k.coucheId === coucheId);
  const j = i + sens;
  if (i < 0 || j < 0 || j >= c.couches.length) return c;
  const couches = [...c.couches];
  [couches[i], couches[j]] = [couches[j]!, couches[i]!];
  return avecCouches(c, couches);
}

/**
 * Coloration d'une carte enregistrée avant D-GD-32 : un ancien style « thématique » (classes de couleurs d'un indicateur)
 * n'est plus rendu ; la couche revient à la couleur unie par défaut. Aucun code ne colore une couche d'après un indicateur.
 */
export function sansColorationThematique(c: Composition): Composition {
  if (!c.couches.some((k) => k.style.mode === "thematique")) return c;
  return avecCouches(c, c.couches.map((k) => (k.style.mode === "thematique" ? { ...k, style: { mode: "simple", couleur: "#2b8cbe" } } : k)));
}

/** Identifiant de demande d'un import (idempotence côté serveur). */
export const nouvelIdDemande = () => `imp-${(globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "")}`;

/** Unité d'une couche au style « une couleur par entité », telle que servie par `/couches/:id/categories`. */
export interface Categorie { readonly code: string; readonly nom: string | null; readonly rang: number }

/** Légende « une couleur par entité » : une entrée par unité (ordre des noms), au plus `max`, puis une ligne de reste sans pastille. */
export function entreesCategories(cs: readonly Categorie[], max = 60): EntreeLegende[] {
  const tries = [...cs].sort((a, b) => (a.nom ?? a.code).localeCompare(b.nom ?? b.code, "fr") || a.code.localeCompare(b.code));
  const entrees: EntreeLegende[] = tries.slice(0, max).map((c, i) => ({ classe: i, couleur: couleurCategorie(c.rang), libelle: c.nom ?? c.code, effectif: 1 }));
  if (tries.length > max) entrees.push({ classe: max, couleur: "", libelle: `… et ${tries.length - max} autres entités (couleurs visibles sur la carte)`, effectif: tries.length - max });
  return entrees;
}

/** Légende d'une couche raster : classes déclarées, ou cinq paliers de la palette entre ses bornes (unité comprise). */
export function entreesRaster(d: DescriptionRaster, langue: LangueNombres = "fr"): EntreeLegende[] {
  const hex = (c: readonly number[]) => `#${c.slice(0, 3).map((x) => x.toString(16).padStart(2, "0")).join("")}`;
  if (d.classes) return d.classes.map((c, i) => ({ classe: i, couleur: c.couleur, libelle: c.libelle, effectif: 0 }));
  const fmt = (x: number) => `${formatNombre(x, Math.abs(x) >= 100 ? 0 : 2, langue)}${d.unite ? ` ${d.unite}` : ""}`;
  return [0, 0.25, 0.5, 0.75, 1].map((t, i) => {
    const v = d.min + (d.max - d.min) * t;
    return { classe: i, couleur: hex(couleurPixel(v, d)), libelle: `${i === 0 ? "≤ " : i === 4 ? "≥ " : ""}${fmt(v)}`, effectif: 0 };
  });
}

/** Couche d'un thème (pastille, D-GD-48) : identifiant, version publiée et style par défaut. */
export interface CoucheDeTheme { readonly id: string; readonly versionId: string; readonly style: StyleCouche }

/**
 * Thème sur la carte : aucune de ses couches visible, une partie, ou affiché — toutes ses couches présentes sont visibles
 * et les absentes ne peuvent plus être ajoutées (carte pleine, 20 couches) : un thème tronqué par la limite reste masquable.
 */
export function etatTheme(c: Composition, couches: readonly { readonly id: string }[]): "absent" | "partiel" | "affiche" {
  const presentes = couches.map((x) => c.couches.find((k) => k.coucheId === x.id));
  if (presentes.every((k) => !k || !k.visible)) return "absent";
  if (presentes.some((k) => k && !k.visible)) return "partiel";
  return presentes.every(Boolean) || c.couches.length >= MAX_COUCHES ? "affiche" : "partiel";
}

/**
 * Pastille de thème (D-GD-48) : un thème affiché est masqué (ses couches restent sur la carte, masquées) ; sinon toutes
 * ses couches sont affichées, les absentes ajoutées par-dessus dans la limite de la composition (`omises` : couches non
 * ajoutées faute de place).
 */
export function basculerTheme(c: Composition, couches: readonly CoucheDeTheme[]): { composition: Composition; omises: number } {
  if (etatTheme(c, couches) === "affiche") {
    const ids = new Set(couches.map((x) => x.id));
    return { composition: avecCouches(c, c.couches.map((k) => (ids.has(k.coucheId) ? { ...k, visible: false } : k))), omises: 0 };
  }
  let r = avecCouches(c, c.couches.map((k) => (couches.some((x) => x.id === k.coucheId) ? { ...k, visible: true } : k)));
  let omises = 0;
  for (const x of couches) {
    if (r.couches.some((k) => k.coucheId === x.id)) continue;
    if (r.couches.length >= MAX_COUCHES) { omises++; continue; }
    r = ajouterCouche(r, x.id, x.versionId, x.style);
  }
  return { composition: r, omises };
}

/**
 * Coloration d'une couche selon l'indicateur actif (D-GD-55, levée partielle de D-GD-32 à la demande du maître d'ouvrage,
 * comme la carte « Prix Quartier » de FeenWay) : classes des valeurs **lues en base** (jamais estimées),
 * selon le réglage de la couche (D-GD-62 ; à défaut 5 quantiles, jaune à rouge), couleur grise pour une valeur absente (jamais zéro). Renvoie la couleur de chaque
 * code et les entrées de légende (bornes, effectifs) ; null si moins de deux valeurs présentes.
 */
export function colorationIndicateur(vs: ReadonlyMap<string, ValeurIndicateur>, unite: string | null, indicateurId = "", reglage?: ReglageClasses, langue: LangueNombres = "fr"): {
  couleurs: Map<string, string>; entrees: EntreeLegende[];
  /** P9 (champs additifs) : classification nommée (méthode, nombre effectif, palette) et classe de chaque code (L5). */
  classification: ClassificationLue; classeDe: Map<string, number | "absente">;
} | null {
  const liste = [...vs.values()];
  const classes = classesDuReglage(liste, indicateurId, reglage);
  if (!classes) return null;
  const { seuils, couleurs } = classes;
  const m = new Map<string, string>();
  const classeDe = new Map<string, number | "absente">();
  for (const [code, v] of vs) {
    const k = classer(v, seuils);
    classeDe.set(code, k);
    m.set(code, k === "absente" ? COULEUR_ABSENTE : couleurs[k]!);
  }
  const decimales = decimalesSeuils(seuils, []);
  const format = (x: number) => `${formatNombre(x, reglage ? decimales : Math.abs(x) >= 100 ? 0 : 2, langue)}${unite ? ` ${unite}` : ""}`;
  return {
    couleurs: m, entrees: legende(liste, seuils, couleurs, format).filter((e) => e.classe !== "absente" || e.effectif > 0),
    classification: { methode: classes.methode, classes: seuils.length + 1, palette: classes.palette, ...(classes.personnalisees ? { personnalisees: true as const } : {}), decision: reglage ? "D-GD-62" : "D-GD-55" }, classeDe,
  };
}

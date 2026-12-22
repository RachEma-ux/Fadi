/**
 * Liste de débit de la Planche (lot L14) — pure, sans React ni DOM. Présentation alignée sur la « Liste de débit » de
 * l'Atelier (`tableaux.ts`) : aucune chute ni surlongueur supposée.
 *
 * Les pièces (occurrences dont la définition porte des métadonnées de pièce, imbrications comprises) sont groupées par
 * **section** — désignation, contour, et source complète (deux catalogues portant la même désignation ne fusionnent
 * jamais) — par **longueur** (à l'axe, décalages compris, à 1e-9 près) et par **angles de coupe**. Chaque ligne retient
 * les identifiants exacts des occurrences qu'elle regroupe. La **masse** n'existe que si la ligne de catalogue porte une
 * masse linéique sourcée, ou si l'utilisateur déclare une masse volumique **avec sa source** ; sinon « non évaluée ».
 */
import { ajoutDebitBois, signatureAssemblages } from "./assemblages-bois-calcul.js";
import { type Contexte, type Id, type Matrice4, type MetadonneesPiece, type Modele, IDENTITE, appliquer, composer } from "./geometrie-libre.js";
import { type SourceSection, aireSection } from "./profiles.js";
import { type Vec3, dot, len, v3 } from "./vecteur.js";

export const NON_EVALUEE = "non évaluée";

/** Masse volumique déclarée par l'utilisateur : la valeur (kg/m³) n'est retenue qu'avec sa source. */
export interface MasseVolumiqueDeclaree {
  readonly valeur: number;
  readonly source: string;
}

export interface OptionsDebit {
  /** « tout » le modèle, ou la « sélection » (occurrences de la racine données, imbrications comprises). */
  readonly portee: "tout" | "selection";
  readonly selection?: readonly Id[];
  readonly masseVolumique?: MasseVolumiqueDeclaree | null;
}

/** Une pièce relevée dans le modèle. */
export interface PieceDebit {
  readonly occurrence: Id;
  /** Chemin d'occurrences depuis la racine (la pièce comprise). */
  readonly chemin: readonly Id[];
  readonly repere: string | null;
  readonly meta: MetadonneesPiece;
  /** (F08.10) Empreinte des usinages d'assemblage ; `null` sans assemblage. */
  readonly usinages: string | null;
  /** Longueur à l'axe, décalages des extrémités droites compris (m). */
  readonly longueur: number;
  /** Angles de coupe des deux extrémités (°), le plus grand d'abord ; 0 = coupe droite. */
  readonly angles: readonly [number, number];
  /** Milieu de l'axe (monde), pour les étiquettes. */
  readonly milieu: Vec3;
  /**
   * (Revue de #128) Occurrence ou parent mis à l'échelle : la pièce rendue ne correspond plus à ses métadonnées. Sa
   * longueur est mesurée le long de l'axe transformé ; sa masse n'est pas évaluée (section déformée possible).
   */
  readonly miseAEchelle: boolean;
}

/** Motif de la masse d'une ligne, structuré (l'interface le traduit ; les sources sont des données). */
export type MotifMasse =
  | { readonly genre: "sans-source" }
  | { readonly genre: "recoupee" }
  | { readonly genre: "assemblee" }
  | { readonly genre: "echelle" }
  | { readonly genre: "catalogue"; readonly source: string; readonly edition: string; readonly page?: string }
  | { readonly genre: "volumique"; readonly source: string };

export interface LigneDebit {
  readonly cle: string;
  readonly reperes: readonly string[];
  readonly designation: string;
  readonly nombre: number;
  readonly longueurUnitaire: number;
  readonly longueurTotale: number;
  readonly angles: readonly [number, number];
  readonly source: SourceSection;
  /** Masse totale de la ligne (kg), ou `null` (« non évaluée ») avec son motif. */
  readonly masse: number | null;
  readonly origineMasse: string;
  readonly motifMasse: MotifMasse;
  readonly miseAEchelle: boolean;
  /** Identifiants exacts des occurrences de la ligne (la sélection depuis la liste n'en ajoute aucune autre). */
  readonly occurrences: readonly Id[];
  readonly chemins: readonly (readonly Id[])[];
}

/** Longueur d'une pièce à l'axe : longueur de l'arête plus les allongements des extrémités coupées droit. */
export function longueurPiece(meta: MetadonneesPiece): number {
  return meta.longueur + (meta.coupeDebut ? 0 : meta.placement.decalageDebut) + (meta.coupeFin ? 0 : meta.placement.decalageFin);
}

const colonne = (W: Matrice4, j: number): Vec3 => v3(W[j] ?? 0, W[4 + j] ?? 0, W[8 + j] ?? 0);
/** Partie linéaire orthonormée (rotation, symétrie) : sans mise à l'échelle. */
function orthonorme(W: Matrice4): boolean {
  const c = [colonne(W, 0), colonne(W, 1), colonne(W, 2)] as const;
  const tol = 1e-6;
  return c.every((v) => Math.abs(len(v) - 1) <= tol) && Math.abs(dot(c[0], c[1])) <= tol && Math.abs(dot(c[0], c[2])) <= tol && Math.abs(dot(c[1], c[2])) <= tol;
}

/** Pièces du modèle (imbrications comprises) ; portée « sélection » : sous les occurrences de la racine données. */
export function piecesDuModele(m: Modele, o: Pick<OptionsDebit, "portee" | "selection"> = { portee: "tout" }): PieceDebit[] {
  const r: PieceDebit[] = [];
  const retenues = o.portee === "selection" ? new Set(o.selection ?? []) : null;
  const parcourir = (c: Contexte, M: Matrice4, chemin: readonly Id[], profondeur: number): void => {
    if (profondeur > 32) return;
    for (const occ of Object.values(c.occurrences)) {
      if (chemin.length === 0 && retenues && !retenues.has(occ.id)) continue;
      const d = m.definitions[occ.definition];
      if (!d) continue;
      const W = composer(M, occ.transformation);
      const ch = [...chemin, occ.id];
      if (d.piece) {
        const meta = d.piece;
        const a = [meta.coupeDebut?.angle ?? 0, meta.coupeFin?.angle ?? 0].sort((x, y) => y - x) as [number, number];
        const echelle = !orthonorme(W);
        const longueur = (longueurPiece(meta) + ajoutDebitBois(d).longueur) * (echelle ? len(colonne(W, 0)) : 1);
        r.push({ occurrence: occ.id, chemin: ch, repere: occ.repere ?? null, meta, usinages: signatureAssemblages(d), longueur, angles: a, milieu: appliquer(W, v3(meta.longueur / 2, 0, 0)), miseAEchelle: echelle });
      } else parcourir(d.contenu, W, ch, profondeur + 1);
    }
  };
  parcourir(m.racine, IDENTITE, [], 0);
  return r;
}

const cleSource = (s: SourceSection) => (s.genre === "saisie" ? ["saisie"] : ["catalogue", s.source, s.edition, s.page ?? "", s.ligne ?? ""]);
const arrondi = (x: number, pas: number) => Math.round(x / pas) * pas;

/** Motif de la masse en français (CSV, données du projet). */
export function texteMotifMasse(m: MotifMasse): string {
  switch (m.genre) {
    case "sans-source":
      return `${NON_EVALUEE} : ni masse linéique sourcée, ni masse volumique déclarée avec sa source`;
    case "recoupee":
      return `${NON_EVALUEE} : pièce recoupée par un profil`;
    case "assemblee":
      return `${NON_EVALUEE} : pièce usinée par un assemblage`;
    case "echelle":
      return `${NON_EVALUEE} : pièce mise à l'échelle (sa section peut ne plus être celle de la source)`;
    case "catalogue":
      return `masse linéique du catalogue (${m.source}, ${m.edition}${m.page ? `, p. ${m.page}` : ""})`;
    case "volumique":
      return `masse volumique déclarée (${m.source})`;
  }
}

/** Lignes de la liste de débit, dans l'ordre : désignation, puis longueur décroissante. */
export function listeDebit(m: Modele, o: OptionsDebit = { portee: "tout" }): LigneDebit[] {
  const groupes = new Map<string, PieceDebit[]>();
  for (const p of piecesDuModele(m, o)) {
    const cle = JSON.stringify([p.meta.designation, p.meta.section, cleSource(p.meta.source), arrondi(p.longueur, 1e-9), arrondi(p.angles[0], 1e-6), arrondi(p.angles[1], 1e-6), !!p.meta.coupesProfil, p.miseAEchelle, ...(p.usinages ? [p.usinages] : [])]);
    const g = groupes.get(cle);
    if (g) g.push(p);
    else groupes.set(cle, [p]);
  }
  const lignes: LigneDebit[] = [];
  for (const [cle, ps] of groupes) {
    const p0 = ps[0] as PieceDebit;
    const total = ps.reduce((s, p) => s + p.longueur, 0);
    const src = p0.meta.source;
    let masse: number | null = null;
    let motifMasse: MotifMasse = { genre: "sans-source" };
    if (p0.usinages) motifMasse = { genre: "assemblee" };
    else if (p0.meta.coupesProfil) motifMasse = { genre: "recoupee" };
    else if (p0.miseAEchelle) motifMasse = { genre: "echelle" };
    else if (src.genre === "catalogue" && typeof src.masseLineique === "number" && src.masseLineique > 0) {
      masse = src.masseLineique * total;
      motifMasse = { genre: "catalogue", source: src.source, edition: src.edition, ...(src.page ? { page: src.page } : {}) };
    } else if (o.masseVolumique && o.masseVolumique.valeur > 0 && o.masseVolumique.source.trim() !== "") {
      masse = aireSection(p0.meta.section) * total * o.masseVolumique.valeur;
      motifMasse = { genre: "volumique", source: o.masseVolumique.source.trim() };
    }
    const origineMasse = texteMotifMasse(motifMasse);
    lignes.push({
      cle,
      reperes: [...new Set(ps.map((p) => p.repere).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true })),
      designation: p0.meta.designation,
      nombre: ps.length,
      longueurUnitaire: p0.longueur,
      longueurTotale: total,
      angles: p0.angles,
      source: src,
      masse,
      origineMasse,
      motifMasse,
      miseAEchelle: p0.miseAEchelle,
      occurrences: ps.map((p) => p.occurrence),
      chemins: ps.map((p) => p.chemin),
    });
  }
  return lignes.sort((a, b) => a.designation.localeCompare(b.designation, "fr", { numeric: true }) || b.longueurUnitaire - a.longueurUnitaire);
}

export type ColonneDebit = "reperes" | "designation" | "nombre" | "longueurUnitaire" | "longueurTotale" | "angles" | "source" | "masse";

/** Tri par colonne (stable) ; « non évaluée » toujours en dernier. */
export function trierDebit(lignes: readonly LigneDebit[], colonne: ColonneDebit, sens: 1 | -1 = 1): LigneDebit[] {
  const val = (l: LigneDebit): string | number | null =>
    colonne === "reperes" ? l.reperes.join(", ") : colonne === "designation" ? l.designation : colonne === "source" ? texteSourceDebit(l.source) : colonne === "angles" ? l.angles[0] * 1000 + l.angles[1] : colonne === "masse" ? l.masse : l[colonne];
  return [...lignes].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", { numeric: true })) * sens;
  });
}

/** Source lisible : « saisie » ou « source, édition, p. page, ligne n ». */
export function texteSourceDebit(s: SourceSection): string {
  if (s.genre === "saisie") return "saisie";
  return [s.source, s.edition, s.page ? `p. ${s.page}` : null, s.ligne ? `ligne ${s.ligne}` : null].filter(Boolean).join(", ");
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const cellule = (v: string | number | null) => (v === null ? `"${NON_EVALUEE}"` : typeof v === "number" ? String(v) : `"${v.replace(/"/g, '""')}"`);

/** En-têtes du CSV de la liste des profilés (gabarit de fichier, en français). */
export const ENTETES_DEBIT_PROFILES: readonly string[] = ["Repère(s)", "Désignation", "Nombre (u)", "Longueur unitaire (m)", "Longueur totale (m)", "Angles de coupe (°)", "Source", "Masse (kg)"];

/**
 * Cellules de la liste des profilés : source unique du CSV et du débit imprimable (Skrine). Les nombres restent des
 * nombres (arrondis au millième), une masse absente vaut `null` (non évaluée), la source reste structurée pour être
 * écrite par l'appelant. Pied : nombre de lignes, pièces et longueur totale.
 */
export function cellulesDebit(lignes: readonly LigneDebit[]): {
  readonly lignes: readonly (readonly [string, string, number, number, number, string, SourceSection, number | null])[];
  readonly total: { readonly lignes: number; readonly pieces: number; readonly longueur: number };
} {
  return {
    lignes: lignes.map((l) => [l.reperes.join(", "), l.designation, l.nombre, r3(l.longueurUnitaire), r3(l.longueurTotale), `${r3(l.angles[0])} / ${r3(l.angles[1])}`, l.source, l.masse === null ? null : r3(l.masse)] as const),
    total: { lignes: lignes.length, pieces: lignes.reduce((s, l) => s + l.nombre, 0), longueur: r3(lignes.reduce((s, l) => s + l.longueurTotale, 0)) },
  };
}

/** CSV de la liste (comme l'Atelier) : BOM, séparateur « ; », point décimal, en-tête avec unités, ligne de total. */
export function csvDebit(lignes: readonly LigneDebit[]): string {
  const c = cellulesDebit(lignes);
  const corps = c.lignes.map(([r, d, n, u, lt, a, src, m]) => [r, d, n, u, lt, a, texteSourceDebit(src), m].map(cellule).join(";"));
  const total = ["Total", `${c.total.lignes} ligne(s)`, c.total.pieces, "", c.total.longueur, "", "", ""].map((v) => (v === "" ? "" : cellule(v))).join(";");
  return "\ufeff" + [ENTETES_DEBIT_PROFILES.map((x) => cellule(x)).join(";"), ...corps, total].join("\r\n") + "\r\n";
}

/**
 * Repères d'une renumérotation (lot L14) : préfixe et numéro de départ, dans l'ordre des lignes données ; toutes les
 * occurrences d'une ligne reçoivent le même repère.
 */
export function reperesRenumerotes(lignes: readonly LigneDebit[], prefixe: string, depart: number): { occurrence: Id; repere: string }[] {
  const r: { occurrence: Id; repere: string }[] = [];
  lignes.forEach((l, i) => {
    for (const o of l.occurrences) r.push({ occurrence: o, repere: `${prefixe}${depart + i}` });
  });
  return r;
}

/**
 * Étiquettes des lignes (revue de #128) : une par pièce physique, retrouvée par son **chemin** complet — deux instances
 * d'un même composant portent le même identifiant d'occurrence imbriquée, chacune reçoit pourtant son étiquette.
 */
export function etiquettesDebit(m: Modele, lignes: readonly LigneDebit[]): { occurrence: Id; position: Vec3; texte: string }[] {
  const parChemin = new Map(piecesDuModele(m).map((p) => [p.chemin.join("/"), p] as const));
  return lignes.flatMap((l) => l.chemins).flatMap((c) => {
    const p = parChemin.get(c.join("/"));
    return p ? [{ occurrence: p.occurrence, position: p.milieu, texte: p.repere ?? "?" }] : [];
  });
}

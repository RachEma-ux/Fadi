/**
 * Tables de correspondance (CPT-328 / CPT-329, D-GD-29) : l'application ne porte aucune correspondance en dur. Les tables
 * vivent en base (`geodata_correspondances`), chargées depuis des fichiers sourcés du dossier des sources
 * (`correspondances/*.csv`), eux-mêmes archivés tels quels (`geodata_fichiers`), et lues par l'API.
 *
 * Ce module est pur : il lit et valide un fichier de correspondances, puis met en forme les lignes lues en base pour
 * leurs deux usages (agrégats publiés FeenWay, compléments des douars du HCP). Aucune valeur n'y est fournie.
 *
 * Source d'une ligne : celle de son fichier d'origine ; une correspondance arrêtée par Fadi lui-même porte la source
 * « choix de Fadi » (`SOURCE_CHOIX_FADI`), jamais celle de l'éditeur dont elle lit les termes.
 */
import { lireCsvLignes } from "./decoupage.js";
import { TRANSACTIONS_PRIX, TYPES_BIEN, type TransactionPrix, type TypeBien } from "./prix/types.js";
import type { NiveauGeoAgregat } from "./prix/agregats-publies.js";

/** Domaines admis (liste fermée, aussi contrôlée par la base et par l'API). */
export const DOMAINES_CORRESPONDANCE = [
  "feenway.type_bien", "feenway.transaction", "feenway.niveau", "feenway.unite", "hcp.douars.colonne", "hcp.douars.type",
] as const;
export type DomaineCorrespondance = (typeof DOMAINES_CORRESPONDANCE)[number];
export const estDomaineCorrespondance = (x: unknown): x is DomaineCorrespondance =>
  typeof x === "string" && (DOMAINES_CORRESPONDANCE as readonly string[]).includes(x);

/** Source d'une correspondance arrêtée par Fadi (jamais attribuée à l'éditeur dont elle lit les termes). */
export const SOURCE_CHOIX_FADI = "choix de Fadi";

/** En-tête exigé d'un fichier de correspondances. */
export const ENTETES_CORRESPONDANCES = ["domaine", "cle", "tableau", "valeur", "libelle", "unite", "ordre", "source"] as const;

/** Niveaux géographiques des agrégats publiés (vocabulaire du modèle, pas une donnée). */
export const NIVEAUX_GEO_AGREGAT: readonly NiveauGeoAgregat[] = ["ville", "quartier-commercial"];
/** Tableaux d'unités attendues d'une transaction : prix médian, prix médian au m². */
export const TABLEAUX_UNITES = ["unite", "unite-m2"] as const;
/** Unités d'affichage d'une colonne de douars. */
export const UNITES_DOUARS = ["pourcent", "nombre", "km"] as const;
export type UniteDouar = (typeof UNITES_DOUARS)[number];

/** Une ligne de correspondance, telle qu'en fichier et en base (`tableau` vide = aucun tableau). */
export interface LigneCorrespondance {
  readonly domaine: DomaineCorrespondance;
  readonly cle: string;
  readonly tableau: string;
  readonly valeur: string;
  readonly libelle: string;
  readonly unite: string;
  readonly ordre: number;
  readonly source: string;
}

export interface RefusCorrespondance { readonly ligne: number; readonly motif: string }

export type LectureCorrespondances =
  | { readonly ok: true; readonly lignes: readonly LigneCorrespondance[]; readonly domaines: readonly DomaineCorrespondance[] }
  | { readonly ok: false; readonly refus: readonly RefusCorrespondance[] };

/** Clé d'unicité d'une ligne : (domaine, clé, tableau). */
export const cleCorrespondance = (l: Pick<LigneCorrespondance, "domaine" | "cle" | "tableau">) => `${l.domaine}\u0000${l.cle}\u0000${l.tableau}`;

/**
 * Lit et valide un fichier de correspondances (CSV, en-tête `ENTETES_CORRESPONDANCES`). Tout ou rien : une seule ligne
 * refusée refuse le fichier entier, avec chaque refus cité (ligne physique, motif). Contrôles : domaine de la liste
 * fermée, clé et source présentes, ordre entier, unicité (domaine, clé, tableau), et selon le domaine : type de bien,
 * transaction ou niveau du vocabulaire du modèle ; unité attendue rattachée à une transaction et à un tableau d'unités ;
 * colonne de douars avec tableau, libellé et unité d'affichage ; type de douar avec libellé.
 */
export function lireFichierCorrespondances(texte: string): LectureCorrespondances {
  const enregistrements = lireCsvLignes(texte);
  const refus: RefusCorrespondance[] = [];
  if (!enregistrements.length) return { ok: false, refus: [{ ligne: 1, motif: "fichier vide" }] };
  const presentes = new Set(Object.keys(enregistrements[0]!.valeurs));
  const manquantes = ENTETES_CORRESPONDANCES.filter((c) => !presentes.has(c));
  if (manquantes.length) return { ok: false, refus: [{ ligne: 1, motif: `${manquantes.length < 2 ? "colonne manquante" : "colonnes manquantes"} : ${manquantes.join(", ")}` }] };

  const lignes: LigneCorrespondance[] = [];
  const vues = new Set<string>();
  for (const e of enregistrements) {
    const v = (c: (typeof ENTETES_CORRESPONDANCES)[number]) => (e.valeurs[c] ?? "").trim();
    const motifs: string[] = [];
    const domaine = v("domaine");
    if (!estDomaineCorrespondance(domaine)) motifs.push(`domaine inconnu « ${domaine} »`);
    if (!v("cle")) motifs.push("clé absente");
    if (!v("source")) motifs.push("source absente");
    if (!/^\d+$/.test(v("ordre"))) motifs.push("ordre non entier");
    if (estDomaineCorrespondance(domaine)) motifs.push(...controlerDomaine(domaine, v));
    if (motifs.length) { refus.push({ ligne: e.ligneFichier, motif: motifs.join(" ; ") }); continue; }
    const l: LigneCorrespondance = {
      domaine: domaine as DomaineCorrespondance, cle: v("cle"), tableau: v("tableau"), valeur: v("valeur"),
      libelle: v("libelle"), unite: v("unite"), ordre: Number(v("ordre")), source: v("source"),
    };
    const k = cleCorrespondance(l);
    if (vues.has(k)) { refus.push({ ligne: e.ligneFichier, motif: "ligne en double (domaine, clé, tableau)" }); continue; }
    vues.add(k);
    lignes.push(l);
  }
  if (refus.length) return { ok: false, refus };
  return { ok: true, lignes, domaines: DOMAINES_CORRESPONDANCE.filter((d) => lignes.some((l) => l.domaine === d)) };
}

function controlerDomaine(d: DomaineCorrespondance, v: (c: (typeof ENTETES_CORRESPONDANCES)[number]) => string): string[] {
  switch (d) {
    case "feenway.type_bien":
      return (TYPES_BIEN as readonly string[]).includes(v("valeur")) ? [] : [`type de bien inconnu « ${v("valeur")} »`];
    case "feenway.transaction":
      return (TRANSACTIONS_PRIX as readonly string[]).includes(v("valeur")) ? [] : [`transaction inconnue « ${v("valeur")} »`];
    case "feenway.niveau":
      return (NIVEAUX_GEO_AGREGAT as readonly string[]).includes(v("valeur")) ? [] : [`niveau inconnu « ${v("valeur")} »`];
    case "feenway.unite": {
      const m: string[] = [];
      if (!(TRANSACTIONS_PRIX as readonly string[]).includes(v("cle"))) m.push(`transaction inconnue « ${v("cle")} »`);
      if (!(TABLEAUX_UNITES as readonly string[]).includes(v("tableau"))) m.push(`tableau d'unités inconnu « ${v("tableau")} »`);
      if (!v("valeur")) m.push("unité attendue absente");
      return m;
    }
    case "hcp.douars.type":
      return v("libelle") ? [] : ["libellé absent"];
    case "hcp.douars.colonne": {
      const m: string[] = [];
      if (!v("tableau")) m.push("tableau absent");
      if (!v("libelle")) m.push("libellé absent");
      if (!(UNITES_DOUARS as readonly string[]).includes(v("unite"))) m.push(`unité d'affichage inconnue « ${v("unite")} »`);
      return m;
    }
  }
}

/** Correspondances d'un baromètre FeenWay, mises en forme pour `lireAgregatsFeenway`. */
export interface CorrespondancesFeenway {
  /** Type de bien publié (clé normalisée : minuscules, espaces simples) → type Fadi. */
  readonly typesBien: Readonly<Record<string, TypeBien>>;
  /** Transaction publiée (majuscules) → transaction Fadi. */
  readonly transactions: Readonly<Record<string, TransactionPrix>>;
  /** Niveau géographique publié → niveau Fadi. */
  readonly niveaux: Readonly<Record<string, NiveauGeoAgregat>>;
  /** Unités attendues par transaction : prix médian, prix médian au m². */
  readonly unites: Readonly<Record<TransactionPrix, { readonly unite: string; readonly uniteM2: string }>>;
}

const normaliserType = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Met en forme les lignes FeenWay lues en base. `null` quand une table manque (aucun type, aucune transaction, aucun
 * niveau, ou une unité attendue absente pour une transaction) : l'import est alors refusé, rien n'est deviné.
 */
export function correspondancesFeenway(lignes: readonly Pick<LigneCorrespondance, "domaine" | "cle" | "tableau" | "valeur">[]): CorrespondancesFeenway | null {
  const typesBien: Record<string, TypeBien> = {};
  const transactions: Record<string, TransactionPrix> = {};
  const niveaux: Record<string, NiveauGeoAgregat> = {};
  const unites: Partial<Record<TransactionPrix, { unite?: string; uniteM2?: string }>> = {};
  for (const l of lignes) {
    if (l.domaine === "feenway.type_bien" && (TYPES_BIEN as readonly string[]).includes(l.valeur)) typesBien[normaliserType(l.cle)] = l.valeur as TypeBien;
    else if (l.domaine === "feenway.transaction" && (TRANSACTIONS_PRIX as readonly string[]).includes(l.valeur)) transactions[l.cle.toUpperCase()] = l.valeur as TransactionPrix;
    else if (l.domaine === "feenway.niveau" && (NIVEAUX_GEO_AGREGAT as readonly string[]).includes(l.valeur)) niveaux[l.cle] = l.valeur as NiveauGeoAgregat;
    else if (l.domaine === "feenway.unite" && (TRANSACTIONS_PRIX as readonly string[]).includes(l.cle) && l.valeur) {
      const t = l.cle as TransactionPrix;
      const u = (unites[t] ??= {});
      if (l.tableau === "unite") u.unite = l.valeur;
      else if (l.tableau === "unite-m2") u.uniteM2 = l.valeur;
    }
  }
  if (!Object.keys(typesBien).length || !Object.keys(transactions).length || !Object.keys(niveaux).length) return null;
  const completes = {} as Record<TransactionPrix, { unite: string; uniteM2: string }>;
  for (const t of TRANSACTIONS_PRIX) {
    const u = unites[t];
    if (!u?.unite || !u.uniteM2) return null;
    completes[t] = { unite: u.unite, uniteM2: u.uniteM2 };
  }
  return { typesBien, transactions, niveaux, unites: completes };
}

/** Clé normalisée d'un type de bien publié, telle que `correspondancesFeenway` l'indexe. */
export const cleTypeBienPublie = normaliserType;

/** Un tableau de compléments des douars : titre, puis colonnes de l'annexe dans l'ordre du fichier. */
export interface TableauDouars {
  readonly titre: string;
  readonly colonnes: readonly { readonly cle: string; readonly libelle: string; readonly unite: UniteDouar }[];
}

/**
 * Tableaux des compléments des douars (D-GD-43) depuis les lignes `hcp.douars.colonne` lues en base : groupés par
 * tableau, tableaux et colonnes rangés par ordre (puis clé). Liste vide quand la table n'est pas chargée.
 */
export function tableauxDouars(lignes: readonly Pick<LigneCorrespondance, "domaine" | "cle" | "tableau" | "libelle" | "unite" | "ordre">[]): TableauDouars[] {
  const retenues = lignes
    .filter((l) => l.domaine === "hcp.douars.colonne" && l.tableau && l.libelle && (UNITES_DOUARS as readonly string[]).includes(l.unite))
    .slice()
    .sort((a, b) => a.ordre - b.ordre || a.cle.localeCompare(b.cle));
  const parTableau = new Map<string, { cle: string; libelle: string; unite: UniteDouar }[]>();
  for (const l of retenues) {
    const c = parTableau.get(l.tableau) ?? [];
    c.push({ cle: l.cle, libelle: l.libelle, unite: l.unite as UniteDouar });
    parTableau.set(l.tableau, c);
  }
  return [...parTableau].map(([titre, colonnes]) => ({ titre, colonnes }));
}

/**
 * X-392 : libellés des types de douar (valeur publiée dans l'annexe → libellé) depuis les lignes `hcp.douars.type` lues
 * en base. Objet vide quand la table n'est pas chargée : la valeur publiée est alors montrée telle quelle.
 */
export function typesDouar(lignes: readonly Pick<LigneCorrespondance, "domaine" | "cle" | "libelle">[]): Readonly<Record<string, string>> {
  const r: Record<string, string> = {};
  for (const l of lignes) if (l.domaine === "hcp.douars.type" && l.cle && l.libelle) r[l.cle] = l.libelle;
  return r;
}

/**
 * Débit des panneaux (famille F08, lot 1 ; maquettes `f08-lot1a-debit-panneaux.png` et `f08-lot1b-export-decoupe.png`).
 * Pur : ni React, ni DOM.
 *
 * Les pièces panneau (occurrences dont la définition porte `panneau`, imbrications comprises) sont groupées par **cotes
 * finies**, **matière**, **chants** et **fil** : deux pièces de noms différents vont sur la même ligne, la désignation
 * retenue est celle de la première. La cote de débit est celle du lot 0 (cote finie moins les chants) ; rien d'autre
 * n'est supposé : ni chute, ni surcote, ni prix. Les totaux par matière donnent la surface des **cotes de débit** ; le
 * format brut et la source de la matière sont saisis par l'utilisateur, sinon « non évalué ».
 */
import { ajoutDebitBois, signatureAssemblages } from "./assemblages-bois-calcul.js";
import { type Contexte, type Id, type Matrice4, type Modele, IDENTITE, appliquer, composer } from "./geometrie-libre.js";
import { type CotePanneau, type MetadonneesPanneau, COTES_PANNEAU, coteDebit } from "./panneaux-bois.js";
import { type Vec3, dot, len, v3 } from "./vecteur.js";

export const NON_EVALUE = "non évalué";
const TOL = 1e-7;

/** Une pièce panneau relevée dans le modèle. */
export interface PiecePanneau {
  readonly occurrence: Id;
  /** Chemin d'occurrences depuis la racine (la pièce comprise). */
  readonly chemin: readonly Id[];
  readonly repere: string | null;
  /** Nom de l'occurrence, sinon de sa définition. */
  readonly designation: string;
  readonly panneau: MetadonneesPanneau;
  /** (F08.10) Tenons et queues ajoutés aux cotes de débit (m) ; empreinte des usinages, `null` sans assemblage. */
  readonly ajout: { readonly longueur: number; readonly largeur: number };
  readonly usinages: string | null;
  /** Matière de l'occurrence, ou héritée du parent le plus proche ; `null` = aucune. */
  readonly materiau: Id | null;
  /** Centre de la face du dessus (monde), pour les étiquettes. */
  readonly centre: Vec3;
  /** Occurrence ou parent mis à l'échelle : la pièce rendue ne correspond plus à ses cotes déclarées. */
  readonly miseAEchelle: boolean;
}

export interface LignePanneau {
  readonly cle: string;
  readonly reperes: readonly string[];
  readonly designation: string;
  readonly nombre: number;
  /** Cotes finies (m). */
  readonly longueur: number;
  readonly largeur: number;
  readonly epaisseur: number;
  /** Cotes de débit (m). */
  readonly debit: { readonly longueur: number; readonly largeur: number };
  readonly materiau: Id | null;
  readonly chants: MetadonneesPanneau["chants"];
  readonly fil: MetadonneesPanneau["fil"];
  readonly filVerrouille: boolean;
  /** L'épaisseur de la pièce diffère de l'épaisseur déclarée de sa matière (signalé, jamais corrigé). */
  readonly epaisseurDiffere: boolean;
  /**
   * (Revue de #673) Pièce ou parent mis à l'échelle : ses cotes déclarées ne sont plus celles de la pièce rendue. Cotes
   * et surface « non évaluées », ligne écartée des totaux, des chants et du CSV de découpe ; rien n'est supposé.
   */
  readonly miseAEchelle: boolean;
  /** Identifiants exacts des occurrences de la ligne. */
  readonly occurrences: readonly Id[];
  readonly chemins: readonly (readonly Id[])[];
}

/** Totaux d'une matière (maquette 1a). */
export interface TotalMatiere {
  readonly materiau: Id | null;
  /** Épaisseur déclarée de la matière (m), ou `null` (non évaluée). */
  readonly epaisseur: number | null;
  /** Format brut saisi (m), ou `null` (non évalué). */
  readonly format: { readonly longueur: number; readonly largeur: number } | null;
  readonly source: string | null;
  readonly pieces: number;
  /** Somme des surfaces des cotes de débit (m²) ; `null` (non évaluée) si une pièce de la matière est mise à l'échelle. */
  readonly surface: number | null;
}

/** Longueur de chant par matière de chant et épaisseur (maquette 1a). */
export interface TotalChant {
  /** Matière saisie du chant ; `null` = non saisie. */
  readonly matiere: string | null;
  readonly epaisseur: number;
  /** Longueur totale (m) : cote finie du côté chanté, fois le nombre de pièces. */
  readonly longueur: number;
}

const colonne = (W: Matrice4, j: number): Vec3 => v3(W[j] ?? 0, W[4 + j] ?? 0, W[8 + j] ?? 0);
function orthonorme(W: Matrice4): boolean {
  const c = [colonne(W, 0), colonne(W, 1), colonne(W, 2)] as const;
  const tol = 1e-6;
  return c.every((v) => Math.abs(len(v) - 1) <= tol) && Math.abs(dot(c[0], c[1])) <= tol && Math.abs(dot(c[0], c[2])) <= tol && Math.abs(dot(c[1], c[2])) <= tol;
}

/** Pièces panneau du modèle (imbrications comprises) ; portée « sélection » : sous les occurrences de la racine données. */
export function panneauxDuModele(m: Modele, o: { readonly portee: "tout" | "selection"; readonly selection?: readonly Id[] } = { portee: "tout" }): PiecePanneau[] {
  const r: PiecePanneau[] = [];
  const retenues = o.portee === "selection" ? new Set(o.selection ?? []) : null;
  const parcourir = (c: Contexte, M: Matrice4, chemin: readonly Id[], matiere: Id | null, profondeur: number): void => {
    if (profondeur > 32) return;
    for (const occ of Object.values(c.occurrences)) {
      if (chemin.length === 0 && retenues && !retenues.has(occ.id)) continue;
      const d = m.definitions[occ.definition];
      if (!d) continue;
      const W = composer(M, occ.transformation);
      const ch = [...chemin, occ.id];
      const mat = occ.materiau ?? matiere;
      if (d.panneau) {
        const p = d.panneau;
        const centre = appliquer(W, appliquer(p.repere ?? IDENTITE, v3(p.longueur / 2, p.largeur / 2, p.epaisseur)));
        r.push({ occurrence: occ.id, chemin: ch, repere: occ.repere ?? null, designation: (occ.nom ?? "").trim() || d.nom, panneau: p, ajout: ajoutDebitBois(d), usinages: signatureAssemblages(d), materiau: mat, centre, miseAEchelle: !orthonorme(W) });
      } else parcourir(d.contenu, W, ch, mat, profondeur + 1);
    }
  };
  parcourir(m.racine, IDENTITE, [], null, 0);
  return r;
}

/**
 * Réservations de quincaillerie (Skrine, M2 : tringle de penderie, paire de coulisses) : groupes `reservation-bois/1`,
 * comptés par genre et par occurrence physique, jamais comme panneaux. Référence et prix restent « non évalués ».
 */
export interface LigneReservationBois {
  readonly genre: "tringle" | "coulisses";
  readonly nombre: number;
}
export function reservationsBoisDuModele(m: Modele, o: { readonly portee: "tout" | "selection"; readonly selection?: readonly Id[] } = { portee: "tout" }): LigneReservationBois[] {
  const n = { tringle: 0, coulisses: 0 };
  const retenues = o.portee === "selection" ? new Set(o.selection ?? []) : null;
  const parcourir = (c: Contexte, chemin: number, profondeur: number): void => {
    if (profondeur > 32) return;
    for (const occ of Object.values(c.occurrences)) {
      if (chemin === 0 && retenues && !retenues.has(occ.id)) continue;
      const d = m.definitions[occ.definition];
      if (!d || d.panneau) continue;
      const b = d.donnees?.["bois"] as { readonly format?: unknown; readonly genre?: unknown } | undefined;
      if (b?.format === "reservation-bois/1" && (b.genre === "tringle" || b.genre === "coulisses")) n[b.genre]++;
      else parcourir(d.contenu, chemin + 1, profondeur + 1);
    }
  };
  parcourir(m.racine, 0, 0);
  return (["tringle", "coulisses"] as const).filter((g) => n[g] > 0).map((genre) => ({ genre, nombre: n[genre] }));
}
/** En-têtes du CSV des réservations : un fichier à part du gabarit de découpe. */
export const ENTETES_RESERVATIONS_BOIS: readonly string[] = ["Réservation", "Quantité", "Référence", "Prix"];
const NOMS_RESERVATIONS_CSV = { tringle: "Tringle de penderie", coulisses: "Paire de coulisses" } as const;
/** CSV des réservations (BOM, « ; ») : quantités relevées, référence et prix « non évalués ». */
export function csvReservationsBois(lignes: readonly LigneReservationBois[]): string {
  const corps = lignes.map((l) => [NOMS_RESERVATIONS_CSV[l.genre], String(l.nombre), NON_EVALUE, NON_EVALUE].map(cellule).join(";"));
  return "\ufeff" + [ENTETES_RESERVATIONS_BOIS.join(";"), ...corps].join("\r\n") + "\r\n";
}

const arrondi = (x: number) => Math.round(x / 1e-6) * 1e-6;
const cleChants = (p: MetadonneesPanneau) => COTES_PANNEAU.map((c) => (p.chants[c] ? [c, arrondi(p.chants[c]!.epaisseur), p.chants[c]!.matiere ?? ""] : [c]));

/** Lignes du débit des panneaux, dans l'ordre : matière, puis désignation, puis longueur décroissante. */
export function listeDebitPanneaux(m: Modele, o: { readonly portee: "tout" | "selection"; readonly selection?: readonly Id[] } = { portee: "tout" }): LignePanneau[] {
  const groupes = new Map<string, PiecePanneau[]>();
  for (const p of panneauxDuModele(m, o)) {
    const pn = p.panneau;
    const cle = JSON.stringify([p.materiau, arrondi(pn.longueur), arrondi(pn.largeur), arrondi(pn.epaisseur), cleChants(pn), pn.fil, pn.filVerrouille, p.miseAEchelle, ...(p.usinages ? [p.usinages] : [])]);
    const g = groupes.get(cle);
    if (g) g.push(p);
    else groupes.set(cle, [p]);
  }
  const materiaux = m.annotations?.materiaux ?? {};
  const lignes: LignePanneau[] = [];
  for (const [cle, ps] of groupes) {
    const p0 = ps[0] as PiecePanneau;
    const pn = p0.panneau;
    const epMat = p0.materiau ? materiaux[p0.materiau]?.epaisseur : undefined;
    lignes.push({
      cle,
      reperes: [...new Set(ps.map((p) => p.repere).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true })),
      designation: p0.designation,
      nombre: ps.length,
      longueur: pn.longueur,
      largeur: pn.largeur,
      epaisseur: pn.epaisseur,
      debit: { longueur: coteDebit(pn).longueur + p0.ajout.longueur, largeur: coteDebit(pn).largeur + p0.ajout.largeur },
      materiau: p0.materiau,
      chants: pn.chants,
      fil: pn.fil,
      filVerrouille: pn.filVerrouille,
      epaisseurDiffere: epMat !== undefined && Math.abs(epMat - pn.epaisseur) > TOL,
      miseAEchelle: p0.miseAEchelle,
      occurrences: ps.map((p) => p.occurrence),
      chemins: ps.map((p) => p.chemin),
    });
  }
  const nomMat = (id: Id | null) => (id ? (materiaux[id]?.nom ?? id) : "￿");
  return lignes.sort((a, b) => nomMat(a.materiau).localeCompare(nomMat(b.materiau), "fr", { numeric: true }) || a.designation.localeCompare(b.designation, "fr", { numeric: true }) || b.longueur - a.longueur);
}

export type ColonnePanneau = "reperes" | "designation" | "nombre" | "finie" | "debit" | "materiau" | "chants" | "fil";

/** Tri par colonne (stable). */
export function trierDebitPanneaux(m: Modele, lignes: readonly LignePanneau[], colonne: ColonnePanneau, sens: 1 | -1 = 1): LignePanneau[] {
  const mats = m.annotations?.materiaux ?? {};
  const val = (l: LignePanneau): string | number =>
    colonne === "reperes"
      ? l.reperes.join(", ")
      : colonne === "designation"
        ? l.designation
        : colonne === "nombre"
          ? l.nombre
          : colonne === "finie"
            ? l.longueur * 1e6 + l.largeur * 1e3 + l.epaisseur
            : colonne === "debit"
              ? l.debit.longueur * 1e3 + l.debit.largeur
              : colonne === "materiau"
                ? (l.materiau ? (mats[l.materiau]?.nom ?? l.materiau) : "")
                : colonne === "chants"
                  ? COTES_PANNEAU.map((c) => String(l.chants[c]?.epaisseur ?? 0)).join("|")
                  : `${l.fil}${l.filVerrouille ? "1" : "0"}`;
  return [...lignes].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", { numeric: true })) * sens;
  });
}

/**
 * Millimètres au dixième (maquette 1a) : `approx` vrai quand la cote réelle n'est pas un dixième de millimètre exact
 * (l'interface préfixe alors « ≈ »).
 */
export function mmAuDixieme(x: number, separateur: "." | "," = ","): { readonly texte: string; readonly approx: boolean } {
  const mm = x * 1000;
  const d = Math.round(mm * 10) / 10;
  return { texte: d.toFixed(1).replace(".", separateur), approx: Math.abs(mm - d) > 1e-6 };
}

/** Totaux par matière : épaisseur déclarée, format brut et source saisis, nombre de pièces, surface des cotes de débit. */
export function totauxParMatiere(m: Modele, lignes: readonly LignePanneau[]): TotalMatiere[] {
  const mats = m.annotations?.materiaux ?? {};
  const r = new Map<string, { materiau: Id | null; pieces: number; surface: number | null }>();
  for (const l of lignes) {
    const k = l.materiau ?? "";
    const t = r.get(k) ?? { materiau: l.materiau, pieces: 0, surface: 0 };
    t.pieces += l.nombre;
    t.surface = l.miseAEchelle || t.surface === null ? null : t.surface + l.debit.longueur * l.debit.largeur * l.nombre;
    r.set(k, t);
  }
  return [...r.values()].map((t) => {
    const mat = t.materiau ? mats[t.materiau] : undefined;
    return { ...t, epaisseur: mat?.epaisseur ?? null, format: mat?.format ?? null, source: mat?.source ?? null };
  });
}

/**
 * Longueurs de chant par matière de chant et épaisseur : côtés L1, L2 = longueur finie ; l1, l2 = largeur finie. Les
 * pièces mises à l'échelle sont écartées (longueur non évaluée).
 */
export function chantsParMatiere(lignes: readonly LignePanneau[]): TotalChant[] {
  const r = new Map<string, TotalChant>();
  for (const l of lignes.filter((x) => !x.miseAEchelle))
    for (const c of COTES_PANNEAU) {
      const ch = l.chants[c];
      if (!ch) continue;
      const matiere = ch.matiere?.trim() || null;
      const k = JSON.stringify([matiere, arrondi(ch.epaisseur)]);
      const lg = (c === "L1" || c === "L2" ? l.longueur : l.largeur) * l.nombre;
      const t = r.get(k);
      r.set(k, { matiere, epaisseur: ch.epaisseur, longueur: (t?.longueur ?? 0) + lg });
    }
  return [...r.values()].sort((a, b) => b.epaisseur - a.epaisseur || (a.matiere ?? "").localeCompare(b.matiere ?? "", "fr"));
}

/** Cellule CSV : texte entre guillemets seulement s'il contient « ; », un guillemet ou un saut de ligne. */
const cellule = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const mm1 = (x: number) => (Math.round(x * 10000) / 10).toFixed(1);
const texteChant = (l: LignePanneau, c: CotePanneau) => {
  const ch = l.chants[c];
  return ch ? [ch.matiere?.trim(), mm1(ch.epaisseur)].filter(Boolean).join(" ") : "";
};

/**
 * CSV au gabarit générique d'un service de découpe (maquette 1b) : BOM, séparateur « ; », point décimal, millimètres
 * au dixième. Colonnes : repère, désignation, matière, épaisseur, longueur et largeur de débit, quantité, fil (sens du
 * fil verrouillé, ou « libre »), chant par côté (matière et épaisseur). Les lignes mises à l'échelle ne sont pas exportées :
 * leurs cotes ne sont pas des instructions de découpe valables (revue de #673) ; `lignesExportables` les compte.
 */
export function csvDebitPanneaux(m: Modele, lignes: readonly LignePanneau[]): string {
  const mats = m.annotations?.materiaux ?? {};
  const corps = cellulesDebitPanneaux(lignes, (id) => mats[id]?.nom ?? id).map((l) => l.map(cellule).join(";"));
  return "\ufeff" + [ENTETES_DEBIT_PANNEAUX.join(";"), ...corps].join("\r\n") + "\r\n";
}

/** En-têtes du gabarit de découpe (CSV et débit imprimable, Skrine). */
export const ENTETES_DEBIT_PANNEAUX: readonly string[] = ["Repère", "Désignation", "Matière", "Épaisseur (mm)", "Longueur de débit (mm)", "Largeur de débit (mm)", "Quantité", "Fil", "Chant L1", "Chant L2", "Chant l1", "Chant l2"];

/**
 * Cellules du gabarit de découpe, une ligne par ligne exportable : source unique du CSV et du débit imprimable (Skrine),
 * qui portent donc les mêmes lignes et les mêmes nombres. `nomMatiere` : nom affiché d'une matière (son id à défaut).
 */
export function cellulesDebitPanneaux(lignes: readonly LignePanneau[], nomMatiere: (id: Id) => string): string[][] {
  return lignesExportables(lignes).map((l) => [
    l.reperes.join(", "),
    l.designation,
    l.materiau ? nomMatiere(l.materiau) : "",
    mm1(l.epaisseur),
    mm1(l.debit.longueur),
    mm1(l.debit.largeur),
    String(l.nombre),
    l.filVerrouille ? l.fil : "libre",
    ...COTES_PANNEAU.map((c) => texteChant(l, c)),
  ]);
}

/** Lignes du CSV de découpe : celles dont les cotes sont évaluées (aucune mise à l'échelle). */
export function lignesExportables(lignes: readonly LignePanneau[]): LignePanneau[] {
  return lignes.filter((l) => !l.miseAEchelle);
}

/**
 * Repères d'une renumérotation : préfixe et numéro de départ, dans l'ordre des lignes données. Une occurrence partagée par
 * plusieurs lignes (enfant d'un composant dont les instances portent des matières différentes) garde le repère de la
 * première ligne : le repère appartient à l'occurrence, jamais écrasé en silence par une ligne suivante (revue de #673).
 */
export function reperesPanneauxRenumerotes(lignes: readonly LignePanneau[], prefixe: string, depart: number): { occurrence: Id; repere: string }[] {
  const vus = new Set<Id>();
  return lignes.flatMap((l, i) =>
    l.occurrences.flatMap((o) => {
      if (vus.has(o)) return [];
      vus.add(o);
      return [{ occurrence: o, repere: `${prefixe}${depart + i}` }];
    }),
  );
}

/** Étiquettes : une par pièce physique, retrouvée par son chemin complet, posée au centre de la face du dessus. */
export function etiquettesPanneaux(m: Modele, lignes: readonly LignePanneau[]): { occurrence: Id; position: Vec3; texte: string }[] {
  const parChemin = new Map(panneauxDuModele(m).map((p) => [p.chemin.join("/"), p] as const));
  return lignes.flatMap((l) => l.chemins).flatMap((c) => {
    const p = parChemin.get(c.join("/"));
    return p ? [{ occurrence: p.occurrence, position: p.centre, texte: p.repere ?? "?" }] : [];
  });
}

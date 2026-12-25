/** C3.4 — Attestation de surfaces : ce qu'elle dit d'une catégorie, puis son PDF. Document produit, en français.
 * Le métré, sa règle, sa source et le texte cité viennent du dessin ; Fadi n'en fournit aucun. */
import { type CompositionFeuille, type PrimitiveFeuille, pdfFeuilles, rapportPolicePdf, relirePdf } from "./feuilles.js";
import type { Modele } from "./geometrie-libre.js";
import { dateSuisse } from "./lot-echange.js";
import { type MotifPart, releverSurfaces } from "./planche-c3-surfaces.js";

export const MOTIFS_SURFACE: Readonly<Record<MotifPart, string>> = {
  "contour-ouvert": "contour ouvert",
  "non-horizontal": "face non horizontale",
  "local-supprime": "local supprimé",
};

/** Catégories qui portent au moins une part de métré, dans l'ordre du dessin. */
export const categoriesAttestables = (m: Modele): string[] => [...new Set((releverSurfaces(m)?.parts ?? []).map((p) => p.categorie))];

/** `total` : somme des seuls locaux évalués, `null` si aucun ne l'est ; `partiel` dès qu'un local manque. */
export function releverAttestation(m: Modele, categorie: string) {
  const parts = (releverSurfaces(m)?.parts ?? []).filter((p) => p.categorie === categorie);
  if (!parts.length) return null;
  const lignes = [...parts].sort((a, b) => (a.numero ?? "").localeCompare(b.numero ?? "", "fr", { numeric: true }) || (a.cle < b.cle ? -1 : 1));
  const evalues = lignes.filter((l) => l.retenue !== null);
  const somme = evalues.reduce((s, l) => s + l.retenue!, 0);
  const sources = [...new Set(lignes.map((l) => l.source))].map((source) => ({
    source,
    textes: [...new Set(lignes.flatMap((l) => (l.source === source && l.texte ? [l.texte] : [])))],
  }));
  return {
    categorie, lignes, sources, evalues: evalues.length, nonEvalues: lignes.length - evalues.length,
    total: evalues.length && Number.isFinite(somme) ? somme : null, partiel: evalues.length < lignes.length,
  };
}
export type ReleveAttestation = NonNullable<ReturnType<typeof releverAttestation>>;

const m2 = (n: number) => `${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} m²`;
const pour = (n: number) => `${String(Number(n.toPrecision(12))).replace(".", ",")} %`;

// Chasses de Helvetica (millièmes), du blanc au tilde : les montants s'alignent à droite au dixième de millimètre.
const CHASSES = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
  667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833,
  556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const AUTRES: Readonly<Record<string, number>> = { "\u00a0": 278, "·": 278, "²": 333, "’": 222, "œ": 944, "Œ": 1000, "…": 1000, "—": 1000 };
const largeur = (t: string, taille: number) =>
  ([...t].reduce((s, c) => s + (AUTRES[c] ?? CHASSES[c.normalize("NFD").charCodeAt(0) - 32] ?? 556), 0) / 1000) * taille;

const PAGE = { largeur: 210, hauteur: 297, gauche: 20, droite: 190, haut: 25, bas: 277 } as const;
const COLONNES = { mesuree: 130, part: 152 } as const;

/** Lignes d'un texte dans une largeur (mm). Un mot trop long est coupé, jamais débordant. */
function couper(texte: string, taille: number, max: number): string[] {
  const lignes: string[] = [];
  for (const paragraphe of texte.split(/\r?\n/)) {
    let ligne = "";
    for (const mot of paragraphe.split(/[^\S\u00a0]+/).filter(Boolean)) {
      let reste = mot;
      if (ligne && largeur(`${ligne} ${reste}`, taille) <= max) {
        ligne += ` ${reste}`;
        continue;
      }
      if (ligne) lignes.push(ligne);
      while (largeur(reste, taille) > max) {
        const signes = [...reste];
        let n = signes.length - 1;
        while (n > 1 && largeur(signes.slice(0, n).join(""), taille) > max) n--;
        lignes.push(signes.slice(0, n).join(""));
        reste = signes.slice(n).join("");
      }
      ligne = reste;
    }
    if (ligne) lignes.push(ligne);
  }
  return lignes;
}

export interface OptionsAttestation {
  /** Jalon décrit ; `null` : le dessin au moment de l'émission. */
  readonly jalon: { readonly nom: string; readonly indice: string; readonly date: string } | null;
  readonly date: Date;
  /** SHA-256 du modèle, comme dans le manifeste du paquet. */
  readonly empreinte: string;
}

/** Même relevé et mêmes options, mêmes octets : le serveur refait ce PDF avant de l'accepter. */
export function pdfAttestation(r: ReleveAttestation, o: OptionsAttestation): { readonly ok: true; readonly octets: Uint8Array } | { readonly ok: false; readonly motif: "caracteres" | "pdf" } {
  const pages: PrimitiveFeuille[][] = [[]];
  let y: number = PAGE.haut;
  const place = (h: number) => {
    if (y + h <= PAGE.bas) return false;
    pages.push([]);
    y = PAGE.haut;
    return true;
  };
  const texte = (x: number, t: string, taille: number, reste: { gras?: true; gris?: true; fin?: true } = {}) =>
    pages.at(-1)!.push({ genre: "texte", x: reste.fin ? x - largeur(t, taille) : x, y, taille, texte: t, ...(reste.gras ? { gras: true } : {}), ...(reste.gris ? { gris: true } : {}) });
  const trait = () => pages.at(-1)!.push({ genre: "trait", a: { x: PAGE.gauche, y }, b: { x: PAGE.droite, y }, epaisseur: 0.13 });
  const paragraphe = (t: string, taille = 3.4) => {
    for (const l of couper(t, taille, PAGE.droite - PAGE.gauche)) {
      place(5);
      texte(PAGE.gauche, l, taille);
      y += 5;
    }
    y += 1;
  };
  const entete = () => {
    texte(PAGE.gauche, "Local", 3, { gris: true });
    texte(COLONNES.mesuree, "Mesurée", 3, { gris: true, fin: true });
    texte(COLONNES.part, "Part", 3, { gris: true, fin: true });
    texte(PAGE.droite, "Retenue", 3, { gris: true, fin: true });
    y += 2;
    trait();
    y += 5;
  };

  texte(PAGE.gauche, "Attestation de surfaces", 6, { gras: true });
  y += 9;
  const quand = dateSuisse(o.jalon ? new Date(o.jalon.date) : o.date);
  paragraphe(o.jalon
    ? `Jalon «\u00a0${o.jalon.nom}\u00a0», indice ${o.jalon.indice.trim() || "non évalué"}, ${quand.jour} à ${quand.heure}`
    : `Dessin émis le ${quand.jour} à ${quand.heure}, sans jalon`);
  paragraphe(`Catégorie «\u00a0${r.categorie}\u00a0»`);
  const plusieurs = r.sources.length > 1;
  r.sources.forEach((s, i) => {
    paragraphe(`Source${plusieurs ? ` ${i + 1}` : ""} : ${s.source}`);
    for (const t of s.textes) paragraphe(`Texte cité, saisi dans la Planche : «\u00a0${t}\u00a0»`);
  });
  y += 4;
  place(20);
  entete();
  for (const l of r.lignes) {
    const nom = couper([l.numero, l.nom].filter(Boolean).join(" · ") || "Local supprimé", 3.4, COLONNES.mesuree - PAGE.gauche - 28);
    const hauteur = 5 * (nom.length + (plusieurs ? 1 : 0)) + 3;
    if (place(hauteur)) entete();
    if (l.retenue === null || l.surface === null) texte(PAGE.droite, `Non évalué : ${MOTIFS_SURFACE[l.motif ?? "contour-ouvert"]}`, 3.4, { fin: true });
    else {
      texte(COLONNES.mesuree, m2(l.surface), 3.4, { fin: true });
      texte(COLONNES.part, pour(l.pourcentage), 3.4, { fin: true });
      texte(PAGE.droite, m2(l.retenue), 3.4, { fin: true });
    }
    for (const n of nom) {
      texte(PAGE.gauche, n, 3.4);
      y += 5;
    }
    if (plusieurs) {
      texte(PAGE.gauche, `Source ${r.sources.findIndex((s) => s.source === l.source) + 1}`, 2.8, { gris: true });
      y += 5;
    }
    y -= 2;
    trait();
    y += 5;
  }
  place(19);
  texte(PAGE.gauche, r.partiel ? "Total des locaux évalués" : "Total", 3.6, { gras: true });
  texte(PAGE.droite, r.total === null ? "Non évalué" : m2(r.total), 3.6, { gras: true, fin: true });
  y += 5;
  // Le total additionne les surfaces exactes : s'il diffère de la somme des lignes lues, le document le dit.
  const lue = Math.round(r.lignes.reduce((s, l) => s + (l.retenue === null ? 0 : Number(l.retenue.toFixed(2))), 0) * 100) / 100;
  if (r.total !== null && lue.toFixed(2) !== r.total.toFixed(2)) {
    texte(PAGE.droite, `total des surfaces exactes ; les lignes arrondies donnent ${m2(lue)}`, 3, { gris: true, fin: true });
    y += 5;
  }
  if (r.partiel) {
    texte(PAGE.droite, `${r.total === null ? "" : "partiel : "}${r.nonEvalues} ${r.nonEvalues > 1 ? "locaux non évalués" : "local non évalué"}`, 3.4, { fin: true });
    y += 5;
  }
  y += 6;
  place(46);
  pages.at(-1)!.push({ genre: "cadre", x: PAGE.gauche, y, largeur: PAGE.droite - PAGE.gauche, hauteur: 28, epaisseur: 0.18 });
  y += 5;
  texte(PAGE.gauche + 3, "Nom, date et signature", 3, { gris: true });
  y += 30;
  texte(PAGE.gauche, `Empreinte du contenu : ${o.empreinte}`, 2.5, { gris: true });
  y += 4;
  texte(PAGE.gauche, "La même que dans le manifeste du paquet.", 2.5, { gris: true });

  const compositions: CompositionFeuille[] = pages.map((primitives, i) => ({
    largeur: PAGE.largeur, hauteur: PAGE.hauteur, fenetres: [], echelles: [],
    primitives: pages.length < 2 ? primitives : [...primitives, { genre: "texte", x: PAGE.droite, y: 287, taille: 2.8, texte: `${i + 1} / ${pages.length}`, gris: true, ancre: "fin" }],
  }));
  // Un nom que la police ne sait pas écrire deviendrait « ? » : le document est refusé, jamais faussé.
  if (rapportPolicePdf(compositions).absents.length) return { ok: false, motif: "caracteres" };
  const octets = pdfFeuilles(compositions, "Attestation de surfaces");
  return relirePdf(octets)?.pages.length === compositions.length ? { ok: true, octets } : { ok: false, motif: "pdf" };
}

/** Contenu écrit au rapport de la sortie : « 3 locaux, 1 non évalué ». */
export const detailAttestation = (r: ReleveAttestation): string =>
  `${r.lignes.length} ${r.lignes.length > 1 ? "locaux" : "local"}${r.nonEvalues ? `, ${r.nonEvalues} non évalué${r.nonEvalues > 1 ? "s" : ""}` : ""}`;

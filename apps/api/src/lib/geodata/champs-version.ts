/**
 * Champ environnemental lu depuis la version publiée d'une source raster (E57). Le fichier livré ne porte qu'une
 * description — source, bandes, maille, période de chaque pas — et jamais une valeur : les valeurs viennent du GeoTIFF
 * archivé en base (`geodata_fichiers`), dont l'empreinte doit être celle de la version publiée au moment du chargement.
 *
 * Maille : la moyenne de `agregation` × `agregation` cellules ; dès qu'une cellule source manque, le nœud reste sans valeur
 * (« non évalué »), jamais complété. Un nœud est posé au centre de sa maille, les lignes vont du sud au nord. Les bords sans
 * aucune valeur, communs à tous les pas, ne sont pas gardés. Révision = empreinte de la version et de la description : une
 * version remplacée donne une révision nouvelle. Méthode écrite dans
 * `docs/workstreams/geodata/source-universelle/SU-6/CHAMPS-DEPUIS-VERSION.md`.
 */
import { createHash } from "node:crypto";
import type { ResultatAnalytique } from "@parcours/geodata-model";
import type { Executeur } from "./archive-fichiers.js";
import type { Controle } from "./champs.js";
import { lireGeoTiff } from "./raster.js";

export const METHODE_DEPUIS_VERSION = "SU-6/CHAMPS-DEPUIS-VERSION.md";
/** Seules natures admises ici : le fichier d'un producteur est modélisé ou estimé ; une observation se prouve autrement. */
const NATURES_DECRITES = ["modelled", "estimated"] as const;

export interface PasDecrit { readonly bande: number; readonly debut: string; readonly fin: string }
export interface DescriptionCouche {
  readonly id: string;
  readonly sourceCle: string;
  readonly nature: (typeof NATURES_DECRITES)[number];
  /** Ce que vaut un nœud d'un pas : la couche raster de la version peut montrer autre chose (la somme des mois). */
  readonly grandeur: string;
  readonly unite: string;
  /** Côté, en cellules source, du carré moyenné par nœud (1 : la maille d'origine). */
  readonly agregation: number;
  /** Décimales gardées, plus fines que la précision déclarée de la source. */
  readonly decimales: number;
  readonly pas: readonly PasDecrit[];
}

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const entier = (x: unknown, min: number, max: number): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= min && x <= max;
const ID = /^[A-Za-z0-9_.:-]{1,100}$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export function lireDescriptionCouche(x: unknown, champ: string): Controle<DescriptionCouche> {
  const refus = (c: string, detail: string): Controle<never> => ({ ok: false, champ: c, detail });
  if (!objet(x)) return refus(champ, "objet attendu");
  const { id, sourceCle, nature, grandeur, unite, agregation, decimales, pas } = x;
  if (typeof id !== "string" || !ID.test(id) || typeof sourceCle !== "string" || !ID.test(sourceCle)) return refus(`${champ}.id`, "id et sourceCle : lettres, chiffres, _ . : - (100 au plus)");
  const natureLue = NATURES_DECRITES.find((n) => n === nature);
  if (!natureLue) return refus(`${champ}.nature`, `une de : ${NATURES_DECRITES.join(", ")}`);
  if (typeof grandeur !== "string" || !grandeur.trim() || grandeur.length > 200) return refus(`${champ}.grandeur`, "texte de 1 à 200 caractères");
  if (typeof unite !== "string" || !unite.trim() || unite.length > 40) return refus(`${champ}.unite`, "unité attendue");
  if (!entier(agregation, 1, 50) || !entier(decimales, 0, 6)) return refus(champ, "agregation (1 à 50) et decimales (0 à 6) entières");
  if (!Array.isArray(pas) || !pas.length || pas.length > 500) return refus(`${champ}.pas`, "liste de 1 à 500 pas");
  const lus: PasDecrit[] = [];
  for (const [i, p] of pas.entries()) {
    if (!objet(p) || !entier(p["bande"], 1, 1000) || typeof p["debut"] !== "string" || !JOUR.test(p["debut"]) || typeof p["fin"] !== "string" || !JOUR.test(p["fin"])) {
      return refus(`${champ}.pas[${i}]`, "bande (comptée depuis 1), debut et fin AAAA-MM-JJ attendus");
    }
    lus.push({ bande: p["bande"], debut: p["debut"], fin: p["fin"] });
  }
  return { ok: true, valeur: { id, sourceCle, nature: natureLue, grandeur, unite, agregation, decimales, pas: lus } };
}

export interface VersionSource { readonly id: string; readonly sourceId: string; readonly empreinte: string }

/** Version publiée et publique d'une source (la plus récente) ; null s'il n'y en a pas. */
export async function versionPubliee(ex: Executeur, sourceCle: string): Promise<VersionSource | null> {
  const r = await ex.query<{ id: string; source_id: string; empreinte: string }>(
    `SELECT v.id, v.source_id, v.empreinte FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
      WHERE s.cle = $1 AND v.etat = 'publiee' AND v.espace_id IS NULL ORDER BY v.publiee_le DESC NULLS LAST, v.id LIMIT 1`, [sourceCle]);
  const v = r.rows[0];
  return v ? { id: v.id, sourceId: v.source_id, empreinte: v.empreinte } : null;
}

/** Preuve du champ : la version citée, la méthode écrite et la précision déclarée par la version. */
export function referenceVersion(d: DescriptionCouche, v: VersionSource): ResultatAnalytique {
  const revision = `${v.empreinte.slice(0, 12)}-${createHash("sha256").update(JSON.stringify([v.id, d])).digest("hex").slice(0, 8)}`;
  return {
    id: `champ:${d.id}`, revision, unit: d.unite, nature: d.nature, value: null,
    inputs: [{ datasetId: v.sourceId, versionId: v.id, artifactId: `sha256:${v.empreinte}`, rightsDecisionIds: [`droits:${v.id}`] }],
    methodologyRef: METHODE_DEPUIS_VERSION, qualityReportId: `precision:${v.id}`,
  };
}

interface GrilleLue { readonly largeur: number; readonly hauteur: number; readonly emprise: readonly [number, number, number, number]; readonly nodata: number | null; readonly valeurs: ArrayLike<number> }

/** Moyenne par maille, lignes du sud au nord ; un nœud dont une cellule manque est null. */
export function moyennesParMaille(g: GrilleLue, n: number, decimales: number): { largeur: number; hauteur: number; valeurs: (number | null)[] } {
  if (g.largeur % n || g.hauteur % n) throw new Error(`grille ${g.largeur} × ${g.hauteur} non divisible par ${n}`);
  const largeur = g.largeur / n, hauteur = g.hauteur / n, f = 10 ** decimales;
  const valeurs: (number | null)[] = [];
  for (let j = 0; j < hauteur; j++) {
    const haut = (hauteur - 1 - j) * n;
    for (let i = 0; i < largeur; i++) {
      let somme = 0, complet = true;
      for (let a = 0; a < n && complet; a++) {
        for (let b = 0; b < n; b++) {
          const z = g.valeurs[(haut + a) * g.largeur + i * n + b];
          if (z === undefined || !Number.isFinite(z) || z === g.nodata) { complet = false; break; }
          somme += z;
        }
      }
      valeurs.push(complet ? Math.round((somme / (n * n)) * f) / f : null);
    }
  }
  return { largeur, hauteur, valeurs };
}

/** Couche complète, lue dans le fichier archivé de la version publiée. Toute anomalie est une erreur, rien n'est réparé. */
export async function coucheDepuisVersion(ex: Executeur, d: DescriptionCouche, v: VersionSource): Promise<unknown> {
  const fichier = (await ex.query<{ contenu: Buffer }>("SELECT contenu FROM geodata_fichiers WHERE empreinte = $1 AND source_cle = $2 AND role = 'donnees' ORDER BY retire_le NULLS FIRST, chemin LIMIT 1", [v.empreinte, d.sourceCle])).rows[0];
  if (!fichier) throw new Error(`${d.sourceCle} : le fichier de la version publiée n'est pas archivé en base`);
  let commune: { largeur: number; hauteur: number; emprise: readonly [number, number, number, number] } | null = null;
  const pas: { debut: string; fin: string; valeurs: (number | null)[] }[] = [];
  for (const p of d.pas) {
    const { grille, reechantillonne } = await lireGeoTiff(fichier.contenu, p.bande);
    if (reechantillonne) throw new Error(`${d.sourceCle} : grille trop grande pour être lue sans rééchantillonnage`);
    const m = moyennesParMaille(grille, d.agregation, d.decimales);
    commune ??= { largeur: m.largeur, hauteur: m.hauteur, emprise: grille.emprise };
    pas.push({ debut: p.debut, fin: p.fin, valeurs: m.valeurs });
  }
  const { largeur, hauteur, emprise } = commune!;
  // Bords sans aucune valeur, communs à tous les pas : retirés (la carte et le téléphone portent moins de cellules vides).
  let i0 = largeur, i1 = -1, j0 = hauteur, j1 = -1;
  for (const p of pas) p.valeurs.forEach((z, k) => {
    if (z === null) return;
    const i = k % largeur, j = Math.floor(k / largeur);
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
  });
  if (i1 - i0 < 1 || j1 - j0 < 1) throw new Error(`${d.sourceCle} : aucune maille complète, rien à montrer`);
  const [ouest, sud, est, nord] = emprise;
  const dx = (est - ouest) / largeur, dy = (nord - sud) / hauteur;
  const net = (x: number) => Math.round(x * 1e9) / 1e9;
  const cadre = { width: i1 - i0 + 1, height: j1 - j0 + 1, x0: net(ouest + (i0 + 0.5) * dx), y0: net(sud + (j0 + 0.5) * dy), dx: net(dx), dy: net(dy) };
  const resultat = referenceVersion(d, v);
  return {
    id: d.id, revision: resultat.revision, sorte: "scalaire", grandeur: d.grandeur, unite: d.unite, repere: { crs: "EPSG:4326", axes: "x-est_y-nord" }, resultat,
    pas: pas.map((p) => ({
      instant: `${p.debut}T00:00:00Z`, periode: { debut: p.debut, fin: p.fin },
      grille: { ...cadre, values: p.valeurs.filter((_, k) => { const i = k % largeur, j = Math.floor(k / largeur); return i >= i0 && i <= i1 && j >= j0 && j <= j1; }) },
    })),
  };
}

/** Ce que la version publiée dit d'elle-même : lu à chaque demande, jamais recopié dans la couche ni dans l'interface. */
export interface OrigineChamp {
  readonly versionId: string;
  readonly titre: string;
  readonly grandeur: string;
  readonly palette: string | null;
  readonly periode: string | null;
  readonly producteur: string;
  readonly attribution: string;
  readonly licence: string;
  readonly version: string;
  readonly precision: string | null;
}

/** Origine de chaque version citée, par identifiant de version (première couche de la version). */
export async function originesVersions(ex: Executeur, versionIds: readonly string[]): Promise<Map<string, OrigineChamp>> {
  const origines = new Map<string, OrigineChamp>();
  if (!versionIds.length) return origines;
  const r = await ex.query<{ id: string; titre: string; grandeur: string | null; palette: string | null; periode: string | null; producteur: string; attribution: string; licence: string; libelle: string; precision_donnees: string | null }>(
    `SELECT DISTINCT ON (v.id) v.id, COALESCE(c.titre, s.titre) AS titre, r.description->>'grandeur' AS grandeur, r.description->>'palette' AS palette,
            v.periode, s.producteur, v.attribution, v.licence, v.libelle, v.precision_donnees
       FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
       LEFT JOIN geodata_couches c ON c.version_id = v.id LEFT JOIN geodata_rasters r ON r.couche_id = c.id
      WHERE v.id = ANY($1) ORDER BY v.id, c.id`, [[...new Set(versionIds)]]);
  for (const v of r.rows) origines.set(v.id, {
    versionId: v.id, titre: v.titre, grandeur: v.grandeur ?? v.titre, palette: v.palette, periode: v.periode, producteur: v.producteur,
    attribution: v.attribution, licence: v.licence, version: v.libelle, precision: v.precision_donnees,
  });
  return origines;
}

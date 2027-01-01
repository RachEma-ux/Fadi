/**
 * Traitements de l'import de la Planche (cas 4, étape 7a, D10-F14-027), branchés sur le protocole commun des Workers
 * (`lib/calcul/protocole-worker.ts`, Compute Engine lot B8.3). La même table sert au travailleur
 * `import-planche.worker.ts` et à l'exécution directe, quand le navigateur ne sait pas lancer de Worker module :
 * même code, mêmes résultats. Rien n'est posé ici : le fil principal pose les contenus rendus (`poserImport`) en une
 * seule opération, annulable.
 *
 * Contrat d'avant B8.3 gardé : chaque réponse porte son `genre` (« fini », « fini-scene », « fini-reference »,
 * « trop-gros », « erreur », « etalon », « fbx-lu »), et une lecture impossible est une réponse « erreur » avec son code.
 * Les messages intermédiaires deviennent des progressions : `lu` (triangles annoncés, dans `total`) puis `insertion`.
 *
 * Borne de l'appareil : avant le premier import, un étalonnage construit et pose une gaufre de `TRIANGLES_ETALON`
 * triangles ; le débit mesuré (triangles par seconde) fixe la borne à `BUDGET_IMPORT_S` secondes de travail.
 */
import {
  allegerScene, construireImport, construireScene, deplierSiZip, jonctionsEnT, lireMaillages, lireScene, maillagesPlanche, modeleVide, poserImport,
  poserScene, positionsReference, precisionReference,
  type AxeHaut, type BilanAllegement, type ContenuImporte, type FormatFabricant, type FormatImport, type LectureScene, type MaillageLu,
  type OptionsAllegement, type PrecisionReference, type SceneConstruite,
} from "@parcours/sandbox-planche-model";
import type { Progression } from "../../../lib/calcul/hote-worker";
import type { Traitements } from "../../../lib/calcul/protocole-worker";

export const TRIANGLES_ETALON = 2000;

export const NATURE_ETALONNER = "planche.import.etalonner";
export const NATURE_IMPORTER = "planche.import.importer";
export const NATURE_SCENE = "planche.import.scene";
export const NATURE_REFERENCE = "planche.import.reference";
export const NATURE_LIRE_FBX = "planche.import.lire-fbx";
export const NATURE_LIRE_REFERENCE_FICHIER = "planche.import.lire-reference-fichier";

/** Étapes de progression (identifiants stables, lus par le client). */
export const ETAPE_LU = "lu";
export const ETAPE_INSERTION = "insertion";

export interface DemandeImporter { readonly format: FormatImport; readonly donnees: string | Uint8Array; readonly echelle: number | null; readonly nom: string; readonly borne: number }
/** (Étape 7) Scène d'un format de fabricant : unité et axe vertical confirmés par l'utilisateur. */
export interface DemandeScene { readonly format: FormatFabricant; readonly donnees: Uint8Array; readonly lecture?: LectureScene; readonly echelle: number; readonly axe: AxeHaut; readonly borne: number; readonly alleger?: OptionsAllegement }
export interface DemandeReference { readonly lecture: LectureScene; readonly borne: number }
export interface DemandeLireFbx { readonly donnees: Uint8Array }
export interface DemandeLireReferenceFichier {
  readonly format: FormatImport;
  readonly donnees: Blob | ArrayBuffer;
  readonly archive: boolean;
  /** Mètres par unité choisis à l'écran, pour un IFC qui ne dit pas la sienne. */
  readonly metresParUnite?: number;
}

export type ErreurImport = { readonly genre: "erreur"; readonly code: string; readonly message: string };
export type TropGros = { readonly genre: "trop-gros"; readonly triangles: number; readonly borne: number };
export type ReponseEtalon = { readonly genre: "etalon"; readonly trianglesParSeconde: number };
export type ReponseImporter = { readonly genre: "fini"; readonly contenus: readonly ContenuImporte[]; readonly ignores: number; /** Jonctions en T du fichier ; `null` : non évaluées. */ readonly jonctions: number | null; readonly echelle: number; readonly ms: number } | TropGros | ErreurImport;
export type ReponseScene = { readonly genre: "fini-scene"; readonly scene: SceneConstruite; readonly echelle: number; readonly ms: number; readonly bilan?: BilanAllegement } | TropGros | ErreurImport;
export type FiniReference = PrecisionReference & { readonly genre: "fini-reference"; readonly positions: Float32Array; readonly triangles: number; readonly objets: number; readonly ignores: number };
export type ReponseReference = FiniReference | TropGros | ErreurImport;
export type ReponseLireFbx = { readonly genre: "fbx-lu"; readonly lecture: LectureScene } | ErreurImport;
export type ReponseLireReferenceFichier = ErreurImport | (PrecisionReference & {
  readonly genre: "fichier-reference-lu";
  readonly positions: Float32Array;
  readonly triangles: number;
  readonly echelleFichier: number | null;
});
export type ReponseImport = ReponseEtalon | ReponseImporter | ReponseScene | ReponseReference | ReponseLireFbx | ReponseLireReferenceFichier;

/** Gaufre de n × n cases, deux triangles par case (aucune fusion : cas le plus lent). */
export function gaufre(n: number): MaillageLu {
  const positions: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.push(i, j, ((i * 7 + j * 13) % 5) * 0.1 + i * j * 1e-3);
  const triangles: number[] = [];
  const k = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) triangles.push(k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j), k(i + 1, j + 1), k(i, j + 1));
  return { nom: "étalon", positions, triangles };
}

/** Débit mesuré : construction et pose d'une gaufre (la pose se fait ensuite dans le fil principal, comptée ici aussi). */
export function etalonner(): number {
  const g = gaufre(Math.round(Math.sqrt(TRIANGLES_ETALON / 2)));
  construireImport([g], 1); // mise en route du moteur JavaScript, non comptée
  const t0 = performance.now();
  const c = construireImport([g], 1);
  poserImport(modeleVide(), c.contenus, 0, 1);
  const ms = Math.max(performance.now() - t0, 1);
  return Math.round((g.triangles.length / 3 / ms) * 1000);
}

async function lireFbx(donnees: Uint8Array) {
  const {lireFbxWasm}=await import("./lire-fbx-wasm");
  const actif = await fetch(new URL("./fadi-fbx.wasm",import.meta.url));
  if(!actif.ok)throw new Error("Module FBX indisponible.");
  const module = await WebAssembly.compile(await actif.arrayBuffer());
  return lireFbxWasm(module,donnees);
}

/** Une lecture impossible est une réponse « erreur » avec son code (contrat d'avant B8.3), jamais une exception. */
function enErreur(err: unknown): ErreurImport {
  const code = err && typeof err === "object" && "code" in err && typeof err.code === "string" ? err.code : "illisible";
  return { genre: "erreur", code, message: err instanceof Error ? err.message : String(err) };
}

/** Progression de la construction, au plus toutes les 80 ms (et à la fin). */
function suivreConstruction(progresser: (p: Progression) => void) {
  let dernier = 0;
  return (fait: number, total: number) => {
    const maintenant = performance.now();
    if (maintenant - dernier > 80 || fait === total) {
      dernier = maintenant;
      progresser({ etape: ETAPE_INSERTION, fait, total });
    }
  };
}

async function scene(d: (DemandeScene & { readonly reference?: false }) | (DemandeReference & { readonly reference: true }), progresser: (p: Progression) => void): Promise<ReponseScene | ReponseReference> {
  try {
    const l = d.reference ? d.lecture
      : d.lecture ?? (d.format === "fbx" ? await lireFbx(d.donnees) : lireScene(d.format, await deplierSiZip(d.donnees)));
    // Le serveur a déjà converti les sommets et les poses du STEP en mètres dans le repère Z haut.
    const echelle = d.reference ? 1 : d.echelle;
    const axe = d.reference ? "z" : d.axe;
    const total = l.objets.reduce((n, o) => n + o.triangles.length / 3, 0);
    progresser({ etape: ETAPE_LU, total });
    if (total > d.borne) return { genre: "trop-gros", triangles: total, borne: d.borne };
    const t0 = performance.now();
    const construite = construireScene(l, echelle, axe, suivreConstruction(progresser));
    // F15, lot 2 : alléger à l'import (réduction de chaque objet sous l'écart admis), dans le même travailleur.
    if (d.reference) {
      // Cette Planche de calcul ne sort jamais du travailleur. La pose réelle ne crée qu'une référence verrouillée.
      const temporaire = poserScene(modeleVide(), construite, 1);
      const { positions, triangles } = positionsReference(maillagesPlanche(temporaire.modele));
      return { genre: "fini-reference", positions, triangles, ...precisionReference(positions), objets: temporaire.objets, ignores: temporaire.ignores };
    }
    if (d.alleger) {
      const allegement = allegerScene(construite, d.alleger);
      return { genre: "fini-scene", scene: allegement.scene, echelle, ms: performance.now() - t0, bilan: allegement.bilan };
    }
    return { genre: "fini-scene", scene: construite, echelle, ms: performance.now() - t0 };
  } catch (err) {
    return enErreur(err);
  }
}

async function lireReferenceFichier(d: DemandeLireReferenceFichier): Promise<ReponseLireReferenceFichier> {
  try {
    const octets = new Uint8Array(d.donnees instanceof ArrayBuffer ? d.donnees : await d.donnees.arrayBuffer());
    const lu = lireMaillages(d.format, d.archive ? await deplierSiZip(octets) : octets, d.metresParUnite);
    const { positions, triangles } = positionsReference(lu.maillages);
    if (triangles === 0) return { genre: "erreur", code: "vide", message: "Aucun triangle dans ce fichier." };
    return { genre: "fichier-reference-lu", positions, triangles, echelleFichier: lu.echelleFichier, ...precisionReference(positions) };
  } catch (err) {
    return enErreur(err);
  }
}

/** Tampons transférés de la représentation d'une référence (positions, et source en double précision). */
function tamponsReference(r: ReponseReference | ReponseLireReferenceFichier): Transferable[] {
  if (r.genre !== "fini-reference" && r.genre !== "fichier-reference-lu") return [];
  const tampons: Transferable[] = [];
  if (r.positions.buffer instanceof ArrayBuffer) tampons.push(r.positions.buffer);
  if (r.source?.buffer instanceof ArrayBuffer && r.source.buffer !== r.positions.buffer) tampons.push(r.source.buffer);
  return tampons;
}

export const TRAITEMENTS_IMPORT: Traitements = {
  [NATURE_ETALONNER]: { executer: (): ReponseEtalon => ({ genre: "etalon", trianglesParSeconde: etalonner() }) },
  [NATURE_LIRE_FBX]: {
    executer: async (d: DemandeLireFbx): Promise<ReponseLireFbx> => {
      try { return { genre: "fbx-lu", lecture: await lireFbx(d.donnees) }; } catch (err) { return enErreur(err); }
    },
  },
  [NATURE_SCENE]: { executer: (d: DemandeScene, progresser) => scene({ ...d, reference: false }, progresser) },
  [NATURE_REFERENCE]: {
    executer: (d: DemandeReference, progresser) => scene({ ...d, reference: true }, progresser),
    transfert: (r: ReponseReference) => tamponsReference(r),
  },
  [NATURE_LIRE_REFERENCE_FICHIER]: { executer: lireReferenceFichier, transfert: tamponsReference },
  [NATURE_IMPORTER]: {
    executer: async (d: DemandeImporter, progresser): Promise<ReponseImporter> => {
      try {
        const lu = lireMaillages(d.format, typeof d.donnees === "string" ? d.donnees : await deplierSiZip(d.donnees));
        const total = lu.maillages.reduce((n, x) => n + x.triangles.length / 3, 0);
        progresser({ etape: ETAPE_LU, total });
        if (total > d.borne) return { genre: "trop-gros", triangles: total, borne: d.borne };
        const echelle = lu.echelleFichier ?? d.echelle ?? 1;
        const t0 = performance.now();
        const c = construireImport(lu.maillages, echelle, d.nom, suivreConstruction(progresser));
        return { genre: "fini", contenus: c.contenus, ignores: c.ignores, jonctions: jonctionsEnT(lu.maillages, echelle), echelle, ms: performance.now() - t0 };
      } catch (err) {
        return enErreur(err);
      }
    },
  },
};

/** Genres de réponse admis pour chaque nature. */
const GENRES: Readonly<Record<string, readonly string[]>> = {
  [NATURE_ETALONNER]: ["etalon", "erreur"],
  [NATURE_IMPORTER]: ["fini", "trop-gros", "erreur"],
  [NATURE_SCENE]: ["fini-scene", "trop-gros", "erreur"],
  [NATURE_REFERENCE]: ["fini-reference", "trop-gros", "erreur"],
  [NATURE_LIRE_FBX]: ["fbx-lu", "erreur"],
  [NATURE_LIRE_REFERENCE_FICHIER]: ["fichier-reference-lu", "erreur"],
};

const entier = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) >= 0;

/**
 * Contrôle d'une réponse (EX-063), avant toute lecture par le client : `null` = acceptée, sinon motif.
 * Motifs : « incomplet » (pas d'objet ou pas de genre), « inattendu » (genre hors de la nature), « debit » (étalonnage
 * non fini ou nul), « forme » (champs manquants). La cohérence géométrique d'une référence reste contrôlée par le
 * client, comme avant B8.3, avec ses propres messages.
 */
export function motifReponseImport(nature: string, v: unknown): string | null {
  if (!v || typeof v !== "object" || typeof (v as { genre?: unknown }).genre !== "string") return "incomplet";
  const r = v as Record<string, unknown>;
  if (!(GENRES[nature] ?? []).includes(r.genre as string)) return "inattendu";
  switch (r.genre) {
    case "etalon": return typeof r.trianglesParSeconde === "number" && Number.isFinite(r.trianglesParSeconde) && r.trianglesParSeconde > 0 ? null : "debit";
    case "erreur": return typeof r.code === "string" && typeof r.message === "string" ? null : "forme";
    case "trop-gros": return entier(r.triangles) && entier(r.borne) ? null : "forme";
    case "fini": return Array.isArray(r.contenus) && entier(r.ignores) && (r.jonctions === null || entier(r.jonctions)) && typeof r.echelle === "number" && typeof r.ms === "number" ? null : "forme";
    case "fini-scene": return r.scene && typeof r.scene === "object" && typeof r.echelle === "number" && typeof r.ms === "number" ? null : "forme";
    case "fbx-lu": return r.lecture && typeof r.lecture === "object" ? null : "forme";
    case "fichier-reference-lu": return r.echelleFichier === null
      || (typeof r.echelleFichier === "number" && Number.isFinite(r.echelleFichier) && r.echelleFichier > 0) ? null : "forme";
    default: return null; // « fini-reference » : contrôlée par le client (positions, objets, faces).
  }
}

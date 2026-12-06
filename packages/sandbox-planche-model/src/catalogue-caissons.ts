/** Catalogue F08 : aucune valeur métier par défaut ; les versions restent épinglées dans les variantes. */
import { BORNES_BIBLIOTHEQUE, estIdentifiantElement, nombreCsv, normaliserEnteteCsv } from "./bibliotheque-elements.js";

export const TYPES_CATALOGUE_BOIS = ["format-panneau", "matiere-panneau", "chant", "largeur-caisson", "quincaillerie", "profil-facade"] as const;
export type TypeCatalogueBois = typeof TYPES_CATALOGUE_BOIS[number];
const CHAMPS = {
  "format-panneau": ["longueur", "largeur", "epaisseur"],
  "matiere-panneau": ["epaisseur"],
  chant: ["epaisseur"],
  "largeur-caisson": ["largeur"],
  quincaillerie: [],
  "profil-facade": ["largeur", "profondeur"],
} as const satisfies Readonly<Record<TypeCatalogueBois, readonly string[]>>;
const NUMERIQUES = ["longueur", "largeur", "epaisseur", "profondeur"] as const;
type Dim = typeof NUMERIQUES[number];
export interface ReferenceCatalogueBois {
  readonly id: string;
  readonly version: number;
}
export interface EntreeCatalogueBois extends ReferenceCatalogueBois {
  readonly genre: TypeCatalogueBois;
  readonly nom: string;
  readonly source: string;
  readonly reference: string;
  readonly dimensions: Readonly<Partial<Record<Dim, number>>>;
}
export interface VarianteCatalogueBois extends ReferenceCatalogueBois {
  readonly nom: string;
  readonly source: string;
  readonly options: Readonly<Partial<Record<TypeCatalogueBois, ReferenceCatalogueBois>>>;
}
export type MotifCatalogueBois = "colonnes" | "identifiant" | "version" | "nom" | "source" | "genre" | "reference" | "dimension" | "doublon" | "sans-option" | "option-non-qualifiee";
export type LectureCatalogueBois<T> =
  | { readonly ok: false; readonly motif: "vide" | "en-tete" | "limite" }
  | { readonly ok: true; readonly lignes: readonly ({ readonly ligne: number; readonly valeur: T } | { readonly ligne: number; readonly motif: MotifCatalogueBois })[] };

const CHAMPS_COMMUNS = ["identifiant", "version", "nom", "source"] as const;
const texte = (s: string, max: number) => s.length > 0 && s.length <= max && !/[\u0000-\u001f\u007f]/.test(s);
const versionValide = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= BORNES_BIBLIOTHEQUE.version;
const cle = (r: ReferenceCatalogueBois) => `${r.id}@${r.version}`;

/** Tokenise une ligne (guillemets doublés) ; refuse les champs non fermés, les fragments accolés et les guillemets nus. */
function decouperStrict(ligne: string, sep: string): string[] | null {
  const champs: string[] = [];
  let t = "", etat = 0; // 0 nu, 1 entre guillemets, 2 fermé
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]!;
    if (etat === 1) {
      if (c !== '"') t += c;
      else if (ligne[i + 1] === '"') { t += '"'; i++; }
      else etat = 2;
    } else if (c === sep) { champs.push(t.trim()); t = ""; etat = 0; }
    else if (etat === 2) { if (!/\s/.test(c)) return null; }
    else if (c === '"') { if (t.trim()) return null; t = ""; etat = 1; }
    else t += c;
  }
  return etat === 1 ? null : [...champs, t.trim()];
}

type Commun = ReferenceCatalogueBois & Pick<EntreeCatalogueBois, "nom" | "source">;
type Lire<T extends Commun> = (c: Commun, champs: Readonly<Record<string, string>>) => T | MotifCatalogueBois;
function lireFichier<T extends Commun>(brut: string, necessaires: readonly string[], autorisees: readonly string[], lire: Lire<T>): LectureCatalogueBois<T> {
  if (brut.length > 2_000_000) return { ok: false, motif: "limite" };
  const lignes = brut.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  if (lignes.length > BORNES_BIBLIOTHEQUE.lignes + 2) return { ok: false, motif: "limite" };
  const entete = lignes[0];
  if (!entete?.trim()) return { ok: false, motif: "vide" };
  const sep = entete.includes(";") ? ";" : ",";
  const noms = decouperStrict(entete, sep)?.map(normaliserEnteteCsv);
  if (!noms || new Set(noms).size !== noms.length || necessaires.some(n => !noms.includes(n)) || noms.some(n => !autorisees.includes(n))) return { ok: false, motif: "en-tete" };
  const vus = new Set<string>();
  const data: ({ ligne: number; valeur: T } | { ligne: number; motif: MotifCatalogueBois })[] = [];
  for (let i = 1; i < lignes.length; i++) {
    if (!lignes[i]!.trim()) continue;
    const ligne = i + 1;
    const x = decouperStrict(lignes[i]!, sep);
    if (!x || x.length !== noms.length) { data.push({ ligne, motif: "colonnes" }); continue; }
    const f = Object.fromEntries(noms.map((n, j) => [n, x[j]!]));
    const id = f.identifiant!, nom = f.nom!, source = f.source!, v = nombreCsv(f.version!);
    if (!estIdentifiantElement(id)) { data.push({ ligne, motif: "identifiant" }); continue; }
    if (!versionValide(v)) { data.push({ ligne, motif: "version" }); continue; }
    if (!texte(nom, BORNES_BIBLIOTHEQUE.nom)) { data.push({ ligne, motif: "nom" }); continue; }
    if (!texte(source, BORNES_BIBLIOTHEQUE.source)) { data.push({ ligne, motif: "source" }); continue; }
    const c = { id, nom, source, version:v };
    if (vus.has(cle(c))) { data.push({ ligne, motif: "doublon" }); continue; }
    vus.add(cle(c));
    const valeur = lire(c, f);
    data.push(typeof valeur === "string" ? { ligne, motif: valeur as MotifCatalogueBois } : { ligne, valeur });
  }
  return data.length ? { ok: true, lignes: data } : { ok: false, motif: "vide" };
}

export function lireCsvCatalogueBois(s: string): LectureCatalogueBois<EntreeCatalogueBois> {
  const requis = [...CHAMPS_COMMUNS, "genre", "reference"];
  return lireFichier(s, requis, [...requis, ...NUMERIQUES], (c, f) => {
    const genre = f.genre as TypeCatalogueBois;
    if (!TYPES_CATALOGUE_BOIS.includes(genre)) return "genre";
    if (!texte(f.reference!, BORNES_BIBLIOTHEQUE.identifiant)) return "reference";
    const dimensions: Partial<Record<Dim, number>> = {};
    const dimensionsGenre = CHAMPS[genre] as readonly Dim[];
    for (const champ of NUMERIQUES) {
      const valeur = f[champ] ?? "";
      if (dimensionsGenre.includes(champ)) {
        const n = nombreCsv(valeur);
        if (n === null || !Number.isFinite(n) || n <= 0) return "dimension";
        dimensions[champ] = n;
      } else if (valeur) return "dimension";
    }
    return { ...c, genre, reference:f.reference!, dimensions };
  });
}

/** Seul le couple exact id@version et le bon genre autorisent l'option. */
export function lireCsvVariantesBois(s: string, catalogue: readonly EntreeCatalogueBois[]): LectureCatalogueBois<VarianteCatalogueBois> {
  const types = new Map(catalogue.map(e => [cle(e), e.genre]));
  return lireFichier(s, CHAMPS_COMMUNS, [...CHAMPS_COMMUNS, ...TYPES_CATALOGUE_BOIS], (c, f) => {
    const options: Partial<Record<TypeCatalogueBois, ReferenceCatalogueBois>> = {};
    for (const genre of TYPES_CATALOGUE_BOIS) {
      const t = f[genre];
      if (!t) continue;
      const [id, versione, ...extra] = t.split("@");
      const version = versione && /^\d+$/.test(versione) ? Number(versione) : undefined;
      if (!estIdentifiantElement(id) || !versionValide(version) || extra.length || types.get(cle({ id, version })) !== genre) return "option-non-qualifiee";
      options[genre] = { id, version };
    }
    return Object.keys(options).length ? { ...c, options } : "sans-option";
  });
}

export function lotBoisAtomique<T>(lecture: LectureCatalogueBois<T>): readonly T[] | null {
  if (!lecture.ok) return null;
  const result: T[] = [];
  for (const l of lecture.lignes) {
    if ("motif" in l) return null;
    result.push(l.valeur);
  }
  return result;
}

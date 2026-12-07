/** Sélection documentaire. La nature et le territoire déclarés n’établissent ni droit ni disponibilité. */
export interface NatureReference {
  readonly code: string | null;
  readonly rang: number;
  readonly provenance: string;
}

export interface ReferenceSelectionSource {
  readonly id: string;
  readonly producteur: string;
  readonly territoireDeclare: string;
  readonly sousFamilles: readonly string[];
  readonly domainesMetier: readonly string[];
  readonly natures: readonly NatureReference[];
  readonly produitId: string | null;
}

export interface FiltresSelectionSource {
  readonly familles: readonly string[];
  readonly natures: readonly string[];
  readonly fournisseurs: readonly string[];
  readonly territoire: string | null;
}

type LectureFiltres =
  | { readonly ok: true; readonly filtres: FiltresSelectionSource }
  | { readonly ok: false; readonly champ: string };

const CHAMPS = new Set(["familles", "natures", "fournisseurs", "territoire"]);
const FAMILLE = /^[A-Z](?:[0-9]{2}(?:\.[0-9]{2})?)?$/;
const NATURE = /^(?:N[0-9]{2}|inconnue)$/;
const INCONNUE = "inconnue";

function lireListe(entree: unknown, virgules: boolean): string[] | null {
  if (entree === undefined) return [];
  const bruts: unknown[] = Array.isArray(entree) ? entree : [entree];
  if (bruts.length > 200 || !bruts.every((v): v is string => typeof v === "string" && v.length <= 1000)) return null;
  const valeurs = bruts.flatMap((v) => virgules ? v.split(",") : [v]).map((v) => v.trim()).filter(Boolean);
  return valeurs.length <= 200 && valeurs.every((v) => v.length <= 200) ? [...new Set(valeurs)] : null;
}

/** Les codes acceptent aussi la virgule. Les noms de fournisseurs se répètent, leur virgule fait partie du nom. */
export function lireFiltresSelectionSource(query: Record<string, unknown>): LectureFiltres {
  const champInconnu = Object.keys(query).find((champ) => !CHAMPS.has(champ));
  if (champInconnu) return { ok: false, champ: champInconnu };
  const familles = lireListe(query["familles"], true);
  if (!familles || familles.some((code) => !FAMILLE.test(code))) return { ok: false, champ: "familles" };
  const natures = lireListe(query["natures"], true);
  if (!natures || natures.some((code) => !NATURE.test(code))) return { ok: false, champ: "natures" };
  const fournisseurs = lireListe(query["fournisseurs"], false);
  if (!fournisseurs) return { ok: false, champ: "fournisseurs" };
  const brut = query["territoire"];
  if (brut !== undefined && (typeof brut !== "string" || brut.length > 250)) return { ok: false, champ: "territoire" };
  return { ok: true, filtres: { familles, natures, fournisseurs, territoire: (typeof brut === "string" ? brut.trim() : "") || null } };
}

function correspondFamille(reference: ReferenceSelectionSource, familles: ReadonlySet<string>): boolean {
  return familles.size === 0 ||
    reference.sousFamilles.some((code) => familles.has(code) || familles.has(code.slice(0, 3)) || familles.has(code.slice(0, 1))) ||
    reference.domainesMetier.some((code) => familles.has(code));
}

function cleTerritoire(libelle: string): string {
  return libelle.trim().normalize("NFC").toLocaleLowerCase("fr");
}

export function selectionnerReferencesSource<T extends ReferenceSelectionSource>(
  references: readonly T[],
  filtres: FiltresSelectionSource,
) {
  const familles = new Set(filtres.familles);
  const natures = new Set(filtres.natures);
  const fournisseurs = new Set(filtres.fournisseurs);
  const territoire = filtres.territoire === null ? null : cleTerritoire(filtres.territoire);
  const retenues = new Map<string, T>();
  for (const ref of references) {
    if (!correspondFamille(ref, familles)) continue;
    if (natures.size && !ref.natures.some(({ code }) => natures.has(code ?? INCONNUE))) continue;
    if (fournisseurs.size && !fournisseurs.has(ref.producteur)) continue;
    if (territoire !== null && territoire !== cleTerritoire(ref.territoireDeclare)) continue;
    if (!retenues.has(ref.id)) retenues.set(ref.id, ref);
  }

  const resultats = [...retenues.values()];
  const idsProduits = resultats.map((ref) => ref.produitId);
  const produits = idsProduits.some((id) => id === null) ? null : new Set(idsProduits).size;
  const opposabiliteNonAttestee = natures.has("N01") &&
    !references.some((ref) => ref.natures.some(({ code }) => code === "N01"));

  return {
    references: resultats,
    compteurs: {
      references: resultats.length,
      // Le registre documentaire ne fournit pas d'identités qualifiées de fournisseurs.
      fournisseurs: null,
      libellesProducteursDeclares: new Set(resultats.map((ref) => ref.producteur)).size,
      sousFamilles: new Set(resultats.flatMap((ref) => [...ref.sousFamilles])).size,
      produits,
    },
    motifs: opposabiliteNonAttestee ? ["opposabilite_non_attestee"] as const : [],
  };
}

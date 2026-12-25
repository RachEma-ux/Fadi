/** C3.4 — Les catégories, les parts de métré et leurs sources sont déclarées dans
 * le dessin. Aucun barème n'est attaché aux noms des catégories. */
import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import { positionsFace, type Modele } from "./geometrie-libre.js";
import { tableauLocaux } from "./locaux.js";
import { localNonCompte, modeleCompte } from "./variantes-vue.js";

export interface PartMetre {
  readonly genre: "part";
  readonly categorie: string;
  readonly source: string;
  readonly local: string;
  readonly pourcentage: number;
}
export interface CitationSurface {
  readonly genre: "citation";
  readonly categorie: string;
  readonly source: string;
  readonly document: "notice" | "cerfa";
  readonly surface: number;
}
export type EntreeSurface = PartMetre | CitationSurface;
const extension = "planche-c3-surfaces";
const projet = { genre: "projet" } as const;
const precise = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const mesure = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

function valide(v: unknown): v is EntreeSurface {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const e = v as Record<string, unknown>;
  if (!precise(e.categorie) || !precise(e.source)) return false;
  if (e.genre === "part") return precise(e.local) && mesure(e.pourcentage) && e.pourcentage <= 100;
  return e.genre === "citation" && (e.document === "notice" || e.document === "cerfa") && mesure(e.surface);
}

/** Une entrée illisible ne doit jamais disparaître d'un total ou d'une attestation. */
export function lireSurfaces(m: Modele) {
  const r = lireDonneesExtension(m, extension, projet);
  if (!r.ok) return null;
  const entrees: { cle: string; valeur: EntreeSurface }[] = [];
  const parts = new Set<string>();
  for (const [cle, valeur] of Object.entries(r.valeur)) {
    if (!estCleDonnee(cle) || !valide(valeur)) return null;
    const categorie = valeur.categorie.trim();
    if (valeur.genre === "part") {
      const identifiant = JSON.stringify([categorie, valeur.local]);
      if (parts.has(identifiant)) return null;
      parts.add(identifiant);
    }
    entrees.push({ cle, valeur: { ...valeur, categorie, source: valeur.source.trim() } });
  }
  return entrees;
}

/** Une clé stable par saisie permet de modifier ou retirer une ligne en un pas. */
export function saisirSurface(m: Modele, cle: string, valeur: EntreeSurface | null) {
  const avant = lireSurfaces(m);
  if (!avant || !estCleDonnee(cle) || (valeur !== null && !valide(valeur))) return null;
  if (valeur?.genre === "part") {
    if (!Object.hasOwn(m.annotations?.locaux ?? {}, valeur.local)) return null;
    if (avant.some(e => e.cle !== cle && e.valeur.genre === "part" &&
      e.valeur.categorie.trim() === valeur.categorie.trim() && e.valeur.local === valeur.local)) return null;
  }
  const copie = valeur && lireValeurDonnee({ ...valeur, categorie: valeur.categorie.trim(), source: valeur.source.trim() });
  if (valeur && !copie) return null;
  const r = changerDonneesExtension(m, extension, projet, copie ? { cle, valeur: copie } : { cle });
  return r.ok ? r.valeur?.modele ?? m : null;
}

/** Relevé de recalcul. Les coordonnées restent dans le repère local en mètres.
 * Une face manquante laisse la catégorie entière non évaluée, sans somme partielle. */
export function releverSurfaces(m: Modele) {
  const lues = lireSurfaces(m);
  if (!lues) return null;
  const source = m;
  const entrees = lues.filter(({ valeur: v }) => v.genre !== "part" || !localNonCompte(source, v.local));
  m = modeleCompte(m);
  const locaux = new Map(tableauLocaux(m).lignes.map(l => [l.local.id, l]));
  const parts = entrees.flatMap(({cle, valeur}) => {
    if (valeur.genre !== "part") return [];
    const l = locaux.get(valeur.local);
    const face = l && m.racine.faces[l.local.face];
    const surface = l?.surface ?? null;
    const retenue = mesure(surface) ? surface * (valeur.pourcentage / 100) : null;
    const contour = face && retenue !== null ? { repere:"local" as const, ...positionsFace(m.racine, face) } : null;
    return [{ cle, ...valeur, nom: l?.local.nom ?? null, numero: l?.local.numero ?? null,
      niveau: l?.niveau?.id ?? null, surface, retenue, contour }];
  });
  const categories = [...new Set(entrees.map(e => e.valeur.categorie))].map(categorie => {
    const lignes = parts.filter(l => l.categorie === categorie);
    let total: number | null = lignes.length ? 0 : null;
    for (const l of lignes) {
      if (total === null || l.retenue === null || !Number.isFinite(total + l.retenue)) { total = null; break; }
      total += l.retenue;
    }
    return { categorie, total };
  });
  const comparaisons = entrees.flatMap(({cle, valeur}) => {
    if (valeur.genre !== "citation") return [];
    const maquette = categories.find(c => c.categorie === valeur.categorie)?.total ?? null;
    return [{ cle, ...valeur, maquette, ecart: maquette === null ? null : maquette - valeur.surface }];
  });
  return { parts, categories, comparaisons };
}

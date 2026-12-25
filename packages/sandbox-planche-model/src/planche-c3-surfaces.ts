/** C3.4 — Les catégories, les parts de métré et leurs sources sont déclarées dans
 * le dessin. Aucun barème n'est attaché aux noms des catégories. */
import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import { positionsFace, type Modele } from "./geometrie-libre.js";
import { tableauLocaux } from "./locaux.js";

export interface PartMetre {
  readonly genre: "part";
  readonly categorie: string;
  readonly source: string;
  readonly local: string;
  readonly pourcentage: number;
  /** Texte de la règle, tel que saisi ; le même pour toutes les parts d'une catégorie et d'une source. */
  readonly texte?: string;
}
/** Pourquoi une surface manque. */
export type MotifPart = "contour-ouvert" | "non-horizontal" | "local-supprime";
export const TEXTE_CITE_MAX = 2000;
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
  if (e.genre === "part") return precise(e.local) && mesure(e.pourcentage) && e.pourcentage <= 100 &&
    (e.texte === undefined || (precise(e.texte) && e.texte.length <= TEXTE_CITE_MAX));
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
  // Une part nouvelle ou modifiée garde le texte déjà cité pour sa catégorie et sa source.
  const cite = valeur?.genre === "part" && valeur.texte === undefined ? avant.find(({valeur: v}) => v.genre === "part" &&
    v.categorie === valeur.categorie.trim() && v.source === valeur.source.trim() && v.texte !== undefined)?.valeur : undefined;
  const texte = cite?.genre === "part" ? { texte: cite.texte } : {};
  const copie = valeur && lireValeurDonnee({ ...valeur, ...texte, categorie: valeur.categorie.trim(), source: valeur.source.trim() });
  if (valeur && !copie) return null;
  const r = changerDonneesExtension(m, extension, projet, copie ? { cle, valeur: copie } : { cle });
  return r.ok ? r.valeur?.modele ?? m : null;
}

/** Texte cité d'une règle : posé sur toutes ses parts en un pas, retiré s'il est vide. */
export function citerTexteSurface(m: Modele, categorie: string, source: string, saisi: string): Modele | null {
  const texte = saisi.trim();
  const parts = lireSurfaces(m)?.filter(({valeur: v}) => v.genre === "part" && v.categorie === categorie && v.source === source);
  if (!parts?.length || texte.length > TEXTE_CITE_MAX) return null;
  let suite = m;
  for (const { cle, valeur } of parts) {
    const { texte: _ancien, ...reste } = valeur as PartMetre;
    const copie = lireValeurDonnee(texte ? { ...reste, texte } : reste);
    const r = copie && changerDonneesExtension(suite, extension, projet, { cle, valeur: copie });
    if (!r?.ok) return null;
    suite = r.valeur?.modele ?? suite;
  }
  return suite;
}

/** Relevé de recalcul. Les coordonnées restent dans le repère local en mètres.
 * Une face manquante laisse la catégorie entière non évaluée, sans somme partielle. */
export function releverSurfaces(m: Modele) {
  const entrees = lireSurfaces(m);
  if (!entrees) return null;
  const locaux = new Map(tableauLocaux(m).lignes.map(l => [l.local.id, l]));
  const parts = entrees.flatMap(({cle, valeur}) => {
    if (valeur.genre !== "part") return [];
    const l = locaux.get(valeur.local);
    const face = l && m.racine.faces[l.local.face];
    const surface = l?.surface ?? null;
    const retenue = mesure(surface) ? surface * (valeur.pourcentage / 100) : null;
    const contour = face && retenue !== null ? { repere:"local" as const, ...positionsFace(m.racine, face) } : null;
    const motif: MotifPart | null = retenue !== null ? null : !l ? "local-supprime" : l.etat === "non-horizontal" ? "non-horizontal" : "contour-ouvert";
    return [{ cle, ...valeur, motif, nom: l?.local.nom ?? null, numero: l?.local.numero ?? null,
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

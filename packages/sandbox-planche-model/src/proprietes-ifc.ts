/**
 * (Famille F16, lot 2) Propriétés IFC d'un objet, pur : ni DOM, ni React.
 *
 * - Jeux nommés posés sur la définition (toutes les occurrences d'un composant les partagent) : `proprietesIfc` fait
 *   foi dès qu'il existe ; sinon les jeux lus à l'import (`donnees.ifc`) valent, repris tels quels.
 * - Quatre genres : texte, nombre, booléen, longueur (m). Une valeur vide est « non évaluée » : écrite sans valeur,
 *   jamais zéro ni texte vide, et signalée au contrôle avant émission.
 * - Aucun nom de jeu ni de propriété n'est proposé par Fadi : seuls ceux que l'on saisit ou que l'on importe existent.
 * - Données attachées par une extension : écrites en jeu « Fadi_<extension> », en lecture seule.
 */
import { modifierDefinition, type GenreProprieteIfc, type Id, type JeuProprietesIfc, type Modele, type ProprieteIfc } from "./geometrie-libre.js";
import { CLE_DONNEES_IFC, type DonneesIfc } from "./echanges-l6.js";
import { CLE_ORIGINE_OBJETS } from "./origine-objets.js";
import { chaineIfc } from "./echanges-ifc.js";

/** Longueur maximale d'un nom de jeu ou de propriété, et d'une valeur texte. */
export const NOM_PROPRIETE_MAX = 64;
export const TEXTE_PROPRIETE_MAX = 255;

const LONGUEURS = new Set(["IFCLENGTHMEASURE", "IFCPOSITIVELENGTHMEASURE", "IFCNONNEGATIVELENGTHMEASURE", "IFCQUANTITYLENGTH"]);
const TEXTES = new Set(["IFCLABEL", "IFCTEXT", "IFCIDENTIFIER"]);

/** Genre d'une valeur d'après son type IFC lu à l'import. */
export function genreDeTypeIfc(type: string | undefined): GenreProprieteIfc {
  if (!type || TEXTES.has(type)) return "texte";
  if (type === "IFCBOOLEAN" || type === "IFCLOGICAL") return "booleen";
  if (LONGUEURS.has(type)) return "longueur";
  if (type.startsWith("IFCQUANTITY") || type.endsWith("MEASURE") || type === "IFCREAL" || type === "IFCINTEGER" || type === "IFCNUMERICMEASURE") return "nombre";
  return "texte";
}

/** Jeu de quantités (IfcElementQuantity) : toutes ses valeurs viennent d'une quantité lue. */
export const estJeuQuantites = (j: JeuProprietesIfc): boolean => j.proprietes.length > 0 && j.proprietes.every((p) => p.typeIfc?.startsWith("IFCQUANTITY"));

function valeurImportee(texte: string, genre: GenreProprieteIfc): ProprieteIfc["valeur"] {
  if (genre === "booleen") return texte === "vrai" ? true : texte === "faux" ? false : null;
  if (genre === "nombre" || genre === "longueur") {
    // Une valeur vide reste non évaluée (Number("") vaudrait 0 : valeur inventée).
    if (!texte.trim()) return null;
    const n = Number(texte);
    return Number.isFinite(n) ? n : texte;
  }
  return texte;
}

/** Jeux de propriétés d'une définition : saisis (ils font foi), sinon lus à l'import ; dans l'ordre du jeu. */
export function jeuxProprietesDe(m: Modele, definition: Id): readonly JeuProprietesIfc[] {
  const d = m.definitions[definition];
  if (!d) return [];
  if (d.proprietesIfc) return d.proprietesIfc;
  const ifc = d.donnees?.[CLE_DONNEES_IFC] as Partial<DonneesIfc> | undefined;
  return Object.entries(ifc?.proprietes ?? {}).map(([nom, valeurs]) => ({
    nom,
    importe: true,
    proprietes: Object.entries(valeurs).map(([k, v]) => {
      const typeIfc = ifc?.types?.[nom]?.[k];
      const genre = genreDeTypeIfc(typeIfc);
      const valeur = valeurImportee(String(v), genre);
      // Une valeur non numérique sous un type numérique reste du texte (rien n'est converti à tort).
      return typeof valeur === "string" && genre !== "texte" ? { nom: k, genre: "texte" as const, valeur } : { nom: k, genre, valeur, ...(typeIfc ? { typeIfc } : {}) };
    }),
  }));
}

export type ErreurProprieteIfc = "objet" | "jeu" | "nom" | "valeur" | "genre";

/** Lit la valeur saisie selon le genre ; vide = non évaluée (`null`) ; virgule ou point décimal. */
export function lireValeurPropriete(texte: string, genre: GenreProprieteIfc): { readonly ok: true; readonly valeur: ProprieteIfc["valeur"] } | { readonly ok: false } {
  const t = texte.trim();
  if (!t) return { ok: true, valeur: null };
  if (genre === "texte") return t.length > TEXTE_PROPRIETE_MAX ? { ok: false } : { ok: true, valeur: t };
  if (genre === "booleen") {
    const b = t.toLowerCase();
    if (["oui", "vrai", "yes", "true"].includes(b)) return { ok: true, valeur: true };
    if (["non", "faux", "no", "false"].includes(b)) return { ok: true, valeur: false };
    return { ok: false };
  }
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return { ok: false };
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? { ok: true, valeur: n } : { ok: false };
}

const sansCasse = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Ajoute (ou remplace, même nom dans le même jeu) une propriété sur la définition de l'objet, en un pas. Un jeu nouveau
 * se crée en tapant son nom. Dans un jeu de quantités, seuls les nombres et les longueurs s'écrivent.
 */
export function poserProprieteIfc(m: Modele, occurrence: Id, s: { readonly jeu: string; readonly nom: string; readonly valeur: string; readonly genre: GenreProprieteIfc }): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurProprieteIfc } {
  const occ = m.racine.occurrences[occurrence];
  if (!occ || !m.definitions[occ.definition]) return { ok: false, erreur: "objet" };
  const jeu = s.jeu.trim();
  const nom = s.nom.trim();
  if (!jeu || jeu.length > NOM_PROPRIETE_MAX) return { ok: false, erreur: "jeu" };
  if (!nom || nom.length > NOM_PROPRIETE_MAX) return { ok: false, erreur: "nom" };
  const v = lireValeurPropriete(s.valeur, s.genre);
  if (!v.ok) return { ok: false, erreur: "valeur" };
  const jeux = jeuxProprietesDe(m, occ.definition);
  const i = jeux.findIndex((j) => sansCasse(j.nom, jeu));
  const ancien = i >= 0 ? jeux[i]! : undefined;
  let typeIfc: string | undefined;
  if (ancien && estJeuQuantites(ancien)) {
    if (s.genre !== "nombre" && s.genre !== "longueur") return { ok: false, erreur: "genre" };
    const meme = ancien.proprietes.find((p) => sansCasse(p.nom, nom));
    typeIfc = meme && meme.genre === s.genre ? meme.typeIfc : s.genre === "longueur" ? "IFCQUANTITYLENGTH" : "IFCQUANTITYCOUNT";
  } else if (ancien) {
    const meme = ancien.proprietes.find((p) => sansCasse(p.nom, nom));
    if (meme && meme.genre === s.genre) typeIfc = meme.typeIfc;
  }
  const p: ProprieteIfc = { nom, genre: s.genre, valeur: v.valeur, ...(typeIfc ? { typeIfc } : {}) };
  const nouveau: JeuProprietesIfc = ancien
    ? { ...ancien, proprietes: ancien.proprietes.some((x) => sansCasse(x.nom, nom)) ? ancien.proprietes.map((x) => (sansCasse(x.nom, nom) ? p : x)) : [...ancien.proprietes, p] }
    : { nom: jeu, proprietes: [p] };
  const suite = i >= 0 ? jeux.map((j, k) => (k === i ? nouveau : j)) : [...jeux, nouveau];
  return { ok: true, modele: modifierDefinition(m, occ.definition, { proprietesIfc: suite }).modele };
}

/** Retire une propriété (un jeu vidé disparaît), en un pas. */
export function retirerProprieteIfc(m: Modele, occurrence: Id, jeu: string, nom: string): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: "objet" | "nom" } {
  const occ = m.racine.occurrences[occurrence];
  if (!occ || !m.definitions[occ.definition]) return { ok: false, erreur: "objet" };
  const jeux = jeuxProprietesDe(m, occ.definition);
  const j = jeux.find((x) => x.nom === jeu);
  if (!j || !j.proprietes.some((p) => p.nom === nom)) return { ok: false, erreur: "nom" };
  const suite = jeux.map((x) => (x === j ? { ...x, proprietes: x.proprietes.filter((p) => p.nom !== nom) } : x)).filter((x) => x.proprietes.length > 0);
  return { ok: true, modele: modifierDefinition(m, occ.definition, { proprietesIfc: suite }).modele };
}

/** Valeur des données d'une extension (lecture seule). */
export type ValeurDonnee = string | number | boolean | null;

/** Données attachées par les extensions à un objet (occurrence puis définition), hors données IFC, par extension. */
export function donneesExtensions(m: Modele, occurrence: Id): readonly { readonly extension: string; readonly valeurs: readonly (readonly [string, ValeurDonnee | object])[] }[] {
  const occ = m.racine.occurrences[occurrence];
  if (!occ) return [];
  const def = m.definitions[occ.definition];
  const par = new Map<string, Map<string, ValeurDonnee | object>>();
  for (const src of [def?.donnees, occ.donnees]) {
    for (const [ext, v] of Object.entries(src ?? {})) {
      if (ext === CLE_DONNEES_IFC || ext === CLE_ORIGINE_OBJETS || !v || typeof v !== "object") continue;
      const cible = par.get(ext) ?? new Map<string, ValeurDonnee | object>();
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x !== undefined) cible.set(k, x as ValeurDonnee | object);
      par.set(ext, cible);
    }
  }
  return [...par]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([extension, v]) => ({ extension, valeurs: [...v] }));
}

const reelIfc = (x: number): string => {
  const t = String(Math.abs(x) < 1e-12 ? 0 : x);
  return /[.eE]/.test(t) ? t.replace(/^(-?\d+)(e)/i, "$1.$2") : `${t}.`;
};

/** Valeur STEP d'une propriété (NominalValue) ; `null` → `$` (non évaluée, jamais zéro). */
export function valeurStep(p: ProprieteIfc): string {
  if (p.valeur === null) return "$";
  if (p.genre === "booleen" && typeof p.valeur === "boolean") return `${p.typeIfc ?? "IFCBOOLEAN"}(${p.valeur ? ".T." : ".F."})`;
  if (typeof p.valeur === "number") {
    const type = p.typeIfc ?? (p.genre === "longueur" ? "IFCLENGTHMEASURE" : "IFCREAL");
    return type === "IFCINTEGER" || type === "IFCCOUNTMEASURE" ? `${type}(${Math.round(p.valeur)})` : `${type}(${reelIfc(p.valeur)})`;
  }
  const type = p.typeIfc && TEXTES.has(p.typeIfc) ? p.typeIfc : String(p.valeur).length > 255 ? "IFCTEXT" : "IFCLABEL";
  return `${type}(${chaineIfc(String(p.valeur))})`;
}

/** Valeur STEP d'une donnée d'extension. */
export function valeurDonneeStep(v: ValeurDonnee | object): string {
  if (v === null) return "$";
  if (typeof v === "boolean") return `IFCBOOLEAN(${v ? ".T." : ".F."})`;
  if (typeof v === "number") return Number.isFinite(v) ? `IFCREAL(${reelIfc(v)})` : "$";
  if (typeof v === "string") return `${v.length > 255 ? "IFCTEXT" : "IFCLABEL"}(${chaineIfc(v)})`;
  return `IFCTEXT(${chaineIfc(JSON.stringify(v))})`;
}

/** Quantité STEP (IfcQuantityLength…) ; `null` si non évaluée (une quantité exige sa valeur : elle n'est pas écrite). */
export function quantiteStep(p: ProprieteIfc, ifc2x3: boolean): string | null {
  if (typeof p.valeur !== "number") return null;
  const type = p.typeIfc?.startsWith("IFCQUANTITY") ? p.typeIfc : p.genre === "longueur" ? "IFCQUANTITYLENGTH" : "IFCQUANTITYCOUNT";
  return `${type}(${chaineIfc(p.nom)},$,$,${reelIfc(p.valeur)}${ifc2x3 ? "" : ",$"})`;
}

/** Relevé des jeux qu'écrirait l'export pour des objets (aperçu du panneau, contrôle, export). */
export interface ReleveProprietesIfc {
  /** Jeux écrits (IfcPropertySet et IfcElementQuantity), données d'extension comprises. */
  readonly jeux: number;
  /** Objets qui portent au moins un jeu. */
  readonly objets: number;
  readonly proprietes: number;
  /** Propriétés non évaluées, écrites sans valeur, nommées « objet : propriété ». */
  readonly nonEvaluees: readonly string[];
  /** Quantités non évaluées, omises de l'export (une quantité IFC exige sa valeur), nommées « objet : quantité ». */
  readonly quantitesOmises: readonly string[];
}

/** Relevé pour des objets de la racine (id, nom) : un jeu de définition compte une fois, partagé par ses occurrences. */
export function releveProprietesIfc(m: Modele, objets: readonly { readonly id: Id; readonly nom: string }[]): ReleveProprietesIfc {
  const defsVues = new Set<Id>();
  let jeux = 0;
  let nb = 0;
  let porteurs = 0;
  const nonEvaluees: string[] = [];
  const quantitesOmises: string[] = [];
  for (const o of objets) {
    const occ = m.racine.occurrences[o.id];
    if (!occ) continue;
    const tous = jeuxProprietesDe(m, occ.definition);
    // Comme l'export : un jeu de quantités sans aucune valeur et une extension sans donnée ne s'écrivent pas.
    const js = tous.filter((j) => !estJeuQuantites(j) || j.proprietes.some((p) => p.valeur !== null));
    const ext = donneesExtensions(m, o.id).filter((x) => x.valeurs.length > 0);
    if (js.length + ext.length > 0) porteurs++;
    if (!defsVues.has(occ.definition)) {
      defsVues.add(occ.definition);
      // Relevé sur tous les jeux, avant le filtre : une quantité non évaluée n'est pas écrite (omise), une propriété
      // non évaluée s'écrit sans valeur ; les deux sont nommées.
      for (const j of tous) for (const p of j.proprietes) if (p.valeur === null) (estJeuQuantites(j) ? quantitesOmises : nonEvaluees).push(`${o.nom} : ${p.nom}`);
      jeux += js.length;
      nb += js.reduce((s, j) => s + (estJeuQuantites(j) ? j.proprietes.filter((p) => p.valeur !== null).length : j.proprietes.length), 0);
    }
    jeux += ext.length;
    nb += ext.reduce((s, x) => s + x.valeurs.length, 0);
  }
  return { jeux, objets: porteurs, proprietes: nb, nonEvaluees, quantitesOmises };
}

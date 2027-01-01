import { estIfcRoot } from "./ifc-root.js";

/**
 * (Cas 4, lot C4, étape 6) Lecture d'un fichier STEP (ISO 10303-21) tel qu'IFC l'écrit, sans bibliothèque : en-tête
 * (FILE_SCHEMA) et entités de la section DATA avec leurs arguments typés. Pur : ni DOM, ni React.
 */

/** Argument STEP : `null` = `$` (non renseigné), `"*"` = dérivé, référence, énumération, valeur typée, liste. */
export type ArgStep =
  | null
  | "*"
  | number
  | { readonly texte: string }
  | { readonly ref: number }
  | { readonly enum: string }
  | { readonly type: string; readonly valeur: ArgStep }
  | readonly ArgStep[];

export interface EntiteIfcStep {
  readonly id: number;
  readonly type: string;
  readonly args: readonly ArgStep[];
}

/** Objet du fichier qui n'arrive pas dans la Planche, et pourquoi. */
export interface ObjetEcarteIfc {
  readonly globalId: string;
  readonly classe: string;
  readonly nom: string;
  readonly motif: "numero-repete" | "sans-forme" | "classe-non-lue";
}

export interface FichierStep {
  /** Schéma déclaré (« IFC2X3 », « IFC4 », « IFC4X3_ADD2 »…), en capitales ; `null` = absent. */
  readonly schema: string | null;
  readonly entites: ReadonlyMap<number, EntiteIfcStep>;
  /** Numéros absents de la carte parce que définis plusieurs fois, même à contenu égal. */
  readonly definitionsRepetees?: ReadonlySet<number>;
  /** Seules les clés nécessaires au refus des recherches inverses sont conservées. */
  readonly ambiguites?: {
    readonly projetExclu: boolean;
    /** GlobalId portés par des IfcSpace exclus de la carte, sans retenir leur définition. */
    readonly espacesExclus: ReadonlySet<string>;
    readonly globalIds: ReadonlySet<string>;
    /** RelatingObject brut, pour vérifier la composition complète d’un parent. */
    readonly parentsAgregations: ReadonlySet<number>;
    /** RelatedObjects bruts, pour vérifier la remontée de chaque membre indépendamment. */
    readonly agregations: ReadonlySet<number>;
    /** Pour chaque membre d'une agrégation exclue, ses RelatingObject bruts : le refus ne vise que les membres d'un parent établi. */
    readonly parentsDesMembres?: ReadonlyMap<number, ReadonlySet<number>>;
    /** Types lus pour chaque numéro exclu, sans retenir ses définitions. */
    readonly typesExclus?: ReadonlyMap<number, ReadonlySet<string>>;
    readonly contenances: ReadonlySet<number>;
    /** Produits exclus (objets, étages, locaux) : identité seule, pour les annoncer. */
    readonly produitsExclus?: readonly { readonly type: string; readonly globalId: string; readonly nom: string | null }[];
    /** Enfant → jeux possibles, sans réintroduire une relation exclue dans les entités. */
    readonly proprietes?: ReadonlyMap<number, ReadonlySet<number>>;
    /** Candidats exclus réservés aux contrôles de conflit, jamais à la lecture d’une fiche. */
    readonly candidatsProprietes?: ReadonlyMap<number, readonly EntiteIfcStep[]>;
  };
}

export class ErreurStep extends Error {}

/** Décodage des chaînes STEP : `''`, `\\`, `\X2\…\X0\` (UTF-16), `\X4\…\X0\`, `\X\hh` (ISO 8859-1), `\S\c`. */
export function decoderChaineIfcStep(s: string): string {
  let r = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "'" && s[i + 1] === "'") {
      r += "'";
      i++;
    } else if (c === "\\") {
      if (s.startsWith("\\X2\\", i) || s.startsWith("\\X4\\", i)) {
        const largeur = s[i + 2] === "2" ? 4 : 8;
        const fin = s.indexOf("\\X0\\", i + 4);
        if (fin < 0) throw new ErreurStep("chaîne STEP mal fermée");
        const hex = s.slice(i + 4, fin);
        for (let k = 0; k + largeur <= hex.length; k += largeur) r += String.fromCodePoint(parseInt(hex.slice(k, k + largeur), 16));
        i = fin + 3;
      } else if (s.startsWith("\\X\\", i)) {
        r += String.fromCharCode(parseInt(s.slice(i + 3, i + 5), 16));
        i += 4;
      } else if (s.startsWith("\\S\\", i)) {
        r += String.fromCharCode((s.charCodeAt(i + 3) || 0) + 128);
        i += 3;
      } else if (s[i + 1] === "\\") {
        r += "\\";
        i++;
      } else if (/^\\P[A-I]\\/.test(s.slice(i, i + 4))) i += 3;
      else r += c;
    } else r += c;
  }
  return r;
}

export function apresSeparateursStep(texte: string, i: number): number {
  while (i < texte.length) {
    if (/\s/.test(texte[i]!)) {
      i++;
    } else if (texte.startsWith("/*", i)) {
      const fin = texte.indexOf("*/", i + 2);
      i = fin < 0 ? texte.length : fin + 2;
    } else break;
  }
  return i;
}

/** Position après une chaîne ou un binaire. Une apostrophe doublée reste dans la chaîne. */
function apresLitteralStep(texte: string, debut: number): number {
  const delimiteur = texte[debut]!;
  let i = debut + 1;
  for (;;) {
    const fin = texte.indexOf(delimiteur, i);
    if (fin < 0) throw new ErreurStep(delimiteur === "'" ? "chaîne STEP non fermée" : "binaire STEP non fermé");
    if (delimiteur !== "'" || texte[fin + 1] !== "'") return fin + 1;
    i = fin + 2;
  }
}

/** Lecture d'une liste d'arguments à partir de `debut` (juste après la parenthèse ouvrante). */
function lireArguments(t: string, debut: number): { args: ArgStep[]; fin: number } {
  const args: ArgStep[] = [];
  let i = debut;
  const espaces = () => {
    i = apresSeparateursStep(t, i);
  };
  const valeur = (): ArgStep => {
    espaces();
    const c = t[i];
    if (c === "$") {
      i++;
      return null;
    }
    if (c === "*") {
      i++;
      return "*";
    }
    if (c === "#") {
      const m = /^#(\d+)/.exec(t.slice(i, i + 20));
      if (!m) throw new ErreurStep("référence STEP illisible");
      i += m[0].length;
      return { ref: Number(m[1]) };
    }
    if (c === "'" || c === "\"") {
      const fin = apresLitteralStep(t, i);
      const brut = t.slice(i + 1, fin - 1);
      i = fin;
      return { texte: c === "'" ? decoderChaineIfcStep(brut) : brut };
    }
    if (c === ".") {
      const k = t.indexOf(".", i + 1);
      if (k < 0) throw new ErreurStep("énumération STEP non fermée");
      const e = t.slice(i + 1, k);
      i = k + 1;
      return { enum: e.toUpperCase() };
    }
    if (c === "(") {
      const r = lireArguments(t, i + 1);
      i = r.fin;
      return r.args;
    }
    const nombre = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(t.slice(i, i + 40));
    if (nombre) {
      i += nombre[0].length;
      return Number(nombre[0]);
    }
    const type = /^[A-Za-z_][A-Za-z0-9_]*/.exec(t.slice(i, i + 80));
    if (type) {
      i += type[0].length;
      espaces();
      if (t[i] !== "(") throw new ErreurStep("valeur typée STEP illisible");
      const r = lireArguments(t, i + 1);
      i = r.fin;
      return { type: type[0].toUpperCase(), valeur: r.args[0] ?? null };
    }
    throw new ErreurStep("argument STEP illisible");
  };
  espaces();
  if (t[i] === ")") return { args, fin: i + 1 };
  for (;;) {
    args.push(valeur());
    espaces();
    if (t[i] === ",") {
      i++;
      continue;
    }
    if (t[i] === ")") return { args, fin: i + 1 };
    throw new ErreurStep("liste STEP mal formée");
  }
}

/** Noms de schéma d'une instruction FILE_SCHEMA, en capitales, dans l'ordre du fichier. */
function lireSchemasStep(texte: string, debut: number): string[] {
  const noms: string[] = [];
  if (texte[debut] !== "(") return noms;
  let i = apresSeparateursStep(texte, debut + 1);
  if (texte[i] !== "(") return noms;
  for (;;) {
    i = apresSeparateursStep(texte, i + 1);
    if (texte[i] !== "'") return noms;
    const fin = apresLitteralStep(texte, i);
    noms.push(texte.slice(i + 1, fin - 1).trim().toUpperCase());
    i = apresSeparateursStep(texte, fin);
    if (texte[i] !== ",") return noms;
  }
}

function lireEnteteStep(texte: string): { schemas: string[]; donnees: number } {
  const mots = /[A-Za-z_][A-Za-z0-9_]*/y;
  const schemas = new Set<string>();
  let profondeur = 0;
  let i = 0;
  while (i < texte.length) {
    i = apresSeparateursStep(texte, i);
    const c = texte[i];
    if (c === "'" || c === "\"") {
      i = apresLitteralStep(texte, i);
      continue;
    }
    if (c === "(") profondeur++;
    if (c === ")") profondeur--;
    mots.lastIndex = i;
    const mot = mots.exec(texte);
    if (!mot) {
      i++;
      continue;
    }
    i = mots.lastIndex;
    if (profondeur !== 0) continue;
    const nom = mot[0].toUpperCase();
    const suivant = apresSeparateursStep(texte, i);
    if (nom === "DATA" && texte[suivant] === ";") return { schemas: [...schemas], donnees: suivant + 1 };
    if (nom === "FILE_SCHEMA") for (const s of lireSchemasStep(texte, suivant)) if (s) schemas.add(s);
  }
  throw new ErreurStep("section DATA absente");
}

/** Schémas différents que l'en-tête déclare, quand il y en a plusieurs : rien ne dit lequel est le bon. */
export function schemasAmbigusStep(texte: string): string[] | null {
  try {
    const { schemas } = lireEnteteStep(texte);
    return schemas.length > 1 ? schemas : null;
  } catch {
    return null;
  }
}

/** Lecture du fichier : en-tête et entités. Les commentaires `/* … *\/` hors chaînes sont ignorés. */
export function lireStep(texte: string): FichierStep {
  if (!/ISO-10303-21\s*;/.test(texte.slice(0, 2000))) throw new ErreurStep("ce fichier n'est pas un fichier STEP (ISO-10303-21)");
  const { schemas, donnees } = lireEnteteStep(texte);
  if (schemas.length > 1) throw new ErreurStep(`en-tête ambigu, plusieurs schémas déclarés (${schemas.map((s) => s.slice(0, 64)).join(", ")}) ; aucun n'est choisi à votre place`);
  const schema = schemas[0] ?? null;
  const entites = new Map<number, EntiteIfcStep>();
  const references = /#(\d+)/y;
  const types = /[A-Za-z0-9_]+/y;
  const finSection = /\bENDSEC\b/iy;
  const definitionsRepetees = new Set<number>();
  const globalIds = new Set<string>(), agregations = new Set<number>(), contenances = new Set<number>();
  const parentsAgregations = new Set<number>();
  const identitesVues = new Set<string>();
  const espacesExclus = new Set<string>();
  const proprietes = new Map<number, Set<number>>();
  const candidatsProprietes = new Map<number, EntiteIfcStep[]>();
  const produitsVus = new Set<string>();
  const produitsExclus: { type: string; globalId: string; nom: string | null }[] = [];
  let projetExclu = false;
  const parentsDesMembres = new Map<number, Set<number>>(), typesExclus = new Map<number, Set<string>>();
  function exclure(e: EntiteIfcStep) {
    if (e.type === "IFCPROJECT") projetExclu = true;
    typesExclus.set(e.id, (typesExclus.get(e.id) ?? new Set<string>()).add(e.type));
    if (e.type === "IFCPROPERTYSET" || e.type === "IFCPROPERTYSINGLEVALUE") {
      const candidats = candidatsProprietes.get(e.id) ?? [];
      candidats.push(e);
      candidatsProprietes.set(e.id, candidats);
    }
    if (e.type === "IFCRELDEFINESBYPROPERTIES") {
      const jeu = refDe(e.args[5]);
      for (const enfant of refsDe(e.args[4])) {
        const jeux = proprietes.get(enfant) ?? new Set<number>();
        if (jeu !== null) jeux.add(jeu);
        proprietes.set(enfant, jeux);
      }
    }
    const guid = candidatGlobalIdStep(e);
    if (guid && /^[0-9A-Za-z_$]{22}$/.test(guid)) {
      globalIds.add(guid);
      if (e.type === "IFCSPACE") espacesExclus.add(guid);
      // Un produit a un placement ; une ligne recopiée à l'identique n'est qu'un seul objet.
      if (!e.type.startsWith("IFCREL") && refDe(e.args[5]) !== null && !produitsVus.has(guid)) {
        produitsVus.add(guid);
        produitsExclus.push({ type: e.type, globalId: guid, nom: texteDe(e.args[2]) });
      }
    }
    if (e.type === "IFCRELAGGREGATES") {
      const parent = refDe(e.args[4]);
      if (parent !== null) parentsAgregations.add(parent);
      for (const enfant of refsDe(e.args[5])) {
        agregations.add(enfant);
        if (parent !== null) parentsDesMembres.set(enfant, (parentsDesMembres.get(enfant) ?? new Set<number>()).add(parent));
      }
    }
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      for (const enfant of refsDe(e.args[4])) contenances.add(enfant);
    }
  }
  let i = donnees;
  let complet = false;
  while (i < texte.length) {
    i = apresSeparateursStep(texte, i);
    finSection.lastIndex = i;
    if (finSection.test(texte) && texte[apresSeparateursStep(texte, finSection.lastIndex)] === ";") {
      complet = true;
      break;
    }
    if (texte[i] === ";") {
      i++;
      continue;
    }
    if (i >= texte.length) break;
    // Hors d'une entité, rien d'autre ne s'écrit : une ligne qui a perdu son « # » laisserait un objet mal placé, sans un mot.
    if (texte[i] !== "#") throw new ErreurStep(`ligne abîmée près de « ${texte.slice(i, i + 30)} »`);
    references.lastIndex = i;
    const reference = references.exec(texte);
    const egal = apresSeparateursStep(texte, references.lastIndex);
    types.lastIndex = apresSeparateursStep(texte, egal + 1);
    const type = types.exec(texte);
    const argumentsDebut = apresSeparateursStep(texte, types.lastIndex);
    if (!reference || texte[egal] !== "=" || !type || texte[argumentsDebut] !== "(") {
      throw new ErreurStep(`entité STEP illisible près de « ${texte.slice(i, i + 30)} »`);
    }
    const r = lireArguments(texte, argumentsDebut + 1);
    const id = Number(reference[1]);
    const entite = { id, type: type[0].toUpperCase(), args: r.args };
    // Compter les identités avant toute exclusion, quel que soit l’ordre des lignes.
    const guid = candidatGlobalIdStep(entite);
    if (guid && /^[0-9A-Za-z_$]{22}$/.test(guid)) {
      if (identitesVues.has(guid)) globalIds.add(guid);
      identitesVues.add(guid);
    }
    const precedente = entites.get(id);
    if (precedente || definitionsRepetees.has(id)) {
      if (precedente) {
        exclure(precedente);
        entites.delete(id);
        definitionsRepetees.add(id);
      }
      exclure(entite);
    } else {
      entites.set(id, entite);
    }
    const fin = apresSeparateursStep(texte, r.fin);
    if (fin === texte.length) break;
    if (texte[fin] !== ";") throw new ErreurStep("fin d’entité STEP illisible");
    i = fin + 1;
  }
  if (!complet) throw new ErreurStep("fichier incomplet, sa fin manque ; exportez-le ou téléchargez-le de nouveau");
  if (!definitionsRepetees.size && !globalIds.size) return { schema, entites };
  // Les relations encore accessibles par numéro peuvent aussi avoir une identité ambiguë.
  for (const e of entites.values()) {
    if (e.type !== "IFCRELAGGREGATES" && e.type !== "IFCRELCONTAINEDINSPATIALSTRUCTURE") continue;
    const guid = candidatGlobalIdStep(e);
    if (guid && globalIds.has(guid)) exclure(e);
  }
  return { schema, entites, definitionsRepetees, ambiguites: {
    projetExclu, espacesExclus, globalIds, parentsAgregations, agregations, contenances, parentsDesMembres, typesExclus, proprietes, candidatsProprietes, produitsExclus,
  } };
}

// Accès typés aux arguments.
export const refDe = (a: ArgStep | undefined): number | null => (a !== null && typeof a === "object" && "ref" in a ? a.ref : null);
export const texteDe = (a: ArgStep | undefined): string | null => (a !== null && typeof a === "object" && "texte" in a ? a.texte : a !== null && typeof a === "object" && "type" in a ? texteDe(a.valeur) : null);
export const nombreDe = (a: ArgStep | undefined): number | null => (typeof a === "number" ? a : a !== null && typeof a === "object" && "type" in a ? nombreDe(a.valeur) : null);
export const enumDe = (a: ArgStep | undefined): string | null => (a !== null && typeof a === "object" && "enum" in a ? a.enum : null);
export const listeDe = (a: ArgStep | undefined): readonly ArgStep[] => (Array.isArray(a) ? a : []);
export const refsDe = (a: ArgStep | undefined): number[] => listeDe(a).flatMap((x) => {
  const r = refDe(x);
  return r === null ? [] : [r];
});

/** Seul le premier attribut hérité d’IfcRoot sert de GlobalId. */
export function candidatGlobalIdStep(e: EntiteIfcStep): string | null {
  return estIfcRoot(e.type) ? texteDe(e.args[0]) : null;
}

export function identiteAmbigue(fichier: FichierStep, entite: EntiteIfcStep): boolean {
  const guid = candidatGlobalIdStep(entite);
  return guid !== null && fichier.ambiguites?.globalIds.has(guid) === true;
}

/** Suit uniquement les références de la preuve demandée, même dans une liste ou un cycle. */
export function dependDeDefinitionRepetee(fichier: FichierStep, ...racines: (ArgStep | undefined)[]): boolean {
  const numeros = fichier.definitionsRepetees;
  if (!numeros) return false;
  const visites = new Set<number>();
  const pile = racines;
  while (pile.length) {
    const arg = pile.pop();
    if (!arg || typeof arg !== "object") continue;
    if ("ref" in arg) {
      if (numeros.has(arg.ref)) return true;
      if (visites.has(arg.ref)) continue;
      visites.add(arg.ref);
      const cible = fichier.entites.get(arg.ref);
      if (cible && identiteAmbigue(fichier, cible)) return true;
      if (cible) for (const valeur of cible.args) pile.push(valeur);
    } else if ("valeur" in arg) pile.push(arg.valeur);
    else if (Array.isArray(arg)) for (const valeur of arg) pile.push(valeur);
  }
  return false;
}

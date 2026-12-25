/**
 * Extension « Composants dynamiques » (25 novembre 2026), d'après les Dynamic Components de SketchUp : un composant
 * porte des **paramètres** (valeur ou formule de tableur « =… »), dont certains sont montrés comme **options** (zone de
 * texte ou liste), et des **règles** qui fixent par formule les attributs prédéfinis de ses objets enfants — position
 * (X, Y, Z), taille (LenX, LenY, LenZ), rotation (RotX, RotY, RotZ), masquage (Hidden), matière (Material), répétition
 * (Copies, avec la variable Copy). Pur : ni React, ni DOM, aucun code exécuté — les formules sont lues par
 * l'interpréteur ci-dessous.
 *
 * Phase 1, lot 1 (26 novembre 2026) : RotX et RotY ; une règle lit l'attribut d'un autre objet du composant
 * (« Pied!LenZ ») ; action au clic de l'outil Interagir (`surClic`, « onClick » de SketchUp : SET et ALTER).
 *
 * Écarts déclarés avec SketchUp : longueurs en **mètres** (SketchUp : pouces) ; tout est rangé sur la définition du
 * composant, donc une option change toutes ses instances (« Rendre unique » pour en détacher une) ; rotation composée
 * dans l'ordre fixé par Fadi, RotX puis RotY puis RotZ autour des axes du composant ; un objet est désigné par son nom
 * (un seul mot : lettres, chiffres, « _ ») et seuls ses attributs prédéfinis se lisent ; au clic, SET et ALTER passent
 * tous deux à la valeur suivante de leur liste, sans animation (ni ANIMATE, ni REDRAW, ni GOTOSCENE) ; pas de fonction
 * aléatoire.
 */
import { annotationsDe } from "./annotations.js";
import { formaterLongueurUnite, saisieDuProjet } from "./saisie-projet.js";
import { ATTRIBUTS_DYNAMIQUES, type AttributDynamique, type ComposantDynamique, type Contexte, type Definition, type Id, type Matrice4, type Modele, type Occurrence, type ParametreDynamique, type PlageOptionDynamique, type RegleDynamique, appliquer, dupliquerDefinition, nombreInstances, separerCopie } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";

export type ValeurDynamique = number | string;
/**
 * Messages d'erreur, par clé. Le texte français ci-dessous sert de `message` ; l'interface traduit par la clé et ses
 * arguments (`planche.dynamique.erreur.<clé>`), pour qu'une erreur soit lue dans la langue de l'interface.
 */
export const MESSAGES_ERREUR_DYNAMIQUE = {
  "nombre-illisible": "Nombre illisible à la position {position}.",
  guillemet: "Guillemet non fermé.",
  reference: "Référence « {nom}! » : aucun objet de ce nom dans le composant.",
  "reference-ambigue": "Référence « {nom}! » : plusieurs objets du composant portent ce nom.",
  projet: "Paramètre du projet « {nom} » inconnu : déclarez-le dans Info modèle, Paramètres du projet.",
  "reference-attribut": "Référence « {nom}!{attribut} » : attribut inconnu (X, Y, Z, LenX, LenY, LenZ, RotX, RotY, RotZ, Hidden, Material, Copies).",
  "reference-parametre": "Référence « {nom}! » : un paramètre ne lit pas les objets ; seule une règle le peut.",
  "reference-erreur": "Référence « {nom}!{attribut} » : la règle de cet attribut est en erreur.",
  action: "Action au clic inconnue : « {nom} » (SET ou ALTER attendus).",
  "action-forme": "Action au clic illisible : « {texte} ».",
  "action-parametre": "{action} : « {nom} » n'est pas un paramètre du composant.",
  "sans-clic": "Ce composant n'a pas d'action au clic.",
  caractere: "Caractère inattendu « {texte} ».",
  "nombre-vide": "Nombre attendu ({quoi}), texte vide reçu.",
  "nombre-attendu": "Nombre attendu ({quoi}), « {texte} » reçu.",
  argument: "Argument manquant.",
  racine: "Racine d'un nombre négatif.",
  logarithme: "Logarithme d'un nombre négatif ou nul.",
  choose: "CHOOSE : rang hors de la liste.",
  option: "{fonction} : « {nom} » n'est pas un paramètre à liste.",
  "option-hors-plage": "« {nom} » : la valeur doit être comprise entre {min} et {max}, par pas de {pas}.",
  "option-groupe": "« {valeur} » n’est pas un choix commun pour « {nom} ».",
  incomplete: "Formule incomplète.",
  parenthese: "Parenthèse non fermée.",
  "parenthese-apres": "Parenthèse non fermée après {nom}.",
  fonction: "Fonction inconnue : {nom}.",
  nom: "Nom inconnu : {nom}.",
  inattendu: "« {texte} » inattendu.",
  division: "Division par zéro.",
  circulaire: "Référence circulaire par « {nom} ».",
  objet: "Objet introuvable dans le composant : ses règles sont sans effet.",
  copies: "Copies : un entier de 0 à {max} (reçu {recu}).",
  longueur: "{attribut} : une longueur strictement positive (reçu {recu}).",
  epaisseur: "{attribut} : l'objet n'a pas d'épaisseur dans cette direction, il ne peut pas être étiré.",
  matiere: "Matière inconnue : « {nom} ». Créez-la dans le panneau Matériaux.",
  composant: "Composant introuvable.",
  "pas-dynamique": "Ce composant n'est pas dynamique.",
  limites: "Description trop longue ou invalide : 64 paramètres, 512 règles, 500 caractères par valeur ou formule, 80 par libellé, 50 choix par liste ; noms de paramètres distincts.",
  profondeur: "Composants dynamiques emboîtés sur plus de {max} niveaux : rien n'a été modifié.",
  redessins: "Ce geste demande {n} recalculs, la limite est {max} : rien n'a été modifié.",
  "redessins-plus": "Ce geste demande plus de {n} recalculs, la limite est {max} : rien n'a été modifié.",
  boucle: "Un composant se contient lui-même ({chaine}) : rien n'a été modifié.",
  "longueur-choix": "« {nom} » n'admet pas {recu} : valeurs possibles {valeurs}.",
  etire: "étiré sur {attribut}, pas recalculé : aucune de ses formules ne lit une option {attribut}.",
  "etire-oblique": "étiré, pas recalculé, car l'échelle n'est pas dans ses axes.",
  "etire-contenu": "contient des composants dynamiques, étirés avec lui et pas recalculés.",
  "taille-reprise": "Taille affichée reprise : {valeur}.",
  inconnue: "Erreur : {texte}",
} as const;
export type CleErreurDynamique = keyof typeof MESSAGES_ERREUR_DYNAMIQUE;
type ArgsErreur = Readonly<Record<string, string>>;
const rediger = (cle: CleErreurDynamique, args: ArgsErreur): string => MESSAGES_ERREUR_DYNAMIQUE[cle].replace(/\{(\w+)\}/g, (_, k: string) => args[k] ?? "");
export class ErreurFormule extends Error {
  constructor(readonly cle: CleErreurDynamique, readonly args: ArgsErreur = {}) {
    super(rediger(cle, args));
  }
}
const refus = (cle: CleErreurDynamique, args: ArgsErreur = {}): never => {
  throw new ErreurFormule(cle, args);
};

// ————————————————————————————————————————————————————————————————————————————————— Formules

type Jeton =
  | { readonly t: "nombre"; readonly v: number }
  | { readonly t: "texte"; readonly v: string }
  | { readonly t: "nom"; readonly v: string }
  | { readonly t: "op"; readonly v: string }
  /** « Objet!Attribut » : attribut prédéfini d'un autre objet du composant. */
  | { readonly t: "ref"; readonly v: string; readonly attribut: string }
  | { readonly t: "projet"; readonly v: string };

function decouper(source: string): Jeton[] {
  const jetons: Jeton[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i] as string;
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?|^[0-9]+\.?/.exec(source.slice(i));
      if (!m) refus("nombre-illisible", { position: String(i + 1) });
      jetons.push({ t: "nombre", v: Number((m as RegExpExecArray)[0]) });
      i += (m as RegExpExecArray)[0].length;
    } else if (c === '"') {
      let j = i + 1;
      let texte = "";
      while (j < source.length && source[j] !== '"') {
        if (source[j] === "\\" && j + 1 < source.length) j++;
        texte += source[j];
        j++;
      }
      if (j >= source.length) refus("guillemet");
      jetons.push({ t: "texte", v: texte });
      i = j + 1;
    } else if (/[A-Za-zÀ-ÿ_]/.test(c)) {
      const m = /^[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_]*/.exec(source.slice(i)) as RegExpExecArray;
      i += m[0].length;
      // « Parent!nom » (écriture de SketchUp) désigne un paramètre du composant : le préfixe est admis et ignoré.
      // « Objet!Attribut » lit un attribut prédéfini d'un autre objet du composant (phase 1, lot 1).
      if (source[i] === "!") {
        i++;
        if (m[0].toLowerCase() === "parent") continue;
        // (F18, lot 1) « Projet!module » lit un paramètre nommé du projet (Info modèle), en mètres.
        if (m[0].toLowerCase() === "projet") {
          const n = /^[\p{L}_][\p{L}\d_]*/u.exec(source.slice(i));
          if (!n) refus("projet", { nom: "" });
          i += (n as RegExpExecArray)[0].length;
          jetons.push({ t: "projet", v: (n as RegExpExecArray)[0] });
          continue;
        }
        const a = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i));
        if (!a) refus("reference-attribut", { nom: m[0], attribut: "" });
        i += (a as RegExpExecArray)[0].length;
        jetons.push({ t: "ref", v: m[0], attribut: (a as RegExpExecArray)[0] });
        continue;
      }
      jetons.push({ t: "nom", v: m[0] });
    } else {
      const deux = source.slice(i, i + 2);
      const op = ["<=", ">=", "<>"].includes(deux) ? deux : c;
      if (!"+-*/^&=<>(),;".includes(op[0] as string)) refus("caractere", { texte: c });
      jetons.push({ t: "op", v: op === ";" ? "," : op });
      i += op.length;
    }
  }
  return jetons;
}

export type LienFormuleDynamique =
  | {readonly type:"parametre"|"projet";readonly nom:string}
  | {readonly type:"attribut";readonly objet:string;readonly attribut:string};

/** Références lexicales de la grammaire native, sans évaluer une expression ni lire les mots entre guillemets.
 * Exception voulue : OPTIONINDEX / OPTIONLABEL lisent le nom du paramètre indiqué dans leur premier argument. */
export function liensFormuleDynamique(source:string):readonly LienFormuleDynamique[] {
  const s=source.trim();
  if(!s.startsWith("="))return [];
  const jetons=decouper(s.slice(1)), liens:LienFormuleDynamique[]=[], cles=new Set<string>();
  const ajouter=(l:LienFormuleDynamique)=>{
    const brut=JSON.stringify(l), cle=l.type==="projet"?brut:brut.toLowerCase();
    if(!cles.has(cle)){cles.add(cle);liens.push(l);}
  };
  for(const [i,j] of jetons.entries()){
    if(j.t==="projet")ajouter({type:"projet",nom:j.v});
    if(j.t==="ref")ajouter({type:"attribut",objet:j.v,attribut:j.attribut});
    if(j.t!=="nom")continue;
    const suivant=jetons[i+1];
    if(suivant?.t==="op"&&suivant.v==="("){
      const fonction=j.v.toUpperCase(), arg=jetons[i+2];
      if((fonction==="OPTIONINDEX"||fonction==="OPTIONLABEL")&&arg?.t==="texte")ajouter({type:"parametre",nom:arg.v});
      continue;
    }
    ajouter({type:"parametre",nom:j.v});
  }
  return liens;
}

export interface EnvironnementFormule {
  /** Valeur d'un nom (paramètre, `Copy`), ou `undefined` s'il est inconnu. */
  readonly valeur: (nom: string) => ValeurDynamique | undefined;
  /** Paramètre à liste : rang (1…) et libellé du choix courant, pour OPTIONINDEX / OPTIONLABEL. */
  readonly option?: (nom: string) => { readonly rang: number; readonly libelle: string } | undefined;
  /** (Phase 1, lot 1) Attribut d'un autre objet du composant (« Pied!LenZ ») ; absent = refusé (formule d'un paramètre). */
  readonly reference?: (objet: string, attribut: string) => ValeurDynamique;
  /** (F18, lot 1) Paramètre nommé du projet (« Projet!module »), en mètres ; absent ou `undefined` = refusé. */
  readonly projet?: (nom: string) => number | undefined;
}

const nombre = (v: ValeurDynamique, quoi = "valeur"): number => {
  const n = typeof v === "number" ? v : Number(v.trim().replace(",", "."));
  if (typeof v === "string" && v.trim() === "") refus("nombre-vide", { quoi });
  return Number.isFinite(n) ? n : refus("nombre-attendu", { quoi, texte: String(v) });
};
const texte = (v: ValeurDynamique): string => (typeof v === "number" ? String(Number(v.toFixed(9))) : v);
const vrai = (v: ValeurDynamique): boolean => (typeof v === "number" ? v !== 0 : v !== "" && v !== "0");
const RAD = Math.PI / 180;

type Fonction = (a: ValeurDynamique[], env: EnvironnementFormule) => ValeurDynamique;
const n1 = (f: (x: number) => number): Fonction => (a) => f(nombre(a[0] ?? refus("argument")));
const multiple = (x: number, pas: number, f: (q: number) => number): number => (pas === 0 ? 0 : f(x / pas) * pas);
const FONCTIONS: Readonly<Record<string, Fonction>> = {
  ABS: n1(Math.abs), INT: n1(Math.floor), SQRT: n1((x) => (x < 0 ? refus("racine") : Math.sqrt(x))), SIGN: n1(Math.sign), EXP: n1(Math.exp),
  LN: n1((x) => (x <= 0 ? refus("logarithme") : Math.log(x))), LOG10: n1((x) => (x <= 0 ? refus("logarithme") : Math.log10(x))),
  DEGREES: n1((x) => x / RAD), RADIANS: n1((x) => x * RAD), EVEN: n1((x) => Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2), ODD: n1((x) => Math.sign(x || 1) * (Math.ceil((Math.abs(x) - 1) / 2) * 2 + 1)),
  SIN: n1((x) => Math.sin(x * RAD)), COS: n1((x) => Math.cos(x * RAD)), TAN: n1((x) => Math.tan(x * RAD)),
  ASIN: n1((x) => Math.asin(x) / RAD), ACOS: n1((x) => Math.acos(x) / RAD), ATAN: n1((x) => Math.atan(x) / RAD),
  PI: () => Math.PI, TRUE: () => 1, FALSE: () => 0,
  ROUND: (a) => { const p = 10 ** Math.round(nombre(a[1] ?? 0)); return Math.round(nombre(a[0] ?? refus("argument")) * p) / p; },
  CEILING: (a) => multiple(nombre(a[0] ?? refus("argument")), nombre(a[1] ?? 1), Math.ceil),
  FLOOR: (a) => multiple(nombre(a[0] ?? refus("argument")), nombre(a[1] ?? 1), Math.floor),
  LARGEST: (a) => Math.max(...a.map((x) => nombre(x))), MAX: (a) => Math.max(...a.map((x) => nombre(x))),
  SMALLEST: (a) => Math.min(...a.map((x) => nombre(x))), MIN: (a) => Math.min(...a.map((x) => nombre(x))),
  NEAREST: (a) => { const x = nombre(a[0] ?? refus("argument")); const c = a.slice(1).map((v) => nombre(v)); return c.length ? c.reduce((m, v) => (Math.abs(v - x) < Math.abs(m - x) ? v : m)) : x; },
  CHOOSE: (a) => a[Math.round(nombre(a[0] ?? refus("argument")))] ?? refus("choose"),
  IF: (a) => (vrai(a[0] ?? refus("argument")) ? a[1] ?? 1 : a[2] ?? 0),
  AND: (a) => (a.every(vrai) ? 1 : 0), OR: (a) => (a.some(vrai) ? 1 : 0), NOT: (a) => (vrai(a[0] ?? 0) ? 0 : 1),
  CONCATENATE: (a) => a.map(texte).join(""), LEN: (a) => texte(a[0] ?? "").length, UPPER: (a) => texte(a[0] ?? "").toUpperCase(), LOWER: (a) => texte(a[0] ?? "").toLowerCase(),
  TRIM: (a) => texte(a[0] ?? "").trim(), VALUE: (a) => nombre(a[0] ?? ""), EXACT: (a) => (texte(a[0] ?? "") === texte(a[1] ?? "") ? 1 : 0),
  LEFT: (a) => texte(a[0] ?? "").slice(0, Math.max(0, nombre(a[1] ?? 1))), RIGHT: (a) => { const s = texte(a[0] ?? ""); return s.slice(Math.max(0, s.length - Math.max(0, nombre(a[1] ?? 1)))); },
  MID: (a) => texte(a[0] ?? "").substr(Math.max(0, nombre(a[1] ?? 1) - 1), Math.max(0, nombre(a[2] ?? 1))),
  OPTIONINDEX: (a, env) => env.option?.(texte(a[0] ?? ""))?.rang ?? refus("option", { fonction: "OPTIONINDEX", nom: texte(a[0] ?? "") }),
  OPTIONLABEL: (a, env) => env.option?.(texte(a[0] ?? ""))?.libelle ?? refus("option", { fonction: "OPTIONLABEL", nom: texte(a[0] ?? "") }),
};
/** Fonctions admises dans une formule, pour l'aide du panneau. */
export const FONCTIONS_DYNAMIQUES: readonly string[] = Object.freeze(Object.keys(FONCTIONS).sort());

/** Évalue une formule (sans le « = » de tête). Lève `ErreurFormule` avec un message français. */
export function evaluerFormule(source: string, env: EnvironnementFormule): ValeurDynamique {
  const j = decouper(source);
  let i = 0;
  const vu = (v: string): boolean => j[i]?.t === "op" && j[i]?.v === v;
  const primaire = (): ValeurDynamique => {
    const x = j[i++];
    if (!x) return refus("incomplete");
    if (x.t === "nombre" || x.t === "texte") return x.v;
    if (x.t === "ref") return env.reference ? env.reference(x.v, x.attribut) : refus("reference-parametre", { nom: x.v });
    if (x.t === "projet") return env.projet?.(x.v) ?? refus("projet", { nom: x.v });
    if (x.t === "op" && x.v === "(") {
      const v = comparaison();
      if (!vu(")")) refus("parenthese");
      i++;
      return v;
    }
    if (x.t === "op" && x.v === "-") return -nombre(puissance());
    if (x.t === "op" && x.v === "+") return nombre(puissance());
    if (x.t === "nom") {
      if (vu("(")) {
        i++;
        const f = FONCTIONS[x.v.toUpperCase()] ?? refus("fonction", { nom: x.v });
        const args: ValeurDynamique[] = [];
        if (!vu(")")) {
          do args.push(comparaison());
          while (vu(",") && ++i);
        }
        if (!vu(")")) refus("parenthese-apres", { nom: x.v });
        i++;
        return f(args, env);
      }
      return env.valeur(x.v) ?? refus("nom", { nom: x.v });
    }
    return refus("inattendu", { texte: String(x.v) });
  };
  const puissance = (): ValeurDynamique => {
    const g = primaire();
    if (!vu("^")) return g;
    i++;
    return nombre(g) ** nombre(puissance());
  };
  const produit = (): ValeurDynamique => {
    let g = puissance();
    while (vu("*") || vu("/")) {
      const op = (j[i++] as Jeton).v;
      const d = nombre(puissance());
      if (op === "/" && d === 0) refus("division");
      g = op === "*" ? nombre(g) * d : nombre(g) / d;
    }
    return g;
  };
  const somme = (): ValeurDynamique => {
    let g = produit();
    while (vu("+") || vu("-")) {
      const op = (j[i++] as Jeton).v;
      const d = nombre(produit());
      g = op === "+" ? nombre(g) + d : nombre(g) - d;
    }
    return g;
  };
  const chaine = (): ValeurDynamique => {
    let g = somme();
    while (vu("&")) {
      i++;
      g = texte(g) + texte(somme());
    }
    return g;
  };
  function comparaison(): ValeurDynamique {
    const g = chaine();
    const op = j[i]?.t === "op" && ["=", "<>", "<", ">", "<=", ">="].includes((j[i] as Jeton).v as string) ? ((j[i++] as Jeton).v as string) : null;
    if (!op) return g;
    const d = chaine();
    const nums = typeof g === "number" && typeof d === "number";
    const c = nums ? (g as number) - (d as number) : texte(g).localeCompare(texte(d));
    const ok = op === "=" ? (nums ? Math.abs(c) < 1e-9 : c === 0) : op === "<>" ? (nums ? Math.abs(c) >= 1e-9 : c !== 0) : op === "<" ? c < 0 : op === ">" ? c > 0 : op === "<=" ? c <= 0 : c >= 0;
    return ok ? 1 : 0;
  }
  const v = comparaison();
  if (i < j.length) refus("inattendu", { texte: String((j[i] as Jeton).v) });
  return v;
}

/** (F18, lot 1) Longueur saisie avec son unité (« 60 cm », « 1,20 m », « 600 mm »). */
const LONGUEUR_SAISIE = /^(-?\d+(?:[.,]\d+)?)\s*(mm|cm|m)$/i;
const FACTEUR_UNITE: Readonly<Record<string, number>> = { m: 1, cm: 0.01, mm: 0.001 };

/**
 * Valeur saisie : formule si elle commence par « = », nombre si elle en est un (virgule ou point), longueur avec son
 * unité convertie en mètres (F18, lot 1), texte sinon.
 */
export function evaluerSaisie(saisie: string, env: EnvironnementFormule): ValeurDynamique {
  const s = saisie.trim();
  if (s.startsWith("=")) return evaluerFormule(s.slice(1), env);
  const n = Number(s.replace(",", "."));
  if (s !== "" && Number.isFinite(n)) return n;
  const l = LONGUEUR_SAISIE.exec(s);
  return l ? Number(((Number((l[1] as string).replace(",", ".")) * (FACTEUR_UNITE[(l[2] as string).toLowerCase()] as number))).toFixed(9)) : s;
}

/** (F18, lot 1) Paramètres du projet lus par une saisie (« Projet!module »), dans l'ordre, sans doublon. */
export function parametresProjetLus(saisie: string): string[] {
  const s = saisie.trim();
  if (!s.startsWith("=")) return [];
  const noms: string[] = [];
  for (const m of s.matchAll(/projet!([\p{L}_][\p{L}\d_]*)/giu)) if (!noms.includes(m[1] as string)) noms.push(m[1] as string);
  return noms;
}

/**
 * (F18, lot 1) Un paramètre est une longueur quand sa valeur est saisie avec une unité de longueur ou que sa formule lit
 * un paramètre du projet (toujours en mètres) : il s'affiche alors dans l'unité du projet.
 */
export const estParametreLongueur = (p: Pick<ParametreDynamique, "valeur">): boolean => LONGUEUR_SAISIE.test(p.valeur.trim()) || parametresProjetLus(p.valeur).length > 0;

/** (F18, lot 1) Ce que les formules lisent hors du composant : paramètres du projet, nom et balise du composant. */
export interface ContexteFormule {
  readonly projet?: Readonly<Record<string, number>>;
  /** Nom du composant (lu par « Nom » quand aucun paramètre ne porte ce nom). */
  readonly nom?: string;
  /** Nom de la balise commune à toutes ses occurrences, sinon "" (lu par « Balise »). */
  readonly balise?: string;
}

/** (F18, lot 1) Contexte des formules d'un composant dynamique, lu dans la Planche. */
export function contexteFormule(m: Modele, definition: Id): ContexteFormule {
  const def = m.definitions[definition];
  const nom = def ? nomDynamique(def) : "";
  const projet = saisieDuProjet(m).parametres ?? {};
  // Lue seulement par une formule qui nomme « Balise » : le parcours de toute la Planche n'est fait qu'alors.
  const lireBalise = (): string => {
    const balises = new Set<string>();
    const parcourir = (c: Contexte) => {
      for (const o of Object.values(c.occurrences)) if (o.definition === definition) balises.add(o.balise ?? "");
    };
    parcourir(m.racine);
    for (const d of Object.values(m.definitions)) parcourir(d.contenu);
    const seule = balises.size === 1 ? [...balises][0] : "";
    return seule ? (annotationsDe(m.annotations).balises[seule]?.nom ?? "") : "";
  };
  return { projet, nom, get balise() { return lireBalise(); } };
}

// ————————————————————————————————————————————————————————————————————————————————— Paramètres

export interface ErreurDynamique {
  /** Paramètre ou règle en cause (« Largeur », « o12.LenX »). */
  readonly ou: string;
  /** Texte français ; l'interface traduit par `cle` et `args`. */
  readonly message: string;
  readonly cle: CleErreurDynamique;
  readonly args: Readonly<Record<string, string>>;
}
export const erreur = (ou: string, cle: CleErreurDynamique, args: ArgsErreur = {}): ErreurDynamique => ({ ou, message: rediger(cle, args), cle, args });
export const depuis = (ou: string, e: unknown): ErreurDynamique => (e instanceof ErreurFormule ? { ou, message: e.message, cle: e.cle, args: e.args } : erreur(ou, "inconnue", { texte: e instanceof Error ? e.message : String(e) }));

export const NOM_PARAMETRE = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_]{0,39}$/;
const RESERVES: ReadonlySet<string> = new Set(["copy", "parent", ...Object.keys(FONCTIONS).map((f) => f.toLowerCase())]);
/** Nom de paramètre admis : commence par une lettre, sans espace (règle de SketchUp), ni mot réservé. */
export const nomParametreValide = (nom: string): boolean => NOM_PARAMETRE.test(nom) && !RESERVES.has(nom.toLowerCase());


export function estPlageOptionDynamique(x:unknown):x is PlageOptionDynamique {
  if(typeof x!=="object"||x===null||Array.isArray(x))return false;
  const {minimum,maximum,pas}=x as Partial<PlageOptionDynamique>;
  return typeof minimum==="number"&&typeof maximum==="number"&&typeof pas==="number"
    &&Number.isFinite(minimum)&&Number.isFinite(maximum)&&Number.isFinite(pas)
    &&maximum>minimum&&pas>0&&pas<=maximum-minimum&&Number.isFinite((maximum-minimum)/pas)
    &&Number.isSafeInteger(Math.floor((maximum-minimum)/pas));
}

/** Nombre de pas d'une plage au plus pour une saisie (suivi de #877) : au-delà, le curseur n'est plus manœuvrable pas à pas. */
export const POSITIONS_PLAGE_MAX=10_000;

/**
 * Plage acceptée à la saisie : valide ET au plus POSITIONS_PLAGE_MAX pas. La lecture d'une Planche garde
 * `estPlageOptionDynamique`, plus large, pour ne jamais rendre illisible une plage déjà enregistrée.
 */
export function estPlageOptionSaisissable(x:unknown):x is PlageOptionDynamique {
  return estPlageOptionDynamique(x)&&(x.maximum-x.minimum)/x.pas<=POSITIONS_PLAGE_MAX+1e-9;
}

export function positionOptionDynamique(v:number,p:PlageOptionDynamique):number|null {
  if(!Number.isFinite(v)||!estPlageOptionDynamique(p))return null;
  const u=(v-p.minimum)/p.pas,k=Math.round(u);
  const precis=Math.min(1e-6,8*Number.EPSILON*Math.max(1,Math.abs(u)));
  if(k<0||!Number.isSafeInteger(k)||Math.abs(u-k)>precis||v>p.maximum+p.pas*precis)return null;
  return k;
}
function verifierPlageOption(p:ParametreDynamique,v:ValeurDynamique):void {
  const plage=p.option?.plage;
  if(plage&&(typeof v!=="number"||positionOptionDynamique(v,plage)===null))refus("option-hors-plage",{
    nom:p.nom,min:String(plage.minimum),max:String(plage.maximum),pas:String(plage.pas),
  });
}
/** Évalue tous les paramètres (dans l'ordre de leurs dépendances) ; une boucle ou une erreur est rapportée, jamais devinée. */
export function evaluerParametres(dyn: ComposantDynamique, contexte: ContexteFormule = {}): { readonly env: EnvironnementFormule; readonly valeurs: Readonly<Record<string, ValeurDynamique>>; readonly erreurs: ErreurDynamique[] } {
  const parNom = new Map(dyn.parametres.map((p) => [p.nom.toLowerCase(), p]));
  const connues = new Map<string, ValeurDynamique>();
  const erreurs: ErreurDynamique[] = [];
  const enCours = new Set<string>();
  const projet = (nom: string): number | undefined => contexte.projet?.[nom];
  const option = (nom: string) => {
    const p = parNom.get(nom.toLowerCase());
    if (!p?.option?.choix) return undefined;
    const rang = p.option.choix.findIndex((c) => c.valeur === p.valeur);
    return rang < 0 ? undefined : { rang: rang + 1, libelle: (p.option.choix[rang] as { libelle: string }).libelle };
  };
  const valeur = (nom: string): ValeurDynamique | undefined => {
    const cle = nom.toLowerCase();
    const p = parNom.get(cle);
    if (!p) return cle === "nom" ? contexte.nom : cle === "balise" ? contexte.balise : undefined;
    if (connues.has(cle)) return connues.get(cle);
    if (enCours.has(cle)) return refus("circulaire", { nom: p.nom });
    enCours.add(cle);
    try {
      const v = evaluerSaisie(p.valeur, { valeur, option, projet });
      verifierPlageOption(p,v);
      connues.set(cle, v);
      return v;
    } finally {
      enCours.delete(cle);
    }
  };
  const valeurs: Record<string, ValeurDynamique> = {};
  for (const p of dyn.parametres) {
    try {
      valeurs[p.nom] = valeur(p.nom) as ValeurDynamique;
    } catch (e) {
      erreurs.push(depuis(p.nom, e));
    }
  }
  return { env: { valeur, option, projet }, valeurs, erreurs };
}

// ————————————————————————————————————————————————————————————————————————————————— Redessin

/** Boîte englobante du contenu d'une définition dans son repère local (objets imbriqués compris), ou `null` s'il est vide. */
export function boiteDefinition(m: Modele, definition: Id, pile: readonly Id[] = []): { readonly min: Vec3; readonly max: Vec3 } | null {
  const d = m.definitions[definition];
  if (!d || pile.includes(definition)) return null;
  let min: Vec3 | null = null;
  let max: Vec3 | null = null;
  const etendre = (p: Vec3) => {
    min = min ? { x: Math.min(min.x, p.x), y: Math.min(min.y, p.y), z: Math.min(min.z, p.z) } : p;
    max = max ? { x: Math.max(max.x, p.x), y: Math.max(max.y, p.y), z: Math.max(max.z, p.z) } : p;
  };
  for (const s of Object.values(d.contenu.sommets)) etendre(s.position);
  for (const o of Object.values(d.contenu.occurrences)) {
    const b = boiteDefinition(m, o.definition, [...pile, definition]);
    if (!b) continue;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) etendre(appliquer(o.transformation, { x, y, z }));
  }
  return min && max ? { min, max } : null;
}

const colonne = (M: Matrice4, c: number): Vec3 => ({ x: M[c] as number, y: M[4 + c] as number, z: M[8 + c] as number });
const norme = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
/** Plafond de copies par objet : au-delà, la règle est refusée (jamais tronquée en silence). */
export const COPIES_MAX = 200;

/** Matrice d'un objet : axes unitaires × échelles, puis translation. */
function matrice(axes: readonly [Vec3, Vec3, Vec3], echelles: readonly [number, number, number], t: Vec3): Matrice4 {
  const [u, v, w] = axes;
  const [a, b, c] = echelles;
  return [u.x * a, v.x * b, w.x * c, t.x, u.y * a, v.y * b, w.y * c, t.y, u.z * a, v.z * b, w.z * c, t.z, 0, 0, 0, 1];
}

export interface ResultatDynamique {
  readonly modele: Modele;
  readonly erreurs: ErreurDynamique[];
}

/** Avis : la règle ou le geste a bien eu lieu ; tout autre message signale un effet refusé. */
export const estAvisDynamique = (e: ErreurDynamique): boolean => e.cle === "etire" || e.cle === "etire-oblique" || e.cle === "etire-contenu" || e.cle === "taille-reprise";

// ————————————————————————————————————————————————————————————————————————————————— Longueurs reçues (DC-0)

export type AttributLongueur = "LenX" | "LenY" | "LenZ";
export const ATTRIBUTS_LONGUEUR: readonly AttributLongueur[] = ["LenX", "LenY", "LenZ"];
export type LongueursDynamiques = Partial<Record<AttributLongueur, number>>;
/** Niveaux de composants dynamiques emboîtés, et redessins, admis pour un seul geste ; au-delà, tout le geste est refusé. */
export const PROFONDEUR_MAX = 8;
export const REDESSINS_MAX = 2000;
/** Composants évalués, au plus, pour compter les redessins d'un geste ; au-delà, le nombre annoncé est « plus de ». */
const COMPTE_MAX = 400;
const TOL_ECHELLE = 1e-7;
const proche = (a: number, b: number): boolean => Math.abs(a - b) <= TOL_ECHELLE * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Paramètre par lequel un composant reçoit une longueur (« Ajuster à la face » suit la même convention) : il porte le nom
 * de l'attribut, sa valeur est saisie (pas une formule) et une formule du composant la lit. Sinon le composant s'étire.
 */
export function parametreLongueur(dyn: ComposantDynamique | undefined, attribut: AttributLongueur): ParametreDynamique | undefined {
  const cle = attribut.toLowerCase();
  const p = dyn?.parametres.find((x) => x.nom.toLowerCase() === cle);
  if (!dyn || !p || p.valeur.trimStart().startsWith("=")) return undefined;
  const lu = (f: string): boolean => {
    try {
      return liensFormuleDynamique(f).some((l) => l.type === "parametre" && l.nom.toLowerCase() === cle);
    } catch {
      return false;
    }
  };
  return dyn.parametres.some((x) => x !== p && lu(x.valeur)) || dyn.regles.some((x) => lu(x.formule)) ? p : undefined;
}
const longueurSaisie = (p: ParametreDynamique | undefined): number | undefined => {
  if (!p) return undefined;
  try {
    const v = evaluerSaisie(p.valeur, { valeur: () => undefined });
    return typeof v === "number" ? v : Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : undefined;
  } catch {
    return undefined;
  }
};
/** Longueur portée par le paramètre LenX, LenY ou LenZ d'un composant qui la reçoit, sinon `undefined`. */
export const longueurRecue = (dyn: ComposantDynamique | undefined, attribut: AttributLongueur): number | undefined => longueurSaisie(parametreLongueur(dyn, attribut));

export function ecrireLongueurs(m: Modele, dyn: ComposantDynamique, longueurs: LongueursDynamiques): ComposantDynamique {
  let suite = dyn;
  for (const a of ATTRIBUTS_LONGUEUR) {
    const v = longueurs[a];
    const p = parametreLongueur(dyn, a);
    if (v === undefined || !p) continue;
    if (!(v > 0) || !Number.isFinite(v)) refus("longueur", { attribut: a, recu: String(v) });
    let valeur = `${Number(v.toFixed(9))}${LONGUEUR_SAISIE.test(p.valeur.trim()) ? " m" : ""}`;
    if (p.option?.choix?.length) {
      const choix = p.option.choix.find((c) => proche(longueurSaisie({ nom: p.nom, valeur: c.valeur }) ?? Number.NaN, v));
      if (!choix) return refus("longueur-choix", { nom: p.nom, recu: enLongueur(m, v), valeurs: p.option.choix.map((c) => c.libelle).join(", ") });
      valeur = choix.valeur;
    }
    verifierPlageOption(p, v);
    suite = { ...suite, parametres: suite.parametres.map((x) => (x.nom === p.nom ? { ...x, valeur } : x)) };
  }
  return suite;
}
export const enLongueur = (m: Modele, v: number): string => formaterLongueurUnite(v, annotationsDe(m.annotations).reglages?.uniteSaisie, ",");

/** Nom affiché d'une définition sans la dimension que le moteur y a ajoutée : celui que lisent les formules. */
export function nomDynamique(def: Definition): string {
  const n = def.dynamique?.nomme;
  return n && nomSuivi(def.nom, n) ? n.origine : def.nom;
}
const nomSuivi = (nom: string, n: { readonly origine: string; readonly suffixe: string }): boolean => nom.replace(/#\d+$/, "") === (n.suffixe ? `${n.origine} ${n.suffixe}` : n.origine);
/** « Étagère » détachée devient « Étagère 6,00 m », puis suit sa dimension ; un nom changé à la main n'est plus touché. */
function nommer(m: Modele, id: Id): Modele {
  const def = m.definitions[id];
  const dyn = def?.dynamique;
  if (!def || !dyn?.nomme || !nomSuivi(def.nom, dyn.nomme)) return m;
  const suffixe = ATTRIBUTS_LONGUEUR.flatMap((a) => {
    const v = longueurRecue(dyn, a);
    return v === undefined ? [] : [enLongueur(m, v)];
  }).join(" × ");
  if (suffixe === dyn.nomme.suffixe) return m;
  const { origine } = dyn.nomme;
  const base = suffixe ? `${origine} ${suffixe}` : origine;
  const pris = new Set<string>();
  for (const k in m.definitions) {
    const n = (m.definitions[k] as Definition).nom;
    if (k !== id && n.startsWith(base)) pris.add(n);
  }
  let nom = base;
  for (let k = 1; pris.has(nom); k++) nom = `${base}#${k}`;
  return { ...m, definitions: { ...m.definitions, [id]: { ...def, nom, dynamique: { ...dyn, nomme: { origine, suffixe } } } } };
}
/** Définition détachée d'une autre, qui en garde le nom suivi de sa dimension (posé au redessin). */
export function detacher(m: Modele, source: Id): { modele: Modele; definition: Id } {
  const r = dupliquerDefinition(m, source);
  const def = r.modele.definitions[r.definition] as Definition;
  const origine = nomDynamique(def);
  return { modele: { ...r.modele, definitions: { ...r.modele.definitions, [r.definition]: { ...def, nom: origine, dynamique: { ...(def.dynamique as ComposantDynamique), nomme: { origine, suffixe: "" } } } } }, definition: r.definition };
}

/** Suivi d'un geste : définitions en cours (niveaux) et nombre de redessins. */
export interface Geste {
  readonly pile: readonly Id[];
  readonly compte: { n: number };
  /** Présent : rien n'est créé, les composants à redessiner à l'intérieur sont seulement notés. */
  readonly demandes?: Demande[];
  /** Compte seulement : la définition évaluée sera détachée, donc sans variante à reprendre. */
  readonly neuf?: boolean;
  /** (DC-2) Présent, avec `demandes` : valeurs calculées et erreurs, par règle du composant de départ. */
  readonly releve?: ReleveRegles;
}
/** (DC-2) Clé « objet:attribut » ; les valeurs suivent les exemplaires (0 : l'objet, puis ses copies). */
export interface ReleveRegles {
  readonly valeurs: Map<string, (ValeurDynamique | undefined)[]>;
  readonly erreurs: Map<string, ErreurDynamique[]>;
}
/** Composant à redessiner avec cette description ; `neuf` : il sera détaché, ses variantes ne seront pas reprises. */
export interface Demande {
  readonly definition: Id;
  readonly dyn: ComposantDynamique;
  readonly neuf: boolean;
}
export const gesteNeuf = (): Geste => ({ pile: [], compte: { n: 0 } });
export const LIMITES_GESTE: ReadonlySet<CleErreurDynamique> = new Set(["profondeur", "redessins", "redessins-plus", "boucle"]);

/**
 * Compte les redessins d'un geste sans en faire un seul. Le compte avance niveau par niveau : les composants de même
 * taille ne sont évalués qu'une fois, avec leur nombre. `complet` faux : le nombre est un minimum.
 */
export function compterRedessins(m: Modele, demandes: readonly Demande[]): { readonly n: number; readonly complet: boolean } {
  type Lot = Map<string, { readonly d: Demande; fois: number }>;
  const noter = (lot: Lot, d: Demande, fois: number): void => {
    const cle = `${d.neuf ? "n" : "p"}:${d.definition}:${JSON.stringify(d.dyn.parametres)}`;
    const deja = lot.get(cle);
    if (deja) deja.fois += fois;
    else lot.set(cle, { d, fois });
  };
  let lot: Lot = new Map();
  for (const d of demandes) noter(lot, d, 1);
  let n = 0;
  let evalues = 0;
  let complet = true;
  for (let niveau = 0; lot.size && niveau < PROFONDEUR_MAX && complet; niveau++) {
    for (const x of lot.values()) n += x.fois;
    const suivant: Lot = new Map();
    for (const { d, fois } of lot.values()) {
      if (n > REDESSINS_MAX && evalues >= COMPTE_MAX) {
        complet = false;
        break;
      }
      evalues++;
      const def = m.definitions[d.definition] as Definition;
      const interieur: Demande[] = [];
      redessiner({ ...m, definitions: { ...m.definitions, [d.definition]: { ...def, dynamique: d.dyn } } }, d.definition, { pile: [], compte: { n: 0 }, demandes: interieur, neuf: d.neuf });
      for (const i of interieur) noter(suivant, i, fois);
    }
    lot = suivant;
  }
  return { n, complet };
}
/** Refuse aussitôt, avec le nombre et la limite, un geste qui demande plus de `REDESSINS_MAX` redessins. */
export function verifierNombre(m: Modele, demandes: readonly Demande[]): void {
  const { n, complet } = compterRedessins(m, demandes);
  if (n > REDESSINS_MAX) refus(complet ? "redessins" : "redessins-plus", { n: String(n), max: String(REDESSINS_MAX) });
}

/** Écrit des longueurs dans une définition et la redessine ; lève `ErreurFormule` si une option les refuse. */
export function poserLongueurs(m: Modele, id: Id, longueurs: LongueursDynamiques, geste: Geste): ResultatDynamique {
  const def = m.definitions[id] as Definition;
  const dyn = ecrireLongueurs(m, def.dynamique as ComposantDynamique, longueurs);
  const pose = { ...m, definitions: { ...m.definitions, [id]: { ...def, dynamique: dyn } } };
  const p = evaluerParametres(dyn, contexteFormule(pose, id));
  const e = p.erreurs[0];
  if (e) throw new ErreurFormule(e.cle, e.args);
  const r = redessiner(pose, id, geste);
  return { modele: nommer(r.modele, id), erreurs: r.erreurs };
}
export const aLongueurs = (dyn: ComposantDynamique | undefined, l: LongueursDynamiques): boolean => ATTRIBUTS_LONGUEUR.every((a) => l[a] === undefined || proche(longueurRecue(dyn, a) ?? Number.NaN, l[a]));

/** Empreinte d'une définition hors longueurs reçues et résultats des règles : si elle change, ses variantes sont refaites. */
function empreinte(def: Definition): string {
  const dyn = def.dynamique as ComposantDynamique;
  const tenues = new Set(Object.values(dyn.copies ?? {}).flat());
  const regle = (id: Id, ...a: AttributDynamique[]): boolean => dyn.regles.some((r) => r.objet === id && a.includes(r.attribut));
  const { occurrences, ...geometrie } = def.contenu;
  const objets = Object.values(occurrences).filter((o) => !tenues.has(o.id)).map((o) => {
    const { transformation, masquee, materiau, definition, ...reste } = o;
    const taille = regle(o.id, "LenX", "LenY", "LenZ");
    return [reste, taille ? null : definition, regle(o.id, "Hidden") ? null : masquee, regle(o.id, "Material") ? null : materiau,
      taille || regle(o.id, "X", "Y", "Z", "RotX", "RotY", "RotZ") ? null : transformation];
  });
  const parametres = dyn.parametres.map((p) => (ATTRIBUTS_LONGUEUR.some((a) => parametreLongueur(dyn, a) === p) ? { ...p, valeur: "" } : p));
  const s = JSON.stringify([geometrie, objets, parametres, dyn.regles, dyn.surClic ?? "", nomDynamique(def)]);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${s.length.toString(36)}`;
}

/** Chaîne des noms d'un composant qui se contient lui-même, directement ou non, sinon `null`. */
export function boucleDe(m: Modele, depart: Id): string | null {
  const vues = new Set<Id>();
  const visiter = (id: Id, pile: readonly Id[]): string | null => {
    const i = pile.indexOf(id);
    if (i >= 0) return [...pile.slice(i), id].map((d) => m.definitions[d]?.nom ?? d).join(" > ");
    if (vues.has(id)) return null;
    vues.add(id);
    for (const d of new Set(Object.values(m.definitions[id]?.contenu.occurrences ?? {}).map((o) => o.definition))) {
      const c = visiter(d, [...pile, id]);
      if (c) return c;
    }
    return null;
  };
  return visiter(depart, []);
}

/** Attributs qu'une règle peut lire sur un autre objet du composant (« Pied!LenZ ») : les prédéfinis de SketchUp. */
export const ATTRIBUTS_LISIBLES: readonly AttributDynamique[] = ATTRIBUTS_DYNAMIQUES;

/** Axes d'une rotation RotX puis RotY puis RotZ (degrés, ordre fixé par Fadi) : colonnes de Rz · Ry · Rx. */
export function axesRotation(rx: number, ry: number, rz: number): [Vec3, Vec3, Vec3] {
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(rx * RAD), Math.sin(rx * RAD), Math.cos(ry * RAD), Math.sin(ry * RAD), Math.cos(rz * RAD), Math.sin(rz * RAD)];
  return [
    { x: cg * cb, y: sg * cb, z: -sb },
    { x: cg * sb * sa - sg * ca, y: sg * sb * sa + cg * ca, z: cb * sa },
    { x: cg * sb * ca + sg * sa, y: sg * sb * ca - cg * sa, z: cb * ca },
  ];
}

/** Angles (degrés) RotX, RotY, RotZ d'axes unitaires orthogonaux, inverse de `axesRotation`. */
export function anglesRotation(axes: readonly [Vec3, Vec3, Vec3]): [number, number, number] {
  const [u, v, w] = axes;
  const ry = Math.asin(Math.max(-1, Math.min(1, -u.z)));
  const propre = (x: number): number => (Math.abs(x) < 1e-9 ? 0 : Number(x.toFixed(9)));
  if (Math.abs(Math.cos(ry)) < 1e-9) return [propre(Math.atan2(-w.y, v.y) / RAD), propre(ry / RAD), 0];
  return [propre(Math.atan2(v.z, w.z) / RAD), propre(ry / RAD), propre(Math.atan2(u.y, u.x) / RAD)];
}

/** Écart angulaire (degrés, ramené à 0…180). */
const ecartAngle = (a: number, b: number): number => {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return Math.min(d, 360 - d);
};

/**
 * Angles actuels d'axes donnés, sur la branche d'Euler la plus proche des angles demandés par les règles : une même
 * orientation s'écrit (rx, ry, rz) ou (rx + 180, 180 − ry, rz + 180). Sans cette précaution, un angle sans règle repris
 * sur l'autre branche changerait l'orientation à chaque redessin.
 */
function anglesCompatibles(axes: readonly [Vec3, Vec3, Vec3], voulus: readonly (number | undefined)[]): [number, number, number] {
  const a = anglesRotation(axes);
  const b: [number, number, number] = [a[0] + 180, 180 - a[1], a[2] + 180];
  const cout = (c: readonly number[]) => voulus.reduce<number>((s, v, i) => (v === undefined ? s : s + ecartAngle(v, c[i] as number)), 0);
  return cout(b) < cout(a) - 1e-9 ? b : a;
}

/**
 * Redessine un composant dynamique : évalue ses paramètres puis applique ses règles à ses objets enfants. Une règle en
 * erreur est rapportée et laissée sans effet ; si un paramètre est en erreur, rien n'est modifié. (DC-0) Une instance
 * étirée d'un ancien dessin reprend d'abord sa taille affichée comme longueur, avec un avis.
 */
export function redessinerDynamique(m: Modele, definition: Id): ResultatDynamique {
  const dyn = m.definitions[definition]?.dynamique;
  return dyn ? poserEtRedessiner(m, definition, dyn) : { modele: m, erreurs: [] };
}

interface Repris { readonly contexte: Id | null; readonly id: Id; readonly axes: readonly AttributLongueur[]; readonly avant: Matrice4 }
/** Pose une description, reprend les tailles affichées, redessine. Une limite du geste dépassée laisse le dessin intact. */
function poserEtRedessiner(m: Modele, definition: Id, dyn: ComposantDynamique): ResultatDynamique {
  const geste = gesteNeuf();
  try {
    const chaine = boucleDe(m, definition);
    if (chaine) refus("boucle", { chaine });
    const repris = reprendreTailles(m, definition, dyn, geste);
    const r = redessiner(repris.modele, definition, geste);
    return { modele: nommer(repris.ancrer(r.modele), definition), erreurs: [...repris.erreurs, ...r.erreurs, ...dansObjetsEtires(m, definition)] };
  } catch (e) {
    if (e instanceof ErreurFormule && LIMITES_GESTE.has(e.cle)) return { modele: m, erreurs: [depuis(m.definitions[definition]?.nom ?? definition, e)] };
    throw e;
  }
}

/**
 * Instances étirées sur un axe que le composant sait recevoir (dessins d'avant DC-0) : la taille affichée devient sa
 * valeur et l'échelle revient à 1, sauf sur l'axe dont la longueur vient d'être saisie. Une instance déjà à sa longueur
 * (posée par « Ajuster à la face ») n'est pas touchée. Les instances de tailles différentes sont détachées.
 */
function reprendreTailles(m: Modele, definition: Id, dyn: ComposantDynamique, geste: Geste): ResultatDynamique & { readonly ancrer: (redessine: Modele) => Modele } {
  const def = m.definitions[definition] as Definition;
  const ancien = def.dynamique;
  const pose: Modele = { ...m, definitions: { ...m.definitions, [definition]: { ...def, dynamique: dyn } } };
  const axes = ATTRIBUTS_LONGUEUR.filter((a) => parametreLongueur(dyn, a) && longueurRecue(ancien, a) !== undefined);
  if (!ancien || axes.length === 0) {
    verifierNombre(m, [{ definition, dyn, neuf: false }]);
    return { modele: pose, erreurs: [], ancrer: (x) => x };
  }
  let boite: ReturnType<typeof boiteDefinition> | undefined;
  const groupes = new Map<string, { longueurs: LongueursDynamiques; objets: Repris[] }>();
  const repris: Repris[] = [];
  let total = 0;
  for (const [contexte, c] of [[null, m.racine] as const, ...Object.values(m.definitions).map((d) => [d.id, d.contenu] as const)]) {
    for (const o of Object.values(c.occurrences)) {
      if (o.definition !== definition) continue;
      total++;
      const longueurs: LongueursDynamiques = {};
      const etires: AttributLongueur[] = [];
      for (const a of axes) {
        const axe = ATTRIBUTS_LONGUEUR.indexOf(a);
        const ech = norme(colonne(o.transformation, axe));
        const v = longueurRecue(ancien, a) as number;
        if (proche(ech, 1) || ech < 1e-12) continue;
        boite ??= boiteDefinition(m, definition);
        const cote = (["x", "y", "z"] as const)[axe] as "x" | "y" | "z";
        if (boite && proche((boite.max[cote] - boite.min[cote]) * ech, v)) continue;
        etires.push(a);
        if (parametreLongueur(ancien, a)?.valeur === parametreLongueur(dyn, a)?.valeur) longueurs[a] = v * ech;
      }
      if (etires.length === 0) continue;
      const cle = JSON.stringify(ATTRIBUTS_LONGUEUR.map((a) => (longueurs[a] === undefined ? null : Number((longueurs[a] as number).toFixed(7)))));
      const g = groupes.get(cle) ?? { longueurs, objets: [] };
      g.objets.push({ contexte, id: o.id, axes: etires, avant: o.transformation });
      groupes.set(cle, g);
    }
  }
  let principal = dyn;
  const detaches: Demande[] = [];
  for (const g of groupes.values()) {
    if (Object.keys(g.longueurs).length === 0) continue;
    try {
      const voulu = ecrireLongueurs(m, dyn, g.longueurs);
      if (g.objets.length < total) detaches.push({ definition, dyn: voulu, neuf: true });
      else principal = voulu;
    } catch {
      // Longueur refusée par l'option : dite plus bas, sans redessin.
    }
  }
  verifierNombre(m, [{ definition, dyn: principal, neuf: false }, ...detaches]);
  let modele = pose;
  const erreurs: ErreurDynamique[] = [];
  for (const g of groupes.values()) {
    let cible = definition;
    const reprise = Object.keys(g.longueurs).length > 0;
    if (reprise) {
      try {
        ecrireLongueurs(m, dyn, g.longueurs);
        if (g.objets.length < total) {
          const r = detacher(modele, definition);
          modele = r.modele;
          cible = r.definition;
          const pr = poserLongueurs(modele, cible, g.longueurs, geste);
          modele = pr.modele;
          erreurs.push(...pr.erreurs);
        } else {
          const d = modele.definitions[definition] as Definition;
          modele = { ...modele, definitions: { ...modele.definitions, [definition]: { ...d, dynamique: ecrireLongueurs(m, dyn, g.longueurs) } } };
        }
      } catch (e) {
        if (e instanceof ErreurFormule && LIMITES_GESTE.has(e.cle)) throw e;
        erreurs.push(depuis(def.nom, e));
        continue;
      }
      const valeur = ATTRIBUTS_LONGUEUR.flatMap((a) => (g.longueurs[a] === undefined ? [] : [enLongueur(m, g.longueurs[a] as number)])).join(" × ");
      erreurs.push(erreur(nomDynamique(def), "taille-reprise", { valeur }));
    }
    for (const x of g.objets) {
      modele = remplacerOccurrence(modele, x.contexte, x.id, (o) => ({ ...o, definition: cible, transformation: sansEchelle(o.transformation, x.axes) }));
      repris.push(x);
    }
  }
  /** Le début de la boîte affichée reste en place : sans cela, un composant qui ne part pas de son origine glisserait. */
  const ancrer = (redessine: Modele): Modele => repris.reduce((suite, x) => {
    const c = x.contexte === null ? suite.racine : suite.definitions[x.contexte]?.contenu;
    const o = c?.occurrences[x.id];
    const b1 = o && boiteDefinition(suite, o.definition);
    if (!o || !boite || !b1) return suite;
    const decalage = decalageAncrage(x.avant, o.transformation, x.axes, boite, b1);
    return remplacerOccurrence(suite, x.contexte, x.id, (y) => ({ ...y, transformation: decaler(y.transformation, decalage) }));
  }, redessine);
  return { modele, erreurs, ancrer };
}
type BoiteDef = NonNullable<ReturnType<typeof boiteDefinition>>;
/** Déplacement qui garde en place le début de la boîte sur les axes donnés, quand l'échelle et la boîte changent. */
function decalageAncrage(avant: Matrice4, apres: Matrice4, axes: readonly AttributLongueur[], b0: BoiteDef, b1: BoiteDef): Vec3 {
  const d = { x: 0, y: 0, z: 0 };
  for (const a of axes) {
    const k = ATTRIBUTS_LONGUEUR.indexOf(a);
    const cote = (["x", "y", "z"] as const)[k] as "x" | "y" | "z";
    const [u, v] = [colonne(avant, k), colonne(apres, k)];
    for (const c of ["x", "y", "z"] as const) d[c] += u[c] * b0.min[cote] - v[c] * b1.min[cote];
  }
  return d;
}
const decaler = (M: Matrice4, d: Vec3): Matrice4 => {
  const r = [...M] as unknown as number[];
  r[3] = (M[3] as number) + d.x;
  r[7] = (M[7] as number) + d.y;
  r[11] = (M[11] as number) + d.z;
  return r as unknown as Matrice4;
};
/** Objets étirés qui contiennent ce composant, directement ou non : il l'est avec eux, et rien ne le recalcule. */
function dansObjetsEtires(m: Modele, definition: Id): ErreurDynamique[] {
  const contenants = new Set<Id>([definition]);
  const avis: ErreurDynamique[] = [];
  const contextes = [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)];
  const porteurs = new Map<Id, Id[]>();
  for (const d of Object.values(m.definitions)) for (const o of Object.values(d.contenu.occurrences)) porteurs.set(o.definition, [...(porteurs.get(o.definition) ?? []), d.id]);
  for (const id of contenants) for (const p of porteurs.get(id) ?? []) contenants.add(p);
  contenants.delete(definition);
  if (contenants.size === 0) return avis;
  for (const c of contextes) for (const o of Object.values(c.occurrences)) {
    if (!contenants.has(o.definition) || [0, 1, 2].every((k) => proche(norme(colonne(o.transformation, k)), 1))) continue;
    const d = m.definitions[o.definition] as Definition;
    const e = erreur(o.nom ?? nomDynamique(d), "etire-contenu");
    if (!avis.some((x) => x.ou === e.ou)) avis.push(e);
  }
  return avis;
}
export function remplacerOccurrence(m: Modele, contexte: Id | null, id: Id, f: (o: Occurrence) => Occurrence): Modele {
  const c = contexte === null ? m.racine : (m.definitions[contexte] as Definition).contenu;
  const suite: Contexte = { ...c, occurrences: { ...c.occurrences, [id]: f(c.occurrences[id] as Occurrence) } };
  return contexte === null ? { ...m, racine: suite } : { ...m, definitions: { ...m.definitions, [contexte]: { ...(m.definitions[contexte] as Definition), contenu: suite } } };
}
/** Colonnes des axes donnés ramenées à la longueur 1 (sens et miroir gardés). */
export function sansEchelle(M: Matrice4, axes: readonly AttributLongueur[]): Matrice4 {
  const r = [...M] as unknown as number[];
  for (const a of axes) {
    const c = ATTRIBUTS_LONGUEUR.indexOf(a);
    const n = norme(colonne(M, c));
    if (n > 1e-12) for (const l of [0, 4, 8]) r[l + c] = (M[l + c] as number) / n;
  }
  return r as unknown as Matrice4;
}

function redessiner(depart: Modele, definition: Id, geste: Geste): ResultatDynamique {
  let m = depart;
  const def = m.definitions[definition];
  const dyn = def?.dynamique;
  if (!def || !dyn) return { modele: m, erreurs: [] };
  const p = evaluerParametres(dyn, contexteFormule(m, definition));
  if (p.erreurs.length) return { modele: m, erreurs: p.erreurs };
  if (geste.pile.length >= PROFONDEUR_MAX) return refus("profondeur", { max: String(PROFONDEUR_MAX) });
  if (!geste.demandes && ++geste.compte.n > REDESSINS_MAX) return refus("redessins-plus", { n: String(REDESSINS_MAX), max: String(REDESSINS_MAX) });
  const suiteGeste: Geste = { pile: [...geste.pile, definition], compte: geste.compte };
  const erreurs: ErreurDynamique[] = [];
  const occurrences: Record<Id, Occurrence> = { ...def.contenu.occurrences };
  const materiaux = Object.values(annotationsDe(m.annotations).materiaux);
  const copies: Record<Id, readonly Id[]> = {};
  let prochain = m.prochainId;
  const parObjet = new Map<Id, RegleDynamique[]>();
  for (const r of dyn.regles) parObjet.set(r.objet, [...(parObjet.get(r.objet) ?? []), r]);
  const anciennes = dyn.copies ?? {};
  // Copies d'un objet disparu, ou d'un objet qui n'a plus de règle Copies : retirées.
  for (const [objet, ids] of Object.entries(anciennes)) {
    if (!occurrences[objet] || !(parObjet.get(objet) ?? []).some((r) => r.attribut === "Copies")) for (const id of ids) delete occurrences[id];
  }
  // Une même erreur (même règle, même message) n'est rapportée qu'une fois, qu'elle vienne de l'objet, d'une copie ou d'une référence.
  const signaler = (e: ErreurDynamique): void => {
    if (!erreurs.some((x) => x.ou === e.ou && x.message === e.message)) erreurs.push(e);
  };
  /** Erreur ou avis d'une règle : rapporté, et noté à sa ligne quand le tableau des valeurs relève le calcul. */
  const signalerRegle = (objet: Id, attribut: AttributDynamique, e: ErreurDynamique): void => {
    signaler(e);
    if (!geste.releve) return;
    const cle = `${objet}:${attribut}`;
    const notees = geste.releve.erreurs.get(cle) ?? [];
    if (!notees.some((x) => x.message === e.message)) geste.releve.erreurs.set(cle, [...notees, e]);
  };
  const pilotables = objetsPilotables(m, definition);
  const etiquetteDe = (o: Occurrence): string => {
    const d = m.definitions[o.definition];
    return o.nom ?? (d ? nomDynamique(d) : o.id);
  };
  /** Occurrences d'une définition, hors celles de `ids` : le contenu en cours de redessin compte tel qu'il devient. */
  const utiliseeAilleurs = (d: Id, ids: ReadonlySet<Id>): boolean => {
    const dans = (os: Readonly<Record<Id, Occurrence>>): boolean => {
      for (const k in os) if ((os[k] as Occurrence).definition === d && !ids.has(k)) return true;
      return false;
    };
    if (dans(m.racine.occurrences) || dans(occurrences)) return true;
    for (const k in m.definitions) if (k !== definition && dans((m.definitions[k] as Definition).contenu.occurrences)) return true;
    return false;
  };
  /**
   * Longueurs demandées par les règles aux exemplaires d'un objet dynamique (0 : l'objet, puis ses copies) : chacun reçoit
   * la définition à sa taille. Une définition employée ailleurs n'est jamais changée ; les tailles égales la partagent.
   */
  const recevoir = (base: Occurrence, ids: readonly Id[], voulues: readonly LongueursDynamiques[], etiquette: string): (Id | null)[] => {
    const groupe = new Set(ids);
    const memes = new Map<string, Id | null>();
    const cleDe = (l: LongueursDynamiques): string => JSON.stringify(ATTRIBUTS_LONGUEUR.map((a) => (l[a] === undefined ? null : Number((l[a] as number).toFixed(7)))));
    const tenter = (l: LongueursDynamiques, preparer: () => Id, compte: { readonly definition: Id; readonly neuf: boolean }): Id | null => {
      if (geste.demandes) {
        try {
          geste.demandes.push({ ...compte, dyn: ecrireLongueurs(m, m.definitions[compte.definition]!.dynamique as ComposantDynamique, l) });
        } catch {
          // Longueur refusée par l'option : aucun redessin. Le relevé la dit à la règle qui la demande.
          for (const a of ATTRIBUTS_LONGUEUR) if (geste.releve && l[a] !== undefined && parObjet.get(base.id)?.some((r) => r.attribut === a)) {
            try {
              ecrireLongueurs(m, m.definitions[compte.definition]!.dynamique as ComposantDynamique, { [a]: l[a] });
            } catch (e) {
              signalerRegle(base.id, a, depuis(etiquette, e));
            }
          }
        }
        return null;
      }
      const avant = m;
      try {
        ecrireLongueurs(m, m.definitions[base.definition]!.dynamique as ComposantDynamique, l);
        m = { ...m, prochainId: prochain };
        const id = preparer();
        const r = poserLongueurs(m, id, l, suiteGeste);
        m = r.modele;
        prochain = m.prochainId;
        for (const e of r.erreurs) signaler({ ...e, ou: `${etiquette} · ${e.ou}` });
        return id;
      } catch (e) {
        m = avant;
        if (e instanceof ErreurFormule && LIMITES_GESTE.has(e.cle)) throw e;
        signaler(depuis(etiquette, e));
        return null;
      }
    };
    const neuve = (source: Id) => (): Id => {
      const r = detacher(m, source);
      m = r.modele;
      return r.definition;
    };
    const premiere = voulues[0] as LongueursDynamiques;
    let source = base.definition;
    let sansReprise = geste.neuf === true;
    if (!aLongueurs(m.definitions[source]?.dynamique, premiere)) {
      const neuf = sansReprise || utiliseeAilleurs(source, groupe);
      const id = tenter(premiere, neuf ? neuve(source) : () => source, { definition: source, neuf });
      if (geste.demandes) sansReprise = neuf;
      memes.set(cleDe(premiere), id);
      if (id) source = id;
    } else memes.set(cleDe(premiere), source);
    let marque: string | null = null;
    return ids.map((id, k) => {
      const l = voulues[k] as LongueursDynamiques;
      const cle = cleDe(l);
      if (memes.has(cle)) return memes.get(cle) as Id | null;
      const signature = (marque ??= empreinte(m.definitions[source] as Definition));
      const ancienne = def.contenu.occurrences[id]?.definition;
      const v = ancienne === undefined ? undefined : m.definitions[ancienne]?.dynamique?.variante;
      const reprise = !sansReprise && ancienne !== undefined && v?.source === source && v.empreinte === signature && ![...memes.values()].includes(ancienne) && !utiliseeAilleurs(ancienne, groupe) ? ancienne : null;
      let obtenue: Id | null;
      if (reprise && aLongueurs(m.definitions[reprise]?.dynamique, l)) obtenue = reprise;
      else {
        obtenue = tenter(l, reprise ? () => reprise : neuve(source), { definition: reprise ?? source, neuf: !reprise });
        if (obtenue) {
          const d = m.definitions[obtenue] as Definition;
          m = { ...m, definitions: { ...m.definitions, [obtenue]: { ...d, dynamique: { ...(d.dynamique as ComposantDynamique), variante: { source, empreinte: signature } } } } };
        }
      }
      memes.set(cle, obtenue);
      return obtenue;
    });
  };

  /** Géométrie actuelle d'un objet : translation, axes unitaires, échelles, boîte naturelle de sa définition. */
  const geometrie = (o: Occurrence) => {
    const M = o.transformation;
    const cols: [Vec3, Vec3, Vec3] = [colonne(M, 0), colonne(M, 1), colonne(M, 2)];
    const ech: [number, number, number] = [norme(cols[0]), norme(cols[1]), norme(cols[2])];
    const unites = cols.map((c, k) => ((ech[k] as number) > 1e-12 ? { x: c.x / (ech[k] as number), y: c.y / (ech[k] as number), z: c.z / (ech[k] as number) } : c)) as [Vec3, Vec3, Vec3];
    const boite = boiteDefinition(m, o.definition);
    const naturel = (["x", "y", "z"] as const).map((c) => (boite ? boite.max[c] - boite.min[c] : 0)) as [number, number, number];
    return { M, ech, unites, naturel };
  };
  /** Valeur actuelle d'un attribut, pour un objet sans règle sur cet attribut. */
  const actuelle = (o: Occurrence, attribut: AttributDynamique): ValeurDynamique => {
    const g = geometrie(o);
    const angles = anglesRotation(g.unites);
    switch (attribut) {
      case "X": return g.M[3] as number;
      case "Y": return g.M[7] as number;
      case "Z": return g.M[11] as number;
      case "LenX": return g.ech[0] * g.naturel[0];
      case "LenY": return g.ech[1] * g.naturel[1];
      case "LenZ": return g.ech[2] * g.naturel[2];
      case "RotX": return angles[0];
      case "RotY": return angles[1];
      case "RotZ": return angles[2];
      case "Hidden": return o.masquee ? 1 : 0;
      case "Material": return o.materiau ? (materiaux.find((x) => x.id === o.materiau)?.nom ?? o.materiau) : "";
      case "Copies": return (anciennes[o.id] ?? []).length;
    }
  };

  /** Objet étiré par un ancien dessin sur un axe sans règle, alors que son composant sait recevoir cette longueur. */
  const etiree = (o: Occurrence, a: AttributLongueur, axe: number): boolean => {
    const g = geometrie(o);
    const v = longueurRecue(m.definitions[o.definition]?.dynamique, a);
    return v !== undefined && !proche(g.ech[axe] as number, 1) && !proche((g.ech[axe] as number) * (g.naturel[axe] as number), v);
  };

  // Valeurs des règles pour l'objet d'origine (Copy = 0), calculées une fois : une référence les relit.
  const memo = new Map<string, { v: ValeurDynamique | undefined }>();
  const enCours = new Set<string>();
  const calculer = (objet: Id, attribut: AttributDynamique, copy: number): ValeurDynamique | undefined => {
    const r = (parObjet.get(objet) ?? []).find((x) => x.attribut === attribut);
    if (!r) return undefined;
    const cle = `${objet}:${attribut}`;
    if (copy === 0 && memo.has(cle)) return (memo.get(cle) as { v: ValeurDynamique | undefined }).v;
    const base = def.contenu.occurrences[objet] as Occurrence;
    if (copy === 0) enCours.add(cle);
    let v: ValeurDynamique | undefined;
    try {
      v = evaluerSaisie(r.formule, { valeur: (nom) => (nom.toLowerCase() === "copy" ? copy : p.env.valeur(nom)), ...(p.env.option ? { option: p.env.option } : {}), ...(p.env.projet ? { projet: p.env.projet } : {}), reference });
    } catch (e) {
      signalerRegle(objet, attribut, depuis(`${etiquetteDe(base)}.${attribut}`, e));
      v = undefined;
    } finally {
      if (copy === 0) enCours.delete(cle);
    }
    if (copy === 0) memo.set(cle, { v });
    if (geste.releve) {
      const lues = geste.releve.valeurs.get(cle) ?? [];
      lues[copy] = v;
      geste.releve.valeurs.set(cle, lues);
    }
    return v;
  };
  function reference(nom: string, attribut: string): ValeurDynamique {
    const a = ATTRIBUTS_LISIBLES.find((x) => x.toLowerCase() === attribut.toLowerCase());
    if (!a) return refus("reference-attribut", { nom, attribut });
    const trouves = pilotables.filter((o) => etiquetteDe(o).toLowerCase() === nom.toLowerCase());
    if (trouves.length === 0) return refus("reference", { nom });
    if (trouves.length > 1) return refus("reference-ambigue", { nom });
    const o = trouves[0] as Occurrence;
    if (!(parObjet.get(o.id) ?? []).some((x) => x.attribut === a)) return actuelle(o, a);
    if (enCours.has(`${o.id}:${a}`)) return refus("circulaire", { nom: `${nom}!${a}` });
    const v = calculer(o.id, a, 0);
    return v === undefined ? refus("reference-erreur", { nom, attribut: a }) : v;
  }

  for (const [objet, regles] of parObjet) {
    const base = def.contenu.occurrences[objet];
    if (!base) {
      erreurs.push(erreur(objet, "objet"));
      continue;
    }
    const etiquette = etiquetteDe(base);
    const calcul = (attribut: AttributDynamique, copy: number): ValeurDynamique | undefined => calculer(objet, attribut, copy);
    const num = (attribut: AttributDynamique, copy: number): number | undefined => {
      const v = calcul(attribut, copy);
      if (v === undefined) return undefined;
      try {
        return nombre(v, attribut);
      } catch (e) {
        signalerRegle(objet, attribut, depuis(`${etiquette}.${attribut}`, e));
        return undefined;
      }
    };
    // Nombre de copies : entier de 0 à COPIES_MAX, sinon la règle est refusée et les copies existantes gardées.
    let n = 0;
    const existantes = (anciennes[objet] ?? []).filter((id) => occurrences[id]);
    const demande = num("Copies", 0);
    if (regles.some((r) => r.attribut === "Copies")) {
      if (demande === undefined) n = existantes.length;
      else if (!Number.isInteger(demande) || demande < 0 || demande > COPIES_MAX) {
        signalerRegle(objet, "Copies", erreur(`${etiquette}.Copies`, "copies", { max: String(COPIES_MAX), recu: String(demande) }));
        n = existantes.length;
      } else n = demande;
      const ids = existantes.slice(0, n);
      for (const id of existantes.slice(n)) delete occurrences[id];
      while (ids.length < n) ids.push(`o${prochain++}`);
      if (ids.length) copies[objet] = ids;
    }
    const exemplaires = [objet, ...(copies[objet] ?? [])];
    const { M, ech, unites, naturel: naturelInitial } = geometrie(base);
    // (DC-0) Un composant dynamique qui reçoit la longueur est recalculé ; sinon il est étiré, et c'est dit.
    const enfant = m.definitions[base.definition]?.dynamique;
    const recus = ATTRIBUTS_LONGUEUR.filter((a, axe) => parametreLongueur(enfant, a) && (regles.some((r) => r.attribut === a) || etiree(base, a, axe)));
    let definitions: (Id | null)[] | null = null;
    let reprises: readonly AttributLongueur[] = [];
    const boiteAvant = recus.length ? boiteDefinition(m, base.definition) : null;
    if (recus.length) {
      const voulues = exemplaires.map((_, k): LongueursDynamiques => {
        const l: LongueursDynamiques = {};
        for (const a of recus) {
          const axe = ATTRIBUTS_LONGUEUR.indexOf(a);
          const v = regles.some((r) => r.attribut === a) ? num(a, k) : (longueurRecue(enfant, a) as number) * (ech[axe] as number);
          if (v !== undefined) l[a] = v;
        }
        return l;
      });
      reprises = recus.filter((a) => !regles.some((r) => r.attribut === a));
      definitions = recevoir(base, exemplaires, voulues, etiquette);
      if (reprises.length && definitions[0]) signaler(erreur(etiquette, "taille-reprise", { valeur: reprises.map((a) => enLongueur(m, (voulues[0] as LongueursDynamiques)[a] as number)).join(" × ") }));
    }
    const tourne = regles.some((r) => r.attribut === "RotX" || r.attribut === "RotY" || r.attribut === "RotZ");
    for (let k = 0; k <= n; k++) {
      const id = k === 0 ? objet : ((copies[objet] as readonly Id[])[k - 1] as Id);
      // Rotation : un angle sans règle (ou en erreur) garde sa valeur actuelle ; sans aucune règle d'angle, les axes restent.
      let axes = unites;
      if (tourne) {
        const voulus = (["RotX", "RotY", "RotZ"] as const).map((a) => num(a, k));
        const actuels = anglesCompatibles(unites, voulus);
        const [rx, ry, rz] = voulus.map((v, i) => v ?? (actuels[i] as number));
        axes = axesRotation(rx as number, ry as number, rz as number);
      }
      const propre = definitions?.[k] ?? null;
      const naturel = propre && propre !== base.definition ? geometrie({ ...base, definition: propre }).naturel : naturelInitial;
      const echelles = ATTRIBUTS_LONGUEUR.map((a, axe) => {
        const voulu = num(a, k);
        if (recus.includes(a)) return propre && (voulu !== undefined || !regles.some((r) => r.attribut === a)) ? 1 : (ech[axe] as number);
        if (voulu === undefined) return ech[axe] as number;
        const nat = naturel[axe] as number;
        if (voulu <= 0 || nat <= 1e-9) {
          signalerRegle(objet, a, voulu <= 0 ? erreur(`${etiquette}.${a}`, "longueur", { attribut: a, recu: String(voulu) }) : erreur(`${etiquette}.${a}`, "epaisseur", { attribut: a }));
          return ech[axe] as number;
        }
        if (enfant && !proche(voulu, nat)) signalerRegle(objet, a, erreur(`${etiquette}.${a}`, "etire", { attribut: a }));
        return voulu / nat;
      }) as [number, number, number];
      // Une taille reprise garde en place le début de la boîte affichée, sauf là où une règle donne la position.
      const boiteApres = propre && reprises.length ? boiteDefinition(m, propre) : null;
      const d = boiteAvant && boiteApres ? decalageAncrage(M, matrice(axes, echelles, { x: 0, y: 0, z: 0 }), reprises, boiteAvant, boiteApres) : { x: 0, y: 0, z: 0 };
      const t = { x: num("X", k) ?? (M[3] as number) + d.x, y: num("Y", k) ?? (M[7] as number) + d.y, z: num("Z", k) ?? (M[11] as number) + d.z };
      const { masquee: _m, materiau: _mat, ...reste } = k === 0 ? base : { ...base, id };
      let suite: Occurrence = { ...reste, id, ...(propre ? { definition: propre } : {}), transformation: matrice(axes, echelles, t) };
      const cache = calcul("Hidden", k);
      if (cache === undefined ? base.masquee : vrai(cache)) suite = { ...suite, masquee: true };
      const matiere = calcul("Material", k);
      if (matiere === undefined) {
        if (base.materiau !== undefined) suite = { ...suite, materiau: base.materiau };
      } else if (texte(matiere) !== "") {
        const trouve = materiaux.find((x) => x.id === texte(matiere) || x.nom.toLowerCase() === texte(matiere).toLowerCase());
        if (trouve) suite = { ...suite, materiau: trouve.id };
        else {
          // Matière inconnue : l'erreur est rapportée et la matière déjà posée reste (une règle en erreur est sans effet).
          if (base.materiau !== undefined) suite = { ...suite, materiau: base.materiau };
          signalerRegle(objet, "Material", erreur(`${etiquette}.Material`, "matiere", { nom: texte(matiere) }));
        }
      }
      occurrences[id] = suite;
    }
  }
  if (geste.demandes) return { modele: depart, erreurs };
  const { copies: _c, ...sansCopies } = dyn;
  const suivant: ComposantDynamique = Object.keys(copies).length ? { ...sansCopies, copies } : sansCopies;
  const contenu: Contexte = { ...def.contenu, occurrences };
  let modele: Modele = { ...m, prochainId: prochain, definitions: { ...m.definitions, [definition]: { ...def, contenu, dynamique: suivant } } };
  // Définitions que ce redessin a remplacées et que plus rien n'emploie : retirées avec leurs propres variantes.
  if (m !== depart || Object.keys(anciennes).length) modele = retirerInemployees(modele, new Set(Object.values(def.contenu.occurrences).map((o) => o.definition)));
  return { modele, erreurs };
}

function retirerInemployees(m: Modele, candidates: ReadonlySet<Id>): Modele {
  let modele = m;
  let suite = [...candidates].filter((id) => m.definitions[id]?.dynamique);
  while (suite.length) {
    const employees = new Set([modele.racine, ...Object.values(modele.definitions).map((d) => d.contenu)].flatMap((c) => Object.values(c.occurrences).map((o) => o.definition)));
    const mortes = suite.filter((id) => modele.definitions[id] && !employees.has(id));
    if (mortes.length === 0) break;
    suite = [...new Set(mortes.flatMap((id) => Object.values((modele.definitions[id] as Definition).contenu.occurrences).map((o) => o.definition)))];
    modele = { ...modele, definitions: Object.fromEntries(Object.entries(modele.definitions).filter(([id]) => !mortes.includes(id))) };
  }
  return modele;
}

/** (DC-2) Lecture d'une valeur par une règle « Hidden » : vrai, le contenu est caché. */
export const estVraiDynamique = (v: ValeurDynamique): boolean => vrai(v);
/** (DC-2) Une ligne du tableau des valeurs : un paramètre, ou une règle d'un objet contenu. */
export interface LigneTableauDynamique {
  /** Objet réglé et son attribut ; `null` : un paramètre du composant. */
  readonly objet: Id | null;
  readonly attribut: AttributDynamique | null;
  /** Nom du paramètre, ou nom de l'objet. */
  readonly nom: string;
  readonly saisie: string;
  /** Une valeur par exemplaire (l'objet, puis ses copies) ; un exemplaire sans résultat n'y est pas. Vide : non évalué. */
  readonly resultats: readonly ValeurDynamique[];
  /** Erreurs et avis (`estAvisDynamique`) de cette ligne. */
  readonly erreurs: readonly ErreurDynamique[];
}
/**
 * (DC-2) Paramètres puis règles d'un composant, avec la valeur que le redessin leur calcule. Lecture seule : le calcul est
 * celui du redessin, à blanc, et rien n'est modifié.
 */
export function tableauDynamique(m: Modele, definition: Id): readonly LigneTableauDynamique[] {
  const def = m.definitions[definition];
  const dyn = def?.dynamique;
  if (!def || !dyn) return [];
  const p = evaluerParametres(dyn, contexteFormule(m, definition));
  const releve: ReleveRegles = { valeurs: new Map(), erreurs: new Map() };
  redessiner(m, definition, { ...gesteNeuf(), demandes: [], releve });
  const nomObjet = (id: Id): string => {
    const o = def.contenu.occurrences[id];
    const d = o && m.definitions[o.definition];
    return o?.nom ?? (d ? nomDynamique(d) : id);
  };
  return [
    ...dyn.parametres.map((q): LigneTableauDynamique => ({
      objet: null, attribut: null, nom: q.nom, saisie: q.valeur,
      resultats: p.valeurs[q.nom] === undefined ? [] : [p.valeurs[q.nom] as ValeurDynamique],
      erreurs: p.erreurs.filter((e) => e.ou === q.nom),
    })),
    ...dyn.regles.map((r): LigneTableauDynamique => {
      const cle = `${r.objet}:${r.attribut}`;
      return {
        objet: r.objet, attribut: r.attribut, nom: nomObjet(r.objet), saisie: r.formule,
        resultats: (releve.valeurs.get(cle) ?? []).filter((v) => v !== undefined),
        erreurs: def.contenu.occurrences[r.objet] ? (releve.erreurs.get(cle) ?? []) : [erreur(r.objet, "objet")],
      };
    }),
  ];
}

/** Pose (ou retire, `null`) la description dynamique d'un composant, puis le redessine. */
export function definirDynamique(m: Modele, definition: Id, dyn: ComposantDynamique | null): ResultatDynamique {
  const def = m.definitions[definition];
  if (!def) return { modele: m, erreurs: [erreur(definition, "composant")] };
  if (dyn === null) {
    const { dynamique: _d, ...reste } = def;
    return { modele: { ...m, definitions: { ...m.definitions, [definition]: reste } }, erreurs: [] };
  }
  // Ce que la relecture refuserait n'est jamais enregistré : la Planche resterait illisible à la réouverture.
  if (!estComposantDynamique(dyn)) return { modele: m, erreurs: [erreur(def.nom, "limites")] };
  const copies = def.dynamique?.copies;
  const r=poserEtRedessiner(m, definition, copies && !dyn.copies ? { ...dyn, copies } : dyn);
  return r.erreurs.some(e=>e.cle==="option-hors-plage")?{modele:m,erreurs:r.erreurs}:r;
}

/** Change la valeur d'un paramètre (une option choisie par l'utilisateur), puis redessine. */
export function definirParametre(m: Modele, definition: Id, nom: string, valeur: string): ResultatDynamique {
  const dyn = m.definitions[definition]?.dynamique;
  if (!dyn) return { modele: m, erreurs: [erreur(nom, "pas-dynamique")] };
  const prochain={ ...dyn, parametres: dyn.parametres.map((p): ParametreDynamique => (p.nom === nom ? { ...p, valeur } : p)) };
  const q=prochain.parametres.find(p=>p.nom===nom);
  if(q?.option?.plage){
    const essai=evaluerParametres(prochain,contexteFormule(m,definition));
    if(essai.erreurs.length)return {modele:m,erreurs:essai.erreurs};
  }
  return definirDynamique(m, definition, prochain);
}

/**
 * (DC-1) Applique un changement à une seule copie : elle est d'abord séparée des autres. Un changement refusé ne sépare
 * rien. Pur, donc un seul pas d'annulation pour les deux.
 */
function pourUneCopie(m: Modele, chemin: readonly Id[], changer: (m: Modele, definition: Id) => ResultatDynamique): ResultatDynamique {
  const modele = separerCopie(m, chemin);
  const definition = occurrenceDuChemin(modele, chemin)?.definition;
  if (!definition) return { modele: m, erreurs: [erreur(chemin.join("/"), "composant")] };
  const r = changer(modele, definition);
  return r.modele === modele ? { modele: m, erreurs: r.erreurs } : r;
}
function occurrenceDuChemin(m: Modele, chemin: readonly Id[]): Occurrence | null {
  let c: Contexte | undefined = m.racine;
  let o: Occurrence | undefined;
  for (const id of chemin) {
    o = c?.occurrences[id];
    c = o ? m.definitions[o.definition]?.contenu : undefined;
  }
  return o ?? null;
}
/** (DC-1) Change une option sur la seule copie désignée par son chemin. */
export const definirParametreCopie = (m: Modele, chemin: readonly Id[], nom: string, valeur: string): ResultatDynamique =>
  pourUneCopie(m, chemin, (x, d) => definirParametre(x, d, nom, valeur));
/** (DC-1) Clic sur la seule copie désignée par son chemin. */
export const cliquerCopie = (m: Modele, chemin: readonly Id[]): ResultatDynamique => pourUneCopie(m, chemin, cliquerDynamique);
/**
 * (DC-1) Copies qui changent : toutes, ou avec « Celle-ci seulement ». Une copie placée dans un composant répété change dans
 * chacune des copies de celui-ci, dont le nom est alors donné.
 */
export function porteeCopies(m: Modele, chemin: readonly Id[]): { readonly toutes: number; readonly seule: number; readonly dans: string | null } {
  const o = occurrenceDuChemin(m, chemin);
  const porteurs = chemin.slice(0, -1).map((_, k) => m.definitions[occurrenceDuChemin(m, chemin.slice(0, k + 1))?.definition ?? ""]).filter((d): d is Definition => d?.genre === "composant");
  const porteur = porteurs.at(-1);
  const seule = porteur ? nombreInstances(m, porteur.id) : 1;
  return { toutes: o ? nombreInstances(m, o.definition) : 0, seule, dans: seule > 1 && porteur ? porteur.nom : null };
}

/**
 * Les listes contraignent la valeur, jamais leurs libellés. Un champ libre n’impose pas de restriction.
 * Renvoie undefined sans aucune liste, ou une liste vide si aucun choix n’est commun. L’ordre et les libellés
 * sont ceux de la première liste.
 */
export function choixOptionGroupe(parametres: readonly ParametreDynamique[]) {
  const listes = parametres.flatMap((p) => p.option?.choix?.length ? [p.option.choix] : []);
  return listes[0]?.filter((choix) => listes.every((l) => l.some((c) => c.valeur === choix.valeur)));
}

/**
 * (F18, lot 1) Les composants sans ce paramètre restent intacts. Si l’une des listes présentes refuse la valeur,
 * aucun composant n’est modifié ; sinon tous les paramètres de même nom sont mis à jour, sans tenir compte de la casse.
 */
export function definirParametreGroupe(m: Modele, definitions: readonly Id[], nom: string, valeur: string): ResultatDynamique & { readonly modifies: readonly Id[] } {
  const presents = [...new Set(definitions)].flatMap((d) => {
    const p = m.definitions[d]?.dynamique?.parametres.find((x) => x.nom.toLowerCase() === nom.toLowerCase());
    return p ? [{ d, p }] : [];
  });
  const choix = choixOptionGroupe(presents.map(({ p }) => p));
  if (choix && !choix.some((c) => c.valeur === valeur)) {
    return { modele: m, erreurs: [erreur(nom, "option-groupe", { nom, valeur })], modifies: [] };
  }
  for(const {d,p} of presents)if(p.option?.plage){
    const dyn=m.definitions[d]!.dynamique!;
    const candidat={...dyn,parametres:dyn.parametres.map(q=>q.nom===p.nom?{...q,valeur}:q)};
    const r=evaluerParametres(candidat,contexteFormule(m,d));
    if(r.erreurs.length)return {modele:m,erreurs:r.erreurs,modifies:[]};
  }
  let modele = m;
  const erreurs: ErreurDynamique[] = [];
  const modifies: Id[] = [];
  for (const { d, p } of presents) {
    const r = definirParametre(modele, d, p.nom, valeur);
    modele = r.modele;
    modifies.push(d);
    erreurs.push(...r.erreurs);
  }
  return { modele, erreurs, modifies };
}

/** (F18, lot 1) Composants dynamiques dont une formule lit l'un de ces paramètres du projet. */
export function lecteursDuProjet(m: Modele, noms: readonly string[]): Id[] {
  const cherches = new Set(noms.map((n) => n.toLowerCase()));
  return Object.values(m.definitions)
    .filter((d) => {
      const dyn = d.dynamique;
      if (!dyn) return false;
      const saisies = [...dyn.parametres.map((p) => p.valeur), ...dyn.regles.map((r) => r.formule)];
      return saisies.some((s) => parametresProjetLus(s).some((n) => cherches.has(n.toLowerCase())));
    })
    .map((d) => d.id);
}

/**
 * (F18, lot 1, décision de Roch du 29.11.2026) Un paramètre du projet a changé : les composants dynamiques qui le lisent
 * sont redessinés aussitôt, dans le même pas ; ceux qui restent en erreur sont rapportés, jamais devinés.
 */
export function redessinerLecteursDuProjet(m: Modele, noms: readonly string[]): { readonly modele: Modele; readonly redessines: readonly Id[]; readonly enErreur: readonly Id[]; readonly erreurs: readonly ErreurDynamique[]; readonly avis: readonly ErreurDynamique[] } {
  let modele = m;
  const redessines: Id[] = [];
  const enErreur: Id[] = [];
  const erreurs: ErreurDynamique[] = [];
  const avis: ErreurDynamique[] = [];
  for (const d of lecteursDuProjet(m, noms)) {
    const r = redessinerDynamique(modele, d);
    modele = r.modele;
    redessines.push(d);
    const fautes = r.erreurs.filter((e) => !estAvisDynamique(e));
    avis.push(...r.erreurs.filter(estAvisDynamique));
    if (fautes.length) {
      enErreur.push(d);
      erreurs.push(...fautes);
    }
  }
  return { modele, redessines, enErreur, erreurs, avis };
}

// ————————————————————————————————————————————————————————————————————————————————— Au clic (outil Interagir)

/** Découpe au premier niveau (hors guillemets et parenthèses) selon `sep`. */
function decouperHaut(source: string, sep: string): string[] {
  const morceaux: string[] = [];
  let profondeur = 0;
  let guillemet = false;
  let debut = 0;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (guillemet) {
      if (c === "\\") i++;
      else if (c === '"') guillemet = false;
    } else if (c === '"') guillemet = true;
    else if (c === "(") profondeur++;
    else if (c === ")") profondeur--;
    else if (c === sep && profondeur === 0) {
      morceaux.push(source.slice(debut, i));
      debut = i + 1;
    }
  }
  morceaux.push(source.slice(debut));
  return morceaux.map((x) => x.trim()).filter((x) => x !== "");
}

/** Actions au clic lues : verbe (SET ou ALTER), paramètre visé et formules des valeurs, dans l'ordre. */
export function lireSurClic(source: string): { readonly action: "SET" | "ALTER"; readonly parametre: string; readonly valeurs: readonly string[] }[] {
  const texteSource = source.trim().replace(/^=/, "");
  return decouperHaut(texteSource, ";").map((a) => {
    const m = /^([A-Za-z]+)\s*\(([\s\S]*)\)$/.exec(a);
    if (!m) return refus("action-forme", { texte: a });
    const action = (m[1] as string).toUpperCase();
    if (action !== "SET" && action !== "ALTER") return refus("action", { nom: m[1] as string });
    const args = decouperHaut(m[2] as string, ",");
    if (args.length < 2) return refus("action-forme", { texte: a });
    const cible = (args[0] as string).replace(/^"(.*)"$/, "$1").trim();
    return { action, parametre: cible, valeurs: args.slice(1) };
  });
}

const memeValeur = (a: ValeurDynamique, b: ValeurDynamique): boolean => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-9 : texte(a) === texte(b));

/** Saisie que laisse un clic : le choix de la liste qui a cette valeur, une longueur avec son unité, sinon la valeur. */
function saisieDuClic(p: ParametreDynamique, v: ValeurDynamique): string {
  const choix = p.option?.choix?.find((c) => !c.valeur.trim().startsWith("=") && memeValeur(evaluerSaisie(c.valeur, { valeur: () => undefined }), v));
  return choix?.valeur ?? (typeof v === "number" && LONGUEUR_SAISIE.test(p.valeur.trim()) ? `${texte(v)} m` : texte(v));
}

/**
 * Clic de l'outil Interagir sur un composant dynamique : chaque action fait passer son paramètre à la valeur qui suit
 * la valeur actuelle dans sa liste (la première si l'actuelle n'y est pas ; une seule valeur = la poser), puis le
 * composant est redessiné. Une action en erreur annule tout le clic : rien n'est modifié.
 */
export function cliquerDynamique(m: Modele, definition: Id): ResultatDynamique {
  const def = m.definitions[definition];
  const dyn = def?.dynamique;
  if (!def) return { modele: m, erreurs: [erreur(definition, "composant")] };
  if (!dyn) return { modele: m, erreurs: [erreur(def.nom, "pas-dynamique")] };
  if (!dyn.surClic?.trim()) return { modele: m, erreurs: [erreur(def.nom, "sans-clic")] };
  let suite: ComposantDynamique = dyn;
  const contexte = contexteFormule(m, definition);
  try {
    for (const a of lireSurClic(dyn.surClic)) {
      const p = evaluerParametres(suite, contexte);
      if (p.erreurs.length) return { modele: m, erreurs: p.erreurs };
      const i = suite.parametres.findIndex((x) => x.nom.toLowerCase() === a.parametre.toLowerCase());
      if (i < 0) return refus("action-parametre", { action: a.action, nom: a.parametre });
      const actuelle = p.valeurs[(suite.parametres[i] as ParametreDynamique).nom];
      const valeurs = a.valeurs.map((v) => evaluerFormule(v, p.env));
      const rang = actuelle === undefined ? -1 : valeurs.findIndex((v) => memeValeur(v, actuelle));
      const v = valeurs[(rang + 1) % valeurs.length] as ValeurDynamique;
      suite = { ...suite, parametres: suite.parametres.map((x, k) => (k === i ? { ...x, valeur: saisieDuClic(x, v) } : x)) };
    }
  } catch (e) {
    return { modele: m, erreurs: [depuis(`${def.nom}.surClic`, e)] };
  }
  // Tout ou rien : un paramètre que la dernière action rendrait faux (division par zéro…) annule le clic.
  const finale = evaluerParametres(suite, contexte);
  if (finale.erreurs.length) return { modele: m, erreurs: finale.erreurs };
  return definirDynamique(m, definition, suite);
}

/**
 * Composant qui répond au clic sous un chemin d'occurrences (racine → objet visé) : le plus profond dont la définition
 * porte une action au clic, sinon `null`.
 */
export function definitionInteractive(m: Modele, chemin: readonly Id[]): Id | null {
  const o = occurrenceDuChemin(m, cheminInteractif(m, chemin) ?? []);
  return o?.definition ?? null;
}
/** (DC-1) Chemin de la copie qui répond au clic, sinon `null`. */
export function cheminInteractif(m: Modele, chemin: readonly Id[]): readonly Id[] | null {
  const defs: Id[] = [];
  let c: Contexte = m.racine;
  for (const id of chemin) {
    const o = c.occurrences[id];
    const d = o ? m.definitions[o.definition] : undefined;
    if (!o || !d) break;
    defs.push(d.id);
    c = d.contenu;
  }
  for (let k = defs.length - 1; k >= 0; k--) if (m.definitions[defs[k] as Id]?.dynamique?.surClic?.trim()) return chemin.slice(0, k + 1);
  return null;
}

/** Objets enfants d'un composant que des règles peuvent piloter : ses occurrences, hors copies tenues par le moteur. */
export function objetsPilotables(m: Modele, definition: Id): Occurrence[] {
  const def = m.definitions[definition];
  if (!def) return [];
  const copies = new Set(Object.values(def.dynamique?.copies ?? {}).flat());
  return Object.values(def.contenu.occurrences).filter((o) => !copies.has(o.id));
}

/** Forme d'une description dynamique reçue (brouillon relu, échange) : jamais crue sur parole. */
export function estComposantDynamique(v: unknown): v is ComposantDynamique {
  const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
  const court = (x: unknown, max = 500): x is string => typeof x === "string" && x.length <= max;
  if (!objet(v) || !Array.isArray(v["parametres"]) || !Array.isArray(v["regles"]) || v["parametres"].length > 64 || v["regles"].length > 512) return false;
  const noms = new Set<string>();
  for (const p of v["parametres"]) {
    if (!objet(p) || typeof p["nom"] !== "string" || !nomParametreValide(p["nom"]) || noms.has(p["nom"].toLowerCase()) || !court(p["valeur"])) return false;
    noms.add(p["nom"].toLowerCase());
    const o = p["option"];
    if (o === undefined) continue;
    if (!objet(o) || !court(o["libelle"], 80)) return false;
    if(o["plage"]!==undefined&&(o["choix"]!==undefined||!estPlageOptionDynamique(o["plage"])))return false;
    if (o["choix"] !== undefined && !(Array.isArray(o["choix"]) && o["choix"].length <= 50 && o["choix"].every((c) => objet(c) && court(c["libelle"], 80) && court(c["valeur"], 200)))) return false;
  }
  for (const r of v["regles"]) if (!objet(r) || !court(r["objet"], 64) || !(ATTRIBUTS_DYNAMIQUES as readonly unknown[]).includes(r["attribut"]) || !court(r["formule"])) return false;
  if (v["surClic"] !== undefined && !court(v["surClic"])) return false;
  const n = v["nomme"], va = v["variante"];
  if (n !== undefined && !(objet(n) && court(n["origine"], 4000) && court(n["suffixe"], 200))) return false;
  if (va !== undefined && !(objet(va) && court(va["source"], 64) && court(va["empreinte"], 64))) return false;
  const c = v["copies"];
  return c === undefined || (objet(c) && Object.values(c).every((l) => Array.isArray(l) && l.length <= COPIES_MAX && l.every((id) => court(id, 64))));
}

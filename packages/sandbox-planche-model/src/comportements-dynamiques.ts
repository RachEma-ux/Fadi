/**
 * (DC-3) Comportements d'un composant dynamique : répéter un objet, le montrer ou le cacher, réagir au clic. Une fiche
 * écrit des règles ordinaires et les relit ; le dessin ne garde que ces règles. Une règle qui n'a pas exactement la forme
 * d'une fiche reste une formule : elle est rendue telle quelle, jamais remplacée.
 *
 * L'effet annoncé est toujours celui du moteur, sur une copie du dessin.
 */
import { type ErreurDynamique, type ValeurDynamique, cliquerDynamique, definirDynamique, definirParametre, estAvisDynamique, estVraiDynamique, evaluerParametres, contexteFormule, lireSurClic, tableauDynamique } from "./composants-dynamiques.js";
import type { ComposantDynamique, Id, Modele, RegleDynamique } from "./geometrie-libre.js";

export type DirectionRepetition = "X" | "Y" | "Z";
export const DIRECTIONS_REPETITION: readonly DirectionRepetition[] = ["X", "Y", "Z"];

/** Longueurs en mètres ; un retrait `null` n'est pas compté. */
export interface ComportementRepeter {
  readonly type: "repeter";
  readonly objet: Id;
  readonly direction: DirectionRepetition;
  readonly longueur: string;
  readonly ecart: number;
  readonly debut: number | null;
  readonly fin: number | null;
}
/** L'objet se montre quand le paramètre a cette valeur, et se cache sinon. */
export interface ComportementMontrer {
  readonly type: "montrer";
  readonly objet: Id;
  readonly parametre: string;
  readonly valeur: ValeurDynamique;
}
export interface ComportementClic {
  readonly type: "clic";
  readonly parametre: string;
  readonly valeurs: readonly [ValeurDynamique, ValeurDynamique];
}
export type Comportement = ComportementRepeter | ComportementMontrer | ComportementClic;
/** Règle écrite à la main : `objet` nul pour l'action au clic. */
export interface FormuleManuelle {
  readonly type: "formule";
  readonly genre: Comportement["type"];
  readonly objet: Id | null;
  readonly formule: string;
}

/** Écart, retraits et seuils : au micron. */
const ecrireNombre = (n: number): string => String(Number(n.toFixed(6)));
/** Une valeur se compare à celle du paramètre : elle s'écrit en entier, sans exposant (les formules ne le lisent pas). */
const enEntier = (n: number): string => (/e/i.test(String(n)) ? n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 }) : String(n));
const ecrireValeur = (v: ValeurDynamique): string => (typeof v === "number" ? enEntier(v) : `"${v.replace(/[\\"]/g, "\\$&")}"`);

const longueurUtile = (c: Pick<ComportementRepeter, "longueur" | "debut" | "fin">): string => {
  const retraits = [c.debut, c.fin].filter((x) => x !== null).map((x) => `-${ecrireNombre(x)}`).join("");
  return retraits ? `(${c.longueur}${retraits})` : c.longueur;
};
/** Nombre d'écarts. L'arrondi évite un exemplaire de trop quand la longueur est un multiple exact de l'écart (0,9 / 0,3). */
const nombreEcarts = (c: ComportementRepeter, arrondi: boolean): string => {
  const rapport = `${longueurUtile(c)}/${ecrireNombre(c.ecart)}`;
  return `CEILING(${arrondi ? `ROUND(${rapport},6)` : rapport},1)`;
};
const reglesRepeter = (c: ComportementRepeter, arrondi = true): RegleDynamique[] => [
  { objet: c.objet, attribut: "Copies", formule: `=${nombreEcarts(c, arrondi)}` },
  { objet: c.objet, attribut: c.direction, formule: `=${c.debut === null ? "" : `${ecrireNombre(c.debut)}+`}Copy*${longueurUtile(c)}/${nombreEcarts(c, arrondi)}` },
];

/** Règles, ou action au clic, qu'une fiche écrit. */
export function formulesComportement(c: Comportement): { readonly regles: readonly RegleDynamique[]; readonly surClic: string | null } {
  if (c.type === "repeter") return { regles: reglesRepeter(c), surClic: null };
  if (c.type === "montrer") return { regles: [{ objet: c.objet, attribut: "Hidden", formule: `=IF(${c.parametre}=${ecrireValeur(c.valeur)},0,1)` }], surClic: null };
  return { regles: [], surClic: `ALTER("${c.parametre}", ${c.valeurs.map(ecrireValeur).join(", ")})` };
}

/** Formule sans espaces hors guillemets, noms sans casse : deux écritures de la même formule se comparent. */
const normaliser = (formule: string): string =>
  formule.split(/("(?:\\.|[^"\\])*")/).map((x, i) => (i % 2 ? x : x.replace(/\s+/g, "").replace(/;/g, ",").toLowerCase())).join("");
const memeFormule = (a: string, b: string): boolean => normaliser(a) === normaliser(b);

const NOMBRE = String.raw`(\d+(?:\.\d+)?)`;
const NOM = String.raw`([a-zà-ÿ_][a-zà-ÿ0-9_]*)`;
const COPIES = new RegExp(`^=ceiling\\((?:round\\()?\\(?${NOM}(?:-${NOMBRE})?(?:-${NOMBRE})?\\)?/${NOMBRE}(?:,6\\))?,1\\)$`);
const CONDITION = new RegExp(`^=if\\(${NOM}=(-?\\d+(?:\\.\\d+)?|"(?:\\\\.|[^"\\\\])*"),0,1\\)$`);

const nomExact = (dyn: ComposantDynamique, nom: string): string | undefined => dyn.parametres.find((p) => p.nom.toLowerCase() === nom.toLowerCase())?.nom;
const lireValeur = (source: string): ValeurDynamique | null =>
  /^-?\d+(?:\.\d+)?$/.test(source) ? Number(source) : /^"(?:\\.|[^"\\])*"$/.test(source) ? source.slice(1, -1).replace(/\\(.)/g, "$1") : null;

function lireRepeter(dyn: ComposantDynamique, objet: Id, copies: string): ComportementRepeter | null {
  const m = COPIES.exec(normaliser(copies));
  const longueur = m && nomExact(dyn, m[1]!);
  if (!m || !longueur) return null;
  const retraits = [m[2], m[3]].filter((x) => x !== undefined).map(Number), ecart = Number(m[4]);
  const [seul = null] = retraits;
  // Un seul retrait : la position dit s'il est au début ou à la fin.
  const cas = retraits.length === 2 ? [{ debut: retraits[0]!, fin: retraits[1]! }] : seul === null ? [{ debut: null, fin: null }] : [{ debut: null, fin: seul }, { debut: seul, fin: null }];
  for (const direction of DIRECTIONS_REPETITION) {
    const position = dyn.regles.find((r) => r.objet === objet && r.attribut === direction)?.formule;
    if (position === undefined) continue;
    for (const { debut, fin } of cas) for (const arrondi of [true, false]) {
      const c: ComportementRepeter = { type: "repeter", objet, direction, longueur, ecart, debut, fin };
      const [a, b] = reglesRepeter(c, arrondi);
      if (memeFormule(a!.formule, copies) && memeFormule(b!.formule, position)) return c;
    }
  }
  return null;
}

function lireMontrer(dyn: ComposantDynamique, objet: Id, formule: string): ComportementMontrer | null {
  const m = CONDITION.exec(normaliser(formule));
  const parametre = m && nomExact(dyn, m[1]!), valeur = m && lireValeur(m[2]!);
  if (!parametre || valeur === null) return null;
  const c: ComportementMontrer = { type: "montrer", objet, parametre, valeur };
  return memeFormule(formulesComportement(c).regles[0]!.formule, formule) ? c : null;
}

function lireClic(dyn: ComposantDynamique, source: string): ComportementClic | null {
  try {
    const actions = lireSurClic(source), [a] = actions;
    if (!a || actions.length !== 1 || a.action !== "ALTER" || a.valeurs.length !== 2) return null;
    const parametre = nomExact(dyn, a.parametre), [u, v] = a.valeurs.map(lireValeur);
    if (!parametre || u === null || u === undefined || v === null || v === undefined) return null;
    const c: ComportementClic = { type: "clic", parametre, valeurs: [u, v] };
    // Le nom du paramètre est entre guillemets : sa casse est celle de la source.
    return memeFormule(formulesComportement({ ...c, parametre: a.parametre }).surClic!, source) ? c : null;
  } catch {
    return null;
  }
}

/** Comportements d'un composant, dans l'ordre de ses règles, puis son action au clic. */
export function lireComportements(dyn: ComposantDynamique): readonly (Comportement | FormuleManuelle)[] {
  const lus: (Comportement | FormuleManuelle)[] = [];
  for (const r of dyn.regles) {
    if (r.attribut === "Copies") lus.push(lireRepeter(dyn, r.objet, r.formule) ?? { type: "formule", genre: "repeter", objet: r.objet, formule: r.formule });
    if (r.attribut === "Hidden") lus.push(lireMontrer(dyn, r.objet, r.formule) ?? { type: "formule", genre: "montrer", objet: r.objet, formule: r.formule });
  }
  if (dyn.surClic?.trim()) lus.push(lireClic(dyn, dyn.surClic) ?? { type: "formule", genre: "clic", objet: null, formule: dyn.surClic });
  return lus;
}

const attributsDe = (c: Comportement): readonly string[] => (c.type === "repeter" ? ["Copies", c.direction] : c.type === "montrer" ? ["Hidden"] : []);

/** Le composant sans ce que la fiche avait écrit. Une autre règle du même attribut, venue d'un autre fichier, reste. */
export function retirerComportement(dyn: ComposantDynamique, c: Comportement): ComposantDynamique {
  if (c.type === "clic") {
    const { surClic: _s, ...sans } = dyn;
    return sans;
  }
  const ecrites = c.type === "repeter" ? [...reglesRepeter(c), ...reglesRepeter(c, false)] : formulesComportement(c).regles;
  const regles = [...dyn.regles];
  for (const attribut of attributsDe(c)) {
    const i = regles.findIndex((r) => r.objet === c.objet && r.attribut === attribut && ecrites.some((e) => e.attribut === attribut && memeFormule(e.formule, r.formule)));
    if (i >= 0) regles.splice(i, 1);
  }
  return { ...dyn, regles };
}

/**
 * Pose un comportement, à la place d'`ancien` quand une fiche est modifiée. `occupes` : une règle déjà là tient ces
 * attributs (`clic` pour l'action au clic) ; elle n'est jamais remplacée et rien n'est écrit.
 */
export function ecrireComportement(dyn: ComposantDynamique, c: Comportement, ancien: Comportement | null = null): { readonly ok: true; readonly dyn: ComposantDynamique } | { readonly ok: false; readonly occupes: readonly string[] } {
  const reste = ancien ? retirerComportement(dyn, ancien) : dyn;
  if (c.type === "clic") return reste.surClic?.trim() ? { ok: false, occupes: ["clic"] } : { ok: true, dyn: { ...reste, surClic: formulesComportement(c).surClic! } };
  const occupes = attributsDe(c).filter((a) => reste.regles.some((r) => r.objet === c.objet && r.attribut === a));
  if (occupes.length) return { ok: false, occupes };
  // Une fiche modifiée garde sa place parmi les règles.
  const rang = ancien && ancien.type !== "clic" ? dyn.regles.findIndex((r) => !reste.regles.includes(r)) : -1;
  const regles = [...reste.regles];
  regles.splice(rang < 0 ? regles.length : rang, 0, ...formulesComportement(c).regles);
  return { ok: true, dyn: { ...reste, regles } };
}

/** Ce que le moteur obtient sur une copie du dessin. `erreurs` : celles de ce comportement, ou d'un paramètre qu'il lit. */
export type EffetComportement =
  | { readonly type: "repeter"; readonly exemplaires: number; readonly pas: number | null; readonly ensuite: { readonly longueur: number; readonly exemplaires: number } | null; readonly erreurs: readonly ErreurDynamique[] }
  | { readonly type: "montrer"; readonly visible: boolean | null; readonly erreurs: readonly ErreurDynamique[] }
  | { readonly type: "clic"; readonly valeurs: readonly [ValeurDynamique, ValeurDynamique] | null; readonly erreurs: readonly ErreurDynamique[] };

const refusees = (e: readonly ErreurDynamique[]): ErreurDynamique[] => e.filter((x) => !estAvisDynamique(x));

export function effetComportement(m: Modele, definition: Id, dyn: ComposantDynamique, c: Comportement): EffetComportement {
  const pose = definirDynamique(m, definition, dyn);
  const lignes = tableauDynamique(pose.modele, definition);
  const parametres = refusees(evaluerParametres(dyn, contexteFormule(m, definition)).erreurs);
  if (c.type === "clic") {
    const lue = (x: Modele) => tableauDynamique(x, definition).find((l) => l.objet === null && l.nom === c.parametre)?.resultats[0];
    const un = cliquerDynamique(pose.modele, definition), deux = un.modele === pose.modele ? un : cliquerDynamique(un.modele, definition);
    const erreurs = [...parametres, ...refusees(un.erreurs), ...refusees(deux.erreurs)];
    const [a, b] = [lue(un.modele), lue(deux.modele)];
    return { type: "clic", valeurs: erreurs.length || a === undefined || b === undefined ? null : [a, b], erreurs };
  }
  const ligne = (attribut: string) => lignes.find((l) => l.objet === c.objet && l.attribut === attribut);
  const erreurs = [...parametres, ...attributsDe(c).flatMap((a) => refusees(ligne(a)?.erreurs ?? []))];
  if (c.type === "montrer") {
    const v = ligne("Hidden")?.resultats[0];
    return { type: "montrer", visible: erreurs.length || v === undefined ? null : !estVraiDynamique(v), erreurs };
  }
  const compte = (x: Modele): number => 1 + (x.definitions[definition]?.dynamique?.copies?.[c.objet]?.length ?? 0);
  const exemplaires = compte(pose.modele);
  if (erreurs.length) return { type: "repeter", exemplaires, pas: null, ensuite: null, erreurs };
  const [a, b] = (ligne(c.direction)?.resultats ?? []).map(Number);
  // La longueur au-delà de laquelle un exemplaire s'ajoute, vérifiée par le moteur un peu plus loin.
  const p = dyn.parametres.find((x) => x.nom === c.longueur);
  let ensuite: { longueur: number; exemplaires: number } | null = null;
  if (p && !p.valeur.trim().startsWith("=") && !p.option?.choix?.length) {
    const seuil = Number(((exemplaires - 1) * c.ecart + (c.debut ?? 0) + (c.fin ?? 0)).toFixed(6));
    const essai = definirParametre(pose.modele, definition, c.longueur, `${ecrireNombre(seuil + 0.001)} m`);
    const n = compte(essai.modele);
    if (refusees(essai.erreurs).length === 0 && n > exemplaires) ensuite = { longueur: seuil, exemplaires: n };
  }
  return { type: "repeter", exemplaires, pas: a !== undefined && b !== undefined ? b - a : null, ensuite, erreurs: [] };
}

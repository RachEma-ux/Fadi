/**
 * Coller : les balises et les matières que porte une copie. Une annulation rend aussi leurs identifiants : une
 * référence ne vaut que si le dessin a encore, sous cet identifiant, ce qu'il y avait au moment de Copier. Sinon la copie
 * prend la même balise ou la même matière sous un autre identifiant, ou la recrée.
 */
import { ANNOTATIONS_VIDES, type Annotations } from "./annotations.js";
import { contexte, modifierAnnotations, type Contexte, type Definition, type Id, type Modele, type Occurrence } from "./geometrie-libre.js";

const memes = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Clés de `x` dans un ordre fixe, sans son identifiant ni l'état d'affichage d'une balise : la cacher n'en fait pas une autre. */
const contenu = (x: object): string => JSON.stringify(Object.entries({ ...x, id: null, visible: null }).filter(([, v]) => v !== undefined && v !== null).sort(([a], [b]) => (a < b ? -1 : 1)));

type Table = "balises" | "materiaux";
type Entree = { readonly id: Id };
const table = (a: Annotations | undefined, t: Table): Readonly<Record<Id, Entree>> => (a?.[t] ?? {}) as Readonly<Record<Id, Entree>>;

/** Références portées par des entités d'un contexte ; `ids` absent : toutes. */
function references(c: Contexte, ids: ReadonlySet<Id> | undefined, voir: (t: Table, id: Id) => void): void {
  const pris = <T extends Entree>(x: Readonly<Record<Id, T>>): T[] => Object.values(x).filter((y) => !ids || ids.has(y.id));
  for (const f of pris(c.faces)) { if (f.materiauRecto) voir("materiaux", f.materiauRecto); if (f.materiauVerso) voir("materiaux", f.materiauVerso); }
  for (const o of pris(c.occurrences)) { if (o.materiau) voir("materiaux", o.materiau); if (o.balise) voir("balises", o.balise); }
}

/**
 * Rend le dessin, complété des balises et matières à recréer, et l'instantané dont les références valent dans ce dessin.
 * `definitions` : celles dont dépendent les entités copiées. `rienAnnule` : voir `collerCopie`.
 */
export function reporterReferences(m: Modele, source: Modele, dans: Id | undefined, entites: readonly Id[], definitions: ReadonlySet<Id>, rienAnnule = false): { readonly modele: Modele; readonly source: Modele } {
  const vers = { balises: new Map<Id, Id>(), materiaux: new Map<Id, Id>() } as const;
  const creees: { readonly t: Table; readonly id: Id; readonly entree: Entree }[] = [];
  let prochainId = Math.max(m.prochainId, source.prochainId);
  const resoudre = (t: Table, id: Id): Id => {
    const deja = vers[t].get(id);
    if (deja !== undefined) return deja;
    const lue = table(source.annotations, t)[id];
    if (!lue) return id;
    const ici = table(m.annotations, t), cle = contenu(lue);
    const pareille = ici[id] && (rienAnnule || contenu(ici[id]) === cle) ? id : Object.values(ici).find((x) => contenu(x) === cle)?.id;
    const neuve = pareille ?? `${t === "balises" ? "b" : "m"}${prochainId++}`;
    vers[t].set(id, neuve);
    if (pareille === undefined) creees.push({ t, id: neuve, entree: { ...lue, id: neuve } });
    return neuve;
  };
  const voir = (t: Table, id: Id): void => { resoudre(t, id); };
  const c = contexte(source, dans), choix = new Set(entites);
  references(c, choix, voir);
  for (const id of definitions) references(source.definitions[id]!.contenu, undefined, voir);
  const change = (["balises", "materiaux"] as const).some((t) => [...vers[t]].some(([a, b]) => a !== b));
  if (!change) return { modele: m, source };

  const b = (id: Id): Id => vers.balises.get(id) ?? id, mat = (id: Id): Id => vers.materiaux.get(id) ?? id;
  const occurrence = (o: Occurrence): Occurrence => ({ ...o, ...(o.materiau ? { materiau: mat(o.materiau) } : {}), ...(o.balise ? { balise: b(o.balise) } : {}) });
  const tous = <T>(x: Readonly<Record<Id, T>>, f: (y: T) => T): Record<Id, T> => Object.fromEntries(Object.entries(x).map(([k, y]) => { const r = f(y); return [k, memes(r, y) ? y : r]; }));
  const reporter = (x: Contexte): Contexte => ({
    ...x, occurrences: tous(x.occurrences, occurrence),
    faces: tous(x.faces, (f) => ({ ...f, ...(f.materiauRecto ? { materiauRecto: mat(f.materiauRecto) } : {}), ...(f.materiauVerso ? { materiauVerso: mat(f.materiauVerso) } : {}) })),
  });
  const definition = (d: Definition): Definition => {
    const r = { ...d, contenu: reporter(d.contenu) };
    return memes(r, d) ? d : r;
  };
  const porteuse = dans === undefined ? undefined : Object.values(source.definitions).find((d) => d.contenu === c)?.id;
  const nouvelles = Object.fromEntries(Object.entries(source.definitions).map(([id, d]) => [id, definitions.has(id) || id === porteuse ? definition(d) : d]));
  const poser = (x: Modele): Modele => (!creees.length ? x : modifierAnnotations({ ...x, prochainId }, (a) => {
    for (const { t, id, entree } of creees) (a[t] as unknown as Record<Id, Entree>)[id] = entree;
  }).modele);
  const annotations = source.annotations ?? ANNOTATIONS_VIDES;
  // L'instantané garde les mêmes entrées sous les mêmes identifiants : un second collage les retrouve.
  const connues = Object.fromEntries((["balises", "materiaux"] as const).map((t) => [t, { ...table(annotations, t), ...Object.fromEntries([...vers[t]].map(([a, n]) => [n, { ...(creees.find((x) => x.id === n)?.entree ?? table(m.annotations, t)[n] ?? table(annotations, t)[a]!) }])) }]).filter(([, x]) => Object.keys(x as object).length));
  return { modele: poser(m), source: { ...source, prochainId, racine: dans === undefined ? reporter(source.racine) : source.racine, definitions: nouvelles, annotations: { ...annotations, ...connues } as Annotations } };
}

/**
 * Coller : les balises, les matières et le niveau que porte une copie. Une annulation rend aussi leurs identifiants : une
 * référence ne vaut que si le dessin a encore, sous cet identifiant, ce qu'il y avait au moment de Copier. Sinon la copie
 * prend la même balise ou la même matière sous un autre identifiant, ou la recrée ; un niveau changé n'est pas recréé, la
 * copie n'en a plus.
 */
import { ANNOTATIONS_VIDES, type Annotations, type Materiau } from "./annotations.js";
import { contexte, modifierAnnotations, type Contexte, type Definition, type Id, type Modele, type Occurrence } from "./geometrie-libre.js";
import { cleImageTexture } from "./textures.js";

const memes = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Clés de `x` dans un ordre fixe, sans son identifiant ni l'état d'affichage d'une balise : les cacher ou les verrouiller n'en fait pas une autre. */
const contenu = (x: object): string => JSON.stringify(Object.entries({ ...x, id: null, visible: null, verrouillee: null, horsAccrochage: null }).filter(([, v]) => v !== undefined && v !== null).sort(([a], [b]) => (a < b ? -1 : 1)));

type Table = "balises" | "materiaux" | "motifs";
type Entree = { readonly id: Id };
const table = (a: Annotations | undefined, t: Table): Readonly<Record<Id, Entree>> => (a?.[t] ?? {}) as Readonly<Record<Id, Entree>>;

/** Références portées par des entités d'un contexte ; `ids` absent : toutes. */
function references(c: Contexte, ids: ReadonlySet<Id> | undefined, voir: (t: Table | "niveaux" | "occurrences", id: Id) => void): void {
  const pris = <T extends Entree>(x: Readonly<Record<Id, T>>): T[] => Object.values(x).filter((y) => !ids || ids.has(y.id));
  const aretes = new Set(Object.values(c.courbes).filter((k) => ids?.has(k.id)).flatMap((k) => k.aretes));
  for (const f of pris(c.faces)) { if (f.materiauRecto) voir("materiaux", f.materiauRecto); if (f.materiauVerso) voir("materiaux", f.materiauVerso); if (f.balise) voir("balises", f.balise); }
  for (const e of Object.values(c.aretes)) if (e.balise && (!ids || ids.has(e.id) || aretes.has(e.id))) voir("balises", e.balise);
  for (const o of pris(c.occurrences)) { if (o.materiau) voir("materiaux", o.materiau); if (o.balise) voir("balises", o.balise); if (o.niveau) voir("niveaux", o.niveau); if (o.copieDe) voir("occurrences", o.copieDe); }
}

/**
 * Rend le dessin, complété des balises et matières à recréer, et l'instantané dont les références valent dans ce dessin.
 * `definitions` : celles dont dépendent les entités copiées. `rienAnnule` : voir `collerCopie`.
 */
export function reporterReferences(m: Modele, source: Modele, dans: Id | undefined, entites: readonly Id[], definitions: ReadonlySet<Id>, rienAnnule = false): { readonly modele: Modele; readonly source: Modele } {
  const vers = { balises: new Map<Id, Id>(), materiaux: new Map<Id, Id>(), motifs: new Map<Id, Id>() } as const;
  const niveauxPerdus = new Set<Id>(), liensPerdus = new Set<Id>();
  const creees: { readonly t: Table; readonly id: Id; readonly entree: Entree }[] = [];
  let prochainId = Math.max(m.prochainId, source.prochainId);
  const resoudre = (t: Table, id: Id): Id => {
    const deja = vers[t].get(id);
    if (deja !== undefined) return deja;
    const lue = table(source.annotations, t)[id];
    if (!lue) return id;
    const motif = t === "materiaux" ? (lue as { motif?: Id }).motif : undefined;
    const voulue: Entree = motif === undefined ? lue : { ...lue, motif: resoudre("motifs", motif) } as Entree;
    const ici = table(m.annotations, t), cle = contenu(voulue);
    const pareille = ici[id] && (rienAnnule || contenu(ici[id]) === cle) ? id : Object.values(ici).find((x) => contenu(x) === cle)?.id;
    const neuve = pareille ?? `${t === "balises" ? "b" : t === "materiaux" ? "m" : "mh"}${prochainId++}`;
    vers[t].set(id, neuve);
    if (pareille === undefined) creees.push({ t, id: neuve, entree: { ...voulue, id: neuve } });
    return neuve;
  };
  const voir = (t: Table | "niveaux" | "occurrences", id: Id): void => {
    if (t === "niveaux") {
      const a = source.annotations?.niveaux?.[id], b = m.annotations?.niveaux?.[id];
      if (!a || !b || (!rienAnnule && (a.nom !== b.nom || a.altitude !== b.altitude))) niveauxPerdus.add(id);
    } else if (t === "occurrences") {
      if (!memes(source.racine.occurrences[id]?.definition, m.racine.occurrences[id]?.definition) || !m.racine.occurrences[id]) liensPerdus.add(id);
    } else resoudre(t, id);
  };
  const c = contexte(source, dans), choix = new Set(entites);
  references(c, choix, voir);
  for (const id of definitions) {
    references(source.definitions[id]!.contenu, undefined, voir);
    for (const x of source.definitions[id]!.calepinage?.reglages.matieres ?? []) resoudre("materiaux", x);
  }
  const change = (["balises", "materiaux"] as const).some((t) => [...vers[t]].some(([a, b]) => a !== b));
  if (!change && !niveauxPerdus.size && !liensPerdus.size) return { modele: m, source };

  const b = (id: Id): Id => vers.balises.get(id) ?? id, mat = (id: Id): Id => vers.materiaux.get(id) ?? id;
  const occurrence = (o: Occurrence): Occurrence => {
    const r: { -readonly [K in keyof Occurrence]: Occurrence[K] } = { ...o, ...(o.materiau ? { materiau: mat(o.materiau) } : {}), ...(o.balise ? { balise: b(o.balise) } : {}) };
    if (o.niveau && niveauxPerdus.has(o.niveau)) delete r.niveau;
    if (o.copieDe && liensPerdus.has(o.copieDe)) delete r.copieDe;
    return r;
  };
  const tous = <T>(x: Readonly<Record<Id, T>>, f: (y: T) => T): Record<Id, T> => Object.fromEntries(Object.entries(x).map(([k, y]) => { const r = f(y); return [k, memes(r, y) ? y : r]; }));
  const reporter = (x: Contexte): Contexte => ({
    ...x, occurrences: tous(x.occurrences, occurrence), aretes: tous(x.aretes, (e) => (e.balise ? { ...e, balise: b(e.balise) } : e)),
    faces: tous(x.faces, (f) => ({ ...f, ...(f.materiauRecto ? { materiauRecto: mat(f.materiauRecto) } : {}), ...(f.materiauVerso ? { materiauVerso: mat(f.materiauVerso) } : {}), ...(f.balise ? { balise: b(f.balise) } : {}) })),
  });
  const definition = (d: Definition): Definition => {
    const r = { ...d, contenu: reporter(d.contenu), ...(d.calepinage ? { calepinage: { ...d.calepinage, reglages: { ...d.calepinage.reglages, matieres: d.calepinage.reglages.matieres.map(mat) } } } : {}) };
    return memes(r, d) ? d : r;
  };
  const porteuse = dans === undefined ? undefined : Object.values(source.definitions).find((d) => d.contenu === c)?.id;
  const nouvelles = Object.fromEntries(Object.entries(source.definitions).map(([id, d]) => [id, definitions.has(id) || id === porteuse ? definition(d) : d]));
  const textures = source.annotations?.textures ?? {};
  const poser = (x: Modele): Modele => (!creees.length ? x : modifierAnnotations({ ...x, prochainId }, (a) => {
    for (const { t, id, entree } of creees) {
      (a[t] as unknown as Record<Id, Entree>)[id] = entree;
      const empreinte = (entree as Partial<Materiau>).texture?.empreinte, image = empreinte && cleImageTexture(empreinte);
      if (image && !a.textures[image] && textures[image]) a.textures[image] = textures[image];
    }
  }).modele);
  const annotations = source.annotations ?? ANNOTATIONS_VIDES;
  // L'instantané garde les mêmes entrées sous les mêmes identifiants : un second collage les retrouve.
  const connues = Object.fromEntries((["balises", "materiaux", "motifs"] as const).map((t) => [t, { ...table(annotations, t), ...Object.fromEntries([...vers[t]].map(([a, n]) => [n, { ...(creees.find((x) => x.id === n)?.entree ?? table(m.annotations, t)[n] ?? table(annotations, t)[a]!) }])) }]).filter(([, x]) => Object.keys(x as object).length));
  return { modele: poser(m), source: { ...source, prochainId, racine: dans === undefined ? reporter(source.racine) : source.racine, definitions: nouvelles, annotations: { ...annotations, ...connues } as Annotations } };
}

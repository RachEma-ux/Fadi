/**
 * Coller ce qui a été copié, et rien d'autre. Les identifiants se réemploient après une annulation : les retrouver dans le
 * dessin ne prouve pas qu'ils désignent encore l'objet copié. Le contenu tranche ; s'il a changé, c'est la copie gardée au
 * moment de Copier qui est posée, sa définition sous un nouvel identifiant, et l'objet du dessin n'est pas touché.
 */
import { appliquerDeltaPlanche, differencePlanche, type DeltaPlanche } from "./delta.js";
import { contexte, copier, type Contexte, type Definition, type Id, type Modele, type OptionsContexte } from "./geometrie-libre.js";
import { reporterReferences } from "./collage-references.js";
import type { Vec3 } from "./vecteur.js";

export interface Collage {
  readonly modele: Modele;
  readonly selection: readonly Id[];
  /** Le dessin d'où vient la copie, à garder dans le presse-papiers : ses définitions portent les identifiants posés. */
  readonly source: Modele;
}

const memes = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const citees = (d: Definition): Id[] => Object.values(d.contenu.occurrences).map((o) => o.definition);

/** Définitions dont dépendent les entités copiées, de proche en proche. */
function dependances(source: Modele, c: Contexte, entites: readonly Id[]): Set<Id> {
  const vues = new Set<Id>(), pile = entites.flatMap((id) => c.occurrences[id]?.definition ?? []);
  while (pile.length) {
    const id = pile.pop()!, d = source.definitions[id];
    if (!d || vues.has(id)) continue;
    vues.add(id);
    pile.push(...citees(d));
  }
  return vues;
}

/** L'instantané, où chaque définition qui n'est plus celle du dessin (elle-même ou l'une de ses pièces) a un identifiant neuf. */
function sansReemploi(m: Modele, source: Modele, dans: Id | undefined, entites: readonly Id[]): Modele {
  const c = contexte(source, dans), liste = [...dependances(source, c, entites)].map((id) => source.definitions[id]!);
  const changees = new Set(liste.filter((d) => m.definitions[d.id] && !memes(d, m.definitions[d.id]!)).map((d) => d.id));
  if (!changees.size) return source;
  for (let avant = -1; avant !== changees.size;) {
    avant = changees.size;
    for (const d of liste) if (m.definitions[d.id] && citees(d).some((x) => changees.has(x))) changees.add(d.id);
  }
  let prochainId = Math.max(m.prochainId, source.prochainId);
  const neufs = new Map([...changees].map((id) => [id, `d${prochainId++}`]));
  const vers = (id: Id): Id => neufs.get(id) ?? id;
  const reporter = (x: Contexte, ids?: ReadonlySet<Id>): Contexte => ({ ...x, occurrences: Object.fromEntries(Object.entries(x.occurrences).map(([id, o]) =>
    [id, neufs.has(o.definition) && (!ids || ids.has(id)) ? { ...o, definition: vers(o.definition) } : o])) });
  const definitions: Record<Id, Definition> = { ...source.definitions };
  for (const d of liste) if (changees.has(d.id) || citees(d).some((x) => neufs.has(x))) definitions[vers(d.id)] = { ...d, id: vers(d.id), contenu: reporter(d.contenu) };
  const lu = { ...source, definitions, prochainId }, ids = new Set(entites);
  if (dans === undefined) return { ...lu, racine: reporter(source.racine, ids) };
  const porteuse = Object.values(definitions).find((d) => d.contenu === c);
  return porteuse ? { ...lu, definitions: { ...definitions, [porteuse.id]: { ...porteuse, contenu: reporter(c, ids) } } } : lu;
}

/** Les entités copiées sont-elles encore dans le dessin, telles qu'au moment de Copier ? */
function intactes(m: Modele, source: Modele, dans: Id | undefined, entites: readonly Id[]): boolean {
  const c = contexte(m, dans), s = contexte(source, dans);
  const sommets = (x: Contexte, id: Id): unknown => {
    const a = x.aretes[id], f = x.faces[id], k = x.courbes[id];
    const ids = a ? [a.a, a.b] : f ? [...f.exterieur, ...f.trous.flat()] : k ? k.aretes.flatMap((e) => [x.aretes[e]!.a, x.aretes[e]!.b]) : [];
    return ids.map((i) => x.sommets[i]!.position);
  };
  for (const id of entites) {
    const table = (["sommets", "aretes", "faces", "courbes", "occurrences"] as const).find((t) => s[t][id]);
    if (!table || !c[table][id] || !memes(c[table][id], s[table][id]) || !memes(sommets(c, id), sommets(s, id))) return false;
  }
  return [...dependances(source, s, entites)].every((id) => m.definitions[id] !== undefined && memes(source.definitions[id]!, m.definitions[id]!));
}

/**
 * Pose, décalée de `vecteur`, une copie des entités telles qu'elles étaient dans `source`. `selection` vide : pose refusée.
 * `rienAnnule` : aucune annulation depuis Copier ; un identifiant encore présent désigne donc la même balise, la même
 * matière ou le même niveau, même modifiés, et la copie les suit.
 */
export function collerCopie(m: Modele, source: Modele, entites: readonly Id[], vecteur: Vec3, o: OptionsContexte & { readonly rienAnnule?: boolean } = {}): Collage {
  if (intactes(m, source, o.dans, entites)) {
    const r = copier(m, entites, vecteur, { copies: 1 }, o);
    return { modele: r.modele, selection: r.rapport.crees, source };
  }
  // La copie se fait dans l'instantané, avec des identifiants frais pour les deux modèles ; seules ses créations sont reportées.
  const reportee = reporterReferences(m, source, o.dans, entites, dependances(source, contexte(source, o.dans), entites), o.rienAnnule), ici = reportee.modele;
  const lue = sansReemploi(ici, reportee.source, o.dans, entites), depart: Modele = { ...lue, prochainId: Math.max(lue.prochainId, ici.prochainId) };
  const r = copier(depart, entites, vecteur, { copies: 1 }, o), delta = differencePlanche(depart, r.modele);
  if (!delta) return { modele: m, selection: [], source };
  const definitions: Record<Id, NonNullable<DeltaPlanche["definitions"]>[Id]> = Object.fromEntries(Object.entries(delta.definitions ?? {}).filter(([, d]) => d !== null));
  for (const id of dependances(lue, contexte(lue, o.dans), entites)) if (!ici.definitions[id]) definitions[id] = lue.definitions[id]!;
  return { modele: appliquerDeltaPlanche(ici, { ...delta, definitions }), selection: r.rapport.crees, source: lue };
}

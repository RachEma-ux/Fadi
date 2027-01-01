/**
 * Ombres capturées et diagramme solaire dans une session de dessin sans Emplacement annoncé : ils restent chez l'hôte.
 * À leur place, la session porte un groupe vide, au même identifiant : chaque opération, annulation ou renumérotation le
 * suit comme un objet ordinaire, et l'hôte y retrouve son tracé. Un participant ne peut pas retirer ce qu'il n'a pas reçu
 * (`garderTraces`, appliqué par le serveur). Pur.
 */
import { composer, type Contexte, type Definition, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { DESCRIPTION_OMBRE, estNomTraceSolaire, tracesSolairesDe } from "./traces-solaires.js";

export const CLE_TRACE_RESERVEE = "trace-reservee";
/** En-tête d'une page qui sait remettre à l'hôte le tracé d'un groupe réservé. Une page d'avant cette règle ne l'envoie pas. */
export const EN_TETE_TRACES = "x-fadi-traces-reservees";
/** Un dessin ou une opération, en texte JSON, porte-t-il un groupe réservé ? Dans un texte saisi, les guillemets sont échappés. */
export const porteTraceReservee = (texte: { readonly includes: (x: string) => boolean }): boolean => texte.includes(`"${CLE_TRACE_RESERVEE}":{`);
export const NOM_TRACE_RESERVEE = "Réservé à l'hôte";
const VIDE: Contexte = { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} };

/** La marque porte l'identifiant du groupe : elle suit sa renumérotation, et une copie faite par un participant n'en est pas une. */
export const estTraceReservee = (d: Definition | undefined): boolean => d?.donnees?.[CLE_TRACE_RESERVEE]?.["definition"] === d?.id && d !== undefined;
const marquer = (d: Definition): Definition => ({ ...d, donnees: { ...d.donnees, [CLE_TRACE_RESERVEE]: { definition: d.id } } });
const neutre = (d: Definition): Definition => marquer({ id: d.id, nom: NOM_TRACE_RESERVEE, genre: d.genre, contenu: VIDE });
const nommeeTrace = (d: Definition): boolean => estNomTraceSolaire(d.nom) || (typeof d.description === "string" && DESCRIPTION_OMBRE.test(d.description));

function enTable<T>(t: Readonly<Record<Id, T>>, f: (x: T) => T): Readonly<Record<Id, T>> {
  let change = false;
  const r = Object.fromEntries(Object.entries(t).map(([id, x]) => { const y = f(x); change ||= y !== x; return [id, y]; }));
  return change ? r : t;
}
const sansNomDeTrace = (o: Occurrence): Occurrence => {
  if (!estNomTraceSolaire(o.nom)) return o;
  const { nom: _n, ...reste } = o;
  return reste;
};
const contexteSansNom = (c: Contexte): Contexte => {
  const occurrences = enTable(c.occurrences, sansNomDeTrace);
  return occurrences === c.occurrences ? c : { ...c, occurrences };
};
const contextes = (m: Modele): Contexte[] => [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)];

/** Définitions du dessin qui sont des tracés à réserver : nommées comme tels, ou posées seulement en tant que tels. */
function definitionsTraces(m: Modele): ReadonlySet<Id> {
  const t = tracesSolairesDe(m), posees = new Set<Id>(), autres = new Set<Id>();
  for (const c of contextes(m)) for (const o of Object.values(c.occurrences)) (t.ombre(o) || t.diagramme(o) ? posees : autres).add(o.definition);
  return new Set(Object.values(m.definitions).filter((d) => !estTraceReservee(d) && (nommeeTrace(d) || (posees.has(d.id) && !autres.has(d.id)))).map((d) => d.id));
}

/** Le dessin avec un groupe vide à la place de chaque tracé ; le même objet s'il n'y en a pas. */
export function reserverTraces(m: Modele): Modele {
  const traces = definitionsTraces(m), racine = contexteSansNom(m.racine);
  const definitions = enTable(m.definitions, (d) => {
    if (traces.has(d.id)) return neutre(d);
    const contenu = contexteSansNom(d.contenu);
    return contenu === d.contenu ? d : { ...d, contenu };
  });
  return racine === m.racine && definitions === m.definitions ? m : { ...m, racine, definitions };
}

/** Même règle pour une opération lue seule : un tracé s'y reconnaît à son nom ou à sa description. */
export const definitionSansTrace = (d: Definition): Definition => {
  if (estTraceReservee(d)) return d;
  if (nommeeTrace(d)) return neutre(d);
  const contenu = contexteSansNom(d.contenu);
  return contenu === d.contenu ? d : { ...d, contenu };
};
export const occurrenceSansTrace = sansNomDeTrace;

/** Définitions citées par `ids`, à toute profondeur, lues dans `sources` (la première qui les a). */
function avecContenu(ids: Iterable<Id>, lire: (id: Id) => Definition | undefined): Record<Id, Definition> {
  const r: Record<Id, Definition> = {}, aVoir = [...ids];
  for (let id = aVoir.pop(); id !== undefined; id = aVoir.pop()) {
    const d = r[id] ? undefined : lire(id);
    if (!d) continue;
    r[id] = d;
    for (const o of Object.values(d.contenu.occurrences)) aVoir.push(o.definition);
  }
  return r;
}
/** Tracés entiers que `m` porte, avec ce qu'ils contiennent : ce que l'hôte garde en mémoire pendant la session. */
export const tracesDe = (m: Modele): Readonly<Record<Id, Definition>> => avecContenu(definitionsTraces(m), (id) => m.definitions[id]);

/** Rend ses tracés à l'hôte, lus dans son dessin, sinon dans `memoire` (un tracé effacé puis rétabli). */
export function rendreTraces(recu: Modele, local: Modele, memoire: Readonly<Record<Id, Definition>> = {}): Modele {
  const entiere = (id: Id) => [local.definitions[id], memoire[id]].find((d) => d && !estTraceReservee(d));
  const rendues: Record<Id, Definition> = {};
  for (const d of Object.values(recu.definitions)) {
    const l = estTraceReservee(d) ? entiere(d.id) : undefined;
    if (!l) continue;
    // Ce qu'un participant a dessiné dans le groupe vide s'ajoute au tracé.
    const ajouts = Object.values(d.contenu).some((t) => Object.keys(t as object).length), c = l.contenu, a = d.contenu;
    rendues[d.id] = ajouts ? { ...l, contenu: { sommets: { ...c.sommets, ...a.sommets }, aretes: { ...c.aretes, ...a.aretes }, faces: { ...c.faces, ...a.faces }, courbes: { ...c.courbes, ...a.courbes }, occurrences: { ...c.occurrences, ...a.occurrences } } } : l;
  }
  const noms = (c: Contexte, l: Contexte | undefined): Contexte => {
    const occurrences = enTable(c.occurrences, (o) => { const nom = l?.occurrences[o.id]?.nom; return !o.nom && estNomTraceSolaire(nom) ? { ...o, nom: nom! } : o; });
    return occurrences === c.occurrences ? c : { ...c, occurrences };
  };
  const racine = noms(recu.racine, local.racine);
  const nommees = enTable(recu.definitions, (d) => { const contenu = noms(d.contenu, local.definitions[d.id]?.contenu); return contenu === d.contenu ? d : { ...d, contenu }; });
  const ids = Object.keys(rendues);
  if (!ids.length) return racine === recu.racine && nommees === recu.definitions ? recu : { ...recu, racine, definitions: nommees };
  const contenus = avecContenu(ids, (id) => rendues[id] ?? entiere(id));
  return { ...recu, racine, definitions: { ...contenus, ...nommees, ...rendues } };
}

/** Nombre de fois où chaque groupe réservé de `m` est posé dans le dessin, `compte` par définition contenante. */
function poses(m: Modele, cible: Id): (c: Contexte) => number {
  const vus = new Map<Id, number>();
  const dans = (c: Contexte): number => Object.values(c.occurrences).reduce((n, o) => n + (o.definition === cible ? 1 : deDefinition(o.definition)), 0);
  const deDefinition = (id: Id): number => {
    const deja = vus.get(id);
    if (deja !== undefined) return deja;
    vus.set(id, 0);
    const d = m.definitions[id], n = d ? dans(d.contenu) : 0;
    vus.set(id, n);
    return n;
  };
  return dans;
}

/**
 * `apres`, sans qu'aucun groupe réservé de `avant` n'ait disparu : celui qu'une opération d'un participant a effacé, seul ou
 * avec le groupe qui le contenait, revient à la racine, à sa place dans le dessin. Le reste de l'opération est gardé.
 */
export function garderTraces(avant: Modele, apres: Modele): Modele {
  const reservees = Object.values(avant.definitions).filter(estTraceReservee);
  if (!reservees.length || avant === apres) return apres;
  const definitions: Record<Id, Definition> = {}, remises: Record<Id, Occurrence> = {};
  let presentes: Set<Id> | null = null;
  for (const d of reservees) {
    const ici = apres.definitions[d.id], comptesAvant = poses(avant, d.id), total = comptesAvant(avant.racine);
    if (ici && !estTraceReservee(ici)) definitions[d.id] = marquer(ici);
    let manque = total - (ici ? poses(apres, d.id)(apres.racine) : 0);
    if (!ici && total) definitions[d.id] = d;
    if (manque <= 0) continue;
    presentes ??= new Set(contextes(apres).flatMap((c) => Object.keys(c.occurrences)));
    const parcourir = (c: Contexte, t: Matrice4 | null): void => {
      for (const o of Object.values(c.occurrences)) {
        if (manque <= 0) return;
        const place = t ? composer(t, o.transformation) : o.transformation;
        if (o.definition !== d.id) {
          const contenu = avant.definitions[o.definition]?.contenu;
          if (contenu && comptesAvant(contenu)) parcourir(contenu, place);
        } else if (!presentes!.has(o.id) && !remises[o.id]) {
          remises[o.id] = { ...o, transformation: place };
          manque--;
        }
      }
    };
    parcourir(avant.racine, null);
  }
  if (!Object.keys(definitions).length && !Object.keys(remises).length) return apres;
  const ba = avant.annotations?.balises, bp = apres.annotations?.balises;
  const balises = Object.fromEntries(Object.values(remises).flatMap((o) => (o.balise && ba?.[o.balise] && !bp?.[o.balise] ? [[o.balise, ba[o.balise]!]] : [])));
  return { ...apres, racine: { ...apres.racine, occurrences: { ...apres.racine.occurrences, ...remises } }, definitions: { ...apres.definitions, ...definitions },
    ...(apres.annotations && Object.keys(balises).length ? { annotations: { ...apres.annotations, balises: { ...bp, ...balises } } } : {}) };
}

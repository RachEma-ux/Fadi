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

/** Définitions du dessin qui sont des tracés à réserver : nommées comme tels, posées seulement en tant que tels, ou seulement dans un tel groupe. */
function definitionsTraces(m: Modele): ReadonlySet<Id> {
  const t = tracesSolairesDe(m), posees = new Set<Id>(), autres = new Set<Id>();
  for (const c of contextes(m)) for (const o of Object.values(c.occurrences)) (t.ombre(o) || t.diagramme(o) ? posees : autres).add(o.definition);
  const r = new Set(Object.values(m.definitions).filter((d) => !estTraceReservee(d) && (nommeeTrace(d) || (posees.has(d.id) && !autres.has(d.id)))).map((d) => d.id));
  const contenus = new Set(Object.keys(avecContenu(r, (id) => m.definitions[id])).filter((id) => !r.has(id) && !estTraceReservee(m.definitions[id])));
  // Ce qui est aussi posé hors d'un tracé reste au dessin, avec ce qu'il contient.
  for (let avant = -1; contenus.size && avant !== contenus.size;) {
    avant = contenus.size;
    const dehors = [m.racine, ...Object.values(m.definitions).filter((d) => !r.has(d.id) && !contenus.has(d.id)).map((d) => d.contenu)];
    for (const c of dehors) for (const o of Object.values(c.occurrences)) contenus.delete(o.definition);
  }
  for (const id of contenus) r.add(id);
  return r;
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

/** Au plus tant de poses d'un même groupe sont comparées une à une. */
const MAX_POSES = 2000;
interface Pose { readonly chemin: string; readonly occurrence: Occurrence; readonly place: Matrice4 }
/** Poses de `cible` atteintes depuis la racine, chacune avec son chemin et sa place dans le dessin. */
function posesDe(m: Modele, cible: Id, compte: (c: Contexte) => number): Pose[] {
  const r: Pose[] = [];
  const dans = (c: Contexte, chemin: string, t: Matrice4 | null): void => {
    for (const o of Object.values(c.occurrences)) {
      if (r.length >= MAX_POSES) return;
      const place = t ? composer(t, o.transformation) : o.transformation, ici = `${chemin}/${o.id}`;
      const contenu = o.definition === cible ? null : m.definitions[o.definition]?.contenu;
      if (contenu === null) r.push({ chemin: ici, occurrence: o, place });
      else if (contenu && compte(contenu)) dans(contenu, ici, place);
    }
  };
  dans(m.racine, "", null);
  return r;
}

/**
 * `apres`, sans qu'aucun groupe réservé de `avant` n'ait disparu : celui qu'une opération d'un participant a effacé, seul ou
 * avec le groupe qui le contenait, revient à la racine, à sa place dans le dessin. Le reste de l'opération est gardé.
 */
export function garderTraces(avant: Modele, apres: Modele): Modele {
  const reservees = Object.values(avant.definitions).filter(estTraceReservee);
  if (!reservees.length || avant === apres) return apres;
  const definitions: Record<Id, Definition> = {}, remises: Record<Id, Occurrence> = {};
  let prises: Set<Id> | null = null;
  /** Son identifiant s'il est libre ; sinon un autre, hors de la numérotation pour ne décaler celle de personne. */
  const idLibre = (id: Id): Id => {
    prises ??= new Set([...contextes(avant), ...contextes(apres)].flatMap((c) => Object.keys(c.occurrences)));
    const libre = !remises[id] && !contextes(apres).some((c) => c.occurrences[id]), base = id.replace(/r\d+$/, "");
    let r = id;
    for (let n = 1; !libre && (r === id || prises.has(r)); n++) r = `${base}r${n}`;
    prises.add(r);
    return r;
  };
  for (const d of reservees) {
    const ici = apres.definitions[d.id], compteAvant = poses(avant, d.id), total = compteAvant(avant.racine);
    if (ici && !estTraceReservee(ici)) definitions[d.id] = marquer(ici);
    if (!ici && total) definitions[d.id] = d;
    const compteApres = ici ? poses(apres, d.id) : () => 0, manque = total - compteApres(apres.racine);
    if (manque <= 0) continue;
    const restantes = ici ? posesDe(apres, d.id, compteApres) : [];
    const chemins = new Set(restantes.map((x) => x.chemin)), poseesEncore = new Set(restantes.map((x) => x.occurrence.id));
    const perdues = posesDe(avant, d.id, compteAvant).filter((x) => !chemins.has(x.chemin));
    // D'abord celles dont la pose n'existe plus nulle part : une pose seulement changée de groupe n'est pas perdue.
    const ordre = [...perdues.filter((x) => !poseesEncore.has(x.occurrence.id)), ...perdues.filter((x) => poseesEncore.has(x.occurrence.id))];
    for (const { occurrence, place } of ordre.slice(0, manque)) {
      const id = idLibre(occurrence.id);
      remises[id] = { ...occurrence, id, transformation: place };
    }
  }
  if (!Object.keys(definitions).length && !Object.keys(remises).length) return apres;
  const ba = avant.annotations?.balises, bp = apres.annotations?.balises;
  const balises = Object.fromEntries(Object.values(remises).flatMap((o) => (o.balise && ba?.[o.balise] && !bp?.[o.balise] ? [[o.balise, ba[o.balise]!]] : [])));
  return { ...apres, racine: { ...apres.racine, occurrences: { ...apres.racine.occurrences, ...remises } }, definitions: { ...apres.definitions, ...definitions },
    ...(apres.annotations && Object.keys(balises).length ? { annotations: { ...apres.annotations, balises: { ...bp, ...balises } } } : {}) };
}

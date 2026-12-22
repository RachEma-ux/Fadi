import type { ReglagesPlanche } from "./annotations.js";
import { serialisationStable, type DeltaPlanche } from "./delta.js";
import type { Contexte, Definition, DonneesExtensions, Id, Modele, Occurrence } from "./geometrie-libre.js";

/**
 * Ce qu'une session de dessin transmet aux invités (arbitrage du 22 décembre 2026). Le point de base et l'Emplacement
 * sont annoncés à l'hôte avant l'ouverture ; tout ce qui situe le terrain **sans être annoncé** est réservé à l'hôte :
 * adresse et parcelle de la fiche du projet, lieu de l'Emplacement, données d'extension qui portent une position.
 *
 * Même règle des deux côtés : le navigateur ne l'envoie pas, le serveur le retire de ce qu'il reçoit et de ce qu'il
 * rend. L'hôte garde ses valeurs (`rendreReserve`), l'invité ne les a jamais. Pur, sans rien inventer.
 */

/** Données d'extension propres à Fadi, de forme connue ; celles d'une extension tierce ne sont pas vérifiables. */
const EXTENSION_FADI = /^planche-c\d/;
/** Noms de champ qui situent un terrain, sans casse, accent ni séparateur. */
const CHAMPS_POSITION = new Set([
  "lat", "latitude", "lon", "lng", "long", "longitude", "latlng", "lnglat", "gps", "geolocalisation", "geolocation", "coordonnees", "coordinates",
  "easting", "northing", "eastings", "northings", "crs", "epsg", "srid", "pointdebase", "emplacement",
  "adresse", "address", "parcelle", "parcel", "cadastre", "lieu", "commune", "titrefoncier",
]);
const nomChamp = (k: string) => k.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
const REPERES_TERRAIN = new Set(["geographic", "cadastral"]);

function situe(v: unknown, profondeur = 0): boolean {
  if (typeof v !== "object" || v === null) return false;
  // Données plus profondes que ce que l'on sait lire : réservées plutôt que transmises sans contrôle.
  if (profondeur > 32) return true;
  if (Array.isArray(v)) return v.some((x) => situe(x, profondeur + 1));
  return Object.entries(v).some(([k, x]) => CHAMPS_POSITION.has(nomChamp(k)) || (typeof x === "string" && REPERES_TERRAIN.has(x)) || situe(x, profondeur + 1));
}

/** Sépare des données d'extension : ce qui part (`partage`) et ce qui reste chez l'hôte (`reserve`), clé par clé. */
function separer(d: DonneesExtensions | undefined, projet: boolean): { partage?: DonneesExtensions; reserve?: DonneesExtensions } {
  const partage: Record<string, Record<string, unknown>> = {}, reserve: Record<string, Record<string, unknown>> = {};
  for (const [extension, entrees] of Object.entries(d ?? {})) for (const [cle, valeur] of Object.entries(entrees)) {
    const retenue = (projet && !EXTENSION_FADI.test(extension)) || situe({ [cle]: valeur });
    ((retenue ? reserve : partage)[extension] ??= {})[cle] = valeur;
  }
  return { ...(Object.keys(partage).length ? { partage } : {}), ...(Object.keys(reserve).length ? { reserve } : {}) };
}
const joindre = (partage: DonneesExtensions | undefined, reserve: DonneesExtensions): DonneesExtensions =>
  Object.fromEntries([...new Set([...Object.keys(partage ?? {}), ...Object.keys(reserve)])].map((x) => [x, { ...partage?.[x], ...reserve[x] }]));

type Porteur = { readonly donnees?: DonneesExtensions };
const alleger = <T extends Porteur>(x: T): T => {
  const s = separer(x.donnees, false);
  if (!s.reserve) return x;
  const { donnees: _d, ...reste } = x;
  return { ...reste, ...(s.partage ? { donnees: s.partage } : {}) } as T;
};
const table = <T>(t: Readonly<Record<Id, T>>, f: (x: T) => T): Readonly<Record<Id, T>> => {
  let change = false;
  const r = Object.fromEntries(Object.entries(t).map(([id, x]) => { const y = f(x); change ||= y !== x; return [id, y]; }));
  return change ? r : t;
};
const contextePartage = (c: Contexte): Contexte => {
  const occurrences = table(c.occurrences, alleger<Occurrence>);
  return occurrences === c.occurrences ? c : { ...c, occurrences };
};
const definitionPartagee = (d: Definition): Definition => {
  const a = alleger(d), contenu = contextePartage(a.contenu);
  return contenu === a.contenu ? a : { ...a, contenu };
};

function reglagesPartages(r: ReglagesPlanche): ReglagesPlanche {
  const s = separer(r.donneesExtensions, true);
  if (r.ficheProjet?.adresse === undefined && r.ficheProjet?.parcelle === undefined && r.emplacement?.lieu === undefined && !s.reserve) return r;
  const { ficheProjet, emplacement, donneesExtensions: _d, ...reste } = r;
  const { adresse: _a, parcelle: _p, ...fiche } = ficheProjet ?? {};
  const { lieu: _l, ...lieu } = emplacement ?? { lieu: "" };
  return { ...reste, ...(ficheProjet && Object.keys(fiche).length ? { ficheProjet: fiche } : {}),
    ...(emplacement ? { emplacement: lieu as typeof emplacement } : {}), ...(s.partage ? { donneesExtensions: s.partage } : {}) };
}

/** Dessin transmis à la session : le modèle sans ce qui est réservé à l'hôte (le même objet s'il n'y a rien à retirer). */
export function modelePartage(m: Modele): Modele {
  const racine = contextePartage(m.racine), definitions = table(m.definitions, definitionPartagee);
  const reglages = m.annotations?.reglages, partages = reglages && reglagesPartages(reglages);
  if (racine === m.racine && definitions === m.definitions && partages === reglages) return m;
  return { ...m, racine, definitions, ...(m.annotations && partages ? { annotations: { ...m.annotations, reglages: partages } } : {}) };
}

/** Même règle sur une opération : appliquée au dessin transmis, elle rend un dessin transmis. */
export function deltaPartage(d: DeltaPlanche): DeltaPlanche {
  const occurrences = d.racine?.occurrences, reglages = d.annotations?.reglages;
  const ou = <T>(f: (x: T) => T) => (x: T | null) => (x === null ? x : f(x));
  return {
    ...d,
    ...(occurrences ? { racine: { ...d.racine, occurrences: table(occurrences, ou(alleger<Occurrence>)) } } : {}),
    ...(d.definitions ? { definitions: table(d.definitions, ou(definitionPartagee)) } : {}),
    ...(reglages ? { annotations: { ...d.annotations, reglages: reglagesPartages(reglages) } } : {}),
  };
}

/** Rend à un dessin reçu de la session ce que `local` garde pour lui ; un objet retiré par la session reste retiré. */
export function rendreReserve(recu: Modele, local: Modele): Modele {
  const rendre = <T extends Porteur>(x: T, y: T | undefined): T => {
    const s = y && separer(y.donnees, false);
    return s?.reserve ? { ...x, donnees: joindre(x.donnees, s.reserve) } : x;
  };
  const contexte = (c: Contexte, l: Contexte | undefined): Contexte => {
    const occurrences = table(c.occurrences, (o) => rendre(o, l?.occurrences[o.id]));
    return occurrences === c.occurrences ? c : { ...c, occurrences };
  };
  const racine = contexte(recu.racine, local.racine);
  const definitions = table(recu.definitions, (d) => {
    const l = local.definitions[d.id], a = rendre(d, l), contenu = contexte(a.contenu, l?.contenu);
    return contenu === a.contenu ? a : { ...a, contenu };
  });
  const lr = local.annotations?.reglages, r = recu.annotations?.reglages;
  let reglages = r;
  if (lr && r) {
    const { adresse, parcelle } = lr.ficheProjet ?? {}, lieu = lr.emplacement?.lieu, s = separer(lr.donneesExtensions, true);
    if (adresse || parcelle) reglages = { ...reglages!, ficheProjet: { ...r.ficheProjet, ...(adresse ? { adresse } : {}), ...(parcelle ? { parcelle } : {}) } };
    if (lieu && r.emplacement) reglages = { ...reglages!, emplacement: { ...r.emplacement, lieu } };
    if (s.reserve) reglages = { ...reglages!, donneesExtensions: joindre(r.donneesExtensions, s.reserve) };
  }
  if (racine === recu.racine && definitions === recu.definitions && reglages === r) return recu;
  return { ...recu, racine, definitions, ...(recu.annotations && reglages ? { annotations: { ...recu.annotations, reglages } } : {}) };
}

/** Le point de base et l'Emplacement transmis sont-ils les mêmes ? Seul l'hôte d'une session les change. */
export function memePositionPartagee(a: Modele, b: Modele): boolean {
  const cle = (m: Modele) => { const r = m.annotations?.reglages, { pointDeBase, emplacement } = r ? reglagesPartages(r) : {} as Partial<ReglagesPlanche>; return serialisationStable({ pointDeBase: pointDeBase ?? null, emplacement: emplacement ?? null }); };
  return cle(a) === cle(b);
}

/** `apres` avec le point de base et l'Emplacement de `avant` : ce qu'un invité garde d'une opération qui les touchait. */
export function avecPositionDe(avant: Modele, apres: Modele): Modele {
  const r = apres.annotations?.reglages, a = avant.annotations?.reglages;
  if (!apres.annotations || (!r && !a)) return apres;
  if (!r) return { ...apres, annotations: { ...apres.annotations, reglages: a! } };
  const { pointDeBase: _p, emplacement: _e, ...reste } = r;
  return { ...apres, annotations: { ...apres.annotations, reglages: { ...reste, ...(a?.pointDeBase ? { pointDeBase: a.pointDeBase } : {}), ...(a?.emplacement ? { emplacement: a.emplacement } : {}) } } };
}

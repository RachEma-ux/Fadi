/**
 * Ce qui compte quand une Planche a des variantes : la base et la seule variante active, jamais les autres. Lecture seule,
 * sans dépendance vers les tableaux, les métrés ni les exports, qui l'appliquent tous à leur entrée (`modeleCompte`).
 */
import { type Id, type Modele, effacerEntites, modifierAnnotations } from "./geometrie-libre.js";
import type { Variante } from "./variantes.js";

/** Variantes dans leur ordre de création (identifiant croissant). */
export function variantesDuModele(m: Modele): Variante[] {
  const num = (id: Id) => Number(id.replace(/\D/g, "")) || 0;
  return Object.values(m.annotations?.variantes ?? {}).sort((a, b) => num(a.id) - num(b.id));
}

/** Variante active, ou `null` (la base). */
export function varianteActive(m: Modele): Variante | null {
  return variantesDuModele(m).find((v) => v.active) ?? null;
}

/**
 * Entités de la racine qui ne sont pas vues avec la variante donnée (`null` = la base seule) : propres aux autres variantes,
 * et objets de la base qu'elle masque.
 */
export function entitesHorsVariante(m: Modele, variante: Id | null): Set<Id> {
  const hors = new Set<Id>();
  for (const v of variantesDuModele(m)) {
    if (v.id === variante) for (const id of v.masques) hors.add(id);
    else for (const id of v.propres) hors.add(id);
  }
  return hors;
}

/** Entités de la racine cachées par la variante active (lu par le rendu, l'accrochage et la sélection). */
export function entitesCachees(m: Modele): Set<Id> {
  const vs = variantesDuModele(m);
  if (vs.length === 0) return new Set();
  return entitesHorsVariante(m, vs.find((v) => v.active)?.id ?? null);
}

/** Le même modèle, où les entités données ne sont plus tenues par un verrou (le leur ou celui de leur balise). */
function sansVerrous(m: Modele, ids: readonly Id[]): Modele {
  const balises = m.annotations?.balises ?? {};
  const tenue = (id: Id): boolean => {
    const e = m.racine.occurrences[id] ?? m.racine.faces[id] ?? m.racine.aretes[id];
    return !!m.racine.occurrences[id]?.verrouille || !!(e?.balise && balises[e.balise]?.verrouillee);
  };
  if (!ids.some(tenue)) return m;
  const occurrences = { ...m.racine.occurrences };
  for (const id of ids) if (occurrences[id]?.verrouille) occurrences[id] = { ...occurrences[id]!, verrouille: false };
  return { ...m, racine: { ...m.racine, occurrences }, annotations: { ...m.annotations!, balises: Object.fromEntries(Object.entries(balises).map(([k, b]) => [k, b.verrouillee ? { ...b, verrouillee: false } : b])) } };
}

/** Modèle vu avec une variante (`null` = la base seule) : les entités qui n'y sont pas vues sont retirées. Lecture seule. */
export function modeleDeVariante(m: Modele, variante: Id | null): Modele {
  if (variantesDuModele(m).length === 0) return m;
  const hors = entitesHorsVariante(m, variante);
  const retires = [...hors].filter((x) => m.racine.occurrences[x] || m.racine.faces[x] || m.racine.aretes[x]);
  const vu = retires.length > 0 ? effacerEntites(sansVerrous(m, retires), retires).modele : m;
  // Les variantes sont retirées de la vue : sans quoi la variante active cacherait encore ce qui reste (tableaux, scène).
  return modifierAnnotations(vu, (a) => {
    for (const id of Object.keys(a.variantes)) delete a.variantes[id];
    // Un local dont le sol n'est pas vu ici n'est pas un contour ouvert : il appartient à une autre variante.
    for (const l of Object.values(a.locaux)) if (hors.has(l.face)) delete a.locaux[l.id];
    // Un appareil suit son mur : porté par un mur d'une autre variante, il n'est pas vu ici, ni ses câbles.
    for (const p of Object.values(a.appareils)) {
      const mur = p.support ? m.annotations?.murs?.[p.support] : undefined;
      if (mur && hors.has(mur.occurrence)) delete a.appareils[p.id];
    }
    const ailleurs = (p: Id) => !!m.annotations?.appareils?.[p] && !a.appareils[p];
    for (const c of Object.values(a.cables)) if (ailleurs(c.depart) || ailleurs(c.arrivee)) delete a.cables[c.id];
    for (const [id, b] of Object.entries(m.annotations?.balises ?? {})) if (b.verrouillee && a.balises[id]) a.balises[id] = b;
  }).modele;
}

/** Variante comptée : `undefined` sans variante, `null` pour la base seule. */
export function varianteComptee(m: Modele): { readonly id: Id; readonly nom: string } | null | undefined {
  if (variantesDuModele(m).length === 0) return undefined;
  const v = varianteActive(m);
  return v ? { id: v.id, nom: v.nom } : null;
}

/** Description écrite dans un fichier IFC (IfcProject.Description), en français comme le reste du fichier. */
export const descriptionVariante = (v: { readonly nom: string } | null): string => `Variante : ${v?.nom ?? "Base"}`;

/** Nom de fichier avec la variante comptée avant l'extension (« debit.csv » : « debit-A.csv ») ; inchangé sans variante. */
export function nomFichierVariante(nom: string, v: { readonly nom: string } | null | undefined): string {
  if (v === undefined) return nom;
  const suffixe = (v?.nom ?? "Base").replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/^[_.]+|[_.]+$/g, "") || "variante";
  const point = nom.lastIndexOf(".");
  return point > 0 ? `${nom.slice(0, point)}-${suffixe}${nom.slice(point)}` : `${nom}-${suffixe}`;
}

/** Le local existe, mais dans une variante qui n'est pas comptée : il n'est ni absent ni « non évalué ». */
export const localNonCompte = (m: Modele, local: Id): boolean => !!m.annotations?.locaux?.[local] && !modeleCompte(m).annotations?.locaux?.[local];

const comptes = new WeakMap<Modele, Modele>();

/**
 * Le modèle que lisent les quantités et les exports : la base et la variante active. Sans variante, le modèle reçu, tel
 * quel. Calculé une fois par dessin (aucune opération ne modifie un modèle sur place).
 */
export function modeleCompte(m: Modele): Modele {
  if (variantesDuModele(m).length === 0) return m;
  let vu = comptes.get(m);
  if (!vu) comptes.set(m, (vu = modeleDeVariante(m, varianteActive(m)?.id ?? null)));
  return vu;
}

import type { Annotations } from "./annotations.js";
import type { Definition, Id, Modele, Occurrence } from "./geometrie-libre.js";
import { memeGeometrieSignee } from "./murs.js";
import { escalierV2SelonFiche } from "./objet-escalier-v2.js";
import { signerGroupeMur } from "./provenance-mur.js";

/**
 * Fiches d'ouvrage (mur, dalle, toiture, escalier…) qui ne décrivent plus leur groupe : axe, contour et signature y sont
 * ceux de la pose, donc d'avant un déplacement ou une modification à la main. Une session de dessin ne les transmet pas
 * (`partage-session.ts`). Un ouvrage seulement peint ou verrouillé garde sa fiche. Pur.
 */

type Fiche = { readonly occurrence: Id; readonly signature: string };
type TableSignee = { [K in keyof Annotations]-?: NonNullable<Annotations[K]> extends Readonly<Record<Id, Fiche>> ? K : never }[keyof Annotations];
/** Toute table dont les fiches portent un groupe et sa signature ; une table nouvelle se déclare ici (le type l'exige). */
const TABLES_SIGNEES: Readonly<Record<TableSignee, true>> = {
  murs: true, dalles: true, toitures: true, escaliers: true, escaliersV2: true, gardeCorps: true, rampes: true, menuiseriesGenerees: true,
};
export const TABLES_OUVRAGES = [...(Object.keys(TABLES_SIGNEES) as TableSignee[]), "solsPlinthes"] as const;
export type TableOuvrages = (typeof TABLES_OUVRAGES)[number];

const signees = new WeakMap<Occurrence, { readonly lues: ReadonlyMap<Id, Definition | undefined>; readonly signature: string }>();
/** Signature d'un groupe de la racine, gardée tant que lui et ses pièces sont les mêmes objets. */
function signature(m: Modele, o: Occurrence): string | null {
  const def = m.definitions[o.definition];
  if (!def) return null;
  const connue = signees.get(o);
  if (connue && [...connue.lues].every(([id, d]) => m.definitions[id] === d)) return connue.signature;
  const lues = new Map<Id, Definition | undefined>(), pile = [o.definition];
  while (pile.length) {
    const id = pile.pop()!, d = m.definitions[id];
    if (lues.has(id)) continue;
    lues.set(id, d);
    if (d) for (const x of Object.values(d.contenu.occurrences)) pile.push(x.definition);
  }
  const s = signerGroupeMur(m, o, def, 0);
  signees.set(o, { lues, signature: s });
  return s;
}
function enPlace(m: Modele, occurrence: Id | null, signee: string | null): boolean {
  if (occurrence === null) return true;
  const o = m.racine.occurrences[occurrence], s = o && signature(m, o);
  return !!s && signee !== null && (s === signee || memeGeometrieSignee(s, signee));
}

/** Fiches périmées du dessin, avec celles qui en dépendent ; `null` s'il n'y en a pas. */
export function fichesPerimees(m: Modele): ReadonlyMap<TableOuvrages, ReadonlySet<Id>> | null {
  const a = m.annotations, r = new Map<TableOuvrages, Set<Id>>();
  if (!a) return null;
  const noter = (t: TableOuvrages, id: Id) => { const s = r.get(t); if (s) s.add(id); else r.set(t, new Set([id])); };
  for (const t of Object.keys(TABLES_SIGNEES) as TableSignee[]) for (const [id, f] of Object.entries<Fiche>(a[t] ?? {})) {
    if (t === "escaliersV2" ? !escalierV2SelonFiche(m, a.escaliersV2![id]!) : !enPlace(m, f.occurrence, f.signature)) noter(t, id);
  }
  for (const [id, x] of Object.entries(a.toitures ?? {})) if (x.lucarnes?.some((l) => !enPlace(m, l.occurrence, l.signature))) noter("toitures", id);
  for (const [id, s] of Object.entries(a.solsPlinthes ?? {})) if (!enPlace(m, s.occurrenceSol, s.signatureSol) || !enPlace(m, s.occurrencePlinthe, s.signaturePlinthe)) noter("solsPlinthes", id);
  const murs = r.get("murs");
  if (murs) {
    // Sans la fiche de leur mur, le suivi retirerait ces menuiseries et recouperait ces plinthes : elles restent avec elle.
    for (const [id, g] of Object.entries(a.menuiseriesGenerees ?? {})) if (murs.has(g.mur)) noter("menuiseriesGenerees", id);
    for (const id of Object.keys(a.solsPlinthes ?? {})) noter("solsPlinthes", id);
  }
  return r.size ? r : null;
}

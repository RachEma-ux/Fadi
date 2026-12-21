/** F05.3 : rangement natif avec aperçu, garde de cohérence et application atomique. */
import { definitionsAtteintes, deplacerVersContexte, grouper, inverserMatrice, matriceChemin, nombreInstances,
  specialiserCheminRangement, nombreOccurrences, type Contexte, type Id, type Modele, type Occurrence } from "./geometrie-libre.js";

export type ChoixRangement = "toutes" | "unique";
export type ErreurRangement = "selection" | "contexte" | "cycle" | "verrou" | "meme" | "pose" | "source-partagee" | "ancrage" | "bim-partage" | "bim-unique" | "choix" | "incompatible";
export interface DemandeRangement {
  readonly ids: readonly Id[]; readonly source: readonly Id[]; readonly cible: readonly Id[];
  readonly choix?: ChoixRangement; readonly nomGroupe?: string;
}
type Refus = { readonly ok: false; readonly erreur: ErreurRangement };
export type ApercuRangement = Refus | { readonly ok: true; readonly libres: number; readonly effectif: number; readonly instances: number; readonly peutToutes: boolean; readonly peutUnique: boolean };
export type ResultatRangement = Refus | { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[]; readonly cible: readonly Id[]; readonly instances: number };
const refus = (erreur: ErreurRangement): Refus => ({ ok: false, erreur });
const meme = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every((v,i)=>v===b[i]);

function trouverContexte(m: Modele, chemin: readonly Id[]): { c: Contexte; occurrences: Occurrence[] } | null {
  let c = m.racine;
  const occurrences: Occurrence[] = [];
  for (const id of chemin) {
    const o = c.occurrences[id], d = o && m.definitions[o.definition];
    if (!o || !d) return null;
    occurrences.push(o); c = d.contenu;
  }
  return { c, occurrences };
}

function verrous(m: Modele, objets: readonly ({ readonly verrouille?: boolean; readonly balise?: Id } | undefined)[]): boolean {
  return objets.some((o) => o?.verrouille || (o?.balise && m.annotations?.balises[o.balise]?.verrouillee));
}

/** Références natives qui, dans le modèle actuel, ne vivent qu'à la racine. */
const ancresRacine = (m: Modele): Set<Id> => new Set([
  ...Object.values(m.annotations?.murs ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.menuiseriesGenerees ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.dalles ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.toitures ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.escaliers ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.escaliersV2 ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.gardeCorps ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.rampes ?? {}).map((w) => w.occurrence),
  ...Object.values(m.annotations?.locaux ?? {}).map((w) => w.face),
]);

function objetsBim(m: Modele, objets: readonly Occurrence[], ancres: ReadonlySet<Id>): boolean {
  return objets.some((o) => o.ifc || o.ouverture || ancres.has(o.id) ||
    [...definitionsAtteintes(m,o.definition)].some((id) => Object.values(m.definitions[id]?.contenu.occurrences ?? {})
      .some((enfant) => enfant.ifc || enfant.ouverture || ancres.has(enfant.id))));
}

type SourceRangement = { readonly ok:true; readonly libres:number; readonly objets:readonly Occurrence[]; readonly ancres:ReadonlySet<Id>; readonly src:Occurrence|undefined } | Refus;
type EntreeSourceRangement = Pick<DemandeRangement, "ids" | "source">;

/** Disponibilité indépendante du choix d’arrivée : autorise un diagnostic avant d’ouvrir le dialogue. */
export function verifierSourceRangement(m: Modele, q: EntreeSourceRangement): SourceRangement {
  const ids = new Set(q.ids);
  if (!ids.size || ids.size !== q.ids.length) return refus("selection");
  const S = trouverContexte(m,q.source);
  if (!S) return refus("contexte");
  if (verrous(m,S.occurrences)) return refus("verrou");
  const src = S.occurrences.at(-1);
  if (src && nombreInstances(m,src.definition)>1) return refus("source-partagee");
  let libres = 0;
  const objets: Occurrence[] = [];
  for (const id of ids) {
    const o = S.c.occurrences[id], f = S.c.faces[id], a = S.c.aretes[id], courbe = S.c.courbes[id];
    if (!o && !f && !a && !courbe) return refus("selection"); // pas de sommet seul, d'annotation ni de sélection partielle silencieuse
    if (verrous(m,[o,f,a]) || (courbe && verrous(m,courbe.aretes.map((k)=>S.c.aretes[k])))) return refus("verrou");
    if (o) objets.push(o); else libres++;
  }
  if (libres && Object.values(S.c.aretes).some((a) => {
    if (!verrous(m,[a])) return false;
    return q.ids.some((id) => {
      const f = S.c.faces[id];
      return f && [f.exterieur,...f.trous].some((b) => b.some((v,i) => {
        const suivant = b[(i+1)%b.length];
        return (v === a.a && suivant === a.b) || (v === a.b && suivant === a.a);
      }));
    });
  })) return refus("verrou");
  const ancres = ancresRacine(m);
  const extrusions = Object.values(m.annotations?.extrusions ?? {});
  const liees = new Set(extrusions.flatMap((e)=>[...e.sources,...Object.keys(e.sommetsSources),...Object.keys(e.sommetsCrees)]));
  const pieces = Object.values(m.annotations?.pieces ?? {});
  for (const p of pieces) { liees.add(p.id); liees.add(p.arete); }
  if (q.ids.some((id)=>ancres.has(id) || liees.has(id) ||
    S.c.faces[id]?.exterieur.some((k) => liees.has(k)) ||
    S.c.faces[id]?.trous.some((b) => b.some((k) => liees.has(k))) ||
    S.c.courbes[id]?.aretes.some((k) => liees.has(k)))) return refus("ancrage");
  // Une seule arête d'une courbe native ne part pas silencieusement au détriment de toute sa définition.
  if (q.ids.some((id) => {
    const courbe = S.c.aretes[id]?.courbe;
    return courbe !== undefined && !ids.has(courbe) && !!S.c.courbes[courbe]?.aretes.some((k) => !ids.has(k));
  })) return refus("selection");
  // IFCS annotés avec ouverture dépendante requièrent leur contexte d'origine.
  if (objets.some((o)=>o.ouverture)) return refus("ancrage");
  return { ok:true, libres, objets, ancres, src };
}

export function analyserRangement(m: Modele, q: DemandeRangement, source?: SourceRangement): ApercuRangement {
  const S = source ?? verifierSourceRangement(m,q);
  if (!S.ok) return S;
  if (meme(q.source,q.cible)) return refus("meme");
  const D = trouverContexte(m,q.cible);
  if (!D) return refus("contexte");
  const arrivee = matriceChemin(m,q.cible);
  if (!arrivee || !inverserMatrice(arrivee)) return refus("pose");
  if (verrous(m,D.occurrences)) return refus("verrou");
  const {src,libres,objets,ancres}=S;
  const dst=D.occurrences.at(-1);
  if (src && dst?.definition === src.definition) return refus("meme");
  if (dst && objets.some((o)=>q.cible.includes(o.id) || definitionsAtteintes(m,o.definition).has(dst.definition))) return refus("cycle");
  const instances = dst && D.occurrences.some((o)=>m.definitions[o.definition]?.genre === "composant" && nombreInstances(m,o.definition)>1)
    ? Math.max(1,nombreInstances(m,dst.definition)) : 1;
  const cloneProtege = (o: Occurrence): boolean => objetsBim(m,
    Object.values(m.definitions[o.definition]?.contenu.occurrences ?? {}),ancres);
  // L'ouverture native d'un groupe partagé le spécialise même sans dialogue.
  const cloneImplicite = D.occurrences.some((o)=>
    m.definitions[o.definition]?.genre === "groupe" && nombreOccurrences(m,o.definition)>1 && cloneProtege(o));
  if (cloneImplicite) return refus("bim-unique");
  const peutToutes = instances <= 1 || !objetsBim(m,objets,ancres);
  const peutUnique = instances <= 1 || !D.occurrences.some((o)=>nombreInstances(m,o.definition)>1 && cloneProtege(o));
  return { ok:true, libres, effectif:objets.length+(libres ? 1 : 0), instances, peutToutes, peutUnique };
}

export function rangerObjets(m: Modele, q: DemandeRangement): ResultatRangement {
  const p = analyserRangement(m,q);
  if (!p.ok) return p;
  if (p.instances > 1 && !q.choix) return refus("choix");
  if (q.choix === "toutes" && !p.peutToutes) return refus("bim-partage");
  if (q.choix === "unique" && !p.peutUnique) return refus("bim-unique");
  const source = trouverContexte(m,q.source)!.c;
  const dans = q.source.at(-1);
  const libres = q.ids.filter((id)=>!source.occurrences[id]);
  const ids = q.ids.filter((id)=>source.occurrences[id]);
  try {
    let modele = m;
    if (libres.length) {
      const g = grouper(modele,libres,{genre:"groupe",nom:q.nomGroupe?.trim() || "Géométrie rangée",...(dans ? { dans } : {})});
      modele = g.modele;
      ids.push(g.occurrence);
    }
    const choix = q.choix === "unique" && p.instances > 1 ? specialiserCheminRangement(modele,q.cible) : { modele, chemin:q.cible };
    const r = deplacerVersContexte(choix.modele,ids,choix.chemin.at(-1),{...(dans ? { dans } : {}),cheminSource:q.source,cheminCible:choix.chemin});
    for (const cle of ["extrusions", "pieces", "murs", "menuiseriesGenerees"] as const) {
      const avant = m.annotations?.[cle] ?? {};
      const apres = r.modele.annotations?.[cle] ?? {};
      if (Object.keys(avant).some((id) => !Object.hasOwn(apres,id))) return refus("ancrage");
    }
    const cible = trouverContexte(r.modele,choix.chemin)?.occurrences.at(-1);
    const instances = cible ? Math.max(1,nombreInstances(r.modele,cible.definition)) : 1;
    return { ok:true, modele:r.modele, ids, cible:choix.chemin, instances };
  } catch {
    return refus("incompatible");
  }
}

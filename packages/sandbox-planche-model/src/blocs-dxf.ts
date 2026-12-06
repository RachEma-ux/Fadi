/** F10.C2.3 : même géométrie 2D visible et mêmes styles, modulo une translation DXF de précision exacte. */
import type { P2, SourceTraitDxf } from "./plan-vectoriel.js";

export interface LigneCandidateDxf {
  readonly index: number;
  readonly a: P2;
  readonly b: P2;
  readonly calque: string;
  readonly style: readonly string[];
  readonly source: SourceTraitDxf & { readonly vue: string };
}

export interface LigneBlocDxf {
  readonly a: P2; readonly b: P2; readonly calque: string; readonly style: readonly string[];
}
export interface BlocDxf { readonly nom: string; readonly lignes: readonly LigneBlocDxf[] }
export interface InsertionBlocDxf { readonly index: number; readonly nom: string; readonly origine: P2 }
export interface RapportBlocsDxf { readonly definitions: number; readonly insertions: number; readonly aplaties: number }

/**
 * Les lignes sont conservées dans leur ordre et leur sens (phase des pointillés).
 * On normalise en unités de 1/1 000 000 de DXF, à la précision de l'écrivain : élargir une tolérance changerait le dessin lu.
 */
export function regrouperLignesDxf(lignes: readonly LigneCandidateDxf[]): {
  readonly blocs: readonly BlocDxf[];
  readonly insertions: readonly InsertionBlocDxf[];
  readonly remplacees: ReadonlySet<number>;
  readonly rapport: RapportBlocsDxf;
} {
  const groupes = new Map<string,LigneCandidateDxf[]>();
  for (const t of lignes) {
    const cle = JSON.stringify([t.source.vue,t.source.occurrence]);
    const g = groupes.get(cle);
    if (g) g.push(t); else groupes.set(cle,[t]);
  }
  const blocs: BlocDxf[] = [], insertions: InsertionBlocDxf[] = [];
  const signatures = new Map<string,string>();
  const remplacees = new Set<number>();
  let aplaties = 0;
  const k = 1e6, entier = (v: number) => Math.round(v*k);
  for (const g of groupes.values()) {
    if (g.some(t => !t.source.compatible || [t.a.x,t.a.y,t.b.x,t.b.y].some(v => !Number.isSafeInteger(entier(v)*2)))) {
      aplaties++; continue;
    }
    const premier = g[0]!;
    const ox = entier(premier.a.x), oy = entier(premier.a.y);
    const relatif = (p: P2) => ({ x:(entier(p.x)-ox)/k,y:(entier(p.y)-oy)/k });
    const forme = g.map(t => ({ a:relatif(t.a),b:relatif(t.b),calque:t.calque,style:t.style }));
    const sig = JSON.stringify([premier.source.definition, forme]);
    let nom = signatures.get(sig);
    if (!nom) {
      nom = `FADI_COMPOSANT_${blocs.length+1}`;
      signatures.set(sig,nom);
      blocs.push({ nom,lignes:forme });
    }
    insertions.push({ index:premier.index,nom,origine:{ x:ox/k,y:oy/k } });
    for (const t of g) remplacees.add(t.index);
  }
  return { blocs,insertions,remplacees,rapport:{ definitions:blocs.length,insertions:insertions.length,aplaties } };
}

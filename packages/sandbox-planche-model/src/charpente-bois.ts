/** F08.9 : réemploie le calcul d'axes Atelier sans importer Atelier ni modifier la toiture source. */
import { axesCharpente, type AxeCharpente, type SectionCharpente } from "@parcours/core-geometry";
import { grouper, poserPiece, rattacherOccurrencesNiveau, type Id, type Modele } from "./geometrie-libre.js";
import { geometrieToiture, toitureIntacte, type Toiture } from "./toitures.js";
import { PLACEMENT_DEFAUT, type SectionProfil } from "./profiles.js";
import { v3, type Vec3 } from "./vecteur.js";

export interface ParametresCharpente {
  readonly entraxe: number;
  readonly chevron: readonly [largeur: number, hauteur: number];
  readonly panne: readonly [largeur: number, hauteur: number];
  readonly provenance: string;
}
export type RefusCharpente = "source" | "type" | "alteree" | "parametres" | "complexite" | "geometrie";
export type CharpenteCalculee = { readonly ok: false; readonly motif: RefusCharpente } | {
  readonly ok: true;
  readonly toiture: Toiture;
  readonly axes: readonly AxeCharpente<SectionCharpente>[];
};
const limiteAxes = 500;
const section = ([l, h]: readonly [number, number]): SectionCharpente => ({ largeur: { value: l }, hauteur: { value: h } });
const positif = (n: number) => Number.isFinite(n) && n > 0;
export const pointAxeCharpente = (e: AxeCharpente<SectionCharpente>): readonly [Vec3,Vec3] => [v3(e.a.x,e.a.y,e.za),v3(e.b.x,e.b.y,e.zb)];
export function trouverToitureCharpente(m: Modele, id: Id | undefined): Toiture | undefined {
  return id === undefined ? undefined : Object.values(m.annotations?.toitures ?? {}).find(t => t.id === id || t.occurrence === id);
}
export function calculerCharpente(m: Modele, id: Id | undefined, p: ParametresCharpente | null): CharpenteCalculee {
  const t = trouverToitureCharpente(m, id);
  if (!t) return { ok:false, motif:"source" };
  // Les nouvelles rives ne sont pas des appuis et un chevron ne doit pas traverser une lucarne.
  if ((t.type !== "monopente" && t.type !== "deux-pans") || (t.debord ?? 0) !== 0 || (t.lucarnes?.length ?? 0) > 0)
    return { ok:false, motif:"type" };
  if (!toitureIntacte(m, t)) return { ok:false, motif:"alteree" };
  if (!p || ![p.entraxe,...p.chevron,...p.panne].every(positif) || !p.provenance.trim() || p.provenance.trim().length > 250)
    return { ok:false, motif:"parametres" };
  const c = t.contour;
  if (!c.every(q => [q.x,q.y,q.z].every(Number.isFinite)) || !Number.isInteger(t.egout) || t.egout < 0 || t.egout >= c.length ||
      !Number.isFinite(t.pente) || t.pente! <= 0 || t.pente! >= 90) return { ok:false, motif:"geometrie" };
  const g = geometrieToiture(c,t.type,t.pente,t.egout);
  if (!g || c.length < 3 || g.pans.length !== (t.type === "deux-pans" ? 2 : 1)) return { ok:false, motif:"geometrie" };
  // Le calcul historique référence le côté 0. La toiture peut enregistrer n'importe quel côté d'égout.
  const contour = [...c.slice(t.egout), ...c.slice(0,t.egout)];
  const a = contour[0]!, b = contour[1]!, L = Math.hypot(b.x-a.x,b.y-a.y);
  if (!Number.isFinite(L) || L < 1e-9) return { ok:false, motif:"geometrie" };
  const s = (q:{x:number;y:number}) => (q.x-a.x)*(b.x-a.x)/L+(q.y-a.y)*(b.y-a.y)/L;
  const borne = g.pans.reduce((n,pan) => {
    const ss = pan.map(s);
    return n+Math.ceil((Math.max(...ss)-Math.min(...ss))/p.entraxe)+1;
  },c.length+1);
  if (!Number.isFinite(borne) || borne > limiteAxes) return { ok:false, motif:"complexite" };
  const axes = axesCharpente({contour,z0:a.z},g,p.entraxe,section(p.chevron),section(p.panne));
  if (!axes.some(e=>e.role==="chevron") || axes.some(e => ![e.a.x,e.a.y,e.b.x,e.b.y,e.za,e.zb].every(Number.isFinite) ||
    Math.hypot(e.a.x-e.b.x,e.a.y-e.b.y,e.za-e.zb) < 1e-6)) return { ok:false,motif:"geometrie" };
  return {ok:true,toiture:t,axes};
}
const noms = { chevron:"Chevron", sabliere:"Sablière", faitiere:"Faîtière" } as const;
export function poserCharpente(m: Modele, id: Id | undefined, p: ParametresCharpente):
  { readonly ok:false; readonly motif:RefusCharpente } | { readonly ok:true; readonly modele:Modele; readonly occurrence:Id } {
  const r = calculerCharpente(m,id,p);
  if (!r.ok) return r;
  let modele = m;
  const ids: Id[] = [];
  try {
    for (const e of r.axes) {
      const [a,b] = pointAxeCharpente(e);
      const l=e.section.largeur.value/2,h=e.section.hauteur.value/2;
      const sec:SectionProfil = {exterieur:[{y:-l,z:-h},{y:l,z:-h},{y:l,z:h},{y:-l,z:h}],trous:[]};
      const pose = poserPiece(modele,{a,b},sec,PLACEMENT_DEFAUT,{designation:noms[e.role]+" "+e.repere,source:{genre:"saisie"}});
      modele = pose.modele; ids.push(pose.occurrence);
    }
    const g = grouper(modele,ids,{ nom:"Charpente",description:`Toiture ${r.toiture.id} · ${p.provenance.trim()} · Sections saisies · Fermes, pannes intermédiaires et liteaux : non évalués.` });
    const niveau = m.racine.occurrences[r.toiture.occurrence]?.niveau;
    modele = niveau ? rattacherOccurrencesNiveau(g.modele,[g.occurrence],niveau).modele : g.modele;
    if (!toitureIntacte(modele,r.toiture)) return {ok:false,motif:"alteree"};
    return {ok:true,modele,occurrence:g.occurrence};
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return {ok:false,motif:"geometrie"};
  }
}

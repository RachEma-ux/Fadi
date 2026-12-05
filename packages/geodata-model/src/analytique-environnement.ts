/** Contrats numériques purs; ni moteur graphique ni accès fournisseur. */
export interface ReferenceResultat { datasetId: string; versionId: string; artifactId: string; rightsDecisionIds: readonly string[] }
export interface ResultatAnalytique { id: string; revision: string; unit: string; nature: 'observed'|'official'|'estimated'|'modelled'|'scenario'|'derived'; value: number|null; inputs: readonly ReferenceResultat[]; methodologyRef: string; qualityReportId: string }
export function verifierPreuveAnalytique(r: ResultatAnalytique): boolean {
  return !!(r.id.trim() && r.revision.trim() && r.unit.trim() && r.methodologyRef.trim() && r.qualityReportId.trim() && r.inputs.length && r.inputs.every(x=>x.datasetId.trim() && x.versionId.trim() && x.artifactId.trim() && x.rightsDecisionIds.length && x.rightsDecisionIds.every(id=>id.trim())) && (r.value === null || Number.isFinite(r.value)));
}
export interface ChampRegulier { width: number; height: number; x0: number; y0: number; dx: number; dy: number; values: readonly (number|null)[]; mask?: readonly boolean[] }
/** Interpolation bilinéaire stricte : aucune extrapolation, aucune substitution de NoData par zéro. */
export function echantillonnerChamp(g: ChampRegulier, x: number, y: number): number|null {
  if (![g.x0,g.y0,g.dx,g.dy,x,y].every(Number.isFinite) || g.dx <= 0 || g.dy <= 0 || !Number.isSafeInteger(g.width) || !Number.isSafeInteger(g.height) || g.width < 2 || g.height < 2 || !Number.isSafeInteger(g.width*g.height) || g.values.length !== g.width*g.height || (g.mask && g.mask.length !== g.values.length)) return null;
  const a=(x-g.x0)/g.dx,b=(y-g.y0)/g.dy;
  if (a<0 || b<0 || a>g.width-1 || b>g.height-1) return null;
  const i=Math.min(Math.floor(a),g.width-2),j=Math.min(Math.floor(b),g.height-2),u=a-i,v=b-j;
  const ids=[j*g.width+i,j*g.width+i+1,(j+1)*g.width+i,(j+1)*g.width+i+1];
  const w=[(1-u)*(1-v),u*(1-v),(1-u)*v,u*v]; let total=0;
  for(let k=0;k<4;k++){if(w[k]===0)continue;const ix=ids[k]!,z=g.values[ix];if(z===null||z===undefined||!Number.isFinite(z)||(g.mask && g.mask[ix]!==true))return null;total+=z*w[k]!;}
  return Number.isFinite(total)?total:null;
}
export interface ChampVectoriel { u: ChampRegulier; v: ChampRegulier; frame: 'east_north'; unit: 'm/s' }
export function echantillonnerVecteur(g: ChampVectoriel,x:number,y:number): {u:number;v:number;speed:number}|null {
  const a=g.u,b=g.v;
  if(g.frame!=='east_north'||g.unit!=='m/s'||a.width!==b.width||a.height!==b.height||a.x0!==b.x0||a.y0!==b.y0||a.dx!==b.dx||a.dy!==b.dy)return null;
  const u=echantillonnerChamp(a,x,y),v=echantillonnerChamp(b,x,y);if(u===null||v===null)return null;
  const speed=Math.hypot(u,v);return Number.isFinite(speed)?{u,v,speed}:null;
}

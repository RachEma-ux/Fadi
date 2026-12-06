/** Contrôle d'admission du pilote GeoData : le semis Atelier ne sait pas conserver un masque de lacunes. */
import { trianglesTerrain } from "./batiment-p2.js";
import type { ParamsTerrain } from "./modele.js";

type Triangle = readonly [number, number, number];
type Point = Readonly<ParamsTerrain["points"][number]>;
export const PLAFOND_SEMIS_GEODATA_ATELIER = 1000;
type Admission = { readonly ok: true; readonly semis: ParamsTerrain["points"] } |
  { readonly ok: false; readonly cause: "lacune" | "hors-pilote" | "entree" | "topologie" };
const cle = (t: Triangle): string => [...t].sort((a,b)=>a-b).join("/");

/**
 * À utiliser après la qualification des sources, axes et références verticales. Les indices sont ceux du semis
 * ordonné, en mètres, dans le repère local de l'Atelier. Aucune conversion de repère ni mutation. On accepte
 * uniquement un semis dont le terrain Atelier a exactement les facettes du témoin (orientations ignorées).
 * Un refus laisse le maillage de référence intact ; ne pas fabriquer un terrain paramétrique simplifié.
 */
export function admettreSemisGeoData(p: {
  readonly points: readonly Point[];
  readonly triangles: readonly Triangle[];
  readonly lacunes: number;
}): Admission {
  if (!Number.isSafeInteger(p.lacunes) || p.lacunes < 0) return { ok:false, cause:"entree" };
  if (p.lacunes > 0) return { ok:false, cause:"lacune" };
  const n=p.points.length;
  if (n>PLAFOND_SEMIS_GEODATA_ATELIER || p.triangles.length>2*n) return { ok:false, cause:"hors-pilote" };
  if (n<3 || !p.triangles.length) return { ok:false, cause:"entree" };
  const xy=new Set<string>();
  const semis: ParamsTerrain["points"]=[];
  for(const {x,y,z} of p.points) {
    if (![x,y,z].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7)) return { ok:false, cause:"entree" };
    const k=`${x}/${y}`;
    if(xy.has(k)) return { ok:false, cause:"entree" };
    xy.add(k);
    semis.push({x,y,z});
  }
  const attendu=new Set<string>();
  for(const t of p.triangles) {
    if (t.length!==3 || new Set(t).size!==3 || !t.every(i=>Number.isSafeInteger(i)&&i>=0&&i<n)) return { ok:false, cause:"entree" };
    const k=cle(t);
    if (attendu.has(k)) return { ok:false, cause:"entree" };
    attendu.add(k);
  }
  const obtenu=trianglesTerrain({points:semis});
  if(obtenu.length!==attendu.size||obtenu.some(t=>!attendu.delete(cle(t)))||attendu.size!==0) return { ok:false, cause:"topologie" };
  return {ok:true,semis};
}

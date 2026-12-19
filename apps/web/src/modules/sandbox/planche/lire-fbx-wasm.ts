import type { AxeHaut, LectureScene, MatiereLue, ObjetScene, OmisScene } from "@parcours/sandbox-planche-model";

export const LIMITE_FBX_OCTETS=32*1024*1024;
export const LIMITE_FBX_TRIANGLES=2_000_000;
const SANS_MATIERE=0xffffffff, MAX_GROUPES=8192;
export class ErreurLectureFbx extends Error {
  readonly raison:"trop-grand"|"illisible"|"axe"|"sans-maillage";
  get code() { return this.raison; }
  constructor(raison:ErreurLectureFbx["raison"]) { super(raison); this.raison=raison; }
}
type FbxExports = WebAssembly.Exports & {
  readonly memory: WebAssembly.Memory;
  readonly _initialize: () => void;
  readonly malloc:(n:number)=>number;
  readonly free:(p:number)=>void;
} & Record<"fadi_axe" | "fadi_extraire" | "fadi_fermer" | "fadi_maillage_id" | "fadi_matiere_couleur" | "fadi_matiere_id" | "fadi_matiere_nom" | "fadi_matiere_nom_taille" | "fadi_noeuds" | "fadi_nom" | "fadi_nom_taille" | "fadi_nombre_triangles" | "fadi_omis" | "fadi_ouvrir" | "fadi_pose" | "fadi_positions" | "fadi_sommets" | "fadi_triangles" | "fadi_unite",(...a:number[])=>number>;
const texte = new TextDecoder("utf-8");
const couleur = (vs: Float64Array) => "#" + [...vs].map(x=>Math.round(Math.max(0,Math.min(1,x))*255).toString(16).padStart(2,"0")).join("");

/** Sépare les poses anisotropes/cisaillées/réfléchies avant le regroupement rigide natif.
 * Un facteur d'échelle uniforme est commun à certains exporteurs (ex. la conversion cm/m de Blender). */
function poseIsotrope(m: readonly number[]):boolean {
  const v=(i:number)=>[m[i]!,m[i+4]!,m[i+8]!];
  const [a,b,c]=[v(0),v(1),v(2)] as [number[],number[],number[]];
  const l=[a,b,c].map(x=>Math.hypot(...x));
  const scale=l[0]!;
  if(!Number.isFinite(scale)||scale<1e-12||l.some(x=>!Number.isFinite(x)||Math.abs(x/scale-1)>1e-6))return false;
  const normal=(v:number[])=>v.map(x=>x/scale);
  const [x,y,z]=[normal(a),normal(b),normal(c)] as [number[],number[],number[]];
  const dot=(l:number[],r:number[])=>l.reduce((t,v,i)=>t+v*r[i]!,0);
  const det=x[0]!*(y[1]!*z[2]!-y[2]!*z[1]!) - x[1]!*(y[0]!*z[2]!-y[2]!*z[0]!) + x[2]!*(y[0]!*z[1]!-y[1]!*z[0]!);
  return det>0 && Math.max(Math.abs(dot(x,y)),Math.abs(dot(x,z)),Math.abs(dot(y,z)))<=1e-6;
}

/** Conversion du WASM sans I/O vers le contrat Fabricants. L'appelant fournit le module versionné de Fadi. */
export async function lireFbxWasm(module: WebAssembly.Module, octets: Uint8Array): Promise<LectureScene> {
  if (octets.byteLength> LIMITE_FBX_OCTETS) throw new ErreurLectureFbx("trop-grand");
  if (octets.byteLength===0) throw new ErreurLectureFbx("illisible");
  if (WebAssembly.Module.imports(module).length!==0) throw new ErreurLectureFbx("illisible");
  const instance=await WebAssembly.instantiate(module,{});
  const a=instance.exports as FbxExports;
  a._initialize();
  const point=a.malloc(octets.length);
  if(!point)throw new ErreurLectureFbx("trop-grand");
  const nom=(p:number,n:number,defaut:string)=>p&&n>0?texte.decode(new Uint8Array(a.memory.buffer,p,Math.min(256,n))).trim()||defaut:defaut;
  try {
    new Uint8Array(a.memory.buffer,point,octets.length).set(octets);
    const statut=a.fadi_ouvrir(point,octets.length);
    if(statut!==0)throw new ErreurLectureFbx(statut===-1?"trop-grand":"illisible");
    const axe=a.fadi_axe();
    if(axe===9)throw new ErreurLectureFbx("axe");
    const axeFichier:AxeHaut|null=axe===2?"y":axe===3?"z":null;
    const unite=a.fadi_unite();
    const matieres: Record<string,MatiereLue>={};
    const objets: ObjetScene[]=[];
    let totalTriangles=0;
    const dedup=new Map<string,{positions:number[];triangles:number[]}>();
    for(let i=0;i<a.fadi_noeuds();i++){
      const v=a.fadi_extraire(i);
      if(v<0)throw new ErreurLectureFbx(v===-1?"trop-grand":"illisible");
      if(v===0)continue;
      const n=a.fadi_nombre_triangles(), np=a.fadi_sommets();
      totalTriangles+=n;
      if(totalTriangles>LIMITE_FBX_TRIANGLES)throw new ErreurLectureFbx("trop-grand");
      const src=new Float64Array(a.memory.buffer,a.fadi_positions(),np*3);
      const srcTris=new Uint32Array(a.memory.buffer,a.fadi_triangles(),n*4);
      const pose=Array.from(new Float64Array(a.memory.buffer,a.fadi_pose(),16));
      const nomObjet=nom(a.fadi_nom(),a.fadi_nom_taille(),"Objet FBX");
      const maillage=a.fadi_maillage_id();
      type Triangles={positions:number[];triangles:number[];indices:Map<number,number>};
      const groupes=new Map<number,Triangles>();
      for(let j=0;j<n;j++){
        const k=srcTris[j*4+3]!;
        let g=groupes.get(k);
        if(!g){
          if(groupes.size+objets.length>=MAX_GROUPES)throw new ErreurLectureFbx("trop-grand");
          g={positions:[],triangles:[],indices:new Map()};groupes.set(k,g);
        }
        for(let d=0;d<3;d++){
          const ix=srcTris[4*j+d]!;
          let enGroupe=g.indices.get(ix);
          if(enGroupe===undefined){
            enGroupe=g.positions.length/3;
            g.indices.set(ix,enGroupe);
            g.positions.push(src[3*ix]!,src[3*ix+1]!,src[3*ix+2]!);
          }
          g.triangles.push(enGroupe);
        }
      }
      for(const [k,g] of groupes){
        const cle=`fbx-maillage-${maillage}-partie-${k}`;
        const stable=dedup.get(cle)??{positions:g.positions,triangles:g.triangles};
        dedup.set(cle,stable);
        let materiau:string|undefined;
        if(k!==SANS_MATIERE){
          const p=a.fadi_matiere_couleur(k);
          if(p){
            materiau=`fbx-matiere-${a.fadi_matiere_id(k)}`;
            matieres[materiau]??={
              nom:nom(a.fadi_matiere_nom(k),a.fadi_matiere_nom_taille(k),"Matière FBX"),
              couleur:couleur(new Float64Array(a.memory.buffer,p,3)),
            };
          }
        }
        objets.push({nom:nomObjet,cle:poseIsotrope(pose)?cle:`${cle}-groupe-${i}`,pose,...stable,...(materiau?{matiere:materiau}:{})});
      }
    }
    if(!objets.length)throw new ErreurLectureFbx("sans-maillage");
    const flags=a.fadi_omis(), omis:OmisScene[]=[];
    if(flags&1)omis.push("textures");
    if(flags&2)omis.push("animations");
    if(flags&4)omis.push("maillages-animes");
    if(flags&8)omis.push("geometries-non-maillees");
    if(flags&16)omis.push("primitives-non-triangulees");
    if(flags&32)omis.push("polygones-trous");
    return {format:"fbx",objets,matieres,uniteFichier:unite>0?unite:null,axeFichier,omis};
  } finally { a.fadi_fermer();a.free(point); }
}

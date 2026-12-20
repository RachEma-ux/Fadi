import { expect, it } from "vitest";
import { calculerPatron, type FacePatron } from "./deplier-patron.js";
import { trianglesSeRecouvrent } from "./deplier-recouvrement.js";

const s = ["000", "100", "110", "010", "001", "101", "111", "011"].map(id => ({
  id, point: { x: Number(id[0]), y: Number(id[1]), z: Number(id[2]) },
}));
const f = (id: string, b: readonly number[]): FacePatron => ({ id, boucles: [b.map(i => s[i]!)] });
const boite = [f("bas",[0,3,2,1]),f("haut",[4,5,6,7]),f("sud",[0,1,5,4]),f("nord",[3,7,6,2]),f("est",[1,2,6,5]),f("ouest",[0,4,7,3])];
it("déplie six faces métriques sans recouvrement et compte chaque pli une fois", () => {
  const r=calculerPatron(boite,"haut",0.04);
  if(!r.ok)throw Error(r.raison);
  const facePosees=r.ilots.flatMap(i=>i.faces);
  expect(facePosees.map(f=>f.id).sort()).toEqual(boite.map(f=>f.id).sort());
  expect(r.ilots.reduce((s,i)=>s+i.plis.length,0)).toBe(6-r.ilots.length);
  for(let i=0;i<facePosees.length;i++){
    const face=facePosees[i]!;
    expect(face.boucles[0]).toHaveLength(4);
    const b=face.boucles[0]!;
    for(const [j,a] of b.entries()){const q=b[(j+1)%b.length]!;expect(Math.hypot(q.x-a.x,q.y-a.y)).toBeCloseTo(1,10);}
    for(const autre of facePosees.slice(i+1))expect(face.triangles.some(a=>autre.triangles.some(b=>trianglesSeRecouvrent(a,b)))).toBe(false);
  }
  expect(r.ilots[0]?.faces[0]?.id).toBe("haut");
});
it("refuse une face dégénérée, une sélection absente et une arête à trois faces",()=>{
  expect(calculerPatron(boite,"absente",.02)).toEqual({ok:false,raison:"selection"});
  expect(calculerPatron([f("mal",[0,0,1])],"mal",.02)).toEqual({ok:false,raison:"degeneree"});
  expect(calculerPatron([...boite,f("troisieme",[0,1,7])],"haut",.02)).toEqual({ok:false,raison:"non-manifold"});
});

it("scinde un éventail de sept facettes reliées dont la somme angulaire dépasse 360°", () => {
  const pivot={id:"apex",point:{x:0,y:0,z:0}};
  const c=Math.cos(Math.PI/4), h=Math.sqrt((c-.5)/(c+1)), r=Math.sqrt(1-h*h);
  const rayons=Array.from({length:8},(_,i)=>({id:`r${i}`,point:{x:r*Math.cos(i*Math.PI/4),y:r*Math.sin(i*Math.PI/4),z:i%2?-h:h}}));
  const facettes=rayons.slice(0,-1).map((a,i)=>({id:`facette-${i}`,boucles:[[pivot,a,rayons[i+1]!]]}));
  const res=calculerPatron(facettes,"facette-0",0.025);
  if(!res.ok)throw Error(res.raison);
  expect(res.ilots.map(i=>i.faces.length)).toEqual([6,1]);
  expect(res.ilots.reduce((n,i)=>n+i.plis.length,0)).toBe(5);
  const toutes=res.ilots.flatMap(i=>i.faces.flatMap(f=>f.triangles));
  for(let i=0;i<toutes.length;i++)for(const b of toutes.slice(i+1))expect(trianglesSeRecouvrent(toutes[i]!,b)).toBe(false);
  const coupe=res.paires.find(p=>!p.reunie)!;
  expect(calculerPatron(facettes,"facette-0",.025,new Set([...res.liaisons,coupe.cle]))).toEqual({ok:false,raison:"recouvrement"});
  expect(res.ilots.map(i=>i.faces.length)).toEqual([6,1]);
});

it("sépare une paire puis la réunit sans renuméroter les autres, en gardant les plis choisis",()=>{
  const initial=calculerPatron(boite,"haut",.04);
  if(!initial.ok)throw Error(initial.raison);
  const cle=initial.liaisons[0]!;
  const coupes=new Set(initial.liaisons);
  coupes.delete(cle);
  const separe=calculerPatron(boite,"haut",.04,coupes);
  if(!separe.ok)throw Error(separe.raison);
  expect(separe.ilots).toHaveLength(initial.ilots.length+1);
  expect(separe.paires.map(x=>[x.cle,x.numero])).toEqual(initial.paires.map(x=>[x.cle,x.numero]));
  expect(separe.paires.find(x=>x.cle===cle)?.reunie).toBe(false);
  coupes.add(cle);
  expect(calculerPatron(boite,"haut",.04,coupes)).toEqual(initial);
  expect(calculerPatron(boite,"haut",.04,new Set(initial.paires.map(x=>x.cle)))).toMatchObject({ok:false});
  expect(calculerPatron(boite,"haut",.04,new Set(["inconnue"]))).toEqual({ok:false,raison:"liaison"});
});

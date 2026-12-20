import { expect, it } from "vitest";
import { calculerPatron, type FacePatron } from "./deplier-patron.js";
import { calculerLanguettes } from "./deplier-languettes.js";

const a={id:"a",point:{x:0,y:0,z:0}}, b={id:"b",point:{x:1,y:0,z:0}};
const facettes:FacePatron[]=[
  {id:"sol",boucles:[[a,b,{id:"s1",point:{x:1,y:1,z:0}},{id:"s2",point:{x:0,y:1,z:0}}]]},
  {id:"mur",boucles:[[b,a,{id:"m1",point:{x:0,y:0,z:1}},{id:"m2",point:{x:1,y:0,z:1}}]]},
];
it("garde une paire stable et mesure la languette dans le même repère que son pli",()=>{
  const p=calculerPatron(facettes,"sol",.02,new Set());
  if(!p.ok)throw Error(p.raison);
  const {cle}=p.paires[0]!, base={paire:cle,face:"sol",largeur:.03};
  for(const forme of ["triangle","trapeze"] as const){
    const r=calculerLanguettes(p,[{...base,forme}]);
    if(!r.ok)throw Error(r.raison);
    const l=r.languettes[0]!,[a,b]=l.base;
    expect(l.contour).toHaveLength(forme==="triangle"?3:4);
    for(const q of l.contour.slice(2)){
      expect(Math.abs((q.x-a.x)*(b.y-a.y)-(q.y-a.y)*(b.x-a.x))/Math.hypot(b.x-a.x,b.y-a.y)).toBeCloseTo(.03,10);
    }
  }
  expect(calculerLanguettes(p,[{...base,forme:"triangle"},{...base,face:"mur",forme:"trapeze"}])).toEqual({ok:false,raison:"languette",paire:cle});
  expect(calculerLanguettes(p,[{...base,largeur:NaN,forme:"triangle"}])).toEqual({ok:false,raison:"languette",paire:cle});
  const reuni=calculerPatron(facettes,"sol",.02);
  if(!reuni.ok)throw Error(reuni.raison);
  expect(calculerLanguettes(reuni,[{...base,forme:"triangle"}])).toEqual({ok:false,raison:"languette",paire:cle});
});
it("refuse une languette qui mord l’îlot voisin (dimensions natives) et garde le patron",()=>{
  const p=calculerPatron(facettes,"sol",.02,new Set());
  if(!p.ok)throw Error(p.raison);
  const paire=p.paires[0]!;
  const sol=p.ilots[0]!;
  // Position synthétique d’un petit morceau de l’îlot voisin dans l’extension de la languette de sol.
  const avant=JSON.stringify(p);
  const obstacle=[[{x:.45,y:-.08},{x:.58,y:-.08},{x:.49,y:-.03}]] as const;
  const voisin={...sol.faces[0]!,id:"obstacle",triangles:obstacle};
  const avec={...p,ilots:[...p.ilots,{faces:[voisin],plis:[]}]};
  expect(calculerLanguettes(avec,[{paire:paire.cle,face:"sol",largeur:.15,forme:"trapeze"}])).toEqual({ok:false,raison:"recouvrement-languette",paire:paire.cle});
  expect(JSON.stringify(p)).toBe(avant);
});

import { expect, it } from "vitest";
import { modeleVide, creerGroupeDepuisFaces } from "./geometrie-libre.js";
import { dxfGabarit, svgGabarit, contoursEnMillimetres, estGabarit, plisGabarit } from "./fabrication.js";
import { apercuDepliage, appliquerActionPatronNatif, cibleDepliage, lireEtatPatronNatif, poserPatronDepliage, relireApercuPatron } from "./deplier-native.js";
const p=(x:number,y:number,z=0)=>({x,y,z});

it("pose un groupe indépendant, soude le pli et garde le bord de coupe à l’échelle",()=>{
  const origine=creerGroupeDepuisFaces(modeleVide(),[
    [[p(0,0),p(1,0),p(1,1),p(0,1)],[p(.25,.25),p(.25,.5),p(.5,.5),p(.5,.25)]],
    [[p(1,0),p(1,0,1),p(1,1,1),p(1,1)]],
  ],{nom:"Équerre"});
  const c=cibleDepliage(origine.modele,[origine.occurrence]);
  if(!c.ok)throw Error(c.raison);
  const a=apercuDepliage(c.cible,c.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  expect(a.apercu.ilots).toBe(1);
  expect(a.apercu.plis).toHaveLength(1);
  const r=poserPatronDepliage(origine.modele,a.apercu,"Patron")!;
  expect(r).not.toBeNull();
  expect(r.modele.racine.occurrences[origine.occurrence]).toBe(origine.modele.racine.occurrences[origine.occurrence]);
  expect(r.modele.definitions[origine.definition]).toBe(origine.modele.definitions[origine.definition]);
  expect(estGabarit(r.modele,r.definition)).toBe(true);
  expect(plisGabarit(r.modele,r.definition)).toHaveLength(1);
  const g=contoursEnMillimetres(r.modele,r.definition,[r.occurrence]);
  expect(g.contours.map(c=>c.classe).sort()).toEqual(["exterieure","interieure"]);
  expect(g.plis).toHaveLength(1);
  expect(g.fentes).toEqual([]);
  expect([g.largeur,g.hauteur].sort((a,b)=>a-b)).toEqual([1000,2000]);
  const svg=svgGabarit(r.modele,r.definition,{},[r.occurrence]);
  expect(svg).toContain('id="pli" data-classe="pli"');
  expect(svg.match(/data-classe="pli"[\s\S]*?<\/g>/)?.[0]).not.toContain(" Z");
  expect(svg).toContain('data-classe="interieure"');
  const dxf=dxfGabarit(r.modele,r.definition,[r.occurrence]);
  expect(dxf).toContain("PLI");
  expect(dxf.split("\n0\n").filter(e=>e.startsWith("LINE\n")&&e.includes("\n8\nPLI\n"))).toHaveLength(1);
  expect(()=>svgGabarit(r.modele,r.definition,{defonceuse:true})).toThrow(/pli-defonceuse/);
});

it("pose le vrai témoin de recette à deux îlots et en exporte cinq plis",()=>{
  const c=Math.cos(Math.PI/4), h=Math.sqrt((c-.5)/(c+1)), r=Math.sqrt(1-h*h);
  const rayons=Array.from({length:8},(_,i)=>p(r*Math.cos(i*Math.PI/4),r*Math.sin(i*Math.PI/4),i%2?-h:h));
  const m=creerGroupeDepuisFaces(modeleVide(),rayons.slice(0,-1).map((a,i)=>[[p(0,0),a,rayons[i+1]!]]),{nom:"Éventail"});
  const c0=cibleDepliage(m.modele,[m.occurrence]);
  if(!c0.ok)throw Error(c0.raison);
  const a=apercuDepliage(c0.cible,c0.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  expect(a.apercu.ilots).toBe(2);
  const g=poserPatronDepliage(m.modele,a.apercu,"Patron")!;
  expect(g).not.toBeNull();
  const e=contoursEnMillimetres(g.modele,g.definition);
  expect(e.contours.filter(c=>c.classe==="exterieure")).toHaveLength(2);
  expect(e.plis).toHaveLength(5);
  expect(svgGabarit(g.modele,g.definition)).toContain("stroke-dasharray");
});

it("réédite le patron placé et rouvert, avec pli de languette et deux repères hors coupe",()=>{
  const origine=creerGroupeDepuisFaces(modeleVide(),[
    [[p(0,0),p(1,0),p(1,1),p(0,1)]],
    [[p(1,0),p(1,0,1),p(1,1,1),p(1,1)]],
  ],{nom:"Équerre"});
  const c=cibleDepliage(origine.modele,[origine.occurrence]);
  if(!c.ok)throw Error(c.raison);
  const a=apercuDepliage(c.cible,c.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  const g=poserPatronDepliage(origine.modele,a.apercu,"Patron")!;
  const source=JSON.stringify(origine.modele.definitions[origine.definition]);
  const recharge=JSON.parse(JSON.stringify(g.modele)) as typeof g.modele;
  const etat=lireEtatPatronNatif(recharge,g.definition);
  expect(etat).toEqual(a.apercu.etat);
  const cle=a.apercu.paires[0]!.cle;
  const separe=appliquerActionPatronNatif(recharge,g.occurrence,{type:"separer",paire:cle});
  if(!separe.ok)throw Error(separe.raison);
  expect(relireApercuPatron(separe.modele,g.definition)?.ilots).toBe(2);
  expect(contoursEnMillimetres(separe.modele,g.definition).reperes?.map(x=>x.numero)).toEqual([1,1]);
  const r=appliquerActionPatronNatif(separe.modele,g.occurrence,{type:"languette",paire:cle,
    reglage:{forme:"triangle",largeur:.01,face:a.apercu.paires[0]!.bords[0].face}});
  if(!r.ok)throw Error(r.raison);
  expect(JSON.stringify(r.modele.definitions[origine.definition])).toBe(source);
  expect(r.modele.racine.occurrences[g.occurrence]?.definition).toBe(g.definition);
  const x=contoursEnMillimetres(r.modele,g.definition);
  expect(x.plis).toHaveLength(1);
  expect(x.fentes).toEqual([]);
  expect(x.contours).toHaveLength(2);
  expect(x.reperes?.map(x=>x.numero)).toEqual([1,1]);
  expect(svgGabarit(r.modele,g.definition).match(/<text[^>]+>1<\/text>/g)).toHaveLength(2);
  const dxf = dxfGabarit(r.modele,g.definition).split("\n");
  const paires = dxf.flatMap((v,i)=>i%2===0?[[v,dxf[i+1]]]:[]);
  expect(paires.filter(([code,valeur])=>code==="8"&&valeur==="REPERE_COLLAGE")).toHaveLength(2);
  const reuni=appliquerActionPatronNatif(r.modele,g.occurrence,{type:"reunir",paire:cle});
  if(!reuni.ok)throw Error(reuni.raison);
  expect(contoursEnMillimetres(reuni.modele,g.definition).reperes).toBeUndefined();
  expect(relireApercuPatron(reuni.modele,g.definition)?.languettes).toEqual([]);
  expect(lireEtatPatronNatif(r.modele,g.definition)?.languettes).toHaveLength(1);

  const d=r.modele.definitions[g.definition]!;
  const sommet=Object.values(d.contenu.sommets)[0]!;
  const edite=JSON.parse(JSON.stringify(r.modele)) as typeof r.modele;
  (edite.definitions[g.definition]!.contenu.sommets[sommet.id]!.position as {x:number}).x+=.005;
  expect(appliquerActionPatronNatif(edite,g.occurrence,{type:"reunir",paire:cle})).toEqual({ok:false,raison:"patron-modifie"});
  const deja=appliquerActionPatronNatif(separe.modele,g.occurrence,{type:"separer",paire:cle});
  expect(deja.ok&&deja.modele).toBe(separe.modele);
});

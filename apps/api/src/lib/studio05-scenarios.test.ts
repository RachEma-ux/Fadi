import { describe, expect, it } from "vitest";
import { lireSourceScenario, segmentsScenario } from "./studio05-scenarios.js";

const s = {racine:{sommets:{a:{id:"a",position:{x:1,y:2,z:3}},b:{id:"b",position:{x:2,y:5,z:8}}},
  aretes:{e:{id:"e",a:"a",b:"b",masquee:true}}}};
const d = {schemaVersion:"studio-document/1",units:"m",frame:"local-2d",objects:[{id:"l",type:"line",
  start:{x:-1,y:0},end:{x:2,y:4},layerId:"masque"}]};
describe("segment de scénario figé",()=>{
  it("conserve les coordonnées et le repère de chaque producteur",()=>{
    expect(segmentsScenario("00",s)).toEqual([{id:"e",repere:"local-3d",unite:"m",debut:{x:1,y:2,z:3},fin:{x:2,y:5,z:8}}]);
    expect(segmentsScenario("01",d)[0]).toEqual({id:"l",repere:"local-2d",unite:"m",debut:{x:-1,y:0},fin:{x:2,y:4}});
  });
  it("conserve la source et ignore le changement de caméra et de visibilité",()=>{
    const origine = structuredClone(s);
    expect(segmentsScenario("00",{...s,camera:{zoom:50},couleur:"red"})).toEqual(segmentsScenario("00",s));
    expect(s).toEqual(origine);
  });
  it("refuse une conversion implicite et les coordonnées non finies",()=>{
    expect(segmentsScenario("01",{...d,units:"ft"})).toEqual([]);
    expect(segmentsScenario("01",{...d,frame:"WGS84"})).toEqual([]);
    expect(segmentsScenario("01",{...d,objects:[{...d.objects[0],end:{x:Infinity,y:0}}]})).toEqual([]);
  });
  it("écarte un segment de longueur nulle",()=>{
    expect(segmentsScenario("01",{...d,objects:[{...d.objects[0],end:d.objects[0]!.start}]})).toEqual([]);
    const b = {id:"b",position:s.racine.sommets.a.position};
    expect(segmentsScenario("00",{racine:{...s.racine,sommets:{...s.racine.sommets,b}}})).toEqual([]);
  });
  it("écarte une arête orpheline et une géométrie non prise en charge",()=>{
    expect(segmentsScenario("00",{racine:{...s.racine,sommets:{}}})).toEqual([]);
    expect(segmentsScenario("01",{...d,objects:[{id:"face",type:"mesh"}]})).toEqual([]);
  });
  it("dit ce qui est écarté et pourquoi, dans un ordre stable, avec cinq noms au plus et jamais un identifiant",()=>{
    const [l] = d.objects;
    const plats = ["p1","p2","p3","p4","p5","p6"].map(id=>({...l,id,nom:`Trait ${id}`,end:l!.start}));
    expect(lireSourceScenario("01",{...d,objects:[{id:"f",type:"mesh",nom:"Façade"},l,...plats,{id:"n",type:"line"},null]})).toEqual({
      lisible:true, segments:[expect.objectContaining({id:"l"})], ecarts:[
        {motif:"longueur_nulle",nombre:6,exemples:["Trait p1","Trait p2","Trait p3","Trait p4","Trait p5"]},
        {motif:"type_non_pris_en_charge",nombre:2,exemples:["Façade"]},
        {motif:"geometrie_invalide",nombre:1,exemples:[]},
      ]});
    expect(lireSourceScenario("00",{racine:{...s.racine,sommets:{}}}).ecarts).toEqual([{motif:"sommet_absent",nombre:1,exemples:[]}]);
  });
  it.each(["01","00"] as const)("50 000 objets écartés : le travail croît avec leur nombre, pas avec son carré (%s)",producteur=>{
    const n = 50_000;
    const document = producteur==="01" ? {...d,objects:Array.from({length:n},(_,i)=>({id:`o${i}`,type:"circle",nom:`Objet ${i}`}))}
      : {racine:{aretes:Object.fromEntries(Array.from({length:n},(_,i)=>[`e${i}`,{id:`e${i}`,a:"a",b:"b"}])),sommets:{}}};
    // Éléments de tableau parcourus ou recopiés ; au-delà du seuil, l'essai s'arrête au lieu de durer.
    let lus = 0;
    const compter = (k:number)=>{ lus += k; if(lus>20*n) throw new Error(`${lus} éléments lus pour ${n} objets`); };
    const {[Symbol.iterator]:parcourir,concat,slice} = Array.prototype;
    let ecarts;
    try {
      Array.prototype[Symbol.iterator] = function(this:unknown[]) { compter(this.length); return parcourir.call(this); } as typeof parcourir;
      Array.prototype.concat = function(this:unknown[],...a:unknown[]) { compter(this.length); return concat.apply(this,a); };
      Array.prototype.slice = function(this:unknown[],...a:[]) { compter(this.length); return slice.apply(this,a); };
      ({ecarts} = lireSourceScenario(producteur,document));
    } finally { Object.assign(Array.prototype,{[Symbol.iterator]:parcourir,concat,slice}); }
    expect(ecarts).toEqual([producteur==="01" ? {motif:"type_non_pris_en_charge",nombre:n,exemples:[0,1,2,3,4].map(i=>`Objet ${i}`)} : {motif:"sommet_absent",nombre:n,exemples:[]}]);
  });
  it("distingue une source vide d'une source illisible",()=>{
    expect(lireSourceScenario("01",{...d,objects:[]})).toEqual({lisible:true,segments:[],ecarts:[]});
    expect(lireSourceScenario("01",{...d,units:"ft"})).toEqual({lisible:false,segments:[],ecarts:[]});
  });
});

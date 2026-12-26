import { describe, expect, it } from "vitest";
import { projectionAxes } from "./axes-terrain.js";
import { axesSurTerrain, contexteSiteDe, empriseAutour, poserContexteSite, type ContexteLu } from "./contexte-site.js";
import { modeleVide } from "./geometrie-libre.js";
import { altitudeTerrainSite, depuisDessin, poserTerrainSite, versDessin } from "./terrain-site.js";

// Relief synthétique à deux pans, faîte à x=0.
const p = (x:number,y:number) => ({x,y,z:5-Math.abs(x)});
const gauche = [p(-5,-5),p(0,-5),p(0,5)] as const;
const droite = [p(0,5),p(0,-5),p(5,-5)] as const;
const zone = [-5,-5,5,5] as const;
const e = {latitude:32,longitude:-6,nord:45};
const lu: ContexteLu = { coucheId:"test", versionId:"v", titre:null, source:null, licence:null, libelle:null, attribution:null,
  emprise:empriseAutour(e,10)!, objets:[-3,6].map(y=>({code:String(y),nom:null,proprietes:{highway:"road"},
    geometrie:{type:"LineString",coordinates:[depuisDessin(e,-8,y),depuisDessin(e,8,y)]}})) };
const terrainSansRepere = { produit:"MNT" as const, largeur:10, profondeur:10, pas:5, zero:0, referenceVerticale:"test", sources:[{versionId:"essai"}], points:4, lacunes:0, triangles:2, charge:"2026-12-25T00:00:00Z" };
const info = {...terrainSansRepere,repere:e};
const faces = [[[...gauche]],[[...droite]]];
const sol = poserTerrainSite(modeleVide(),faces,info,"test");

describe("PL2-074",()=>{
  it("coupe au faîte et ne relie pas les lacunes",()=>{
    const r = projectionAxes([gauche,droite],zone,[]);
    r.projeter([p(-9,1),p(9,1)]);
    expect(r.segments).toHaveLength(2);
    expect(r.segments[0]![1].z).toBeCloseTo(5);
    expect(r.segments[1]![1].z).toBeCloseTo(3);
    expect(r.lacunes).toHaveLength(2);
    const trou = projectionAxes([[p(-5,-5),p(-1,-5),p(-1,5)],[p(1,5),p(1,-5),p(5,-5)]],[-2,-2,2,2],[]);
    trou.projeter([p(-4,0),p(4,0)]);
    expect(trou.lacunes).toEqual([[{x:-1,y:0,z:0},{x:1,y:0,z:0}]]);
  });
  it("ne double pas une arête commune",()=>{
    const r = projectionAxes([gauche,droite],zone,[]);
    r.projeter([p(0,-5),p(0,5)]);
    expect(r.segments).toHaveLength(1);
    expect(r.lacunes).toHaveLength(0);
  });
  it("exclut un axe dans l’enveloppe WGS84 mais hors du carré tourné même si le terrain le couvre",()=>{
    const axe = { ...lu, emprise:empriseAutour(e,6)!, objets:[{code:"hors",nom:null,proprietes:{highway:"road"},
      geometrie:{type:"LineString",coordinates:[depuisDessin(e,-0.3,-3.5),depuisDessin(e,0.3,-3.5)]}}] };
    expect(axesSurTerrain(sol.modele,e,axe,6,[-3,-3,3,3])?.segments).toHaveLength(0);
    expect(axesSurTerrain(sol.modele,e,axe,10,zone)?.axes).toBe(1);
  });
  it("refuse une zone inversée, un terrain absent ou un sursol",()=>{
    expect(axesSurTerrain(sol.modele,e,lu,10,[1,0,0,1])).toBeNull();
    expect(axesSurTerrain(modeleVide(),e,lu,10,zone)).toBeNull();
    const mns = poserTerrainSite(modeleVide(),faces,{...info,produit:"MNS"},"test");
    expect(axesSurTerrain(mns.modele,e,lu,10,zone)).toBeNull();
  });
  it("découpe en local malgré le nord tourné, remplace seulement le contexte et conserve la provenance",()=>{
    const r = axesSurTerrain(sol.modele,e,lu,10,[-2,-4,2,4])!;
    expect(r.axes).toBe(1);
    expect(r.segments[0]![0].x).toBeCloseTo(-2);
    expect(r.segments.at(-1)![1].x).toBeCloseTo(2);
    const pose = (m:typeof sol.modele) => poserContexteSite(m,e,lu,10,"test",null,null,zone);
    const a = pose(sol.modele);
    if (!a.ok) throw Error("pose");
    const b = pose(a.modele);
    if (!b.ok) throw Error("reprise");
    expect(b.remplace).toBe(true);
    expect(b.modele.racine.occurrences[sol.occurrence]).toEqual(sol.modele.racine.occurrences[sol.occurrence]);
    expect(Object.keys(b.modele.racine.occurrences)).toHaveLength(2);
    expect(contexteSiteDe(a.modele)?.occurrence).toBe(a.occurrence);
    const modifie = poserTerrainSite(b.modele,faces,{...info,charge:"autre"},"autre");
    expect(contexteSiteDe(modifie.modele)?.info.relief).toMatchObject({repere:e,occurrence:sol.occurrence,charge:info.charge,versions:["essai"]});
  });
});

describe("PL2-074 · contre-revue",()=>{
  const pt = (x:number,y:number,z=0)=>({x,y,z});
  it("donne la priorité au levé même si le public commence avant ou si l’index le visite en premier",()=>{
    const leve = [pt(-1,0,10),pt(1,0,10),pt(0,1,10)] as const;
    const fond = [pt(-2,0),pt(2,0),pt(0,-1)] as const;
    for (const debut of [-2,-1]) {
      const r = projectionAxes([leve,fond,...Array(15).fill([pt(3,0),pt(4,0),pt(3,1)])],zone,[]);
      r.projeter([pt(debut,0),pt(2,0)]);
      expect(r.segments.map(([a,b])=>[a.x,b.x,a.z,b.z])).toEqual([
        ...(debut===-2?[[-2,-1,0,0]]:[]),[-1,1,10,10],[1,2,0,0]]);
    }
  });
  it("refuse un repère absent ou différent avec motif",()=>{
    for (const repere of [undefined,{...e,nord:0},{...e,latitude:33},{...e,longitude:0}]) {
      const m = poserTerrainSite(modeleVide(),faces,repere ? {...info,repere} : terrainSansRepere,"test").modele;
      expect(poserContexteSite(m,e,lu,10,"test",null,null,zone)).toEqual({ok:false,erreur:"repere"});
      expect(axesSurTerrain(m,e,lu,10,zone)).toBeNull();
    }
  });
  it("atteint la voie à 55–60 m du jeu décentré et refuse la borne opposée hors jeu",()=>{
    const ref = {...e,nord:0};
    const m = poserTerrainSite(modeleVide(),[[[pt(40,-20),pt(75,-20),pt(60,20)]]],{...info,repere:ref},"test").modele;
    const jeu:ContexteLu = {...lu,emprise:[...depuisDessin(ref,-25,-50),...depuisDessin(ref,75,50)],
      objets:[{...lu.objets[0]!,geometrie:{type:"LineString",coordinates:[depuisDessin(ref,55,0),depuisDessin(ref,60,0)]}}]};
    expect(axesSurTerrain(m,ref,jeu,100,[54,-1,61,1],"declare")?.axes).toBe(1);
    expect(axesSurTerrain(m,ref,jeu,100,[-40,-1,0,1],"declare")).toBeNull();
  });
  it("ne remplace pas le contexte pour une bande de 0,5 µm sur terrain plat",()=>{
    const m = poserTerrainSite(modeleVide(),[[[pt(-5,-5),pt(5,-5),pt(0,5)]]],info,"test").modele;
    const a = poserContexteSite(m,e,lu,10,"avant");
    if(!a.ok) throw Error("pose initiale");
    const bande = [0,-4,0.0000005,-2] as const;
    expect(axesSurTerrain(a.modele,e,lu,10,bande)?.axes).toBe(0);
    expect(poserContexteSite(a.modele,e,lu,10,"après",null,null,bande)).toEqual({ok:false,erreur:"vide"});
    expect(contexteSiteDe(a.modele)?.occurrence).toBe(a.occurrence);
  });
});

it("PL2-074 · après aller-retour WGS84, le bord suit le levé comme la lecture native",()=>{
  const pt = (x:number,y:number,z:number)=>({x,y,z});
  const leve = [pt(-1,0,10),pt(1,0,10),pt(0,1,10)];
  const fond = [pt(-2,0,0),pt(2,0,0),pt(0,-1,0)];
  // Deux feuilles distinctes de l’index, séparées par le bord y=0.
  const autres = Array.from({length:12},(_,i)=>{
    const y = i<6 ? -8-i : 8+i;
    return [[pt(-1,y,0),pt(1,y,0),pt(0,y+1,0)]];
  });
  const m = poserTerrainSite(modeleVide(),[[leve],[fond],...autres],{...info,trianglesLeve:1},"test").modele;
  const coordinates = [-0.8,-0.7].map(x=>depuisDessin(e,x,0));
  const natif = coordinates.map(c=>{
    const {x,y} = versDessin(e,...c);
    expect(y).toBeLessThan(0);
    return altitudeTerrainSite(m,x,y)?.z;
  });
  for (const z of natif) expect(z).toBeCloseTo(10,9);
  const voie = {...lu,objets:[{...lu.objets[0]!,geometrie:{type:"LineString",coordinates}}]};
  const r = axesSurTerrain(m,e,voie,10,zone)!;
  expect(r.segments).toHaveLength(1);
  r.segments[0]!.forEach((p,i)=>expect(p.z).toBeCloseTo(natif[i]!,9));
});

it("PL2-074 · le recadrage WGS84 donne la même altitude que la portion seule et le lecteur",()=>{
  const pt = (x:number,y:number,z:number)=>({x,y,z});
  const leve = [pt(-1,0,10),pt(1,0,10),pt(0,1,10)] as const;
  const fond = [pt(-2,0,0),pt(2,0,0),pt(0,-1,0)] as const;
  const m = poserTerrainSite(modeleVide(),[[[...leve]],[[...fond]]],{...info,trianglesLeve:1},"test").modele;
  const coordinates = [depuisDessin(e,-0.8,-2e-9),depuisDessin(e,0.8,2e-9)] as const;
  const a = versDessin(e,...coordinates[0]), b = versDessin(e,...coordinates[1]);
  const surAxe = (x:number)=>pt(x,a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x),0);
  const cadre = [-0.25,-5,-0.05,5] as const;
  const voie = {...lu,objets:[{...lu.objets[0]!,geometrie:{type:"LineString",coordinates}}]};
  const entier = axesSurTerrain(m,e,voie,10,cadre)!;
  const seul = projectionAxes([leve,fond],zone,[]);
  seul.projeter([surAxe(cadre[0]),surAxe(cadre[2])]);
  for (const r of [seul,entier]) {
    expect(r.lacunes).toHaveLength(0);
    expect(r.segments).toHaveLength(1);
    r.segments[0]!.forEach((p,i)=>{
      expect(p.x).toBeCloseTo(i===0 ? cadre[0] : cadre[2],12);
      expect(p.z).toBeCloseTo(10,9);
      expect(p.z).toBeCloseTo(altitudeTerrainSite(m,p.x,p.y)!.z,9);
    });
  }
  const franc = projectionAxes([leve,fond],zone,[]);
  franc.projeter([pt(0,-0.5,0),pt(0,0.5,0)]);
  expect(franc.segments).toEqual([[pt(0,-0.5,0),pt(0,0,0)],[pt(0,0,10),pt(0,0.5,10)]]);
});

describe("PL2-074 · soudure sur pente après conversion WGS84",()=>{
  const pt = (x:number,y:number,z:number)=>({x,y,z});
  const leve = [pt(-2,0,10),pt(2,0,10),pt(0,800,1610)] as const;
  const fond = [pt(-2,0,0),pt(2,0,0),pt(0,-1,0)] as const;
  const m = poserTerrainSite(modeleVide(),[[[...leve]],[[...fond]]],{...info,trianglesLeve:1},"test").modele;
  it("conserve une voie de 0,8 µm en plan quand sa longueur 3D dépasse la soudure",()=>{
    const coordinates = [0.2,0.2000008].map(y=>depuisDessin(e,0,y));
    const voie = {...lu,objets:[{...lu.objets[0]!,geometrie:{type:"LineString",coordinates}}]};
    const r = axesSurTerrain(m,e,voie,10,zone)!;
    expect(r.segments).toHaveLength(1);
    const [a,b] = r.segments[0]!;
    expect(Math.abs(b.y-a.y)).toBeLessThan(1e-6);
    expect(Math.abs(b.z-a.z)).toBeGreaterThan(1e-6);
  });
  for (const milieu of [null,-1e-7,-4e-7]) for (const sens of [1,-1]) {
    it(`conserve le levé sans trou, sommet ${milieu}, sens ${sens}`,()=>{
      const ys = milieu===null ? [-0.5,0.5] : [-0.5,milieu,0.5];
      const coordinates = (sens===1 ? ys : ys.reverse()).map(y=>depuisDessin(e,0,y));
      const voie = {...lu,objets:[{...lu.objets[0]!,geometrie:{type:"LineString",coordinates}}]};
      const r = axesSurTerrain(m,e,voie,10,[-1,-1,1,1])!;
      expect(r.lacunes).toHaveLength(0);
      const y = -4e-7;
      const natif = altitudeTerrainSite(m,0,y)!.z;
      expect(natif).toBeCloseTo(9.9999992,9);
      const couverture = r.segments.filter(([a,b])=>(a.y-y)*(b.y-y)<=0);
      expect(couverture.length).toBeGreaterThan(0);
      for (const [a,b] of couverture) {
        expect(a.z+(y-a.y)*(b.z-a.z)/(b.y-a.y)).toBeCloseTo(natif,9);
      }
      for (let i=1;i<r.segments.length;i++) {
        expect(r.segments[i-1]![1].y).toBeCloseTo(r.segments[i]![0].y,10);
      }
    });
  }
});

describe("PL2-074 · lacunes continues",()=>{
  const pt = (x:number,y:number)=>({x,y,z:0});
  for (const largeur of [0.8,1.6,4]) for (const sens of [1,-1]) {
    it(`compte la lacune de ${largeur} µm avant tolérance, sens ${sens}`,()=>{
      const d = largeur*5e-7;
      const faces = [-1,1].map(s=>[[pt(-1.5+s*0.25,s*d),pt(1.5+s*0.25,s*d),pt(0,s)]]);
      const m = poserTerrainSite(modeleVide(),faces,info,"test").modele;
      for (const milieu of [[],[0],[-4e-7,0,4e-7]]) {
        const coordinates = [-0.5,...milieu,0.5].map(y=>depuisDessin(e,0,sens*y));
        const voie = {...lu,objets:[{...lu.objets[0]!,geometrie:{type:"LineString",coordinates}}]};
        const r = axesSurTerrain(m,e,voie,10,zone)!;
        expect(r.segments.every(([a,b])=>a.y*b.y>=0)).toBe(true);
        expect(r.lacunes).toHaveLength(largeur>1 ? 1 : 0);
        expect(r.relief.lacunes).toBe(r.lacunes.length);
      }
    });
  }
  it("ne cumule pas deux lignes, deux portions séparées par du terrain ou une sortie de zone",()=>{
    const r = projectionAxes([],zone,[]);
    r.projeter([pt(0,0),pt(0,7e-7)]);
    r.terminer();
    r.projeter([pt(0,7e-7),pt(0,14e-7)]);
    expect(r.lacunes).toHaveLength(0);
    const sol = projectionAxes([[pt(-1,-1),pt(1,-1),pt(0,1)]],zone,[]);
    sol.projeter([pt(-2,0),pt(2,0)]);
    expect(sol.lacunes).toHaveLength(2);
    const sortie = projectionAxes([],zone,[]);
    sortie.projeter([pt(0,4),pt(0,6)]);
    sortie.projeter([pt(0,6),pt(0,4)]);
    expect(sortie.lacunes).toHaveLength(2);
  });
  it("mesure le chemin coudé et conserve ses sommets sans inventer de corde",()=>{
    const r = projectionAxes([],zone,[]);
    const a=pt(0,0), b=pt(6e-7,0), c=pt(6e-7,6e-7);
    r.projeter([a,b]);
    r.projeter([b,c]);
    expect(r.lacunes).toEqual([[a,b,c]]);
    expect(r.segments).toHaveLength(0);
  });
});

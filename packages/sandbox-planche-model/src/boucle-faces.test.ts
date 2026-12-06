import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { boucleFaces } from "./boucle-faces.js";
import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, creerGroupeDepuisFaces, masquerEntites, modeleVide, type Modele } from "./geometrie-libre.js";
import { objetsDansBoite, objetsEntreAltitudes } from "./modelisation-l8.js";
import { v3 } from "./vecteur.js";
const f = JSON.parse(readFileSync(new URL("./fixtures/planche-f05-6-boucle.json", import.meta.url), "utf8")) as {
  anneau: unknown; ouvert: unknown; modeleContexte: unknown; fermeAttendu: string[]; contexte: string[]; facesContexte: string[]; altitudeMonde: [number,number];
};
const anneau = lireModelePlanche(f.anneau)!;
const ferme = f.fermeAttendu;
const ctx = lireModelePlanche(f.modeleContexte)!;
function tore(): { modele: Modele; chemin: string[]; face: string } {
  const pt = (i: number, j: number) => {
    const a = 2 * Math.PI * i / 6, b = 2 * Math.PI * j / 4;
    return v3((8 + 2 * Math.cos(b)) * Math.cos(a), (8 + 2 * Math.cos(b)) * Math.sin(a), 2 * Math.sin(b));
  };
  const faces = Array.from({length:6}, (_,i) => Array.from({length:4}, (_,j) => [[pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1)]])).flat();
  const r = creerGroupeDepuisFaces(modeleVide(), faces, { nom:"Tore", genre:"groupe" });
  const c = r.modele.definitions[r.modele.racine.occurrences[r.occurrence]!.definition]!.contenu;
  return { modele:r.modele, chemin:[r.occurrence], face:Object.keys(c.faces)[0]! };
}
describe("F05.6 — boucle de quads et zone de sélection active",()=>{
  it("anneau fermé unique, sans mutation du modèle ; une arête indiquée fonctionne",()=>{
    const h=empreintePlanche(anneau), r=boucleFaces(anneau,ferme[0]!);
    expect(r.ok).toBe(true);
    if(!r.ok) return;
    expect(new Set(r.faces)).toEqual(new Set(ferme));
    expect(boucleFaces(anneau,ferme[0]!,{arete:r.arete})).toEqual(r);
    expect(empreintePlanche(anneau)).toBe(h);
  });
  it("trou, départ non-quad, fausse arête et arête d’un autre contexte",()=>{
    expect(boucleFaces(lireModelePlanche(f.ouvert)!, ferme[0]!)).toMatchObject({ok:false,motif:"ouverte"});
    expect(boucleFaces(anneau,ferme[0]!,{arete:"erronee"})).toMatchObject({ok:false,motif:"arete"});
    expect(boucleFaces(ctx,ferme[0]!)).toMatchObject({ok:false,motif:"depart"});
  });
  it("une face masquée coupe la boucle, l’algorithme n’en prend jamais la moitié",()=>{
    const m=masquerEntites(anneau,[ferme[2]!],{},true).modele;
    expect(boucleFaces(m,ferme[0]!)).toMatchObject({ok:false,motif:"ouverte"});
  });
  it("sur un tore les deux anneaux existent ; un bord choisit sans approximation",()=>{
    const tor=tore();
    const r=boucleFaces(tor.modele,tor.face,{chemin:tor.chemin});
    expect(r).toMatchObject({ok:false,motif:"ambigue"});
    if(r.ok || r.motif!=="ambigue") return;
    const longueurs=r.aretes.map(arete=>boucleFaces(tor.modele,tor.face,{chemin:tor.chemin,arete})).flatMap(b=>b.ok?[b.faces.length]:[]).sort((a,b)=>a-b);
    expect(longueurs).toEqual([4,6]);
  });
  it("le contexte tourné fournit ses propres quads en altitude monde et ne fouille pas ses voisins",()=>{
    const [a,b]=f.altitudeMonde;
    const ids=objetsEntreAltitudes(ctx,a,b,{chemin:f.contexte,geometrieLibre:true});
    expect(ids).toEqual(expect.arrayContaining(f.facesContexte));
    expect(ids.some(id=>id.startsWith("a"))).toBe(true);
    expect(ids.some(id=>ctx.racine.occurrences[id])).toBe(false);
    expect(objetsEntreAltitudes(ctx,a,b-.01,{chemin:f.contexte,geometrieLibre:true}).filter(id=>id.startsWith("f"))).toEqual([]);
    const r=boucleFaces(ctx,f.facesContexte[0]!,{chemin:f.contexte});
    expect(r.ok ? new Set(r.faces):null).toEqual(new Set(f.facesContexte));
  });
  it("la boîte opt-in renvoie faces et arêtes libres ; l’API historique renvoie toujours les objets seulement",()=>{
    const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(2,0,0),v3(0,3,0)).modele;
    const b={min:v3(-.5,-.5,-.5),max:v3(2,3,.5)};
    expect(objetsDansBoite(m,b)).toEqual([]);
    expect(objetsDansBoite(m,b,{geometrieLibre:true}).sort()).toEqual([...Object.keys(m.racine.aretes),...Object.keys(m.racine.faces)].sort());
    expect(objetsDansBoite(m,b,{chemin:["cassé"],geometrieLibre:true})).toEqual([]);
    const f=Object.keys(m.racine.faces)[0]!;
    const masque=masquerEntites(m,[f],{},true).modele;
    expect(objetsDansBoite(masque,b,{geometrieLibre:true})).not.toContain(f);
  });
});

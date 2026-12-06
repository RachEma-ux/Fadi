import { expect, it } from "vitest";
import { ajouterRectangle, appliquerVariationOccurrences, grouper, modeleVide } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
function composant(m:ReturnType<typeof modeleVide>,x:number) {
  const a=ajouterRectangle(m,v3(x,0,0),v3(2,0,0),v3(0,2,0)).modele;
  const g=grouper(a,[...Object.keys(a.racine.faces),...Object.keys(a.racine.aretes)],{nom:"temoin-"+x,genre:"composant"});
  const id=Object.keys(g.modele.racine.occurrences).find(k=>!m.racine.occurrences[k])!;
  return {m:g.modele,id,def:g.modele.racine.occurrences[id]!.definition};
}
it("remplace sur place en gardant l’identité et retire l’autre objet sans mutation", () => {
  const a=composant(modeleVide(),0),b=composant(a.m,5),c=composant(b.m,10);
  const m=c.m, avant=JSON.stringify(m);
  const change={ id:a.id,translation:v3(3,0,0),angle:20,echelle:1.2,definition:b.def };
  const res=appliquerVariationOccurrences(m,[change],[c.id]);
  expect(JSON.stringify(m)).toEqual(avant);
  expect(res.modele.racine.occurrences[a.id]?.definition).toBe(b.def);
  expect(res.modele.racine.occurrences[a.id]?.transformation[3]).toBe(3);
  expect(res.modele.racine.occurrences[b.id]).toBe(m.racine.occurrences[b.id]);
  expect(res.modele.racine.occurrences[c.id]).toBeUndefined();
  expect(()=>appliquerVariationOccurrences(m,[{...change,definition:"aucune"}],[c.id])).toThrow();
  expect(()=>appliquerVariationOccurrences(m,[change],[a.id])).toThrow();
});

it("isole la variante active : nouvel objet natif propre, base verrouillée pour Varier", async () => {
  const { creerVariante, activerVariante, suivreVariante, varianteActive } = await import("./variantes.js");
  const { peutVarierDansVariante } = await import("./variation-localisee.js");
  const { appliquerDispersionNative, dispersionNative } = await import("./dispersion-native.js");
  const a = composant(modeleVide(),0);
  const plan = ajouterRectangle(a.m,v3(10,0,0),v3(4,0,0),v3(0,4,0)).modele;
  const f = Object.keys(plan.racine.faces);
  const base = creerVariante(plan,"Lot A");
  if(!base.ok) throw new Error(base.erreur);
  const b = creerVariante(base.modele,"Lot B");
  if(!b.ok) throw new Error(b.erreur);
  expect(peutVarierDansVariante(b.modele,[a.id],"varier")).toBe(false);
  expect(peutVarierDansVariante(b.modele,f,"disperser")).toBe(true);
  const p = dispersionNative(b.modele,f,{graine:1,quantite:{genre:"nombre",valeur:3},ecart:0,angle:[0,0],echelle:[1,1],normale:false});
  if(!p.ok) throw new Error(p.raison);
  const brute = appliquerDispersionNative(b.modele,a.id,p.poses)!;
  const m = suivreVariante(b.modele,brute.modele);
  expect(varianteActive(m)?.propres).toHaveLength(3);
  const { differencePlanche, appliquerDeltaPlanche, empreintePlanche, lireModelePlanche } = await import("./delta.js");
  const delta = differencePlanche(b.modele,m);
  expect(delta).not.toBeNull();
  const b2 = lireModelePlanche(JSON.parse(JSON.stringify(b.modele)))!;
  expect(b2).not.toBeNull();
  expect(empreintePlanche(appliquerDeltaPlanche(b2,delta!))).toBe(empreintePlanche(m));

  const premiere = activerVariante(m,base.id);
  if(!premiere.ok) throw new Error(premiere.erreur);
  expect(varianteActive(premiere.modele)?.propres).toEqual([]);
  expect(premiere.modele.racine.occurrences[a.id]).toBe(plan.racine.occurrences[a.id]);
  expect(peutVarierDansVariante(m,[varianteActive(m)!.propres[0]!],"varier")).toBe(true);
});

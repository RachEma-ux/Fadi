import { describe, expect, it } from "vitest";
import { calculerFacades, cotesTiroir, pointsPoignee } from "./facades-caisson.js";
const trame = { largeur:1.2, hauteur:0.9, rangs:[1,2], colonnes:[1,1] };
const jeux = { gauche:0.004,droite:0.003,bas:0.005,haut:0.006,horizontal:0.002,vertical:0.003 };
const debord = { gauche:0.01,droite:0,bas:0,haut:0 };
const profil = { id:"essai-facade", version:2, source:"Fiche de recette" };
describe("façades de caisson",()=>{
  it("garde tous les jeux nommés dans une trame, avec débord uniquement en rive",()=>{
    const r=calculerFacades(trame,jeux,debord,profil,0.019);
    if(!r.ok) throw Error(r.motif);
    expect(r.facades).toHaveLength(4);
    expect(r.facades[0]!.x.debut).toBeCloseTo(-0.006);
    expect(r.facades[1]!.x.debut-r.facades[0]!.x.fin).toBeCloseTo(0.002);
    expect(r.facades[3]!.z.fin).toBeCloseTo(0.894);
  });
  it("décompose un cadre sans recouvrement des montants et traverses",()=>{
    const r=calculerFacades(trame,jeux,debord,profil,0.019,{montant:0.05,traverse:0.05,panneauCentral:0.006});
    if(!r.ok) throw Error(r.motif);
    expect(r.facades[0]!.pieces.map(p=>p.genre)).toEqual(["montant","montant","traverse","traverse","remplissage"]);
    expect(r.facades[0]!.pieces[2]!.x.debut).toBeCloseTo(r.facades[0]!.pieces[0]!.x.fin);
  });
  it("refuse les références absentes, cadres surdimensionnés et entraxes impossibles",()=>{
    expect(calculerFacades(trame,jeux,debord,null,0.019)).toMatchObject({ ok:false,motif:"source" });
    expect(calculerFacades(trame,jeux,debord,profil,0.019,{montant:1,traverse:0.05})).toMatchObject({ ok:false,motif:"cadre" });
    expect(pointsPoignee({x:{debut:0,fin:0.3},z:{debut:0,fin:0.4}},{position:"haute",retrait:0.03,entraxe:0.4})).toBeNull();
  });
  it("place la poignée en haut et déduit les jeux de coulisse saisis du volume",()=>{
    const r=pointsPoignee({x:{debut:0,fin:0.6},z:{debut:0,fin:0.4}},{position:"haute",retrait:0.03,entraxe:0.1});
    expect(r?.[0].z).toBeCloseTo(0.37);
    expect(r?.[1].x).toBeCloseTo(0.35);
    expect(cotesTiroir({largeur:0.6,hauteur:0.2,profondeur:0.5},{reference:profil,jeuLateral:0.02,recul:0.04,jeuHaut:0.01})?.largeur).toBeCloseTo(0.56);
    expect(cotesTiroir({largeur:0.6,hauteur:0.2,profondeur:0.5},{reference:null,jeuLateral:0.02,recul:0.04,jeuHaut:0.01})).toBeNull();
  });
});

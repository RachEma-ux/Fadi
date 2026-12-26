import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { boiteOccurrence, copier, deplacer, grouper, masquerEntites, modeleVide, tourner, verrouillerOccurrences, type Modele } from "./geometrie-libre.js";
import { cleOccurrenceMetre } from "./metres-nomenclatures.js";
import { DIRECTIONS_JEU, lireJeuxVoisins, poserJeuVoisin, type DirectionJeu, type PorteeJeu } from "./jeu-voisins.js";
import { REPERE_DU_MODELE, validerRepere } from "./reperes.js";
import { executerScript } from "./scripts.js";
import { TOL, v3 } from "./vecteur.js";

const f = JSON.parse(readFileSync(new URL("./fixtures/planche-f11-7-jeux.json", import.meta.url), "utf8")) as {modele:unknown;cible:string;diagonal:string};
const m=lireModelePlanche(f.modele)!;
const p={chemin:[],repere:REPERE_DU_MODELE};
const lu=(m:Modele,id=f.cible,d:DirectionJeu="x+",portee:PorteeJeu=p)=>{
  const r=lireJeuxVoisins(m,id,portee);
  if(!r.ok)throw new Error(r.motif);
  return r.mesures.find(m=>m.direction===d)!;
};
const caisse = (m: Modele, x:number,y:number,z:number,l=2,p=2,h=2):{modele:Modele;id:string} => {
  const r=executerScript(`planche.grouper(planche.boite([${x},${y},${z}],${l},${p},${h}),"Caisse");`,m);
  if(r.erreur)throw new Error(r.erreur.message);
  const id=Object.keys(r.modele.racine.occurrences).find(id=>!m.racine.occurrences[id])!;
  return {modele:r.modele,id};
};

describe("F11.7, six jeux d’enveloppes et translation native",()=>{
  it("lit les six distances exactes de la scène et ignore le voisin diagonal",()=>{
    const empreinte=empreintePlanche(m);
    const r=lireJeuxVoisins(m,f.cible,p);
    expect(r.ok).toBe(true);
    if(!r.ok)return;
    expect(r.mesures.map(j=>j.direction)).toEqual([...DIRECTIONS_JEU]);
    expect(r.mesures.map(j=>j.distance)).toEqual([3,5,4,7,6,9]);
    expect(r.mesures.some(j=>j.voisin===f.diagonal)).toBe(false);
    expect(empreintePlanche(m)).toBe(empreinte);
  });
  it("un jeu demandé à 1 m déplace uniquement l’objet de 2 m et produit un aperçu fermé",()=>{
    const t=lu(m);
    const r=poserJeuVoisin(m,f.cible,p,t,1);
    expect(r.ok).toBe(true);
    if(!r.ok)return;
    expect(r.delta).toEqual(v3(2,0,0));
    expect(r.cadre).toHaveLength(12);
    expect(lu(r.modele).distance).toBe(1);
    expect(lu(r.modele,f.cible,"x-").distance).toBe(7);
    expect(r.modele.racine.occurrences[t.voisin!]).toBe(m.racine.occurrences[t.voisin!]);
    expect(lu(m).distance).toBe(3);
  });
  it("distingue contact, recouvrement et absence de voisin",()=>{
    const r=poserJeuVoisin(m,f.cible,p,lu(m),0);
    expect(r.ok&&lu(r.modele).distance).toBe(0);
    const b=caisse(modeleVide(),0,0,0);
    expect(lu(b.modele,b.id).etat).toBe("sans-voisin");
    const chev=caisse(b.modele,1,1,1);
    expect(lu(chev.modele,b.id).etat).toBe("chevauchement");
  });
  it("signale deux voisins au même nu sans en choisir arbitrairement un",()=>{
    const a=caisse(modeleVide(),0,0,0,2,4,2);
    const b=caisse(a.modele,5,0,0,2,1,2);
    const c=caisse(b.modele,5,2,0,2,1,2);
    expect(lu(c.modele,a.id)).toMatchObject({etat:"ambigu",distance:null,voisin:null});
  });
  it("ne traverse pas un obstacle masqué et refuse un déplacement vers l’autre côté déjà occupé",()=>{
    const r=poserJeuVoisin(m,f.cible,p,lu(m),10);
    expect(r).toEqual({ok:false,motif:"collision"});
    const a=caisse(modeleVide(),0,0,0), b=caisse(a.modele,7,0,0), c=caisse(b.modele,3,0,0);
    const masque=masquerEntites(c.modele,[c.id],{},true).modele;
    const j=lu(masque,a.id);
    expect(j.voisin).toBe(b.id);
    expect(poserJeuVoisin(masque,a.id,p,j,1)).toEqual({ok:false,motif:"collision"});
  });
  it("une cote devenue périmée ou masquée dans l’inventaire de la vue n’est pas appliquée",()=>{
    const j=lu(m);
    const change=deplacer(m,[j.voisin!],v3(1,0,0)).modele;
    expect(poserJeuVoisin(change,f.cible,p,j,1)).toEqual({ok:false,motif:"perime"});
    const visibles=new Set(Object.keys(m.racine.occurrences).filter(id=>id!==j.voisin).map(id=>cleOccurrenceMetre([id])));
    expect(poserJeuVoisin(m,f.cible,{...p,visibles},j,1)).toEqual({ok:false,motif:"perime"});
  });
  it("la boîte est projetée dans le repère actif et la translation traverse correctement le parent tourné",()=>{
    const a=caisse(modeleVide(),0,0,0), b=caisse(a.modele,5,0,0);
    const g=grouper(b.modele,[a.id,b.id],{genre:"composant"});
    const x=tourner(g.modele,[g.occurrence],v3(0,0,0),v3(0,0,1),Math.PI/2).modele;
    const c=x.definitions[x.racine.occurrences[g.occurrence]!.definition]!.contenu;
    const id=Object.keys(c.occurrences)[0]!;
    const repere={origine:v3(0,0,0),x:v3(0,1,0),y:v3(-1,0,0),z:v3(0,0,1)};
    expect(validerRepere(repere).ok).toBe(true);
    const q={chemin:[g.occurrence],repere};
    const j=lu(x,id,"x+",q);
    expect(j.distance).toBeCloseTo(3,8);
    const re=poserJeuVoisin(x,id,q,j,1);
    expect(re.ok).toBe(true);
    if(!re.ok)return;
    expect(re.delta.x).toBeCloseTo(0,8);expect(re.delta.y).toBeCloseTo(2,8);
    expect(boiteOccurrence(re.modele,id,[g.occurrence,id])!.min.y).toBeCloseTo(2,8);

    const partage=copier(x,[g.occurrence],v3(30,0,0)).modele;
    expect(poserJeuVoisin(partage,id,q,lu(partage,id,"x+",q),1)).toEqual({ok:false,motif:"partage"});
  });
  it("le jeu relu garde la précision de la pose sous un parent cisaillé", () => {
    const a = caisse(modeleVide(), 0, 0, 0, 1, 4, 1);
    const b = caisse(a.modele, 7, 0, 0, 1, 4, 1);
    const g = grouper(b.modele, [a.id, b.id], { genre: "composant" });
    const modele = structuredClone(g.modele);
    const parent = modele.racine.occurrences[g.occurrence]!;
    Object.assign(parent, { transformation: [1,1,0,2600000,0,1e-6,0,1200000,0,0,1,512,0,0,0,1] });
    const id = Object.keys(modele.definitions[parent.definition]!.contenu.occurrences)[0]!;
    const portee = { chemin: [g.occurrence], repere: { ...REPERE_DU_MODELE, origine: v3(2600000, 1200000, 512) } };
    const avant = lu(modele, id, "x+", portee);
    expect(avant.distance).toBeCloseTo(2, 8);
    const valeur = 1.98;
    const r = poserJeuVoisin(modele, id, portee, avant, valeur);
    if (!r.ok) throw Error(r.motif);
    const apres = lu(r.modele, id, "x+", portee);
    expect(Math.abs(apres.distance! - valeur)).toBeLessThan(TOL);
    expect(lu(modele, id, "x+", portee)).toEqual(avant);
  });
  it("refuse les verrous, les valeurs négatives et les repères invalides",()=>{
    const j=lu(m);
    expect(poserJeuVoisin(verrouillerOccurrences(m,[f.cible],true).modele,f.cible,p,j,1)).toEqual({ok:false,motif:"verrouille"});
    expect(poserJeuVoisin(m,f.cible,p,j,-1)).toEqual({ok:false,motif:"valeur"});
    expect(poserJeuVoisin(m,f.cible,p,j,3)).toEqual({ok:false,motif:"inchange"});
    expect(lireJeuxVoisins(m,f.cible,{...p,repere:{...p.repere,x:p.repere.y}})).toEqual({ok:false,motif:"repere"});
  });
});

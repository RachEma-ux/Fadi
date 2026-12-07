import { describe, expect, it } from "vitest";
import { calculerCharpente, poserCharpente, trouverToitureCharpente, type ParametresCharpente } from "./charpente-bois.js";
import { listeDebit } from "./debit.js";
import { effacerEntites, modeleVide } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { poserToiture, toitureIntacte } from "./toitures.js";
import { v3 } from "./vecteur.js";
import { MACHINE_CHARPENTE_BOIS } from "./outils/charpente-bois.js";
import type { ContexteOutil } from "./outils/machine.js";

const p:ParametresCharpente = { entraxe:.75, chevron:[.06,.14],panne:[.1,.2],provenance:"Témoin synthétique F08.9" };
function toit(type:"deux-pans"|"monopente"|"plate"="deux-pans",egout=1,altitude=6.4){
  const a=ajouterNiveau(modeleVide(),{nom:"Combles",altitude,hauteur:3});
  if(!a.ok)throw Error("niveau");
  const c=[v3(0,0,0),v3(6,0,0),v3(6,4,0),v3(0,4,0)];
  const r=poserToiture(a.modele,c,{type,pente:type==="plate"?null:35,epaisseur:.2,decalage:.3},a.modele.annotations!.niveaux![a.id]!,egout);
  if(!r.ok)throw Error(r.erreur);
  return {...r,niveau:a.id};
}
describe("charpente calculée et native",()=>{
  it("égout côté 1, altitude native ajoutée une fois, axes Atelier déterministes",()=>{
    const r=toit(),z=calculerCharpente(r.modele,r.id,p);
    if(!z.ok)throw Error(z.motif);
    expect(z.toiture.egout).toBe(1);
    expect(z.axes.filter(x=>x.role==="sabliere").map(x=>[x.a.x,x.b.x,x.za])).toEqual([[6,6,6.6],[0,0,6.6]]);
    const f=z.axes.find(x=>x.role==="faitiere")!;
    expect(f.a.x).toBe(3);
    expect(f.b.x).toBe(3);
    expect(f.za).toBeCloseTo(6.7+3*Math.tan(35*Math.PI/180)-.1,5);
    expect(z.axes.filter(e=>e.role==="chevron").every(e=>e.a.y===e.b.y&&e.za<e.zb)).toBe(true);
    expect(calculerCharpente(r.modele,r.id,p)).toEqual(z);
  });
  it("monopente sans faîtière ; aucun type de pièce non calculé n’est inventé",()=>{
    const r=toit("monopente",0), z=calculerCharpente(r.modele,r.id,p);
    if(!z.ok)throw Error(z.motif);
    expect(new Set(z.axes.map(x=>x.role))).toEqual(new Set(["sabliere","chevron"]));
  });
  it("refuse toiture plate, absence, provenance vide et densité hors limite",()=>{
    const a=toit("plate"),r=toit();
    expect(calculerCharpente(a.modele,a.id,p)).toEqual({ok:false,motif:"type"});
    expect(calculerCharpente(r.modele,"absente",p)).toEqual({ok:false,motif:"source"});
    expect(calculerCharpente(r.modele,r.id,{...p,provenance:" "})).toEqual({ok:false,motif:"parametres"});
    expect(calculerCharpente(r.modele,r.id,{...p,entraxe:1e-9})).toEqual({ok:false,motif:"complexite"});
  });
  it("préserve l’objet source et le niveau, persiste la provenance et alimente Débit",()=>{
    const r=toit(),t=trouverToitureCharpente(r.modele,r.id)!;
    const q=poserCharpente(r.modele,t.occurrence,p);
    if(!q.ok)throw Error(q.motif);
    const o=q.modele.racine.occurrences[q.occurrence]!;
    expect(o.niveau).toBe(r.niveau);
    expect(q.modele.definitions[o.definition]!.description).toContain(p.provenance);
    expect(trouverToitureCharpente(q.modele,r.id)).toEqual(t);
    expect(q.modele.racine.occurrences[t.occurrence]).toEqual(r.modele.racine.occurrences[t.occurrence]);
    expect(toitureIntacte(q.modele,t)).toBe(true);
    expect(listeDebit(q.modele).map(l=>l.designation).join(" ")).toMatch(/Sablière.+Faîtière.+Chevron|Chevron.+Faîtière.+Sablière/);
    expect(listeDebit(r.modele)).toHaveLength(0);
  });
  it("ne présume pas intacte une source manquante et rejette une signature altérée",()=>{
    const r=toit(),t=trouverToitureCharpente(r.modele,r.id)!;
    const efface=effacerEntites(r.modele,[t.occurrence]).modele;
    expect(calculerCharpente(efface,r.id,p).ok).toBe(false);
    const m={...r.modele,annotations:{...r.modele.annotations!,toitures:{[t.id]:{...t,signature:"différente"}}}};
    expect(calculerCharpente(m,r.id,p)).toEqual({ok:false,motif:"alteree"});
  });
  it("machine : prévisualiser n’écrit pas, paramètres modifiés invalident l’accord, Poser retourne un changement unique",()=>{
    const r=toit(), t=trouverToitureCharpente(r.modele,r.id)!;
    const ctx={modele:r.modele,selection:[t.occurrence],parametresCharpente:p,separateurDecimal:","} as ContexteOutil;
    const e=MACHINE_CHARPENTE_BOIS.initial();
    const avant=MACHINE_CHARPENTE_BOIS.configurer!(e,"poser","",ctx);
    expect(avant.modele).toBeUndefined();
    const ap=MACHINE_CHARPENTE_BOIS.configurer!(e,"apercu","",ctx);
    expect(ap.modele).toBeUndefined();
    expect(ap.etat.apercu?.modele).toBe(r.modele);
    expect(MACHINE_CHARPENTE_BOIS.configurer!(ap.etat,"poser","",{...ctx,parametresCharpente:{...p,entraxe:.9}}).modele).toBeUndefined();
    const pose=MACHINE_CHARPENTE_BOIS.configurer!(ap.etat,"poser","",ctx);
    expect(pose.modele).toBeDefined();
    expect(pose.operation).toBe("Poser la charpente");
    expect(pose.selection).toHaveLength(1);
    expect(MACHINE_CHARPENTE_BOIS.configurer!(pose.etat,"poser","",ctx).modele).toBeUndefined();
  });
});

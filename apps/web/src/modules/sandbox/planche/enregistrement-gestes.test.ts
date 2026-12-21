import { describe, expect, it } from "vitest";
import { MAX_CODE_SCRIPT, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { annuler, enregistrer, historiqueInitial, retablir } from "./historique";
import { commencerPrise, resultatPrise, suivrePrise } from "./enregistrement-gestes";
import { enregistrerScript, nomPriseScript } from "./scripts-edites";

const initial=()=>historiqueInitial(modeleVide());
const geste=(x:number)=>({genre:"deplacer" as const,delta:v3(x,0,0)});
const poster=(h:ReturnType<typeof initial>, x:number, corrige=false)=>enregistrer(h,modeleVide(),"test",corrige,geste(x));

describe("F20.3 — enregistrer des gestes effectifs et locaux",()=>{
  it("ni distant, ni extension, ni geste sans commit",()=>{
    const avant=initial(), apres=poster(avant,1), prise=commencerPrise();
    expect(suivrePrise(prise,"ignore",avant,apres)).toBe(prise);
    expect(suivrePrise(prise,"local",apres,apres)).toBe(prise);
    const locale=suivrePrise(prise,"local",avant,apres);
    expect(resultatPrise(locale).nombre).toBe(1);
    const inexplicable=enregistrer(apres,modeleVide(),"non décrit");
    const suit=suivrePrise(locale,"local",apres,inexplicable);
    expect(resultatPrise(suit)).toEqual(resultatPrise(locale));
    expect(suit.dernier).toBe("non-enregistrable");
  });
  it("correction du geste ne garde que la dernière valeur ; annuler/rétablir suit le pas",()=>{
    const a=initial(), b=poster(a,1), c=poster(b,2,true);
    let s=suivrePrise(commencerPrise(),"local",a,b);
    s=suivrePrise(s,"local",b,c);
    expect(resultatPrise(s)).toEqual({nombre:1,code:'planche.rejouerGeste({"genre":"deplacer","delta":{"x":2,"y":0,"z":0}});'});
    const h=annuler(c)!;s=suivrePrise(s,"annuler",c,h);
    expect(resultatPrise(s).nombre).toBe(0);
    s=suivrePrise(s,"retablir",h,retablir(h)!);
    expect(resultatPrise(s).nombre).toBe(1);
  });
  it("ne capture pas un geste commencé avant l’enregistrement et ne récupère pas un geste distant",()=>{
    const a=initial(), b=poster(a,1), c=poster(b,2,true);
    const s=suivrePrise(commencerPrise(),"local",b,c);
    expect(s.dernier).toBe("non-enregistrable");expect(resultatPrise(s).nombre).toBe(0);
    const d=poster(c,3), e=annuler(d)!;
    expect(resultatPrise(suivrePrise(s,"retablir",e,d)).nombre).toBe(0);
  });
  it("ne tronque jamais une ligne et garde la limite du script avant sauvegarde",()=>{
    let h=initial(), prise=commencerPrise();
    for(let i=1;i<=220;i++){
      const suivant=poster(h,i);
      prise=suivrePrise(prise,"local",h,suivant);h=suivant;
    }
    const r=resultatPrise(prise);
    expect(prise.dernier).toBe("plafond");
    expect(r.nombre).toBeGreaterThan(1);expect(r.nombre).toBeLessThan(220);
    expect(r.code.length).toBeLessThanOrEqual(MAX_CODE_SCRIPT);
    expect(r.code.split("\n").every(l=>l.endsWith(");"))).toBe(true);
  });
  it("nom unique, édition native et entrée vide refusée par le flux de prise",()=>{
    const scripts=[{id:"a",nom:"Gestes enregistrés",code:"// témoin"}];
    expect(nomPriseScript(scripts,"Gestes enregistrés")).toBe("Gestes enregistrés 2");
    expect(resultatPrise(commencerPrise())).toEqual({code:"",nombre:0});
    const sauv=enregistrerScript(scripts,{source:"nouveau",id:null,nom:"Gestes enregistrés 2",code:"// utile"});
    expect("id" in sauv && sauv.scripts.map(s=>s.nom)).toEqual(["Gestes enregistrés","Gestes enregistrés 2"]);
  });
});

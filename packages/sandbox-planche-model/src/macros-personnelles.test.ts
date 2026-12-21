import { describe, expect, it } from "vitest";
import { entreeCommande, clePictogramme } from "./registre-sandbox.js";
import { NUMEROS_MACRO } from "./numeros-macro.js";
import { extensionDe } from "./extensions-sandbox.js";
import { ajouterRectangle, boiteOccurrence, grouper, modeleVide, verrouillerOccurrences, type Modele } from "./geometrie-libre.js";
import { affecterMacro, executerScript, scriptDeMacro, validerScripts } from "./scripts.js";
import { v3 } from "./vecteur.js";

const scripts=[{id:"avance",nom:"Avance",code:"planche.deplacer(planche.selection(),[2,0,0]);"},{id:"autre",nom:"Autre",code:"planche.afficher(1);"}];
function bloc(m:Modele,x:number) {
  const p=ajouterRectangle(m,v3(x,0,0),v3(1,0,0),v3(0,1,0)).modele;
  const face=Object.keys(p.racine.faces).find(id=>!m.racine.faces[id])!;
  return grouper(p,[face],{genre:"groupe"});
}
const prendre=<T extends {ok:boolean}>(r:T)=>{
  if(!r.ok)throw new Error(JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
};
describe("F20.4 — macros personnelles",()=>{
  it("numéros canoniques dérivés du registre, pictos uniques et regroupés dans Scripts",()=>{
    const p=NUMEROS_MACRO.map(n=>{
      const e=entreeCommande(`macro-${n}`);
      expect(e).toMatchObject({famille:"productivite",raccourci:`Ctrl+Maj+Espace, Maj+L, ${n}`,emplacement:"panneau-scripts",horsCatalogue:true});
      expect(extensionDe("commande",e.id)?.id).toBe("scripts");
      return clePictogramme(e.pictogramme);
    });
    expect(new Set(p).size).toBe(9);
  });
  it("manipule les neuf affectations sans écraser un autre numéro",()=>{
    let r=prendre(affecterMacro(scripts,9,"avance"));
    r=prendre(affecterMacro(r.scripts,1,"avance"));
    expect(scriptDeMacro(r.scripts,9)?.id).toBe("avance");
    expect(r.scripts[0]!.macros).toEqual([1,9]);
    r=prendre(affecterMacro(r.scripts,1,"autre"));
    expect(scriptDeMacro(r.scripts,1)?.id).toBe("autre");
    expect(scriptDeMacro(r.scripts,9)?.id).toBe("avance");
    r=prendre(affecterMacro(r.scripts,1,null));
    expect(scriptDeMacro(r.scripts,1)).toBeNull();
    expect(scriptDeMacro(r.scripts.filter(s=>s.id!=="avance"),9)).toBeNull();
    expect(scripts[0]).not.toHaveProperty("macros");
    expect(affecterMacro(r.scripts,9,"inconnu").ok).toBe(false);
  });
  it("valide les données du compte, y compris anciennes, et refuse les doublons/valeurs hors bornes",()=>{
    expect(prendre(validerScripts(scripts)).scripts).toEqual(scripts);
    expect(validerScripts([{...scripts[0],macros:[3,3]}]).ok).toBe(false);
    expect(validerScripts([{...scripts[0],macros:[3]},{...scripts[1],macros:[3]}]).ok).toBe(false);
    for(const v of [[0],[10],["1"],[2.5],null])expect(validerScripts([{...scripts[0],macros:v}]).ok).toBe(false);
  });
  it("la même macro s’applique deux fois aux deux sélections, sans capturer un identifiant",()=>{
    const a=bloc(modeleVide(),0), b=bloc(a.modele,9), code=scripts[0]!.code;
    const r=executerScript(code,b.modele,{macro:true,selection:[a.occurrence]});
    expect(r.erreur).toBeNull();
    expect(boiteOccurrence(r.modele,a.occurrence)!.min.x).toBe(2);
    expect(boiteOccurrence(r.modele,b.occurrence)!.min.x).toBe(9);
    const rr=executerScript(code,r.modele,{macro:true,selection:[b.occurrence]});
    expect(rr.erreur).toBeNull();
    expect(boiteOccurrence(rr.modele,a.occurrence)!.min.x).toBe(2);
    expect(boiteOccurrence(rr.modele,b.occurrence)!.min.x).toBe(11);
  });
  it("aucun début d’application si l’action 2 refuse, même avec try/catch",()=>{
    const a=bloc(modeleVide(),0);
    const code=scripts[0]!.code+'\ntry { planche.deplacer([], [1,0,0]); } catch {}';
    const r=executerScript(code,a.modele,{macro:true,selection:[a.occurrence]});
    expect(r.erreur?.cle).toBe("vide");
    expect(r.modele).toBe(a.modele);
    const normal=executerScript(code,a.modele,{selection:[a.occurrence]});
    expect(normal.erreur).toBeNull();
    expect(normal.modele).not.toBe(a.modele);
  });
  it("pas d’application partielle sur une sélection qui contient un objet verrouillé",()=>{
    const a=bloc(modeleVide(),0),b=bloc(a.modele,9);
    const m=verrouillerOccurrences(b.modele,[b.occurrence],true).modele;
    const r=executerScript(scripts[0]!.code,m,{macro:true,selection:[a.occurrence,b.occurrence]});
    expect(r.erreur?.cle).toBe("selection-edition");expect(r.modele).toBe(m);
  });
  it("un script enregistré F20.3 utilise encore la voie privée et refuse une étape inutile",()=>{
    const a=bloc(modeleVide(),0);
    const r=executerScript('planche.rejouerGeste({genre:"deplacer",delta:{x:2,y:0,z:0}});\nplanche.afficher("terminée");',a.modele,{macro:true,selection:[a.occurrence]});
    expect(r.erreur).toBeNull();expect(r.journal).toEqual(["terminée"]);
    const refus=executerScript('planche.mettreAEchelle([0, 0, 0], 1);',a.modele,{macro:true,selection:[a.occurrence]});
    expect(refus.erreur?.args.macro).toBe("sans-effet");expect(refus.modele).toBe(a.modele);
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { scriptDeMacro, type ScriptPersonnel } from "@parcours/sandbox-planche-model";
import { COMMANDES_MACROS, disponibiliteMacro } from "./commandes-objets";
import { PanneauScripts } from "./panneau-scripts";
import { enregistrerScript } from "./scripts-edites";
import { SCRIPT_NOUVEAU } from "./scripts-edites";
const s:ScriptPersonnel={id:"avancer",nom:"Avancer",code:"planche.deplacer(planche.selection(),[1,0,0]);",macros:[1,9]};
const base={lecture:false,prise:false,enCours:false};
const ok=()=>{};

describe("F20.4 : mêmes macros dans Scripts et les routes natives",()=>{
  it("les neuf raccourcis sont lus du registre ; une case vide, la prise et la consultation ont des motifs",()=>{
    expect(COMMANDES_MACROS.map(c=>c.raccourci)).toEqual([1,2,3,4,5,6,7,8,9].map(n=>`Ctrl+Maj+Espace, Maj+L, ${n}`));
    expect(disponibiliteMacro(null,base).motif).toBe("planche.macro.motif.non-affectee");
    expect(disponibiliteMacro({...s,code:" "},base).motif).toBe("planche.macro.motif.script-vide");
    expect(disponibiliteMacro(s,{...base,prise:true}).motif).toBe("planche.scripts.prise.executer-refus");
    expect(disponibiliteMacro(s,{...base,lecture:true}).disponible).toBe(false);
  });
  it("chaque emplacement indique le script et son état, les numéros vides restent modifiables",()=>{
    const html=renderToStaticMarkup(<PanneauScripts scripts={[s]} edite={SCRIPT_NOUVEAU}
      onEdite={ok} onScripts={ok} enAttente={false} enCours={false} issue={null} executer={ok}
      disponibilite={()=>({disponible:true,motif:null})} onArreter={ok} macros={{choisir:ok,lancer:ok,
        disponible:n=>disponibiliteMacro(scriptDeMacro([s],n),base)}} />);
    expect((html.match(/data-planche-macro-script=/g)??[]).length).toBe(9);
    expect(html).toContain("Prête : Avancer");
    expect(html).toContain("Aucun script personnel");
  });
  it("renommer et éditer un script conservent tous ses numéros",()=>{
    const r=enregistrerScript([s],{source:"personnel",id:s.id,nom:"Avancer plus",code:"planche.afficher(2);"});
    expect("scripts" in r && scriptDeMacro(r.scripts,9)).toMatchObject({id:"avancer",nom:"Avancer plus",macros:[1,9]});
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CompositionFeuille, Feuille } from "@parcours/sandbox-planche-model";
import { apercuHabillagePapier, HabillageFeuilleUi, pointSurPapier, useHabillagePapier } from "./habillage-feuille-ui";

const c : CompositionFeuille = { largeur:420, hauteur:297, primitives:[], fenetres:[], echelles:[], mire:null };
const f: Feuille = { id:"k1", numero:"1", nom:"Feuille", indice:"", format:3, sens:"paysage", cartouche:{ projet:"",phase:"",date:"" }, fenetres:[],
  habillages:[{ id:"hb1",genre:"texte",point:{x:40,y:100},texte:"Note papier",hauteur:3.5 }] };
function Section() {
  const etat=useHabillagePapier(f,c,{poser:()=>true,retirer:()=>true,fermer:()=>{}},false);
  return <HabillageFeuilleUi etat={etat} habillages={f.habillages ?? []} fermer={()=>{}} />;
}

describe("F10.C2.2 — interface de l’habillage",()=>{
  it("convertit le clic en coordonnées papier dans deux tailles et refuse hors de l’image",()=>{
    const p={x:40,y:100};
    expect(pointSurPapier({left:13,top:27,width:420,height:297},{x:53,y:127},c)).toEqual(p);
    expect(pointSurPapier({left:81,top:48,width:210,height:148.5},{x:101,y:98},c)).toEqual(p);
    expect(pointSurPapier({left:81,top:48,width:210,height:148.5},{x:80,y:98},c)).toBeNull();
    expect(pointSurPapier({left:81,top:48,width:0,height:148.5},{x:81,y:98},c)).toBeNull();
  });
  it("le brouillon et le surlignage ne modifient ni la composition native ni sa liste de calques",()=>{
    const h=apercuHabillagePapier(c,{points:[{x:50,y:60},{x:90,y:100}],selection:f.habillages![0]!});
    expect(h.primitives.length).toBe(4);
    expect(c.primitives).toHaveLength(0);
    expect(h.largeur).toBe(c.largeur);
    expect(h.primitives.every(p=>p.genre==="trait"&&!p.calque)).toBe(true);
  });
  it("offre les trois outils et désactive la suppression et la pose avant sélection/saisie",()=>{
    const html=renderToStaticMarkup(<Section />);
    for (const o of ["texte","ligne","polyligne"]) expect(html).toContain(`value="${o}"`);
    expect(html).toContain("Note papier");
    expect(html).toMatch(/data-planche-habillage-armer="true" disabled/);
    expect(html).toMatch(/data-planche-habillage-retirer="true" disabled/);
    expect(html).not.toContain("data-planche-habillage-terminer");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { executerScript, enregistrerMetreClasse, modeleVide } from "@parcours/sandbox-planche-model";
import { PanneauMetresClasses } from "./panneau-metres-classes";

const modele=executerScript('planche.grouper(planche.boite([0,0,0],2,2,1),"Bloc témoin");',modeleVide()).modele;
function afficher(lecture: boolean, conf = false) {
  const m=conf ? enregistrerMetreClasse(modele,{
    categories:[{id:"gros",lot:"Gros oeuvre",code:"T-1",libelle:"Blocs",unite:"m³",couleur:"#991131"}],
    regles:[{id:"r",champ:"nom",valeur:"Bloc",categorie:"gros"}],affectations:[],
  })!.modele : modele;
  const vide=()=>{};
  return renderToStaticMarkup(<PanneauMetresClasses modele={m} lecture={lecture} portee="tout"
    selection={[]} chemin={[]} onPortee={vide} onMontrer={vide} onCouleurs={vide} onExporter={vide} onModifier={()=>true}/>);
}
describe("Métrés classés : panneau natif",()=>{
  it("présente aucun réglage par défaut et affiche les objets non classés",()=>{
    const html=afficher(false);
    expect(html).toContain("Bloc témoin");
    expect(html).toContain('data-planche-metre-classe-couleurs');
    expect(html).toContain("<form>");
    expect(html).not.toContain('data-planche-metre-classe-categorie=');
  });
  it("présente le lot et l'unité du vrai calcul mais bloque les commandes d'édition en lecture seule",()=>{
    const html=afficher(true,true);
    expect(html).toContain("Blocs");
    expect(html).toContain("m³");
    expect(html).toContain('data-planche-metre-classe-csv');
    expect(html).not.toContain("<form>");
    expect(html).not.toContain('data-planche-metre-classe-affectation');
  });
});

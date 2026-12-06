import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import { executerScript,modeleVide } from "@parcours/sandbox-planche-model";
import { PanneauComposants } from "./panneaux-objets";
import { refusRemplacementComposants } from "./panneau-remplacement-composants";

const m=executerScript('planche.composant(planche.boite([0,0,0],2,2,1),"Source");planche.composant(planche.boite([6,0,0],2,2,1),"Destination");',modeleVide()).modele;
const noop=()=>{};
describe("F05.5 · panneau natif Composants",()=>{
  it("garde la liste des définitions et propose les deux portées avant confirmation",()=>{
    const html=renderToStaticMarkup(<PanneauComposants modele={m} lecture={false} onModifier={noop} onSelectionner={noop}
      remplacement={{onPreparer:()=>({ok:false,message:"refus"}),onConfirmer:()=>""}} />);
    expect(html).toContain("Source");
    expect(html).toContain("Destination");
    expect(html).toContain("Remplacer la sélection");
    expect(html).toContain("Remplacer toutes les occurrences de ce composant");
    expect(html).not.toContain("Confirmer le remplacement");
  });
  it("ne propose pas de remplacer en lecture et traduit précisément les gardes",()=>{
    const html=renderToStaticMarkup(<PanneauComposants modele={m} lecture onModifier={noop} onSelectionner={noop}
      remplacement={{onPreparer:()=>({ok:false,message:"refus"}),onConfirmer:()=>""}} />);
    expect(html).not.toContain("data-planche-remplacement-composants");
    expect(refusRemplacementComposants("remplacement-baie")).toMatch(/ouverture/i);
    expect(refusRemplacementComposants("remplacement-verrou")).toMatch(/verrou/i);
  });
});

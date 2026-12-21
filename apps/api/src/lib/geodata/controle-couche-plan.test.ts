import { DROITS_IMPORT_PERSONNEL, type CoucheComposee } from "@parcours/geodata-model";
import { expect, it } from "vitest";
import { droitsCouchePlan } from "./controle-couche-plan.js";

const k: CoucheComposee = { coucheId:"test", versionId:"v", visible:true, opacite:1,
  filtre:null, style:{mode:"categories"} };
const source = { droits:DROITS_IMPORT_PERSONNEL, type_geometrie:"polygone", indicateurs:["mesure"], proprietes_exposees:["nom"] };

it("relit le droit de tuiles et refuse un droit inconnu, absent ou retiré", () => {
  const droits: Record<string,string> = { ...source.droits };
  const courante = { ...source, droits };
  expect(droitsCouchePlan(k, courante)).toEqual(source.droits);
  droits.tuiles = "inconnu";
  expect(droitsCouchePlan(k, courante)).toBeNull();
  delete droits.tuiles;
  expect(droitsCouchePlan(k, courante)).toBeNull();
  droits.tuiles = "autorise";
  expect(droitsCouchePlan(k, courante)).not.toBeNull();
  droits.tuiles = "refuse";
  expect(droitsCouchePlan(k, courante)).toBeNull();
});

it("refuse une incompatibilité raster, une propriété ou un indicateur absent", () => {
  expect(droitsCouchePlan({...k,style:{mode:"raster"}},source)).toBeNull();
  expect(droitsCouchePlan(k,{...source,type_geometrie:"raster"})).toBeNull();
  const filtre = { propriete:"nom", operateur:"egal", valeur:"test" } as const;
  const style = { mode:"thematique", methode:"manuel", indicateurId:"mesure",
    seuils:[1], couleurs:["#111111","#eeeeee"] } as const;
  expect(droitsCouchePlan({...k,filtre,style},source)).not.toBeNull();
  expect(droitsCouchePlan({...k,filtre},{...source,proprietes_exposees:[]})).toBeNull();
  expect(droitsCouchePlan({...k,style},{...source,indicateurs:[]})).toBeNull();
});

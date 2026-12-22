import { expect, it } from "vitest";
import { guidIfc } from "./echanges-ifc.js";
import { lireStep } from "./ifc-step.js";
import { qualifierBaiesIfc, releverBaiesIfc } from "./qualification-baies-ifc.js";

const g = (id: number) => "'" + guidIfc(String(id)) + "'";
const temoin = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT(${g(1)},$,$,$,$,$,$,$,#2);
#2=IFCUNITASSIGNMENT((#3));
#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#4=IFCBUILDINGSTOREY(${g(4)},$,$,$,$,$,$,$,.ELEMENT.,0.);
#5=IFCWALL(${g(5)},$,$,$,$,$,$,$,$);
#6=IFCOPENINGELEMENT(${g(6)},$,$,$,$,$,$,$,$);
#7=IFCDOOR(${g(7)},$,$,$,$,$,$,$,2100.,900.,$,$,$);
#8=IFCRELFILLSELEMENT(${g(8)},$,$,$,#6,#7);
#9=IFCRELVOIDSELEMENT(${g(9)},$,$,$,#5,#6);
#10=IFCRELCONTAINEDINSPATIALSTRUCTURE(${g(10)},$,$,$,(#5,#7,#11),#4);
#11=IFCWALL(${g(11)},$,$,$,$,$,$,$,$);
ENDSEC;
END-ISO-10303-21;`;
const source = [...releverBaiesIfc(lireStep(temoin)).values()];
const retour = (texte: string) => qualifierBaiesIfc(texte, source).lignes[0];

it("atteste le zéro de l'étage et contrôle les deux cotes indépendamment", () => {
  expect(source[0]).toMatchObject({ motif: null, altitude: 0, hauteur: 2.1, largeur: 0.9 });
  expect(retour(temoin.replace("2100.", "$"))).toMatchObject({ motif: null, hauteur: null, largeur: 0.9 });
  expect(retour(temoin.replace("900.", "0."))).toMatchObject({ hauteur: 2.1, largeur: null });
  expect(retour(temoin.replace(".MILLI.", ".INCONNU."))).toMatchObject({ hauteur: null, largeur: null, motif: "niveau-non-concordant" });
});

it("refuse les liens absents, concurrents ou permutés à niveau égal", () => {
  expect(retour(temoin.replace("#5,#6", "#99,#6"))?.motif).toBe("mur-non-atteste");
  expect(retour(temoin.replace("#6,#7", "#99,#7"))?.motif).toBe("ouverture-non-attestee");
  expect(retour(temoin.replace("#5,#6", "#11,#6"))?.motif).toBe("hote-discordant");
  expect(retour(temoin.replace("#10=", `#12=IFCRELVOIDSELEMENT(${g(12)},$,$,$,#11,#6);#10=`))?.motif).toBe("lien-ambigu");
  expect(retour(temoin.replace("#10=", `#12=IFCRELFILLSELEMENT(${g(12)},$,$,$,#6,#7);#10=`))?.motif).toBe("lien-ambigu");
  expect(retour(temoin.replace("#5,#7,#11", "#5,#11"))?.motif).toBe("niveau-non-concordant");
  expect(retour(temoin.replace("IFCDOOR", "IFCWINDOW"))?.motif).toBe("classe-discordante");
  expect(retour(temoin.replace("IFCDOOR", "IFCBEAM"))?.motif).toBe("baie-absente");
});

it("isole les doublons et les objets en surplus sans qualifier deux fois la même source", () => {
  const copie = temoin.replace("#10=", `#12=IFCDOOR(${g(7)},$,$,$,$,$,$,$,2100.,900.,$,$,$);#10=`);
  const bilan = qualifierBaiesIfc(copie, source);
  expect(bilan.lignes).toMatchObject([{ motif: "baie-dupliquee", largeur: null, hauteur: null }]);
  expect(bilan.surplus).toHaveLength(1);
  expect(qualifierBaiesIfc(temoin, []).surplus).toEqual(source);
  expect(qualifierBaiesIfc(temoin, [...source, ...source]).lignes.every(b => b.motif === "baie-dupliquee")).toBe(true);
});

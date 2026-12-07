import { describe, expect, it } from "vitest";
import { charpenteVide, lireCharpente } from "./barre-charpente-bois";

const s={entraxe:"600 mm",largeurChev:"6 cm",hauteurChev:"0,14 m",largeurPanne:"100",hauteurPanne:"200",provenance:" Témoin "};
describe("saisie charpente",()=>{
  it("aucune valeur implicite et unités saisies converties en mètres",()=>{
    expect(lireCharpente(charpenteVide())).toBeNull();
    expect(lireCharpente(s)).toEqual({entraxe:.6,chevron:[.06,.14],panne:[.1,.2],provenance:"Témoin"});
  });
  it("refuse cote non positive, incohérente ou provenance absente",()=>{
    for(const x of [{...s,entraxe:"0"},{...s,largeurChev:"-60"},{...s,hauteurPanne:"10 pieds"},{...s,provenance:"  "}])
      expect(lireCharpente(x)).toBeNull();
  });
});

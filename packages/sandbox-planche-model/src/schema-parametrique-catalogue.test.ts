import { describe,expect,it } from "vitest";
import { estFonctionSchema, FONCTIONS_SCHEMA, portSchemaCompatible, SIGNATURES_SCHEMA } from "./schema-parametrique-catalogue.js";
describe("ports des appels natifs du schéma",()=>{
  it("décrit exactement le registre natif, avec des ports uniques et l'optionnel en fin de signature",()=>{
    expect(Object.keys(SIGNATURES_SCHEMA)).toEqual([...FONCTIONS_SCHEMA]);
    for (const nom of FONCTIONS_SCHEMA){
      const ports=SIGNATURES_SCHEMA[nom].entrees;
      expect(new Set(ports.map(p=>p.id)).size).toBe(ports.length);
      const optionnel=ports.findIndex(p=>p.facultatif);
      if(optionnel>=0)expect(ports.slice(optionnel).every(p=>p.facultatif)).toBe(true);
    }
    expect(estFonctionSchema("selection")).toBe(true);
    for(const v of ["peindre","changerBalise","mettreAEchelle"])expect(estFonctionSchema(v)).toBe(false);
    for(const v of ["__proto__","constructor","script","pousser()",null,42])expect(estFonctionSchema(v)).toBe(false);
  });
  it("fait la différence entre les entrées natives et refuse les liaisons sans valeur",()=>{
    expect(SIGNATURES_SCHEMA.points.sortie).toBe("points");
    expect(SIGNATURES_SCHEMA.selection.sortie).toBe("entites");
    expect(SIGNATURES_SCHEMA.effacer.famille).toBe("geometrie");
    expect(portSchemaCompatible("cible","entites")).toBe(true);
    expect(portSchemaCompatible("cible","entite")).toBe(true);
    expect(portSchemaCompatible("point","points")).toBe(false);
    expect(portSchemaCompatible("cible","points")).toBe(false);
    expect(portSchemaCompatible("valeur","rien")).toBe(false);
  });
});

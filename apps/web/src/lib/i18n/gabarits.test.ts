import { describe, expect, it } from "vitest";
import { accord } from "@parcours/atelier-model";
import { CATALOGUE as ATELIER, t as tAtelier } from "../../modules/atelier/nouveau/messages";
import { CATALOGUE as PLANCHE, t as tPlanche } from "../../modules/sandbox/messages";
import { estSingulier, remplirGabarit } from "./gabarits";

describe("gabarits accordés `{n|objet|objets}`", () => {
  it("français : même règle que `accord` (0 et 1 au singulier)", () => {
    for (const n of [0, 1, 1.5, 2, 21, 1234]) expect(remplirGabarit("{n} {n|objet|objets}", { n: String(n) }, "fr")).toBe(accord(n, "objet"));
  });
  it("anglais : 1 seul au singulier", () => {
    expect([0, 1, 2].map((n) => remplirGabarit("{n} {n|object|objects}", { n: String(n) }, "en"))).toEqual(["0 objects", "1 object", "2 objects"]);
  });
  it("nombre écrit « fr-FR » lu avec ses espaces et sa virgule ; un texte ou un paramètre absent prend le pluriel", () => {
    expect(estSingulier((1234.5).toLocaleString("fr-FR"), "fr")).toBe(false);
    expect(estSingulier("1,5", "fr")).toBe(true);
    expect(estSingulier("1,5", "en")).toBe(false);
    expect(remplirGabarit("{n} {n|objet|objets}", {}, "fr")).toBe("{n} objets");
    expect(remplirGabarit("{n} {n|objet|objets}", { n: "" }, "fr")).toBe(" objets");
  });
  it("un nom de paramètre qui est aussi une méthode d'objet reste un paramètre absent ; une valeur non textuelle s'accorde", () => {
    expect(remplirGabarit("{toString} {toString|objet|objets} {constructor}", {}, "fr")).toBe("{toString} objets {constructor}");
    expect(remplirGabarit("{n} {n|objet|objets}", { n: 1 } as unknown as Record<string, string>, "fr")).toBe("1 objet");
  });
  it("une valeur qui contient des accolades n'est jamais relue comme un gabarit", () => {
    expect(remplirGabarit("« {nom} » : {n} {n|objet|objets}", { nom: "{n|a|b}", n: "1" }, "fr")).toBe("« {n|a|b} » : 1 objet");
  });
  it.each([["Planche", PLANCHE], ["Atelier", ATELIER]] as const)("%s : chaque nom accordé dépend d'un paramètre affiché, le même en français et en anglais", (_, c) => {
    const fautes: string[] = [];
    for (const langue of ["fr", "en"] as const) for (const [cle, texte] of Object.entries(c[langue])) {
      const accordes = [...texte.matchAll(/\{(\w+)\|([^|{}]*)\|([^|{}]*)\}/g)];
      for (const m of accordes) if (!texte.includes(`{${m[1]}}`) || !(c[langue === "fr" ? "en" : "fr"] as Record<string, string>)[cle]!.includes(`{${m[1]}}`)) fautes.push(`${langue} ${cle} : ${m[0]}`);
      if (/[{}]/.test(texte.replace(/\{\w+(?:\|[^|{}]*\|[^|{}]*)?\}/g, ""))) fautes.push(`${langue} ${cle} : gabarit mal formé`);
    }
    expect(fautes).toEqual([]);
  });
  it("exemples des deux catalogues", () => {
    expect(tPlanche("planche.controle.solides.ouverts", { ouverts: "1", objets: "4" }, "fr")).toBe("1 objet sur 4 n'est pas un solide fermé.");
    expect(tPlanche("planche.controle.solides.ouverts", { ouverts: "1", objets: "4" }, "en")).toBe("1 of 4 objects is not a closed solid.");
    expect(tPlanche("planche.garde-corps.nombre.poteaux", { nombre: "3" }, "fr")).toBe("soit 3 poteaux");
    expect(tPlanche("planche.etages.note.repete", { nombre: "1", nom: "Étage 2" }, "fr")).toBe("1 étage lié à Étage 2 créé.");
    expect(tPlanche("planche.affichage.reaffiche", { nombre: "0" }, "fr")).toBe("0 entité réaffichée.");
    expect(tPlanche("planche.affichage.reaffiche", { nombre: "0" }, "en")).toBe("0 entities unhidden.");
    expect(tAtelier("planche.aire.resultat", { valeur: "2 m²", nombre: "1" }, "fr")).toBe("Aire : 2 m² (1 face)");
  });
});

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import * as WebIfc from "web-ifc";

/** Noms des classes identifiées (IfcRoot et ses dérivées) des schémas de la version installée de web-ifc. */
function classesIfcRoot(): string[] {
  const noms = new Set<string>();
  for (const schema of [WebIfc.IFC2X3, WebIfc.IFC4, WebIfc.IFC4X3] as unknown as Record<string, unknown>[]) {
    const racine = schema["IfcRoot"] as { prototype: object };
    for (const [nom, classe] of Object.entries(schema))
      if (classe === racine || (typeof classe === "function" && classe.prototype instanceof (racine as never))) noms.add(nom.toUpperCase());
  }
  return [...noms].sort();
}

it("l'index IfcRoot de la Planche est celui de la version installée de web-ifc", () => {
  const source = readFileSync(new URL("../../../../packages/sandbox-planche-model/src/ifc-root.ts", import.meta.url), "utf8");
  const index = source.split("`")[1]!.trim().split(/\s+/);
  const attendu = classesIfcRoot();
  expect(attendu.length).toBeGreaterThan(300);
  // Une montée de web-ifc qui ajoute ou retire une classe demande de produire l'index à nouveau.
  expect({ manquantes: attendu.filter((n) => !index.includes(n)), enTrop: index.filter((n) => !attendu.includes(n)) }).toEqual({ manquantes: [], enTrop: [] });
  expect(index).toEqual(attendu);
});

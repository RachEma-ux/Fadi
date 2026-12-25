import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { attributionAvecMentions, lireMentionsLicence } from "./mentions-licence.js";

const docs = (d: string) => fileURLToPath(new URL(`../../../../../docs/geodata/${d}/`, import.meta.url));
const fiches = (d: string) => readdirSync(docs(d)).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(readFileSync(docs(d) + n, "utf8")));
const credits = [...fiches("sources").map((f) => f.version?.attribution), ...fiches("terrain").map((f) => f.attribution)]
  .filter((a): a is string => typeof a === "string");
const gedtm30 = credits.filter((a) => a.startsWith("GEDTM30"));
const copernicusDem = credits.filter((a) => /DLR e\.V\./.test(a));

it("complète chaque version tirée du modèle Copernicus avec les textes 6(b) et 6(c) de sa licence", () => {
  expect(copernicusDem.length).toBeGreaterThanOrEqual(4);
  for (const a of copernicusDem) {
    const produit = a.includes("GLO-90") ? "WorldDEM™-90" : "WorldDEM-30";
    const complet = attributionAvecMentions(a);
    expect(complet).toContain(`produced using Copernicus ${produit} © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved`);
    expect(complet).toContain(`The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus ${produit}`);
    // Limite des cartouches SVG et DXF.
    expect(complet.length).toBeLessThanOrEqual(500);
    // Une seconde lecture ne change rien.
    expect(attributionAvecMentions(complet)).toBe(complet);
  }
});

it("reprend mot pour mot la qualification archivée de la licence GLO-90", () => {
  const archive = JSON.parse(readFileSync(docs("sources") + "references/src-6a-qualification.json", "utf8"));
  const chercher = (x: unknown): Record<string, unknown> | null => {
    if (!x || typeof x !== "object") return null;
    if ("mention_donnees_adaptees" in x) return x as Record<string, unknown>;
    for (const v of Object.values(x)) { const t = chercher(v); if (t) return t; }
    return null;
  };
  const l = chercher(archive)!;
  const complet = attributionAvecMentions(copernicusDem.find((a) => a.includes("GLO-90"))!);
  expect(complet).toBe(`${l["mention_donnees_adaptees"]}. ${l["avis_non_responsabilite"]}.`);
});

it("dit que les données GEDTM30 sont modifiées, avec le lien de leur licence CC BY 4.0", () => {
  expect(gedtm30.length).toBeGreaterThanOrEqual(2);
  for (const a of gedtm30) {
    const complet = attributionAvecMentions(a);
    expect(complet).toContain("GEDTM30 © OpenGeoHub");
    expect(complet).toContain("https://creativecommons.org/licenses/by/4.0/");
    expect(complet).toContain("données modifiées par Fadi");
    expect(complet.length).toBeLessThanOrEqual(500);
    expect(attributionAvecMentions(complet)).toBe(complet);
  }
});

it("laisse les autres crédits et les valeurs absentes tels quels", () => {
  for (const a of credits.filter((x) => !copernicusDem.includes(x) && !gedtm30.includes(x))) expect(attributionAvecMentions(a)).toBe(a);
  expect(attributionAvecMentions(null)).toBeNull();
});

it("refuse une fiche de licence incomplète", () => {
  const d = mkdtempSync(join(tmpdir(), "licences-"));
  expect(lireMentionsLicence(d).size).toBe(0);
  mkdirSync(join(d, "licences"));
  writeFileSync(join(d, "licences", "x.json"), JSON.stringify({ schema: "geodata-mentions-licence/1", mentions: [{ mentionAdaptee: "m", avis: "", complement: null, attributionsCouvertes: ["a"] }] }));
  expect(() => lireMentionsLicence(d)).toThrow(/incomplète/);
});

/**
 * Dates affichées par GeoData : jamais dans la langue du navigateur. Le module n'importe pas la langue de Fadi : il écrit
 * jour, mois, année et l'heure suisse (`heureSuisse`), qui se lisent de même en français et en anglais.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { heureSuisse } from "./contexte-osm-ops";

const RACINE = dirname(fileURLToPath(import.meta.url));
const sources = (dossier: string): string[] => readdirSync(dossier).flatMap((n) => {
  const p = join(dossier, n);
  return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
});
/** Date écrite sans paramètre régional, ou avec celui du navigateur ; même repérage que la Planche. */
const SANS_LANGUE = /(?:toLocale(?:Date|Time)String|DateTimeFormat|new Date\([^()]*(?:\([^()]*\))?[^()]*\)\.toLocaleString)\(\s*(?:undefined|\)|\{|\[\])/;

describe("dates de GeoData, hors de la langue du navigateur", () => {
  it("un instant se lit jour, mois, année, à l'heure suisse", () => {
    expect([heureSuisse("2026-12-10T09:00:00Z"), heureSuisse("2026-07-10T22:30:00Z")]).toEqual(["10.12.2026 10:00", "11.07.2026 00:30"]);
  });
  it("le repérage voit une date sans langue et laisse passer les autres", () => {
    for (const l of ["new Date(x.le).toLocaleString()", "d.toLocaleDateString(undefined, {})", "new Intl.DateTimeFormat({})"]) expect(SANS_LANGUE.test(l), l).toBe(true);
    for (const l of ['d.toLocaleDateString("fr-CH", {})', "heureSuisse(x.le)", "n.toLocaleString(NOMBRES)"]) expect(SANS_LANGUE.test(l), l).toBe(false);
  });
  it("aucune date du module ne suit la langue du navigateur", () => {
    const fautes = sources(RACINE).flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, i) => (SANS_LANGUE.test(l) ? [`${relative(RACINE, f)}:${i + 1}`] : [])));
    expect(fautes).toEqual([]);
  });
});

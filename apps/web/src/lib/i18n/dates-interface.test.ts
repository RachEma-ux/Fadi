/**
 * Dates affichées : dans la langue de Fadi (`LOCALE`), jamais dans celle du navigateur. Sans paramètre régional,
 * « 12/10/2026, 10:00 AM » se lit comme le 12 octobre en français. Portée : la Planche et les sites communs.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { dateHeure, jour } from "../../modules/sandbox/planche/panneau-publication";

const RACINE = join(__dirname, "..", "..");
const sources = (dossier: string): string[] => readdirSync(dossier).flatMap((n) => {
  const p = join(dossier, n);
  return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
});
/** Date écrite sans paramètre régional, ou avec celui du navigateur. */
const SANS_LANGUE = /(?:toLocale(?:Date|Time)String|DateTimeFormat|new Date\([^()]*(?:\([^()]*\))?[^()]*\)\.toLocaleString)\(\s*(?:undefined|\)|\{|\[\])/;

describe("dates d'interface dans la langue de Fadi", () => {
  it("la date d'une publication se lit jour, mois, année, à l'heure suisse", () => {
    expect(dateHeure("2026-12-10T09:00:00Z")).toBe("10/12/2026 10:00");
    expect(jour("2026-12-10")).toBe("10/12/2026");
    expect(jour("2026-12-10T23:30:00Z")).toBe("11/12/2026");
  });
  it("le repérage distingue la langue de Fadi de celle du navigateur", () => {
    for (const l of ["new Date(x).toLocaleString()", "new Date(d.date).toLocaleDateString(undefined, {})", "new Intl.DateTimeFormat({})", "new Date(f(x)).toLocaleString(undefined)"]) expect(SANS_LANGUE.test(l), l).toBe(true);
    for (const l of ["new Date(x).toLocaleString(LOCALE)", "d.toLocaleDateString(LOCALE)", "new Intl.DateTimeFormat(\"en-CA\", {})"]) expect(SANS_LANGUE.test(l), l).toBe(false);
  });
  it("aucune date de la Planche ni des sites ne suit la langue du navigateur", () => {
    const fautes = ["modules/sandbox", "lib/sites"].flatMap((d) => sources(join(RACINE, d))).flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((l, i) => (SANS_LANGUE.test(l) ? [`${relative(RACINE, f)}:${i + 1}`] : [])));
    expect(fautes).toEqual([]);
  });
});

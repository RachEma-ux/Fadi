import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ICI = import.meta.dirname;
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Feuilles de style atteintes depuis un module, chargements à l'ouverture compris. */
function stylesAtteints(depart: string): Set<string> {
  const vus = new Set<string>(), styles = new Set<string>(), pile = [depart];
  for (let f = pile.pop(); f; f = pile.pop()) {
    if (vus.has(f)) continue;
    vus.add(f);
    if (f.endsWith(".css")) { styles.add(relative(ICI, f)); continue; }
    for (const [, chemin] of sansCommentaires(f).matchAll(/(?:from\s+|import\s+|import\()"(\.[^"]+)"/g)) {
      const base = resolve(dirname(f), chemin!);
      const cible = [base, `${base}.tsx`, `${base}.ts`, join(base, "index.ts")].find((c) => /\.\w+$/.test(c) && existsSync(c));
      if (cible) pile.push(cible);
    }
  }
  return styles;
}

describe("Styles de Studio 05 (PRJ-286)", () => {
  const liste = [...readFileSync(join(ICI, "styles.ts"), "utf8").matchAll(/^import "(.+)";$/gm)].map(([, c]) => c!.replace(/^\.\//, ""));

  it("lit d'avance les styles de chaque onglet chargé à l'ouverture", () => {
    const atteints = [...stylesAtteints(join(ICI, "AnalyseSites.tsx"))];
    expect(atteints.length).toBeGreaterThan(15);
    // Styles de GeoData, lus par son entrée publique seulement : aucune règle commune avec Studio 05, l'ordre n'y change rien.
    const deGeodata = atteints.filter((c) => c.startsWith("../../geodata/"));
    expect(atteints.filter((c) => !liste.includes(c) && !deGeodata.includes(c))).toEqual([]);
    const regles = (c: string) => readFileSync(join(ICI, c), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const c of deGeodata) for (const [, selecteur] of regles(c).matchAll(/(?:^|\})\s*([^@{}]+)\{/g)) for (const un of selecteur!.split(",")) expect(un, c).toContain(".gd-");
    for (const c of liste) expect(regles(c), c).not.toMatch(/\.gd-(?:diagramme|feuille|credits|reperes)/);
  });

  it("garde le socle en dernier : ses règles l'emportent à force égale", () => {
    expect(liste.at(-1)).toBe("analyse-sites.css");
  });
});

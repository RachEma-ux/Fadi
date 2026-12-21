import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * G25. Un format de contrat (préfixes geodata. , geodata- et geospatial-, suivis de /N) est déclaré par un seul module du paquet ;
 * les autres modules importent sa constante. Deux contrats ne partagent jamais la même chaîne de format.
 */
const SRC = dirname(fileURLToPath(import.meta.url));
const FORMAT = /["'`](geo(?:data|spatial)[.-][a-z0-9.-]+\/\d+)["'`]/g;

function modules(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return modules(chemin);
    return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [chemin] : [];
  });
}

/** Retire les commentaires : un format cité en documentation n'est pas une déclaration. */
const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("G25 — formats de contrats GeoData", () => {
  it("chaque format est déclaré par un seul module", () => {
    const declarants = new Map<string, Set<string>>();
    for (const f of modules(SRC)) {
      for (const m of sansCommentaires(readFileSync(f, "utf8")).matchAll(FORMAT)) {
        const s = declarants.get(m[1]!) ?? new Set<string>();
        s.add(relative(SRC, f));
        declarants.set(m[1]!, s);
      }
    }
    expect(declarants.size).toBeGreaterThanOrEqual(6);
    const multiples = [...declarants].filter(([, s]) => s.size > 1).map(([format, s]) => `${format} : ${[...s].join(", ")}`);
    expect(multiples).toEqual([]);
    expect([...declarants.get("geodata.enveloppe-site/1")!]).toEqual(["contrats.ts"]);
    expect([...declarants.get("geodata.reference-site/2")!]).toEqual(["reference-etude.ts"]);
  });
});

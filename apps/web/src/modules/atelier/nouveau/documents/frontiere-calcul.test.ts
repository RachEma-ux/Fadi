/**
 * Compute Engine, lot B8.2c : le module Atelier se branche sur les calculs hors du fil principal par les primitives
 * neutres de `lib/calcul` (hôte, protocole, clé), jamais par le code d'un autre module (Studio, Sandbox, GeoData).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ATELIER = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = resolve(ATELIER, "../..");
const fichiers = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? fichiers(p) : [p]; });
const sources = fichiers(ATELIER).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));
const imports = (f: string) => [...readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
const cible = (f: string, i: string) => relative(SRC, resolve(dirname(f), i)).split(sep).join("/");

describe("B8.2c : frontière du module Atelier", () => {
  it("le module existe et la génération des documents passe par lib/calcul", () => {
    expect(sources.length).toBeGreaterThan(20);
    const client = sources.find((f) => f.endsWith(join("documents", "generation-client.ts")))!;
    expect(imports(client).filter((i) => i.startsWith(".")).map((i) => cible(client, i))).toEqual(expect.arrayContaining(["lib/calcul/hote-worker", "lib/calcul/protocole-worker", "lib/calcul/cle-calcul"]));
  });

  it("aucun import des modules Studio, Sandbox ou GeoData", () => {
    const ecarts = sources.flatMap((f) => imports(f).filter((i) => i.startsWith(".") && /^modules\/(studio|sandbox|geodata)(\/|$)/.test(cible(f, i))).map((i) => `${relative(ATELIER, f)} → ${i}`));
    expect(ecarts).toEqual([]);
  });
});

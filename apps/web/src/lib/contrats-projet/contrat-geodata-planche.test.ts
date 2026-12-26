/** STU-815 : le contrat écrit entre GeoData et la Planche cite exactement les adresses que le code appelle. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(import.meta.dirname, "../..");
const CONTRAT = resolve(SRC, "../../../docs/workstreams/geodata/CONTRAT-GEODATA-PLANCHE.md");

const fichiers = (dossier: string): string[] => readdirSync(dossier).flatMap((nom) => {
  const chemin = join(dossier, nom);
  return statSync(chemin).isDirectory() ? fichiers(chemin) : /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : [];
});
const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const normale = (adresse: string) => adresse.replace(/\?.*$/, "").replace(/\$\{[^}]*\}+/g, ":id").replace(/\/$/, "");

/** Adresses GeoData appelées : constantes `ADRESSE_*`, seules ou prolongées dans un gabarit, et adresses en toutes lettres. */
function adressesAppelees(codes: readonly string[]): string[] {
  const racines = new Map<string, string>();
  for (const code of codes) for (const m of code.matchAll(/const (ADRESSE_\w+) = "(\/geodata\/api[^"]*)"/g)) racines.set(m[1]!, m[2]!);
  const vues = new Set<string>();
  for (const code of codes) {
    const usages = code.replace(/const ADRESSE_\w+ = "[^"]*"/g, "");
    for (const [nom, racine] of racines) {
      for (const m of usages.matchAll(new RegExp(`\\$\\{${nom}\\}([^\`]*)\``, "g"))) vues.add(normale(racine + m[1]!));
      if (new RegExp(`(?:appel|fetch|demander|lire)\\w*\\(${nom}\\b`).test(usages)) vues.add(racine);
    }
    for (const m of usages.matchAll(/["`](\/geodata\/api[^"`]*)["`]/g)) vues.add(normale(m[1]!));
  }
  return [...vues].sort();
}

describe("Contrat entre GeoData et la Planche", () => {
  const codes = ["modules/sandbox", "lib/contrats-projet"].flatMap((d) => fichiers(join(SRC, d))).map((f) => sansCommentaires(readFileSync(f, "utf8")));
  const texte = readFileSync(CONTRAT, "utf8");
  const citees = [...texte.matchAll(/^\| `(?:GET|POST) (\/geodata\/api[^`]*)`/gm)].map((m) => m[1]!).sort();

  it("cite chaque adresse appelée, et aucune autre", () => {
    expect(citees).toEqual(adressesAppelees(codes));
  });

  it("reste une lecture : la Planche n'envoie ni PUT, ni PATCH, ni DELETE à GeoData", () => {
    const clients = codes.filter((c) => /ADRESSE_\w+ = "\/geodata\/api/.test(c));
    expect(clients.length).toBeGreaterThan(3);
    for (const c of clients) expect(c).not.toMatch(/method:\s*"(?:PUT|PATCH|DELETE)"/);
  });

  it("voit une adresse nouvelle", () => {
    expect(adressesAppelees(['const ADRESSE_X = "/geodata/api/x"; appel(ADRESSE_X); appel(`${ADRESSE_X}/${encodeURIComponent(id)}/y?z=${n}`);']))
      .toEqual(["/geodata/api/x", "/geodata/api/x/:id/y"]);
  });
});

/** Sort des tables à la suppression d'un projet : le registre couvre tout ce que les fichiers SQL effacent en cascade. */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RACINES, SORTS } from "./projet-suppression-tables.js";

const DB = fileURLToPath(new URL("../db/", import.meta.url));
const fichiers = [`${DB}init.sql`, ...readdirSync(`${DB}migrations`).filter((f) => f.endsWith(".sql")).sort().map((f) => `${DB}migrations/${f}`)];

interface Cle { enfant: string; parent: string; colonnes: string[]; cascade: boolean }

const nom = (n: string) => n.replace(/"/g, "").replace(/^public\./, "");
/** Colonne d'une clé écrite en ligne : premier mot après la dernière virgule, ou la parenthèse qui ouvre la table. */
function colonneEnLigne(avant: string): string {
  let i = avant.length, profondeur = 0;
  while (i > 0) {
    const c = avant[i - 1];
    if (c === ")") profondeur++;
    else if (c === "(" && profondeur-- === 0) break;
    else if (c === "," && profondeur === 0) break;
    i--;
  }
  return /^(?:ADD\s+(?:COLUMN\s+)?(?:IF NOT EXISTS\s+)?)?([\w"]+)/i.exec(avant.slice(i).trim())?.[1] ?? "?";
}
/** Clés étrangères écrites dans un texte SQL, en ligne, en contrainte de table ou ajoutées par ALTER TABLE. */
export function clesEtrangeres(source: string): Cle[] {
  const texte = source.replace(/--[^\n]*/g, "");
  const cles: Cle[] = [];
  const entetes = [...texte.matchAll(/\b(?:CREATE TABLE(?: IF NOT EXISTS)?|ALTER TABLE(?: IF EXISTS)?(?: ONLY)?)\s+([\w."]+)/gi)];
  entetes.forEach((e, i) => {
    const corps = texte.slice(e.index + e[0].length, entetes[i + 1]?.index ?? texte.length).split(";")[0]!;
    for (const r of corps.matchAll(/\bREFERENCES\s+([\w."]+)\s*(?:\([^)]*\))?((?:\s+(?:ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO ACTION|SET NULL|SET DEFAULT)|MATCH\s+\w+))*)/gi)) {
      const avant = corps.slice(0, r.index);
      const composee = /FOREIGN KEY\s*\(([^)]*)\)\s*$/i.exec(avant);
      const enLigne = colonneEnLigne(avant);
      cles.push({ enfant: nom(e[1]!), parent: nom(r[1]!), colonnes: (composee ? composee[1]!.split(",") : [enLigne]).map((c) => nom(c.trim())), cascade: /ON\s+DELETE\s+CASCADE/i.test(r[2]!) });
    }
  });
  return cles;
}

const cles = fichiers.flatMap((f) => clesEtrangeres(readFileSync(f, "utf8")));
const cascade = new Set<string>(RACINES);
for (let avant = 0; avant !== cascade.size;) {
  avant = cascade.size;
  for (const c of cles) if (c.cascade && cascade.has(c.parent)) cascade.add(c.enfant);
}
cascade.delete("projects");
// Ancienne table des partages : une vue la remplace depuis la participation.
cascade.delete("project_members");

describe("suppression d'un projet : sort de chaque table", () => {
  it("lit les clés écrites en ligne, en contrainte et par ajout", () => {
    expect(clesEtrangeres(`CREATE TABLE a (id text, p text NOT NULL REFERENCES projects (id) ON DELETE CASCADE, FOREIGN KEY (x, y) REFERENCES b (x, y) ON DELETE CASCADE);
      ALTER TABLE c ADD COLUMN IF NOT EXISTS u text REFERENCES users(id) ON DELETE SET NULL; -- REFERENCES faux(id)`)).toEqual([
      { enfant: "a", parent: "projects", colonnes: ["p"], cascade: true },
      { enfant: "a", parent: "b", colonnes: ["x", "y"], cascade: true },
      { enfant: "c", parent: "users", colonnes: ["u"], cascade: false },
    ]);
  });

  it("toute table effacée avec un projet a un sort déclaré", () => {
    expect(cascade.size).toBeGreaterThan(90);
    expect([...cascade].filter((t) => !SORTS[t]).map((t) => `« ${t} » : à déclarer dans projet-suppression-tables.ts (auteurs, acteurs, cites ou raison)`)).toEqual([]);
  });

  it("toute colonne qui désigne un compte est classée", () => {
    const manques = cles.filter((c) => c.parent === "users" && SORTS[c.enfant]).flatMap((c) => {
      const s = SORTS[c.enfant]!, connues = [...(s.auteurs ?? []), ...(s.acteurs ?? []), ...(s.cites ?? [])];
      return c.colonnes.filter((x) => !connues.includes(x)).map((x) => `« ${c.enfant}.${x} » : auteurs, acteurs ou cites`);
    });
    expect([...new Set(manques)]).toEqual([]);
  });

  it("une table sans auteur contrôlé dit pourquoi, et chaque chemin mène au projet", () => {
    for (const [table, s] of Object.entries(SORTS)) {
      if (!s.auteurs?.length && !s.acteurs?.length) expect(s.raison, table).toBeTruthy();
      expect(s.par.length, table).toBeGreaterThan(0);
      for (const [parent] of s.par) if (parent !== "") expect(SORTS[parent], `${table} suit ${parent}`).toBeDefined();
    }
  });
});

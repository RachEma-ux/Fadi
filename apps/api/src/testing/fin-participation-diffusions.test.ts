/**
 * Toute fin ou suspension de participation referme les paquets diffusés au membre, par une seule fonction
 * (`fermerDiffusions`, docs/planche/lots/c5-emission-diffusion.md). Un nouveau chemin qui l'oublie échoue ici avec son nom.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
const sources = readdirSync(RACINE, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !/^(testing|test-helpers)\//.test(f))
  .map((f) => ({ nom: relative(RACINE, join(RACINE, f)), lignes: readFileSync(join(RACINE, f), "utf8").split("\n") }));

/** Fin d'une fiche de contact sans compte, remplacée par celle du membre : rien ne lui est diffusé, le membre garde ses paquets. */
const CONTACT_REMPLACE = "lib/project-invitations-db.ts";
/** Lignes qui suivent une écriture, dans la même transaction. */
const PORTEE = 25;
const FIN = /update\(projectParticipations\)\s*\.set\(\{ status: (?:"terminee"|"suspendue"|input\.to)|update\(users\)\.set\(\{ status: "suspended"|\.set\(\{ status: "terminee", endsOn: sql`greatest/;

it("chaque fin ou suspension de participation referme les diffusions du membre", () => {
  const chemins: string[] = [], oublis: string[] = [];
  for (const { nom, lignes } of sources) lignes.forEach((l, i) => {
    if (!FIN.test(l)) return;
    chemins.push(nom);
    if (nom === CONTACT_REMPLACE) return expect(lignes.slice(i, i + 4).join("\n")).toContain('reason: "remplacee"');
    if (!lignes.slice(i, i + PORTEE).some((x) => /await fermerDiffusions\(/.test(x))) oublis.push(`${nom}:${i + 1}`);
  });
  expect(oublis).toEqual([]);
  expect([...new Set(chemins)].sort()).toEqual(["lib/participants-db.ts", "lib/project-access-db.ts", "lib/project-invitations-db.ts", "routes/admin/index.ts"]);
});

it("une seule fonction referme les diffusions hors de l'écran de diffusion", () => {
  const ecritures = sources.filter(({ lignes }) => lignes.some((l) => /UPDATE sandbox_diffusions_c5/.test(l))).map((s) => s.nom).sort();
  expect(ecritures).toEqual(["lib/fin-participation.ts", "lib/planche-c3-c5-diffusion.ts"]);
});

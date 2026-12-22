import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { arreterImportAuto, bilanImport, chargementsRefuses, etatImportAuto, IMPORT_DEJA_EN_COURS, lancerImportAuto } from "./import-auto.js";

const attendreFin = async () => {
  for (let i = 0; i < 100 && etatImportAuto().etat === "en-cours"; i++) await new Promise((r) => setTimeout(r, 50));
  return etatImportAuto();
};

describe("import automatique des données GeoData au déploiement (D-GD-23)", () => {
  it("GEODATA_IMPORT_AUTO=non (recettes, tests) ou GeoData fermé : rien n'est lancé", () => {
    lancerImportAuto({ GEODATA_IMPORT_AUTO: "non" }, "/inexistant.js");
    expect(etatImportAuto()).toMatchObject({ etat: "desactive", message: expect.stringContaining("GEODATA_IMPORT_AUTO=non") });
  });
  it("outil absent : échec déclaré, jamais un import silencieux", () => {
    lancerImportAuto({ GEODATA_IMPORT_AUTO_PAR: "donnees@example.test" }, "/inexistant.js");
    expect(etatImportAuto()).toMatchObject({ etat: "echec", message: expect.stringContaining("absent") });
    lancerImportAuto({}, "/inexistant.js");
    expect(etatImportAuto()).toMatchObject({ etat: "echec", message: expect.stringContaining("absent") });
  });
  it("lance la chaîne d'import (--fiche toutes, préparateur et publieur), en tire un bilan ; un échec garde la dernière erreur", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "gd-auto-"));
    const ok = join(dossier, "ok.mjs");
    writeFileSync(ok, `const a = process.argv.slice(2).join(" ");
if (a !== "--exclusif --archiver --fiche toutes --preparateur donnees@example.test --publier-par donnees@example.test") { console.error("arguments : " + a); process.exit(2); }
console.log("Archive des fichiers : 2 ajouté(s), 0 modifié(s), 5 inchangé(s), 0 retiré(s).\\nVersion préparée : gdver_1 (couche c, 2 objets)\\nVersion gdver_1 publiée par donnees@example.test.\\nVersion déjà présente (même source, empreinte identique) : gdver_0 (publiee) ; aucune nouvelle version.\\nRetrait : osm-mar-villes (gdver_9) — remplacée");`);
    lancerImportAuto({ GEODATA_IMPORT_AUTO_PAR: "donnees@example.test" }, ok);
    expect(etatImportAuto().etat).toBe("en-cours");
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: "Archive des fichiers : 2 ajouté(s), 0 modifié(s), 5 inchangé(s), 0 retiré(s). 1 version(s) préparée(s), 1 publiée(s), 1 retirée(s), 1 fiche(s) déjà en base." });
    const ko = join(dossier, "ko.mjs");
    writeFileSync(ko, `console.error("Publication bloquée (droits enregistrés ou contrôles)"); process.exit(1);`);
    lancerImportAuto({ GEODATA_IMPORT_AUTO_PAR: "donnees@example.test" }, ko);
    expect(await attendreFin()).toMatchObject({ etat: "echec", message: expect.stringContaining("Publication bloquée") });
  });
  it("sans réglage (D-GD-29) : archive des fichiers et import de toutes les fiches par la livraison, sans compte", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "gd-livraison-"));
    const script = join(dossier, "livraison.mjs");
    writeFileSync(script, `const a = process.argv.slice(2).join(" ");
if (a !== "--exclusif --archiver --fiche toutes --livraison") { console.error("arguments : " + a); process.exit(2); }
console.log("Archive des fichiers : 121 ajouté(s), 0 modifié(s), 0 inchangé(s), 0 retiré(s).\\nVersion préparée : gdver_1 (couche c, 2 objets)\\nVersion gdver_1 publiée par la livraison.");`);
    lancerImportAuto({}, script);
    expect(etatImportAuto().message).toContain("par la livraison");
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: "Archive des fichiers : 121 ajouté(s), 0 modifié(s), 0 inchangé(s), 0 retiré(s). 1 version(s) préparée(s), 1 publiée(s), 0 retirée(s), 0 fiche(s) déjà en base." });
  });
  it("arrêt de l'API : l'import en cours est arrêté avec elle, l'état le dit et la fermeture de l'enfant ne le réécrit pas", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "gd-arret-"));
    const script = join(dossier, "long.mjs");
    writeFileSync(script, `setTimeout(() => console.log("Version préparée : tard"), 20_000);`);
    lancerImportAuto({}, script);
    expect(etatImportAuto().etat).toBe("en-cours");
    arreterImportAuto();
    expect(etatImportAuto()).toMatchObject({ etat: "echec", message: expect.stringContaining("arrêt de l'API") });
    await new Promise((r) => setTimeout(r, 400));
    expect(etatImportAuto()).toMatchObject({ etat: "echec", message: expect.stringContaining("arrêt de l'API") });
    arreterImportAuto(); // plus d'enfant : sans effet
  });
  it("réglage qui n'est pas une adresse : ignoré et signalé, l'import se fait quand même par la livraison", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "gd-regl-"));
    const script = join(dossier, "livraison.mjs");
    writeFileSync(script, `const a = process.argv.slice(2).join(" ");
if (a !== "--exclusif --archiver --fiche toutes --livraison") { console.error("arguments : " + a); process.exit(2); }
console.log("Archive des fichiers : 0 ajouté(s), 0 modifié(s), 121 inchangé(s), 0 retiré(s).");`);
    lancerImportAuto({ GEODATA_IMPORT_AUTO_PAR: "<adresse du compte GeoData>" }, script);
    expect(etatImportAuto()).toMatchObject({ etat: "en-cours", message: expect.stringContaining("ignoré") });
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: expect.stringContaining("ignoré (pas une adresse de courriel) : import par la livraison") });
  });
  it("bilan : compte les lignes du journal de la chaîne d'import", () => {
    expect(bilanImport("")).toBe("0 version(s) préparée(s), 0 publiée(s), 0 retirée(s), 0 fiche(s) déjà en base.");
  });
  it("un chargement refusé rend l'import « incomplet » : nommé dans l'état, avec son motif au journal seulement (ASP-L16-1)", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "gd-refus-"));
    const script = join(dossier, "refus.mjs");
    // Le refus est écrit tôt, puis noyé sous d'autres lignes : il ne se perd pas avec le début des erreurs.
    writeFileSync(script, `console.error("Catalogue du globe non chargé : la révision 1 est déjà rangée avec un autre contenu");
for (let i = 0; i < 300; i++) console.error("Avertissement sans refus, ligne " + i + ".".repeat(40));
console.log("Version préparée : gdver_1");`);
    const journal = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      lancerImportAuto({}, script);
      const fin = await attendreFin();
      expect(fin.etat).toBe("incomplet");
      expect(fin.message).toContain("1 version(s) préparée(s)");
      expect(fin.message).toContain("Refusé : Catalogue du globe non chargé ; motif au journal du serveur.");
      expect(fin.message).not.toContain("autre contenu");
      expect(JSON.parse(String(journal.mock.calls.at(-1)?.[0]))).toMatchObject({
        level: "error", etat: "incomplet", refus: ["Catalogue du globe non chargé : la révision 1 est déjà rangée avec un autre contenu"],
      });
    } finally {
      journal.mockRestore();
    }
  });
  it("reconnaît chaque refus écrit par la chaîne d'import", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../../db/geodata-reference.ts", import.meta.url), "utf8");
    const lignes = [...source.matchAll(/console\.error\(`([^`]*(?:non chargée?s?|Retrait refusé)[^`]*)`\)/g)].map((m) => m[1]!.replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, "x"));
    expect(lignes.length).toBeGreaterThanOrEqual(9);
    for (const ligne of lignes) expect(chargementsRefuses(ligne), ligne).toHaveLength(1);
  });
  it("BD-8.1 : une autre instance tient le verrou de l'import automatique — rien n'est importé, l'état le dit", async () => {
    expect(bilanImport(`${IMPORT_DEJA_EN_COURS}\n`)).toBe(IMPORT_DEJA_EN_COURS);
    const dossier = mkdtempSync(join(tmpdir(), "gd-verrou-"));
    const script = join(dossier, "occupe.mjs");
    writeFileSync(script, `if (process.argv[2] !== "--exclusif") process.exit(2); console.log(${JSON.stringify(IMPORT_DEJA_EN_COURS)});`);
    lancerImportAuto({}, script);
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: IMPORT_DEJA_EN_COURS });
  });
  it("BD-8.1 : même texte dans la chaîne d'import et dans le bilan de l'import automatique", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../../db/geodata-reference.ts", import.meta.url), "utf8");
    expect(source).toContain(`export const IMPORT_DEJA_EN_COURS = ${JSON.stringify(IMPORT_DEJA_EN_COURS)};`);
    // Recherche, écriture et publication d'une version : une transaction, sous un verrou par source (constat B1).
    expect(source).toMatch(/BEGIN"\);\s*await client\.query\("SELECT pg_advisory_xact_lock\(hashtext\(\$1\)\)", \[`geodata_import:\$\{fiche\.cle\}`\]\);/);
    expect(source).toContain("pg_try_advisory_lock(hashtext($1))");
  });
});

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { arreterImportAuto, bilanImport, etatImportAuto, IMPORT_DEJA_EN_COURS, lancerImportAuto } from "./import-auto.js";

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
console.log("Archive des fichiers : 2 ajoutés, 0 modifié, 5 inchangés, 0 retiré.\\nVersion préparée : gdver_1 (couche c, 2 objets)\\nVersion gdver_1 publiée par donnees@example.test.\\nVersion déjà présente (même source, empreinte identique) : gdver_0 (publiee) ; aucune nouvelle version.\\nRetrait : osm-mar-villes (gdver_9) — remplacée");`);
    lancerImportAuto({ GEODATA_IMPORT_AUTO_PAR: "donnees@example.test" }, ok);
    expect(etatImportAuto().etat).toBe("en-cours");
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: "Archive des fichiers : 2 ajoutés, 0 modifié, 5 inchangés, 0 retiré. 1 version préparée, 1 publiée, 1 retirée, 1 fiche déjà en base." });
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
console.log("Archive des fichiers : 121 ajoutés, 0 modifié, 0 inchangé, 0 retiré.\\nVersion préparée : gdver_1 (couche c, 2 objets)\\nVersion gdver_1 publiée par la livraison.");`);
    lancerImportAuto({}, script);
    expect(etatImportAuto().message).toContain("par la livraison");
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: "Archive des fichiers : 121 ajoutés, 0 modifié, 0 inchangé, 0 retiré. 1 version préparée, 1 publiée, 0 retirée, 0 fiche déjà en base." });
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
console.log("Archive des fichiers : 0 ajouté, 0 modifié, 121 inchangés, 0 retiré.");`);
    lancerImportAuto({ GEODATA_IMPORT_AUTO_PAR: "<adresse du compte GeoData>" }, script);
    expect(etatImportAuto()).toMatchObject({ etat: "en-cours", message: expect.stringContaining("ignoré") });
    expect(await attendreFin()).toMatchObject({ etat: "termine", message: expect.stringContaining("ignoré (pas une adresse de courriel) : import par la livraison") });
  });
  it("bilan : compte les lignes du journal de la chaîne d'import", () => {
    expect(bilanImport("")).toBe("0 version préparée, 0 publiée, 0 retirée, 0 fiche déjà en base.");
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

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { empreinteDerive, viderEmpreintesDerives } from "./empreinte-derive.js";
import { empreinteFichier } from "./stockage.js";

// Revue K1, P3-3 : une grille en plusieurs lots ne rehache plus le dérivé entier à chaque lot.
describe("empreinte d'un dérivé terrain gardée par inode, taille et ctime", () => {
  let dossier = "", chemin = "", calculs = 0;
  const compter = (c: string) => { calculs++; return empreinteFichier(c); };
  beforeEach(() => {
    viderEmpreintesDerives();
    calculs = 0;
    dossier = mkdtempSync(join(tmpdir(), "k1-derive-"));
    chemin = join(dossier, "altitude.tif");
    writeFileSync(chemin, Buffer.alloc(4096, 1));
  });
  afterEach(() => rmSync(dossier, { recursive: true, force: true }));

  it("quatre lots sur le même fichier : un seul hachage, même empreinte", async () => {
    const attendue = (await empreinteFichier(chemin)).empreinte;
    for (let i = 0; i < 4; i++) expect(await empreinteDerive(chemin, await stat(chemin, { bigint: true }), compter)).toBe(attendue);
    expect(calculs).toBe(1);
  });

  it("une réécriture du fichier, même de taille égale, force un nouveau hachage", async () => {
    const premiere = await empreinteDerive(chemin, await stat(chemin, { bigint: true }), compter);
    await new Promise(r => setTimeout(r, 20));
    writeFileSync(chemin, Buffer.alloc(4096, 2));
    const seconde = await empreinteDerive(chemin, await stat(chemin, { bigint: true }), compter);
    expect(calculs).toBe(2);
    expect(seconde).not.toBe(premiere);
    expect(seconde).toBe((await empreinteFichier(chemin)).empreinte);
  });

  it("un fichier modifié pendant le hachage n'est pas mis en cache", async () => {
    const avant = await stat(chemin, { bigint: true });
    await empreinteDerive(chemin, avant, async c => {
      const r = await compter(c);
      await new Promise(res => setTimeout(res, 20));
      writeFileSync(chemin, Buffer.alloc(4096, 3));
      return r;
    });
    await empreinteDerive(chemin, avant, compter);
    expect(calculs).toBe(2);
  });
});

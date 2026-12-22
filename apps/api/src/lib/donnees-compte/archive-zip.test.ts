import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, inflateRawSync } from "node:zlib";
import { afterAll, describe, expect, it, vi } from "vitest";
import { ArchiveZip } from "./archive-zip.js";
import { lisezMoi, nomDansArchive, sansAcces } from "./contenu.js";

const dossier = mkdtempSync(join(tmpdir(), "zip-"));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

/** Lecteur indépendant de l'écrivain : part de la fin du fichier, suit l'index, ZIP64 compris. */
function lire(b: Buffer): Map<string, Buffer> {
  const fin = b.length - 22;
  expect(b.readUInt32LE(fin)).toBe(0x06054b50);
  let n = b.readUInt16LE(fin + 10);
  let p = b.readUInt32LE(fin + 16);
  if (b.length > 42 && b.readUInt32LE(fin - 20) === 0x07064b50) {
    const z = Number(b.readBigUInt64LE(fin - 12));
    expect(b.readUInt32LE(z)).toBe(0x06064b50);
    n = Number(b.readBigUInt64LE(z + 32));
    p = Number(b.readBigUInt64LE(z + 48));
  }
  const out = new Map<string, Buffer>();
  for (let i = 0; i < n; i++) {
    expect(b.readUInt32LE(p)).toBe(0x02014b50);
    const [crc, z, taille, nom, extra] = [b.readUInt32LE(p + 16), b.readUInt32LE(p + 20), b.readUInt32LE(p + 24), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30)];
    const titre = b.toString("utf8", p + 46, p + 46 + nom);
    const debut = extra ? Number(b.readBigUInt64LE(p + 46 + nom + 4)) : b.readUInt32LE(p + 42);
    expect([b.readUInt32LE(debut), b.readUInt32LE(debut + 14), b.readUInt32LE(debut + 18), b.readUInt32LE(debut + 22)]).toEqual([0x04034b50, crc, z, taille]);
    const d = debut + 30 + b.readUInt16LE(debut + 26);
    const contenu = inflateRawSync(b.subarray(d, d + z));
    expect([contenu.length, crc32(contenu)]).toEqual([taille, crc]);
    out.set(titre, contenu);
    p += 46 + nom + extra;
  }
  return out;
}

const gros = Buffer.from(Array.from({ length: 900_000 }, (_, i) => (i * 2654435761) & 0xff));

describe("archive ZIP au fil de l'eau", () => {
  for (const [cas, seuil] of [["index ordinaire", undefined], ["index ZIP64", 10]] as const)
    it(`relit chaque entrée à l'identique (${cas})`, async () => {
      const f = join(dossier, `${cas}.zip`);
      const zip = await ArchiveZip.creer(f, new Date("2026-12-22T09:00:00Z"), seuil);
      await zip.ajouter("a/é.txt", ["un ", "deux", " é"]);
      await zip.ajouter("vide.bin", []);
      await zip.ajouter("gros.bin", [gros, gros]);
      const taille = await zip.terminer();
      const b = readFileSync(f);
      expect(b.length).toBe(taille);
      const lu = lire(b);
      expect([...lu.keys()]).toEqual(["a/é.txt", "vide.bin", "gros.bin"]);
      expect(lu.get("a/é.txt")!.toString("utf8")).toBe("un deux é");
      expect(lu.get("gros.bin")!.equals(Buffer.concat([gros, gros]))).toBe(true);
    });

  it("refuse deux entrées du même nom et rend la panne de la source", async () => {
    const zip = await ArchiveZip.creer(join(dossier, "refus.zip"), new Date());
    await zip.ajouter("a", ["x"]);
    await expect(zip.ajouter("a", ["y"])).rejects.toThrow(/déjà pris/);
    await expect(zip.ajouter("b", (async function* () { yield "x"; throw new Error("source perdue"); })())).rejects.toThrow("source perdue");
    await zip.fermer();
  });
});

describe("archive ZIP, refus pendant que la source se fait attendre", () => {
  // Comme la lecture d'un extrait en base : rien n'est écrit pendant l'attente du lot suivant. Un rejet sans gestionnaire
  // arrêterait le serveur ; Vitest le compte comme un échec.
  const extrait = async function* (lots: number) {
    for (let i = 0; i < lots; i++) {
      yield randomBytes(40_000);
      await new Promise((r) => { setTimeout(r, 20); });
    }
  };
  it.each([["à mi-chemin", 20], ["au dernier lot", 3]])("rend le refus à celui qui écrit (%s)", async (_cas, lots) => {
    const zip = await ArchiveZip.creer(join(dossier, `borne-${lots}.zip`), new Date(), undefined, async (taille) => { if (taille > 60_000) throw new Error("trop grosse"); });
    await expect(zip.ajouter("extrait.json", extrait(lots))).rejects.toThrow("trop grosse");
    await zip.fermer();
  });
  it("rend de même une panne d'écriture du fichier", async () => {
    const zip = await ArchiveZip.creer(join(dossier, "panne.zip"), new Date());
    await zip.ajouter("a", ["x"]);
    const refuse = expect(zip.ajouter("extrait.json", extrait(20))).rejects.toThrow();
    await zip.fermer();
    await refuse;
  });
});

describe("noms et colonnes de l'export", () => {
  it("une écriture partielle du disque est complétée, et une écriture nulle se dit", async () => {
    const temoin = await open(join(dossier, "temoin"), "w");
    const prototype = Object.getPrototypeOf(temoin) as { write: (b: Buffer, debut: number, longueur: number, position: number) => Promise<{ bytesWritten: number; buffer: Buffer }> };
    await temoin.close();
    const vrai = prototype.write;
    const ecriture = vi.spyOn(prototype, "write").mockImplementation(function (this: unknown, b, debut, longueur, position) { return vrai.call(this, b, debut, Math.min(longueur, 1000), position); });
    try {
      const chemin = join(dossier, "partielle.zip");
      const z = await ArchiveZip.creer(chemin, new Date());
      const contenu = randomBytes(5000);
      await z.ajouter("a.bin", [contenu]);
      await z.terminer();
      expect(lire(readFileSync(chemin)).get("a.bin")!.equals(contenu)).toBe(true);
      ecriture.mockImplementation(async (b) => ({ bytesWritten: 0, buffer: b }));
      const plein = await ArchiveZip.creer(join(dossier, "nulle.zip"), new Date());
      await expect(plein.ajouter("a.bin", [contenu])).rejects.toMatchObject({ code: "ENOSPC" });
      await plein.fermer().catch(() => undefined);
    } finally { ecriture.mockRestore(); }
  });
  it("un nom de fichier ne sort jamais de son dossier", () => {
    expect(nomDansArchive("sites/fichiers", 3, "../../etc/passwd")).toBe("fichiers/sites/fichiers/0003-_.._etc_passwd");
    expect(nomDansArchive("sites/fichiers", 4, "plan\u0000.pdf")).toBe("fichiers/sites/fichiers/0004-plan_.pdf");
    expect(nomDansArchive("sites/fichiers", 6, " plan.pdf.\u3000")).toBe("fichiers/sites/fichiers/0006-plan.pdf");
    expect(nomDansArchive("sites/fichiers", 5, null)).toBe("fichiers/sites/fichiers/0005-fichier");
    expect(nomDansArchive("sites/fichiers", 6, `${"é".repeat(300)}.dxf`)).toMatch(/\/0006-é{90}\.dxf$/);
    expect(Buffer.byteLength(nomDansArchive("a/b", 7, `${"😀".repeat(80)}.${"é".repeat(40)}`).split("/").at(-1)!)).toBeLessThan(255);
  });
  it("un nom ne trompe ni l'œil ni Windows : sens d'écriture, séparateurs de ligne et point final retirés", () => {
    expect(nomDansArchive("a/b", 1, "plan\u202efdp.exe")).toBe("fichiers/a/b/0001-plan_fdp.exe");
    expect(nomDansArchive("a/b", 2, "a\u0085b\u2028c.pdf. ")).toBe("fichiers/a/b/0002-a_b_c.pdf");
    // La coupe elle-même ne laisse pas d'espace finale.
    expect(nomDansArchive("a/b", 3, `${"a".repeat(179)} b`)).toBe(`fichiers/a/b/0003-${"a".repeat(179)}`);
  });
  it("une colonne d'accès est retirée même si l'extrait l'a oubliée", () => {
    expect(sansAcces({ id: "a", jeton: "x", token_hash: "x", password_hash: "x", totp_secret_enc: "x", key_digest: "x", jeton_id: "b" })).toEqual({ id: "a", jeton_id: "b" });
  });
  it("le LISEZMOI nomme ce qui manque, en heure suisse", () => {
    const t = lisezMoi({
      extraits: [{ chemin: "sites/fichiers", titre: "Fichiers déposés dans les sites", lignes: 2, fichiers: 1, manquants: 1, retenus: 0 }, { chemin: "geodata/zones", titre: "Zones", lignes: 0, fichiers: 0, manquants: 0, retenus: 0 },
        { chemin: "projets/dessins-produits", titre: "Dessins produits par le compte", lignes: 0, fichiers: 0, manquants: 0, retenus: 3 }],
      projets: [{ code: "P1", nom: "Un", fichier: "projets/0001-P1 Un.json" }, { code: "P2", nom: "Deux", fichier: null }],
    }, new Date("2026-12-22T09:00:00Z"));
    expect(t).toContain("10:00 (heure suisse)");
    expect(t).toContain("donnees/sites/fichiers.json : Fichiers déposés dans les sites (2) ; ATTENTION, 1 fichier(s) n'ont pas pu être relus");
    expect(t).toMatch(/Sans contenu pour votre compte\r\n  Zones\r\n\r\n/);
    expect(t).toMatch(/le droit d'exporter le contenu de ces projets\r\n  Dessins produits par le compte \(3\)/);
    expect(t).toContain("ATTENTION, la sauvegarde du projet P2 (Deux) n'a pas pu être jointe");
  });
});

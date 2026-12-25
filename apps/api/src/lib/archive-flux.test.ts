import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { motifFichierIllisible } from "@parcours/domain-model";
import { describe, expect, it } from "vitest";
import { dataUrlDe, ecrireArchive, type ArchiveSansContenus, type PieceArchive } from "./archive-flux.js";

const base = { kind: "fadi-project-archive", version: 2, project: { name: "Un \"nom\"\navec retour \\ et \u2028", vide: {}, liste: [] }, steps: [{ stepNumber: 1, content: { a: [1, [2]] } }], modele: null, stageAttachments: null, studio: undefined, warnings: ["réserve"] } as unknown as ArchiveSansContenus;
const piece = (contenu: Buffer, name = "p.pdf", type = "application/pdf"): PieceArchive => ({ stepNumber: 3, name, type, size: contenu.length, addedAt: "2026-12-25T12:00:00.000Z", lire: async () => contenu });
const lire = async (a: ArchiveSansContenus, p: PieceArchive[]) => { const m: string[] = []; for await (const x of ecrireArchive(a, p)) m.push(x); return m; };

describe("archive de projet écrite au fur et à mesure", () => {
  it.each([0, 1, 2, 3, 196_607, 196_608, 196_609, 500_000])("mêmes octets que l'archive écrite d'un coup, pièce de %i octets", async (n) => {
    const contenus = [randomBytes(n), randomBytes(7)], pieces = [piece(contenus[0]!), piece(contenus[1]!, "guillemet \" et \\.png", 'image/x";q="1')];
    const attendu = { ...base, stageAttachments: pieces.map(({ lire: _, ...p }, i) => ({ ...p, dataUrl: dataUrlDe(p.type, contenus[i]!) })) };
    expect((await lire(base, pieces)).join("")).toBe(JSON.stringify(attendu, null, 2));
  });

  it("sans pièce jointe, et avec une section Studio", async () => {
    const a = { ...base, studio: { etudes: [{ id: "e" }] } } as unknown as ArchiveSansContenus;
    expect((await lire(a, [])).join("")).toBe(JSON.stringify({ ...a, stageAttachments: [] }, null, 2));
  });

  it("une pièce n'est lue qu'une fois la précédente écrite ; une pièce illisible interrompt l'écriture", async () => {
    const pas: string[] = [];
    const suivie = (nom: string): PieceArchive => ({ ...piece(Buffer.from(nom), nom), lire: async () => { pas.push(`lue ${nom}`); return Buffer.from(nom); } });
    for await (const x of ecrireArchive(base, [suivie("a"), suivie("b")])) if (x.includes('"name": "b"')) pas.push("b commence");
    expect(pas).toEqual(["lue a", "b commence", "lue b"]);
    await expect(lire(base, [{ ...piece(Buffer.from("x")), lire: async () => { throw new Error("abîmée"); } }])).rejects.toThrow("abîmée");
  });

  it("une archive coupée n'est jamais du JSON, ne porte pas la marque de fin et se reconnaît à l'import", async () => {
    const entiere = (await lire(base, [piece(Buffer.from("contenu"))])).join("");
    expect(entiere.endsWith("\n}")).toBe(true);
    for (let n = 1; n < entiere.length; n++) {
      const coupee = entiere.slice(0, n);
      expect(coupee.endsWith("\n}")).toBe(false);
      expect(() => JSON.parse(coupee) as unknown).toThrow();
      if (n > 40) expect(motifFichierIllisible(coupee)).toContain("incomplète ou abîmée");
    }
    expect(motifFichierIllisible("{not json")).toContain("Format attendu");
  });

  it("une pièce illisible coupe la réponse : le navigateur ne la reçoit pas comme complète", async () => {
    const abimee = { ...piece(Buffer.from("x")), lire: async () => { throw new Error("abîmée"); } };
    const serveur = createServer((_q, res) => void pipeline(Readable.from(ecrireArchive(base, [piece(randomBytes(300_000)), abimee])), res).catch(() => undefined)).listen(0, "127.0.0.1");
    await new Promise((r) => serveur.once("listening", r));
    try {
      const res = await fetch(`http://127.0.0.1:${(serveur.address() as AddressInfo).port}/`);
      await expect(res.text()).rejects.toThrow();
    } finally { serveur.close(); }
  });
});

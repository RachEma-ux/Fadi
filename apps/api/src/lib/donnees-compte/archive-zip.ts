/**
 * Archive ZIP écrite au fil de l'eau dans un fichier : une entrée est compressée par morceaux, sans jamais tenir
 * l'archive en mémoire. Au-delà de 4 Gio ou de 65 535 entrées, l'index passe en ZIP64 (format standard).
 */
import { open, type FileHandle } from "node:fs/promises";
import { crc32, createDeflateRaw, type DeflateRaw } from "node:zlib";

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;

interface Entree {
  readonly nom: Buffer;
  readonly debut: number;
  readonly crc: number;
  readonly compresse: number;
  readonly taille: number;
}

/** Une entrée seule reste sous 4 Gio : le format l'impose sans ZIP64 local, et aucun contenu de Fadi n'en approche. */
export class EntreeTropGrande extends Error {
  constructor(nom: string) {
    super(`entrée trop grande pour l'archive : ${nom}`);
  }
}

export class ArchiveZip {
  readonly #f: FileHandle;
  readonly #date: Date;
  readonly #seuil: number;
  readonly #reserver: ((taille: number) => Promise<void>) | undefined;
  readonly #noms = new Set<string>();
  readonly #entrees: Entree[] = [];
  #position = 0;

  private constructor(f: FileHandle, date: Date, seuil: number, reserver?: (taille: number) => Promise<void>) {
    this.#f = f;
    this.#date = date;
    this.#seuil = seuil;
    this.#reserver = reserver;
  }

  /** `seuil` : décalage à partir duquel l'index passe en ZIP64 (abaissé par les essais seulement) ; `reserver` : reçoit la taille avant chaque écriture. */
  static async creer(chemin: string, date: Date, seuil = MAX32, reserver?: (taille: number) => Promise<void>): Promise<ArchiveZip> {
    return new ArchiveZip(await open(chemin, "wx", 0o600), date, seuil, reserver);
  }

  async #ecrire(b: Buffer): Promise<void> {
    await this.#reserver?.(this.#position + b.length);
    await this.#poser(b, this.#position);
    this.#position += b.length;
  }

  /** Un disque presque plein peut n'écrire qu'une partie, sans erreur : la suite est écrite, ou la panne se dit. */
  async #poser(b: Buffer, position: number): Promise<void> {
    for (let fait = 0; fait < b.length;) {
      const { bytesWritten } = await this.#f.write(b, fait, b.length - fait, position + fait);
      if (bytesWritten === 0) throw Object.assign(new Error("écriture de l'archive impossible"), { code: "ENOSPC" });
      fait += bytesWritten;
    }
  }

  #dateDos(): number {
    const d = this.#date;
    const heure = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
    const jour = ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
    return ((jour << 16) | heure) >>> 0;
  }

  /** Ajoute une entrée dont le contenu arrive par morceaux. */
  async ajouter(nom: string, morceaux: AsyncIterable<Buffer | string> | Iterable<Buffer | string>): Promise<void> {
    if (this.#noms.has(nom)) throw new Error(`nom déjà pris dans l'archive : ${nom}`);
    this.#noms.add(nom);
    const octetsNom = Buffer.from(nom, "utf8");
    const debut = this.#position;
    const entete = Buffer.alloc(30);
    entete.writeUInt32LE(0x04034b50, 0);
    entete.writeUInt16LE(20, 4);
    entete.writeUInt16LE(0x0800, 6);
    entete.writeUInt16LE(8, 8);
    entete.writeUInt32LE(this.#dateDos(), 10);
    entete.writeUInt16LE(octetsNom.length, 26);
    await this.#ecrire(Buffer.concat([entete, octetsNom]));
    let crc = 0;
    let taille = 0;
    const depart = this.#position;
    const flux = createDeflateRaw();
    // Lecteur attaché avant la première écriture : la compression n'attend jamais un tampon plein.
    const sortie = (async () => { for await (const z of flux) await this.#ecrire(z as Buffer); })();
    // Un refus peut tomber pendant que la source se fait attendre : sans ce gestionnaire, il arrêterait tout le serveur.
    // Il est rendu à l'écriture suivante, ou à la fin.
    sortie.catch(() => undefined);
    try {
      for await (const m of morceaux) {
        const b = typeof m === "string" ? Buffer.from(m, "utf8") : m;
        crc = crc32(b, crc);
        taille += b.length;
        await pousser(flux, b, sortie);
      }
      flux.end();
      await sortie;
    } catch (e) {
      flux.destroy();
      await sortie.catch(() => undefined);
      throw e;
    }
    const compresse = this.#position - depart;
    if (taille > MAX32 || compresse > MAX32) throw new EntreeTropGrande(nom);
    const tailles = Buffer.alloc(12);
    tailles.writeUInt32LE(crc, 0);
    tailles.writeUInt32LE(compresse, 4);
    tailles.writeUInt32LE(taille, 8);
    await this.#poser(tailles, debut + 14);
    this.#entrees.push({ nom: octetsNom, debut, crc, compresse, taille });
  }

  /** Écrit l'index et ferme le fichier ; rend la taille de l'archive. */
  async terminer(): Promise<number> {
    const debutIndex = this.#position;
    for (const e of this.#entrees) {
      const loin = e.debut >= this.#seuil;
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(loin ? 45 : 20, 4);
      c.writeUInt16LE(loin ? 45 : 20, 6);
      c.writeUInt16LE(0x0800, 8);
      c.writeUInt16LE(8, 10);
      c.writeUInt32LE(this.#dateDos(), 12);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.compresse, 20);
      c.writeUInt32LE(e.taille, 24);
      c.writeUInt16LE(e.nom.length, 28);
      c.writeUInt16LE(loin ? 12 : 0, 30);
      c.writeUInt32LE(loin ? MAX32 : e.debut, 42);
      const extra = Buffer.alloc(loin ? 12 : 0);
      if (loin) {
        extra.writeUInt16LE(1, 0);
        extra.writeUInt16LE(8, 2);
        extra.writeBigUInt64LE(BigInt(e.debut), 4);
      }
      await this.#ecrire(Buffer.concat([c, e.nom, extra]));
    }
    const tailleIndex = this.#position - debutIndex;
    const n = this.#entrees.length;
    if (debutIndex >= this.#seuil || n >= MAX16) {
      const finIndex = this.#position;
      const z = Buffer.alloc(76);
      z.writeUInt32LE(0x06064b50, 0);
      z.writeBigUInt64LE(44n, 4);
      z.writeUInt16LE(45, 12);
      z.writeUInt16LE(45, 14);
      z.writeBigUInt64LE(BigInt(n), 24);
      z.writeBigUInt64LE(BigInt(n), 32);
      z.writeBigUInt64LE(BigInt(tailleIndex), 40);
      z.writeBigUInt64LE(BigInt(debutIndex), 48);
      z.writeUInt32LE(0x07064b50, 56);
      z.writeBigUInt64LE(BigInt(finIndex), 64);
      z.writeUInt32LE(1, 72);
      await this.#ecrire(z);
    }
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(Math.min(n, MAX16), 8);
    fin.writeUInt16LE(Math.min(n, MAX16), 10);
    fin.writeUInt32LE(Math.min(tailleIndex, MAX32), 12);
    fin.writeUInt32LE(debutIndex >= this.#seuil ? MAX32 : debutIndex, 16);
    await this.#ecrire(fin);
    await this.#f.close();
    return this.#position;
  }

  /** Ferme le fichier sans finir l'archive (abandon). */
  async fermer(): Promise<void> {
    await this.#f.close().catch(() => undefined);
  }
}

/** Écrit en respectant le débit de sortie ; une panne d'écriture du fichier arrête l'attente. */
async function pousser(flux: DeflateRaw, b: Buffer, sortie: Promise<void>): Promise<void> {
  if (flux.write(b)) return;
  let libre: () => void = () => undefined;
  const vide = new Promise<void>((r) => { libre = r; flux.once("drain", r); });
  try {
    await Promise.race([vide, sortie]);
  } finally {
    flux.off("drain", libre);
  }
}

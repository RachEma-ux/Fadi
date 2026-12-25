/**
 * Archive de projet écrite au fur et à mesure (BD-4.6) : une seule pièce jointe en mémoire à la fois, au lieu de toutes
 * plus le texte entier. Mêmes octets que `JSON.stringify(archive, null, 2)`.
 */
import type { ArchiveAttachment, ProjectArchive } from "@parcours/domain-model";

export type PieceArchive = Omit<ArchiveAttachment, "dataUrl"> & { readonly lire: () => Promise<Buffer> };
/** L'archive sans ses pièces : `stageAttachments` n'y tient que la place de la clé. */
export type ArchiveSansContenus = Omit<ProjectArchive, "stageAttachments"> & { readonly stageAttachments: null };

export const dataUrlDe = (type: string, contenu: Buffer): string => `data:${type};base64,${contenu.toString("base64")}`;

/** Multiple de 3 : les morceaux de base64 se suivent sans remplissage. */
const MORCEAU = 3 * 64 * 1024;
/** Une chaîne JSON ne contient jamais de retour à la ligne : chaque retour appartient à la mise en page. */
const decaler = (texte: string, marge: string) => texte.replaceAll("\n", `\n${marge}`);

type Partie = string | PieceArchive;

function partiesDesPieces(pieces: readonly PieceArchive[]): Partie[] {
  if (!pieces.length) return ["[]"];
  const parties: Partie[] = [];
  for (const [i, piece] of pieces.entries()) {
    const { lire: _lire, ...p } = piece;
    // La pièce écrite avec un contenu vide, ouverte juste avant ses deux guillemets de fin.
    const vide = decaler(JSON.stringify({ ...p, dataUrl: dataUrlDe(p.type, Buffer.alloc(0)) }, null, 2), "    ");
    const fin = vide.lastIndexOf('"');
    parties.push(`${i ? "," : "["}\n    ${vide.slice(0, fin)}`, piece, vide.slice(fin));
  }
  return [...parties, "\n  ]"];
}

export interface ArchiveAEcrire {
  /** Taille exacte en octets : annoncée, elle laisse voir une coupure à tout lecteur et sa progression au navigateur. */
  readonly taille: number;
  /** `avantFin` passe quand tout est écrit sauf l'accolade de fin : s'il échoue, l'archive reste incomplète. */
  readonly ecrire: (avantFin?: () => Promise<void>) => AsyncGenerator<string>;
}

export function composerArchive(archive: ArchiveSansContenus, pieces: readonly PieceArchive[]): ArchiveAEcrire {
  const parties: Partie[] = [];
  let debut = "{";
  for (const [cle, valeur] of Object.entries(archive)) {
    const texte = cle === "stageAttachments" ? "" : JSON.stringify(valeur, null, 2);
    if (texte === undefined) continue;
    parties.push(`${debut}\n  ${JSON.stringify(cle)}: `);
    debut = ",";
    if (cle === "stageAttachments") parties.push(...partiesDesPieces(pieces)); else parties.push(decaler(texte, "  "));
  }
  const fin = "\n}";
  return {
    taille: parties.reduce((n, p) => n + (typeof p === "string" ? Buffer.byteLength(p) : 4 * Math.ceil(p.size / 3)), Buffer.byteLength(fin)),
    async *ecrire(avantFin) {
      for (const p of parties) {
        if (typeof p === "string") { yield p; continue; }
        const contenu = await p.lire();
        for (let o = 0; o < contenu.length; o += MORCEAU) yield contenu.toString("base64", o, Math.min(o + MORCEAU, contenu.length));
      }
      await avantFin?.();
      yield fin;
    },
  };
}

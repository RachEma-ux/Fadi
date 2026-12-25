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

async function* ecrirePieces(pieces: readonly PieceArchive[]): AsyncGenerator<string> {
  if (!pieces.length) { yield "[]"; return; }
  for (const [i, { lire, ...p }] of pieces.entries()) {
    // La pièce écrite avec un contenu vide, ouverte juste avant ses deux guillemets de fin.
    const vide = decaler(JSON.stringify({ ...p, dataUrl: dataUrlDe(p.type, Buffer.alloc(0)) }, null, 2), "    ");
    const fin = vide.lastIndexOf('"');
    yield `${i ? "," : "["}\n    ${vide.slice(0, fin)}`;
    const contenu = await lire();
    for (let o = 0; o < contenu.length; o += MORCEAU) yield contenu.toString("base64", o, Math.min(o + MORCEAU, contenu.length));
    yield vide.slice(fin);
  }
  yield "\n  ]";
}

export async function* ecrireArchive(archive: ArchiveSansContenus, pieces: readonly PieceArchive[]): AsyncGenerator<string> {
  let debut = "{";
  for (const [cle, valeur] of Object.entries(archive)) {
    const texte = cle === "stageAttachments" ? "" : JSON.stringify(valeur, null, 2);
    if (texte === undefined) continue;
    yield `${debut}\n  ${JSON.stringify(cle)}: `;
    debut = ",";
    if (cle === "stageAttachments") yield* ecrirePieces(pieces); else yield decaler(texte, "  ");
  }
  yield "\n}";
}

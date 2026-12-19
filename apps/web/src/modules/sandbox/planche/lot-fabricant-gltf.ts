import { compagnonsGltfAttendus, ecrireArchiveLotGltf, lireArchiveLotGltf, lireLotGltfAvecCompression, type PieceGltf } from "@parcours/sandbox-planche-model";
import { chargerDraco, chargerMeshopt } from "./decodeurs-gltf";

export async function lireFabricantGltf(pieces: readonly PieceGltf[]) {
  let lot = pieces;
  if (pieces.length === 1 && /\.gltf$/i.test(pieces[0]!.nom)) lot = lireArchiveLotGltf(pieces[0]!.octets) ?? pieces;
  return lireLotGltfAvecCompression(lot, { meshopt: chargerMeshopt, draco: chargerDraco });
}

export function archivableGltf(pieces: readonly PieceGltf[], entree: string): File {
  const nom = entree.split("/").at(-1) ?? "fabricant.gltf";
  const contenu = ecrireArchiveLotGltf(pieces);
  return new File([contenu as BlobPart], `${nom.replace(/\.gl(?:tf|b)$/i, "").slice(0,160)}.fadi-lot.gltf`, { type: "model/gltf+json" });
}


/** Dans un dossier, n'ouvre et n'archive que le document et les compagnons réellement référencés. */
export async function lireSelectionGltf(fichiers: readonly File[]): Promise<readonly PieceGltf[]> {
  const liste = fichiers.map((f) => ({ fichier: f, nom: f.webkitRelativePath || f.name }));
  const racines = liste.filter((x) => /\.gl(?:tf|b)$/i.test(x.nom));
  const entree = racines[0];
  if (racines.length !== 1 || !entree) throw new Error("Choisissez exactement un fichier .gltf ou .glb et ses compagnons.");
  if (entree.fichier.size > 64 * 1024 * 1024) throw new Error("Taille du document glTF au-delà de la limite.");
  const principale = { nom: entree.nom, octets: new Uint8Array(await entree.fichier.arrayBuffer()) };
  const attendu = compagnonsGltfAttendus(principale);
  const retenus = attendu.map(({nom,uri}) => {
    const c = liste.filter((x) => x.nom === nom);
    if (c.length === 0) throw new Error(`Ressource manquante : « ${uri} ».`);
    if (c.length > 1) throw new Error(`Fichier glTF en double : « ${nom} ».`);
    return c[0]!;
  });
  if (retenus.length >= 128 || retenus.reduce((n, p) => n + p.fichier.size, entree.fichier.size) > 64 * 1024 * 1024) throw new Error("Taille ou nombre de fichiers glTF au-delà de la limite.");
  return [principale, ...await Promise.all(retenus.map(async (p) => ({ nom: p.nom, octets: new Uint8Array(await p.fichier.arrayBuffer()) })))];
}

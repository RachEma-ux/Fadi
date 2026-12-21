import { channel } from "node:diagnostics_channel";
import { stat } from "node:fs/promises";
import { fromFile } from "geotiff";
import { empreinteFichier, type StockageTerrain } from "../../lib/geodata/terrain/stockage.js";

export interface ReferenceCog {
  id: string;
  cle_stockage: string;
  taille: string;
  empreinte: string;
}
type Etat = { chemin: string; signature: string };
export type ControleCog = ReferenceCog & Etat;
type Resultat = { empreinte: string; lisible: boolean };
// La reprise garde son propre résultat même après éviction du cache partagé.
const reprises = new WeakMap<ControleCog, Resultat>();
const cache = new Map<string, Resultat>();
const enCours = new Map<string, Promise<Resultat>>();
const calcul = channel("geodata.diagramme.calcul-cog");

// Le chemin absolu distingue les volumes. ctime et inode protègent aussi contre
// un remplacement ou une écriture de même taille avec restauration du mtime.
// Un stockage qui fige tous ces attributs exige une invalidation externe.
async function etat(stockage: StockageTerrain, cle: string, taille: unknown): Promise<Etat | null> {
  try {
    const chemin = stockage.chemin(cle);
    const f = await stat(chemin, { bigint: true });
    if (!f.isFile() || f.size <= 0n || String(f.size) !== taille) return null;
    return { chemin, signature: [chemin, f.dev, f.ino, f.size, f.mtimeNs, f.ctimeNs].join(":") };
  } catch { return null; }
}

async function calculer(c: ControleCog): Promise<Resultat> {
  calcul.publish({ versionId: c.id });
  const { empreinte, taille } = await empreinteFichier(c.chemin);
  if (String(taille) !== c.taille) throw new Error("Taille du terrain modifiée pendant la lecture.");
  // Ne pas interpréter un fichier dont l'empreinte est déjà en défaut.
  if (empreinte !== c.empreinte) return { empreinte, lisible: false };
  const tiff = await fromFile(c.chemin);
  try {
    const image = await tiff.getImage();
    const [bloc] = await image.readRasters({ window: [0, 0, 1, 1], samples: [0] });
    return { empreinte, lisible: bloc?.length === 1 };
  } finally { await tiff.close(); }
}

function verdict(r: Resultat, attendue: string) {
  return r.empreinte === attendue ? r.lisible : "empreinte";
}

// Le premier passage est interrompu avant toute écriture. La transaction
// libère son client et ses verrous avant que le gestionnaire lance le calcul.
export class CalculCogRequis extends Error {
  constructor(readonly controle: ControleCog) { super("Contrôle du terrain requis"); }
}

export async function preparerCog(c: ControleCog) {
  // Une empreinte inattendue interrompt le calcul avant le décodage TIFF.
  // Ne jamais partager ce verdict avec une référence corrigée.
  const cle = c.signature + ":" + c.empreinte;
  let attente = enCours.get(cle);
  if (!attente) {
    attente = calculer(c).finally(() => enCours.delete(cle));
    enCours.set(cle, attente);
  }
  const resultat = await attente;
  reprises.set(c, resultat);
  if (!cache.has(cle) && cache.size >= 128) cache.delete(cache.keys().next().value!);
  cache.set(cle, resultat);
}

export async function controlerCog(stockage: StockageTerrain, ref: ReferenceCog,
  liste: boolean, precedent?: ControleCog) {
  if (typeof ref.empreinte !== "string" || !/^[0-9a-f]{64}$/.test(ref.empreinte)) return "empreinte";
  if (precedent && (ref.id !== precedent.id || ref.cle_stockage !== precedent.cle_stockage ||
    ref.taille !== precedent.taille || ref.empreinte !== precedent.empreinte)) return "empreinte";
  const fichier = await etat(stockage, ref.cle_stockage, ref.taille);
  if (!fichier) return false;
  if (precedent && fichier.signature !== precedent.signature) return "empreinte";
  const connu = precedent ? reprises.get(precedent) : cache.get(fichier.signature + ":" + ref.empreinte);
  if (connu) return verdict(connu, ref.empreinte);
  // La liste propose des candidats. Seule la validation du choix exige le SHA complet.
  if (liste) return true;
  if (precedent) return false;
  throw new CalculCogRequis({ ...ref, ...fichier });
}

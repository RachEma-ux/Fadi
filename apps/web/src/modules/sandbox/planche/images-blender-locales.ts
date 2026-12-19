/** Images Blender : documents strictement locaux, jamais intégrés au JSON de la Planche ni envoyés à l'API. */
export interface PorteeImagesBlender { readonly compte: string; readonly planche: string }
export interface ImageBlenderGardee {
  readonly id: string;
  readonly empreinte: string;
  readonly enregistreLe: string;
  readonly source: "Blender";
  readonly contractuelle: false;
  readonly png: Blob;
}
interface Entree extends ImageBlenderGardee {
  readonly portee: string;
  readonly compte: string;
}
const BASE = "fadi-sandbox-images-blender";
const TABLE = "images";
const MO = 1024 * 1024;
const MAX_IMAGE = 8 * MO;
const MAX_COTE = 4096;
const MAX_PAR_PLANCHE = 12;
const MAX_OCTETS_COMPTE = 64 * MO;

const clePortee = (p: PorteeImagesBlender): string => JSON.stringify([p.compte, p.planche]);

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, non) => {
    if (typeof indexedDB === "undefined") return non(new Error("stockage-indisponible"));
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => {
      const t = r.result.createObjectStore(TABLE, { keyPath: "id" });
      t.createIndex("portee", "portee");
      t.createIndex("compte", "compte");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => non(r.error);
    r.onblocked = () => {
      // L'ouverture peut encore aboutir après fermeture de l'autre onglet ; ne pas retenir la connexion.
      r.onsuccess = () => r.result.close();
      non(new Error("stockage-indisponible"));
    };
  });
}
function reponse<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, non) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => non(r.error);
  });
}
function fin(t: IDBTransaction): Promise<void> {
  return new Promise((ok, non) => {
    t.oncomplete = () => ok();
    t.onabort = () => non(t.error ?? new Error("transaction-annulee"));
  });
}

export async function listerImagesBlender(p: PorteeImagesBlender): Promise<readonly ImageBlenderGardee[]> {
  const db = await ouvrir();
  try {
    const t = db.transaction(TABLE);
    const valeurs: Entree[] = await reponse(t.objectStore(TABLE).index("portee").getAll(clePortee(p)));
    return valeurs.sort((a, b) => b.enregistreLe.localeCompare(a.enregistreLe) || a.id.localeCompare(b.id));
  } finally { db.close(); }
}

export async function garderImageBlender(
  p: PorteeImagesBlender, png: Blob, signal?: AbortSignal,
): Promise<"gardee" | "deja-gardee"> {
  signal?.throwIfAborted();
  if (png.type !== "image/png" || png.size < 45 || png.size > MAX_IMAGE) throw new Error("image-invalide");
  const octets = await png.arrayBuffer();
  const prefixe = new Uint8Array(octets, 0, 8);
  const entete = new DataView(octets), finPng = new Uint8Array(octets, octets.byteLength - 12);
  const largeur = entete.getUint32(16), hauteur = entete.getUint32(20);
  if (![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => prefixe[i] === v) ||
    entete.getUint32(8) !== 13 || entete.getUint32(12) !== 0x49484452 ||
    largeur < 1 || largeur > MAX_COTE || hauteur < 1 || hauteur > MAX_COTE ||
    ![0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130].every((v, i) => finPng[i] === v)) throw new Error("image-invalide");
  const empreinte = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", octets)), v => v.toString(16).padStart(2, "0")).join("");
  signal?.throwIfAborted();
  const portee = clePortee(p), id = JSON.stringify([p.compte, p.planche, empreinte]);
  const db = await ouvrir();
  try {
    signal?.throwIfAborted();
    const t = db.transaction(TABLE, "readwrite"), table = t.objectStore(TABLE);
    const annuler = () => { try { t.abort(); } catch { /* transaction déjà terminée */ } };
    signal?.addEventListener("abort", annuler, { once: true });
    const confirme = fin(t);
    // Consommer aussi le rejet de confirmation si une requête rejette la première.
    void confirme.catch(() => undefined);
    try {
      const existant = await reponse(table.get(id));
      if (existant) { await confirme; return "deja-gardee"; }
      const compte: Entree[] = await reponse(table.index("compte").getAll(p.compte));
      if (compte.filter(v => v.portee === portee).length >= MAX_PAR_PLANCHE ||
        compte.reduce((total, v) => total + v.png.size, png.size) > MAX_OCTETS_COMPTE) {
        annuler();
        throw new Error("quota-images");
      }
      const image: Entree = {
        id, compte: p.compte, portee, empreinte, png, source: "Blender", contractuelle: false,
        enregistreLe: new Date().toISOString(),
      };
      await reponse(table.add(image));
      await confirme;
      return "gardee";
    } finally { signal?.removeEventListener("abort", annuler); }
  } finally { db.close(); }
}

export async function retirerImageBlender(p: PorteeImagesBlender, id: string): Promise<boolean> {
  const db = await ouvrir();
  try {
    const t = db.transaction(TABLE, "readwrite"), table = t.objectStore(TABLE);
    const confirme = fin(t);
    void confirme.catch(() => undefined);
    const entree: Entree | undefined = await reponse(table.get(id));
    if (!entree || entree.portee !== clePortee(p)) { await confirme; return false; }
    await reponse(table.delete(id));
    await confirme;
    return true;
  } finally { db.close(); }
}

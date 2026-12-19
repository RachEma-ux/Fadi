/** Appairage avec le compagnon Blender de CET ordinateur. Jamais de relais Fadi ni de stockage du jeton. */
const PONT_BLENDER = "http://127.0.0.1:41726";
const MO = 1024 * 1024;
export const LIMITE_BLENDER_GLB = 32 * MO;
export type VecteurBlender = readonly [number, number, number];
export type CameraBlender = { readonly oeil: VecteurBlender; readonly visee: VecteurBlender;
  readonly champ: number; readonly projection: "perspective" | "parallele"; };
export type EtatBlender = {
  readonly etat: "pret" | "attente" | "calcul" | "erreur";
  readonly moteur: string | null;
  readonly objets: number;
  readonly revisionImage: number;
  readonly revisionModele: number;
  readonly revisionCommande: number;
  readonly erreur: string | null;
};

export type ErreurBlenderCode = "appairage" | "reponse" | "deconnecte" | "portee" | "occupe" | "format";
export class ErreurBlender extends Error {
  constructor(readonly code: ErreurBlenderCode) { super(code); }
}

function lireEtat(v: unknown): EtatBlender {
  if (!v || typeof v !== "object") throw new ErreurBlender("reponse");
  const e = v as Partial<EtatBlender>;
  if ((e.etat !== "pret" && e.etat !== "attente" && e.etat !== "calcul" && e.etat !== "erreur")
    || (e.moteur !== null && (typeof e.moteur !== "string" || e.moteur.length > 100))
    || (e.erreur !== null && (typeof e.erreur !== "string" || e.erreur.length > 100))
    || [e.objets, e.revisionImage, e.revisionModele, e.revisionCommande].some((n) => typeof n !== "number" || !Number.isSafeInteger(n) || n < 0)) {
    throw new ErreurBlender("reponse");
  }
  return e as EtatBlender;
}
const valideGlb = (bytes: Uint8Array) => {
  if (bytes.byteLength < 20 || bytes.byteLength > LIMITE_BLENDER_GLB) return false;
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return d.getUint32(0, true) === 0x46546c67 && d.getUint32(4, true) === 2 && d.getUint32(8, true) === bytes.byteLength;
};

export function creerClientBlender(envoyer: typeof fetch = fetch) {
  let token: string | null = null;
  let generation = 0;
  const oublier = () => { token = null; generation++; };

  async function requete(chemin: string, signal: AbortSignal | undefined, options?: RequestInit) {
    const entetes = new Headers(options?.headers);
    if (chemin !== "/appairer") {
      if (!token) throw new ErreurBlender("deconnecte");
      entetes.set("Authorization", "Bearer " + token);
    }
    const version = generation;
    const delai = AbortSignal.timeout(4000);
    let r: Response;
    try {
      r = await envoyer(PONT_BLENDER + chemin, {
        ...options, headers: entetes, mode: "cors", cache: "no-store", credentials: "omit", redirect: "error",
        signal: signal ? AbortSignal.any([signal, delai]) : delai,
      });
    } catch {
      if (signal?.aborted || generation !== version) throw new ErreurBlender("portee");
      oublier();
      throw new ErreurBlender("deconnecte");
    }
    if (generation !== version || signal?.aborted) throw new ErreurBlender("portee");
    if (r.status === 403) {
      oublier();
      throw new ErreurBlender(chemin === "/appairer" ? "appairage" : "deconnecte");
    }
    if (r.status === 409) throw new ErreurBlender("occupe");
    if (!r.ok) throw new ErreurBlender("reponse");
    return r;
  }
  const posterJson = (chemin: string, donnees: object, s?: AbortSignal) => requete(chemin, s, {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(donnees),
  });
  async function lireOctets(chemin: string, mime: string, plafond: number, s?: AbortSignal) {
    const version = generation;
    const r = await requete(chemin, s);
    const longueur = Number(r.headers.get("Content-Length"));
    if (r.headers.get("Content-Type") !== mime || !Number.isSafeInteger(longueur) || longueur <= 0 || longueur > plafond) {
      await r.body?.cancel();
      throw new ErreurBlender("format");
    }
    const octets = new Uint8Array(await r.arrayBuffer());
    if (generation !== version || s?.aborted) throw new ErreurBlender("portee");
    if (octets.byteLength !== longueur) throw new ErreurBlender("format");
    return octets;
  }
  return {
    oublier,
    async appairer(code: string, signal?: AbortSignal) {
      oublier();
      const version = generation;
      const valeur = code.trim().toUpperCase();
      if (!/^[\dA-F]{8}$/.test(valeur)) throw new ErreurBlender("appairage");
      const r = await posterJson("/appairer", {code: valeur}, signal);
      const t: unknown = (await r.json() as {token?: unknown})?.token;
      if (generation !== version || signal?.aborted) throw new ErreurBlender("portee");
      if (typeof t !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(t)) throw new ErreurBlender("reponse");
      token = t;
    },
    async etat(signal?: AbortSignal) { return lireEtat(await (await requete("/etat", signal)).json()); },
    async deposer(octets: Uint8Array, signal?: AbortSignal) {
      if (!valideGlb(octets)) throw new ErreurBlender("format");
      await requete("/deposer", signal, {method: "POST",
        headers: {"Content-Type": "model/gltf-binary"}, body: octets.slice().buffer});
    },
    async camera(camera: CameraBlender, s?: AbortSignal) {
      if ([...camera.oeil, ...camera.visee].some(n => !Number.isFinite(n) || Math.abs(n) > 1e9)
        || !Number.isFinite(camera.champ) || camera.champ < 1 || camera.champ >= 170) throw new ErreurBlender("format");
      await posterJson("/camera", camera, s);
    },
    async rendre(s?: AbortSignal) { await posterJson("/rendre", {}, s); },
    async rapporter(s?: AbortSignal) {
      const version = generation;
      const r = await posterJson("/rapporter", {}, s);
      const n: unknown = (await r.json() as {revisionCommande?:unknown})?.revisionCommande;
      if (generation !== version || s?.aborted) throw new ErreurBlender("portee");
      if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1) throw new ErreurBlender("reponse");
      return n;
    },
    async image(s?: AbortSignal) {
      const b = await lireOctets("/image", "image/png", 8 * MO, s);
      if (![137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => b[i] === n)) throw new ErreurBlender("format");
      return new Blob([b], {type:"image/png"});
    },
    async modele(s?: AbortSignal) {
      const b = await lireOctets("/modele", "model/gltf-binary", LIMITE_BLENDER_GLB, s);
      if (!valideGlb(b)) throw new ErreurBlender("format");
      return b;
    },
  };
}

export type ClientBlender = ReturnType<typeof creerClientBlender>;

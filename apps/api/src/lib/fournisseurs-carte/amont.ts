/**
 * Lecture d'une tuile chez un fournisseur de cartes (T11-2 essai, T11-3 relais). Seul point de sortie du serveur vers un
 * fournisseur de fonds :
 *
 * - https seulement, port 443, sans identifiant dans l'adresse ;
 * - l'hôte doit figurer, exactement, dans la liste fermée du fournisseur (`HOTES_FOURNISSEURS`), vérifiée avant toute
 *   résolution (revue de A, P2) ;
 * - l'hôte est résolu par une recherche DNS gardée : une seule adresse non publique (boucle locale, réseau privé, lien
 *   local, CGNAT, documentation, multidiffusion…) refuse l'hôte. La connexion se fait sur l'adresse vérifiée (pas de
 *   seconde résolution : un rebond DNS ne passe pas) ;
 * - aucune redirection suivie ; types d'image admis seulement ; taille bornée ; délai de socket et **échéance totale**
 *   (de la résolution à la fin du corps, `ECHEANCE_AMONT_MS`) ; une réponse refusée (statut, type, taille annoncée) est
 *   coupée aussitôt, jamais lue au-delà (revue de A, P2) ;
 * - aucun cookie ni en-tête du client transmis.
 *
 * L'adresse amont peut porter une clé : elle n'apparaît dans aucun résultat, aucun message ni aucune erreur renvoyés.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import https from "node:https";
import { BlockList, isIP, isIPv4, isIPv6 } from "node:net";

export const TYPES_TUILE = ["image/png", "image/jpeg", "image/webp"] as const;
export const DELAI_AMONT_MS = 10_000;
/** Échéance totale d'une lecture : résolution DNS, connexion, en-têtes et corps compris. */
export const ECHEANCE_AMONT_MS = 15_000;
export const TAILLE_MAX_TUILE = 2 * 1024 * 1024;

const interdites = new BlockList();
for (const [reseau, prefixe] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) interdites.addSubnet(reseau, prefixe, "ipv4");
for (const [reseau, prefixe] of [
  ["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8], ["2001:db8::", 32],
  ["64:ff9b::", 96], ["100::", 64], ["2002::", 16],
] as const) interdites.addSubnet(reseau, prefixe, "ipv6");

/** Vrai si l'adresse IP est publique (joignable sur Internet), faux pour toute adresse réservée ou illisible. */
export function adressePublique(ip: string): boolean {
  if (isIPv4(ip)) return !interdites.check(ip, "ipv4");
  if (!isIPv6(ip)) return false;
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return adressePublique(v4);
  if (/^::ffff:/i.test(ip)) return false;
  return !interdites.check(ip, "ipv6");
}

export class HoteInterdit extends Error {
  constructor() { super("Hôte du fournisseur refusé : adresse non publique."); this.name = "HoteInterdit"; }
}

type Rappel = (err: NodeJS.ErrnoException | null, adresse: string | LookupAddress[], famille?: number) => void;
type Resolveur = (hote: string, rappel: (err: NodeJS.ErrnoException | null, adresses: LookupAddress[]) => void) => void;
const resoudreDns: Resolveur = (hote, rappel) => dnsLookup(hote, { all: true, verbatim: true }, rappel);

/** Recherche DNS gardée, au format attendu par `net.connect({ lookup })`. */
export function rechercheGardee(resoudre: Resolveur = resoudreDns) {
  return (hote: string, options: { all?: boolean } | number | undefined, rappel: Rappel): void => {
    resoudre(hote, (err, adresses) => {
      if (err) return rappel(err, "");
      if (!adresses.length || adresses.some((a) => !adressePublique(a.address))) return rappel(new HoteInterdit(), "");
      if (typeof options === "object" && options?.all) return rappel(null, adresses);
      rappel(null, adresses[0]!.address, adresses[0]!.family);
    });
  };
}

export type ResultatAmont =
  | { readonly ok: true; readonly type: (typeof TYPES_TUILE)[number]; readonly octets: Buffer }
  | { readonly ok: false; readonly motif: "absente" | "refusee" | "interdite" | "invalide" | "indisponible" };

export interface OptionsAmont {
  /** Hôtes exacts approuvés pour ce fournisseur ; une liste vide refuse tout. */
  readonly hotes: readonly string[];
  readonly delaiMs?: number;
  readonly echeanceMs?: number;
  readonly tailleMax?: number;
  readonly resoudre?: Resolveur;
  /** Remplaçable en test seulement. */
  readonly requete?: typeof https.request;
}

/** Vérifie la forme de l'adresse amont (https, port 443, sans identifiant). */
export function adresseAmontValide(url: string): URL | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  return u;
}

export function lireTuileAmont(url: string, opts: OptionsAmont): Promise<ResultatAmont> {
  const u = adresseAmontValide(url);
  if (!u) return Promise.resolve({ ok: false, motif: "invalide" });
  // Liste fermée des hôtes du fournisseur, avant toute résolution.
  if (!opts.hotes.includes(u.hostname.toLowerCase())) return Promise.resolve({ ok: false, motif: "interdite" });
  // Une adresse IP écrite dans le modèle ne passe pas par la recherche DNS : elle est jugée ici.
  const hote = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(hote) && !adressePublique(hote)) return Promise.resolve({ ok: false, motif: "interdite" });
  const delai = opts.delaiMs ?? DELAI_AMONT_MS;
  const max = opts.tailleMax ?? TAILLE_MAX_TUILE;
  const requete = opts.requete ?? https.request;
  return new Promise<ResultatAmont>((resolve) => {
    let fini = false;
    // eslint-disable-next-line prefer-const
    let echeance: NodeJS.Timeout | undefined;
    const finir = (r: ResultatAmont) => { if (!fini) { fini = true; clearTimeout(echeance); resolve(r); } };
    const req = requete(u, {
      method: "GET",
      headers: { "User-Agent": "Fadi-fonds-de-carte/1", Accept: TYPES_TUILE.join(", ") },
      lookup: rechercheGardee(opts.resoudre) as never,
      timeout: delai,
    }, (res) => {
      const statut = res.statusCode ?? 0;
      const type = String(res.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      if (statut !== 200) {
        res.destroy();
        return finir({ ok: false, motif: statut === 404 || statut === 204 ? "absente" : statut === 401 || statut === 403 ? "refusee" : statut >= 300 && statut < 400 ? "invalide" : "indisponible" });
      }
      if (!(TYPES_TUILE as readonly string[]).includes(type)) { res.destroy(); return finir({ ok: false, motif: "invalide" }); }
      const annonce = Number(res.headers["content-length"] ?? 0);
      if (annonce > max) { res.destroy(); return finir({ ok: false, motif: "invalide" }); }
      const morceaux: Buffer[] = [];
      let taille = 0;
      res.on("data", (m: Buffer) => {
        taille += m.length;
        if (taille > max) { res.destroy(); finir({ ok: false, motif: "invalide" }); return; }
        morceaux.push(m);
      });
      res.on("end", () => finir({ ok: true, type: type as (typeof TYPES_TUILE)[number], octets: Buffer.concat(morceaux) }));
      res.on("error", () => finir({ ok: false, motif: "indisponible" }));
    });
    req.on("timeout", () => { req.destroy(); finir({ ok: false, motif: "indisponible" }); });
    echeance = setTimeout(() => { req.destroy(); finir({ ok: false, motif: "indisponible" }); }, opts.echeanceMs ?? ECHEANCE_AMONT_MS);
    req.on("error", (e) => finir({ ok: false, motif: e instanceof HoteInterdit ? "interdite" : "indisponible" }));
    req.end();
  });
}

/** Adresse d'une tuile depuis le modèle de l'admin : `z/x/y` entiers, clé encodée ; rien d'autre ne vient du client. */
export function adresseTuile(modele: string, z: number, x: number, y: number, cle: string | null): string {
  return modele.replaceAll("{z}", String(z)).replaceAll("{x}", String(x)).replaceAll("{y}", String(y)).replaceAll("{cle}", encodeURIComponent(cle ?? ""));
}

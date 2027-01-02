// Chaque essai utilise une seule résolution et une nouvelle connexion HTTPS vers un pair vérifié.
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";

const LOCALE = "DESTINATION_LOCALE";
const NON_RESOLUE = "DESTINATION_NON_RESOLUE";
const PAIR_DIFFERENT = "DESTINATION_PAIR_DIFFERENT";
const PROXY = "DESTINATION_PROXY";

const erreurDestination = (code) => Object.assign(new Error(code), { code });
export const signalEssai = () => AbortSignal.timeout(20_000);

export function motifDestination(code, saut = false) {
  switch (code) {
    case LOCALE: return saut ? "Redirigée vers une adresse du réseau local : non suivie." : "Adresse du réseau local : non essayée.";
    case NON_RESOLUE: return saut ? "Adresse de redirection non résolue : non suivie." : "Adresse non résolue : non essayée.";
    case PAIR_DIFFERENT: return "La connexion ne correspond pas à la destination vérifiée : essai interrompu.";
    case PROXY: return "Un proxy est demandé : la destination finale ne peut pas être vérifiée.";
    default: return null;
  }
}

export function proxyDemande(env = process.env, argumentsNode = process.execArgv) {
  return Boolean(env.HTTPS_PROXY || env.https_proxy) && (
    env.NODE_USE_ENV_PROXY === "1" ||
    argumentsNode.includes("--use-env-proxy") ||
    /(?:^|\s)--use-env-proxy(?:\s|$)/.test(env.NODE_OPTIONS ?? "")
  );
}

function ipNormalisee(ip) {
  if (typeof ip !== "string") return null;
  const famille = isIP(ip);
  if (famille === 4) return { address: ip, family: 4 };
  if (famille !== 6 || ip.includes("%")) return null;
  const canonique = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  // IPv4 écrite en IPv6 (::ffff:0:0/96) ou traduite (64:ff9b::/96) : jugée comme l'IPv4 qu'elle désigne.
  const portee = canonique.match(/^(?:::ffff|64:ff9b:):(?:([0-9a-f]{1,4}):)?([0-9a-f]{1,4})?$/);
  if (!portee) return { address: canonique, family: 6 };
  const haut = Number.parseInt(portee[1] ?? "0", 16), bas = Number.parseInt(portee[2] ?? "0", 16);
  return { address: [haut >>> 8, haut & 255, bas >>> 8, bas & 255].join("."), family: 4 };
}

function ipLocale({ address, family }) {
  if (family === 4) {
    const [x, y] = address.split(".").map(Number);
    return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y < 128) || (x === 169 && y === 254)
      || (x === 172 && y >= 16 && y < 32) || (x === 192 && y === 168) || (x === 198 && (y === 18 || y === 19));
  }
  return address === "::" || address === "::1" || /^f[cd]/.test(address) || /^fe[89ab]/.test(address) || address.startsWith("ff");
}

/** Les différentes écritures d'une même IP appliquent la même politique. Une IP invalide est refusée. */
export function adressePrivee(ip) {
  const normalisee = ipNormalisee(ip);
  return !normalisee || ipLocale(normalisee);
}

function avecEcheance(signal, operation) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const interrompre = () => reject(signal.reason);
    const nettoyer = () => signal.removeEventListener("abort", interrompre);
    signal.addEventListener("abort", interrompre, { once: true });
    // getaddrinfo ne reçoit pas le signal. Un résultat tardif est ignoré par cet essai.
    Promise.resolve().then(operation).then(
      (resultat) => { nettoyer(); resolve(resultat); },
      (erreur) => { nettoyer(); reject(erreur); },
    );
  });
}

const resoudreNom = (hote) => lookup(hote, { all: true, verbatim: true });

async function destination(url, resoudre, signal) {
  const hote = url.hostname.replace(/^\[|\]$/g, "");
  const nom = hote.replace(/\.$/, "");
  if (nom === "localhost" || nom.endsWith(".localhost") || nom.endsWith(".local") || nom.endsWith(".internal"))
    throw erreurDestination(LOCALE);

  const famille = isIP(hote);
  let reponses;
  try {
    reponses = famille ? [{ address: hote, family: famille }] : await avecEcheance(signal, () => resoudre(hote));
    signal.throwIfAborted();
  } catch { throw erreurDestination(NON_RESOLUE); }
  if (!Array.isArray(reponses) || !reponses.length) throw erreurDestination(NON_RESOLUE);
  const adresses = Array.from(reponses, (r) => {
    const ip = ipNormalisee(r?.address);
    if (!ip || (r.family != null && r.family !== isIP(r.address))) throw erreurDestination(NON_RESOLUE);
    if (ipLocale(ip)) throw erreurDestination(LOCALE);
    return ip;
  });
  return { hote, adresses };
}

/** Garde historique du registre. Désormais, une adresse sans preuve de résolution est bloquée aussi. */
export async function cibleLocale(adresse, resoudre = resoudreNom) {
  try { await destination(new URL(adresse), resoudre, signalEssai()); return false; } catch { return true; }
}

/**
 * Prépare une lecture HTTPS liée à une URL et à ses adresses vérifiées. La requête conserve le nom
 * original pour Host, SNI et le contrôle du certificat. Le transport ne refait aucune résolution.
 */
export async function preparerTransport(adresse, { resoudre = resoudreNom, signal = signalEssai(), proxy = false, demander = request } = {}) {
  const url = new URL(adresse);
  if (url.protocol !== "https:" || url.username || url.password || url.search) throw new Error("Adresse https attendue, sans identifiant ni paramètre");
  if (proxy) throw erreurDestination(PROXY);
  const { hote, adresses } = await destination(url, resoudre, signal);
  const verifierPair = (pair) => {
    const ip = ipNormalisee(pair);
    return ip && !ipLocale(ip) && adresses.some((a) => a.address === ip.address && a.family === ip.family);
  };

  return (lien, { headers }) => {
    signal.throwIfAborted();
    if (lien !== url.href) throw erreurDestination(PAIR_DIFFERENT);
    return new Promise((resolve, reject) => {
      const req = demander(url, {
        agent: false,
        method: "GET",
        headers: { ...headers, "Accept-Encoding": "identity" },
        rejectUnauthorized: true,
        signal,
        lookup(nom, options, callback) {
          if (nom !== hote) { callback(erreurDestination(PAIR_DIFFERENT)); return; }
          const compatibles = options.family ? adresses.filter((ip) => ip.family === options.family) : adresses;
          if (!compatibles.length) { callback(erreurDestination(NON_RESOLUE)); return; }
          if (options.all) callback(null, compatibles.map((ip) => ({ ...ip })));
          else callback(null, compatibles[0].address, compatibles[0].family);
        },
      }, (reponse) => {
        resolve({
          status: reponse.statusCode,
          headers: { get: (nom) => reponse.headers[nom] ?? null },
          body: Readable.toWeb(reponse),
        });
      });
      req.once("error", reject);
      req.once("socket", (socket) => {
        // Avec un agent par requête, cette connexion n'est pas reprise. Attendre le pair et
        // le certificat avant d'émettre les en-têtes et le chemin de la requête.
        socket.once("secureConnect", () => {
          if (!verifierPair(socket.remoteAddress)) req.destroy(erreurDestination(PAIR_DIFFERENT));
          else req.end();
        });
      });
    });
  };
}

export async function requeteVerifiee(adresse, options) {
  return (await preparerTransport(adresse, options))(adresse, options);
}

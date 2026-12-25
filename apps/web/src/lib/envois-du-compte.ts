/**
 * Un envoi commencé sous un compte ne part jamais sous un autre. Le cookie de session est commun aux onglets : quand un
 * autre compte se connecte ailleurs, une requête d'ici partirait avec sa session. Deux barrières, posées une fois pour
 * toute l'application (`main.tsx`) autour de `fetch` :
 *
 * 1. Toute écriture vers l'API dit pour quel compte elle est faite (`X-Fadi-Compte`, empreinte du compte affiché, ou
 *    « aucun » après une déconnexion). Le serveur la compare au compte de la session, seule autorité, et refuse avant
 *    d'écrire si elles diffèrent ; l'onglet relit alors son identité et oublie ce qu'il gardait. Sans en-tête du tout, la page
 *    est ancienne : le serveur la refuse aussi (X-356), d'où « inconnu » quand la page n'a pas encore de compte à dire.
 * 2. Quand le compte de l'onglet change, tout ce qui est en vol est interrompu : une suite d'étapes (lire, puis écrire)
 *    ne continue pas pour le compte suivant. Une suite qui se relance d'elle-même s'arrête avec `signalDuCompte()`.
 *
 * `/auth/` reste dehors : se connecter, c'est justement changer de compte. Les réglages du compte connecté (`/auth/me…`)
 * sont des écritures comme les autres ; sa lecture, elle, n'est jamais interrompue.
 */
import { EVENEMENT_IDENTITE_CHANGEE } from "./purge-stockage-compte";

export const EN_TETE_COMPTE = "X-Fadi-Compte";
const AUCUN = "aucun";
/** Aucun compte encore affiché par la page, ou empreinte impossible : dit au serveur que la page est à jour, sans plus. */
const INCONNU = "inconnu";

interface Compte { readonly id: string | null; readonly empreinte: Promise<string | null>; readonly fin: AbortController; signale: boolean }
/** `null` : aucun compte n'a encore été affiché dans cette page (démarrage, page publique). */
let compte: Compte | null = null;

const empreinte = async (id: string): Promise<string | null> => {
  try {
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id)))].map((o) => o.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
};

/** Compte affiché par l'onglet ; appelé à chaque rendu, sans effet s'il n'a pas changé. */
export function poserCompteDesEnvois(id: string | null): void {
  if (compte ? compte.id === id : id === null) return;
  const avant = compte;
  compte = { id, empreinte: id === null ? Promise.resolve(AUCUN) : empreinte(id), fin: new AbortController(), signale: false };
  avant?.fin.abort(new DOMException("Le compte a changé.", "AbortError"));
}

/** Interrompu quand le compte affiché change. À relever au départ d'une suite d'envois, jamais au moment d'envoyer. */
export const signalDuCompte = (): AbortSignal => (compte?.fin ?? new AbortController()).signal;

/**
 * `fetch` lié au compte affiché maintenant, pour un cadre ouvert dans la page (outil Parcelle) : ses envois passent les deux
 * barrières, et s'arrêtent avec ce compte même si le cadre vit encore quand un autre s'affiche.
 */
export function envoisDuCompteAffiche(cible: Pick<typeof globalThis, "fetch"> = globalThis): typeof fetch {
  const signal = signalDuCompte();
  return async (entree, init) => {
    signal.throwIfAborted();
    return cible.fetch(entree, { ...init, signal: reunir(init?.signal, signal) });
  };
}

const reunir = (a: AbortSignal | null | undefined, b: AbortSignal): AbortSignal => {
  if (!a) return b;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([a, b]);
  const c = new AbortController();
  for (const s of [a, b]) { if (s.aborted) c.abort(s.reason); else s.addEventListener("abort", () => c.abort(s.reason), { once: true }); }
  return c.signal;
};

/** Pose les deux barrières autour du `fetch` de la page. Rend de quoi les retirer (essais). */
export function installerEnvoisDuCompte(cible: Window & typeof globalThis = window): () => void {
  const natif = cible.fetch;
  const garde: typeof fetch = async (entree, init) => {
    const c = compte;
    const requete = typeof Request !== "undefined" && entree instanceof Request ? entree : null;
    const adresse = new URL(requete ? requete.url : String(entree), cible.location.href);
    const ecrit = !["GET", "HEAD"].includes((init?.method ?? requete?.method ?? "GET").toUpperCase());
    if (adresse.origin !== cible.location.origin || (adresse.pathname.startsWith("/auth/") && !(ecrit && /^\/auth\/me(\/|$)/.test(adresse.pathname)))) return natif.call(cible, entree, init);
    if (!c && !ecrit) return natif.call(cible, entree, init);
    const signal = c ? reunir(init?.signal ?? requete?.signal, c.fin.signal) : init?.signal ?? requete?.signal;
    if (!ecrit) return natif.call(cible, entree, { ...init, signal });
    const headers = new Headers(init?.headers ?? requete?.headers);
    headers.set(EN_TETE_COMPTE, (await c?.empreinte) ?? INCONNU);
    const r = await natif.call(cible, entree, { ...init, headers, ...(signal ? { signal } : {}) });
    // Le serveur connaît un autre compte que celui affiché ici : l'onglet relit son identité (une fois par compte).
    if (r.status === 409 && r.headers.get(EN_TETE_COMPTE) === "autre" && c && c === compte && !c.signale) {
      c.signale = true;
      cible.dispatchEvent(new Event(EVENEMENT_IDENTITE_CHANGEE));
    }
    return r;
  };
  cible.fetch = garde;
  return () => { if (cible.fetch === garde) cible.fetch = natif; };
}

/** Essais : comme au chargement de la page. */
export function oublierCompteDesEnvois(): void { compte = null; }

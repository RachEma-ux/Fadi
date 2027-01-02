import { oublierCadrages } from "./cadrage-studio05";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { definirCompteOnglet, ecouterIdentiteChangee, oublierCleMaptilerFadi } from "./maptiler";
import { ApiError, accountApi, api, ecouterSessionPerdue, type CurrentUser } from "./api";
import { localStore } from "./local-store";
import { QUERY_CACHE_VERSION } from "./query-persister";
import { conflictsStore } from "./mutations";
import { oublierBrouillons } from "./com-brouillons";
import { oublierSaisies } from "./saisie-gardee";
import { EVENEMENT_IDENTITE_CHANGEE, oublierStockageCompte, oublierStockageOnglet, rendreCleMaptiler } from "./purge-stockage-compte";
import { ecouterCompteAutreOnglet } from "./session-onglets";
import { deconnexionAcceptee } from "./travail-non-envoye";
import { AvisMiseDeCote } from "./avis-mise-de-cote";
import { collecterOuRien, compteExpire, empreinteCompte, encoreValables, ranger, rendreMiseDeCote, retourMiseDeCote, reunirPlanches, verifierRetours, type ContenuDeCote } from "./mise-de-cote";

interface AuthState {
  user: CurrentUser | null;
  /** Encore en train de vérifier la session au chargement de la page. */
  loading: boolean;
  /** `"mfa"` : mot de passe accepté, code de double authentification attendu (`loginMfa`). */
  login(email: string, password: string): Promise<"ok" | "mfa">;
  loginMfa(input: { code: string } | { recoveryCode: string }): Promise<void>;
  /** Session ouverte par une autre voie (activation d'une invitation) : adoptée comme une connexion. */
  adoptSession(u: CurrentUser): Promise<void>;
  /** Demande d'inscription : aucun compte ni session ici, le lien de création part par courriel. */
  register(email: string): Promise<void>;
  /** `false` : du travail n'était pas encore envoyé et la personne reste. `sansDemander` : le compte se ferme. */
  logout(sansDemander?: boolean): Promise<boolean>;
  /** Nom affiché (Paramètres → Compte) ; null pour l'effacer. */
  updateProfile(displayName: string | null): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

const LAST_USER_KEY = "fadi.lastUser";

/** Le dernier utilisateur connu de cet appareil (pour relire hors-ligne ce qui a déjà été lu) ; le serveur reste seul juge à chaque requête. */
export function readLastUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem(LAST_USER_KEY);
    return raw ? (JSON.parse(raw) as CurrentUser) : null;
  } catch {
    return null;
  }
}
function writeLastUser(u: CurrentUser | null) {
  try {
    if (u) localStorage.setItem(LAST_USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(LAST_USER_KEY);
  } catch {
    /* stockage indisponible : la session reste vérifiée à chaque chargement */
  }
}

/** Une erreur de `/auth/me` ne vaut « plus de session » que si le serveur l'a dit (401) ; une panne ou une limitation n'efface rien. */
export function forgetsSession(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

/**
 * Oubli de ce que l'utilisateur précédent a laissé sur l'appareil (gestion des comptes, phase 2) : cache des requêtes
 * (mémoire et persistance IndexedDB), conflits affichés, lots de l'Atelier, modèles mis en cache, brouillons et versions
 * lues de Studio, utilisateur mémorisé. Appelé à la déconnexion, quand le serveur répond 401 (session expirée ou
 * révoquée) et quand un autre compte se connecte : rien n'est rejoué ni montré sous un autre compte.
 * Seule la clé MapTiler que l'utilisateur a demandé de conserver est mise de côté pour son compte, et rendue à son retour.
 *
 * `expiree` : empreinte du compte dont le serveur a dit que la session a simplement expiré. Seule exception : ce que ce
 * compte, s'il est bien celui de l'appareil, n'avait pas encore envoyé est mis de côté pour lui (`mise-de-cote.ts`) ; sans
 * elle, ou si l'appareil en connaît un autre, ce qui était de côté est effacé aussi.
 * `encore` : relu après les lectures ; faux, l'onglet a changé de compte entre-temps et rien n'est oublié ici.
 */
export async function forgetDevice(queryClient: ReturnType<typeof useQueryClient>, { expiree = null, memoire = null, encore = () => true }: { expiree?: string | null; memoire?: ContenuDeCote | null; encore?: () => boolean } = {}) {
  // D-BD-12 : la quarantaine n'est vidée que si un compte était connu de l'appareil (rien à séparer sinon : premier
  // démarrage après une montée de version, sans session, l'utilisateur doit encore pouvoir la consulter et l'exporter).
  const dernierCompte = readLastUser();
  const compteConnu = dernierCompte !== null;
  const compte = dernierCompte?.id ?? null;
  const sienne = expiree !== null && compte !== null && await empreinteCompte(compte) === expiree;
  const contenu = sienne ? memoire ?? await collecterOuRien(queryClient, compte) : null;
  const reunir = contenu ? await reunirPlanches() : null;
  if (!encore()) return;
  retourMiseDeCote.oublier();
  queryClient.clear();
  conflictsStore.clearAll();
  // Brouillons de la Communication : jamais relus ni envoyés par un autre compte du même appareil.
  oublierBrouillons();
  // Saisies non enregistrées gardées en mémoire : jamais montrées ni envoyées par le compte suivant.
  oublierSaisies();
  oublierCadrages();
  // T11-5 : la clé MapTiler fournie par la plateforme, gardée en mémoire, est relue par le compte suivant.
  oublierCleMaptilerFadi();
  writeLastUser(null);
  localStore.setOwner(null);
  await localStore.removeValue(QUERY_CACHE_VERSION);
  await localStore.studioOublierTout().catch(() => undefined);
  await localStore.oublierTout(expiree === null || (compte !== null && !sienne) ? undefined
    : (lignes) => (compte !== null ? ranger(lignes, { compte, empreinte: expiree }, contenu, reunir) : encoreValables(lignes, Date.now(), expiree)));
  // BD-7.1 (constat A2) : la quarantaine (lignes sans propriétaire) n'est ni lue ni exportée par le compte suivant.
  if (compteConnu) await localStore.quarantaineVider();
  // BD-1.7 : presse-papiers et préférences de l'Atelier, état GeoData, clé MapTiler… (purge-stockage-compte.ts).
  oublierStockageCompte(dernierCompte?.id ?? null);
}

/**
 * Oubli de ce que CET onglet garde du compte précédent (relecture de T11, P2) : clé et données de `sessionStorage`,
 * cache des requêtes, conflits et files en mémoire, propriétaire des lots, clé MapTiler. `sessionStorage` est propre à
 * l'onglet : aucun autre ne peut le vider. Rien n'est écrit dans le stockage partagé, qui peut déjà porter les données
 * du nouveau compte et dont une écriture serait relue ailleurs comme un nouveau changement.
 */
export function oublierOnglet(queryClient: ReturnType<typeof useQueryClient>): void {
  definirCompteOnglet(null);
  oublierCleMaptilerFadi();
  queryClient.clear();
  conflictsStore.oublierMemoire();
  localStore.setOwner(null);
  localStore.oublierMemoire();
  oublierSaisies();
  oublierCadrages();
  retourMiseDeCote.oublier();
  oublierStockageOnglet();
}

/**
 * BD-7.4 (chantier base-donnees, constat A5) : garde « session perdue en cours de session ». Appelée sur chaque 401
 * `authentication_required` (`ecouterSessionPerdue`) ; ne purge que si un compte est connu de l'appareil (le 401 du
 * démarrage est traité par la vérification de `/auth/me`), une seule fois pour une rafale de 401 simultanés.
 */
export function creerGardeSession(o: { connecte: () => boolean; purger: (err?: ApiError) => Promise<void> }): (err?: ApiError) => Promise<void> {
  let enCours: Promise<void> | null = null;
  return (err) => {
    if (enCours) return enCours;
    if (!o.connecte()) return Promise.resolve();
    enCours = o.purger(err).catch(() => undefined).finally(() => { enCours = null; });
    return enCours;
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef<CurrentUser | null>(null);
  userRef.current = user;
  definirCompteOnglet(user?.id ?? null);
  // Le compte est affiché : ce qui l'attendait de côté est-il encore à lui ?
  const compteAffiche = user?.id;
  useEffect(() => {
    if (!compteAffiche) return;
    const verifier = () => void verifierRetours().catch(() => undefined);
    verifier();
    window.addEventListener("online", verifier);
    return () => window.removeEventListener("online", verifier);
  }, [compteAffiche]);
  // Une lecture de `/auth/me` partie avant un changement de compte n'est jamais adoptée après lui.
  const lecture = useRef(0);

  // BD-7.4 : un 401 en cours de session purge l'appareil comme la déconnexion, puis ramène à la connexion.
  useEffect(() => {
    const garde = creerGardeSession({
      connecte: () => userRef.current !== null,
      purger: async (err) => {
        const compte = userRef.current?.id ?? null;
        const expiree = compteExpire(err);
        // Un changement de compte fait dans un autre onglet pendant ces lectures a sa propre suite (`relire`), qui prime.
        const numero = lecture.current;
        const encore = () => numero === lecture.current;
        // L'écran tient encore la saisie : elle est lue avant qu'il se ferme.
        const memoire = expiree && compte && readLastUser()?.id === compte && await empreinteCompte(compte) === expiree ? await collecterOuRien(queryClient, compte) : null;
        if (!encore()) return;
        userRef.current = null;
        setUser(null);
        await forgetDevice(queryClient, memoire ? { expiree, memoire, encore } : { encore });
      },
    });
    return ecouterSessionPerdue((err) => { void garde(err); });
  }, [queryClient]);

  // Contre-revue de A (P2) : un changement de compte fait dans un autre onglet (déconnexion, autre compte, stockage vidé)
  // change la génération des clés et annule les lectures et collectes MapTiler en vol de cet onglet ; le signal d'oubli
  // est relayé aux modules déjà chargés (Parcelle, Atelier). Relecture de T11 (P2) : l'onglet se vide entièrement, puis
  // adopte le compte de la session. Même traitement quand une collecte constate le changement sans signal entre onglets.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const relire = async (constate: "autre-onglet" | "ici") => {
      const numero = ++lecture.current;
      // Cause inconnue (déconnexion, autre compte, session perdue) : cet onglet oublie d'abord, sans rien collecter ni écrire.
      userRef.current = null;
      setUser(null);
      setLoading(true); // l'écran de l'ancien compte est démonté le temps de la relecture
      oublierOnglet(queryClient);
      try {
        const u = await api.me();
        if (numero !== lecture.current) return;
        // Constat fait ici : aucun onglet n'a purgé l'appareil. Sinon le stockage partagé est l'affaire de l'autre onglet.
        if (constate === "ici") {
          const precedent = readLastUser();
          if (precedent && precedent.id !== u.id) await forgetDevice(queryClient);
          if (numero !== lecture.current) return;
          await rendreMiseDeCote(u.id);
          rendreCleMaptiler(u.id);
          writeLastUser(u);
        }
        localStore.setOwner(u.id);
        setUser(u);
      } catch (err) {
        // Identité non confirmée : aucun compte n'est affiché. Une session perdue constatée ici purge aussi l'appareil.
        if (numero !== lecture.current || !forgetsSession(err)) return;
        if (constate === "ici") await forgetDevice(queryClient, { expiree: compteExpire(err) });
      } finally {
        if (numero === lecture.current) setLoading(false);
      }
    };
    const constater = () => { void relire("ici"); };
    const retraits = [ecouterCompteAutreOnglet(window, () => { void relire("autre-onglet"); }), ecouterIdentiteChangee(constater)];
    window.addEventListener(EVENEMENT_IDENTITE_CHANGEE, constater);
    return () => {
      for (const retirer of retraits) retirer();
      window.removeEventListener(EVENEMENT_IDENTITE_CHANGEE, constater);
    };
  }, [queryClient]);

  /** Un autre utilisateur sur le même appareil ne doit pas relire le cache du précédent : cache vidé (mémoire et IndexedDB). */
  async function adopt(fromLogin: CurrentUser) {
    // La réponse de connexion ne porte pas tout l'état du compte (`adminEnabled`) : relu une fois, sinon gardée telle quelle.
    lecture.current++;
    const u = await api.me().catch(() => fromLogin);
    const previous = readLastUser();
    if (previous && previous.id !== u.id) await forgetDevice(queryClient);
    await rendreMiseDeCote(u.id);
    rendreCleMaptiler(u.id);
    localStore.setOwner(u.id);
    setUser(u);
    writeLastUser(u);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    const numero = lecture.current;
    const perimee = () => cancelled || numero !== lecture.current;
    void localStore.miseDeCoteRemplacer(encoreValables);
    api
      .me()
      .then(async (u) => {
        if (perimee()) return;
        // La session ouverte n'est pas celle du dernier utilisateur connu : ce qu'il a laissé sur l'appareil est oublié.
        const previous = readLastUser();
        if (previous && previous.id !== u.id) await forgetDevice(queryClient);
        await rendreMiseDeCote(u.id);
        if (perimee()) return;
        rendreCleMaptiler(u.id);
        localStore.setOwner(u.id);
        setUser(u);
        writeLastUser(u);
      })
      .catch(async (err: unknown) => {
        if (perimee()) return;
        // Seule une réponse 401 dit « pas de session » (expirée, déconnectée) : état normal pour un visiteur,
        // l'utilisateur mémorisé est oublié. Tout le reste — pas de réponse (réseau), serveur en erreur (5xx),
        // limitation (429) — est « serveur indisponible pour l'instant » : on garde le dernier utilisateur
        // connu pour relire ce qui a déjà été lu et conserver le travail en attente ; chaque requête au
        // serveur re-vérifiera la session, et un 401 réel ramènera à la connexion.
        if (forgetsSession(err)) {
          // Session expirée ou révoquée : ce que le compte précédent a laissé sur l'appareil est oublié (défaut PR #1).
          // Simplement expirée : ce qui n'était pas envoyé attend ce compte, sept jours au plus.
          await forgetDevice(queryClient, { expiree: compteExpire(err) });
          return;
        }
        const last = readLastUser();
        localStore.setOwner(last?.id ?? null);
        setUser(last);
      })
      .finally(() => {
        if (!perimee()) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value: AuthState = {
    user,
    loading,
    async login(email, password) {
      const result = await api.login(email, password);
      if (result.mfaRequired) return "mfa";
      await adopt(result);
      return "ok";
    },
    async loginMfa(input) {
      await adopt(await accountApi.loginMfa(input));
    },
    adoptSession: adopt,
    async register(email) {
      await api.register(email);
    },
    async updateProfile(displayName) {
      const u = await api.updateProfile(displayName);
      setUser(u);
      writeLastUser(u);
    },
    async logout(sansDemander = false) {
      if (!sansDemander && user && !(await deconnexionAcceptee(queryClient, user.id))) return false;
      // La purge locale a lieu même si le serveur est injoignable : l'appareil ne garde rien du compte.
      await api.logout().catch(() => undefined);
      setUser(null);
      await forgetDevice(queryClient);
      return true;
    },
  };

  return <AuthContext.Provider value={value}>{children}{user && <AvisMiseDeCote />}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function describeAuthError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "invalid_credentials":
        return "E-mail ou mot de passe incorrect.";
      case "registration_failed":
        return "Impossible de créer ce compte.";
      case "invalid_input":
        return "Vérifiez le format de l'e-mail et la longueur du mot de passe (12 caractères minimum).";
      case "weak_password":
        return err.serverMessage ?? "Ce mot de passe est refusé : choisissez-en un autre (12 caractères minimum).";
      case "account_suspended":
        return "Ce compte est suspendu : contactez l'administrateur de la plateforme.";
      case "deletion_pending":
        return "La suppression de ce compte est programmée : utilisez le lien d'annulation reçu par courriel pour la révoquer.";
      case "too_many_attempts":
        return err.serverMessage ?? "Trop de tentatives : réessayez dans quelques minutes.";
      case "invalid_code":
        return "Code incorrect ou déjà utilisé.";
      case "mfa_session_expired":
        return "L'étape de connexion a expiré : saisissez de nouveau votre mot de passe.";
      default:
        if (err.status === 429) return "Trop de tentatives : réessayez dans quelques minutes.";
        return "Une erreur est survenue. Réessayez.";
    }
  }
  return "Une erreur est survenue. Réessayez.";
}

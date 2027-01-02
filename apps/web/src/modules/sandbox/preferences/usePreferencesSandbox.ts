/**
 * Préférences d'outils du Sandbox (lot 5) : lues sur le serveur, par compte ; la dernière version reçue est gardée en
 * copie locale. Hors connexion ou en cas d'erreur, la copie locale sert ; si rien n'a jamais été reçu, le profil
 * Standard s'applique. Un changement est appliqué tout de suite puis enregistré, un enregistrement à la fois ; un
 * enregistrement manqué est renvoyé au retour du réseau, et seulement au compte à qui il appartient. Seules ces préférences passent par le serveur : le brouillon de dessin reste local.
 */
import { annoncerChangementExtensions, ecouterChangementExtensions } from "./annonce-extensions";
import { signalDuCompte } from "../../../lib/envois-du-compte";
import { useCallback, useEffect, useRef, useState } from "react";
import { CATALOGUE_LIVRE, PREFERENCES_SANDBOX_DEFAUT, ajouterRecente, basculerExtension, lireCatalogue, lirePreferencesSandbox, type FicheCatalogue, type PreferencesSandbox } from "@parcours/sandbox-planche-model";
import { enregistrerPreferencesServeur, lirePreferencesServeur } from "./client";
import { fusionPreferences, unOngletALaFois } from "./fusion-preferences";

/** Copie locale (stockage de l'appareil) de la dernière version reçue, et d'un changement pas encore enregistré. */
export const CLE_PREFERENCES = "fadi.sandbox.preferences";

/** `serveur` : à jour avec le compte ; `copie` : copie locale (hors connexion, erreur) ; `defaut` : rien reçu ; `enregistrement` : en cours. */
export type EtatPreferences = "chargement" | "serveur" | "copie" | "defaut" | "enregistrement";

interface Copie {
  readonly preferences: PreferencesSandbox;
  /** État du compte sur lequel `preferences` a été changé ; `null` : inconnu (copie d'avant ce champ, avec un changement en attente). */
  readonly base: PreferencesSandbox | null;
  /** Un changement local attend d'être enregistré. */
  readonly enAttente: boolean;
  readonly recue: boolean;
  /**
   * Compte auquel la copie appartient (renvoyé par le serveur) ; `null` si aucun compte n'a encore répondu. Un changement
   * en attente n'est envoyé qu'au même compte : sur un navigateur partagé, la copie d'un autre compte est remplacée.
   */
  readonly compte: string | null;
  /** Dernier catalogue des extensions reçu de la plateforme (une copie d'avant le catalogue vaut le catalogue livré). */
  readonly catalogue: readonly FicheCatalogue[];
}

function lireCopie(): Copie | null {
  try {
    const brut = window.localStorage.getItem(CLE_PREFERENCES);
    if (!brut) return null;
    const v = JSON.parse(brut) as { preferences?: unknown; base?: unknown; enAttente?: unknown; recue?: unknown; compte?: unknown; catalogue?: unknown };
    const preferences = lirePreferencesSandbox(v.preferences);
    return { preferences, base: v.base ? lirePreferencesSandbox(v.base) : v.enAttente === true ? null : preferences, enAttente: v.enAttente === true, recue: v.recue === true, compte: typeof v.compte === "string" ? v.compte : null, catalogue: lireCatalogue(v.catalogue) };
  } catch {
    return null;
  }
}
function ecrireCopie(c: Copie): void {
  try {
    window.localStorage.setItem(CLE_PREFERENCES, JSON.stringify(c));
  } catch {
    // Stockage indisponible (navigation privée) : la préférence reste en mémoire pour la séance.
  }
}

/**
 * Report, dans la copie locale, d'une extension installée ou désinstallée hors de la Planche (page « Extensions ») et
 * déjà enregistrée sur le compte. Sans lui, une copie restée « en attente » (changement fait hors connexion) serait
 * renvoyée telle quelle à la prochaine ouverture de la Planche et annulerait ce geste. Pur : rend la copie à écrire, ou
 * `null` s'il n'y a rien à écrire (aucune copie, copie illisible ou copie d'un autre compte).
 */
export function copieAvecExtension(brut: string | null, compte: string, id: string, installee: boolean): string | null {
  if (!brut) return null;
  try {
    const v = JSON.parse(brut) as Record<string, unknown>;
    if (v["compte"] !== compte) return null;
    const avec = (brutes: unknown) => { const p = lirePreferencesSandbox(brutes); return { ...p, extensions: basculerExtension(p.extensions, id, installee) }; };
    return JSON.stringify({ ...v, preferences: avec(v["preferences"]), ...(v["base"] ? { base: avec(v["base"]) } : {}) });
  } catch {
    return null;
  }
}
/** Applique `copieAvecExtension` à la copie du navigateur ; sans effet si le stockage est indisponible. */
export function reporterExtensionDansCopie(compte: string, id: string, installee: boolean): void {
  try {
    const suite = copieAvecExtension(window.localStorage.getItem(CLE_PREFERENCES), compte, id, installee);
    if (suite !== null) window.localStorage.setItem(CLE_PREFERENCES, suite);
  } catch {
    // Stockage indisponible : rien à reporter.
  }
}

export interface PreferencesSandboxEtat {
  readonly preferences: PreferencesSandbox;
  /** Compte confirmé pour cette séance, jamais tiré d'une copie appartenant à une séance antérieure. */
  readonly compteVerifie: string | null;
  /**
   * Catalogue des extensions réglé par la plateforme : dernier reçu, sinon celui de la copie locale, sinon le catalogue
   * livré. Ce qui est actif pour le compte se déduit des deux (`choixEffectif(preferences.extensions, catalogue)`).
   */
  readonly catalogue: readonly FicheCatalogue[];
  readonly etat: EtatPreferences;
  /** Applique un changement tout de suite et l'enregistre sur le compte. */
  readonly modifier: (p: PreferencesSandbox) => void;
  /** Retour au profil Standard, sans favori ni regroupement ; « Mes scripts » et les récentes sont gardés (ce ne sont pas des réglages d'affichage). */
  readonly reinitialiser: () => void;
  /**
   * Récentes (F20, lot 0) : `<nature>:<id>` lancé vient en tête des récentes du compte, enregistrées comme le reste.
   * Lit toujours la dernière version (aucune fermeture périmée) ; sans effet si l'entrée y est déjà en tête.
   */
  readonly noterRecente: (cle: string) => void;
}

export function usePreferencesSandbox(): PreferencesSandboxEtat {
  const depart = useRef(lireCopie());
  // Compte à l'ouverture de l'écran : quand il change, plus rien ne part ni ne s'écrit d'ici, relance comprise.
  const [arret] = useState(signalDuCompte);
  const [preferences, setPreferences] = useState<PreferencesSandbox>(depart.current?.preferences ?? PREFERENCES_SANDBOX_DEFAUT);
  const [compteVerifie, setCompteVerifie] = useState<string | null>(null);
  const [etat, setEtat] = useState<EtatPreferences>("chargement");
  const [catalogue, setCatalogue] = useState<readonly FicheCatalogue[]>(depart.current?.catalogue ?? CATALOGUE_LIVRE);
  const catalogueRef = useRef(catalogue);
  const recevoirCatalogue = (c: readonly FicheCatalogue[]) => {
    catalogueRef.current = c;
    setCatalogue((avant) => (JSON.stringify(avant) === JSON.stringify(c) ? avant : c));
  };
  const courante = useRef(preferences);
  // Préférences affichées : un geste part de ce que la personne voit.
  const ecran = useRef(preferences);
  ecran.current = preferences;
  // Dernier état du compte connu ici : seul ce qui a changé depuis est envoyé, le reste vient du compte relu.
  const base = useRef(depart.current ? depart.current.base : PREFERENCES_SANDBOX_DEFAUT);
  // Envoi parti sans réponse : s'il se retrouve tel quel sur le compte, il y était arrivé et `geste` devient l'état de départ.
  const sansReponse = useRef<{ readonly envoye: PreferencesSandbox; readonly geste: PreferencesSandbox } | null>(null);
  const enAttente = useRef(depart.current?.enAttente ?? false);
  const recue = useRef(depart.current?.recue ?? false);
  const compte = useRef(depart.current?.compte ?? null);
  // Le compte connecté a répondu pendant cette séance : un changement en attente peut lui être envoyé.
  const compteConfirme = useRef(false);
  // Un changement fait pendant cette séance appartient au compte connecté, même avant sa réponse.
  const modifieIci = useRef(false);
  const enVol = useRef(false);
  // Avance à chaque changement fait ici et à chaque enregistrement accepté : une lecture du compte partie avant est périmée.
  const etape = useRef(0);
  // Un autre onglet a annoncé un choix pendant un envoi d'ici : le compte est relu dès que cet envoi est accepté.
  const aRelire = useRef(false);
  // Numéro de la dernière lecture lancée : deux lectures peuvent revenir dans le désordre, seule la dernière compte.
  const lecture = useRef(0);
  const relire = useRef<() => void>(() => undefined);
  const monte = useRef(false);
  const replie = () => setEtat(recue.current ? "copie" : "defaut");
  const copie = (p: PreferencesSandbox) => { if (!arret.aborted) ecrireCopie({ preferences: p, base: base.current, enAttente: enAttente.current, recue: recue.current, compte: compte.current, catalogue: catalogueRef.current }); };

  const montrer = (p: PreferencesSandbox) => {
    courante.current = p;
    setPreferences((avant) => (JSON.stringify(avant) === JSON.stringify(p) ? avant : p));
  };

  /**
   * Un seul enregistrement à la fois : quand il revient, la dernière version demandée repart si elle a changé entre-temps.
   * Le dernier geste est donc toujours la dernière écriture sur le serveur. Le compte est relu juste avant : les
   * changements faits ici s'y ajoutent, ceux d'un autre onglet restent.
   */
  const envoyer = useCallback(async () => {
    if (enVol.current || arret.aborted) return;
    enVol.current = true;
    setEtat("enregistrement");
    try {
      while (!arret.aborted) {
        const p = courante.current;
        try {
          const r = await unOngletALaFois(async () => {
            const lu = await lirePreferencesServeur();
            if (arret.aborted || (compte.current !== null && lu.compte !== compte.current)) throw new Error("le compte a changé");
            // Illisible par cette version de la page (lecture tolérante : les défauts mêmes) : rien à réunir.
            const aReunir = base.current !== null && lu.preferences !== PREFERENCES_SANDBOX_DEFAUT;
            if (aReunir && sansReponse.current && JSON.stringify(lirePreferencesSandbox(sansReponse.current.envoye)) === JSON.stringify(lu.preferences)) base.current = sansReponse.current.geste;
            const envoye = aReunir ? fusionPreferences(base.current!, p, lu.preferences) : p;
            sansReponse.current = { envoye, geste: p };
            return enregistrerPreferencesServeur(envoye);
          });
          etape.current += 1;
          sansReponse.current = null;
          if (courante.current !== p) {
            base.current = p; // Le changement suivant a été fait sur `p`.
            continue;
          }
          base.current = r.preferences;
          montrer(r.preferences);
          enAttente.current = false;
          recue.current = true;
          compte.current = r.compte;
          recevoirCatalogue(r.catalogue);
          copie(r.preferences);
          setEtat("serveur");
          // Les autres onglets (page Extensions, autre Planche) relisent le choix du compte (écart 4).
          annoncerChangementExtensions();
          if (aRelire.current) relire.current();
        } catch {
          if (arret.aborted) return;
          if (courante.current !== p) continue;
          enAttente.current = true;
          copie(p);
          replie();
        }
        return;
      }
    } finally {
      enVol.current = false;
    }
  }, [arret]);

  /** Lit le compte connecté ; envoie le changement en attente s'il est à ce compte, sinon prend la version du compte. */
  const synchroniser = useCallback(async (vivant: () => boolean) => {
    const avant = etape.current;
    const numero = (lecture.current += 1);
    aRelire.current = false;
    try {
      const r = await lirePreferencesServeur();
      if (!vivant() || arret.aborted) return;
      compteConfirme.current = true;
      setCompteVerifie(r.compte);
      recevoirCatalogue(r.catalogue);
      if (enAttente.current && (modifieIci.current || compte.current === r.compte)) {
        compte.current = r.compte;
        return envoyer();
      }
      if (numero !== lecture.current) return;
      // Un changement d'ici a été enregistré pendant cette lecture : elle peut être d'avant lui. Le compte est relu.
      if (etape.current !== avant) return synchroniser(vivant);
      compte.current = r.compte;
      enAttente.current = false;
      recue.current = true;
      base.current = r.preferences;
      montrer(r.preferences);
      copie(r.preferences);
      setEtat("serveur");
    } catch {
      if (vivant()) replie();
    }
  }, [envoyer, arret]);

  useEffect(() => {
    let vivant = true;
    monte.current = true;
    void synchroniser(() => vivant);
    const auRetour = () => {
      if (!enAttente.current) return;
      if (compteConfirme.current) void envoyer();
      else void synchroniser(() => vivant);
    };
    window.addEventListener("online", auRetour);
    // Choix changé dans un autre onglet : relu tout de suite, sauf si un changement fait ici attend encore le serveur.
    const arreter = ecouterChangementExtensions(() => {
      if (enAttente.current) aRelire.current = true;
      else void synchroniser(() => vivant);
    });
    relire.current = () => void synchroniser(() => vivant);
    return () => {
      vivant = false;
      monte.current = false;
      window.removeEventListener("online", auRetour);
      arreter();
    };
  }, [envoyer, synchroniser]);

  /** `p` est fait à partir de `courante`. */
  const poser = useCallback((p: PreferencesSandbox) => {
    etape.current += 1;
    courante.current = p;
    enAttente.current = true;
    modifieIci.current = true;
    setPreferences(p);
    copie(p);
    // Compte pas encore confirmé (serveur injoignable à l'ouverture) : on le lit d'abord, le changement part ensuite.
    if (compteConfirme.current) void envoyer();
    else void synchroniser(() => monte.current);
  }, [envoyer, synchroniser]);
  // `p` est fait à partir de l'écran : ce qui vient d'arriver du compte, pas encore affiché, n'est pas pris pour supprimé.
  const modifier = useCallback((p: PreferencesSandbox) => poser(JSON.stringify(ecran.current) === JSON.stringify(courante.current) ? p : fusionPreferences(ecran.current, p, courante.current)), [poser]);
  const reinitialiser = useCallback(() => poser({ ...PREFERENCES_SANDBOX_DEFAUT, scripts: courante.current.scripts, recentes: courante.current.recentes }), [poser]);
  const noterRecente = useCallback((cle: string) => {
    const p = courante.current;
    const recentes = ajouterRecente(p.recentes, cle);
    if (recentes !== p.recentes) poser({ ...p, recentes });
  }, [poser]);
  return { preferences, compteVerifie, catalogue, etat, modifier, reinitialiser, noterRecente };
}

/**
 * Avant une déconnexion voulue, qui efface l'appareil (BD-7.4) : reste-t-il du travail que le serveur n'a pas ? Un envoi en
 * cours a d'abord le temps de finir ; ensuite la personne est prévenue, et peut rester pour laisser l'envoi se faire.
 */
import type { QueryClient } from "@tanstack/react-query";
import { brouillonsCommences } from "./com-brouillons";
import { localStore } from "./local-store";
import { collecterOuRien, estVide } from "./mise-de-cote";
import { envoisEnAttente } from "./mutations";
import { saisiesNonEnvoyees } from "./saisie-gardee";

export type TravailNonEnvoye = "aucun" | "present" | "inconnu";
/** Attente d'un envoi en cours, et pas entre deux lectures (ms). */
const ATTENTE_ENVOI_MS = 3_000, PAS_MS = 200;

export async function travailNonEnvoye(queryClient: QueryClient, compte: string): Promise<TravailNonEnvoye> {
  // Message, commentaire ou arbitrage en file : la déconnexion efface cette file.
  if (envoisEnAttente(queryClient) > 0 || saisiesNonEnvoyees().length > 0 || brouillonsCommences(compte).length > 0) return "present";
  // Tous les contenus, y compris ceux qu'une expiration ne garderait pas (projet partagé, session de dessin).
  const [contenu, brouillons] = await Promise.all([collecterOuRien(queryClient, compte, true), localStore.studioCompterBrouillons(compte)]);
  if ((contenu && !estVide(contenu)) || brouillons) return "present";
  return contenu === null || brouillons === null ? "inconnu" : "aucun";
}

const QUESTIONS = {
  present: "Une partie de votre travail n’est pas encore enregistrée dans votre compte. Se déconnecter l’efface de cet appareil. Pour la garder, choisissez « Annuler » et attendez l’enregistrement. Se déconnecter quand même ?",
  inconnu: "Impossible de vérifier que tout votre travail est enregistré dans votre compte. Se déconnecter efface ce qui ne l’est pas. Se déconnecter quand même ?",
} as const;

/** `true` : la déconnexion peut avoir lieu, rien ne se perd ou la personne l'accepte. */
export async function deconnexionAcceptee(queryClient: QueryClient, compte: string, demander: (question: string) => boolean = (q) => window.confirm(q)): Promise<boolean> {
  const fin = Date.now() + ATTENTE_ENVOI_MS;
  let reste = await travailNonEnvoye(queryClient, compte);
  while (reste === "present" && navigator.onLine !== false && Date.now() < fin) {
    await new Promise((r) => setTimeout(r, PAS_MS));
    reste = await travailNonEnvoye(queryClient, compte);
  }
  return reste === "aucun" || demander(QUESTIONS[reste]);
}

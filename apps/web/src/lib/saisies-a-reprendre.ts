/**
 * Ce que la personne a commencé dans un projet et que le serveur n'a pas : la tuile Synchronisation de l'accueil le compte,
 * au lieu d'annoncer que rien n'attend. Une étape du Parcours, un arbitrage, un commentaire ou un message compte pour un.
 */
import { useMemo, useSyncExternalStore } from "react";
import { useAuth } from "./auth-context";
import { brouillonsCommences } from "./com-brouillons";
import { retourMiseDeCote, type Retour } from "./mise-de-cote";
import { cleDe, saisiesNonEnvoyees, suivreSaisies } from "./saisie-gardee";

const ETAPE = /^etape:([^:]+):(\d+):./;
const MESSAGE = /^brouillon:[^:]+:message:(.+)$/;

export function compterSaisiesAReprendre(projectId: string, saisies: readonly { cle: string }[], retour: Retour | null, messages: readonly string[]): number {
  const vues = new Set(messages.map((id) => `message:${id}`));
  for (const { cle } of saisies) {
    if (!cleDe(cle, projectId)) continue;
    const etape = ETAPE.exec(cle)?.[2], message = MESSAGE.exec(cle)?.[1];
    vues.add(etape ? `parcours:${projectId}:${etape}` : message ? `message:${message}` : cle);
  }
  // Retrouvé après une expiration : la même étape, encore à l'écran, ne compte pas deux fois.
  for (const l of retour?.lignes ?? []) {
    if (l.id === projectId && (l.genre === "parcours" || l.genre === "atelier") && retour?.acces[l.cle]?.etat !== "refuse") vues.add(l.cle);
  }
  return vues.size;
}

export function useSaisiesAReprendre(projectId: string): number {
  const { user } = useAuth();
  const compte = user?.id ?? null;
  const [abonner, lire] = useMemo(() => [
    (f: () => void) => { const a = suivreSaisies(f), b = retourMiseDeCote.subscribe(f); return () => { a(); b(); }; },
    () => compterSaisiesAReprendre(projectId, saisiesNonEnvoyees(), retourMiseDeCote.get(), compte === null ? [] : brouillonsCommences(compte, projectId)),
  ] as const, [projectId, compte]);
  return useSyncExternalStore(abonner, lire, lire);
}

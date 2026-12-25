/**
 * Saisies en attente : objets modifiés dans leur fiche et pas encore appliqués. La saisie elle-même vit dans la saisie
 * gardée (`lib/saisie-gardee.ts`) ; ce registre dit lesquelles, pour que changer d'objet, fermer la fiche ou quitter la
 * page ne les perde jamais en silence.
 */
import { useSyncExternalStore } from "react";
import { EVENEMENT_OUBLI_COMPTE } from "../../../../../lib/purge-stockage-compte";
import type { Morceau } from "./modele";

export interface Attente { projet: string; objetId: string; nom: Morceau }
let attentes: readonly Attente[] = [];
const ecouteurs = new Set<() => void>();

const avantDepart = (e: BeforeUnloadEvent) => { e.preventDefault(); };
function poser(suite: readonly Attente[]): void {
  if (typeof window !== "undefined" && !!suite.length !== !!attentes.length) window[suite.length ? "addEventListener" : "removeEventListener"]("beforeunload", avantDepart as EventListener);
  attentes = suite;
  for (const f of [...ecouteurs]) f();
}

export function signalerAttente(projet: string, objetId: string, nom: Morceau | null): void {
  const actuelle = attentes.find((a) => a.projet === projet && a.objetId === objetId);
  if (nom === null ? !actuelle : actuelle && JSON.stringify(actuelle.nom) === JSON.stringify(nom)) return;
  const autres = attentes.filter((a) => a !== actuelle);
  poser(nom === null ? autres : [...autres, { projet, objetId, nom }]);
}
export const attentesActuelles = (): readonly Attente[] => attentes;
const abonner = (f: () => void) => { ecouteurs.add(f); return () => { ecouteurs.delete(f); }; };
export const useAttentes = (): readonly Attente[] => useSyncExternalStore(abonner, attentesActuelles, attentesActuelles);

if (typeof window !== "undefined") window.addEventListener(EVENEMENT_OUBLI_COMPTE, () => poser([]));

/**
 * Panneaux des extensions livrées, chargés à la demande (proposition du 25 novembre 2026, règle 3 : « le code d'une
 * extension inactive n'est pas chargé » ; décision du maître d'ouvrage du 28 novembre 2026). Le panneau d'une extension
 * n'est demandé au réseau que pour une extension active : préchargé dès qu'elle l'est (ouverture de la Planche ou
 * activation), jamais tant qu'elle est désactivée. Si le panneau est ouvert avant la fin du chargement, rien n'est
 * affiché à sa place le temps qu'il arrive (le cadre du panneau, lui, est déjà là).
 *
 * Le calcul (paquet du modèle) reste chargé : un dessin peut porter des composants dynamiques, un nord ou un contrôle
 * même quand l'extension est désactivée, et désactiver ne doit rien changer au dessin.
 */
import { Suspense, lazy, type ComponentType, type ReactElement } from "react";

/** Composant chargé à la demande ; `precharger()` demande son code sans l'afficher (une seule fois). */
export type ComposantDiffere<P> = ((props: P) => ReactElement) & { readonly precharger: () => void };

export function differe<P extends object>(charger: () => Promise<ComponentType<P>>): ComposantDiffere<P> {
  let promesse: Promise<{ default: ComponentType<P> }> | null = null;
  const demander = () => (promesse ??= charger().then((c) => ({ default: c })));
  const Charge = lazy(demander) as unknown as ComponentType<P>;
  const composant = (props: P) => (
    <Suspense fallback={null}>
      <Charge {...props} />
    </Suspense>
  );
  return Object.assign(composant, { precharger: () => void demander().catch(() => undefined) });
}

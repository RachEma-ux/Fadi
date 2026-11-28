/**
 * Panneaux des extensions livrées, chargés à la demande (proposition du 25 novembre 2026, règle 3 : « le code d'une
 * extension inactive n'est pas chargé » ; décision du maître d'ouvrage du 28 novembre 2026). Le panneau d'une extension
 * n'est demandé au réseau que pour une extension active : préchargé dès qu'elle l'est (ouverture de la Planche ou
 * activation), jamais tant qu'elle est désactivée. Si le panneau est ouvert avant la fin du chargement, rien n'est
 * affiché à sa place le temps qu'il arrive (le cadre du panneau, lui, est déjà là).
 *
 * Le calcul (paquet du modèle) reste chargé : un dessin peut porter des composants dynamiques, un nord ou un contrôle
 * même quand l'extension est désactivée, et désactiver ne doit rien changer au dessin.
 *
 * Un chargement manqué (réseau coupé) reste dans le panneau : il y dit « indisponible », le reste de la Planche continue,
 * et le panneau refermé puis rouvert redemande son code.
 */
import { Component, Suspense, lazy, type ComponentType, type ReactElement, type ReactNode } from "react";
import { t } from "../messages";

/** Limite d'erreur propre au panneau : l'échec de son chargement ne remonte pas jusqu'à la page. */
class LimitePanneau extends Component<{ children: ReactNode; onEchec: () => void }, { echec: boolean }> {
  override state = { echec: false };
  static getDerivedStateFromError() {
    return { echec: true };
  }
  override componentDidCatch() {
    this.props.onEchec();
  }
  override render() {
    return this.state.echec ? <p className="inspecteur-aide" role="alert" data-planche-panneau-indisponible>{t("extensions.panneau.indisponible")}</p> : this.props.children;
  }
}

/** Composant chargé à la demande ; `precharger()` demande son code sans l'afficher (une seule fois). */
export type ComposantDiffere<P> = ((props: P) => ReactElement) & { readonly precharger: () => void };

export function differe<P extends object>(charger: () => Promise<ComponentType<P>>): ComposantDiffere<P> {
  let promesse: Promise<{ default: ComponentType<P> }> | null = null;
  const demander = () => (promesse ??= charger().then((c) => ({ default: c })));
  let Charge = lazy(demander) as unknown as ComponentType<P>;
  // Échec : on oublie la promesse et le composant paresseux (qui garde son erreur), pour réessayer à la réouverture.
  const oublier = () => {
    promesse = null;
    Charge = lazy(demander) as unknown as ComponentType<P>;
  };
  const composant = (props: P) => (
    <LimitePanneau onEchec={oublier}>
      <Suspense fallback={null}>
        <Charge {...props} />
      </Suspense>
    </LimitePanneau>
  );
  return Object.assign(composant, { precharger: () => void demander().catch(() => { promesse = null; }) });
}

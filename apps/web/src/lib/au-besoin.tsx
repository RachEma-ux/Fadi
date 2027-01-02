/**
 * Partie d'un écran chargée quand elle sert (PRJ-286). Contrairement à `React.lazy`, un chargement refusé (réseau coupé,
 * nouvelle version en ligne) reste dans sa partie : il se dit, se réessaie, et le reste de l'écran garde ses saisies.
 */
import { useCallback, useEffect, useState, type ComponentType } from "react";

export interface PieceAuBesoin<M> { charger(): Promise<M>; readonly lue: () => M | undefined }

/** Garde le module chargé : une seule lecture par page, partagée par tous ceux qui l'attendent ; un échec n'est pas gardé. */
export function pieceAuBesoin<M>(importer: () => Promise<M>): PieceAuBesoin<M> {
  let module: M | undefined, attente: Promise<M> | undefined;
  return {
    lue: () => module,
    charger: () => attente ??= importer().then((m) => (module = m), (e: unknown) => { attente = undefined; throw e; }),
  };
}

export function useAuBesoin<M>(piece: PieceAuBesoin<M>, voulue: boolean): { module: M | undefined; echec: boolean; reessayer(): void } {
  const [, rendre] = useState(0);
  const [echec, setEchec] = useState(false);
  const [essai, setEssai] = useState(0);
  const module = piece.lue();
  const aCharger = voulue && module === undefined;
  useEffect(() => {
    if (!aCharger) return;
    let present = true;
    piece.charger().then(() => { if (present) rendre((n) => n + 1); }, () => { if (present) setEchec(true); });
    return () => { present = false; };
  }, [piece, aCharger, essai]);
  const reessayer = useCallback(() => { setEchec(false); setEssai((n) => n + 1); }, []);
  return { module, echec: echec && aCharger, reessayer };
}

/** État affiché à la place d'une partie qui n'est pas encore là. */
export function AttentePartie({ echec, reessayer }: { echec: boolean; reessayer(): void }) {
  return echec
    ? <div role="alert" data-au-besoin="echec"><p>Cette partie n’a pas pu être chargée. Vérifiez la connexion.</p><button type="button" onClick={reessayer}>Réessayer</button></div>
    : <p role="status" data-au-besoin="chargement">Chargement…</p>;
}

/** Composant chargé à son premier affichage. */
export function auBesoin<P extends object>(importer: () => Promise<ComponentType<P>>): ComponentType<P> {
  // Le composant est rangé dans un objet : une fonction seule serait appelée par React comme un calcul d'état.
  const piece = pieceAuBesoin(() => importer().then((Partie) => ({ Partie })));
  return function AuBesoin(props: P) {
    const { module, ...attente } = useAuBesoin(piece, true);
    return module ? <module.Partie {...props} /> : <AttentePartie {...attente} />;
  };
}

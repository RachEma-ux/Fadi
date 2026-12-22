/**
 * « Copier l'adresse de cette vue » (D-GD-40, D-GD-61) : la position n'entre dans une adresse que si elle est choisie ici.
 * Le premier choix ne la porte pas. Le résultat se lit dans la boîte ; si le navigateur refuse la copie, l'adresse y est
 * montrée pour être copiée à la main. Échap ou « Fermer » ferment et rendent le focus à l'élément d'origine.
 */
import { useEffect, useRef, useState } from "react";

interface Props {
  /** Carte enregistrée ouverte : sans la position, elle s'ouvre sur sa vue enregistrée. */
  carteEnregistree: boolean;
  adresse(avecPosition: boolean): string;
  onFermer(): void;
}

const ICONES = {
  sans: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  avec: "M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10ZM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
} as const;

export function CopierAdresse({ carteEnregistree, adresse, onFermer }: Props) {
  const boite = useRef<HTMLDivElement>(null);
  const origine = useRef<HTMLElement | null>(null);
  const [resultat, setResultat] = useState<{ avecPosition: boolean; refusee: string | null } | null>(null);
  useEffect(() => {
    origine.current = document.activeElement as HTMLElement | null;
    boite.current?.querySelector<HTMLButtonElement>("[data-gd-copier]")?.focus();
    return () => origine.current?.focus?.();
  }, []);
  // Un diagramme ouvert par son adresse n'a jamais de position : le second choix n'aurait aucun effet.
  const positionPossible = adresse(true) !== adresse(false);
  const copier = async (avecPosition: boolean) => {
    const a = adresse(avecPosition);
    try { await navigator.clipboard.writeText(a); setResultat({ avecPosition, refusee: null }); }
    catch { setResultat({ avecPosition, refusee: a }); }
  };
  const choix = (cle: keyof typeof ICONES, libelle: string, effet: string) => (
    <button type="button" className="gd-copier-choix" onClick={() => void copier(cle === "avec")} data-gd-copier={cle}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={ICONES[cle]} /></svg>
      <span><b>{libelle}</b><span>{effet}</span></span>
    </button>
  );
  return (
    <div ref={boite} role="dialog" aria-modal="false" aria-labelledby="gd-copier-titre" className="gd-aide-raccourcis gd-copier-adresse" data-gd-copier-adresse
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onFermer(); } }}>
      <div className="gd-ligne-titre">
        <h2 id="gd-copier-titre">Copier l'adresse de cette vue</h2>
        <button type="button" onClick={onFermer} data-gd-copier-fermer>Fermer</button>
      </div>
      {choix("sans", "Sans la position", carteEnregistree ? "Ouvre la carte sur sa vue enregistrée." : "Ouvre les mêmes couches, sans le lieu affiché.")}
      {positionPossible && choix("avec", "Avec la position", "L'adresse montre le lieu affiché à toute personne qui la reçoit.")}
      <p className="gd-copier-note">Seules les couches que la personne a déjà le droit de voir s'ouvrent.</p>
      <p role="status" className="gd-copier-resultat" data-gd-copier-resultat>{resultat && (resultat.refusee ? "Le navigateur refuse la copie : copiez l'adresse ci-dessous." : resultat.avecPosition ? "Adresse copiée, avec la position." : "Adresse copiée, sans la position.")}</p>
      {resultat?.refusee && <input readOnly aria-label="Adresse à copier" value={resultat.refusee} onFocus={(e) => e.currentTarget.select()} translate="no" data-gd-copier-refusee />}
    </div>
  );
}

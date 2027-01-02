import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconeAnalyse, type NomIconeAnalyse } from "../etudes/IconeAnalyse";
import "./aide-etude.css";

/** Fenêtre de Studio 05 : dialogue natif (focus gardé, Échap, fond inerte), focus rendu au bouton qui l'a ouverte. */
export function Fenetre({ titre, icone, fermer, large, children }: {
  titre: string; icone: NomIconeAnalyse; fermer: () => void; large?: boolean; children: ReactNode;
}) {
  const boite = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    const d = boite.current;
    if (d && !d.open) d.showModal();
    return () => { d?.close(); if (avant?.isConnected) avant.focus(); };
  }, []);
  return (
    <dialog ref={boite} className="as-fenetre" data-large={large || undefined} aria-labelledby={id}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); e.stopPropagation(); fermer(); }}>
      <header>
        <IconeAnalyse nom={icone} taille={20} />
        <h2 id={id}>{titre}</h2>
        <button type="button" onClick={fermer} aria-label="Fermer" title="Fermer"><IconeAnalyse nom="x" taille={18} /></button>
      </header>
      <div className="as-fenetre-corps">{children}</div>
    </dialog>
  );
}

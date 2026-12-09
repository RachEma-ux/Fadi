import { useId, useRef, useState } from "react";
import guide from "./Fadi-GeoData-Source-Guide-Utilisateur.md?raw";
import "./guide-source.css";

const sections = guide.trim().split(/\n(?=## )/).slice(1).map((bloc) => {
  const [titre = "", ...lignes] = bloc.split("\n");
  return { titre: titre.slice(3), paragraphes: lignes.join("\n").trim().split(/\n\s*\n/) };
});

export function GuideSource({ contexte }: { contexte: string }) {
  const titreId = useId();
  const bouton = useRef<HTMLButtonElement>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const [section, definirSection] = useState<string | null>(null);
  const courante = sections.find((partie) => partie.titre === (section ?? contexte));

  function ouvrir() {
    definirSection(null);
    dialogue.current?.showModal();
  }

  function telecharger() {
    const url = URL.createObjectURL(new Blob([guide], { type: "text/markdown;charset=utf-8" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = "Fadi-GeoData-Source-Guide-Utilisateur.md";
    lien.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    <button ref={bouton} type="button" aria-haspopup="dialog" onClick={ouvrir}>Guide utilisateur</button>
    <dialog ref={dialogue} className="gd-source-guide" aria-labelledby={titreId} onClose={() => bouton.current?.focus()}>
      <header className="gd-source-guide-entete">
        <h2 id={titreId}>Guide utilisateur</h2>
        <button type="button" onClick={() => dialogue.current?.close()}>Fermer le guide</button>
      </header>
      <nav aria-label="Sommaire du guide" className="gd-source-guide-sommaire" translate="no">
        {sections.map((partie) => <button key={partie.titre} type="button" aria-current={partie === courante ? "true" : undefined}
          onClick={() => definirSection(partie.titre)}>{partie.titre}</button>)}
      </nav>
      <article lang="fr" translate="no" aria-live="polite">
        <h3>{courante?.titre}</h3>
        {courante?.paragraphes.map((paragraphe) => <p key={paragraphe}>{paragraphe}</p>)}
      </article>
      <button type="button" onClick={telecharger}>Télécharger le guide (.md)</button>
    </dialog>
  </>;
}

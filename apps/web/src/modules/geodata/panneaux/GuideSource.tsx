import { useId, useRef, useState } from "react";
import guideFr from "./Fadi-GeoData-Source-Guide-Utilisateur.md?raw";
import guideEn from "./Fadi-GeoData-Source-Guide-Utilisateur.en.md?raw";
import "./guide-source.css";

const lireSections = (markdown: string) => markdown.trim().split(/\n(?=## )/).slice(1).map((bloc, index) => {
  const [titre = "", ...lignes] = bloc.split("\n");
  return { index, titre: titre.slice(3), paragraphes: lignes.join("\n").trim().split(/\n\s*\n/) };
});

export function GuideSource({ contexte }: { contexte: 1 | 2 | 3 | 4 }) {
  const langue = document.documentElement.lang === "en" ? "en" : "fr";
  const guide = langue === "en" ? guideEn : guideFr;
  const sections = lireSections(guide);
  const titreId = useId();
  const bouton = useRef<HTMLButtonElement>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const [section, definirSection] = useState<number | null>(null);
  const courante = sections.find((partie) => partie.index === (section ?? contexte));

  function ouvrir() {
    definirSection(null);
    dialogue.current?.showModal();
  }

  function telecharger() {
    const url = URL.createObjectURL(new Blob([guide], { type: "text/markdown;charset=utf-8" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = langue === "en" ? "Fadi-GeoData-Source-Guide-Utilisateur.en.md" : "Fadi-GeoData-Source-Guide-Utilisateur.md";
    lien.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    <button ref={bouton} type="button" aria-haspopup="dialog" onClick={ouvrir}>Guide utilisateur</button>
    <dialog ref={dialogue} className="gd-source-guide" aria-labelledby={titreId} onKeyDown={(e) => e.stopPropagation()} onClose={() => bouton.current?.focus()}>
      <header className="gd-source-guide-entete">
        <h2 id={titreId}>Guide utilisateur</h2>
        <button type="button" onClick={() => dialogue.current?.close()}>Fermer le guide</button>
      </header>
      <nav aria-label="Sommaire du guide" className="gd-source-guide-sommaire" translate="no">
        {sections.map((partie) => <button key={partie.index} type="button" aria-current={partie === courante ? "true" : undefined}
          onClick={() => definirSection(partie.index)}>{partie.titre}</button>)}
      </nav>
      <article lang={langue} translate="no" aria-live="polite">
        <h3>{courante?.titre}</h3>
        {courante?.paragraphes.map((paragraphe) => <p key={paragraphe}>{paragraphe}</p>)}
      </article>
      <button type="button" onClick={telecharger}>Télécharger le guide (.md)</button>
    </dialog>
  </>;
}

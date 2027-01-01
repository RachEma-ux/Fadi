import { useId, useState, type RefObject } from "react";
import guideFr from "./Fadi-GeoData-Source-Guide-Utilisateur.md?raw";
import guideEn from "./Fadi-GeoData-Source-Guide-Utilisateur.en.md?raw";
import "./guide-source.css";

const lireSections = (markdown: string) => markdown.trim().split(/\n(?=## )/).slice(1).map((bloc) => {
  const [titre = "", marque = "", ...lignes] = bloc.split("\n");
  const ancre = marque.match(/^<a id="(guide-source-[a-z-]+)"><\/a>$/)?.[1];
  if (!ancre) throw new Error("Ancre absente du guide Source.");
  return { ancre, titre: titre.slice(3), paragraphes: lignes.join("\n").trim().split(/\n\s*\n/) };
});

export function GuideSource({ contexte, fermeture, onFermer }: {
  contexte: "disponibilite" | "registre" | "publie" | "fournisseurs" | "population";
  fermeture: RefObject<HTMLButtonElement | null>;
  onFermer: () => void;
}) {
  const langue = document.documentElement.lang === "en" ? "en" : "fr";
  const guide = langue === "en" ? guideEn : guideFr;
  const sections = lireSections(guide);
  const titreId = useId();
  const [ancre, definirAncre] = useState(`guide-source-${contexte}`);
  const courante = sections.find((partie) => partie.ancre === ancre);
  function telecharger() {
    const url = URL.createObjectURL(new Blob([guide], { type: "text/markdown;charset=utf-8" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = langue === "en" ? "Fadi-GeoData-Source-Guide-Utilisateur.en.md" : "Fadi-GeoData-Source-Guide-Utilisateur.md";
    lien.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <dialog open className="gd-source-guide" aria-labelledby={titreId} onKeyDown={(e) => e.stopPropagation()}>
      <header className="gd-source-guide-entete">
        <h2 id={titreId}>Guide utilisateur</h2>
        <button type="button" ref={fermeture} onClick={onFermer}>Fermer le guide</button>
      </header>
      <nav aria-label="Sommaire du guide" className="gd-source-guide-sommaire" translate="no">
        {sections.map((partie) => <button key={partie.ancre} type="button" aria-current={partie === courante ? "true" : undefined}
          onClick={() => definirAncre(partie.ancre)}>{partie.titre}</button>)}
      </nav>
      <article lang={langue} translate="no" aria-live="polite">
        <h3 id={courante?.ancre}>{courante?.titre}</h3>
        {courante?.paragraphes.map((paragraphe) => <p key={paragraphe}>{paragraphe}</p>)}
      </article>
      <button type="button" onClick={telecharger}>Télécharger le guide (.md)</button>
    </dialog>;
}

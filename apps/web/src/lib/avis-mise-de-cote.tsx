import { useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { accord } from "@parcours/atelier-model";
import { LANGUE, LOCALE } from "./i18n";
import { retourMiseDeCote, type Acces, type LigneRetour } from "./mise-de-cote";

function adresse(l: LigneRetour): string {
  const id = encodeURIComponent(l.id ?? "");
  switch (l.genre) {
    case "dessin": return `/sandbox?planche=${id}`;
    case "atelier": return `/projets/${id}?module=atelier`;
    case "parcours": return `/projets/${id}?module=parcours&etape=${l.etape}`;
    case "cadrage": return `/studio/analyse-sites?onglet=cadrer${l.id === null ? "" : `&etude=${id}`}`;
  }
}

function contenu(l: LigneRetour): string {
  switch (l.genre) {
    case "dessin": return "Dessin de la Planche";
    case "atelier": return `${accord(l.nombre, "modification")} de l'Atelier`;
    case "parcours": return `${accord(l.nombre, "champ")} du Parcours`;
    case "cadrage": return "Cadrage de Studio 05";
  }
}

function Ligne({ ligne, acces }: { ligne: LigneRetour; acces: Acces | undefined }) {
  const naviguer = useNavigate();
  const id = `retour-${ligne.cle}`;
  if (acces?.etat === "refuse") return <li data-retour={ligne.genre} data-acces="refuse"><span>Ce contenu n’est plus accessible. Il a été effacé de cet appareil.</span></li>;
  return (
    <li data-retour={ligne.genre}>
      <span id={id}>
        {acces?.etat === "ouvert" && acces.nom !== "" && <strong translate="no">{acces.nom}</strong>}
        <span>{contenu(ligne)}</span>
        {ligne.etape !== undefined && <span>{`Étape ${ligne.etape}`}</span>}
      </span>
      <button type="button" className="ghost" aria-describedby={id} disabled={acces === undefined} onClick={() => { void retourMiseDeCote.dite(ligne.cle); naviguer(adresse(ligne)); }}>Ouvrir</button>
    </li>
  );
}

/** « 29.12.2026 » : la forme suisse en français. */
const jour = (iso: string): string => new Date(iso).toLocaleDateString(LANGUE === "fr" ? "fr-CH" : LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });

/** Dit, une fois la personne reconnectée, ce que l'expiration de sa session avait laissé de côté (BD-7.4, exception). */
export function AvisMiseDeCote() {
  const r = useSyncExternalStore(retourMiseDeCote.subscribe, retourMiseDeCote.get);
  if (!r) return null;
  const perdu = r.lignes.every((l) => r.acces[l.cle]?.etat === "refuse");
  return (
    <div className="h7-toast avis-mise-de-cote" role="status" data-mise-de-cote>
      {perdu ? <p data-perdu>Votre session avait expiré. Vous n’avez plus accès au projet concerné : votre saisie non envoyée a été effacée de cet appareil.</p> : <>
        <p>Votre session avait expiré. Retrouvé sur cet appareil, pas encore enregistré dans votre compte :</p>
        <ul>{r.lignes.map((l) => <Ligne key={l.cle} ligne={l} acces={r.acces[l.cle]} />)}</ul>
        <p data-delai>Gardé sur cet appareil jusqu’au <span translate="no" data-jusqua>{jour(r.jusqua)}</span>.</p>
      </>}
      <button type="button" className="ghost" onClick={() => void retourMiseDeCote.dite(null)}>Fermer</button>
    </div>
  );
}

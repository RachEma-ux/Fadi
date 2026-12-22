import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { accord } from "@parcours/atelier-model";
import { ApiError, apiRequest } from "./api";
import { LANGUE, LOCALE } from "./i18n";
import { retourMiseDeCote, type LigneRetour } from "./mise-de-cote";

/** Lecture qui dit si le compte a encore accès au contenu ; `null` : ce contenu n'est qu'à lui, sur cet appareil. */
const lecture = (l: LigneRetour): string | null =>
  l.genre === "dessin" || l.id === null ? null : l.genre === "cadrage" ? `/studio05/api/studies/${encodeURIComponent(l.id)}` : `/projects/${encodeURIComponent(l.id)}`;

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

/** Accès confirmé par le serveur (et nom du projet), refusé, ou inconnu (serveur injoignable). */
type Acces = { readonly etat: "ouvert"; readonly nom: string } | { readonly etat: "refuse" } | { readonly etat: "inconnu" };

async function lireAcces(l: LigneRetour): Promise<Acces> {
  const chemin = lecture(l);
  if (chemin === null) return { etat: "ouvert", nom: l.nom };
  try {
    const r = await apiRequest<{ name?: string; role?: string }>(chemin, { cache: "no-store" });
    if (l.genre === "cadrage") return { etat: "ouvert", nom: l.nom };
    // Un projet dont le compte n'est plus propriétaire peut avoir sa position masquée : même règle qu'à la mise de côté.
    return r.role === "proprietaire" ? { etat: "ouvert", nom: r.name ?? "" } : { etat: "refuse" };
  } catch (e) {
    return e instanceof ApiError && [403, 404, 410].includes(e.status) ? { etat: "refuse" } : { etat: "inconnu" };
  }
}

function Ligne({ ligne }: { ligne: LigneRetour }) {
  const naviguer = useNavigate();
  const [acces, setAcces] = useState<Acces | null>(null);
  useEffect(() => {
    let quitte = false;
    void lireAcces(ligne).then((a) => {
      if (quitte) return;
      setAcces(a);
      if (a.etat === "refuse") void retourMiseDeCote.effacer(ligne).catch(() => undefined);
    });
    return () => { quitte = true; };
  }, [ligne]);
  const id = `retour-${ligne.cle}`;
  if (acces?.etat === "refuse") return <li data-retour={ligne.genre} data-acces="refuse"><span>Ce contenu n’est plus accessible. Il a été effacé de cet appareil.</span></li>;
  return (
    <li data-retour={ligne.genre}>
      <span id={id}>
        {acces?.etat === "ouvert" && acces.nom !== "" && <strong translate="no">{acces.nom}</strong>}
        <span>{contenu(ligne)}</span>
        {ligne.etape !== undefined && <span>{`Étape ${ligne.etape}`}</span>}
      </span>
      <button type="button" className="ghost" aria-describedby={id} disabled={acces === null} onClick={() => { void retourMiseDeCote.dite(ligne.cle); naviguer(adresse(ligne)); }}>Ouvrir</button>
    </li>
  );
}

/** « 29.12.2026 » : la forme suisse en français. */
const jour = (iso: string): string => new Date(iso).toLocaleDateString(LANGUE === "fr" ? "fr-CH" : LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });

/** Dit, une fois la personne reconnectée, ce que l'expiration de sa session avait laissé de côté (BD-7.4, exception). */
export function AvisMiseDeCote() {
  const r = useSyncExternalStore(retourMiseDeCote.subscribe, retourMiseDeCote.get);
  if (!r) return null;
  return (
    <div className="h7-toast avis-mise-de-cote" role="status" data-mise-de-cote>
      <p>Votre session avait expiré. Retrouvé sur cet appareil, pas encore enregistré dans votre compte :</p>
      <ul>{r.lignes.map((l) => <Ligne key={l.cle} ligne={l} />)}</ul>
      <p data-delai>Gardé sur cet appareil jusqu’au <span translate="no" data-jusqua>{jour(r.jusqua)}</span>.</p>
      <button type="button" className="ghost" onClick={() => void retourMiseDeCote.dite(null)}>Fermer</button>
    </div>
  );
}

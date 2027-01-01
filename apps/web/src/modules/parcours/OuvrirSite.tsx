/**
 * « Ouvrir un site… » (étape 01) : choisir un site du compte, créé dans la Planche, GeoData ou un autre projet, lire ce
 * qui change, puis remplir le projet. Le serveur fait foi : il refuse sans rien écrire (bâtiment déjà dessiné, système
 * de coordonnées non pris en charge, site modifié entre-temps).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, ApiError, type OuvertureSite, type SiteView } from "../../lib/api";
import { LANGUE, LOCALE, NOMBRES } from "../../lib/i18n";
import { lireSite, listerSites, type ResumeSite, type SiteOuvert } from "../../lib/sites/client";
import { estMotifUniteParcelle, MOTIFS_UNITE_PARCELLE } from "../../lib/sites/messages";
import { Icon } from "../../components/Icon";
import { Dialog } from "../accueil/Dialog";
import { bilanOuverture, type BilanOuverture } from "./ouverture-site";
import "./ouvrir-site.css";

/** Le dictionnaire rend « Annuler » par « Undo » (l'historique) ; ici, c'est renoncer. */
export const RENONCER = LANGUE === "en" ? "Cancel" : "Annuler";

export const texteErreur = (e: unknown): string => {
  const motif = e instanceof ApiError && e.body && typeof e.body === "object" && "motif" in e.body && typeof e.body.motif === "string" ? e.body.motif : undefined;
  if (estMotifUniteParcelle(motif)) return MOTIFS_UNITE_PARCELLE[motif];
  return e instanceof Error ? e.message : "Lecture impossible.";
};

function CeQuiChange({ site, bilan, actuelle }: { site: SiteOuvert; bilan: BilanOuverture; actuelle: SiteView }) {
  const nouvelle = bilan.parcelle === "remplacee";
  return (
    <section className="ouvrir-site-bilan" aria-label="Ce qui change dans le projet" data-ouvrir-site-bilan>
      <h3>Ce qui change dans le projet</h3>
      <ul>
        <li>
          <Icon name="map" size={18} />
          <span>{bilan.parcelle === "absente"
            ? "Parcelle : ce site n'en a pas, celle du projet est gardée."
            : nouvelle
              ? `Parcelle : remplacée par celle du site (${site.parcelle!.vertices.length.toLocaleString(NOMBRES)} bornes, ${site.parcelle!.crs}).`
              : "Parcelle : la même que celle du projet."}</span>
        </li>
        <li>
          <Icon name="file" size={18} />
          <span>{nouvelle
            ? "Données du site et altimétrie : remplacées par celles du site."
            : "Données du site et altimétrie : celles que le site déclare remplacent celles du projet."}</span>
        </li>
        {bilan.videes.length > 0 && (
          <li className="ouvrir-site-videes" data-ouvrir-site-videes>
            <Icon name="flag" size={18} />
            <div>
              <span>Saisies dans le projet, absentes de ce site, elles deviendront vides :</span>
              <ul>{bilan.videes.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
          </li>
        )}
        {nouvelle && actuelle.parcel.vertexCount > 0 && (
          <li>
            <Icon name="folder" size={18} />
            <span>La parcelle actuelle reste dans « Mes parcelles ».</span>
          </li>
        )}
        <li>
          <Icon name="studio-undo" size={18} />
          <span>Vous pourrez revenir à l'état d'avant.</span>
        </li>
      </ul>
    </section>
  );
}

export function OuvrirSite({ projectId, actuelle, suivi, onOuvert, onClose }: {
  projectId: string;
  actuelle: SiteView;
  /** Site que le projet suit déjà, signalé dans la liste. */
  suivi: string | null;
  onOuvert: (r: OuvertureSite) => void;
  onClose: () => void;
}) {
  const [liste, setListe] = useState<readonly ResumeSite[] | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [site, setSite] = useState<SiteOuvert | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    listerSites().then(setListe, (e: unknown) => setErreur(texteErreur(e)));
  }, []);
  useEffect(() => {
    setSite(null);
    if (!choisi) return;
    let actif = true;
    setErreur(null);
    lireSite(choisi).then((s) => {
      if (!actif) return;
      if (s.qualificationParcelle) setErreur(MOTIFS_UNITE_PARCELLE[s.qualificationParcelle.motif]);
      else setSite(s);
    }, (e: unknown) => actif && setErreur(texteErreur(e)));
    return () => {
      actif = false;
    };
  }, [choisi]);

  const bilan = site ? bilanOuverture(site, actuelle) : null;
  // Le projet suit déjà ce site et porte déjà tout ce qu'il apporte : rouvrir n'écrirait rien.
  const deja = !!site && !!bilan && site.id === suivi && !bilan.change;
  const ouvrir = () => {
    if (!site || deja) return;
    setOccupe(true);
    setErreur(null);
    api.ouvrirSiteProjet(projectId, { siteId: site.id, revisionAttendue: site.revision })
      .then(onOuvert, (e: unknown) => {
        setErreur(texteErreur(e));
        setOccupe(false);
      });
  };

  return createPortal(
    <Dialog title="Ouvrir un site dans ce projet" onClose={onClose} className="confirm-dialog ouvrir-site">
      {liste === null && !erreur && <p>Chargement des sites…</p>}
      {liste?.length === 0 && <p>Aucun site enregistré pour ce compte. Créez-en un dans GeoData ou dans la Planche, menu « Sites ».</p>}
      {!!liste?.length && (
        <fieldset className="ouvrir-site-liste">
          <legend>Sites de votre compte</legend>
          {liste.map((s) => (
            <label key={s.id} data-ouvrir-site={s.id}>
              <input type="radio" name="ouvrir-site" checked={choisi === s.id} disabled={occupe} onChange={() => setChoisi(s.id)} />
              <span>
                <strong translate="no">{s.nom}</strong>
                <small>{s.lieu && <span translate="no">{s.lieu} · </span>}<span>{`Modifié le ${new Date(s.modifieLe).toLocaleDateString(LOCALE)}`}</span></small>
                {s.id === suivi && <small className="ouvrir-site-suivi"><Icon name="check" size={14} /> <span>Site suivi par ce projet</span></small>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {site && bilan && !deja && <CeQuiChange site={site} bilan={bilan} actuelle={actuelle} />}
      {deja && <p className="ouvrir-site-deja" id="ouvrir-site-deja" role="status" data-ouvrir-site-deja>Le projet suit déjà ce site et il n'a rien de nouveau à apporter.</p>}
      {erreur && <p className="h7-error" role="alert">{erreur}</p>}
      <div className="h7-actions">
        <button type="button" className="button-secondary" onClick={onClose} translate="no" data-annuler>{RENONCER}</button>
        <button type="button" className="button-primary" disabled={!site || occupe || deja} aria-describedby={deja ? "ouvrir-site-deja" : undefined} onClick={ouvrir} data-ouvrir-site-valider>
          <Icon name="folder" size={18} /> <span>{occupe ? "Ouverture…" : "Ouvrir dans le projet"}</span>
        </button>
      </div>
    </Dialog>,
    document.body,
  );
}

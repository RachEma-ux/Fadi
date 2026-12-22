/**
 * GEO-OSM · rubrique « Contexte OpenStreetMap (lu à l'emprise) » du Catalogue et légende de la carte (maquette visée le
 * 22.12.2026). Chaque couche a un résumé d'une ligne ; son bouton de lecture et tout état « Non évaluée » restent visibles
 * sans déplier ; le détail (base, mailles, confidentialité, budget) est plié par défaut. Attribution avec lien vers la
 * page de droits d'auteur d'OpenStreetMap, et lien pour signaler une erreur.
 */
import { useState } from "react";
import { COUCHES_OSM, COUCHES_OSM_EMPRISE, LIEN_COPYRIGHT_OSM, LIEN_CORRECTION_OSM, type CoucheOsm } from "@parcours/geodata-model";
import { detailOsm, ficheInactive, mentionOsm, nonEvaluees, resumeOsm, TEXTE_CONFIDENTIALITE_OSM, zoomSuffisant, type EtatCoucheOsm } from "../contexte-osm-ops";
import { IconeTabler } from "./IconeTabler";

const ICONES: Record<CoucheOsm, "road" | "building"> = { voirie: "road", bati: "building" };

/** Attribution : celle de la fiche de source quand une lecture l'a rendue, sinon celle d'OpenStreetMap (affichage). */
export function AttributionOsm(p: { attribution?: string | null; liens?: { copyright: string; correction: string } | null }) {
  return (
    <p className="gd-discret gd-attribution-osm" data-gd-attribution-osm>
      <a href={p.liens?.copyright ?? LIEN_COPYRIGHT_OSM} target="_blank" rel="noreferrer">{p.attribution ?? "© contributeurs OpenStreetMap (ODbL)"}</a>
      {", "}
      <a href={p.liens?.correction ?? LIEN_CORRECTION_OSM} target="_blank" rel="noreferrer">signaler une erreur</a>
    </p>
  );
}

export function CarteCoucheOsm(p: {
  couche: CoucheOsm; etat: EtatCoucheOsm; zoom: number; sitePriveActif: boolean;
  onBasculer(): void; onLireBloc(): void; detailOuvert?: boolean;
}) {
  const decl = COUCHES_OSM_EMPRISE[p.couche];
  const [ouvert, setOuvert] = useState(p.detailOuvert ?? false);
  const zoomOk = zoomSuffisant(p.couche, p.zoom);
  const ne = nonEvaluees(p.etat.lecture);
  // Site privé actif : rien n'est lu à la vue ; seule une maille manquante appelle le geste explicite.
  const manque = !p.etat.lecture || p.etat.lecture.mailles.some((m) => m.etat !== "lue");
  const geste = p.sitePriveActif && p.etat.active && zoomOk && manque;
  const mention = mentionOsm(p.etat.lecture);
  const inactive = ficheInactive(p.etat.lecture);
  return (
    <li className={`gd-carte-couche${p.etat.active ? " gd-active" : ""}`} data-gd-osm={p.couche}>
      <div className="gd-ligne-titre">
        <IconeTabler nom={ICONES[p.couche]} />
        <strong>{decl.titre}</strong>
        {p.etat.active && <span className="gd-badge">Sur la carte</span>}
      </div>
      <AttributionOsm attribution={p.etat.lecture?.attribution} liens={p.etat.lecture?.liens} />
      <p className="gd-discret" role="status" data-gd-osm-resume>{resumeOsm(p.couche, p.etat, p.zoom)}</p>
      {mention && <p className="gd-discret" data-gd-osm-mention><span>{mention.mention}</span> <span>{mention.base}</span></p>}
      {inactive && <p className="gd-alerte" data-gd-osm-fiche-inactive><IconeTabler nom="alert-triangle" /> {`Couche inactive : ${inactive}`}</p>}
      {p.sitePriveActif && p.etat.active && (
        <div className="gd-alerte" data-gd-osm-site-prive>
          <p><IconeTabler nom="shield-lock" /> <strong>Site privé actif : rien n'est lu à la vue.</strong></p>
          <p>{TEXTE_CONFIDENTIALITE_OSM}</p>
        </div>
      )}
      {ne.map((x) => (
        <p key={x.motif} className="gd-alerte" data-gd-osm-non-evaluee>
          <IconeTabler nom="alert-triangle" /> {`Non évaluée : ${x.motif} (${x.mailles} maille(s) grisée(s) et hachurée(s) sur la carte)`}
        </p>
      ))}
      <div className="gd-actions">
        {geste
          ? <button type="button" onClick={p.onLireBloc} disabled={p.etat.chargement} title={TEXTE_CONFIDENTIALITE_OSM} data-gd-osm-lire-bloc={p.couche}><IconeTabler nom="world" /> Lire par emprise anonymisée</button>
          : <button type="button" onClick={p.onBasculer} data-gd-osm-basculer={p.couche}>{p.etat.active ? "Retirer de la carte" : "Ajouter à la carte"}</button>}
        <button type="button" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)} data-gd-osm-detail={p.couche}>Fiche de la couche</button>
      </div>
      {ouvert && (
        <ul className="gd-discret gd-osm-detail" data-gd-osm-detail-ouvert>
          {detailOsm(p.etat.lecture).map((l) => <li key={l}>{l}</li>)}
          <li>{TEXTE_CONFIDENTIALITE_OSM}</li>
          <li>{`Visible à partir du zoom ${decl.zoomMin}. Données collaboratives, exhaustivité non garantie.`}</li>
        </ul>
      )}
    </li>
  );
}

export function RubriqueContexteOsm(p: {
  etats: Readonly<Record<CoucheOsm, EtatCoucheOsm>>; zoom: number; sitePriveActif: boolean;
  onBasculer(c: CoucheOsm): void; onLireBloc(c: CoucheOsm): void;
}) {
  const [ouverte, setOuverte] = useState(true);
  const actives = COUCHES_OSM.filter((c) => p.etats[c].active).length;
  return (
    <li className="gd-categorie" data-gd-categorie="contexte-osm">
      <button type="button" className="gd-entete-categorie" aria-expanded={ouverte} aria-controls="gd-categorie-contexte-osm" onClick={() => setOuverte(!ouverte)} data-gd-entete-categorie="contexte-osm">
        <span aria-hidden="true" className="gd-chevron">{ouverte ? "▾" : "▸"}</span>
        <span className="gd-nom-categorie">Contexte OpenStreetMap (lu à l'emprise)</span>
        <span className={`gd-compte${actives ? " gd-compte-actif" : ""}`}>{actives ? `${actives}/2` : "2"}</span>
      </button>
      {ouverte && (
        <div id="gd-categorie-contexte-osm">
          <p className="gd-discret">Données collaboratives, exhaustivité non garantie.</p>
          <ul className="gd-liste">
            {COUCHES_OSM.map((c) => <CarteCoucheOsm key={c} couche={c} etat={p.etats[c]} zoom={p.zoom} sitePriveActif={p.sitePriveActif} onBasculer={() => p.onBasculer(c)} onLireBloc={() => p.onLireBloc(c)} />)}
          </ul>
        </div>
      )}
    </li>
  );
}

/** Légende de la carte quand une couche OSM est affichée : voirie par classe (dont « Classe non évaluée »), bâti, mailles. */
export function LegendeOsm(p: { voirie: boolean; bati: boolean; nonEvaluees: boolean }) {
  if (!p.voirie && !p.bati) return null;
  return (
    <section className="gd-legende-osm" aria-label="Légende du contexte OpenStreetMap" data-gd-legende-osm>
      <strong>Légende</strong>
      <ul>
        {p.voirie && <>
          <li data-gd-legende-voirie="principale"><span className="gd-trait-osm gd-trait-principale" aria-hidden="true" />Voie principale</li>
          <li data-gd-legende-voirie="secondaire"><span className="gd-trait-osm gd-trait-secondaire" aria-hidden="true" />Voie secondaire</li>
          <li data-gd-legende-voirie="desserte"><span className="gd-trait-osm gd-trait-desserte" aria-hidden="true" />Desserte</li>
          <li data-gd-legende-voirie="non-evaluee"><span className="gd-trait-osm gd-trait-non-evaluee" aria-hidden="true" />Classe non évaluée</li>
        </>}
        {p.bati && <li data-gd-legende-bati><span className="gd-aplat-osm" aria-hidden="true" />Bâti voisin</li>}
        {p.nonEvaluees && <li data-gd-legende-maille><span className="gd-hachure-osm" aria-hidden="true" />Maille non évaluée</li>}
      </ul>
      <AttributionOsm />
    </section>
  );
}

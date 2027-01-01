import { useEffect, useId, useState } from "react";
import { SITE_OBSERVATION_LABELS, type EstimationEtude, type SelectionContexteStudio05 } from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";
import { listerSites, lireSite, type ResumeSite, type SiteOuvert } from "../../../lib/sites/client";
import { lireZone, rolesZones, surfacesParcelle, type RoleZone, type ZoneGeoData } from "./contexte-terrain";
import { PhraseEstimation } from "./EstimationEtude";
import { NomSite, NomZone } from "./NomsContexte";
import { MESSAGES_PERSISTANCE as P } from "./messages";
import { MESSAGES_TERRAIN as M } from "./messages-terrain";
import { ProfilTerrain } from "./ProfilTerrain";
import "./terrain-contexte.css";
import { NOMBRES } from "../../../lib/i18n";

type Lecture<T> = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; valeur: T };
type ZoneLue = NonNullable<ReturnType<typeof lireZone>>;

interface ContexteTerrainProps {
  selectionContexte: SelectionContexteStudio05 | null;
  contexteIndisponible: boolean;
  modifierContexte: (selection: SelectionContexteStudio05 | null) => void;
  estimation: EstimationEtude | null;
  /** Absent dans une révision passée : elle ne s'enregistre pas. */
  reprendreEstimation?: (() => void) | undefined;
}

const titresZone = {
  "zone-etude": M.zoneEtude,
  contexte: M.contexte,
  comparaison: M.comparaison,
} as const;

const mesure = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 2 });

function aire(valeur: number | null): string {
  return valeur !== null && Number.isFinite(valeur) ? mesure.format(valeur) : M.nonEvalue;
}

function cle(identite: { id: string; revision: number | string }): string {
  return JSON.stringify([identite.id, identite.revision]);
}

function coupleContexte(identite: { id: string; revision: number }): SelectionContexteStudio05["site"] {
  return { id: identite.id, revision: String(identite.revision) };
}

function ResumeContexte({ selectionContexte, contexteIndisponible, modifierContexte, estimation, reprendreEstimation }: ContexteTerrainProps) {
  const resumeId = useId();
  if (!selectionContexte && !contexteIndisponible) return null;

  return (
    <section aria-label={M.contexte}>
      <h3>{M.contexte}</h3>
      {contexteIndisponible && <p role="status">{P.referenceIndisponible}</p>}
      {estimation && <PhraseEstimation estimation={estimation} reprendre={reprendreEstimation} />}
      {selectionContexte?.reprendreEstimation && <p role="status">{M.estimationReprise}</p>}
      {selectionContexte && (
        <ul>
          <li>
            <strong>{M.site}</strong>{" "}
            <NomSite site={selectionContexte.site} />
          </li>
          {selectionContexte.zones.map(({ role, zone }) => (
            <li key={role}>
              <strong id={resumeId + "-" + role}>{titresZone[role]}</strong>{" "}
              <NomZone zone={zone} />{" "}
              <button type="button" aria-describedby={resumeId + "-" + role} onClick={() => modifierContexte({
                ...selectionContexte,
                zones: selectionContexte.zones.filter(item => item.role !== role),
              })}>{P.retirer}</button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => modifierContexte(null)}>{P.retirerContexte}</button>
    </section>
  );
}

function GeometrieZone({ geometrie }: { geometrie: ZoneLue["geometrie"] }) {
  const [ouvert, definirOuvert] = useState(false);
  const polygones = geometrie.type === "Polygon" ? [geometrie.coordinates] : geometrie.coordinates;
  const trous = polygones.reduce((total, anneaux) => total + anneaux.length - 1, 0);
  return (
    <details className="as-zone-geometry" onToggle={event => definirOuvert(event.currentTarget.open)}>
      <summary>{M.geometrie} / {geometrie.type}</summary>
      <dl>
        <dt>{M.polygones}</dt><dd>{polygones.length}</dd>
        <dt>{M.trous}</dt><dd>{trous}</dd>
      </dl>
      {ouvert && <pre>{JSON.stringify(geometrie.coordinates)}</pre>}
    </details>
  );
}

function ZonesLecture({ selectionContexte, modifierContexte }: ContexteTerrainProps) {
  const [lecture, definirLecture] = useState<Lecture<ZoneGeoData[]>>({ etat: "chargement" });
  const [limitee, definirLimitee] = useState(false);
  const [selection, definirSelection] = useState<Partial<Record<RoleZone, string>>>({});
  const [essai, definirEssai] = useState(0);

  useEffect(() => {
    const controleur = new AbortController();
    definirLecture({ etat: "chargement" });
    void apiRequest<{ zones: ZoneGeoData[]; tronque?: boolean }>("/geodata/api/zones", { cache: "no-store", signal: controleur.signal })
      .then(rep => {
        if (!Array.isArray(rep.zones)) throw new Error(M.zonesIndisponibles);
        if (controleur.signal.aborted) return;
        definirLimitee(rep.tronque === true);
        definirLecture({
          etat: "prete", valeur: rep.zones.filter(zone => zone.nature === "zone" && zone.etat === "active"),
        });
      }).catch(() => {
        if (!controleur.signal.aborted) definirLecture({ etat: "erreur" });
      });
    return () => controleur.abort();
  }, [essai]);

  if (lecture.etat === "chargement") return <p role="status">{M.chargement}</p>;
  if (lecture.etat === "erreur") return (
    <p>
      <span role="alert">{M.zonesIndisponibles}</span>{" "}
      <button type="button" onClick={() => definirEssai(n => n + 1)}>{M.reessayer}</button>
    </p>
  );

  const zones = lecture.valeur;
  if (zones.length === 0) return <p>{M.aucuneZone}</p>;
  return (
    <>
      {limitee && <p role="status">{P.zonesLimitees}</p>}
      {rolesZones.map(role => {
        const choisie = zones.find(zone => cle(zone) === selection[role]);
        const zone = choisie && lireZone(choisie, role);
        const retenue = selectionContexte?.zones.find(item => item.role === role);
        return (
          <article key={role} aria-label={titresZone[role]}>
            <h3>{titresZone[role]}</h3>
            <select aria-label={titresZone[role]} value={selection[role] ?? ""} onChange={event => {
              const choix = event.currentTarget.value;
              definirSelection(avant => ({ ...avant, [role]: choix }));
            }}>
              <option value="">{M.choisirZone}</option>
              {zones.map(item => (
                <option key={cle(item)} value={cle(item)} translate="no">{item.nom} / {item.revision}</option>
              ))}
            </select>
            {zone && (
              <>
                <dl>
                  <dt>{M.zone}</dt><dd translate="no">{zone.nom}</dd>
                  <dt>{M.revision}</dt><dd>{zone.revision}</dd>
                  <dt>{M.repere}</dt><dd><code>{zone.crs}</code></dd>
                  <dt>{M.surfaceEllipsoidale}</dt><dd>{aire(zone.aireEllipsoidaleM2)}</dd>
                  <dt>{M.source}</dt>
                  <dd translate="no">{[zone.provenance, zone.provenanceDetail].filter(Boolean).join(" / ")}</dd>
                </dl>
                <p>{zone.avertissement}</p>
                <GeometrieZone key={cle(zone)} geometrie={zone.geometrie} />
                {selectionContexte && (
                  <button
                    type="button"
                    disabled={retenue !== undefined && cle(retenue.zone) === cle(coupleContexte(zone))}
                    onClick={() => {
                      const liaison = { role, zone: coupleContexte(zone) };
                      const zones = retenue
                        ? selectionContexte.zones.map(item => item.role === role ? liaison : item)
                        : [...selectionContexte.zones, liaison];
                      modifierContexte({ ...selectionContexte, zones });
                    }}
                  >
                    {P.retenirReference}
                  </button>
                )}
              </>
            )}
            {choisie && !zone && <p role="alert">{M.zoneNonQualifiee}</p>}
          </article>
        );
      })}
    </>
  );
}

function ParcelleLecture({ site }: { site: SiteOuvert }) {
  const surfaces = surfacesParcelle(site);
  if (!surfaces) return <p>{M.nonEvalue}</p>;
  return (
    <>
      <dl>
        <dt>{M.repere}</dt><dd>{surfaces.crs ? <code>{surfaces.crs}</code> : M.nonRenseigne}</dd>
        <dt>{M.unite}</dt><dd>{surfaces.unite || M.nonRenseigne}</dd>
        <dt>{M.surfaceReference}</dt><dd>{aire(surfaces.referenceM2)}</dd>
        <dt>{M.surfacePlane}</dt><dd>{aire(surfaces.mesureeM2)}</dd>
        <dt>{M.source}</dt><dd>{surfaces.source ? <span translate="no">{surfaces.source}</span> : M.nonRenseigne}</dd>
        {site.position && <>
          <dt>{M.longitude}</dt><dd>{site.position.longitude}</dd>
          <dt>{M.latitude}</dt><dd>{site.position.latitude}</dd>
          <dt>{M.sourcePosition}</dt><dd translate="no">{site.position.source}</dd>
        </>}
      </dl>
      {!surfaces.qualifiee && <p>{M.repereNonQualifie}</p>}
    </>
  );
}

const fronts = new Map(SITE_OBSERVATION_LABELS.frontContext);
const arrieres = new Map(SITE_OBSERVATION_LABELS.backContext);

function ObservationsLecture({ site, morphologie }: { site: SiteOuvert; morphologie: boolean }) {
  const observation = site.observations;
  return (
    <>
      <h4>{M.observationsDeclarees}</h4>
      {observation && (
        <dl>
          <dt>{M.contexteAvant}</dt>
          <dd>{fronts.get(observation.frontContext) ?? M.nonRenseigne}</dd>
          <dt>{M.contexteArriere}</dt>
          <dd>{arrieres.get(observation.backContext) ?? M.nonRenseigne}</dd>
          <dt>{M.observations}</dt>
          <dd>{observation.note ? <span translate="no">{observation.note}</span> : M.nonRenseigne}</dd>
          <dt>{M.source}</dt>
          <dd>{observation.source ? <span translate="no">{observation.source}</span> : M.nonRenseigne}</dd>
          <dt>{M.date}</dt>
          <dd>{observation.observedAt ?? M.nonRenseignee}</dd>
        </dl>
      )}
      {!observation && <p>{M.nonRenseigne}</p>}
      <dl>
        {morphologie ? (
          <>
            <dt>{M.hauteurs}</dt><dd>{M.nonEvalue}</dd>
            <dt>{M.volumes}</dt><dd>{M.nonEvalue}</dd>
          </>
        ) : (
          <><dt>{M.repartitionUsages}</dt><dd>{M.nonEvalue}</dd></>
        )}
      </dl>
    </>
  );
}

function SiteLecture({ famille, selectionContexte, modifierContexte }: ContexteTerrainProps & { famille: number }) {
  const [liste, definirListe] = useState<Lecture<readonly ResumeSite[]>>({ etat: "chargement" });
  const [selection, definirSelection] = useState<ResumeSite | null>(null);
  const [site, definirSite] = useState<Lecture<SiteOuvert>>({ etat: "chargement" });
  const [essai, definirEssai] = useState(0);

  useEffect(() => {
    let courant = true;
    definirListe({ etat: "chargement" });
    void listerSites().then(valeur => {
      if (courant) definirListe({ etat: "prete", valeur });
    }).catch(() => {
      if (courant) definirListe({ etat: "erreur" });
    });
    return () => { courant = false; };
  }, [essai]);

  useEffect(() => {
    if (!selection) return;
    let courant = true;
    void lireSite(selection.id).then(valeur => {
      if (!courant) return;
      definirSite(valeur.id === selection.id && valeur.revision === selection.revision
        ? { etat: "prete", valeur }
        : { etat: "erreur" });
    }).catch(() => {
      if (courant) definirSite({ etat: "erreur" });
    });
    return () => { courant = false; };
  }, [selection]);

  const sites = liste.etat === "prete" ? liste.valeur : [];
  const actualiser = () => {
    definirSelection(null);
    definirEssai(n => n + 1);
  };

  return (
    <article aria-label={famille === 1 ? M.parcelleJuridique : M.site}>
      <h3>{famille === 1 ? M.parcelleJuridique : M.site}</h3>
      {liste.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {liste.etat === "erreur" && (
        <p><span role="alert">{M.siteIndisponible}</span>{" "}
          <button type="button" onClick={actualiser}>{M.reessayer}</button>
        </p>
      )}
      {liste.etat === "prete" && (sites.length === 0 ? <p>{M.aucunSite}</p> : (
        <label>{M.site}
          <select aria-label={M.site} value={selection ? cle(selection) : ""} onChange={event => {
            const choix = event.currentTarget.value;
            definirSite({ etat: "chargement" });
            definirSelection(sites.find(item => cle(item) === choix) ?? null);
          }}>
            <option value="">{M.choisirSite}</option>
            {sites.map(item => (
              <option key={cle(item)} value={cle(item)} translate="no">{item.nom} / {item.revision}</option>
            ))}
          </select>
        </label>
      ))}
      {selection && site.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {selection && site.etat === "erreur" && (
        <p><span role="alert">{M.siteIndisponible}</span>{" "}
          <button type="button" onClick={actualiser}>{M.actualiser}</button>
        </p>
      )}
      {selection && site.etat === "prete" && (
        <>
          <p><span translate="no">{selection.nom}</span> / {M.revision} {site.valeur.revision}</p>
          {famille === 1 ? (
            <>
              <ParcelleLecture site={site.valeur} />
              <button
                type="button"
                disabled={selectionContexte !== null && cle(selectionContexte.site) === cle(coupleContexte(site.valeur))}
                onClick={() => modifierContexte({
                  site: coupleContexte(site.valeur),
                  zones: selectionContexte?.zones ?? [],
                })}
              >
                {P.retenirReference}
              </button>
            </>
          ) : <ObservationsLecture site={site.valeur} morphologie={famille === 3} />}
        </>
      )}
    </article>
  );
}

export function TerrainEtContexte({ famille, ...contexte }: ContexteTerrainProps & { famille: number }) {
  if (famille === 2) return <ProfilTerrain />;
  return (
    <>
      {famille === 1 && <ResumeContexte {...contexte} />}
      <SiteLecture famille={famille} {...contexte} />
      {famille === 1 && <ZonesLecture {...contexte} />}
    </>
  );
}

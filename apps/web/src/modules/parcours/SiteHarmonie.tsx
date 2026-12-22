/**
 * Étape 01 — les parties propres au site du panneau Harmonie, telles que
 * `h7-app` les compose dans le prototype :
 *
 * - `SiteHero` : le schéma d'organisation du terrain (SVG `svgSite`) de la
 *   proposition active, sa légende (`siteLegend`) et l'export SVG ;
 * - `SiteDataFold` : « Données du site, hypothèses et connexion MapTiler » —
 *   faits de la parcelle, géolocalisation, formulaire des observations
 *   (`save-site`) et repère géographique saisi (`geographic`).
 *
 * Le schéma est calculé par `@parcours/domain-model` sur le contour local
 * servi par l'API ; rien n'est dessiné à partir d'une parcelle inventée.
 */
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SITE_OBSERVATION_LABELS, SITE_SVG_EMPTY, fmtFr, siteLegend, siteSvg } from "@parcours/domain-model";
import { ApiError, api, type HarmonieProposal, type ParcoursStep, type SiteObservationsInput, type SiteProjetResume, type SiteView } from "../../lib/api";
import { estMotifUniteParcelle, MOTIFS_UNITE_PARCELLE } from "../../lib/sites/messages";
import { avisEcart, EcartServeur, memeContenu } from "../../lib/saisie-gardee";
import { useSaisieGardee } from "../../lib/use-saisie-gardee";
import { POSITION_MASQUEE } from "../../lib/access";
import { MapTilerCard } from "./MapTilerCard";

/** Les données du site telles que le formulaire les saisit (côté d'approche en texte, vide = non documenté). */
export type ObservationsSaisies = Pick<SiteView["observations"], "approachStatus" | "priority" | "frontContext" | "backContext" | "source" | "note"> & { frontageEdge: string };
interface RepereSaisi { longitude: string; latitude: string; geoSource: string }
/** `lues` : les données que l'écran avait reçues ; l'écriture est refusée (`EcartServeur`) si le serveur en porte d'autres. */
export type EnregistrerSite = (input: SiteObservationsInput, lues: ObservationsSaisies, voulues: ObservationsSaisies) => Promise<ParcoursStep>;

export function observationsDe(site: SiteView): ObservationsSaisies {
  const s = site.observations;
  return { frontageEdge: s.frontageEdge === null ? "" : String(s.frontageEdge), approachStatus: s.approachStatus, priority: s.priority, frontContext: s.frontContext, backContext: s.backContext, source: s.source, note: s.note };
}
function repereDe(site: SiteView): RepereSaisi {
  const g = site.observations.geographic;
  return { longitude: g ? String(g.longitude) : "", latitude: g ? String(g.latitude) : "", geoSource: g?.source ?? "" };
}

const LIBELLES_OBSERVATIONS: Record<keyof ObservationsSaisies, string> = {
  frontageEdge: "Côté d’approche étudié", approachStatus: "Nature de l’approche", priority: "Priorité du scénario", frontContext: "Contexte côté approche",
  backContext: "Contexte à l’arrière", source: "Source / date / portée", note: "Observation ou hypothèse de contexte",
};
/** Ce que le serveur porte maintenant pour chaque donnée changée par quelqu'un d'autre. */
export function ecartObservations(lues: ObservationsSaisies, actuelles: ObservationsSaisies): string {
  const lire = (k: keyof ObservationsSaisies) => {
    const v = actuelles[k];
    if (v === "") return "vide";
    if (k === "frontageEdge") return `n° ${Number(v) + 1}`;
    return k === "source" || k === "note" ? v : SITE_OBSERVATION_LABELS[k].find(([x]) => x === v)?.[1] ?? v;
  };
  const changees = (Object.keys(LIBELLES_OBSERVATIONS) as (keyof ObservationsSaisies)[]).filter((k) => lues[k] !== actuelles[k]);
  return `Données du site modifiées entre-temps. Le serveur porte : ${changees.map((k) => `${LIBELLES_OBSERVATIONS[k]} « ${lire(k)} »`).join(" ; ")}. Votre saisie est gardée ; enregistrez de nouveau pour les remplacer.`;
}

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function siteSketch(site: SiteView, q: HarmonieProposal | null): string | null {
  if (!q?.zoning) return null;
  return siteSvg({ local: site.parcel.local, area: site.parcel.area, vertexIds: site.parcel.vertexIds, crs: site.parcel.crs, approachStatus: site.observations.approachStatus }, q.zoning);
}

export function SiteHero({ site, active }: { site: SiteView; active: HarmonieProposal | null }) {
  const svg = siteSketch(site, active);
  const legend = active?.zoning ? siteLegend(active.zoning) : [];
  return (
    <div className="h7-site-hero">
      <div className="h7-site-svg">
        {svg ? (
          // SVG produit par le domaine à partir des données du projet (identifiants de bornes échappés).
          <div dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <p className="h7-callout warn">{SITE_SVG_EMPTY}</p>
        )}
      </div>
      <div>
        <span className="h7-kicker">ORGANISATION DU TERRAIN</span>
        <h3>{active?.title ?? "Schéma à préparer"}</h3>
        {legend.length > 0 && (
          <>
            <div className="h7-zones">
              {legend.map((row) => (
                <div key={row.index}>
                  <span className="h7-zone-key" style={{ "--zone": row.color } as React.CSSProperties}>
                    {row.index}
                  </span>
                  <span>
                    {row.name}
                    <strong>
                      {fmtFr(row.area)} m² · {fmtFr(row.share, 1)} %
                    </strong>
                  </span>
                </div>
              ))}
            </div>
            <p className="h7-muted">Ces surfaces décrivent des zones d’intention. Le « secteur d’implantation à étudier » n’est ni une emprise autorisée, ni une dalle, ni une surface intérieure.</p>
          </>
        )}
        <button type="button" className="button-secondary" disabled={!svg} onClick={() => svg && active && download(`Harmonie_Site_${active.key}_V7.svg`, "image/svg+xml", svg)}>
          Exporter ce schéma SVG
        </button>
      </div>
    </div>
  );
}

export function SiteDataFold({
  projectId,
  step,
  active = null,
  onSave,
  pending,
  error,
  open,
  onToggle,
}: {
  projectId: string;
  step: ParcoursStep;
  /** Variante de site affichée (« Voir le schéma »), superposée au fond MapTiler. */
  active?: HarmonieProposal | null;
  onSave: EnregistrerSite;
  pending: boolean;
  error: string | null;
  /** État du pli, conservé par le panneau pour survivre à la régénération après enregistrement. */
  open: boolean;
  onToggle: (open: boolean) => void;
}) {
  const site = step.site!;
  const masquee = site.positionMasquee === true;
  const ids = site.parcel.vertexIds;
  const n = site.parcel.vertexCount;
  // La réponse d'un enregistrement ne remplace pas ce qui a été saisi depuis (`lib/saisie-gardee.ts`).
  const obs = useSaisieGardee(observationsDe(site), { cle: `site:${projectId}`, egal: memeContenu });
  const geo = useSaisieGardee(repereDe(site), { cle: `site-repere:${projectId}`, egal: memeContenu });
  const { frontageEdge, approachStatus, priority, frontContext, backContext, source, note } = obs.etat.saisie;
  const { longitude, latitude, geoSource } = geo.etat.saisie;
  // Données ou repère changés par quelqu'un d'autre pendant la saisie : dits, jamais remplacés en silence.
  const ecart = obs.etat.autre ? ecartObservations(obs.etat.base, obs.etat.autre.valeur)
    : geo.etat.autre ? avisEcart("Repère géographique du centre", [geo.etat.autre.valeur.longitude, geo.etat.autre.valeur.latitude, geo.etat.autre.valeur.geoSource].filter(Boolean).join(" / ")) : null;
  const saisir = (patch: Partial<ObservationsSaisies>) => obs.controle.taper({ ...obs.controle.etat().saisie, ...patch });
  const saisirRepere = (patch: Partial<RepereSaisi>) => geo.controle.taper({ ...geo.controle.etat().saisie, ...patch });

  /** Une seule requête porte les données du site (et le repère quand il est enregistré) ; chaque saisie suit sa réponse. */
  function enregistrer(avecRepere: boolean) {
    const o = obs.controle.etat(), g = geo.controle.etat();
    const lon = Number(g.saisie.longitude), lat = Number(g.saisie.latitude);
    const input: SiteObservationsInput = {
      ...o.saisie,
      frontageEdge: o.saisie.frontageEdge === "" ? null : Number(o.saisie.frontageEdge),
      ...(avecRepere ? { geographic: g.saisie.longitude.trim() === "" && g.saisie.latitude.trim() === "" ? null : { longitude: lon, latitude: lat, source: g.saisie.geoSource } } : {}),
    };
    const reponse = onSave(input, o.autre?.valeur ?? o.base, o.saisie);
    // L'échec est dit par `error` ; chaque saisie le reçoit ci-dessous.
    reponse.catch(() => undefined);
    void obs.controle.soumettre(o.saisie, async () => observationsDe((await reponse).site ?? site));
    if (avecRepere) void geo.controle.soumettre(g.saisie, async () => {
      try { return repereDe((await reponse).site ?? site); }
      catch (err) { throw err instanceof EcartServeur ? new Error("Données du site modifiées entre-temps") : err; }
    });
  }

  function saveSite(e: FormEvent) {
    e.preventDefault();
    enregistrer(false);
  }

  const saveGeographic = () => enregistrer(true);

  return (
    <details className="h7-fold" open={open} onToggle={(e) => onToggle((e.target as HTMLDetailsElement).open)}>
      <summary>Données du site, hypothèses et connexion MapTiler</summary>
      <div className="h7-fold-body">
        <div className="h7-facts">
          <div>
            Parcelle<strong>{masquee ? "Non montrée" : site.parcel.parcelNumber || "À renseigner"}</strong>
          </div>
          <div>
            Contour calculé<strong>{fmtFr(site.parcel.area)} m²</strong>
          </div>
          <div>
            Contenance source<strong>{site.parcel.officialArea === null ? "À renseigner" : `${fmtFr(site.parcel.officialArea, 0)} m²`}</strong>
          </div>
          <div>
            Géolocalisation<strong>{site.geo.center ? `${fmtFr(site.geo.center.lon, 6)} / ${fmtFr(site.geo.center.lat, 6)}` : masquee ? "Non montrée" : "À renseigner"}</strong>
          </div>
        </div>
        {masquee ? (
          <p className="h7-callout" data-position-masquee>
            {POSITION_MASQUEE} <span>Le numéro de parcelle, la commune, la source et les observations du site ne sont pas affichés non plus. Le contour, les surfaces et le projet restent visibles.</span>
          </p>
        ) : (
          <p className="h7-muted">{site.geo.source}. Coordonnées affichées : longitude / latitude. Ni visite ni lecture satellite automatique.</p>
        )}
        <form className="h7-form" onSubmit={saveSite}>
          <label>
            Côté d’approche étudié
            <select value={frontageEdge} onChange={(e) => saisir({ frontageEdge: e.target.value })}>
              <option value="">Non documenté · repère provisoire</option>
              {Array.from({ length: n }, (_, i) => (
                <option key={i} value={String(i)}>
                  {ids[i] || "B" + (i + 1)} → {ids[(i + 1) % n] || "B" + (((i + 1) % n) + 1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Nature de l’approche
            <select value={approachStatus} onChange={(e) => saisir({ approachStatus: e.target.value as typeof approachStatus })}>
              {SITE_OBSERVATION_LABELS.approachStatus.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priorité du scénario
            <select value={priority} onChange={(e) => saisir({ priority: e.target.value as typeof priority })}>
              {SITE_OBSERVATION_LABELS.priority.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Contexte côté approche
            <select value={frontContext} onChange={(e) => saisir({ frontContext: e.target.value as typeof frontContext })}>
              {SITE_OBSERVATION_LABELS.frontContext.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Contexte à l’arrière
            <select value={backContext} onChange={(e) => saisir({ backContext: e.target.value as typeof backContext })}>
              {SITE_OBSERVATION_LABELS.backContext.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          {!masquee && (<>
          <label>
            Source / date / portée
            <input value={source} maxLength={1000} placeholder="Photo, relevé, lecture MapTiler datée ou scénario explicite" onChange={(e) => saisir({ source: e.target.value })} />
          </label>
          <label className="wide">
            Observation ou hypothèse de contexte
            <textarea value={note} maxLength={6000} rows={3} onChange={(e) => saisir({ note: e.target.value })} />
          </label>
          </>)}
          <p className="h7-callout">
            Un scénario saisi n’est pas une observation. Ni bruit, ni vents, ni sol, ni risque d’inondation ne sont déduits d’une simple image. L’eau éventuelle ne justifie aucun bassin automatique.
          </p>
          <div className="h7-actions">
            <button type="submit" className="button-primary" disabled={pending}>
              Enregistrer ces données
            </button>
          </div>
          {(ecart ?? error) && (
            <p className="h7-error" role="alert">
              {ecart ?? error}
            </p>
          )}
        </form>
        {!masquee && (<>
        <MapTilerCard projectId={projectId} step={step} active={active} />
        <details className="h7-fold">
          <summary>Repère géographique du centre — si la conversion manque</summary>
          <div className="h7-form">
            <label>
              Longitude WGS84
              <input type="number" min={-180} max={180} step="any" value={longitude} onChange={(e) => saisirRepere({ longitude: e.target.value })} />
            </label>
            <label>
              Latitude WGS84
              <input type="number" min={-85} max={85} step="any" value={latitude} onChange={(e) => saisirRepere({ latitude: e.target.value })} />
            </label>
            <label className="wide">
              Source de localisation
              <input value={geoSource} maxLength={500} onChange={(e) => saisirRepere({ geoSource: e.target.value })} />
            </label>
            <div className="h7-actions">
              <button type="button" className="button-secondary" disabled={pending} onClick={saveGeographic}>
                Enregistrer le repère
              </button>
            </div>
            <p className="h7-muted">Un point de centre ne géoréférence pas à lui seul le contour. La conversion du CRS source reste prioritaire.</p>
          </div>
        </details>
        <SiteProjetBloc projectId={projectId} />
        </>)}
      </div>
    </details>
  );
}

/**
 * Site de projet (base dédiée, 27 novembre 2026) : l'étape 01 range sa parcelle, ses données du site et son altimétrie
 * dans un site du compte, que la Planche (menu « Sites ») et GeoData (bouton « Sites ») ouvrent ensuite.
 */
function SiteProjetBloc({ projectId }: { projectId: string }) {
  // Lecture partagée par TanStack Query : un seul appel même si le pli est remonté (recette appels-doublons).
  const cle = ["site-projet", projectId] as const;
  const client = useQueryClient();
  const lecture = useQuery({ queryKey: cle, queryFn: () => api.getSiteProjet(projectId).then((r) => r.site), retry: false });
  const site: SiteProjetResume | null | undefined = lecture.isPending ? undefined : lecture.isError ? null : lecture.data;
  const setSite = (s: SiteProjetResume | null) => client.setQueryData(cle, s);
  const [etat, setEtat] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enregistrer = () => {
    setOccupe(true);
    setEtat(null);
    api
      .enregistrerSiteProjet(projectId)
      .then((r) => {
        setSite(r.site);
        setEtat({ texte: r.cree ? "Site de projet créé : la Planche et GeoData peuvent l'ouvrir (menu « Sites »)." : "Site de projet mis à jour depuis l'étape 01.", erreur: false });
      }, (e: unknown) => {
        const corps = e instanceof ApiError && e.body && typeof e.body === "object" ? e.body : null;
        const motif = corps && "motif" in corps && typeof corps.motif === "string" ? corps.motif : undefined;
        const texte = estMotifUniteParcelle(motif)
          ? MOTIFS_UNITE_PARCELLE[motif]
          : e instanceof Error ? e.message : "Enregistrement impossible.";
        setEtat({ texte, erreur: true });
      })
      .finally(() => setOccupe(false));
  };
  return (
    <div className="h7-site-projet" data-site-projet>
      <h4>Site de projet</h4>
      <p className="h7-muted">
        {site === undefined ? "Lecture du site de projet…" : site ? `Site enregistré : ${site.nom} (révision ${site.revision}).` : "Aucun site de projet enregistré pour ce projet."}
      </p>
      <div className="h7-actions">
        <button type="button" className="button-secondary" disabled={occupe || site === undefined} onClick={enregistrer} data-site-projet-enregistrer>
          {site ? "Mettre à jour le site de projet" : "Enregistrer comme site de projet"}
        </button>
      </div>
      {etat && <p className={etat.erreur ? "h7-error" : "h7-muted"} role={etat.erreur ? "alert" : "status"}>{etat.texte}</p>}
    </div>
  );
}

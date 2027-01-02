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
import { useContext, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SITE_OBSERVATION_LABELS, SITE_SVG_EMPTY, fmtFr, siteLegend, siteSvg } from "@parcours/domain-model";
import { ApiError, api, type HarmonieProposal, type OuvertureSite, type ParcoursStep, type RetourSite, type RetourSiteFait, type SiteObservationsInput, type SiteProjetResume, type SiteView } from "../../lib/api";
import { estMotifUniteParcelle, MOTIFS_UNITE_PARCELLE } from "../../lib/sites/messages";
import { AvisChamp, lienAvis } from "../../lib/avis-champ";
import { avisEcart, EcartServeur, memeContenu } from "../../lib/saisie-gardee";
import { useSaisieGardee } from "../../lib/use-saisie-gardee";
import { POSITION_MASQUEE, useProjectAccess } from "../../lib/access";
import { Icon } from "../../components/Icon";
import { atelierClientExistant } from "../atelier/bus/clients-ouverts";
import { OutilParcelleContexte } from "../projets-sources/outil-parcelle-contexte";
import { MapTilerCard } from "./MapTilerCard";
import { OuvrirSite, texteErreur } from "./OuvrirSite";
import { LIBELLES_DONNEES } from "./ouverture-site";
import { RETOUR_REFUSE, retourSeConfirme, RevenirSite } from "./RevenirSite";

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

/** Avis de chaque donnée changée par quelqu'un d'autre : ce que le serveur porte maintenant, pour le dire sous sa case. */
export function ecartsObservations(lues: ObservationsSaisies, actuelles: ObservationsSaisies, saisies: ObservationsSaisies): Partial<Record<keyof ObservationsSaisies, string>> {
  const lire = (k: keyof ObservationsSaisies) => {
    const v = actuelles[k];
    if (v === "") return "";
    if (k === "frontageEdge") return `n° ${Number(v) + 1}`;
    return k === "source" || k === "note" ? v : SITE_OBSERVATION_LABELS[k].find(([x]) => x === v)?.[1] ?? v;
  };
  const changees = (Object.keys(lues) as (keyof ObservationsSaisies)[]).filter((k) => lues[k] !== actuelles[k]);
  return Object.fromEntries(changees.map((k) => [k, avisEcart(LIBELLES_DONNEES[k], lire(k), saisies[k])]));
}
const LIBELLES_REPERE: Record<keyof RepereSaisi, string> = { longitude: "Longitude WGS84", latitude: "Latitude WGS84", geoSource: "Source de localisation" };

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
  const ecarts = obs.etat.autre ? ecartsObservations(obs.etat.base, obs.etat.autre.valeur, obs.etat.saisie) : {};
  const geoAutre = geo.etat.autre?.valeur, geoLu = geo.etat.base;
  const ecartRepere = (k: keyof RepereSaisi) => (geoAutre && geoAutre[k] !== geoLu[k] ? avisEcart(LIBELLES_REPERE[k], geoAutre[k], geo.etat.saisie[k]) : null);
  const idAvis = useId();
  const lien = (k: keyof ObservationsSaisies) => lienAvis(`${idAvis}-${k}`, ecarts[k]);
  const avis = (k: keyof ObservationsSaisies) => <AvisChamp id={`${idAvis}-${k}`} avis={ecarts[k]} />;
  const lienRepere = (k: keyof RepereSaisi) => lienAvis(`${idAvis}-${k}`, ecartRepere(k));
  const avisRepere = (k: keyof RepereSaisi) => <AvisChamp id={`${idAvis}-${k}`} avis={ecartRepere(k)} />;
  // Un refus est dit près du bouton qui l'a demandé.
  const [repereDemande, setRepereDemande] = useState(false);
  const saisir = (patch: Partial<ObservationsSaisies>) => obs.controle.taper({ ...obs.controle.etat().saisie, ...patch });
  const saisirRepere = (patch: Partial<RepereSaisi>) => geo.controle.taper({ ...geo.controle.etat().saisie, ...patch });

  const champsRepere = useRef<HTMLDivElement>(null);
  const uneCoordonneeManque = (longitude.trim() === "") !== (latitude.trim() === "");

  /** Une seule requête porte les données du site (et le repère quand il est enregistré) ; chaque saisie suit sa réponse. */
  function enregistrer(avecRepere: boolean) {
    setRepereDemande(avecRepere);
    const o = obs.controle.etat(), g = geo.controle.etat();
    const lon = Number(g.saisie.longitude), lat = Number(g.saisie.latitude);
    const input: SiteObservationsInput = {
      ...o.saisie,
      frontageEdge: o.saisie.frontageEdge === "" ? null : Number(o.saisie.frontageEdge),
      ...(avecRepere ? { // Une seule coordonnée vidée : la position entière est non évaluée, jamais une moitié à 0.
        geographic: g.saisie.longitude.trim() === "" || g.saisie.latitude.trim() === "" ? null : { longitude: lon, latitude: lat, source: g.saisie.geoSource } } : {}),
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

  const saveGeographic = () => {
    // Une saisie illisible rend elle aussi un texte vide : elle est signalée, elle n'efface pas la position.
    const illisible = [...(champsRepere.current?.querySelectorAll<HTMLInputElement>('input[type="number"]') ?? [])].find((c) => c.validity.badInput);
    if (illisible) illisible.reportValidity();
    else enregistrer(true);
  };

  return (
    <details className="h7-fold" open={open} onToggle={(e) => onToggle((e.target as HTMLDetailsElement).open)}>
      <summary>Données du site, hypothèses et connexion MapTiler</summary>
      <div className="h7-fold-body">
        <div className="h7-facts">
          <div>
            Parcelle{masquee ? <strong>Non montrée</strong> : site.parcel.parcelNumber ? <strong translate="no">{site.parcel.parcelNumber}</strong> : <strong>À renseigner</strong>}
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
          <div className="h7-champ">
            <label>
              Côté d’approche étudié
              <select {...lien("frontageEdge")} value={frontageEdge} onChange={(e) => saisir({ frontageEdge: e.target.value })}>
                <option value="">Non documenté · repère provisoire</option>
                {Array.from({ length: n }, (_, i) => (
                  <option key={i} value={String(i)} translate="no">
                    {ids[i] || "B" + (i + 1)} → {ids[(i + 1) % n] || "B" + (((i + 1) % n) + 1)}
                  </option>
                ))}
              </select>
            </label>
            {avis("frontageEdge")}
          </div>
          <div className="h7-champ">
            <label>
              Nature de l’approche
              <select {...lien("approachStatus")} value={approachStatus} onChange={(e) => saisir({ approachStatus: e.target.value as typeof approachStatus })}>
                {SITE_OBSERVATION_LABELS.approachStatus.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {avis("approachStatus")}
          </div>
          <div className="h7-champ">
            <label>
              Priorité du scénario
              <select {...lien("priority")} value={priority} onChange={(e) => saisir({ priority: e.target.value as typeof priority })}>
                {SITE_OBSERVATION_LABELS.priority.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {avis("priority")}
          </div>
          <div className="h7-champ">
            <label>
              Contexte côté approche
              <select {...lien("frontContext")} value={frontContext} onChange={(e) => saisir({ frontContext: e.target.value as typeof frontContext })}>
                {SITE_OBSERVATION_LABELS.frontContext.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {avis("frontContext")}
          </div>
          <div className="h7-champ">
            <label>
              Contexte à l’arrière
              <select {...lien("backContext")} value={backContext} onChange={(e) => saisir({ backContext: e.target.value as typeof backContext })}>
                {SITE_OBSERVATION_LABELS.backContext.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {avis("backContext")}
          </div>
          {!masquee && (<>
          <div className="h7-champ">
            <label>
              Source / date / portée
              <input {...lien("source")} value={source} maxLength={1000} placeholder="Photo, relevé, lecture MapTiler datée ou scénario explicite" onChange={(e) => saisir({ source: e.target.value })} />
            </label>
            {avis("source")}
          </div>
          <div className="h7-champ wide">
            <label>
              Observation ou hypothèse de contexte
              <textarea {...lien("note")} value={note} maxLength={6000} rows={3} onChange={(e) => saisir({ note: e.target.value })} />
            </label>
            {avis("note")}
          </div>
          </>)}
          <p className="h7-callout">
            Un scénario saisi n’est pas une observation. Ni bruit, ni vents, ni sol, ni risque d’inondation ne sont déduits d’une simple image. L’eau éventuelle ne justifie aucun bassin automatique.
          </p>
          <div className="h7-actions">
            <button type="submit" className="button-primary" disabled={pending}>
              Enregistrer ces données
            </button>
          </div>
          {error && !repereDemande && <p className="h7-error" role="alert">{error}</p>}
        </form>
        {!masquee && (<>
        <MapTilerCard projectId={projectId} step={step} active={active} />
        <details className="h7-fold">
          <summary>Repère géographique du centre — si la conversion manque</summary>
          <div className="h7-form" ref={champsRepere}>
            <div className="h7-champ">
              <label>
                Longitude WGS84
                <input type="number" min={-180} max={180} step="any" {...lienRepere("longitude")} value={longitude} onChange={(e) => saisirRepere({ longitude: e.target.value })} />
              </label>
              {avisRepere("longitude")}
            </div>
            <div className="h7-champ">
              <label>
                Latitude WGS84
                <input type="number" min={-85} max={85} step="any" {...lienRepere("latitude")} value={latitude} onChange={(e) => saisirRepere({ latitude: e.target.value })} />
              </label>
              {avisRepere("latitude")}
            </div>
            <div className="h7-champ wide">
              <label>
                Source de localisation
                <input {...lienRepere("geoSource")} value={geoSource} maxLength={500} onChange={(e) => saisirRepere({ geoSource: e.target.value })} />
              </label>
              {avisRepere("geoSource")}
            </div>
            <div className="h7-actions">
              <button type="button" className="button-secondary" disabled={pending} onClick={saveGeographic}>
                Enregistrer le repère
              </button>
            </div>
            {error && repereDemande && <p className="h7-error" role="alert">{error}</p>}
            {uneCoordonneeManque && <p className="h7-callout warn" role="status">Position non évaluée : une coordonnée manque.</p>}
            <p className="h7-muted">Un point de centre ne géoréférence pas à lui seul le contour. La conversion du CRS source reste prioritaire.</p>
          </div>
        </details>
        <SiteProjetBloc projectId={projectId} vue={site} />
        </>)}
      </div>
    </details>
  );
}

/**
 * Site de projet (base dédiée, 27 novembre 2026) : l'étape 01 range sa parcelle, ses données du site et son altimétrie
 * dans un site du compte, que la Planche (menu « Sites ») et GeoData (bouton « Sites ») ouvrent ensuite ; elle ouvre
 * aussi un site créé là-bas (« Ouvrir un site… »), qui devient celui du projet.
 */
function SiteProjetBloc({ projectId, vue }: { projectId: string; vue: SiteView }) {
  const acces = useProjectAccess(projectId);
  const outil = useContext(OutilParcelleContexte);
  const [choix, setChoix] = useState(false);
  // Lecture partagée par TanStack Query : un seul appel même si le pli est remonté (recette appels-doublons).
  const cle = ["site-projet", projectId] as const;
  const client = useQueryClient();
  const lecture = useQuery({ queryKey: cle, queryFn: () => api.getSiteProjet(projectId), retry: false });
  const site: SiteProjetResume | null | undefined = lecture.isPending ? undefined : lecture.isError ? null : lecture.data?.site;
  const retour = lecture.data?.retour ?? null;
  const [fenetreIci, setFenetreIci] = useState<ReactNode>(null);
  const montrerFenetre = outil?.fenetre ?? setFenetreIci;
  const relire = () => void client.invalidateQueries({ predicate: (q) => q.queryKey.includes(projectId) });
  const [etat, setEtat] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enregistrer = () => {
    setOccupe(true);
    setEtat(null);
    api
      .enregistrerSiteProjet(projectId)
      .then((r) => {
        relire();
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
  const demander = () => {
    setEtat(null);
    // La parcelle en cours de saisie est rangée avant que celle du site ne prenne sa place.
    void (outil?.enregistrerSaisie() ?? Promise.resolve()).then(() => setChoix(true), () => setEtat({ texte: "La parcelle en cours n'a pas pu être enregistrée : réessayez avant d'ouvrir un site.", erreur: true }));
  };
  const ouvert = (r: OuvertureSite) => {
    setChoix(false);
    const texte = r.parcelle === "ajoutee" ? `Site « ${r.site.nom} » ouvert : sa parcelle et ses données remplissent l'étape 01.`
      : r.parcelle === "identique" ? `Site « ${r.site.nom} » ouvert : même parcelle, données du site reprises.`
        : `Site « ${r.site.nom} » ouvert : il n'a pas de parcelle, celle du projet est gardée.`;
    relire();
    void atelierClientExistant(projectId)?.relireServeur();
    if (r.parcelId && outil) outil.montrer(r.parcelId, texte, { libelle: "Revenir à l'état d'avant", faire: () => void revenir() });
    else setEtat({ texte, erreur: false });
  };
  const revenu = (r: RetourSiteFait, lu: RetourSite) => {
    montrerFenetre(null);
    // Le site suivi est celui d'un compte : l'écran ne parle que de celui de la personne connectée.
    const texte = lu.parMoi ? "État d'avant remis : parcelle, données du site, altimétrie et site suivi." : "État d'avant remis : parcelle, données du site et altimétrie.";
    relire();
    void atelierClientExistant(projectId)?.relireServeur();
    if (r.parcelleChangee && outil) outil.montrer(r.parcelId, texte);
    else setEtat({ texte, erreur: false });
  };
  const revenir = async () => {
    setOccupe(true);
    setEtat(null);
    try {
      // Une saisie de parcelle en cours est rangée dans son fichier : le retour ne la perd pas.
      await outil?.enregistrerSaisie();
      const { retour: lu } = await api.getSiteProjet(projectId);
      if (!lu) throw new Error("Il n'y a plus d'état d'avant à remettre.");
      const fermer = () => {
        montrerFenetre(null);
        relire();
      };
      if (retourSeConfirme(lu)) montrerFenetre(<RevenirSite projectId={projectId} retour={lu} onFait={revenu} onClose={fermer} />);
      else revenu(await api.revenirAvantSite(projectId, { etat: lu.etat, confirme: false }), lu);
    } catch (e) {
      relire();
      // L'avis au-dessus de l'outil reste visible quand le panneau a été remonté.
      if (outil) outil.dire(texteErreur(e));
      else setEtat({ texte: texteErreur(e), erreur: true });
    } finally {
      setOccupe(false);
    }
  };
  return (
    <div className="h7-site-projet" data-site-projet>
      <h4>Site de projet</h4>
      <p className="h7-muted">
        {site === undefined ? "Lecture du site de projet…" : site ? <>Site enregistré : <span translate="no">{site.nom}</span> {`(révision ${site.revision}).`}</> : "Aucun site de projet enregistré pour ce projet."}
      </p>
      <div className="h7-actions">
        <button type="button" className="button-secondary" disabled={occupe || site === undefined} onClick={enregistrer} data-site-projet-enregistrer>
          <Icon name="studio-save" size={18} /> <span>{site ? "Mettre à jour le site de projet" : "Enregistrer comme site de projet"}</span>
        </button>
        <button type="button" className="button-secondary" disabled={occupe || site === undefined || !acces.canWrite} onClick={demander} data-site-projet-ouvrir>
          <Icon name="folder" size={18} /> <span>Ouvrir un site…</span>
        </button>
        {retour && (
          <button type="button" className="button-secondary" disabled={occupe || !acces.canWrite || !retour.permis} aria-describedby={retour.permis ? undefined : "site-projet-retour-refuse"} onClick={() => void revenir()} data-site-projet-revenir>
            <Icon name="studio-undo" size={18} /> <span>Revenir à l'état d'avant</span>
          </button>
        )}
      </div>
      {retour && !retour.permis && <p className="h7-muted" id="site-projet-retour-refuse" data-site-projet-retour-refuse>{RETOUR_REFUSE}</p>}
      {etat && <p className={etat.erreur ? "h7-error" : "h7-muted"} role={etat.erreur ? "alert" : "status"}>{etat.texte}</p>}
      {fenetreIci}
      {choix && <OuvrirSite projectId={projectId} actuelle={vue} suivi={site?.id ?? null} onOuvert={ouvert} onClose={() => setChoix(false)} />}
    </div>
  );
}

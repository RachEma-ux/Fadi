import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { SelectionContexteStudio05 } from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { nombreEcran, NOMBRES } from "../../../lib/i18n";
import { lireSite, type SiteOuvert } from "../../../lib/sites/client";
import { IconeAnalyse } from "../etudes/IconeAnalyse";
import { CalculAnnule, CalculEnCours } from "./EtatCalcul";
import { DemandeCourante } from "./demande-courante";
import { MESSAGES_PERSISTANCE as P } from "./messages";
import { MESSAGES_MOBILITE as M, MOTIFS_MOBILITE } from "./messages-mobilite";
import { versionDe } from "./NomsContexte";
import { SectionPliee } from "./SectionPliee";
import { lectureSite } from "./SoleilSite";
import "./mobilite.css";

export const ROUTE_MOBILITE = "/geodata/api/studio05/mobilite";

export interface CoucheCatalogue {
  readonly id: string;
  readonly titre: string;
  readonly typeGeometrie: string;
  readonly proprietesExposees: readonly string[] | null;
  readonly version: {
    readonly periode: string | null;
    readonly synthetique: boolean;
    readonly qualification: { readonly etat: string };
    readonly source?: { readonly producteur?: string | null };
  };
}
interface PageCatalogue { readonly couches: readonly CoucheCatalogue[]; readonly suivant: number | null }
interface Source { readonly source: string; readonly producteur: string | null; readonly version: string; readonly periode: string; readonly empreinte: string | null }
export interface ResultatMobilite {
  readonly motif?: string;
  readonly valeur?: number | null;
  readonly unite?: "m" | "s";
  readonly offre?: { readonly nom: string; readonly categorie: string; readonly portee: string; readonly horaires: string | null; readonly accessibilite: string | null };
  readonly sources?: readonly Source[];
}
type Methode = "directe" | "distance-reseau" | "temps-reseau";
type Lecture = { etat: "chargement" } | { etat: "erreur" } | { etat: "revision" } | { etat: "prete"; valeur: SiteOuvert };

const PAGES_MAX = 20;
const CHAMPS_EQUIPEMENT = ["categorie", "portee_service"];
const CHAMPS_RESEAU = ["noeud_depart", "noeud_arrivee", "mode"];

/** Couche employable : qualifiée, datée, non synthétique, du bon type, avec les propriétés publiées requises. */
export function coucheEmployable(c: CoucheCatalogue, type: "point" | "ligne", champs: readonly string[]): boolean {
  return c.typeGeometrie === type && c.version.qualification.etat === "qualifiee" && !c.version.synthetique &&
    !!c.version.periode?.trim() && champs.every(k => c.proprietesExposees?.includes(k));
}

const nombre = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 1 });
/** Valeur rendue par la route : mètres, ou secondes écrites en minutes et secondes. */
export function texteValeur(valeur: number, unite: "m" | "s"): string {
  if (unite === "m") return `${nombre.format(valeur)} m`;
  const total = Math.round(valeur);
  const minutes = Math.floor(total / 60);
  return minutes ? `${minutes} min ${String(total % 60).padStart(2, "0")} s` : `${total} s`;
}

function motifErreur(e: unknown): string {
  if (e instanceof ApiError) {
    const corps = e.body as { motif?: unknown } | null | undefined;
    if (corps && typeof corps.motif === "string") return corps.motif;
    if (e.status === 404) return "introuvable";
  }
  return "indisponible";
}

/** Coordonnée saisie en degrés, virgule ou point, ou ce qui empêche de la lire. */
export function lireCoordonnee(texte: string, borne: number): number | "illisible" | "hors-globe" {
  const t = texte.trim().replace("\u2212", "-").replace(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(t)) return "illisible";
  return Math.abs(Number(t)) <= borne ? Number(t) : "hors-globe";
}
const coordonnee = (degres: number) => nombreEcran(degres.toLocaleString(NOMBRES, { maximumFractionDigits: 8 }));

/** Familles 07 (trajet vers un équipement) et 08 (offre de services) : lectures GeoData par le client API partagé. */
export function MobiliteServices({ selectionContexte, offreSeule }: { selectionContexte: SelectionContexteStudio05 | null; offreSeule: boolean }) {
  const [catalogue, definirCatalogue] = useState<readonly CoucheCatalogue[] | null>(null);
  const [erreur, definirErreur] = useState(false);
  const [methode, definirMethode] = useState<Methode>("directe");
  const [mode, definirMode] = useState("marche");
  const [resultat, definirResultat] = useState<ResultatMobilite | null>(null);
  const [attente, definirAttente] = useState(false);
  const [annule, definirAnnule] = useState(false);
  /** Longitude ou latitude illisible, ou hors du globe : dit sous le champ en cause, rien n'est envoyé. */
  const [refus, definirRefus] = useState<{ readonly lon?: string; readonly lat?: string }>({});
  const idRefus = useId();
  const invalide = (champ: "lon" | "lat") => refus[champ] ? { "aria-invalid": true, "aria-describedby": idRefus + champ } : {};
  // Hors du libellé : le motif décrit le champ, il n'entre pas dans son nom et ne se lit pas deux fois.
  const motifRefus = (champ: "lon" | "lat") => refus[champ] && <span role="alert" id={idRefus + champ}>{refus[champ]}</span>;
  const course = useRef(new DemandeCourante());
  const site = selectionContexte?.site ?? null;
  const [lecture, definirLecture] = useState<Lecture>({ etat: "chargement" });

  useEffect(() => {
    const controleur = new AbortController();
    void (async () => {
      const couches: CoucheCatalogue[] = [];
      let debut: number | null = 0;
      for (let page = 0; debut !== null && page < PAGES_MAX; page++) {
        const lue: PageCatalogue = await apiRequest<PageCatalogue>(`/geodata/api/catalogue?debut=${debut}`, { signal: controleur.signal, cache: "no-store" });
        couches.push(...lue.couches);
        debut = lue.suivant;
      }
      if (!controleur.signal.aborted) definirCatalogue(couches);
    })().catch(() => { if (!controleur.signal.aborted) definirErreur(true); });
    return () => { controleur.abort(); course.current.oublier(); };
  }, []);

  useEffect(() => {
    if (!site || offreSeule) return;
    let courant = true;
    definirLecture({ etat: "chargement" });
    void lireSite(site.id).then(valeur => { if (courant) definirLecture(lectureSite(site, valeur)); })
      .catch(() => { if (courant) definirLecture({ etat: "erreur" }); });
    return () => { courant = false; };
  }, [site?.id, site?.revision, offreSeule]);

  const equipements = catalogue?.filter(c => coucheEmployable(c, "point", CHAMPS_EQUIPEMENT)) ?? [];
  const reseaux = catalogue?.filter(c => coucheEmployable(c, "ligne", methode === "temps-reseau" ? [...CHAMPS_RESEAU, "duree_s"] : CHAMPS_RESEAU)) ?? [];
  const reseau = !offreSeule && methode !== "directe";
  const positionSite = site && lecture.etat === "prete" ? lecture.valeur.position : null;
  const departSiteIndisponible = !offreSeule && !reseau && !!site && !positionSite;
  // Relecture (P2) : sur réseau, le nœud de départ est contrôlé par le serveur contre le site du contexte de l'étude.
  // Un trajet en transports publics demande des horaires ; le réseau seul n'en donne pas, rien n'est donc envoyé.
  const transports = reseau && mode === "transports";
  const reseauSansSite = reseau && (!site || !positionSite);

  function effacer() { course.current.oublier(); definirAttente(false); definirAnnule(false); definirResultat(null); definirRefus({}); }

  // Un autre site, une autre révision ou l'autre usage (trajet / offre) : la demande en cours est interrompue et le
  // résultat retiré, comme pour les contraintes. Une réponse tardive ne s'affiche jamais sous les nouveaux paramètres.
  useLayoutEffect(() => {
    effacer();
  }, [site?.id, site?.revision, offreSeule]);

  function annuler() {
    if (!course.current.annuler()) return;
    definirAttente(false);
    definirResultat(null);
    definirAnnule(true);
  }

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    effacer();
    const f = new FormData(e.currentTarget);
    const texte = (k: string) => String(f.get(k) ?? "").trim();
    const lon = lireCoordonnee(texte("lon"), 180), lat = lireCoordonnee(texte("lat"), 90);
    if (!offreSeule && !reseau && !positionSite && (typeof lon === "string" || typeof lat === "string")) {
      const motif = (v: number | string, bornes: string) => v === "illisible" ? M.nombreAttendu : v === "hors-globe" ? bornes : undefined;
      definirRefus({ lon: motif(lon, M.bornesLongitude), lat: motif(lat, M.bornesLatitude) });
      return;
    }
    const commun = { equipements: texte("equipements"), code: texte("code") };
    const corps = offreSeule ? { ...commun, methode: "offre" }
      : reseau ? { ...commun, methode, reseau: texte("reseau"), depart: texte("depart"), mode: texte("mode"), site: { id: site!.id, revision: Number(site!.revision) } }
      : { ...commun, methode, lon: positionSite ? positionSite.longitude : lon, lat: positionSite ? positionSite.latitude : lat };
    definirAttente(true);
    const issue = await course.current.lancer(signal => apiRequest<ResultatMobilite>(ROUTE_MOBILITE, { method: "POST", body: JSON.stringify(corps), signal }));
    // Réponse d'une demande annulée ou remplacée : ignorée, elle ne remplace jamais la demande courante.
    if (!issue.retenue) return;
    definirResultat(issue.ok ? issue.valeur : { motif: motifErreur(issue.erreur) });
    definirAttente(false);
  }

  const titre = offreSeule ? M.offre : M.trajet;
  const libelleMethode = { directe: M.distanceDirecte, "distance-reseau": M.distanceReseau, "temps-reseau": M.tempsReseau }[methode];
  const resumeSaisie = erreur ? M.sourcesIndisponibles : !catalogue ? M.chargement : !equipements.length ? M.nonEvalue
    : offreSeule ? M.couchesEquipements.replace("{0}", String(equipements.length)) : `${libelleMethode} · ${M.couchesEquipements.replace("{0}", String(equipements.length))}`;
  const resumeResultat = attente ? M.calculEnCours : annule ? P.calculAnnule : !resultat ? M.aucunResultat : resultat.motif ? M.nonEvalue
    : offreSeule ? (resultat.offre?.nom ?? M.nonEvalue)
    : typeof resultat.valeur === "number" && resultat.unite ? texteValeur(resultat.valeur, resultat.unite) : M.nonEvalue;
  return (
    <article className="as-mobilite" aria-label={titre}>
      <h3>{titre}</h3>
      <div className="as-sections-pliees">
      <SectionPliee titre={M.saisie} resume={resumeSaisie}>
      {erreur && <p role="alert">{M.sourcesIndisponibles}</p>}
      {!erreur && !catalogue && <p role="status">{M.chargement}</p>}
      {catalogue && !equipements.length && <p role="status">{M.aucunEquipement}</p>}
      {catalogue && equipements.length > 0 && (
        <form onSubmit={envoyer} onChange={effacer}>
          <fieldset className="as-mobilite-saisie" disabled={attente}>
            <label>{M.coucheEquipements}
              <select required name="equipements">{equipements.map(c => (
                <option key={c.id} value={c.id} translate="no">{c.titre} · {c.version.periode}</option>
              ))}</select>
            </label>
            <label>{M.code}<input required name="code" maxLength={200} translate="no" /></label>
            {!offreSeule && (
              <label>{M.methode}
                <select value={methode} onChange={e => definirMethode(e.target.value as Methode)}>
                  <option value="directe">{M.distanceDirecte}</option>
                  <option value="distance-reseau">{M.distanceReseau}</option>
                  <option value="temps-reseau">{M.tempsReseau}</option>
                </select>
              </label>
            )}
            {reseau && (
              <>
                <label>{M.reseau}
                  <select required name="reseau" defaultValue="">
                    <option value="">{M.choisirReseau}</option>
                    {reseaux.map(c => <option key={c.id} value={c.id} translate="no">{c.titre} · {c.version.periode}</option>)}
                  </select>
                </label>
                <label>{M.depart}<input required name="depart" maxLength={200} translate="no" /></label>
                <label>{M.mode}
                  <select name="mode" value={mode} onChange={e => definirMode(e.target.value)}>
                    <option value="marche">{M.modeMarche}</option>
                    <option value="pmr">{M.modePmr}</option>
                    <option value="velo">{M.modeVelo}</option>
                    <option value="transports">{M.modeTransports}</option>
                    <option value="voiture">{M.modeVoiture}</option>
                  </select>
                </label>
              </>
            )}
          </fieldset>
          {reseau && !reseaux.length && <p role="status">{M.aucunReseau}</p>}
          {!offreSeule && site && lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
          {!offreSeule && site && lecture.etat === "revision" && <p role="alert">{M.revisionModifiee}</p>}
          {!offreSeule && site && lecture.etat === "erreur" && <p role="alert">{M.siteIndisponible}</p>}
          {!offreSeule && site && lecture.etat === "prete" && !positionSite && <p role="status">{M.positionNonEvaluee}</p>}
          {transports && <p role="status">{M.transportsNonEvalues}</p>}
          {reseau && !site && <p role="status">{M.reseauSansSite}</p>}
          {!offreSeule && !reseau && positionSite && site && lecture.etat === "prete" && (
            <p>
              <strong>{M.departSite}</strong>{" "}
              <span translate="no">{lecture.valeur.fiche.nom}</span>, <span>{versionDe(site.revision)}</span>{" "}·{" "}
              <span translate="no">{coordonnee(positionSite.latitude)} ; {coordonnee(positionSite.longitude)}</span>{" "}·{" "}
              <span translate="no">{positionSite.source}</span>
              {positionSite.hypothese && <> · {M.hypothese}</>}
            </p>
          )}
          {!offreSeule && !reseau && !site && (
            <fieldset className="as-mobilite-saisie">
              <legend>{M.pointAcces}</legend>
              <div>
                <label>{M.longitude}<input name="lon" required inputMode="decimal" autoComplete="off" {...invalide("lon")} /></label>
                {motifRefus("lon")}
              </div>
              <div>
                <label>{M.latitude}<input name="lat" required inputMode="decimal" autoComplete="off" {...invalide("lat")} /></label>
                {motifRefus("lat")}
              </div>
            </fieldset>
          )}
          <button disabled={attente || (reseau && !reseaux.length) || departSiteIndisponible || reseauSansSite || transports}><IconeAnalyse nom={offreSeule ? "list-details" : "route"} taille={18} />{offreSeule ? M.consulter : M.calculer}</button>
        </form>
      )}
      </SectionPliee>
      <SectionPliee titre={M.resultat} resume={resumeResultat}>
      <div aria-live="polite">
        {resultat && (
          <section aria-label={M.resultat}>
            <dl className="as-mobilite-resultat">
              {!offreSeule && (
                <div><dt>{M.resultat}</dt><dd>{resultat.motif
                  ? <>{M.nonEvalue} : <span>{MOTIFS_MOBILITE[resultat.motif] ?? MOTIFS_MOBILITE["indisponible"]}</span></>
                  : typeof resultat.valeur === "number" && resultat.unite
                    ? <output>{texteValeur(resultat.valeur, resultat.unite)}</output>
                    : <>{M.nonEvalue} : <span>{MOTIFS_MOBILITE["reponse-illisible"]}</span></>}</dd></div>
              )}
              {offreSeule && resultat.motif && <div><dt>{M.offre}</dt><dd>{M.nonEvalue} : <span>{MOTIFS_MOBILITE[resultat.motif] ?? MOTIFS_MOBILITE["indisponible"]}</span></dd></div>}
              {resultat.offre && ([[M.equipement, resultat.offre.nom], [M.categorie, resultat.offre.categorie], [M.portee, resultat.offre.portee],
                [M.horaires, resultat.offre.horaires], [M.accessibilite, resultat.offre.accessibilite]] as const).map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v?.trim() ? <span translate="no">{v}</span> : M.nonDocumente}</dd></div>
              ))}
              {resultat.offre && <div><dt>{M.capacite}</dt><dd>{M.capaciteNonEvaluee}</dd></div>}
            </dl>
            {!!resultat.sources?.length && (
              <>
                <h4>{M.sources}</h4>
                <ul>{resultat.sources.map(s => (
                  <li key={s.version} translate="no">{s.source} · {s.producteur ?? M.nonDocumente} · {s.periode} · {s.version}{s.empreinte ? <> · <code>{s.empreinte}</code></> : null}</li>
                ))}</ul>
              </>
            )}
          </section>
        )}
        {attente && <CalculEnCours texte={M.calculEnCours} annuler={annuler} />}
        {annule && <CalculAnnule />}
        {!resultat && !attente && !annule && <p role="status">{M.aucunResultat}</p>}
      </div>
      </SectionPliee>
      {!offreSeule && (
        <SectionPliee titre={M.isochrones} resume={M.nonEvalue}>
          <dl className="as-mobilite-resultat"><div><dt>{M.isochrones}</dt><dd>{M.isochronesNonEvaluees}</dd></div></dl>
        </SectionPliee>
      )}
      </div>
    </article>
  );
}

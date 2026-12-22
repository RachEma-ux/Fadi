import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {
  ajouterCarteRecit, estCarteCitable, type EntreeRecit, type MotifRefusRecit, type RevisionEtude,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { CalculAnnule } from "./CalculAnnule";
import { DemandeCourante } from "./demande-courante";
import { MESSAGES_PERSISTANCE as P } from "./messages";
import { MESSAGES_RATIOS as M } from "./messages-ratios";
import { MESSAGES_RECIT as R, remplir } from "./messages-recit";
import { IconeRecit } from "./IconeRecit";
import { saisieCarteRecit } from "./RecitEtude";
import { vueCouranteRecit, type MesureRecit } from "./recit-raccord";
import { MESSAGES_TERRAIN as T } from "./messages-terrain";
import type { CoucheSource, ReferencesEtude } from "./references-etude";

type Couche = CoucheSource & { typeGeometrie: string };
type PageCouches = { couches: Couche[]; suivant: number | null };
type ZoneRetenue = SelectionContexteStudio05["zones"][number];

interface Choix {
  zoneId: string;
  revisionZone: number;
  coucheId: string;
  versionId: string;
  empreinte: string;
}

const motifsIndisponibles = {
  geometries: M.geometriesRefusees,
  denominateur: M.surfaceIndisponible,
  incoherence: M.surfaceIncoherente,
} as const;

interface Mesure {
  resultat:
    | { etat: "mesure"; numerateurM2: number; denominateurM2: number; nonClasseM2: number; pourcentage: number }
    | { etat: "indisponible"; motif: keyof typeof motifsIndisponibles; refuses?: number };
  definition: { id: string; version: number; repere: string; methode: string; arrondiAffichage: number; toleranceM2: number };
  provenance: Choix & { sourceId: string; periode: string | null; attribution: string | null };
}

type EtatCatalogue = { cle: string } & (
  { etat: "chargement" } | { etat: "erreur" } | { etat: "pret"; couches: Couche[] }
);

type EtatCalcul = { cle: string } & (
  { etat: "chargement" } | { etat: "annule" } | { etat: "erreur"; message: string } | { etat: "pret"; mesure: Mesure }
);

const roles = {
  "zone-etude": T.zoneEtude,
  contexte: T.contexte,
  comparaison: T.comparaison,
} as const;

const cleSource = (source: RevisionEtude) => JSON.stringify([source.id, source.revision]);
const cleZone = ({ role, zone }: ZoneRetenue) => JSON.stringify([role, zone.id, zone.revision]);

async function lireCouches(source: RevisionEtude, signal: AbortSignal): Promise<Couche[]> {
  const couches = new Map<string, Couche>();
  let debut = 0;
  for (;;) {
    const params = new URLSearchParams({ version: source.id });
    if (debut > 0) params.set("debut", String(debut));
    const page = await apiRequest<PageCouches>("/geodata/api/catalogue?" + params, { cache: "no-store", signal });
    if (signal.aborted) return [];
    for (const couche of page.couches) {
      if (typeof couche.id === "string" && couche.id && typeof couche.titre === "string" &&
          couche.typeGeometrie === "polygone" && couche.version?.id === source.id &&
          couche.version.empreinte === source.revision && couche.version.etat === "publiee" &&
          couche.version.qualification?.etat === "qualifiee") {
        couches.set(couche.id, couche);
      }
    }
    if (page.suivant === null) return [...couches.values()];
    if (!Number.isSafeInteger(page.suivant) || page.suivant <= debut) throw new Error(M.catalogueIndisponible);
    debut = page.suivant;
  }
}

function lireMesure(mesure: Mesure, choix: Choix): Mesure {
  const p = mesure?.provenance;
  if (!p || p.zoneId !== choix.zoneId || p.revisionZone !== choix.revisionZone ||
      p.coucheId !== choix.coucheId || p.versionId !== choix.versionId || p.empreinte !== choix.empreinte) {
    throw new Error(M.calculImpossible);
  }
  const definition = mesure.definition;
  if (!definition || typeof definition.id !== "string" || !Number.isSafeInteger(definition.version) ||
      typeof definition.repere !== "string" || typeof definition.methode !== "string" ||
      !Number.isInteger(definition.arrondiAffichage) || definition.arrondiAffichage < 0 || definition.arrondiAffichage > 20 ||
      !Number.isFinite(definition.toleranceM2) || definition.toleranceM2 < 0 ||
      typeof p.sourceId !== "string" ||
      (p.periode !== null && typeof p.periode !== "string") ||
      (p.attribution !== null && typeof p.attribution !== "string")) {
    throw new Error(M.calculImpossible);
  }
  const resultat = mesure.resultat;
  if (resultat?.etat === "indisponible") {
    if (!Object.hasOwn(motifsIndisponibles, resultat.motif)) throw new Error(M.calculImpossible);
  } else if (resultat?.etat !== "mesure" ||
      ![resultat.numerateurM2, resultat.denominateurM2, resultat.nonClasseM2, resultat.pourcentage].every(Number.isFinite) ||
      resultat.denominateurM2 <= 0 || resultat.numerateurM2 < 0 || resultat.nonClasseM2 < 0 ||
      resultat.pourcentage < 0 || resultat.pourcentage > 100) {
    throw new Error(M.calculImpossible);
  }
  return mesure;
}

/** Étude enregistrée à laquelle rattacher une mesure (ASP-L15d). */
export interface EtudeEnregistree { id: string; revision: number }

type EtatEnregistrement = { cle: string } & (
  { etat: "envoi" } | { etat: "erreur"; message: string } | { etat: "ok"; mesure: MesureRecit }
);

/**
 * Conservation de la mesure dans l'étude, fournie par Analyser (recit-raccord) : ce panneau ne parle qu'à GeoData.
 * Le serveur recalcule la mesure ; aucune valeur affichée ici n'est envoyée.
 */
export type EnregistrerMesure = (etude: EtudeEnregistree, entrees: {
  zone: { id: string; revision: number }; couche: { id: string; version: string; empreinte: string };
}, signal: AbortSignal) => Promise<MesureRecit>;

function erreurCalcul(erreur: unknown) {
  if (erreur instanceof ApiError) {
    if (erreur.status === 409) return M.perimetreModifie;
    if (erreur.status === 403) return M.calculRefuse;
    if (erreur.status === 404 || erreur.status === 422) return P.referenceIndisponible;
  }
  return M.calculImpossible;
}

function ResultatRatio({ mesure }: { mesure: Mesure }) {
  const { definition, provenance, resultat } = mesure;
  const langue = typeof document === "undefined" ? "fr" : document.documentElement.lang || "fr";
  const format = new Intl.NumberFormat(langue, { maximumFractionDigits: definition.arrondiAffichage });
  return (
    <div aria-live="polite">
      {resultat.etat === "mesure" ? (
        <dl>
          <dt>{M.partPerimetre}</dt><dd>{format.format(resultat.pourcentage)} %</dd>
          <dt>{M.empriseUnion}</dt><dd>{format.format(resultat.numerateurM2)} m<sup>2</sup></dd>
          <dt>{M.surfacePerimetre}</dt><dd>{format.format(resultat.denominateurM2)} m<sup>2</sup></dd>
          <dt>{M.surfaceNonClassee}</dt><dd>{format.format(resultat.nonClasseM2)} m<sup>2</sup></dd>
        </dl>
      ) : (
        <p>
          {T.nonEvalue}{". "}{motifsIndisponibles[resultat.motif]}
          {resultat.motif === "geometries" && Number.isSafeInteger(resultat.refuses) && <> ({resultat.refuses})</>}
        </p>
      )}
      <details>
        <summary>{M.origine}</summary>
        <dl>
          <dt>{M.definitionRepere}</dt><dd translate="no">{definition.id} / {definition.version} / {definition.repere}</dd>
          <dt>{M.methodeCalcul}</dt><dd translate="no">{definition.methode}</dd>
          <dt>{M.toleranceReference}</dt><dd><code>{definition.toleranceM2}</code> m<sup>2</sup></dd>
          <dt>{M.perimetreRevision}</dt><dd translate="no">{provenance.zoneId} / {provenance.revisionZone}</dd>
          <dt>{M.sourceCoucheVersion}</dt><dd translate="no">{provenance.sourceId} / {provenance.coucheId} / {provenance.versionId}</dd>
          <dt>{M.empreinte}</dt><dd translate="no">{provenance.empreinte}</dd>
          <dt>{M.periode}</dt><dd>{provenance.periode ? <span translate="no">{provenance.periode}</span> : T.nonRenseignee}</dd>
          <dt>{M.attribution}</dt><dd>{provenance.attribution ? <span translate="no">{provenance.attribution}</span> : T.nonRenseignee}</dd>
        </dl>
      </details>
    </div>
  );
}

export default function RatiosSpatiaux({
  selectionContexte, contexteIndisponible, liaisons, etude = null, mode = "", vue = "", recit = [], modifierRecit, surMesure, enregistrerMesure,
}: {
  selectionContexte: SelectionContexteStudio05 | null;
  contexteIndisponible: boolean;
  liaisons: ReferencesEtude;
  /** Étude enregistrée : sans elle, la mesure ne peut pas être conservée. */
  etude?: EtudeEnregistree | null;
  mode?: string;
  vue?: string;
  recit?: readonly EntreeRecit[];
  modifierRecit?(recit: EntreeRecit[]): void;
  enregistrerMesure?: EnregistrerMesure;
  /** Dernière mesure enregistrée, ou null quand le calcul affiché change. */
  surMesure?(mesure: MesureRecit | null): void;
}) {
  const [selectionZone, choisirZone] = useState("");
  const [selectionSource, choisirSource] = useState("");
  const [selectionCouche, choisirCouche] = useState("");
  const [catalogue, definirCatalogue] = useState<EtatCatalogue | null>(null);
  const [essaiCatalogue, relireCatalogue] = useState(0);
  const [calcul, definirCalcul] = useState<EtatCalcul | null>(null);
  const course = useRef(new DemandeCourante());
  const [enregistrement, definirEnregistrement] = useState<EtatEnregistrement | null>(null);
  const [refusRecit, signalerRefus] = useState<MotifRefusRecit>();
  const requeteEnregistrement = useRef<AbortController | null>(null);
  const rappelMesure = useRef(surMesure);
  rappelMesure.current = surMesure;

  const zones = contexteIndisponible ? [] : selectionContexte?.zones ?? [];
  const zone = zones.find(item => cleZone(item) === selectionZone)?.zone;
  const revisionZone = zone ? Number(zone.revision) : NaN;
  const source = liaisons.sources.find(item => cleSource(item) === selectionSource);
  const versionId = source?.id;
  const empreinte = source?.revision;
  const catalogueCourant = source && catalogue?.cle === selectionSource ? catalogue : null;
  const couches = catalogueCourant?.etat === "pret" ? catalogueCourant.couches : [];
  const couche = couches.find(item => item.id === selectionCouche);
  const choix: Choix | null = zone && Number.isSafeInteger(revisionZone) && revisionZone > 0 &&
    String(revisionZone) === zone.revision && source && couche
    ? { zoneId: zone.id, revisionZone, coucheId: couche.id, versionId: source.id, empreinte: source.revision }
    : null;
  const identiteCalcul = choix ? JSON.stringify(choix) : null;
  const calculCourant = calcul?.cle === identiteCalcul ? calcul : null;
  const identiteEnregistrement = identiteCalcul && etude ? JSON.stringify([identiteCalcul, etude.id, etude.revision]) : null;
  const enregistrementCourant = enregistrement?.cle === identiteEnregistrement ? enregistrement : null;
  const mesureEnregistree = enregistrementCourant?.etat === "ok" ? enregistrementCourant.mesure : null;
  const dansRecit = !!mesureEnregistree && recit.some(e => estCarteCitable(e) && e.reference.genre === "resultat" &&
    e.reference.resultat.id === mesureEnregistree.resultat.id);

  useEffect(() => {
    if (!versionId || !empreinte) return;
    const controleur = new AbortController();
    const couple = { id: versionId, revision: empreinte };
    const cle = cleSource(couple);
    definirCatalogue({ cle, etat: "chargement" });
    void lireCouches(couple, controleur.signal).then(couches => {
      if (!controleur.signal.aborted) definirCatalogue({ cle, etat: "pret", couches });
    }).catch(() => {
      if (!controleur.signal.aborted) definirCatalogue({ cle, etat: "erreur" });
    });
    return () => controleur.abort();
  }, [versionId, empreinte, essaiCatalogue]);

  useLayoutEffect(() => {
    definirCalcul(null);
    return () => course.current.oublier();
  }, [identiteCalcul]);

  // Un autre calcul, ou une autre révision de l'étude : la mesure enregistrée n'est plus la vue courante.
  useLayoutEffect(() => {
    definirEnregistrement(null);
    signalerRefus(undefined);
    rappelMesure.current?.(null);
    return () => {
      requeteEnregistrement.current?.abort();
      requeteEnregistrement.current = null;
    };
  }, [identiteEnregistrement]);

  async function enregistrer() {
    if (!choix || !etude || !enregistrerMesure || !identiteEnregistrement || requeteEnregistrement.current) return;
    const controleur = new AbortController();
    requeteEnregistrement.current = controleur;
    definirEnregistrement({ cle: identiteEnregistrement, etat: "envoi" });
    try {
      const mesure = await enregistrerMesure(etude, {
        zone: { id: choix.zoneId, revision: choix.revisionZone },
        couche: { id: choix.coucheId, version: choix.versionId, empreinte: choix.empreinte },
      }, controleur.signal);
      if (requeteEnregistrement.current !== controleur || controleur.signal.aborted) return;
      definirEnregistrement({ cle: identiteEnregistrement, etat: "ok", mesure });
      rappelMesure.current?.(mesure);
    } catch (erreur) {
      if (requeteEnregistrement.current === controleur && !controleur.signal.aborted) {
        definirEnregistrement({ cle: identiteEnregistrement, etat: "erreur", message: erreurCalcul(erreur) });
      }
    } finally {
      if (requeteEnregistrement.current === controleur) requeteEnregistrement.current = null;
    }
  }

  function ajouterAuRecit() {
    if (!mesureEnregistree || !modifierRecit) return;
    const op = ajouterCarteRecit(recit, saisieCarteRecit(vueCouranteRecit(null, false, mode, vue, mesureEnregistree)));
    if (op.ok) { signalerRefus(undefined); modifierRecit(op.recit); } else signalerRefus(op.motif);
  }

  async function calculer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choix || !identiteCalcul || course.current.enCours) return;
    definirCalcul({ cle: identiteCalcul, etat: "chargement" });
    const issue = await course.current.lancer(async signal => lireMesure(await apiRequest<Mesure>("/geodata/api/ratios-spatiaux", {
      method: "POST", body: JSON.stringify(choix), cache: "no-store", signal,
    }), choix));
    // Réponse d'une demande annulée ou remplacée : ignorée, elle ne remplace jamais la demande courante.
    if (!issue.retenue) return;
    definirCalcul(issue.ok
      ? { cle: identiteCalcul, etat: "pret", mesure: issue.valeur }
      : { cle: identiteCalcul, etat: "erreur", message: erreurCalcul(issue.erreur) });
  }

  function annulerCalcul() {
    if (identiteCalcul && course.current.annuler()) definirCalcul({ cle: identiteCalcul, etat: "annule" });
  }

  return (
    <article>
      <h3>{M.titre}</h3>
      <p>{M.regle}</p>
      {contexteIndisponible ? <p role="status">{P.referenceIndisponible}</p>
        : zones.length === 0 && <p>{M.aucunPerimetre}</p>}
      {liaisons.sources.length === 0 && <p>{M.aucuneSource}</p>}
      <form onSubmit={calculer}>
        <label>{M.perimetre}
          <select aria-label={M.perimetre} value={zone ? selectionZone : ""} onChange={event => choisirZone(event.target.value)}>
            <option value="">{T.choisirZone}</option>
            {zones.map(item => <option key={cleZone(item)} value={cleZone(item)}>{roles[item.role]}</option>)}
          </select>
        </label>
        {zone && <p><code translate="no">{zone.id} / {zone.revision}</code></p>}
        <label>{M.sourceRetenue}
          <select aria-label={M.sourceRetenue} value={source ? selectionSource : ""} onChange={event => {
            choisirSource(event.target.value);
            choisirCouche("");
            definirCatalogue(null);
          }}>
            <option value="">{M.choisirSource}</option>
            {liaisons.sources.map(item => {
              const declaration = liaisons.references.find(ref => ref.id === item.id && ref.empreinte === item.revision);
              return <option key={cleSource(item)} value={cleSource(item)} translate="no">
                {declaration ? declaration.titre + " / " + item.id : item.id}
              </option>;
            })}
          </select>
        </label>
        <label>{M.coucheQualifiee}
          <select aria-label={M.coucheQualifiee} value={couche?.id ?? ""} disabled={couches.length === 0} onChange={event => choisirCouche(event.target.value)}>
            <option value="">{M.choisirCouche}</option>
            {couches.map(item => <option key={item.id} value={item.id} translate="no">{item.titre} / {item.id}</option>)}
          </select>
        </label>
        {source && (!catalogueCourant || catalogueCourant.etat === "chargement") && <p role="status">{T.chargement}</p>}
        {catalogueCourant?.etat === "erreur" && (
          <p><span role="alert">{M.catalogueIndisponible}</span>{" "}
            <button type="button" onClick={() => relireCatalogue(n => n + 1)}>{P.reessayer}</button>
          </p>
        )}
        {catalogueCourant?.etat === "pret" && catalogueCourant.couches.length === 0 && <p>{M.aucuneCouche}</p>}
        <button type="submit" disabled={!choix || calculCourant?.etat === "chargement"}>{M.calculer}</button>
      </form>
      {calculCourant?.etat === "chargement" && (
        <p role="status"><span>{M.calculEnCours}</span>{" "}
          <button type="button" onClick={annulerCalcul}>{P.annulerCalcul}</button>
        </p>
      )}
      {calculCourant?.etat === "annule" && <CalculAnnule />}
      {calculCourant?.etat === "erreur" && <p role="alert">{calculCourant.message}</p>}
      {calculCourant?.etat === "pret" && <ResultatRatio mesure={calculCourant.mesure} />}
      {calculCourant?.etat === "pret" && calculCourant.mesure.resultat.etat === "mesure" && enregistrerMesure && (
        <div className="as-ratio-enregistrement">
          {mesureEnregistree ? <>
            <p role="status" className="as-ratio-enregistree">
              <IconeRecit nom="circle-check" /> <strong>{M.enregistree}</strong>{" "}
              <span>{remplir(M.enregistreeTexte, mesureEnregistree.resultat.revision, etude?.revision ?? "")}</span>
            </p>
            {dansRecit ? <p>{M.dansRecit}</p> : modifierRecit && (
              <button type="button" onClick={ajouterAuRecit}><IconeRecit nom="plus" /> {M.ajouterRecit}</button>
            )}
            {refusRecit && !dansRecit && <p role="status">{R.refus[refusRecit]}</p>}
          </> : <>
            <button type="button" className="as-primary" disabled={!etude || enregistrementCourant?.etat === "envoi"}
              aria-describedby="as-ratio-enregistrer-aide" onClick={() => void enregistrer()}>
              <IconeRecit nom="device-floppy" /> {M.enregistrer}
            </button>
            <p id="as-ratio-enregistrer-aide">{etude ? remplir(M.enregistrerAide, etude.revision) : M.nonEnregistree}</p>
            {enregistrementCourant?.etat === "envoi" && <p role="status">{M.enregistrementEnCours}</p>}
            {enregistrementCourant?.etat === "erreur" && <p role="alert">{enregistrementCourant.message}</p>}
          </>}
        </div>
      )}
    </article>
  );
}

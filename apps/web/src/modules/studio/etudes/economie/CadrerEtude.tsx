import { useCallback, useEffect, useRef, useState } from "react";
import {
  controlerDiagnostic, controlerSensibilites, diagnosticVide, lireEtudeEconomique, type DiagnosticTerritorial, type EtudeEconomique, type ScenarioEconomique,
  type Sensibilite,
} from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../../lib/api";
import { LANGUE } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import {
  conventionsNonDeclarees, documentDeSaisie, nouvelleSaisieCadre, saisieDeDocument, type SaisieCadre,
} from "./cadre-etude";
import { appliquerRefus, lireSourcesVues, sourcesDuDocument, type SourceVue } from "./donnees-etude";
import { postesLiesMetre, sourcesOrphelines } from "./estimation";
import { MESSAGES_CADRE as M, MESSAGES_COMPARER as MK, MESSAGES_DIAGNOSTIC as MG, MESSAGES_DONNEES as MD, MESSAGES_ESTIMATION as ME, MESSAGES_POSTES as MP } from "./messages";

export const API_ETUDES_ECONOMIQUES = "/studio06/api/etudes";
const gabarit = (motif: string, valeur: string | number) => motif.replace("{0}", String(valeur));

/** Date et heure en heure suisse, au format de la langue de l'interface. */
export function dateEnregistrement(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parties = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", {
    timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((p) => [p.type, p.value]));
  const jour = `${parties.day}.${parties.month}.${parties.year}`;
  return LANGUE === "en" ? `${jour} ${parties.hour}:${parties.minute}` : `${jour} à ${parties.hour} h ${parties.minute}`;
}

interface EntreeListe { id: string; revision: number; question: string | null; enregistre_le: string }
interface RevisionListe { revision: number; enregistre_le: string }
export interface EtudeOuverte { id: string; revision: number; revisions: RevisionListe[] }

type Liste = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; etudes: EntreeListe[] };
type Avis = { ton: "info" | "erreur"; texte: string } | null;

function ChampFixe({ libelle, valeur }: { libelle: string; valeur: string }) {
  return <div className="studio-economie-champ"><span>{libelle}</span><span className="studio-economie-fixe">{valeur}</span></div>;
}

export function FormulaireCadre({ saisie, modifier }: { saisie: SaisieCadre; modifier: (s: SaisieCadre) => void }) {
  const champ = <K extends keyof SaisieCadre>(cle: K) => (valeur: SaisieCadre[K]) => modifier({ ...saisie, [cle]: valeur });
  const manquantes = conventionsNonDeclarees(saisie, LANGUE);
  return (
    <>
      <fieldset className="studio-economie-bloc" data-studio-cadre-etude>
        <legend>{M.etude}</legend>
        <div className="studio-economie-champs">
          <label className="studio-economie-large"><span>{M.question}</span>
            <textarea value={saisie.question} maxLength={2000} onChange={(e) => champ("question")(e.target.value)} data-studio-cadre-question />
          </label>
          <ChampFixe libelle={M.responsable} valeur={M.vous} />
          <ChampFixe libelle={M.rattachement} valeur={M.autonome} />
          <label><span>{M.perimetre}</span>
            <input value={saisie.perimetre} maxLength={2000} onChange={(e) => champ("perimetre")(e.target.value)} data-studio-cadre-perimetre />
          </label>
          <label><span>{M.usage}</span>
            <input value={saisie.usage} maxLength={2000} onChange={(e) => champ("usage")(e.target.value)} data-studio-cadre-usage />
          </label>
        </div>
      </fieldset>
      <fieldset className="studio-economie-bloc" data-studio-cadre-conventions>
        <legend>{M.conventions}</legend>
        <div className="studio-economie-champs">
          <label><span>{M.devise}</span>
            <input value={saisie.devise} maxLength={3} autoCapitalize="characters" spellCheck={false}
              onChange={(e) => champ("devise")(e.target.value)} data-studio-cadre-devise />
          </label>
          <label><span>{M.date}</span>
            <input inputMode="numeric" placeholder={M.formatDate} value={saisie.dateReference} maxLength={10}
              onChange={(e) => champ("dateReference")(e.target.value)} data-studio-cadre-date />
          </label>
          <label><span>{M.taxes}</span>
            <select aria-label={M.taxes} value={saisie.taxes} onChange={(e) => champ("taxes")(e.target.value as SaisieCadre["taxes"])} data-studio-cadre-taxes>
              <option value="">{M.nonDeclare}</option>
              <option value="hors-taxes">{M.horsTaxes}</option>
              <option value="toutes-taxes-comprises">{M.ttc}</option>
            </select>
          </label>
          <label><span>{M.montants}</span>
            <select aria-label={M.montants} value={saisie.montants} onChange={(e) => champ("montants")(e.target.value as SaisieCadre["montants"])} data-studio-cadre-montants>
              <option value="">{M.nonDeclare}</option>
              <option value="courants">{M.courants}</option>
              <option value="date-reference">{M.aDate}</option>
            </select>
          </label>
          <label><span>{M.surfaces}</span>
            <input value={saisie.definitionSurface} maxLength={2000} onChange={(e) => champ("definitionSurface")(e.target.value)} data-studio-cadre-surfaces />
          </label>
          <label><span>{M.pas}</span>
            <select aria-label={M.pas} value={saisie.pas} onChange={(e) => champ("pas")(e.target.value as SaisieCadre["pas"])} data-studio-cadre-pas>
              <option value="">{M.nonDeclare}</option>
              <option value="mois">{M.mois}</option>
              <option value="annee">{M.annee}</option>
            </select>
          </label>
          <label><span>{M.horizon}</span>
            <input inputMode="numeric" value={saisie.horizon} onChange={(e) => champ("horizon")(e.target.value)} data-studio-cadre-horizon />
          </label>
        </div>
        <p className="studio-economie-avis" role="status" data-etat={manquantes.length ? "manquantes" : "completes"} data-studio-cadre-avis>
          {manquantes.length === 0 ? M.aucuneManquante : (
            <>
              <span>{M.avisManquantes}</span>{" "}
              {manquantes.map((m, i) => <span key={m}>{i > 0 ? ", " : ""}<span>{m}</span></span>)}
              <span>.</span>{" "}<span>{M.avisSuite}</span>
            </>
          )}
        </p>
      </fieldset>
    </>
  );
}

function lireOuverte(brut: unknown): { ouverte: EtudeOuverte; etude: EtudeEconomique; sources: SourceVue[] } {
  const b = brut as { id?: unknown; tete?: unknown; etude?: unknown; revisions?: unknown; sources?: unknown };
  const lu = lireEtudeEconomique(b?.etude);
  if (!lu.ok || typeof b.id !== "string" || typeof b.tete !== "number" || !Array.isArray(b.revisions)) throw new Error(M.ouvertureImpossible);
  // Les sources lues sont celles du document, complétées par l'état relu par le serveur à l'ouverture.
  const lues = new Map(lireSourcesVues(b.sources).map((s) => [s.id, s]));
  const sources = lu.etude.sources.map((s): SourceVue => lues.get(s.id) ?? {
    id: s.id, revision: s.revision, titre: s.titre ?? null, fournisseur: null, version: null, periode: null, licence: null,
    attribution: null, droits: null, disponible: false, motif: "introuvable", usage: null,
  });
  return { ouverte: { id: b.id, revision: b.tete, revisions: b.revisions as RevisionListe[] }, etude: lu.etude, sources };
}

/**
 * Onglet Cadrer et enregistrement. La liste est lue à l'ouverture de la page, sans autre requête :
 * aucun projet n'est lu ni créé. Chaque enregistrement crée une révision immuable côté serveur.
 */
export function useEtudeEconomique() {
  const [saisie, setSaisie] = useState<SaisieCadre>(nouvelleSaisieCadre);
  const [sources, setSources] = useState<SourceVue[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioEconomique[]>([]);
  /** ECO-L04c : scénarios tels qu'enregistrés, pour dire ce qui a changé depuis la révision lue. */
  const [enregistres, setEnregistres] = useState<ScenarioEconomique[]>([]);
  const [sensibilites, setSensibilites] = useState<Sensibilite[]>([]);
  const [diagnostic, setDiagnostic] = useState<DiagnosticTerritorial>(diagnosticVide);
  const [ouverte, setOuverte] = useState<EtudeOuverte | null>(null);
  const [liste, setListe] = useState<Liste>({ etat: "chargement" });
  const [avis, setAvis] = useState<Avis>(null);
  const [occupe, setOccupe] = useState(false);
  const controleur = useRef<AbortController | null>(null);

  const charger = useCallback(async () => {
    try {
      const r = await apiRequest<{ etudes: EntreeListe[] }>(API_ETUDES_ECONOMIQUES, { cache: "no-store" });
      setListe({ etat: "prete", etudes: Array.isArray(r?.etudes) ? r.etudes : [] });
    } catch {
      setListe({ etat: "erreur" });
    }
  }, []);
  useEffect(() => { void charger(); return () => controleur.current?.abort(); }, [charger]);

  const ouvrir = useCallback(async (id: string) => {
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    try {
      const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(id)}`, { cache: "no-store", signal: c.signal }));
      if (c.signal.aborted) return;
      setSaisie(saisieDeDocument(etude, LANGUE));
      setSources(lues);
      setScenarios(etude.scenarios);
      setEnregistres(etude.scenarios);
      setSensibilites(etude.sensibilites ?? []);
      setDiagnostic(etude.diagnostic ?? diagnosticVide());
      setOuverte(o);
      setAvis(null);
    } catch {
      if (!c.signal.aborted) setAvis({ ton: "erreur", texte: M.ouvertureImpossible });
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, []);

  const nouvelle = useCallback(() => {
    controleur.current?.abort();
    setSaisie(nouvelleSaisieCadre());
    setSources([]);
    setScenarios([]);
    setEnregistres([]);
    setSensibilites([]);
    setDiagnostic(diagnosticVide());
    setOuverte(null);
    setAvis(null);
    setOccupe(false);
  }, []);

  const enregistrer = useCallback(async () => {
    const doc = documentDeSaisie(saisie, LANGUE, sourcesDuDocument(sources), scenarios, sensibilites, diagnostic);
    if (!doc.ok) { setAvis({ ton: "erreur", texte: doc.motif }); return; }
    if (sourcesOrphelines(doc.etude).length > 0) { setAvis({ ton: "erreur", texte: ME.sourceRetiree }); return; }
    if (controlerSensibilites(doc.etude).length > 0) { setAvis({ ton: "erreur", texte: MK.plageRefusee }); return; }
    if (postesLiesMetre(doc.etude.scenarios).length > 0) { setAvis({ ton: "erreur", texte: MP.refusMetre }); return; }
    if (doc.etude.diagnostic && controlerDiagnostic(doc.etude.diagnostic, doc.etude.scenarios.map((x) => x.id), doc.etude.sources.map((x) => x.id)).length > 0) {
      setAvis({ ton: "erreur", texte: MG.diagnosticIncoherent });
      return;
    }
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    setAvis({ ton: "info", texte: M.enregistrement });
    try {
      const corps = ouverte
        ? { requestId: crypto.randomUUID(), expectedRevision: ouverte.revision, etude: doc.etude }
        : { creationId: crypto.randomUUID(), etude: doc.etude };
      const r = await apiRequest<{ id: string }>(ouverte ? `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(ouverte.id)}` : API_ETUDES_ECONOMIQUES, {
        method: ouverte ? "PUT" : "POST", body: JSON.stringify(corps), headers: { "Content-Type": "application/json" }, signal: c.signal,
      });
      const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(r.id)}`, { cache: "no-store", signal: c.signal }));
      if (c.signal.aborted) return;
      setOuverte(o);
      setSaisie(saisieDeDocument(etude, LANGUE));
      setSources(lues);
      setScenarios(etude.scenarios);
      setEnregistres(etude.scenarios);
      setSensibilites(etude.sensibilites ?? []);
      setDiagnostic(etude.diagnostic ?? diagnosticVide());
      setAvis({ ton: "info", texte: M.enregistre });
      void charger();
    } catch (e) {
      if (c.signal.aborted) return;
      if (e instanceof ApiError && e.status === 422 && e.code === "source_reference_unavailable") {
        setSources((courantes) => appliquerRefus(courantes, e.body));
        setAvis({ ton: "erreur", texte: MD.refusEnregistrement });
        return;
      }
      if (e instanceof ApiError && e.status === 422 && e.code === "sensitivity_refused") { setAvis({ ton: "erreur", texte: MK.plageRefusee }); return; }
      if (e instanceof ApiError && e.status === 422 && e.code === "metre_origin_not_connected") { setAvis({ ton: "erreur", texte: MP.refusMetre }); return; }
      setAvis({ ton: "erreur", texte: e instanceof ApiError && e.status === 409 ? M.conflit : e instanceof ApiError && e.serverMessage ? e.serverMessage : M.echec });
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [saisie, sources, scenarios, sensibilites, diagnostic, ouverte, charger]);

  return { saisie, setSaisie, sources, setSources, scenarios, setScenarios, enregistres, sensibilites, setSensibilites, diagnostic, setDiagnostic, ouverte, liste, avis, occupe, ouvrir, nouvelle, enregistrer };
}

export function ColonneEtudes({ liste, ouverte, occupe, ouvrir }: {
  liste: Liste; ouverte: EtudeOuverte | null; occupe: boolean; ouvrir: (id: string) => void;
}) {
  return (
    <aside className="studio-economie-colonne">
      <section className="studio-economie-bloc" data-studio-etudes-economiques>
        <h2>{M.mesEtudes}</h2>
        {liste.etat === "chargement" ? <p>{M.chargement}</p>
          : liste.etat === "erreur" ? <p role="alert">{M.listeIndisponible}</p>
          : liste.etudes.length === 0 ? <p>{M.aucune}</p>
          : (
            <ul className="studio-economie-liste">
              {liste.etudes.map((e) => (
                <li key={e.id} aria-current={ouverte?.id === e.id ? "true" : undefined} data-studio-etude-economique={e.id}>
                  <strong>{e.question}</strong>
                  <small>{gabarit(M.modifiee, dateEnregistrement(e.enregistre_le))}</small>
                  <button type="button" disabled={occupe} onClick={() => ouvrir(e.id)}>
                    <IconeAnalyse nom="folder-open" taille={18} />{M.ouvrir}
                  </button>
                </li>
              ))}
            </ul>
          )}
      </section>
      {ouverte && (
        <section className="studio-economie-bloc" data-studio-etude-revisions>
          <h2>{M.revisions}</h2>
          <ul className="studio-economie-revisions">
            {ouverte.revisions.map((r) => (
              <li key={r.revision}>
                <IconeAnalyse nom="history" taille={18} />
                <span><span>{gabarit(M.revision, r.revision)}</span>{" "}<small>{gabarit(M.enregistreeLe, dateEnregistrement(r.enregistre_le))}</small></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}

import { useEffect, useRef, useState } from "react";
import { MOTIFS_ABSENCE, estMotifAbsence } from "@parcours/geodata-model";
import { NATURES_INDICATEUR, type DiagnosticTerritorial, type NatureIndicateur, type SourceEconomique } from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../../lib/api";
import { LANGUE, LOCALE } from "../../../../lib/i18n";
import { API_ETUDES_ECONOMIQUES } from "./CadrerEtude";
import { dateAffichee } from "./cadre-etude";
import { NATURES } from "./diagnostic";
import { accorder, gabarit } from "./gabarit";
import {
  dejaRepris, filtrerIndicateurs, libelleUnite, lignesReprises, lireUnites, lireValeurs, manques, nomNouveauTerritoire, reprendre, territoireDeUnite,
  type LectureUnites, type LectureValeurs, type LigneChoisie, type Manque, type SaisieGeoData,
} from "./indicateurs-geodata";
import { MESSAGES_GEODATA as M, TEXTES_GEODATA_STUDIO06 } from "./messages";

type Lecture<T> = { etat: "attente" } | { etat: "lue"; valeur: T } | { etat: "refusee"; motif: string };
const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });
const LIGNES_MONTREES = 30;
const T = TEXTES_GEODATA_STUDIO06[LANGUE];

/** Jour civil suisse d'un instant, au format ISO. */
export const jourSuisse = (d: Date): string => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(d);

export function motifLecture(e: unknown): string {
  if (!(e instanceof ApiError) || e.status !== 422) return M.lectureImpossible;
  const sources = (e.body as { sources?: { usage?: string | null }[] } | null)?.sources ?? [];
  if (sources.some((s) => s.usage === "calcul")) return M.calculRefuse;
  return sources.some((s) => s.usage === "stockage") ? M.stockageRefuse : M.sourceIndisponible;
}

/** Lit `chemin` à chaque changement ; `null` : rien à lire. Une réponse dépassée est abandonnée. */
function useLecture<R>(chemin: string | null, essai: number, lire: (x: unknown) => R): Lecture<R> {
  const [r, poser] = useState<{ cle: string; lecture: Lecture<R> } | null>(null);
  const cle = `${essai} ${chemin}`;
  const lecteur = useRef(lire);
  useEffect(() => {
    if (chemin === null) return;
    const c = new AbortController();
    apiRequest<unknown>(API_ETUDES_ECONOMIQUES + chemin, { cache: "no-store", signal: c.signal })
      .then((x): Lecture<R> => ({ etat: "lue", valeur: lecteur.current(x) }))
      .catch((e: unknown): Lecture<R> => ({ etat: "refusee", motif: motifLecture(e) }))
      .then((lecture) => { if (!c.signal.aborted) poser({ cle, lecture }); });
    return () => c.abort();
  }, [chemin, cle]);
  return r?.cle === cle ? r.lecture : { etat: "attente" };
}

/** Recherche posée après une courte pause de frappe. */
function usePause(texte: string): string {
  const [pose, poser] = useState(texte);
  useEffect(() => { const t = setTimeout(() => poser(texte), 250); return () => clearTimeout(t); }, [texte]);
  return pose;
}

/**
 * STU-369, « Lire dans GeoData » : la personne choisit une source de l'étude, une unité et les indicateurs à reprendre.
 * Rien n'entre dans le diagnostic avant son accord ; le serveur relit chaque valeur à l'enregistrement.
 */
export function LectureGeoData({ diagnostic, sources, saisie: s, modifier, appliquer, annuler }: {
  diagnostic: DiagnosticTerritorial;
  sources: readonly SourceEconomique[];
  saisie: SaisieGeoData;
  modifier: (s: SaisieGeoData) => void;
  appliquer: (f: (d: DiagnosticTerritorial) => DiagnosticTerritorial) => void;
  annuler: () => void;
}) {
  const bloc = useRef<HTMLFieldSetElement>(null);
  const [essai, setEssai] = useState(0);
  const [filtre, setFiltre] = useState("");
  const [signales, setSignales] = useState(false);
  const recherche = usePause(s.recherche);
  const source = sources.find((x) => x.id === s.source);
  const version = source && new URLSearchParams({ version: source.id, empreinte: source.revision });
  const adresse = (chemin: string, plus: Record<string, string>) => `${chemin}?${new URLSearchParams([...version!, ...Object.entries(plus)])}`;

  const couches = useLecture<LectureUnites>(version ? adresse("/indicateurs-source", {}) : null, essai, lireUnites);
  const connues = couches.etat === "lue" ? couches.valeur.couches : [];
  const couche = connues.length === 1 ? connues[0] : connues.find((c) => c.id === s.couche);
  const unites = useLecture<LectureUnites>(version && couche && !s.unite ? adresse("/indicateurs-source", { couche: couche.id, recherche: recherche.trim() }) : null, essai, lireUnites);
  const valeurs = useLecture<LectureValeurs>(version && couche && s.unite ? adresse("/indicateurs-source/valeurs", { couche: couche.id, code: s.unite.code }) : null, essai, lireValeurs);

  const complete: SaisieGeoData = { ...s, couche: couche?.id ?? "" };
  const lus = valeurs.etat === "lue" ? valeurs.valeur.indicateurs : [];
  const reprises = lignesReprises(complete, lus, diagnostic);
  const manquants = signales ? manques(complete, reprises) : [];
  const montres = filtrerIndicateurs(lus, filtre, s.lignes);
  const refus = [couches, unites, valeurs].find((l) => l.etat === "refusee");
  const existant = s.unite && couche ? territoireDeUnite(diagnostic, s.unite, couche.titre) : undefined;

  const ligne = (id: string, l: LigneChoisie | null) => {
    const { [id]: _ancienne, ...autres } = s.lignes;
    modifier({ ...s, lignes: l ? { ...autres, [id]: l } : autres });
  };
  const champ = (m: Manque) => `${m.champ}-${m.indicateur}`;
  const valider = () => {
    const premier = manques(complete, reprises)[0];
    if (premier) {
      setSignales(true);
      bloc.current?.querySelector<HTMLElement>(`[data-geodata-champ="${CSS.escape(champ(premier))}"]`)?.focus();
      return;
    }
    if (!source || !couche || reprises.length === 0) return;
    appliquer((d) => reprendre(d, complete, lus, source, couche, jourSuisse(new Date())));
  };

  return (
    <fieldset ref={bloc} className="studio-economie-valeur studio-economie-large studio-economie-geodata" data-studio-diagnostic-formulaire="geodata">
      <legend>{M.titre}</legend>
      <div className="studio-economie-geodata-choix">
        <label><span>{M.source}</span>
          <select value={s.source} data-geodata-source onChange={(e) => modifier({ ...s, source: e.target.value, couche: "", recherche: "", unite: null, territoire: "", lignes: {} })}>
            <option value="">{M.choisirSource}</option>
            {sources.map((x) => <option key={x.id} value={x.id} translate="no">{x.titre ?? x.id}</option>)}
          </select>
        </label>
        {couche || connues.length > 0 ? (
          <label><span>{M.couche}</span>
            <select value={couche?.id ?? ""} data-geodata-couche onChange={(e) => modifier({ ...s, couche: e.target.value, recherche: "", unite: null, territoire: "", lignes: {} })}>
              {connues.length !== 1 && <option value="">{M.choisirCouche}</option>}
              {connues.map((c) => <option key={c.id} value={c.id} translate="no">{c.titre}</option>)}
            </select>
          </label>
        ) : null}
        {couche && (
          <label><span>{M.unite}</span>
            <input type="search" autoComplete="off" placeholder={M.chercherUnite} value={s.unite ? libelleUnite(s.unite) : s.recherche} data-geodata-unite
              onChange={(e) => modifier({ ...s, recherche: e.target.value, unite: null, territoire: "", lignes: {} })} />
          </label>
        )}
        {s.unite && couche && (
          <label><span>{M.territoire}</span>
            <select value={s.territoire || (existant?.id ?? "")} data-geodata-territoire onChange={(e) => modifier({ ...s, territoire: e.target.value })}>
              {!existant && <option value="" translate="no">{gabarit(T.creer, nomNouveauTerritoire(diagnostic, s.unite))}</option>}
              {diagnostic.territoires.map((t) => <option key={t.id} value={t.id} translate="no">{t.nom}</option>)}
            </select>
          </label>
        )}
      </div>

      {refus?.etat === "refusee" ? (
        <div className="studio-economie-message" data-ton="erreur" role="alert" data-geodata-refus>
          <p>{refus.motif}</p>
          {refus.motif === M.lectureImpossible && <button type="button" onClick={() => setEssai((n) => n + 1)}>{M.reessayer}</button>}
        </div>
      ) : source && couches.etat === "attente" ? <p role="status">{M.lecture}</p>
        : couches.etat === "lue" && connues.length === 0 ? <p data-geodata-vide>{M.aucunIndicateur}</p>
        : couche && !s.unite ? (
          unites.etat !== "lue" ? <p role="status">{M.lecture}</p> : unites.valeur.unites.length === 0 ? <p>{M.aucuneUnite}</p> : (
            <>
              <ul className="studio-economie-geodata-unites" aria-label={M.unite}>
                {unites.valeur.unites.map((u) => (
                  <li key={u.code}><button type="button" translate="no" data-geodata-choisir={u.code} onClick={() => modifier({ ...s, couche: couche.id, unite: u })}>{libelleUnite(u)}</button></li>
                ))}
              </ul>
              {unites.valeur.tronque && <p className="studio-economie-aide">{M.unitesTronquees}</p>}
            </>
          )
        ) : s.unite && valeurs.etat === "attente" ? <p role="status">{M.lecture}</p>
        : s.unite && valeurs.etat === "lue" && source ? (
          <>
            <p data-geodata-provenance><strong>{M.provenance}</strong>{" "}<span translate="no">{source.titre ?? source.id}.{" "}
              {valeurs.valeur.publieeLe && `${gabarit(T.publiee, dateAffichee(jourSuisse(new Date(valeurs.valeur.publieeLe)), LANGUE))} `}
              {gabarit(T.lue, dateAffichee(jourSuisse(new Date()), LANGUE))}</span></p>
            {lus.length > 10 && <label><span>{M.filtrer}</span><input type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} data-geodata-filtre /></label>}
            {montres.length === 0 ? <p>{M.aucunResultat}</p> : (
              <ul className="studio-economie-geodata-lignes">
                {montres.slice(0, LIGNES_MONTREES).map((i) => {
                  const deja = dejaRepris(diagnostic, s.source, couche!.id, s.unite!.code, i.id);
                  const choisie = i.valeur === null || deja ? undefined : s.lignes[i.id];
                  const erreur = (c: Manque["champ"]) => manquants.some((m) => m.indicateur === i.id && m.champ === c);
                  return (
                    <li key={i.id} data-geodata-ligne={i.id}>
                      <label className="studio-economie-geodata-case">
                        <input type="checkbox" checked={choisie !== undefined} disabled={i.valeur === null || deja}
                          onChange={(e) => ligne(i.id, e.target.checked ? { nature: "", periode: "" } : null)} />
                        <span>
                          <strong translate="no">{i.titre}</strong>
                          {i.valeur === null
                            ? <span><b>{M.nonEvalue}</b> <small>{estMotifAbsence(i.motifAbsence) ? MOTIFS_ABSENCE[i.motifAbsence] : M.sansMotif}</small></span>
                            : <span translate="no">{NOMBRE.format(i.valeur)} {i.unite}</span>}
                          <small>{i.periode ? <span translate="no">{gabarit(T.periode, i.periode)}</span> : M.periodeAbsente}</small>
                          {deja && <small>{M.dejaRepris}</small>}
                        </span>
                      </label>
                      {choisie && (
                        <div>
                          <label><span>{M.nature}</span>
                            <select value={choisie.nature} data-geodata-champ={`nature-${i.id}`} aria-invalid={erreur("nature") || undefined}
                              onChange={(e) => ligne(i.id, { ...choisie, nature: e.target.value as NatureIndicateur | "" })}>
                              <option value="">{M.aChoisir}</option>
                              {NATURES_INDICATEUR.map((n) => <option key={n} value={n}>{NATURES[n]}</option>)}
                            </select>
                            {erreur("nature") && <small data-ton="erreur">{M.natureManquante}</small>}
                          </label>
                          {i.periode === null && (
                            <label><span>{M.periode}</span>
                              <input value={choisie.periode} data-geodata-champ={`periode-${i.id}`} aria-invalid={erreur("periode") || undefined}
                                onChange={(e) => ligne(i.id, { ...choisie, periode: e.target.value })} />
                              {erreur("periode") && <small data-ton="erreur">{M.periodeManquante}</small>}
                            </label>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {montres.length > LIGNES_MONTREES && <p className="studio-economie-aide" translate="no">{gabarit(T.tronque, LIGNES_MONTREES, montres.length)}</p>}
            <p>{M.accord}</p>
          </>
        ) : null}

      <div className="studio-economie-actions">
        {valeurs.etat === "lue" && s.unite && (
          <button type="button" className="studio-bouton-principal" disabled={reprises.length === 0} onClick={valider} translate="no" data-studio-diagnostic-appliquer="geodata">
            {reprises.length === 0 ? T.reprendreVide : accorder(T.reprendre, reprises.length, LANGUE)}
          </button>
        )}
        <button type="button" onClick={annuler}>{M.abandonner}</button>
      </div>
    </fieldset>
  );
}

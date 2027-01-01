/**
 * QA-29 (Studio 06, Analyser) : quantités reçues de Studio 05. Une mesure se reprend dans un poste choisi par la personne ;
 * une nouvelle révision du site propose une valeur, adoptée poste par poste, et la valeur d'avant se retrouve d'un geste.
 * La section est pliée, sauf quand un poste est à mettre à jour.
 */
import { useCallback, useEffect, useId, useState } from "react";
import {
  reprendreMesure, type GrandeurEnvoyee, type MesureEnvoyee, type PosteEconomique, type PublicationRecue, type ResultatPublie, type ScenarioEconomique,
} from "@parcours/domain-model";
import { apiRequest } from "../../../../lib/api";
import { LANGUE } from "../../../../lib/i18n";
import { majuscule } from "../../analyse-sites/livrer-client";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { IconeAnalyse } from "../IconeAnalyse";
import { API_ETUDES_ECONOMIQUES } from "./CadrerEtude";
import { accorder, gabarit } from "./gabarit";
import {
  aMettreAJour, dernieres, lireRecues, postesAutreUnite, postesLies, postesPossibles, quantiteAffichee, remettrePoste, resumeMesures, valeurDuPoste, type PosteLie,
} from "./mesures-recues";
import { TEXTES_MESURES_STUDIO06 } from "./messages";
import { useSection } from "./sections-etude";
import { uniteAffichee } from "@parcours/domain-model";

const T = TEXTES_MESURES_STUDIO06[LANGUE];
type Changer = (scenario: string, f: (s: ScenarioEconomique) => ScenarioEconomique) => void;
type Lecture = { cle: string; recues: PublicationRecue[] | "erreur" };
/** Dernière reprise faite ici : de quoi dire ce qui a changé et remettre la valeur d'avant. */
interface Faite { scenario: string; avant: PosteEconomique; apres: string }

/** Mesures reçues par l'étude ouverte, relues à chaque arrivée dans Analyser et à chaque révision. */
export function useMesuresRecues(etude: string | null, revision: number | null, actif: boolean) {
  const [lue, setLue] = useState<Lecture | null>(null);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (etude === null || !actif) return;
    const c = new AbortController();
    void apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(etude)}/mesures-recues`, { cache: "no-store", signal: c.signal })
      .then((v) => lireRecues(v) ?? "erreur" as const, () => "erreur" as const)
      .then((recues) => { if (!c.signal.aborted) setLue({ cle: etude, recues }); });
    return () => c.abort();
  }, [etude, revision, actif, generation]);
  const relire = useCallback(() => setGeneration((g) => g + 1), []);
  return { recues: lue !== null && lue.cle === etude ? lue.recues : null, relire };
}

function Reprise({ resultat, mesure, scenario, nombre, occupe, etats, reprendre, abandonner }: {
  resultat: ResultatPublie; mesure: MesureEnvoyee; scenario: ScenarioEconomique; nombre: (n: number) => string; occupe: string | null;
  etats: Readonly<Record<string, string>>;
  reprendre: (poste: PosteEconomique, grandeur: GrandeurEnvoyee) => void; abandonner: () => void;
}) {
  const [grandeur, setGrandeur] = useState<GrandeurEnvoyee>("numerateur");
  const [choisi, setChoisi] = useState("");
  const aide = useId();
  const v = mesure.valeurs!.find((x) => x.grandeur === grandeur)!;
  const possibles = postesPossibles(scenario, v.unite);
  const autres = postesAutreUnite(scenario, v.unite);
  const poste = possibles.find((p) => p.id === choisi) ?? possibles[0];
  const actuelle = poste && valeurDuPoste(poste);
  const montre = (x: { valeur: number; unite: string }) => quantiteAffichee(x, nombre, LANGUE);
  const ouvert = poste !== undefined && poste.id === occupe;
  return (
    <div className="studio-economie-champs studio-economie-reprise" data-studio-mesure-reprise={`${resultat.publication.id}-${mesure.rang}`}>
      <label>
        <span>{T.grandeur}</span>
        <select value={grandeur} aria-label={T.grandeur} autoFocus onChange={(e) => setGrandeur(e.target.value as GrandeurEnvoyee)} data-studio-mesure-grandeur>
          {mesure.valeurs!.map((x) => <option key={x.grandeur} value={x.grandeur}>{gabarit(T.choix, T.grandeurs[x.grandeur], montre(x))}</option>)}
        </select>
      </label>
      {poste && (
        <label>
          <span>{T.poste}</span>
          <select value={poste.id} aria-label={T.poste} onChange={(e) => setChoisi(e.target.value)} data-studio-mesure-poste>
            {possibles.map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}
          </select>
        </label>
      )}
      <p className="studio-economie-large" id={aide} data-studio-mesure-apercu>
        {!poste ? T.aucunPoste : ouvert ? gabarit(T.posteOuvert, poste.libelle) : (
          <>
            {actuelle ? gabarit(T.actuelle, montre(actuelle), (etats[actuelle.etat] ?? "").toLocaleLowerCase(LANGUE)) : T.actuelleAbsente}<br />
            {gabarit(T.apres, montre(v))}<br />{T.prix}
          </>
        )}
      </p>
      <div className="studio-economie-actions studio-economie-large">
        <button type="button" className="studio-bouton-principal" disabled={!poste || ouvert} aria-describedby={aide}
          onClick={() => poste && reprendre(poste, grandeur)} data-studio-mesure-confirmer>
          <IconeAnalyse nom="check" taille={18} />{gabarit(T.reprendreValeur, montre(v))}
        </button>
        <button type="button" onClick={abandonner}>{T.abandonner}</button>
      </div>
      {autres.length > 0 && (
        <p className="studio-economie-motif studio-economie-large" data-studio-mesure-unites>
          {gabarit(T.unitesDifferentes, uniteAffichee(v.unite), autres.map((a) => gabarit(T.posteUnite, a.poste.libelle, a.unite)).join(", "))}
        </p>
      )}
      <p className="studio-economie-motif studio-economie-large">{T.aideForfait}</p>
    </div>
  );
}

export function MesuresRecues({ recues, relire, scenarios, scenario, changer, occupe, nombre, etats }: {
  recues: PublicationRecue[] | "erreur" | null; relire: () => void;
  scenarios: readonly ScenarioEconomique[]; scenario: ScenarioEconomique; changer: Changer;
  /** Poste ouvert dans le formulaire du scénario affiché : sa quantité y est en cours de saisie. */
  occupe: string | null;
  nombre: (n: number) => string;
  /** États d'une valeur, déjà dans la langue de l'écran. */
  etats: Readonly<Record<string, string>>;
}) {
  const section = useSection("analyser-mesures");
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [faite, setFaite] = useState<Faite | null>(null);
  const lues = Array.isArray(recues) ? recues : [];
  const lies = postesLies(scenarios, lues);
  const montre = (x: { valeur: number; unite: string }) => quantiteAffichee(x, nombre, LANGUE);
  const nomme = (l: { scenario: ScenarioEconomique; poste: PosteEconomique }) => (scenarios.length > 1 ? gabarit(T.scenario, l.poste.libelle, l.scenario.nom) : l.poste.libelle);
  const enCours = (l: PosteLie) => l.scenario.id === scenario.id && l.poste.id === occupe;
  const garde = (p: PosteEconomique) => { const v = valeurDuPoste(p); return v ? montre(v) : ""; };

  const reprendre = (s: ScenarioEconomique, poste: PosteEconomique, resultat: ResultatPublie, cle: string, grandeur: GrandeurEnvoyee) => {
    const r = reprendreMesure(s, poste.id, resultat, cle, grandeur);
    if (!r.ok) return;
    changer(s.id, () => r.scenario);
    setFaite({ scenario: s.id, avant: poste, apres: garde(r.scenario.postes.find((p) => p.id === poste.id)!) });
    setOuverte(null);
  };

  if (recues === "erreur") return (
    <section className="studio-economie-bloc" translate="no" data-studio-mesures-recues="illisible">
      <h2>{T.titre}</h2>
      <p role="alert">{T.illisible}</p>
      <div className="studio-economie-actions"><button type="button" onClick={relire}><IconeAnalyse nom="refresh" taille={18} />{T.reessayer}</button></div>
    </section>
  );
  // Rien de reçu : la section n'existe pas.
  if (recues === null || recues.length === 0) return null;

  const retires = lies.filter((l) => l.situation.etat === "source-retiree");
  const courantes = dernieres(lues);
  // Une étude archivée se dit comme telle : aucun droit rétabli ne la rendrait relisible.
  const illisibles = lues.filter((r) => r.resultat === null && (retires.length === 0 || retires.some((l) => l.poste.mesure!.publication.etude === r.publication.etude)));
  const archivees = illisibles.length > 0 && illisibles.every((r) => r.archivee);
  const posteFait = faite && scenarios.find((s) => s.id === faite.scenario)?.postes.find((p) => p.id === faite.avant.id);
  const avant = faite && valeurDuPoste(faite.avant);
  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-mesures-recues="">
      <SectionPliee titre={<span translate="no">{T.titre}</span>} resume={resumeMesures(lues, lies, LANGUE)} ouvrirSi={lies.some(aMettreAJour)} resumeHorsTraduction {...section}>
        <div translate="no">
        {faite && posteFait && garde(posteFait) === faite.apres && (
          <div className="studio-economie-message" role="status" data-studio-mesure-faite={posteFait.id}>
            {gabarit(T.adoptee, posteFait.libelle, faite.apres)}
            <div className="studio-economie-actions">
              <button type="button" onClick={() => { changer(faite.scenario, (s) => remettrePoste(s, faite.avant)); setFaite(null); }} data-studio-mesure-revenir>
                <IconeAnalyse nom="arrow-back-up" taille={18} />{avant ? gabarit(T.revenir, montre(avant)) : T.annulerReprise}
              </button>
            </div>
          </div>
        )}
        {lies.map((l) => {
          const s = l.situation;
          const cle = `${l.scenario.id}-${l.poste.id}`;
          if (s.etat === "absente-de-la-revision") return (
            <p key={cle} className="studio-economie-message" data-ton="erreur" data-studio-mesure-absente={l.poste.id}>{gabarit(T.absente, s.revision, nomme(l), garde(l.poste))}</p>
          );
          if (s.etat !== "a-mettre-a-jour" || s.nature !== "modifiee" || !("valeur" in s.apres)) return null;
          return (
            <div key={cle} className="studio-economie-message" data-studio-mesure-a-jour={l.poste.id}>
              <strong>{gabarit(T.nouvelle, nomme(l))}</strong><br />
              {gabarit(T.ancienne, garde(l.poste), l.poste.mesure!.publication.revision)} {gabarit(T.recue, montre(s.apres), s.resultat.publication.revision)}<br />
              {enCours(l) ? gabarit(T.posteOuvert, l.poste.libelle) : gabarit(T.garde, garde(l.poste))}
              <div className="studio-economie-actions">
                <button type="button" disabled={enCours(l)} onClick={() => reprendre(l.scenario, l.poste, s.resultat, l.poste.mesure!.mesure.cle, l.poste.mesure!.grandeur)} data-studio-mesure-adopter={l.poste.id}>
                  <IconeAnalyse nom="check" taille={18} />{gabarit(T.adopter, montre(s.apres))}
                </button>
              </div>
            </div>
          );
        })}
        {(retires.length > 0 || courantes.length === 0) && (
          <div className="studio-economie-message" data-ton="erreur" data-studio-mesures-retirees>
            <p><strong>{T.retireeTitre}</strong> {archivees ? T.retireeArchivee : T.retireeTexte} {retires.length === 0 && T.retireeRien}</p>
            {retires.map((l) => <p key={`${l.scenario.id}-${l.poste.id}`}>{gabarit(T.retireePoste, nomme(l), garde(l.poste))}</p>)}
            {retires.length > 0 && <p>{T.retireeParcours}</p>}
          </div>
        )}
        {courantes.length > 0 && <p>{T.geste}</p>}
        </div>
        {courantes.flatMap((r) => r.mesures.map((m) => {
          const cle = `${r.publication.id}-${m.rang}`;
          const methode = m.methode ? `${m.methode.id}/${m.methode.revision}` : "";
          const reprises = (g: GrandeurEnvoyee) => lies.filter((l) => l.poste.mesure!.publication.etude === r.publication.etude && l.poste.mesure!.mesure.cle === m.cle && l.poste.mesure!.grandeur === g);
          return (
            <article key={cle} className="studio-economie-mesure" data-studio-mesure={cle}>
              <div translate="no">
              <h3>{gabarit(T.mesure, m.rang)}</h3>
              {!m.valeurs ? <p className="studio-economie-motif">{T.nonEvaluee}</p> : (
                <>
                  <p className="studio-economie-motif">{gabarit(T.origine, r.publication.etude, r.publication.revision,
                    new Date(m.mesureLe).toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }),
                    Object.hasOwn(T.methodes, methode) ? T.methodes[methode as keyof typeof T.methodes] : T.methodeInconnue)}</p>
                  <dl className="studio-economie-grandeurs">
                    {(["numerateur", "denominateur", "non-classe", "pourcentage"] as const).map((g) => {
                      const v = m.valeurs!.find((x) => x.grandeur === g);
                      return v && (
                        <div key={g}>
                          <dt>{T.grandeurs[g]}{reprises(g).map((l) => (
                            <small key={`${l.scenario.id}-${l.poste.id}`}>{aMettreAJour(l) ? gabarit(T.encore, nomme(l), garde(l.poste))
                              : l.situation.etat === "a-mettre-a-jour" ? gabarit(T.inchangee, nomme(l), l.poste.mesure!.publication.revision) : gabarit(T.dejaRepris, nomme(l))}</small>
                          ))}</dt>
                          <dd>{montre(v)}</dd>
                        </div>
                      );
                    })}
                  </dl>
                  {ouverte === cle ? (
                    <Reprise resultat={r} mesure={m} scenario={scenario} nombre={nombre} occupe={occupe} etats={etats} abandonner={() => setOuverte(null)}
                      reprendre={(poste, g) => reprendre(scenario, poste, r, m.cle, g)} />
                  ) : (
                    <div className="studio-economie-actions">
                      <button type="button" onClick={() => setOuverte(cle)} data-studio-mesure-reprendre={cle}><IconeAnalyse nom="pencil" taille={18} />{T.reprendre}</button>
                    </div>
                  )}
                </>
              )}
              </div>
              {/* Limites de la méthode : textes du dictionnaire, traduits comme dans Studio 05. */}
              {m.valeurs && m.limites.length > 0 && (
                <p className="studio-economie-motif"><span translate="no">{T.limites}</span>{m.limites.map((l) => <span key={l}>{" "}<span>{majuscule(l)}</span>.</span>)}</p>
              )}
              {m.valeurs && m.limitesNonReprises > 0 && <p className="studio-economie-motif" translate="no">{accorder(T.limitesNonReprises, m.limitesNonReprises, LANGUE)}</p>}
            </article>
          );
        }))}
      </SectionPliee>
    </section>
  );
}

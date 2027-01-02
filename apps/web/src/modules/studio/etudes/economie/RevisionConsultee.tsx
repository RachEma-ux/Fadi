import { useEffect, useMemo, useState, type ReactNode } from "react";
import { comparerRevisions, valoriserScenario, type EtudeEconomique, type PosteEconomique, type ValeurEconomique } from "@parcours/domain-model";
import { LANGUE, traduireTexteInterface } from "../../../../lib/i18n";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { IconeAnalyse } from "../IconeAnalyse";
import { dateEnregistrement, type IssueReprise } from "./CadrerEtude";
import { motifSource, type SourceVue } from "./donnees-etude";
import { ligneAffichee } from "./estimation";
import { accorder, gabarit } from "./gabarit";
import { uniteAffichee } from "@parcours/domain-model";
import { MESSAGES_REVISION as M, TEXTES_REVISION_STUDIO06 } from "./messages";
import {
  autresChangements, ecartRevision, formatsNombres, origineRevision, raisonNonComparable, resumeCadre, resumeComparaison, resumeScenarios, resumeSources,
  valeurConvention,
} from "./revision-consultee";

const T = TEXTES_REVISION_STUDIO06[LANGUE];
const { nombre } = formatsNombres(LANGUE);

/** Révision passée lue pour consultation, avec la révision actuelle relue au même moment pour la comparaison. */
export interface RevisionLue {
  revision: number;
  enregistreLe: string;
  etude: EtudeEconomique;
  sources: SourceVue[];
  /** Code du projet de rattachement relu par le serveur, s'il y en a un. */
  projet: string | null;
  actuelle: { revision: number; etude: EtudeEconomique };
}

export type Consultation =
  | { etat: "fermee" }
  | { etat: "lecture"; revision: number }
  | { etat: "erreur"; revision: number }
  | { etat: "ouverte"; lue: RevisionLue };

/**
 * Texte de l'interface écrit en français ailleurs (motif d'une source, poste hors total) : dans la révision consultée,
 * posée hors traduction pour que les nombres gardent le format de la langue, il est traduit ici.
 */
function TexteInterface({ texte }: { texte: string }) {
  const [rendu, setRendu] = useState(texte);
  useEffect(() => {
    let actif = true;
    setRendu(texte);
    void traduireTexteInterface(texte).then((t) => { if (actif) setRendu(t); });
    return () => { actif = false; };
  }, [texte]);
  return <>{rendu}</>;
}

/** Montant d'un poste tel qu'il est enregistré : quantité × prix, ou forfait ; rien n'est calculé ici. */
function valeurPoste(p: PosteEconomique): string {
  const v = p.valorisation;
  const n = (x: ValeurEconomique) => ("valeur" in x ? `${nombre(x.valeur)} ${uniteAffichee(x.unite)}` : T.nonEvalue);
  return v.mode === "unitaire" ? gabarit(T.posteMontant, p.libelle, n(v.quantite), n(v.prixUnitaire)) : gabarit(T.posteForfait, p.libelle);
}

function ScenariosDeLaRevision({ etude }: { etude: EtudeEconomique }) {
  if (etude.scenarios.length === 0) return <p>{T.aucunScenario}</p>;
  const devise = etude.conventions.devise;
  return (
    <>
      {etude.scenarios.map((s) => {
        const v = valoriserScenario(etude, s.id);
        const lignes = new Map((v?.lignes ?? []).map((l) => [l.poste, l]));
        return (
          <div key={s.id} className="studio-economie-revision-scenario" data-studio-revision-scenario={s.id}>
            <h3 translate="no">{s.nom}</h3>
            <ul className="studio-economie-revision-lignes">
              {s.postes.map((p) => {
                const l = lignes.get(p.id);
                const a = l ? ligneAffichee(l, p.couverture.relation) : null;
                return (
                  <li key={p.id}>
                    <span translate="no">{valeurPoste(p)}</span>
                    {a?.etat === "valorise" && devise !== null
                      ? <span translate="no">{nombre(a.montant)} {devise}</span>
                      : a?.etat === "hors-total" ? <span className="studio-economie-motif"><TexteInterface texte={a.texte} /></span>
                      : <span translate="no" className="studio-economie-motif">{T.nonEvalue}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
}

function Comparaison({ lue }: { lue: RevisionLue }) {
  const c = useMemo(() => comparerRevisions(lue.etude, lue.actuelle.etude), [lue]);
  const r = lue.revision;
  // Titre lu par le serveur, sinon celui du document ; jamais un identifiant ni une empreinte.
  const titreSource = (id: string, titre?: string) => lue.sources.find((s) => s.id === id)?.titre ?? titre ?? T.sourceSansTitre;
  const raison = raisonNonComparable(c, LANGUE);
  const autres = autresChangements(c, LANGUE);
  return (
    <>
      {raison !== null && <p data-studio-revision-non-comparable>{raison}</p>}
      {autres !== null && <p data-studio-revision-autres>{autres}</p>}
      <ul className="studio-economie-revision-lignes" data-studio-revision-conventions>
        {c.conventions.length === 0 ? <li>{T.conventionsIdentiques}</li> : c.conventions.map((e) => (
          <li key={e.cle} translate="no">{gabarit(T.convention, T.conventions[e.cle], valeurConvention(e.cle, e.de, LANGUE), valeurConvention(e.cle, e.a, LANGUE))}</li>
        ))}
      </ul>
      <ul className="studio-economie-revision-lignes" data-studio-revision-sources-ecarts>
        {c.sources.ajoutees.length + c.sources.retirees.length + c.sources.changees.length === 0 ? <li>{T.sourcesIdentiques}</li> : (
          <>
            {c.sources.ajoutees.map((s) => <li key={`a-${s.id}`} translate="no">{gabarit(T.sourceAjoutee, titreSource(s.id, s.titre))}</li>)}
            {c.sources.retirees.map((s) => <li key={`r-${s.id}`} translate="no">{gabarit(T.sourceRetiree, titreSource(s.id, s.titre))}</li>)}
            {c.sources.changees.map((s) => <li key={`c-${s.id}`} translate="no">{gabarit(T.sourceVersion, titreSource(s.id))}</li>)}
          </>
        )}
      </ul>
      <p className="studio-economie-motif" translate="no">{gabarit(T.sensEcarts, r)}</p>
      {c.scenarios.map((s) => {
        if (s.etat === "ancienne-seulement") return <p key={s.id} translate="no" data-studio-revision-ecart-scenario={s.id}>{gabarit(T.scenarioAncien, s.nom, r)}</p>;
        if (s.etat === "actuelle-seulement") return <p key={s.id} translate="no" data-studio-revision-ecart-scenario={s.id}>{gabarit(T.scenarioActuel, s.nom)}</p>;
        return (
          <div key={s.id} className="studio-economie-revision-scenario" data-studio-revision-ecart-scenario={s.id}>
            <h3 translate="no">{s.nom}</h3>
            <ul className="studio-economie-revision-lignes">
              {s.comparaison.postes.map((p) => (
                <li key={p.poste} data-studio-revision-ecart-poste={p.poste}>
                  <span>
                    <span translate="no">{p.libelle}</span>
                    {p.origines.map((o, i) => {
                      const t = origineRevision(o, r, LANGUE);
                      return <span key={i}>{" · "}<span translate={t.traduire ? undefined : "no"}>{t.texte}</span></span>;
                    })}
                  </span>
                  <span translate="no" className="studio-economie-revision-ecart">{ecartRevision(p.ecart, c, LANGUE)}</span>
                </li>
              ))}
            </ul>
            <p className="studio-economie-motif" translate="no">{accorder(T.inchanges, s.inchanges, LANGUE)}</p>
            <p translate="no" data-studio-revision-total={s.id}>{gabarit(T.totalScenario, s.nom, ecartRevision(s.ecartTotal, c, LANGUE))}</p>
          </div>
        );
      })}
    </>
  );
}

/**
 * Studio 06 · révisions : une révision passée en lecture seule, au-dessus des onglets. Texte seul : aucun champ,
 * aucun chemin vers l'enregistrement ; l'éditeur reste sur la révision actuelle.
 */
export function RevisionConsultee({ consultation, fermer, actions }: {
  consultation: Consultation; fermer: () => void; actions?: ReactNode;
}) {
  if (consultation.etat === "fermee") return null;
  if (consultation.etat !== "ouverte") {
    return (
      <section className="studio-economie-bloc studio-economie-revision" data-studio-revision-consultee={consultation.revision} data-etat={consultation.etat}>
        <p role={consultation.etat === "erreur" ? "alert" : "status"}>{consultation.etat === "erreur" ? M.indisponible : M.lecture}</p>
        <div className="studio-economie-actions"><button type="button" onClick={fermer} data-studio-revision-fermer>{M.fermer}</button></div>
      </section>
    );
  }
  const { lue } = consultation;
  const e = lue.etude;
  const conventions = Object.keys(T.conventions) as (keyof typeof T.conventions)[];
  return (
    <section className="studio-economie-bloc studio-economie-revision" aria-labelledby="studio-revision-titre" data-studio-revision-consultee={lue.revision} data-etat="ouverte">
      <h2 id="studio-revision-titre" translate="no">{gabarit(T.titre, lue.revision, dateEnregistrement(lue.enregistreLe))}</h2>
      <p className="studio-economie-motif" translate="no">{gabarit(T.sousTitre, lue.actuelle.revision)}</p>
      {/* Hors traduction : titres, résumés et textes sont déjà dans la langue (nombres et dates compris). */}
      <div className="studio-economie-revision-sections" translate="no">
        <SectionPliee titre={T.sections.cadre} resume={resumeCadre(e, lue.projet, LANGUE)}>
          <dl className="studio-economie-revision-dl" data-studio-revision-cadre>
            <div><dt>{T.question}</dt><dd>{e.question}</dd></div>
            <div><dt>{T.perimetre}</dt><dd>{e.perimetre}</dd></div>
            {conventions.map((k) => (
              <div key={k}><dt translate="no">{T.conventions[k]}</dt><dd translate="no">{valeurConvention(k, e.conventions[k], LANGUE)}</dd></div>
            ))}
          </dl>
        </SectionPliee>
        <SectionPliee titre={T.sections.sources} resume={resumeSources(lue.sources, LANGUE)}>
          {lue.sources.length === 0 ? <p>{T.aucuneSource}</p> : (
            <ul className="studio-economie-revision-lignes" data-studio-revision-sources>
              {lue.sources.map((s) => (
                <li key={s.id} data-disponible={s.disponible ? "oui" : "non"}>
                  <span translate="no">
                    {s.titre ?? T.sourceSansTitre}
                    {[s.fournisseur, s.version, s.periode].some((v) => v !== null)
                      && <small> · {[s.fournisseur, s.version, s.periode].filter((v) => v !== null).join(", ")}</small>}
                  </span>
                  {!s.disponible && <span className="studio-economie-motif"><TexteInterface texte={motifSource(s)} /></span>}
                </li>
              ))}
            </ul>
          )}
        </SectionPliee>
        <SectionPliee titre={T.sections.scenarios} resume={resumeScenarios(e, LANGUE)}>
          <ScenariosDeLaRevision etude={e} />
        </SectionPliee>
        <SectionPliee titre={T.sections.comparaison} resume={resumeComparaison(comparerRevisions(e, lue.actuelle.etude), LANGUE)}>
          <Comparaison lue={lue} />
        </SectionPliee>
      </div>
      <div className="studio-economie-actions">
        {actions}
        <button type="button" onClick={fermer} data-studio-revision-fermer><IconeAnalyse nom="x" taille={18} />{M.fermer}</button>
      </div>
    </section>
  );
}

/**
 * « Repartir de cette révision » (bouton secondaire) : une phrase de confirmation en ligne, Confirmer ou Renoncer. Refus
 * sans requête si l'éditeur a des modifications non enregistrées ; un refus du serveur laisse la révision consultable.
 * Résultat inconnu (réponse perdue) : « Réessayer » rejoue la même demande, « Relire les révisions » n'envoie rien.
 */
export function RepartirDeRevision({ revision, actuelle, modifiee, occupe, repartir }: {
  revision: number; actuelle: number; modifiee: boolean; occupe: boolean; repartir: (revision: number, relireSeulement?: boolean) => Promise<IssueReprise>;
}) {
  const [etat, setEtat] = useState<{ etat: "repos" } | { etat: "confirmation" } | { etat: "envoi" } | { etat: "refus"; texte: string }
    | { etat: "inconnu"; texte: string; enCours: null | "essai" | "relecture" }>({ etat: "repos" });
  const suite = (issue: IssueReprise) => {
    if (!issue.ok) setEtat(issue.inconnue ? { etat: "inconnu", texte: issue.texte, enCours: null } : { etat: "refus", texte: issue.texte });
  };
  if (etat.etat === "inconnu") {
    const bloque = etat.enCours !== null || occupe;
    const agir = async (enCours: "essai" | "relecture") => {
      setEtat({ ...etat, enCours });
      suite(await repartir(revision, enCours === "relecture"));
    };
    return (
      <div className="studio-economie-message" data-ton="avertissement" role="group" aria-label={M.repartir} data-studio-revision-inconnue={revision}>
        <p role="alert">{etat.texte}</p>
        {etat.enCours && <p role="status">{etat.enCours === "essai" ? M.repriseEnCours : M.relectureEnCours}</p>}
        <div className="studio-economie-actions">
          <button type="button" className="studio-bouton-principal" disabled={bloque} onClick={() => void agir("essai")} data-studio-revision-reessayer>
            <IconeAnalyse nom="history" taille={18} />{M.reessayer}
          </button>
          <button type="button" disabled={bloque} onClick={() => void agir("relecture")} data-studio-revision-relire>{M.relire}</button>
        </div>
      </div>
    );
  }
  if (etat.etat === "confirmation" || etat.etat === "envoi") {
    return (
      <div className="studio-economie-revision-confirmation" role="group" aria-label={M.repartir} data-studio-revision-confirmation={revision}>
        <p translate="no">{gabarit(T.confirmation, actuelle, actuelle + 1, revision)}</p>
        {etat.etat === "envoi" && <p role="status">{M.repriseEnCours}</p>}
        <div className="studio-economie-actions">
          <button type="button" className="studio-bouton-principal" disabled={etat.etat === "envoi" || occupe} data-studio-revision-confirmer
            onClick={async () => {
              setEtat({ etat: "envoi" });
              suite(await repartir(revision));
            }}>
            <IconeAnalyse nom="file-check" taille={18} />{M.confirmer}
          </button>
          <button type="button" disabled={etat.etat === "envoi"} onClick={() => setEtat({ etat: "repos" })} data-studio-revision-renoncer>{M.renoncer}</button>
        </div>
      </div>
    );
  }
  return (
    <>
      {etat.etat === "refus" && <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-revision-refus>{etat.texte}</p>}
      <button type="button" disabled={occupe} data-studio-revision-repartir={revision}
        onClick={() => setEtat(modifiee ? { etat: "refus", texte: M.modifications } : { etat: "confirmation" })}>
        <IconeAnalyse nom="history" taille={18} />{M.repartir}
      </button>
    </>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBrouillon } from "./brouillons";
import { useFormulaireEtude } from "./etude-quittee";
import {
  CATEGORIES_POSTE, FORMAT_ETUDE_ECONOMIQUE, comparerScenarios, controlerSensibilite, evaluerSensibilite, type CategoriePoste,
  type EtudeEconomique, type LignePoste, type PosteEconomique, type ScenarioEconomique, type Sensibilite, type SourceEconomique,
} from "@parcours/domain-model";
import { LANGUE, LOCALE } from "../../../../lib/i18n";
import {
  avecPlage, cleSensibilite, ecartCouverture, libelleValeur, motifRefus, origineAffichee, plageDeSaisie, saisieDePlage,
  valeursVariables, type SaisiePlage, type ValeurVariable,
} from "./comparaison";
import { ligneAffichee } from "./estimation";
import { MESSAGES_COMPARER as M, MESSAGES_ESTIMATION as ME, TEXTES_CHIFFRES_STUDIO06 } from "./messages";
import { requalifierScenarios, useIndisponibles } from "./requalification";
import { gabarit } from "./gabarit";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumeComparerScenarios, resumeEcartsPostes, resumeSensibilite } from "./resumes-sections";
import { useChampRefuse, useSection } from "./sections-etude";
import type { ChampErreur } from "./champ-erreur";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });
const format = (n: number) => NOMBRE.format(n);
const CATEGORIES: Record<CategoriePoste, string> = {
  investissement: ME.investissement, exploitation: ME.exploitation, recette: ME.recette, ajustement: ME.ajustement,
};

function Etiquette({ texte }: { texte: ReactNode }) {
  return <span className="studio-economie-etiquette" aria-hidden="true">{texte}</span>;
}

function Montant({ valeur, devise }: { valeur: number | null; devise: string | null }) {
  return valeur === null || devise === null ? <>{M.nonEvaluee}</> : <span translate="no">{format(valeur)} {devise}</span>;
}

/** Montant d'un poste d'un côté de la comparaison : vide s'il n'y figure pas. */
function Cote({ ligne, poste, devise }: { ligne: LignePoste | null; poste: PosteEconomique | undefined; devise: string | null }) {
  if (!ligne || !poste) return null;
  const a = ligneAffichee(ligne, poste.couverture.relation);
  if (a.etat === "valorise") return <Montant valeur={a.montant} devise={devise} />;
  if (a.etat === "non-evalue") return <>{M.nonEvaluee}</>;
  return <span className="studio-economie-motif" translate="no">{a.texte}</span>;
}

function Sensibilites({ document, valeurs, sensibilites, modifier, devise }: {
  document: EtudeEconomique; valeurs: readonly ValeurVariable[]; sensibilites: readonly Sensibilite[];
  modifier: (f: (courantes: Sensibilite[]) => Sensibilite[]) => void; devise: string | null;
}) {
  const stockee = (cle: string) => sensibilites.find((s) => cleSensibilite(s) === cle);
  const initiale = valeurs.find((v) => stockee(v.cle)) ?? valeurs[0];
  // Une plage complète est dans l'étude ; incomplète, elle n'est que dans ce formulaire.
  const formulaire = useFormulaireEtude<{ cle: string; plage: SaisiePlage }>("plage", "etude");
  const [ouverture] = useState(() => ({ cle: initiale?.cle ?? "", plage: saisieDePlage(initiale && stockee(initiale.cle)) }));
  const { cle, plage: saisie } = formulaire.saisie ?? ouverture;
  const cible = valeurs.find((v) => v.cle === cle) ?? valeurs[0];
  const noms = new Map(document.scenarios.map((s) => [s.id, s.nom]));
  useBrouillon(cible !== undefined && cible.cle === cle && plageDeSaisie(saisie, cible).etat === "incomplete", "comparer", "comparer-sensibilite", "[data-studio-sensibilite]");
  const section = useSection("comparer-sensibilite");
  // Plage refusée à l'enregistrement : sa valeur est affichée, même si une autre l'était, pour que le champ pointé soit le sien.
  const refusee = useChampRefuse("comparer-sensibilite");
  const vue = useRef<ChampErreur | null>(null);
  useEffect(() => {
    if (refusee === vue.current) return;
    vue.current = refusee;
    if (refusee?.valeur && refusee.valeur !== cle && valeurs.some((v) => v.cle === refusee.valeur)) choisir(refusee.valeur);
  });
  // Plage commencée sur une valeur retirée depuis : il ne reste rien à compléter.
  const orpheline = formulaire.commence && cible?.cle !== cle;
  useEffect(() => { if (orpheline) formulaire.fermer(); });
  const choisir = (nouvelle: string) => formulaire.modifier({ cle: nouvelle, plage: saisieDePlage(stockee(nouvelle)) }, false);

  if (!cible) {
    return (
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-sensibilite data-etat="vide">
        <SectionPliee titre={M.sensibilite} resume={resumeSensibilite({ valeurs: 0, plages: 0, refus: null, plage: null }, LANGUE).texte} resumeHorsTraduction {...section}>
          <p>{M.sensIntro}</p>
          <p>{M.aucuneValeur}</p>
        </SectionPliee>
      </section>
    );
  }

  // La valeur choisie a disparu (poste retiré) : la première valeur prend sa place avec sa propre plage.
  const courante = cible.cle === cle ? saisie : saisieDePlage(stockee(cible.cle));
  const lecture = plageDeSaisie(courante, cible);
  const evaluation = lecture.etat === "saisie" ? evaluerSensibilite(document, lecture.plage) : null;
  const changer = (s: SaisiePlage) => {
    const l = plageDeSaisie(s, cible);
    formulaire.modifier({ cle: cible.cle, plage: s }, l.etat === "incomplete");
    // Ce qui est montré est ce qui sera enregistré : une plage incomplète ou refusée n'est pas gardée.
    const retenue = l.etat === "saisie" && controlerSensibilite(document, l.plage) === null ? l.plage : null;
    modifier((c) => avecPlage(c, cible, retenue));
  };
  const motif = lecture.etat === "incomplete" ? { texte: lecture.motif, chiffre: false }
    : evaluation && !evaluation.ok ? motifRefus(evaluation.refus, LANGUE, format) : null;
  const poste = document.scenarios.find((s) => s.id === cible.scenario)?.postes.find((p) => p.id === cible.poste);
  const resultat = evaluation?.ok ? evaluation.resultat : null;
  const T = TEXTES_CHIFFRES_STUDIO06[LANGUE];
  const rSens = resumeSensibilite({
    valeurs: valeurs.length, plages: sensibilites.length, refus: motif?.texte ?? null, refuseeServeur: refusee !== null,
    plage: resultat && resultat.basse !== null && resultat.haute !== null && devise !== null ? [format(resultat.basse), `${format(resultat.haute)} ${devise}`] : null,
  }, LANGUE);
  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-sensibilite data-etat={resultat ? "evaluee" : motif ? "refusee" : "vide"}>
      <SectionPliee titre={M.sensibilite} resume={rSens.texte} ton={rSens.bloquant ? "erreur" : undefined} resumeHorsTraduction {...section}>
      <p>{M.sensIntro}</p>
      <div className="studio-economie-champs">
        <label className="studio-economie-large">
          <span>{M.hypothese}</span>
          <select aria-label={M.hypothese} value={cible.cle} onChange={(e) => choisir(e.target.value)} data-studio-sensibilite-valeur>
            {valeurs.map((v) => <option key={v.cle} value={v.cle} translate="no">{libelleValeur(v, noms.get(v.scenario) ?? v.scenario, LANGUE)}</option>)}
          </select>
        </label>
        <label>
          <span>{M.basse}</span>
          <input inputMode="decimal" value={courante.basse} onChange={(e) => changer({ ...courante, basse: e.target.value })} data-studio-sensibilite-basse />
        </label>
        <label>
          <span>{M.haute}</span>
          <input inputMode="decimal" value={courante.haute} onChange={(e) => changer({ ...courante, haute: e.target.value })} data-studio-sensibilite-haute />
        </label>
        <label className="studio-economie-large">
          <span>{M.justification}</span>
          <input value={courante.justification} onChange={(e) => changer({ ...courante, justification: e.target.value })} data-studio-sensibilite-justification />
        </label>
      </div>
      {motif && (
        <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-sensibilite-motif translate={motif.chiffre ? "no" : undefined}>
          {motif.texte}
        </p>
      )}
      <dl className="studio-economie-rubriques">
        <div data-studio-sensibilite-resultat>
          <dt>
            {poste ? <span>{CATEGORIES[poste.categorie]}</span> : null}{" "}<span>{M.duScenario}</span>{" "}
            <span translate="no">{noms.get(cible.scenario) ?? cible.scenario}</span>
          </dt>
          <dd>
            {resultat && resultat.basse !== null && resultat.haute !== null && devise !== null
              ? <strong translate="no">{gabarit(T.plage, format(resultat.basse), `${format(resultat.haute)} ${devise}`)}</strong>
              : <strong>{M.nonEvaluee}</strong>}
            <small>{lecture.etat === "vide" ? M.sansPlage : M.note}</small>
          </dd>
        </div>
      </dl>
      </SectionPliee>
    </section>
  );
}

/**
 * Onglet Comparer, ECO-L06 : deux scénarios de l'étude valorisés par la même méthode et les mêmes conventions,
 * écarts attribués à leur poste et à leur valeur ; plages de sensibilité déclarées et justifiées par l'utilisateur.
 */
export function ComparaisonEtude({ scenarios, sensibilites, modifier, sources, devise }: {
  scenarios: readonly ScenarioEconomique[];
  sensibilites: readonly Sensibilite[];
  modifier: (f: (courantes: Sensibilite[]) => Sensibilite[]) => void;
  sources: readonly SourceEconomique[];
  devise: string | null;
}) {
  const indisponibles = useIndisponibles();
  const [choix, setChoix] = useState<{ reference: string | null; compare: string | null }>({ reference: null, compare: null });
  const sectionComparaison = useSection("comparer-scenarios");
  const sectionPostes = useSection("comparer-postes");
  if (scenarios.length < 2) {
    return (
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-comparaison data-etat="indisponible">
        <SectionPliee titre={M.titre} resume={resumeComparerScenarios(null, LANGUE).texte} resumeHorsTraduction {...sectionComparaison}>
          <p>{M.unSeul}</p>
        </SectionPliee>
      </section>
    );
  }
  const existe = (id: string | null) => id !== null && scenarios.some((s) => s.id === id);
  const reference = existe(choix.reference) ? choix.reference! : scenarios[0]!.id;
  const compare = existe(choix.compare) ? choix.compare! : scenarios.find((s) => s.id !== reference)!.id;
  // Document de valorisation : seules la devise, les sources et les scénarios comptent pour le contrat.
  const document: EtudeEconomique = {
    format: FORMAT_ETUDE_ECONOMIQUE, question: "-", responsable: "-", perimetre: "-", usage: null, rattachement: { type: "autonome" },
    conventions: { devise, dateReference: null, taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null },
    // Revue D #881 : une observation dont la source est devenue indisponible n'est plus chiffrée.
    sources: [...sources], scenarios: requalifierScenarios(scenarios, indisponibles),
  };
  const c = comparerScenarios(document, reference, compare)!;
  const sa = scenarios.find((s) => s.id === reference)!;
  const sb = scenarios.find((s) => s.id === compare)!;
  const postesA = new Map(sa.postes.map((p) => [p.id, p]));
  const postesB = new Map(sb.postes.map((p) => [p.id, p]));
  const categories = CATEGORIES_POSTE.filter((k) => k !== "ajustement" || [...sa.postes, ...sb.postes].some((p) => p.categorie === k));
  const choixScenario = (titre: string, valeur: string, champ: "reference" | "compare", attribut: string) => (
    <label>
      <span>{titre}</span>
      <select aria-label={titre} value={valeur} onChange={(e) => setChoix({ reference, compare, [champ]: e.target.value })} {...{ [attribut]: "" }}>
        {scenarios.map((s) => <option key={s.id} value={s.id} translate="no">{s.nom}</option>)}
      </select>
    </label>
  );
  const valeurs = valeursVariables(scenarios, sensibilites);
  const montant = (n: number) => `${n > 0 ? "+" : ""}${format(n)} ${devise}`;
  const rComparaison = resumeComparerScenarios(categories.map((k) => {
    const e = c.totaux[k];
    return { categorie: k, ecart: e === null || devise === null ? null : montant(e), nul: e === 0 };
  }), LANGUE);
  const rPostes = resumeEcartsPostes(c.postes.length, c.postes.filter((e) => e.ecart === null).map((e) => e.libelle), LANGUE);
  return (
    <>
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-comparaison data-etat="comparaison">
        <SectionPliee titre={M.titre} resume={rComparaison.texte} resumeHorsTraduction {...sectionComparaison}>
        <p>{M.intro}</p>
        <div className="studio-economie-champs">
          {choixScenario(M.reference, reference, "reference", "data-studio-comparaison-reference")}
          {choixScenario(M.compare, compare, "compare", "data-studio-comparaison-compare")}
        </div>
        <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={M.titre}>
          <table className="studio-economie-table">
            <thead>
              <tr>
                <th scope="col">{M.colCategorie}</th><th scope="col" translate="no">{sa.nom}</th><th scope="col" translate="no">{sb.nom}</th>
                <th scope="col">{M.colEcart}</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((k) => (
                <tr key={k} data-studio-comparaison-total={k}>
                  <td><Etiquette texte={M.colCategorie} /><strong>{CATEGORIES[k]}</strong></td>
                  <td><Etiquette texte={<span translate="no">{sa.nom}</span>} /><Montant valeur={c.reference.totaux[k]} devise={devise} /></td>
                  <td><Etiquette texte={<span translate="no">{sb.nom}</span>} /><Montant valeur={c.compare.totaux[k]} devise={devise} /></td>
                  <td data-studio-comparaison-ecart><Etiquette texte={M.colEcart} /><Montant valeur={c.totaux[k]} devise={devise} /></td>
                </tr>
              ))}
              <tr data-studio-comparaison-couverture>
                <td><Etiquette texte={M.colCategorie} /><strong>{M.couverture}</strong></td>
                <td><Etiquette texte={<span translate="no">{sa.nom}</span>} /><span translate="no">{c.reference.couverture.valorises} / {c.reference.couverture.comptes}</span></td>
                <td><Etiquette texte={<span translate="no">{sb.nom}</span>} /><span translate="no">{c.compare.couverture.valorises} / {c.compare.couverture.comptes}</span></td>
                <td data-studio-comparaison-ecart><Etiquette texte={M.colEcart} />{ecartCouverture(c.couverture)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        </SectionPliee>
      </section>
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-comparaison-postes>
        <SectionPliee titre={M.postes} resume={rPostes.texte} resumeHorsTraduction {...sectionPostes}>
        {c.postes.length === 0 ? <p>{M.aucunEcart}</p> : (
          <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={M.postes}>
            <table className="studio-economie-table">
              <thead>
                <tr>
                  <th scope="col">{M.colPoste}</th><th scope="col" translate="no">{sa.nom}</th><th scope="col" translate="no">{sb.nom}</th>
                  <th scope="col">{M.colEcart}</th><th scope="col">{M.colCause}</th>
                </tr>
              </thead>
              <tbody>
                {c.postes.map((e) => (
                  <tr key={e.poste} data-studio-comparaison-poste={e.poste}>
                    <td><Etiquette texte={M.colPoste} /><strong translate="no">{e.libelle}</strong></td>
                    <td><Etiquette texte={<span translate="no">{sa.nom}</span>} /><Cote ligne={e.reference} poste={postesA.get(e.poste)} devise={devise} /></td>
                    <td><Etiquette texte={<span translate="no">{sb.nom}</span>} /><Cote ligne={e.compare} poste={postesB.get(e.poste)} devise={devise} /></td>
                    <td><Etiquette texte={M.colEcart} /><Montant valeur={e.ecart} devise={devise} /></td>
                    <td data-studio-comparaison-origine>
                      <Etiquette texte={M.colCause} />
                      {e.origines.map((o, i) => {
                        const t = origineAffichee(o, LANGUE, format);
                        return <span key={i} className="studio-economie-motif" translate={t.chiffre ? "no" : undefined}>{t.texte}</span>;
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </SectionPliee>
      </section>
      <Sensibilites document={document} valeurs={valeurs} sensibilites={sensibilites} modifier={modifier} devise={devise} />
    </>
  );
}

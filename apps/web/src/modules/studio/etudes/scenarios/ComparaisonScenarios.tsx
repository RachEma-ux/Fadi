import type { ReactNode } from "react";
import { LOCALE } from "../../../../lib/i18n";
import { MESSAGES_ECONOMIE as E } from "../economie/messages";
import {
  comparerScenarios, scenarioVide, type CompatibiliteSite, type SaisieExploratoire,
} from "./comparaison-scenarios";
import type { LectureProjet } from "./lectures-projet";
import type { LimiteProjet } from "./limite-projet";
import { DEUX_POINTS, MESSAGES_SCENARIOS as M } from "./messages";
import { MotifDeLimite, SourceDeLimite } from "./SourceDeLimite";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });
const NOMBRE_SIGNE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4, signDisplay: "exceptZero" });

function Valeur({ nombre, unite, signee = false }: { nombre: number | null; unite: string; signee?: boolean }) {
  return nombre === null ? M.nonEvaluee : (
    <span translate="no">{(signee ? NOMBRE_SIGNE : NOMBRE).format(nombre)}{" "}{unite}</span>
  );
}

function Compatibilite({ site, limite }: { site: CompatibiliteSite; limite: LectureProjet<LimiteProjet> }) {
  if (site.etat === "non-evaluee") {
    const motifs = {
      emprise: M.empriseInvalide, limite: <MotifDeLimite lecture={limite} />, incomparable: M.critereIncomparable,
    } as const;
    return <><span>{M.nonEvaluee}</span><br /><small>{motifs[site.motif]}</small></>;
  }
  return (
    <>
      {site.etat === "compatible" ? M.compatible : M.incompatible}<br />
      {limite.type === "lu" && limite.valeur.etat === "attestee" ? <SourceDeLimite limite={limite.valeur} /> : (
        <small>
          <span>{M.source}</span>{DEUX_POINTS}<span translate="no">{site.critere.source}</span>
          {" / "}<span>{M.revision}</span>{" "}<span translate="no">{site.critere.revision}</span>
        </small>
      )}
    </>
  );
}

interface EditionScenarioProps {
  identifiant: "A" | "B";
  saisie: SaisieExploratoire;
  changer: (saisie: SaisieExploratoire) => void;
}

function EditionScenario({ identifiant, saisie, changer }: EditionScenarioProps) {
  const champ = (cle: "nom" | "usage" | "emprise" | "devise" | "taux", titre: string, maximum: number, nombre = false) => (
    <label>
      {titre}
      <input
        maxLength={maximum}
        inputMode={nombre ? "decimal" : undefined}
        value={saisie[cle]}
        data-studio-comparaison-champ={cle}
        onChange={e => changer({ ...saisie, [cle]: e.currentTarget.value })}
      />
    </label>
  );

  return (
    <fieldset className="studio-s03-scenario" data-studio-comparaison-scenario={identifiant}>
      <legend>{identifiant === "A" ? M.scenarioA : M.scenarioB}</legend>
      {champ("nom", M.nomHypothese, 120)}
      {champ("usage", M.usageHypothese, 120)}
      <label>
        {M.objectifHypothese}
        <textarea
          maxLength={500}
          value={saisie.objectif}
          data-studio-comparaison-champ="objectif"
          onChange={e => changer({ ...saisie, objectif: e.currentTarget.value })}
        />
      </label>
      {champ("emprise", M.empriseHypothese, 32, true)}
      {champ("devise", E.devise, 3)}
      <label>
        {E.periode}
        <select
          value={saisie.periode}
          data-studio-comparaison-champ="periode"
          onChange={e => {
            const periode = e.currentTarget.value;
            changer({ ...saisie, periode: periode === "mois" || periode === "annee" ? periode : "" });
          }}
        >
          <option value="">{E.choix}</option>
          <option value="mois">{E.mois}</option>
          <option value="annee">{E.annee}</option>
        </select>
      </label>
      {champ("taux", E.taux, 32, true)}
      {saisie.flux.map((flux, i) => (
        <label key={i}>
          <span><span>{E.flux}</span>{" "}<span translate="no">{i}</span></span>
          <input
            maxLength={32}
            inputMode="decimal"
            value={flux}
            data-studio-comparaison-flux={i}
            onChange={e => {
              const valeur = e.currentTarget.value;
              changer({ ...saisie, flux: saisie.flux.map((ancien, j) => j === i ? valeur : ancien) });
            }}
          />
        </label>
      ))}
      <p>{E.fluxInfo}</p>
      <div className="studio-s03-actions">
        <button type="button" disabled={saisie.flux.length >= 61} onClick={() => changer({ ...saisie, flux: [...saisie.flux, ""] })}>
          {E.ajouter}
        </button>
        <button type="button" disabled={saisie.flux.length <= 2} onClick={() => changer({ ...saisie, flux: saisie.flux.slice(0, -1) })}>
          {E.retirer}
        </button>
        <button type="button" onClick={() => changer(scenarioVide())}>{E.effacer}</button>
      </div>
    </fieldset>
  );
}

function TexteHypothese({ texte }: { texte: string }) {
  return texte.trim() ? <span translate="no">{texte.trim()}</span> : <span>{M.nonRenseigne}</span>;
}

function TableauComparaison({ resultat, limite }: { resultat: ReturnType<typeof comparerScenarios>; limite: LectureProjet<LimiteProjet> }) {
  const { gauche, droite, cadreCommun, ecartVan, ecartTri } = resultat;
  const lignes: readonly { cle: string; titre: string; a: ReactNode; b: ReactNode; ecart: ReactNode }[] = [
    { cle: "nom", titre: M.nom, a: <TexteHypothese texte={gauche.saisie.nom} />, b: <TexteHypothese texte={droite.saisie.nom} />, ecart: M.hypothese },
    { cle: "usage", titre: M.usage, a: <TexteHypothese texte={gauche.saisie.usage} />, b: <TexteHypothese texte={droite.saisie.usage} />, ecart: M.hypothese },
    { cle: "objectif", titre: M.objectif, a: <TexteHypothese texte={gauche.saisie.objectif} />, b: <TexteHypothese texte={droite.saisie.objectif} />, ecart: M.hypothese },
    { cle: "emprise", titre: M.emprise, a: <Valeur nombre={gauche.emprise} unite="m²" />, b: <Valeur nombre={droite.emprise} unite="m²" />, ecart: M.hypothese },
    { cle: "site", titre: M.compatibilite, a: <Compatibilite site={gauche.site} limite={limite} />, b: <Compatibilite site={droite.site} limite={limite} />, ecart: M.limite },
    {
      cle: "van", titre: E.van,
      a: <Valeur nombre={gauche.van} unite={gauche.finance.devise} />,
      b: <Valeur nombre={droite.van} unite={droite.finance.devise} />,
      ecart: cadreCommun ? <Valeur nombre={ecartVan} unite={gauche.finance.devise} signee /> : M.cadreIncomplet,
    },
    {
      cle: "tri", titre: E.tri,
      a: <Valeur nombre={gauche.triPourcent} unite="%" />, b: <Valeur nombre={droite.triPourcent} unite="%" />,
      ecart: cadreCommun ? <Valeur nombre={ecartTri} unite="pts" signee /> : M.cadreIncomplet,
    },
  ];
  return (
    <>
      <p className="studio-s03-indication-mobile">{M.defiler}</p>
      <div className="studio-s03-table" role="region" aria-label={M.resultats} tabIndex={0}>
        <table data-studio-comparaison-resultats>
          <caption><span>{M.legende}</span></caption>
          <thead>
            <tr>
              <th scope="col">{M.critere}</th><th scope="col">{M.scenarioA}</th>
              <th scope="col">{M.scenarioB}</th><th scope="col">{M.ecartSource}</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map(({ cle, titre, a, b, ecart }) => (
              <tr key={cle} data-studio-comparaison-ligne={cle}>
                <th scope="row">{titre}</th><td>{a}</td><td>{b}</td><td>{ecart}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface ComparaisonScenariosProps {
  scenarioA: SaisieExploratoire;
  scenarioB: SaisieExploratoire;
  changerA: (saisie: SaisieExploratoire) => void;
  changerB: (saisie: SaisieExploratoire) => void;
  limite: LectureProjet<LimiteProjet>;
  afficher: boolean;
  comparer: () => void;
}

export function ComparaisonScenarios({ scenarioA, scenarioB, changerA, changerB, limite, afficher, comparer }: ComparaisonScenariosProps) {
  // Seule une limite attestée se compare ; sinon le tableau dit pourquoi, avec la phrase du volet « Site du projet ».
  const retenue = limite.type === "lu" && limite.valeur.etat === "attestee" ? limite.valeur : null;
  const resultat = afficher ? comparerScenarios(scenarioA, scenarioB, retenue && {
    nature: "emprise-au-sol-maximale", unite: "m2", maximum: retenue.maximum, source: `${retenue.document}, ${retenue.reference}`,
    revision: retenue.publication, qualifie: true,
  }) : null;
  return (
    <section className="studio-s03-comparaison" data-studio-comparaison-scenarios>
      <h3>{M.exploratoires}</h3>
      <p>{M.projetLocal}</p>
      <div className="studio-s03-scenarios">
        <EditionScenario identifiant="A" saisie={scenarioA} changer={changerA} />
        <EditionScenario identifiant="B" saisie={scenarioB} changer={changerB} />
      </div>
      <button type="button" className="studio-bouton-principal" data-studio-comparer onClick={comparer}>{M.comparer}</button>
      <p role="status">{resultat && M.comparaisonAffichee}</p>
      {resultat && <TableauComparaison resultat={resultat} limite={limite} />}
    </section>
  );
}

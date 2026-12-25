import { CONTRAINTES_MAX } from "@parcours/domain-model";
import { useId, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { NOMBRES } from "../../../lib/i18n";
import { ChoixCouche } from "./CriteresEtPoids";
import { MComparaison } from "./messages";
import {
  CONTROLE_SEUIL, contrainteVide, controlerContrainte, lireNombre, METHODE_PART_COUVERTE, seuilExtreme,
  type LigneContrainte, type SaisieCriteres,
} from "./saisie-criteres";
import { SectionPliee } from "./SectionPliee";
import { coucheDe, type LectureSources } from "./variantes-client";
import "./criteres-et-poids.css";
import "./contraintes-dures.css";

const M = MComparaison.contraintes;
const entier = new Intl.NumberFormat(NOMBRES);
const seuilLu = new Intl.NumberFormat(NOMBRES, { maximumSignificantDigits: 17 });
const remplir = (message: string, valeur: string) => message.replace("{0}", valeur);

export type EtatContrainte = "echouee" | "non_evaluee" | "satisfaite" | "sans_objet";

/** Ce que la révision lue sait d'une contrainte, pour chaque variante. */
export interface LectureContrainte {
  etats: readonly EtatContrainte[];
  resultats: readonly ReactNode[];
  /** Une mesure scellée prouve que la source renseigne toute la zone d'étude. */
  couverte: boolean;
}

/** Les deux premiers états présents et leur nombre, sur une ligne : ce qui échoue ou manque passe avant le reste. */
function comptes(etats: readonly EtatContrainte[]): string[] {
  return ([["echouee", M.echouees], ["non_evaluee", M.nonEvaluees], ["satisfaite", M.satisfaites], ["sans_objet", M.sansObjet]] as const)
    .flatMap(([etat, message]) => {
      const nombre = etats.filter(e => e === etat).length;
      return nombre ? [remplir(message, entier.format(nombre))] : [];
    }).slice(0, 2);
}

const enErreur = (ligne: LigneContrainte) => Object.keys(controlerContrainte(ligne)).length > 0;

/** `lectures` ne porte que les contraintes inchangées depuis la révision lue. */
export function resumeContraintes(lignes: readonly LigneContrainte[], lectures: ReadonlyMap<string, LectureContrainte>): string {
  const gardees = lignes.filter(ligne => !ligne.retire);
  if (!gardees.length) return M.aucune;
  const aCorriger = gardees.filter(enErreur).length;
  if (aCorriger) return remplir(MComparaison.criteres.nombreACorriger, entier.format(aCorriger));
  // Une contrainte sans lecture compte une fois : aucune variante ne l'a encore évaluée.
  return comptes(gardees.flatMap(({ id }): readonly EtatContrainte[] => {
    const etats = lectures.get(id)?.etats;
    return etats?.length ? etats : ["non_evaluee"];
  })).join(" · ");
}

function resumeLigne(ligne: LigneContrainte, lecture: LectureContrainte | undefined): string {
  if (ligne.retire) return MComparaison.criteres.retire;
  const erreurs = controlerContrainte(ligne);
  if (enErreur(ligne)) {
    const champ = erreurs.couche ? MComparaison.mesure.couche : erreurs.condition ? M.condition : M.seuil;
    return `${MComparaison.criteres.aCorriger} · ${champ}`;
  }
  const etat = comptes(lecture?.etats ?? [])[0] ?? M.nonEvaluee;
  const seuil = lireNombre(ligne.seuil);
  return ligne.condition && seuil !== undefined
    ? `${remplir(M.seuils[ligne.condition], seuilLu.format(seuil))} · ${etat}` : etat;
}

function EditeurContrainte({ ligne, sources, couverte, changer }: {
  ligne: LigneContrainte;
  sources: Extract<LectureSources, { etat: "prete" }>["sources"];
  couverte: boolean;
  changer: (ligne: LigneContrainte) => void;
}) {
  const id = useId();
  const erreurs = controlerContrainte(ligne);
  const { definition: _definition, ...sansDefinition } = ligne;
  const invalide = (champ: "condition" | "seuil") => ({
    "aria-describedby": `${id}-${champ}`, ...(erreurs[champ] ? { "aria-invalid": true } : {}),
  });
  return <>
    <div className="as-critere-large">
      <ChoixCouche definition={ligne.definition} couches={sources.couches} couverte={couverte} absence={M.couvertureAbsente}
        erreur={erreurs.couche && M.erreurs.couche}
        changer={definition => changer({ ...sansDefinition, ...(definition ? { definition } : {}) })} />
    </div>
    <div>
      <label>
        {M.condition}
        <select value={ligne.condition} {...(erreurs.condition ? invalide("condition") : {})}
          onChange={event => changer({ ...ligne, condition: event.target.value as LigneContrainte["condition"] })}>
          <option value="">{M.conditionAbsente}</option>
          <option value="<=">{M.conditions["<="]}</option>
          <option value=">=">{M.conditions[">="]}</option>
        </select>
      </label>
      {erreurs.condition && <small className="as-critere-erreur" id={`${id}-condition`}>{M.erreurs.condition}</small>}
    </div>
    <div>
      <label>
        {M.seuil}
        <input type="text" inputMode="decimal" value={ligne.seuil} {...invalide("seuil")}
          onChange={event => changer({ ...ligne, seuil: event.target.value })} />
      </label>
      {erreurs.seuil
        ? <small className="as-critere-erreur" id={`${id}-seuil`}>{M.erreurs.seuil}</small>
        : <small id={`${id}-seuil`}>{!seuilExtreme(ligne) ? M.aideSeuil : ligne.condition === "<=" ? M.aideContact : M.aideBord}</small>}
    </div>
  </>;
}

export function ContraintesDures({ saisie, lectures, lectureSeule, sources, relire, modifier, ouverte, pied }: {
  saisie: SaisieCriteres;
  lectures: ReadonlyMap<string, LectureContrainte>;
  lectureSeule: boolean;
  sources: LectureSources;
  relire: () => void;
  modifier: (saisie: SaisieCriteres) => void;
  /** Un enregistrement vient d'être demandé d'ici. */
  ouverte: boolean;
  pied: ReactNode;
}) {
  const [nouvelle, setNouvelle] = useState<string | null>(null);
  const { contraintes } = saisie;
  const id = useId();
  const pleine = contraintes.filter(ligne => !ligne.retire).length >= CONTRAINTES_MAX;
  const lues = sources.etat === "prete" ? sources.sources : null;
  const admise = [METHODE_PART_COUVERTE, CONTROLE_SEUIL].every(methode => lues?.methodes.includes(methode));
  const changer = (ligne: LigneContrainte) =>
    modifier({ ...saisie, contraintes: contraintes.map(autre => autre.id === ligne.id ? ligne : autre) });

  return <SectionPliee titre={M.titre} resume={resumeContraintes(contraintes, lectures)} ouverte={ouverte}>
    <div className="as-criteres" data-testid="studio05-contraintes-dures">
      <p>{M.aide}</p>
      {sources.etat === "chargement" && <p role="status">{MComparaison.sources.chargement}</p>}
      {sources.etat === "erreur" && <p>
        <span role="alert">{MComparaison.sources.erreur}</span>{" "}
        <button type="button" onClick={relire}>{MComparaison.sources.reessayer}</button>
      </p>}
      {lues && !admise && <p>{M.indisponible}</p>}
      {contraintes.length > 0 && <div className="as-sections-pliees">
        {contraintes.map((ligne, index) => {
          const couche = lues && coucheDe(ligne.definition, lues.couches);
          const lecture = lectures.get(ligne.id);
          return <SectionPliee key={ligne.id} ouverte={ligne.id === nouvelle} resume={resumeLigne(ligne, lecture)}
            titre={couche ? <span translate="no">{couche.titre} · {couche.libelle}</span>
              : remplir(M.sansTitre, entier.format(index + 1))}>
            {!ligne.retire && <fieldset className="as-critere-saisie" disabled={lectureSeule}>
              <div className="as-critere-champs">
                {ligne.autre ? <p className="as-critere-large">{M.autre}</p>
                  : lues && <EditeurContrainte ligne={ligne} sources={lues} couverte={lecture?.couverte ?? false} changer={changer} />}
                {lecture?.resultats.length
                  ? <ul className="as-critere-large as-contrainte-resultats">
                    {lecture.resultats.map((resultat, i) => <li key={i}>{resultat}</li>)}
                  </ul>
                  : !ligne.autre && <p className="as-critere-large"><b>{M.nonEvaluee}</b>{" "}
                    <span>{MComparaison.mesure.lancement}</span>{" "}<span>{MComparaison.criteres.valeurNonSaisie}</span></p>}
              </div>
            </fieldset>}
            {!lectureSeule && <button type="button" disabled={ligne.retire && pleine} onClick={() => changer({ ...ligne, retire: !ligne.retire })}>
              {ligne.retire ? M.retablir : M.retirer}
            </button>}
          </SectionPliee>;
        })}
      </div>}
      {!lectureSeule && <>
        <button type="button" className="as-critere-ajout" disabled={!admise || pleine} aria-describedby={pleine ? id : undefined} onClick={() => {
          const id = crypto.randomUUID();
          setNouvelle(id);
          modifier({ ...saisie, contraintes: [...contraintes, contrainteVide(id)] });
        }}><Icon name="plus" size={16} />{M.ajouter}</button>
        {pleine && <p role="status" id={id}>{remplir(M.maximum, String(CONTRAINTES_MAX))}</p>}
        {pied}
      </>}
    </div>
  </SectionPliee>;
}

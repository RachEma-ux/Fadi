import { CRITERES_MAX, type RevisionEtude } from "@parcours/domain-model";
import { useId, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { LANGUE, NOMBRES } from "../../../lib/i18n";
import { MComparaison } from "./messages";
import {
  controlerLigne, INTITULE_MAX, ligneVide, lirePoids, METHODE_PART_COUVERTE, placeRestante, totalPoids,
  type ChampCritere, type LigneCritere, type SaisieCriteres,
} from "./saisie-criteres";
import { SectionPliee } from "./SectionPliee";
import { coucheDe, definitionDeCouche, type CoucheMesurable, type LectureSources } from "./variantes-client";
import "./criteres-et-poids.css";

const M = MComparaison.criteres;
const entier = new Intl.NumberFormat(NOMBRES);
const PART = new Intl.NumberFormat(NOMBRES, { style: "percent", maximumFractionDigits: 2 });
/** Part dans une phrase traduite : nombre en français, que la traduction convertit ; « 25 % » en français, « 25% » en anglais. */
export const pourcentage = (part: number): string => (LANGUE === "fr" ? PART.format(part) : PART.format(part).replace(/\s%$/, "%"));

export interface EnregistrementEtude {
  message: string | null;
  occupe: boolean;
  bloque: boolean;
  /** Une révision passée est ouverte. */
  ancienne: boolean;
  /** Révision enregistrée de l'étude ouverte ; `null` tant qu'elle n'est pas enregistrée. */
  revision: number | null;
  /** Le brouillon diffère de cette révision. */
  modifiee: boolean;
  /** Il porte, hors des textes de « Cadrer », un contenu que cette révision (ou une étude vierge) n'a pas. */
  fondModifie: boolean;
}

/** Ce que la révision lue sait d'un critère : évalué pour chaque variante, et ses valeurs mesurées. */
export interface LectureCritere {
  evalue: boolean;
  valeurs: ReactNode[];
  /** Mesures refusées au dernier enregistrement, avec leur motif. */
  refus: ReactNode[];
  /** Couverture constatée par une preuve scellée, pour la mesure affichée. */
  couverte: boolean;
}

function remplir(message: string, ...valeurs: string[]): string {
  return valeurs.reduce((texte, valeur, i) => texte.replace(`{${i}}`, valeur), message);
}

function resumePoids(ligne: LigneCritere, lignes: readonly LigneCritere[]): string {
  const points = lirePoids(ligne.poids[0]);
  if (points === undefined) return M.poidsNonSaisi;
  const { total, nonSaisis } = totalPoids(lignes, 0);
  // Une part calculée sur un total incomplet tromperait : elle attend que tous les poids soient saisis.
  return !total || nonSaisis > 0
    ? remplir(M.points, entier.format(points))
    : remplir(M.part, entier.format(points), entier.format(total), pourcentage(points / total));
}

function resumeLigne(ligne: LigneCritere, lignes: readonly LigneCritere[], evalue: boolean): string {
  if (ligne.retire) return M.retire;
  const champ = Object.keys(controlerLigne(ligne))[0] as ChampCritere | undefined;
  if (champ) return `${M.aCorriger} · ${M.champs[champ]}`;
  return `${evalue ? M.evalue : MComparaison.nonEvalue} · ${resumePoids(ligne, lignes)}`;
}

export function resumeCriteres(lignes: readonly LigneCritere[], evalues: ReadonlySet<string>): string {
  const gardees = lignes.filter(ligne => !ligne.retire);
  if (!gardees.length) return M.aucun;
  const aCorriger = gardees.filter(ligne => Object.keys(controlerLigne(ligne)).length > 0).length;
  const nonEvalues = gardees.filter(ligne => !evalues.has(ligne.id)).length;
  const { total, nonSaisis } = totalPoids(gardees, 0);
  const etat = aCorriger ? remplir(M.nombreACorriger, entier.format(aCorriger))
    : nonEvalues ? remplir(MComparaison.preuves.nonEvaluees, entier.format(nonEvalues))
    : remplir(MComparaison.preuves.evaluees, entier.format(gardees.length));
  const poids = nonSaisis ? remplir(M.poidsNonSaisis, entier.format(nonSaisis))
    : remplir(M.total, entier.format(total ?? 0));
  return `${etat} · ${poids}`;
}

/** Le maximum se lit avant d'être atteint ; au-delà (étude plus ancienne), ce qu'il faut retirer pour enregistrer. */
export function phraseMaximum(m: { maximum: string; maximumAtteint: string; maximumDepasse: string }, maximum: number, place: number): string {
  return place > 0 ? remplir(m.maximum, String(maximum))
    : place === 0 ? remplir(m.maximumAtteint, String(maximum))
      : remplir(m.maximumDepasse, String(maximum - place), String(maximum), String(-place));
}

function TotalJeu({ titre, lignes, jeu }: { titre: string; lignes: readonly LigneCritere[]; jeu: 0 | 1 }) {
  const { total, nonSaisis } = totalPoids(lignes, jeu);
  return <div>
    <dt>{titre}</dt>
    <dd>
      <span>{total === null ? MComparaison.total.absent
        : total === 0 ? MComparaison.total.nul : remplir(MComparaison.total.declare, entier.format(total))}</span>
      {total !== null && nonSaisis > 0 && <>{" "}<span>{remplir(M.nonComptes, entier.format(nonSaisis))}</span></>}
    </dd>
  </div>;
}

/** Choix d'une couche à sa version exacte. Une version retenue et devenue illisible reste affichée, sans être remplacée. */
export function ChoixCouche({ definition, couches, couverte, absence, erreur, changer }: {
  definition: RevisionEtude | undefined;
  couches: readonly CoucheMesurable[];
  /** Une preuve scellée a constaté que la source renseigne toute la zone d'étude. */
  couverte: boolean;
  absence: string;
  erreur: string | undefined;
  changer: (definition: RevisionEtude | undefined) => void;
}) {
  const D = MComparaison.mesure;
  const id = useId();
  const couche = coucheDe(definition, couches);
  return <>
    <label>
      {D.couche}
      <select value={couche?.id ?? (definition ? "retenue" : "")}
        {...(erreur ? { "aria-invalid": true, "aria-describedby": id } : {})}
        onChange={event => {
          const choisie = couches.find(c => c.id === event.target.value);
          changer(choisie && definitionDeCouche(choisie));
        }}>
        <option value="">{D.choisirCouche}</option>
        {definition && !couche && <option value="retenue">{D.coucheRetenue}</option>}
        {couches.map(c => <option key={c.id} value={c.id} translate="no">{c.titre} · {c.libelle}</option>)}
      </select>
    </label>
    {erreur && <small className="as-critere-erreur" id={id}>{erreur}</small>}
    {couche && <small>{couverte ? D.couvertureComplete : couche.couverte ? D.couvertureDeclaree : absence}</small>}
  </>;
}

function EditeurMesure({ ligne, sources, relire, couverte, changer }: {
  ligne: LigneCritere;
  sources: LectureSources;
  relire: () => void;
  couverte: boolean;
  changer: (ligne: LigneCritere) => void;
}) {
  const D = MComparaison.mesure;
  if (sources.etat !== "prete") {
    return sources.etat === "erreur"
      ? <p><span role="alert">{MComparaison.sources.erreur}</span>{" "}
        <button type="button" onClick={relire}>{MComparaison.sources.reessayer}</button></p>
      : <p role="status">{MComparaison.sources.chargement}</p>;
  }
  const { couches, methodes } = sources.sources;
  const admise = methodes.includes(METHODE_PART_COUVERTE);
  const erreur = controlerLigne(ligne).couche;
  const { definition: _definition, ...sansDefinition } = ligne;
  return <div className="as-critere-champs">
    <div className={ligne.mesure ? undefined : "as-critere-large"}>
      <label>
        {D.methode}
        <select value={ligne.mesure ? METHODE_PART_COUVERTE : ""} disabled={!admise && !ligne.mesure}
          onChange={event => changer({ ...sansDefinition, mesure: event.target.value !== "" })}>
          <option value="">{admise || ligne.mesure ? D.aucuneMethode : D.methodeIndisponible}</option>
          {(admise || ligne.mesure) && <option value={METHODE_PART_COUVERTE}>{D.partCouverte}</option>}
        </select>
      </label>
      {!admise && <small>{D.aideIndisponible}</small>}
    </div>
    {ligne.mesure && <div>
      <ChoixCouche definition={ligne.definition} couches={couches} couverte={couverte} absence={D.couvertureAbsente}
        erreur={erreur && M.erreurs[erreur]} changer={definition => changer({ ...sansDefinition, ...(definition ? { definition } : {}) })} />
    </div>}
  </div>;
}

function EditeurCritere({ ligne, nouveau, lecture, sources, relire, changer }: {
  ligne: LigneCritere;
  nouveau: boolean;
  lecture: LectureCritere | undefined;
  sources: LectureSources;
  relire: () => void;
  changer: (ligne: LigneCritere) => void;
}) {
  const id = useId();
  const erreurs = controlerLigne(ligne);
  const aide = (champ: ChampCritere) => {
    const motif = erreurs[champ];
    return motif && <small className="as-critere-erreur" id={`${id}-${champ}`}>{M.erreurs[motif]}</small>;
  };
  const invalide = (champ: ChampCritere) => erreurs[champ]
    ? { "aria-invalid": true, "aria-describedby": `${id}-${champ}` } : {};
  const champ = (cle: "unite" | "bas" | "haut") => <div>
    <label>
      {M.champs[cle]}
      <input type="text" inputMode={cle === "unite" ? "text" : "decimal"} value={ligne[cle]} {...invalide(cle)}
        onChange={event => changer({ ...ligne, [cle]: event.target.value })} />
    </label>
    {aide(cle)}
  </div>;
  const poids = (jeu: 0 | 1) => {
    const cle = jeu === 0 ? "poids1" : "poids2";
    return <div>
      <label>
        {jeu === 0 ? M.poids1 : M.poids2}
        <input type="text" inputMode="numeric" value={ligne.poids[jeu]} {...invalide(cle)}
          onChange={event => changer({
            ...ligne, poids: jeu === 0 ? [event.target.value, ligne.poids[1]] : [ligne.poids[0], event.target.value],
          })} />
      </label>
      {jeu === 1 && <small>{M.aidePoids2}</small>}
      {aide(cle)}
    </div>;
  };

  return <div className="as-critere-champs">
    <div className="as-critere-large">
      <label>
        {M.champs.intitule}
        <input type="text" maxLength={INTITULE_MAX} value={ligne.intitule} autoFocus={nouveau} {...invalide("intitule")}
          onChange={event => changer({ ...ligne, intitule: event.target.value })} />
      </label>
      {aide("intitule")}
    </div>
    {(ligne.mesure || !ligne.definition) && <fieldset className="as-critere-large">
      <legend>{MComparaison.mesure.titre}</legend>
      <EditeurMesure ligne={ligne} sources={sources} relire={relire} changer={changer} couverte={lecture?.couverte ?? false} />
    </fieldset>}
    {poids(0)}
    {poids(1)}
    <fieldset className="as-critere-large">
      <legend>{M.repere}</legend>
      <div className="as-critere-champs">
        <div>
          <label>
            {M.champs.sens}
            <select value={ligne.sens} {...invalide("sens")}
              onChange={event => changer({ ...ligne, sens: event.target.value as LigneCritere["sens"] })}>
              <option value="">{M.sensAbsent}</option>
              <option value="maximiser">{MComparaison.reperes.maximiser}</option>
              <option value="minimiser">{MComparaison.reperes.minimiser}</option>
            </select>
          </label>
          {aide("sens")}
        </div>
        {ligne.mesure ? <div>
          <label>{M.champs.unite}<input type="text" value="%" readOnly /></label>
          <small>{MComparaison.mesure.unite}</small>
        </div> : champ("unite")}
        {champ("bas")}
        {champ("haut")}
      </div>
    </fieldset>
    {lecture?.valeurs.length
      ? <ul className="as-critere-large">{lecture.valeurs.map((valeur, i) => <li key={i}>{valeur}</li>)}</ul>
      : <p className="as-critere-large"><b>{MComparaison.nonEvalue}</b>{" "}
        <span>{ligne.mesure ? MComparaison.mesure.lancement : MComparaison.motifs.critere_non_relie}</span>{" "}
        <span>{M.valeurNonSaisie}</span></p>}
    {lecture && lecture.refus.length > 0 && <ul className="as-critere-large">
      {lecture.refus.map((refus, i) => <li key={i}>{refus}</li>)}
    </ul>}
  </div>;
}

export function CriteresEtPoids({ saisie, modifiee, lectures, lectureSeule, sources, relire, modifier, ouverte, pied }: {
  saisie: SaisieCriteres;
  modifiee: boolean;
  lectures: ReadonlyMap<string, LectureCritere>;
  lectureSeule: boolean;
  sources: LectureSources;
  relire: () => void;
  modifier: (saisie: SaisieCriteres) => void;
  /** Un enregistrement vient d'être demandé d'ici. */
  ouverte: boolean;
  pied: ReactNode;
}) {
  const [nouveau, setNouveau] = useState<string | null>(null);
  const { lignes } = saisie;
  const id = useId();
  const place = placeRestante(lignes, CRITERES_MAX);
  const pleine = place <= 0;
  // Une saisie en cours n'a pas encore été évaluée par le serveur.
  const evalues = new Set(modifiee ? [] : [...lectures].filter(([, lecture]) => lecture.evalue).map(([id]) => id));
  const changer = (ligne: LigneCritere) =>
    modifier({ ...saisie, lignes: lignes.map(autre => autre.id === ligne.id ? ligne : autre) });

  return <SectionPliee titre={M.titre} resume={resumeCriteres(lignes, evalues)} ouverte={ouverte}>
    <div className="as-criteres" data-testid="studio05-criteres">
      {!lignes.length && <p>{MComparaison.aucunCritere}</p>}
      {lignes.length > 0 && <>
        <p>{M.aidePoids}</p>
        {saisie.base?.format === "studio.comparison-intent/1" && !lectureSeule && <p>{M.ancienne}</p>}
        <dl className="as-comparaison-parametres">
          <TotalJeu titre={MComparaison.poids.jeu1} lignes={lignes} jeu={0} />
          {lignes.some(ligne => !ligne.retire && ligne.poids[1].trim()) &&
            <TotalJeu titre={MComparaison.poids.jeu2} lignes={lignes} jeu={1} />}
        </dl>
        <div className="as-sections-pliees">
          {lignes.map((ligne, index) => <SectionPliee key={ligne.id} ouverte={ligne.id === nouveau}
            titre={ligne.intitule.trim() ? <span translate="no">{ligne.intitule.trim()}</span>
              : remplir(MComparaison.preuves.critereSansTitre, entier.format(index + 1))}
            resume={resumeLigne(ligne, lignes, evalues.has(ligne.id))}>
            {!ligne.retire && <fieldset className="as-critere-saisie" disabled={lectureSeule}>
              <EditeurCritere ligne={ligne} nouveau={ligne.id === nouveau} lecture={lectures.get(ligne.id)}
                sources={sources} relire={relire} changer={changer} />
            </fieldset>}
            {!lectureSeule && <button type="button" disabled={ligne.retire && pleine} onClick={() => changer({ ...ligne, retire: !ligne.retire })}>
              {ligne.retire ? M.retablir : M.retirer}
            </button>}
          </SectionPliee>)}
        </div>
      </>}
      {!lectureSeule && <>
        <button type="button" className="as-critere-ajout" disabled={pleine} aria-describedby={id} onClick={() => {
          const id = crypto.randomUUID();
          setNouveau(id);
          modifier({ ...saisie, lignes: [...lignes, ligneVide(id)] });
        }}><Icon name="plus" size={16} />{M.ajouter}</button>
        <p role="status" id={id}>{phraseMaximum(M, CRITERES_MAX, place)}</p>
        {(modifiee || lignes.length > 0) && pied}
      </>}
    </div>
  </SectionPliee>;
}

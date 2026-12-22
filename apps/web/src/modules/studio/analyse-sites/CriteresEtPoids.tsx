import { useId, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { LOCALE } from "../../../lib/i18n";
import { MComparaison, MESSAGES_PERSISTANCE } from "./messages";
import {
  controlerLigne, INTITULE_MAX, ligneVide, lirePoids, saisieModifiee, saisieValide, totalPoids,
  type ChampCritere, type LigneCritere, type SaisieCriteres,
} from "./saisie-criteres";
import { SectionPliee } from "./SectionPliee";
import "./criteres-et-poids.css";

const M = MComparaison.criteres;
const entier = new Intl.NumberFormat(LOCALE);
const pourcentage = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 2 });

export interface EnregistrementEtude {
  message: string | null;
  occupe: boolean;
  bloque: boolean;
}

/** Ce que la révision lue sait d'un critère : évalué pour chaque variante, et ses valeurs mesurées. */
export interface LectureCritere {
  evalue: boolean;
  valeurs: ReactNode[];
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
    : remplir(M.part, entier.format(points), entier.format(total), pourcentage.format(points / total));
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

function EditeurCritere({ ligne, nouveau, lecture, changer }: {
  ligne: LigneCritere;
  nouveau: boolean;
  lecture: LectureCritere | undefined;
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
        {champ("unite")}
        {champ("bas")}
        {champ("haut")}
      </div>
    </fieldset>
    {lecture?.valeurs.length
      ? <ul className="as-critere-large">{lecture.valeurs.map((valeur, i) => <li key={i}>{valeur}</li>)}</ul>
      : <p className="as-critere-large"><b>{MComparaison.nonEvalue}</b>{" "}<span>{MComparaison.motifs.critere_non_relie}</span>{" "}
        <span>{M.valeurNonSaisie}</span></p>}
  </div>;
}

export function CriteresEtPoids({ saisie, lectures, lectureSeule, modifier, enregistrement, enregistre, enregistrer }: {
  saisie: SaisieCriteres;
  lectures: ReadonlyMap<string, LectureCritere>;
  lectureSeule: boolean;
  /** `null` : retour à la dernière révision lue. */
  modifier: (saisie: SaisieCriteres | null) => void;
  enregistrement: EnregistrementEtude;
  /** Un enregistrement vient d'être demandé d'ici. */
  enregistre: boolean;
  enregistrer: () => void;
}) {
  const [nouveau, setNouveau] = useState<string | null>(null);
  const { lignes } = saisie;
  const modifiee = saisieModifiee(saisie);
  const valide = saisieValide(saisie);
  // Une saisie en cours n'a pas encore été évaluée par le serveur.
  const evalues = new Set(modifiee ? [] : [...lectures].filter(([, lecture]) => lecture.evalue).map(([id]) => id));
  const changer = (ligne: LigneCritere) =>
    modifier({ ...saisie, lignes: lignes.map(autre => autre.id === ligne.id ? ligne : autre) });
  const statut = enregistrement.occupe ? MESSAGES_PERSISTANCE.operation
    : !modifiee ? enregistre ? MESSAGES_PERSISTANCE.enregistre : M.inchange
    : !valide ? M.corriger
    : enregistrement.message ?? M.nonEnregistre;

  return <SectionPliee titre={M.titre} resume={resumeCriteres(lignes, evalues)} ouverte={enregistre}>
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
              <EditeurCritere ligne={ligne} nouveau={ligne.id === nouveau} lecture={lectures.get(ligne.id)} changer={changer} />
            </fieldset>}
            {!lectureSeule && <button type="button" onClick={() => changer({ ...ligne, retire: !ligne.retire })}>
              {ligne.retire ? M.retablir : M.retirer}
            </button>}
          </SectionPliee>)}
        </div>
      </>}
      {!lectureSeule && <>
        <button type="button" className="as-critere-ajout" onClick={() => {
          const id = crypto.randomUUID();
          setNouveau(id);
          modifier({ ...saisie, lignes: [...lignes, ligneVide(id)] });
        }}><Icon name="plus" size={16} />{M.ajouter}</button>
        {(modifiee || lignes.length > 0) && <div className="as-criteres-pied">
          <span role="status">{statut}</span>
          {modifiee && <button type="button" disabled={enregistrement.occupe} onClick={() => modifier(null)}>{M.revenir}</button>}
          <button type="button" className="as-primary"
            disabled={!modifiee || !valide || enregistrement.occupe || enregistrement.bloque}
            onClick={enregistrer}>{MESSAGES_PERSISTANCE.enregistrer}</button>
        </div>}
      </>}
    </div>
  </SectionPliee>;
}

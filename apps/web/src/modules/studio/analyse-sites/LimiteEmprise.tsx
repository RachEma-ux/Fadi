import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { apiRequest } from "../../../lib/api";
import { LANGUE, NOMBRES } from "../../../lib/i18n";
import type { EnregistrementEtude } from "./CriteresEtPoids";
import type { VersionLiee } from "./PersistanceEtude";
import { SectionPliee } from "./SectionPliee";
import { champsDe, erreursLimite, lireLimite, memesChamps, type ErreurLimite, type LectureLimite, type SaisieLimite } from "./limite-emprise";
import { adresseAnalyse } from "./navigation";

const M = {
  titre: "Limite d’emprise au sol",
  aide: "Surface au sol maximale fixée par un document. Fadi ne propose aucune valeur.",
  nonRenseignee: "Non renseignée",
  valeur: "Limite (m²)",
  document: "Document",
  aideDocument: "Un fichier des sources du projet, joint à la limite.",
  choisir: "Choisir un document",
  aucunFichier: "Ce projet n’a encore aucun fichier : ajoutez le document dans ses sources.",
  reference: "Page ou article",
  date: "Date du document (facultatif)",
  aideDate: "JJ.MM.AAAA",
  enregistrer: "Enregistrer la limite",
  retirer: "Retirer la limite",
  sansProjet: "Rattachez d’abord l’étude à un projet : le document vient de ses sources.",
  versLivrer: "Rattacher l’étude",
  nonLisible: "Votre accès au projet ne permet pas d’ouvrir ses documents : la limite ne se lit pas ici.",
  indisponible: "La limite n’a pas pu être lue.",
  reessayer: "Réessayer",
  erreurs: {
    valeur: "Écrivez une surface supérieure à zéro.",
    fichier: "Choisissez le document qui fixe cette limite.",
    reference: "Écrivez la page ou l’article.",
    date: "Écrivez la date JJ.MM.AAAA, ou laissez vide.",
  } as Record<ErreurLimite, string>,
  etats: { declaree: "Déclarée", attestee: "Attestée", tombee: "Attestation tombée" },
  aideDeclaree: "Elle sera attestée quand une publication qui la contient sera approuvée pour le Parcours par un compte qui peut lire la limite et son document.",
  aideAttestee: "Approuvée avec son document. Changer la limite ou le document fait tomber l’attestation.",
  motifs: {
    document: "Le document a été remplacé ou retiré des sources du projet. La limite n’est plus que déclarée.",
    limite: "La limite a changé depuis la publication approuvée. Publiez de nouveau l’étude et proposez-la.",
    approbation: "L’approbation de la publication a été retirée. La limite n’est plus que déclarée.",
  },
};

type Lecture = { cle: string; etat: "chargement" | "erreur" } | { cle: string; etat: "lue"; limite: LectureLimite };

/** Limite reprise d'un document : aucune valeur n'est proposée, aucune n'est enregistrée sans son document et sa page. */
export function LimiteEmprise({ version, saisie, modifier, enregistrer, enregistrement }: {
  version: VersionLiee | null;
  saisie: SaisieLimite | null;
  modifier: (saisie: SaisieLimite | null) => void;
  /** Enregistre l'étude avec cette saisie. */
  enregistrer: (saisie: SaisieLimite) => void;
  enregistrement: EnregistrementEtude;
}) {
  const cle = version ? `${version.id}/${version.revision}` : "";
  const [lecture, setLecture] = useState<Lecture>({ cle: "", etat: "chargement" });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (!cle) return;
    const controleur = new AbortController();
    const [id, revision] = cle.split("/") as [string, string];
    // Une révision neuve garde l'écran précédent le temps de sa lecture : le formulaire ne disparaît pas.
    setLecture(avant => avant.etat === "lue" && avant.cle.split("/")[0] === id ? avant : { cle, etat: "chargement" });
    void apiRequest<unknown>(`/studio05/api/studies/${encodeURIComponent(id)}/versions/${revision}/limite-emprise`, { cache: "no-store", signal: controleur.signal })
      .then(valeur => {
        const limite = lireLimite(valeur);
        if (!controleur.signal.aborted) setLecture(limite ? { cle, etat: "lue", limite } : { cle, etat: "erreur" });
      })
      .catch(() => { if (!controleur.signal.aborted) setLecture({ cle, etat: "erreur" }); });
    return () => controleur.abort();
  }, [cle, generation]);

  const limite = version && lecture.etat === "lue" && lecture.cle.split("/")[0] === version.id ? lecture.limite : null;
  const valeur = limite?.limite && <span>{`${new Intl.NumberFormat(NOMBRES).format(limite.limite.valeurM2)} m²`}</span>;
  const resume = limite && limite.etat !== "vide" ? <>{valeur} · <span>{M.etats[limite.etat]}</span></> : M.nonRenseignee;
  return (
    <SectionPliee titre={M.titre} entier ouverte data-analyser-section="limite-emprise" resume={resume}>
      <div className="as-criteres as-limite-emprise">
        <p>{M.aide}</p>
        {!version || (limite && !limite.rattachee) ? <p><span>{M.sansProjet}</span>{" "}
          <Link to={adresseAnalyse("livrer")} className="as-lien-suite"><span>{M.versLivrer}</span><Icon name="arrow-right" size={16} /></Link></p>
          : lecture.etat === "erreur" ? <p><span role="alert">{M.indisponible}</span>{" "}
            <button type="button" onClick={() => setGeneration(g => g + 1)}>{M.reessayer}</button></p>
            : limite && !limite.lisible ? <p>{M.nonLisible}</p>
              : limite && <Formulaire key={version.id} version={version} lecture={limite} saisie={saisie} modifier={modifier}
                enregistrer={enregistrer} enregistrement={enregistrement} />}
      </div>
    </SectionPliee>
  );
}

function Formulaire({ version, lecture, saisie, modifier, enregistrer, enregistrement }: {
  version: VersionLiee;
  lecture: LectureLimite;
  saisie: SaisieLimite | null;
  modifier: (saisie: SaisieLimite | null) => void;
  enregistrer: (saisie: SaisieLimite) => void;
  enregistrement: EnregistrementEtude;
}) {
  const id = useId();
  const [controle, setControle] = useState(false);
  const enregistres = champsDe(lecture.limite, LANGUE);
  const champs = saisie && !saisie.retirer ? saisie.champs : enregistres;
  const erreurs = controle ? erreursLimite(champs, LANGUE) : {};
  const ferme = enregistrement.occupe || enregistrement.bloque;
  const changer = (changement: Partial<typeof champs>) => {
    const suite = { ...champs, ...changement };
    modifier(memesChamps(suite, enregistres) ? null : { etude: version.id, champs: suite, retirer: false });
  };
  const relie = (cle: ErreurLimite) => erreurs[cle] ? { "aria-invalid": true, "aria-describedby": `${id}-${cle}` } : {};
  const erreur = (cle: ErreurLimite) => erreurs[cle] && <small className="as-critere-erreur" id={`${id}-${cle}`}>{M.erreurs[cle]}</small>;
  const motif = lecture.motif && M.motifs[lecture.motif];
  return (
    <form noValidate onSubmit={e => {
      e.preventDefault();
      const fautes = Object.keys(erreursLimite(champs, LANGUE));
      setControle(fautes.length > 0);
      if (fautes.length === 0) enregistrer({ etude: version.id, champs, retirer: false });
    }}>
      {lecture.etat !== "vide" && <p data-limite-etat={lecture.etat}>
        <span className={"as-badge " + (lecture.etat === "attestee" ? "ok" : lecture.etat === "tombee" ? "alerte" : "neutre")}>{M.etats[lecture.etat]}</span>{" "}
        <span role={motif ? "alert" : undefined}>{motif || (lecture.etat === "attestee" ? M.aideAttestee : M.aideDeclaree)}</span>
      </p>}
      <fieldset className="as-critere-saisie" disabled={ferme}>
        <div className="as-critere-champs">
          <div className="as-critere-large"><label>{M.valeur}
            <input type="text" inputMode="decimal" value={champs.valeur} {...relie("valeur")} onChange={e => changer({ valeur: e.target.value })} /></label>{erreur("valeur")}</div>
          <div className="as-critere-large"><label>{M.document}
            <select value={champs.fichier} {...relie("fichier")} onChange={e => changer({ fichier: e.target.value })}>
              <option value="">{M.choisir}</option>
              {lecture.fichiers.map(f => <option key={f.id} value={f.id} translate="no">{f.nom}</option>)}
            </select></label>{erreur("fichier") || <small>{lecture.fichiers.length > 0 ? M.aideDocument : M.aucunFichier}</small>}</div>
          <div><label>{M.reference}
            <input type="text" value={champs.reference} maxLength={120} {...relie("reference")} onChange={e => changer({ reference: e.target.value })} /></label>{erreur("reference")}</div>
          <div><label>{M.date}
            <input type="text" inputMode="numeric" placeholder={M.aideDate} value={champs.date} {...relie("date")} onChange={e => changer({ date: e.target.value })} /></label>{erreur("date")}</div>
        </div>
        <div className="as-criteres-pied">
          <button className="as-primary">{M.enregistrer}</button>
          {lecture.limite && <button type="button" onClick={() => enregistrer({ etude: version.id, champs: enregistres, retirer: true })}>{M.retirer}</button>}
        </div>
      </fieldset>
      {enregistrement.message && <p role="alert">{enregistrement.message}</p>}
    </form>
  );
}

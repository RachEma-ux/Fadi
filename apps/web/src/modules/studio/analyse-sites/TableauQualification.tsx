import { useEffect, useState, type ReactNode } from "react";
import type { RevisionEtude } from "@parcours/domain-model";
import { LIBELLES_USAGES, lireDroits, USAGES } from "@parcours/geodata-model";
import { apiRequest } from "../../../lib/api";
import type { CoucheSource } from "./references-etude";
import { MESSAGES_PERSISTANCE as P } from "./messages";
import { MESSAGES_QUALIFICATION as M } from "./messages-qualification";
import { remplir } from "./messages-recit";
import { SectionPliee } from "./SectionPliee";

export interface FicheDocumentaire {
  id: string;
  producteur: string;
  jeu_ou_service: string;
  niveau_preuve: string;
  licence_indicative: string;
  preuve?: string;
  acces?: string;
  limites?: string;
  droits?: unknown;
}

/** Une donnée de la source se montre telle quelle ; absente, elle se dit non renseignée, jamais remplacée. */
function Donnee({ titre, valeur }: { titre: string; valeur: unknown }) {
  const texte = typeof valeur === "string" && valeur.trim() ? valeur : null;
  return <div><span>{titre}</span>{texte ? <span translate="no">{texte}</span> : <span>{M.nonRenseigne}</span>}</div>;
}

export function resumeDroits(droits: unknown): string {
  const lus = lireDroits(droits);
  const n = USAGES.filter(usage => lus[usage] === "autorise").length;
  return remplir(n > 1 ? M.resumeDroits : M.resumeDroit, String(n), String(USAGES.length));
}

function Tableau({ origine, aptitude, droits, etat }: { origine: ReactNode; aptitude: ReactNode; droits: unknown; etat: ReactNode }) {
  const lus = lireDroits(droits);
  return (
    <dl className="as-qualification">
      <div><dt>{M.origine}</dt><dd>{origine}</dd></div>
      <div><dt>{M.aptitude}</dt><dd>{aptitude}</dd></div>
      <div><dt>{M.droits}</dt><dd><ul>{USAGES.map(usage => (
        <li key={usage} data-droit={lus[usage]}><span>{LIBELLES_USAGES[usage]}</span><span>{M[lus[usage]]}</span></li>
      ))}</ul></dd></div>
      <div><dt>{M.etat}</dt><dd>{etat}</dd></div>
    </dl>
  );
}

function TableauVersion({ couche: { version } }: { couche: CoucheSource }) {
  const provisoire = version.qualification?.etat === "provisoire" ? version.qualification : null;
  return <Tableau droits={version.droits}
    origine={<>
      <Donnee titre={M.producteur} valeur={version.source.producteur} />
      <Donnee titre={M.source} valeur={version.source.titre} />
      <Donnee titre={M.version} valeur={version.libelle} />
      <Donnee titre={M.periode} valeur={version.periode} />
      <Donnee titre={M.licence} valeur={version.licence} />
    </>}
    aptitude={<>
      <Donnee titre={M.precision} valeur={version.precision} />
      <Donnee titre={M.couverture} valeur={version.source.couverture} />
      {version.synthetique === true && <div>{M.synthetique}</div>}
    </>}
    etat={<>
      <div>{version.etat === "publiee" ? M.publiee : M.retiree}</div>
      <div>{provisoire ? M.provisoire : M.qualifiee}</div>
      {provisoire?.motif && <div translate="no">{provisoire.motif}</div>}
    </>} />;
}

/** Qualification d'une version du catalogue, telle que GeoData la publie. */
export function QualificationVersion({ couche }: { couche: CoucheSource }) {
  return <SectionPliee titre={M.titre} entier resume={resumeDroits(couche.version.droits)} data-qualification="version">
    <TableauVersion couche={couche} />
  </SectionPliee>;
}

/** Qualification d'une référence retenue : la version est relue à l'ouverture, avec ses droits du moment. */
export function QualificationReference({ source }: { source: RevisionEtude }) {
  const [ouverte, basculer] = useState(false);
  const [lue, recevoir] = useState<CoucheSource | "erreur" | null>(null);
  const { id, revision } = source;
  useEffect(() => {
    if (!ouverte) return;
    const controleur = new AbortController();
    recevoir(null);
    apiRequest<{ couches: CoucheSource[] }>("/geodata/api/catalogue?version=" + encodeURIComponent(id), {
      signal: controleur.signal, cache: "no-store",
    }).then(page => {
      if (!controleur.signal.aborted) recevoir(page.couches.find(c => c.version.id === id && c.version.empreinte === revision) ?? "erreur");
    }, () => {
      if (!controleur.signal.aborted) recevoir("erreur");
    });
    return () => controleur.abort();
  }, [ouverte, id, revision]);
  return <SectionPliee titre={M.titre} entier resume={M.resumeReference} ouverte={ouverte} surBascule={basculer} data-qualification="reference">
    {lue === null ? <p role="status">{P.operation}</p> : lue === "erreur" ? <p role="alert">{M.lectureImpossible}</p> : <TableauVersion couche={lue} />}
  </SectionPliee>;
}

/** Fiche du registre documentaire : ce qu'elle déclare, sans version reçue ni aptitude évaluée. */
export function QualificationFiche({ fiche }: { fiche: FicheDocumentaire }) {
  return <SectionPliee titre={M.titre} entier resume={P.aQualifier} data-qualification="fiche">
    <Tableau droits={fiche.droits}
      origine={<>
        <Donnee titre={M.producteur} valeur={fiche.producteur} />
        <Donnee titre={M.accesDocumente} valeur={fiche.acces} />
        <Donnee titre={M.licence} valeur={fiche.licence_indicative} />
        <div>{M.aucuneVersion}</div>
      </>}
      aptitude={<Donnee titre={M.limites} valeur={fiche.limites} />}
      etat={<>
        <div>{M.documentaire}</div>
        <Donnee titre={P.niveauPreuve} valeur={fiche.preuve ? fiche.niveau_preuve + ", " + fiche.preuve : fiche.niveau_preuve} />
      </>} />
  </SectionPliee>;
}

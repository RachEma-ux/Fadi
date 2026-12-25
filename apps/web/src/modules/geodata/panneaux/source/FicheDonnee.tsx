import { useEffect, useRef } from "react";
import { USAGES, type MatriceDisponibilite } from "@parcours/geodata-model";
import type { ProjectionsSourceRecues, RegistreSourcesRecu, SourceRegistreRecue } from "../../client";
import { BoutonRetenir } from "./BoutonRetenir";
import { NaturesReference } from "./NaturesReference";
import { PastilleEtat } from "./PastilleEtat";
import { SommairePliable } from "../SommairePliable";
import { messagesDonnee as m } from "./donnee/messages";
import "./fiche-donnee.css";

export interface FicheDonneeProps {
  code: string;
  registre: RegistreSourcesRecu;
  projections: ProjectionsSourceRecues | null;
  matrice: MatriceDisponibilite | null;
  onRetour: () => void;
  onOuvrirFournisseur: (id: string) => void;
  onOuvrirPublication?: (versionId: string) => void;
  retenue: boolean;
  onRetenir?: () => void;
  motif?: string;
  prioriteContextuelle?: string | null;
}

function DroitsDocumentes({ droits }: Pick<SourceRegistreRecue, "droits">) {
  const autorises = USAGES.filter((usage) => droits[usage] === "autorise").length;
  const refuses = USAGES.filter((usage) => droits[usage] === "refuse").length;
  const inconnus = USAGES.length - autorises - refuses;
  return <>
    {autorises > 0 && <div>{m.usagesAutorises} <strong>{autorises}</strong></div>}
    {refuses > 0 && <div>{m.usagesRefuses} <strong>{refuses}</strong></div>}
    {inconnus > 0 && <div>{m.usagesInconnus} <strong>{inconnus}</strong></div>}
  </>;
}

export function FicheDonnee({
  code, registre, projections, matrice, onRetour, onOuvrirFournisseur, onOuvrirPublication,
  retenue, onRetenir, motif, prioriteContextuelle,
}: FicheDonneeProps) {
  const retour = useRef<HTMLButtonElement>(null);
  useEffect(() => { retour.current?.focus(); }, [code]);
  const fiche = registre.sousFamilles.find((sousFamille) => sousFamille.code === code);
  const famille = registre.familles.find((f) => f.code === fiche?.famille);
  const domaine = registre.domaines.find((d) => d.code === famille?.domaine);
  const chemin = <nav aria-label={m.fiche}>
    <button type="button" ref={retour} onClick={onRetour}><span>{m.retour}</span> <span>{m.familles}</span></button>
    {domaine && <span translate="no">{domaine.code} {domaine.nom}</span>}
    {famille && <span translate="no">{famille.code} {famille.nom}</span>}
  </nav>;
  if (!fiche) return <section className="gd-fiche-donnee">{chemin}<p role="status">{m.indisponible}</p></section>;

  const cellule = matrice?.domaines.find((d) => d.code === famille?.domaine)
    ?.familles.find((f) => f.code === fiche.famille)?.cellules.find((c) => c.code === code);
  const publications = cellule?.entrees.flatMap((entree) => {
    const version = entree.type === "publication" ? matrice?.publications[entree.ref] : undefined;
    return version && entree.etat === "publie" && version.droits.consultation === "autorise" ? [version] : [];
  }) ?? [];

  // SU-4 classe par disponibilité. Le rang documentaire appartient au lien avec la sous-famille.
  const sources = new Map(registre.sources.map((source) => [source.id, source]));
  const pistes = (fiche.pistes ?? []).flatMap(({ source_id, ordre }) => {
    const source = sources.get(source_id);
    return source?.taxonomie.includes(code) ? [{ source, ordre }] : [];
  }).sort((a, b) => a.ordre - b.ordre);
  const qualification = fiche.qualification === "a_etablir_par_attribut_territoire_periode_usage"
    ? m.qualifier : fiche.qualification;

  return <section className="gd-fiche-donnee" aria-label={m.fiche} data-gd-fiche-donnee={code}>
    {chemin}
    <header>
      <span>{m.sousFamille} <span translate="no">{code}</span></span>
      <h3 translate="no">{fiche.nom}</h3>
      {fiche.exemples && <p translate="no">{fiche.exemples}</p>}
    </header>
    <section className="gd-fd-disponibilite" aria-label={m.disponibilite}>
      <div>
        {cellule ? <PastilleEtat etat={cellule.etat} /> : <strong>{m.disponibilite} {m.nonEvalue}</strong>}
        {matrice && <span translate="no"> {matrice.territoire.nom}</span>}
        {publications.map((version) => <p key={version.versionId}>
          <span translate="no">{version.titre} {version.libelleVersion} {version.millesime}</span>{" "}
          {version.qualification === "qualifiee" ? m.qualifiee : version.qualification === "provisoire" ? m.provisoire : m.nonEvalue}
        </p>)}
      </div>
      <BoutonRetenir retenue={retenue} onRetenir={onRetenir} motif={motif} />
    </section>
    <h4>{m.pistes}</h4>
    {!fiche.pistes ? <p>{m.ordreInconnu}</p> : !pistes.length ? <p>{m.sansPiste}</p> : <>
      <p>{m.ordre}</p>
      <table aria-label={m.pistes}>
        <thead><tr>
          {[m.rang, m.source, m.nature, m.preuve, m.territoire, m.droits].map((label) =>
            <th key={label} scope="col">{label}</th>)}
        </tr></thead>
        <tbody>{pistes.map(({ ordre, source }) => {
          const entree = cellule?.entrees.find((e) => e.type === "registre" && e.ref === source.id);
          const preuve = registre.niveauxPreuve.find((n) => n.code === source.niveau_preuve);
          return <tr key={source.id} data-gd-piste={source.id}>
            <td><span className="gd-fd-label">{m.rang} </span>{ordre}</td>
            <th scope="row">
              <button type="button" translate="no" onClick={() => onOuvrirFournisseur(source.id)}>{source.jeu_ou_service}</button>
              <span translate="no">{source.producteur} {source.formats}</span>
              {entree && <PastilleEtat etat={entree.etat} />}
            </th>
            <td><span className="gd-fd-label">{m.nature} </span>
              <NaturesReference sourceId={source.id} registre={registre} projections={projections} />
            </td>
            <td><span className="gd-fd-label">{m.preuve} </span>
              <span className="gd-fd-preuve" translate="no">{source.niveau_preuve} {preuve?.libelle}</span>
            </td>
            <td><span className="gd-fd-label">{m.territoire} </span><span translate="no">{source.territoire_declare}</span></td>
            <td><span className="gd-fd-label">{m.droits} </span><DroitsDocumentes droits={source.droits} /></td>
          </tr>;
        })}</tbody>
      </table>
    </>}
    <div className="gd-fd-controles">
      <div><h4>{m.limite}</h4><p translate={fiche.limite_specifique ? "no" : undefined}>{fiche.limite_specifique || m.nonEvalue}</p></div>
      <div>
        <h4>{m.qualification}</h4>
        {qualification && <p translate={qualification === m.qualifier ? undefined : "no"}>{qualification}</p>}
        {fiche.action && <p translate="no">{fiche.action}</p>}
        {!qualification && !fiche.action && <p>{m.nonEvalue}</p>}
      </div>
    </div>
    {/* Rien à déplier sans version à consulter : la raison se lit directement. */}
    {!publications.length ? <div className="gd-fd-qualite" data-gd-qualite>
      <h4>{m.qualite}</h4><p>{matrice ? m.qualiteSansVersion : m.qualiteNonLue}</p>
    </div> : <details className="gd-fd-qualite" data-gd-qualite>
      <SommairePliable titre={m.qualite} resume={publications.some((version) => version.precision) ? m.qualiteDeclaree : m.qualiteNonDeclaree} />
      {publications.map((version) => <div key={version.versionId}>
        <strong translate="no">{version.titre}</strong>
        {version.precision ? <p translate="no">{version.precision}</p> : <p>{m.qualiteNonDeclaree}</p>}
      </div>)}
    </details>}
    <footer>
      <p>{m.priorite} {prioriteContextuelle || m.nonEvalue}</p>
      {onOuvrirPublication && publications.length ? publications.map((version) =>
        <button type="button" key={version.versionId} onClick={() => onOuvrirPublication(version.versionId)}>
          {m.apercu} <span translate="no">{version.titre}</span>
        </button>) : <p>{m.apercu} {m.nonEvalue}</p>}
    </footer>
  </section>;
}

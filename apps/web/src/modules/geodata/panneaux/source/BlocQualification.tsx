import { useId, useState } from "react";
import type { CelluleDisponibilite } from "@parcours/geodata-model";
import type { ProjectionsSourceRecues, RegistreSourcesRecu } from "../../client";
import { BoutonRetenir } from "./BoutonRetenir";
import { NaturesReference } from "./NaturesReference";
import { PastilleEtat } from "./PastilleEtat";
import { qualification as m } from "./messages";
import "./qualification.css";

/** Une référence peut correspondre à plusieurs sous-familles du filtre courant. */
export interface ResultatQualification {
  sourceId: string;
  sousFamilles: readonly string[];
  retenue: boolean;
  motif?: string;
}

export type BlocQualificationProps =
  | { etat: "chargement" }
  | { etat: "erreur"; onReessayer: () => void }
  | {
    etat: "pret";
    registre: RegistreSourcesRecu;
    projections: ProjectionsSourceRecues | null;
    cellules: readonly CelluleDisponibilite[];
    resultats: readonly ResultatQualification[];
    onOuvrirDonnee: (code: string) => void;
    onOuvrirFournisseur: (id: string) => void;
    onRetenir?: (sourceId: string) => void;
  };

type Lecture = Extract<BlocQualificationProps, { etat: "pret" }>;

export function BlocQualification(props: BlocQualificationProps) {
  if (props.etat === "chargement") return <p role="status">{m.chargement}</p>;
  if (props.etat === "erreur") return <div role="alert">
    <p>{m.erreur}</p>
    <button type="button" onClick={props.onReessayer}>{m.reessayer}</button>
  </div>;
  const selection = props.resultats.map(({ sourceId, sousFamilles }) => [sourceId, sousFamilles]);
  return <Resultats key={JSON.stringify([props.registre.empreinte, selection])} {...props} />;
}

function Resultats({ registre, projections, cellules, resultats, onOuvrirDonnee, onOuvrirFournisseur, onRetenir }: Lecture) {
  const [deplie, setDeplie] = useState(false);
  const listeId = useId();
  const sources = new Map(registre.sources.map((source) => [source.id, source]));
  const parCode = new Map(cellules.map((cellule) => [cellule.code, cellule]));
  const lignes = resultats.flatMap((resultat) => {
    const source = sources.get(resultat.sourceId);
    if (!source) return [];
    const codes = resultat.sousFamilles.filter((code) => source.taxonomie.includes(code));
    return [{ source, resultat, codes }];
  });
  if (!lignes.length) return <p role="status">{m.vide}</p>;

  return <div className="gd-qualification">
    <ul id={listeId} aria-label={m.titre} data-deplie={deplie}>
      {lignes.map(({ source, resultat, codes }) => {
        // Une publication de la même cellule ne qualifie pas la référence documentaire.
        const entree = codes.flatMap((code) => parCode.get(code)?.entrees ?? [])
          .find((e) => e.type === "registre" && e.ref === source.id);
        const premiere = codes[0];
        return <li key={source.id}>
          <div className="gd-qualification-identite">
            <button className="gd-qualification-produit" type="button" onClick={() => onOuvrirFournisseur(source.id)}>
              <strong translate="no">{source.jeu_ou_service}</strong>{" "}
              <span translate="no">{source.producteur}</span>
            </button>
            <div className="gd-qualification-details">
              {codes.map((code) => <button key={code} type="button" translate="no" onClick={() => onOuvrirDonnee(code)}>{code}</button>)}
              <NaturesReference sourceId={source.id} registre={registre} projections={projections} compact />
              <span>{m.preuve} <span translate="no">{source.niveau_preuve}</span></span>
              {entree ? <PastilleEtat etat={entree.etat} /> : <span>{m.nonEvalue}</span>}
            </div>
          </div>
          <button type="button" className="gd-qualification-fiches"
            onClick={() => premiere ? onOuvrirDonnee(premiere) : onOuvrirFournisseur(source.id)}>
            {m.fiches}
          </button>
          <BoutonRetenir retenue={resultat.retenue} motif={resultat.motif}
            onRetenir={onRetenir && (() => onRetenir(source.id))} />
        </li>;
      })}
    </ul>
    {lignes.length > 1 && <button className="gd-qualification-suite" type="button"
      aria-controls={listeId} aria-expanded={deplie} onClick={() => setDeplie(!deplie)}>
      {deplie ? m.reduire : m.suivants} <span>({lignes.length - 1})</span>
    </button>}
  </div>;
}

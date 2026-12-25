import { useEffect, useId, useRef, type MouseEvent } from "react";
import "./BlocRetenues.css";

type EtatRetenue = "consultable" | "instruction" | "indisponible" | "obsolete" | "revoquee";

/** Projection de lecture fournie par l'hôte, indépendante de la persistance et des critères de recherche. */
export interface LigneRetenue {
  readonly id: string;
  readonly titre: string | null;
  readonly etat: EtatRetenue | null;
  readonly ficheAccessible?: boolean;
  readonly motif?: string | null;
  /** Précision reçue de la base (motif de retrait saisi), affichée telle quelle après le motif. */
  readonly precision?: string | null;
  readonly fournisseur?: string | null;
  readonly version?: string | null;
  readonly territoire?: string | null;
  readonly periode?: string | null;
  readonly nature?: string | null;
  readonly dateLecture?: string | null;
  readonly resolution?: string | null;
  /** Libellés d'usage et états construits par l'interface : traduisibles (pas une donnée reçue). */
  readonly droits?: string | null;
  readonly limites?: string | null;
}

export interface BlocRetenuesProps {
  readonly retenues: readonly LigneRetenue[];
  /** Enregistrement ou relecture en cours : aucun retrait n'est pris. */
  readonly occupe?: boolean;
  readonly onRetirer: (id: string) => void;
  readonly onRetrouverFiche: (id: string) => void;
}

const libellesEtats: Record<EtatRetenue, string> = {
  consultable: "Consultable",
  instruction: "Non consultable : en instruction",
  indisponible: "Ressource indisponible",
  obsolete: "Version obsolète",
  revoquee: "Accès révoqué",
};

function DonneeRetenue({ ligne, occupe, onRetirer, onRetrouverFiche }: {
  readonly ligne: LigneRetenue;
  readonly occupe: boolean;
  readonly onRetirer: (e: MouseEvent<HTMLButtonElement>) => void;
  readonly onRetrouverFiche: () => void;
}) {
  const titreId = useId();
  const retirerId = useId();
  const titre = <span id={titreId} translate={ligne.titre ? "no" : undefined}>{ligne.titre || "Donnée retenue"}</span>;
  const details = [
    ["Fournisseur", ligne.fournisseur],
    ["Version", ligne.version],
    ["Date de lecture", ligne.dateLecture],
    ["Territoire", ligne.territoire],
    ["Période", ligne.periode],
    ["Nature", ligne.nature],
    ["Résolution effective", ligne.resolution],
    ["Droits par usage", ligne.droits],
    ["Limites", ligne.limites],
  ] as const;

  return <li className="gd-source-retenue" data-gd-source-retenue-etat={ligne.etat ?? "inconnu"}>
    <div className="gd-source-retenue-contenu">
      {ligne.ficheAccessible ? <button type="button" className="gd-source-retenue-fiche" onClick={onRetrouverFiche}>
        <span className="sr-only">Retrouver la fiche</span>{" "}{titre}
      </button> : <strong>{titre}</strong>}
      <p className="gd-source-retenue-etat">
        <strong>{ligne.etat ? libellesEtats[ligne.etat] : "État non qualifié"}</strong>
        {ligne.motif ? <span>{ligne.motif}</span> : ligne.etat !== "consultable" && <span>Le motif n’est pas renseigné.</span>}
        {ligne.precision && <span translate="no">{ligne.precision}</span>}
      </p>
      {/* Une information absente reste visible : « non évaluée » (rien n'est inventé ni masqué). */}
      <dl className="gd-source-retenue-details">
        {details.map(([libelle, valeur]) => <div key={libelle}>
          <dt>{libelle}</dt>{valeur ? <dd translate={libelle === "Droits par usage" ? undefined : "no"}>{valeur}</dd> : <dd>non évaluée</dd>}
        </div>)}
      </dl>
    </div>
    <button type="button" className="gd-source-retenue-retirer" aria-labelledby={`${retirerId} ${titreId}`} aria-disabled={occupe || undefined} onClick={occupe ? undefined : onRetirer} data-gd-source-retirer>
      <span id={retirerId} className="sr-only">Retirer</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
  </li>;
}

export function BlocRetenues({ retenues, occupe = false, onRetirer, onRetrouverFiche }: BlocRetenuesProps) {
  const titreId = useId();
  const titre = useRef<HTMLHeadingElement>(null);
  const liste = useRef<HTMLUListElement>(null);
  const retraitAvecFocus = useRef<{ id: string; index: number } | null>(null);

  useEffect(() => {
    const retrait = retraitAvecFocus.current;
    if (!retrait || retenues.some(({ id }) => id === retrait.id)) return;
    retraitAvecFocus.current = null;
    if (document.activeElement !== document.body) return;
    const boutons = liste.current?.querySelectorAll<HTMLButtonElement>("[data-gd-source-retirer]");
    const suivant = boutons?.[retrait.index] ?? boutons?.[retrait.index - 1] ?? titre.current;
    suivant?.focus();
  }, [retenues]);

  return <section className="gd-source-retenues" aria-labelledby={titreId} data-gd-source-retenues>
    <header className="gd-source-retenues-entete">
      <h3 id={titreId} ref={titre} tabIndex={-1}><span className="gd-source-retenues-numero" aria-hidden="true">3</span> Données retenues</h3>
      <span role="status" aria-atomic="true">{retenues.length === 1 ? "1 retenue" : `${retenues.length} retenues`}</span>
    </header>
    {retenues.length === 0 ? <p className="gd-source-retenues-vide">Aucune donnée retenue.</p> :
      <ul ref={liste} className="gd-source-retenues-liste">
        {retenues.map((ligne, index) => <DonneeRetenue key={ligne.id} ligne={ligne} occupe={occupe}
          onRetrouverFiche={() => onRetrouverFiche(ligne.id)}
          onRetirer={(e) => {
            retraitAvecFocus.current = document.activeElement === e.currentTarget ? { id: ligne.id, index } : null;
            onRetirer(ligne.id);
          }} />)}
      </ul>}
  </section>;
}

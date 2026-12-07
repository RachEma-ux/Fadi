import { useId, type ReactNode } from "react";
import "./BlocPresentation.css";

export type ModePresentationSource = "carte" | "tableau" | "diagramme" | "serie" | "profil" | "3d";

export type EtatModePresentationSource =
  | { disponible: true; aide: string }
  | { disponible: false; motif: string };

interface Commande {
  mode: ModePresentationSource;
  libelle: string;
  libelleCourt?: string;
}

const COMMANDES: readonly Commande[] = [
  { mode: "carte", libelle: "Carte" },
  { mode: "tableau", libelle: "Tableau" },
  { mode: "diagramme", libelle: "Diagramme" },
  { mode: "serie", libelle: "Série temporelle", libelleCourt: "Série temp." },
  { mode: "profil", libelle: "Profil / Coupe", libelleCourt: "Profil" },
  { mode: "3d", libelle: "3D" },
];

interface BlocPresentationProps {
  modeActif: ModePresentationSource | null;
  modes: Readonly<Record<ModePresentationSource, EtatModePresentationSource>>;
  choisirMode: (mode: ModePresentationSource) => void;
  note?: string;
  children?: ReactNode;
}

export function BlocPresentation({ modeActif, modes, choisirMode, note, children }: BlocPresentationProps) {
  const id = useId();

  return <section className="gd-source-presentation" aria-labelledby={`${id}-titre`}>
    <header className="gd-source-presentation-entete">
      <h3 id={`${id}-titre`}><span aria-hidden="true" className="gd-source-presentation-numero">4</span>Présentation</h3>
      {note && <p>{note}</p>}
    </header>
    <div className="gd-source-presentation-grille">
      {COMMANDES.map(({ mode, libelle, libelleCourt }) => {
        const etat = modes[mode];
        const actif = etat.disponible && mode === modeActif;
        const idLibelle = `${id}-${mode}-libelle`;
        const idDetail = `${id}-${mode}-detail`;
        return <button key={mode} type="button" className="gd-source-presentation-mode"
          data-gd-presentation-mode={mode} aria-labelledby={idLibelle} aria-describedby={idDetail}
          aria-pressed={etat.disponible ? actif : undefined} disabled={!etat.disponible}
          onClick={etat.disponible && !actif ? () => choisirMode(mode) : undefined}>
          <strong id={idLibelle}>
            {libelleCourt ? <>
              <span className="gd-source-presentation-libelle-complet">{libelle}</span>
              <span className="gd-source-presentation-libelle-court">{libelleCourt}</span>
            </> : libelle}
          </strong>
          <span id={idDetail} className="gd-source-presentation-detail">{etat.disponible ? etat.aide : etat.motif}</span>
        </button>;
      })}
    </div>
    {modeActif !== null && modes[modeActif].disponible && children}
  </section>;
}

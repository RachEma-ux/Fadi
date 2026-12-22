/**
 * Point ou profil sans relief (O50) : dit toujours laquelle des deux causes vaut, « hors de l'emprise » (aucun relief
 * publié ne s'étend jusque-là) ou « sans donnée » (un relief s'y étend, sans valeur). Une cause non reçue du serveur
 * n'est pas devinée : le texte reste celui des deux causes possibles.
 */
import type { AbsenceRelief } from "@parcours/geodata-model";
import type { ProfilRecu } from "../client";
import { distanceFr, lacunesParCause } from "../terrain-ops";

export const LIBELLES_ABSENCE: Readonly<Record<AbsenceRelief, string>> = { "hors-emprise": "Hors de l'emprise", "sans-donnee": "Sans donnée" };

/** Cadre et point au-dehors ; cadre barré. */
const TRACES: Readonly<Record<AbsenceRelief, string>> = {
  "hors-emprise": "M3 8h11v12H3ZM19 4v.01M18 4a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
  "sans-donnee": "M4 4h16v16H4ZM4 20L20 4",
};

function Marque({ cause }: { cause: AbsenceRelief }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" data-gd-absence-icone={cause} style={{ verticalAlign: "text-bottom", marginRight: 6 }}><path d={TRACES[cause]} /></svg>
  );
}

/** Altitude absente en un point : le motif rendu par le serveur, avec la marque de sa cause. */
export function MotifAbsenceRelief({ absence, motif }: { absence?: AbsenceRelief | undefined; motif: string }) {
  return <p className="gd-alerte" data-gd-terrain-indisponible data-gd-absence={absence}>{absence && <Marque cause={absence} />}<span>{motif}</span></p>;
}

const TITRES: readonly (readonly [AbsenceRelief | null, string])[] = [
  ["hors-emprise", "Hors de l'emprise des reliefs publiés :"],
  ["sans-donnee", "Relief publié, mais sans donnée :"],
  [null, "Lacunes (hors couverture ou sans valeur) :"],
];
const etendue = (debut: number, fin: number) => (debut === fin ? distanceFr(debut) : `${distanceFr(debut)} – ${distanceFr(fin)}`);

/** Parties du profil sans altitude, une ligne par cause ; rien si le profil est complet. */
export function LacunesProfil({ points }: { points: ProfilRecu["points"] }) {
  const lacunes = lacunesParCause(points);
  if (!lacunes.length) return null;
  return (
    <div data-gd-profil-lacunes>
      {TITRES.map(([cause, titre]) => {
        const l = lacunes.filter((x) => x.cause === cause);
        return l.length > 0 && (
          <p key={titre} className="gd-alerte" data-gd-absence={cause ?? "inconnue"}>
            {cause && <Marque cause={cause} />}<span>{titre}</span> <span translate="no">{l.map((x) => etendue(x.debut, x.fin)).join(" ; ")}</span>
          </p>
        );
      })}
    </div>
  );
}

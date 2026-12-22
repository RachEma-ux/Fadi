/**
 * Barre d'options de l'outil Garde-corps (famille F07, lots 0 et 1 ; maquette `analyses/familles/F07-Architecture/
 * maquettes/f07-lot01a-trace.png`, point 45 validé le 29.11.2026) : nom de l'outil et son raccourci, façon de suivre
 * (chemin tracé, rive de dalle, rive d'escalier, rive de rampe au lot 3), hauteur, pas des poteaux, barreau, vide entre barreaux, main courante,
 * composant d'agence (un garde-corps d'agence posé dans la Planche prête ses valeurs). Aucune valeur n'est fournie par
 * Fadi : une valeur absente ou non valable est signalée et bloque la pose.
 */
import { entreeOutil, outilParId, type GardeCorpsAgence, type GenreSourceChemin } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export const CHAMPS_GARDE_CORPS = ["hauteur", "pas", "barreau", "vide", "mainCourante"] as const;
export type ChampGardeCorps = (typeof CHAMPS_GARDE_CORPS)[number];

export interface SaisieGardeCorpsBarre {
  readonly suivre: GenreSourceChemin;
  readonly hauteur: string;
  readonly pas: string;
  readonly barreau: string;
  readonly vide: string;
  readonly mainCourante: string;
  /** Définition du garde-corps d'agence choisi, ou `null`. */
  readonly agence: string | null;
}

export function BarreGardeCorps({ saisie, onSaisie, agences, valide, lecture, ecrire }: { saisie: SaisieGardeCorpsBarre; onSaisie: (s: SaisieGardeCorpsBarre) => void; agences: readonly GardeCorpsAgence[]; valide: boolean; lecture: boolean; ecrire: (v: number) => string }) {
  const outil = entreeOutil("garde-corps");
  const champ = (c: ChampGardeCorps) => (
    <label className="planche-mur-champ">
      <span>{t(`planche.garde-corps.${c}`)}</span>
      <input value={saisie[c]} inputMode="decimal" disabled={lecture} aria-invalid={!valide && saisie[c].trim() === ""} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value, agence: null })} data-planche-garde-corps-champ={c} />
      <span aria-hidden="true">m</span>
    </label>
  );
  const choisirAgence = (id: string) => {
    const a = agences.find((x) => x.definition === id);
    if (!a) return onSaisie({ ...saisie, agence: null });
    onSaisie({ ...saisie, agence: a.definition, hauteur: ecrire(a.hauteur), barreau: ecrire(a.barreau), mainCourante: ecrire(a.mainCourante), ...(a.vide !== null ? { vide: ecrire(a.vide) } : {}) });
  };
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.garde-corps.barre")} data-planche-options data-planche-garde-corps-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("garde-corps")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      <span className="planche-option" role="group" aria-label={t("planche.garde-corps.suivre")} data-planche-option="suivre">
        <span className="planche-option-nom">{t("planche.garde-corps.suivre")}</span>
        {(["trace", "rive", "escalier", "rampe"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={saisie.suivre === s} disabled={lecture} onClick={() => onSaisie({ ...saisie, suivre: s })} data-planche-option-valeur={`suivre:${s}`}>
            {t(`planche.garde-corps.suivre.${s}`)}
          </button>
        ))}
      </span>
      {CHAMPS_GARDE_CORPS.map((c) => (
        <span key={c}>{champ(c)}</span>
      ))}
      <label className="planche-mur-champ">
        <span>{t("planche.garde-corps.agence")}</span>
        <select value={saisie.agence ?? ""} disabled={lecture || agences.length === 0} onKeyDown={arreter} onChange={(e) => choisirAgence(e.target.value)} data-planche-garde-corps-agence>
          <option value="">{t("planche.garde-corps.agence.aucun")}</option>
          {agences.map((a) => (
            <option key={a.definition} value={a.definition} translate="no">
              {a.nom}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

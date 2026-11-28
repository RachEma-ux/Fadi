/**
 * Barre d'options de l'outil Baie (cas 4 du catalogue des extensions, lot C1, étape 2 : D4-F5-006 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-2a-baie-pose.png`) : nom de l'outil et son raccourci, genre
 * (fenêtre, porte, porte-fenêtre, ouverture), largeur, hauteur, allège « du niveau fini », vantaux (1 ou 2). Une valeur
 * non valable est signalée et bloque la pose.
 */
import { GENRES_BAIE, entreeOutil, outilParId, type GenreBaie } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface SaisieBaieBarre {
  readonly genre: GenreBaie;
  readonly largeur: string;
  readonly hauteur: string;
  readonly allege: string;
  readonly vantaux: 1 | 2;
}

export function BarreBaie({ saisie, onSaisie, valide, lecture }: { saisie: SaisieBaieBarre; onSaisie: (s: SaisieBaieBarre) => void; valide: boolean; lecture: boolean }) {
  const outil = entreeOutil("baie");
  const champ = (c: "largeur" | "hauteur" | "allege") => (
    <label className="planche-mur-champ">
      <span>{t(`planche.baie.${c}`)}</span>
      <input value={saisie[c]} inputMode="decimal" disabled={lecture} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-baie-champ={c} />
      <span aria-hidden="true">m</span>
      {c === "allege" && <small>{t("planche.baie.du-niveau-fini")}</small>}
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.baie.barre")} data-planche-options data-planche-baie-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("baie")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      <span className="planche-option" role="group" aria-label={t("planche.baie.genre")} data-planche-option="genre">
        {GENRES_BAIE.map((g) => (
          <button key={g} type="button" aria-pressed={saisie.genre === g} disabled={lecture} onClick={() => onSaisie({ ...saisie, genre: g })} data-planche-option-valeur={`genre:${g}`}>
            {t(`planche.baie.genre.${g}`)}
          </button>
        ))}
      </span>
      {champ("largeur")}
      {champ("hauteur")}
      {champ("allege")}
      <span className="planche-option" role="group" aria-label={t("planche.baie.vantaux")} data-planche-option="vantaux">
        <span className="planche-option-nom" aria-hidden="true">{t("planche.baie.vantaux")}</span>
        {([1, 2] as const).map((v) => (
          <button key={v} type="button" aria-pressed={saisie.vantaux === v} disabled={lecture} onClick={() => onSaisie({ ...saisie, vantaux: v })} data-planche-option-valeur={`vantaux:${v}`}>
            {v}
          </button>
        ))}
      </span>
    </div>
  );
}

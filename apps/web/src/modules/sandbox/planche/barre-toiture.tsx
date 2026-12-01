/**
 * Barre d'options de l'outil Toiture (cas 4 du catalogue des extensions, lot C1, étape 4b : D4-F5-053 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4b-toiture.png`) : nom de l'outil et son raccourci, type (plate,
 * monopente, deux pans), pente (degrés), épaisseur, base « du niveau brut », source du contour (tracé, murs). Une valeur
 * non valable est signalée et bloque la pose.
 */
import { SOURCES_CONTOUR_TOITURE, TYPES_TOITURE, entreeOutil, outilParId, type SourceContourToiture, type TypeToiture } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface SaisieToitureBarre {
  readonly type: TypeToiture;
  readonly pente: string;
  readonly epaisseur: string;
  readonly base: string;
}

export function BarreToiture({ saisie, onSaisie, contour, onContour, valide, lecture }: { saisie: SaisieToitureBarre; onSaisie: (s: SaisieToitureBarre) => void; contour: SourceContourToiture; onContour: (c: SourceContourToiture) => void; valide: boolean; lecture: boolean }) {
  const outil = entreeOutil("toiture");
  const champ = (c: "pente" | "epaisseur" | "base", unite: string) => (
    <label className="planche-mur-champ">
      <span>{t(`planche.toiture.${c}`)}</span>
      <input value={saisie[c]} inputMode="decimal" disabled={lecture || (c === "pente" && saisie.type === "plate")} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-toiture-champ={c} />
      <span aria-hidden="true">{unite}</span>
      {c === "base" && <small>{t("planche.toiture.du-niveau-brut")}</small>}
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.toiture.barre")} data-planche-options data-planche-toiture-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("toiture")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      <span className="planche-option" role="group" aria-label={t("planche.toiture.type")} data-planche-option="type">
        {TYPES_TOITURE.map((g) => (
          <button key={g} type="button" aria-pressed={saisie.type === g} disabled={lecture} onClick={() => onSaisie({ ...saisie, type: g })} data-planche-option-valeur={`type:${g}`}>
            {t(`planche.toiture.type.${g}`)}
          </button>
        ))}
      </span>
      {champ("pente", "°")}
      {champ("epaisseur", "m")}
      {champ("base", "m")}
      <span className="planche-option" role="group" aria-label={t("planche.toiture.contour")} data-planche-option="contour">
        {SOURCES_CONTOUR_TOITURE.map((c) => (
          <button key={c} type="button" aria-pressed={contour === c} disabled={lecture} onClick={() => onContour(c)} data-planche-option-valeur={`contour:${c}`}>
            {t(`planche.toiture.contour.${c}`)}
          </button>
        ))}
      </span>
    </div>
  );
}

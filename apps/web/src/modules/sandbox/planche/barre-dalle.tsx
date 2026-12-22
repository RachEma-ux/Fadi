/**
 * Barre d'options de l'outil Dalle (cas 4 du catalogue des extensions, lot C1, étape 4a : D4-F5-053 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4a-dalle.png`) : nom de l'outil et son raccourci, épaisseur,
 * usage (plancher ou isolée), décalage du dessus, source du contour (tracé, murs, face). Une valeur non valable est
 * signalée et bloque la pose.
 */
import { TeteOptions } from "./tete-options";
import { ChampNombre } from "./champ-nombre";
import { SOURCES_CONTOUR_DALLE, USAGES_DALLE, type SourceContourDalle, type UsageDalle } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface SaisieDalleBarre {
  readonly epaisseur: string;
  readonly usage: UsageDalle;
  readonly decalage: string;
}

export function BarreDalle({ saisie, onSaisie, contour, onContour, valide, lecture }: { saisie: SaisieDalleBarre; onSaisie: (s: SaisieDalleBarre) => void; contour: SourceContourDalle; onContour: (c: SourceContourDalle) => void; valide: boolean; lecture: boolean }) {
  const champ = (c: "epaisseur" | "decalage") => (
    <label className="planche-mur-champ">
      <span>{t(`planche.dalle.${c}`)}</span>
      <ChampNombre value={saisie[c]} inputMode="decimal" disabled={lecture} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-dalle-champ={c} />
      <span aria-hidden="true">m</span>
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.dalle.barre")} data-planche-options data-planche-dalle-barre>
      <TeteOptions outil="dalle" />
      {champ("epaisseur")}
      <span className="planche-option" role="group" aria-label={t("planche.dalle.usage")} data-planche-option="usage">
        <span className="planche-option-nom" aria-hidden="true">{t("planche.dalle.usage")}</span>
        {USAGES_DALLE.map((u) => (
          <button key={u} type="button" aria-pressed={saisie.usage === u} disabled={lecture} onClick={() => onSaisie({ ...saisie, usage: u })} data-planche-option-valeur={`usage:${u}`}>
            {t(`planche.dalle.usage.${u}`)}
          </button>
        ))}
      </span>
      {champ("decalage")}
      <span className="planche-option" role="group" aria-label={t("planche.dalle.contour")} data-planche-option="contour">
        {SOURCES_CONTOUR_DALLE.map((c) => (
          <button key={c} type="button" aria-pressed={contour === c} disabled={lecture} onClick={() => onContour(c)} data-planche-option-valeur={`contour:${c}`}>
            {t(`planche.dalle.contour.${c}`)}
          </button>
        ))}
      </span>
    </div>
  );
}

/**
 * Barre d'options de l'outil Escalier (cas 4 du catalogue des extensions, lot C1, étape 4c : D4-F5-053 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4c-escalier.png`) : nom de l'outil et son raccourci, niveaux de
 * départ et d'arrivée, largeur, marches (contremarches), paillasse, type « Droit » (seul type repris), garde-corps posé
 * avec l'escalier (aucun, rive gauche, rive droite, deux rives). Une valeur non valable est signalée et bloque la pose.
 */
import { TeteOptions } from "./tete-options";
import { ChampNombre } from "./champ-nombre";
import { ChoixGardeCorps, type GardeCorpsRampe } from "./barre-rampe";
import { type Id } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface SaisieEscalierBarre {
  readonly depart: Id | null;
  readonly arrivee: Id | null;
  readonly largeur: string;
  readonly marches: string;
  readonly paillasse: string;
  readonly gardeCorps: GardeCorpsRampe;
}

export function BarreEscalier({ saisie, onSaisie, niveaux, valide, lecture }: { saisie: SaisieEscalierBarre; onSaisie: (s: SaisieEscalierBarre) => void; niveaux: readonly { readonly id: Id; readonly nom: string }[]; valide: boolean; lecture: boolean }) {
  const choix = (c: "depart" | "arrivee") => (
    <label className="planche-mur-champ">
      <span>{t(c === "depart" ? "planche.escalier.de" : "planche.escalier.a")}</span>
      <select value={saisie[c] ?? ""} disabled={lecture || niveaux.length === 0} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value === "" ? null : e.target.value })} data-planche-escalier-niveau={c}>
        {niveaux.length === 0 && <option value="">{t("planche.escalier.aucun-niveau")}</option>}
        {niveaux.map((n) => (
          <option key={n.id} value={n.id} translate="no">
            {n.nom}
          </option>
        ))}
      </select>
    </label>
  );
  const champ = (c: "largeur" | "marches" | "paillasse") => (
    <label className="planche-mur-champ">
      <span>{t(`planche.escalier.${c}`)}</span>
      <ChampNombre value={saisie[c]} inputMode={c === "marches" ? "numeric" : "decimal"} disabled={lecture} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-escalier-champ={c} />
      {c !== "marches" && <span aria-hidden="true">m</span>}
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.escalier.barre")} data-planche-options data-planche-escalier-barre>
      <TeteOptions outil="escalier" />
      {choix("depart")}
      {choix("arrivee")}
      {champ("largeur")}
      {champ("marches")}
      {champ("paillasse")}
      <span className="planche-option" role="group" aria-label={t("planche.escalier.droit")} data-planche-option="type">
        <button type="button" aria-pressed={true} disabled={lecture} data-planche-option-valeur="type:droit">
          {t("planche.escalier.droit")}
        </button>
      </span>
      <ChoixGardeCorps valeur={saisie.gardeCorps} onValeur={(gardeCorps) => onSaisie({ ...saisie, gardeCorps })} lecture={lecture} />
    </div>
  );
}

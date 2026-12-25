/**
 * Barre d'options de l'outil Rampe (famille F07, lot 3 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot3a-trace.png`, point 94 validé le 04.12.2026) : nom de l'outil et son raccourci, niveaux de départ et d'arrivée,
 * largeur, pente, palier, épaisseur, garde-corps posé avec la rampe (aucun, rive gauche, rive droite, deux rives), puis
 * la consigne. Une valeur non valable est signalée et bloque la pose.
 */
import { entreeOutil, outilParId, type Id } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export const CHAMPS_RAMPE = ["largeur", "pente", "palier", "epaisseur"] as const;
export type ChampRampe = (typeof CHAMPS_RAMPE)[number];
export const GARDE_CORPS_RAMPE = ["aucun", "gauche", "droite", "deux"] as const;
export type GardeCorpsRampe = (typeof GARDE_CORPS_RAMPE)[number];

export interface SaisieRampeBarre {
  readonly depart: Id | null;
  readonly arrivee: Id | null;
  readonly largeur: string;
  /** Pente en pour cent (« 5 »). */
  readonly pente: string;
  readonly palier: string;
  readonly epaisseur: string;
  readonly gardeCorps: GardeCorpsRampe;
}

export function BarreRampe({ saisie, onSaisie, niveaux, valide, lecture }: { saisie: SaisieRampeBarre; onSaisie: (s: SaisieRampeBarre) => void; niveaux: readonly { readonly id: Id; readonly nom: string }[]; valide: boolean; lecture: boolean }) {
  const outil = entreeOutil("rampe");
  const choix = (c: "depart" | "arrivee") => (
    <label className="planche-mur-champ">
      <span>{t(c === "depart" ? "planche.rampe.de" : "planche.rampe.a")}</span>
      <select value={saisie[c] ?? ""} disabled={lecture || niveaux.length === 0} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value === "" ? null : e.target.value })} data-planche-rampe-niveau={c}>
        {niveaux.length === 0 && <option value="">{t("planche.rampe.aucun-niveau")}</option>}
        {niveaux.map((n) => (
          <option key={n.id} value={n.id} translate="no">
            {n.nom}
          </option>
        ))}
      </select>
    </label>
  );
  const champ = (c: ChampRampe) => (
    <label className="planche-mur-champ">
      <span>{t(`planche.rampe.${c}`)}</span>
      <input value={saisie[c]} inputMode="decimal" disabled={lecture} aria-invalid={!valide && saisie[c].trim() === ""} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-rampe-champ={c} />
      <span aria-hidden="true">{c === "pente" ? "%" : "m"}</span>
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.rampe.barre")} data-planche-options data-planche-rampe-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("rampe")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      {choix("depart")}
      {choix("arrivee")}
      {CHAMPS_RAMPE.map((c) => (
        <span key={c}>{champ(c)}</span>
      ))}
      <label className="planche-mur-champ">
        <span>{t("planche.rampe.garde-corps")}</span>
        <select value={saisie.gardeCorps} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, gardeCorps: e.target.value as GardeCorpsRampe })} data-planche-rampe-garde-corps>
          {GARDE_CORPS_RAMPE.map((g) => (
            <option key={g} value={g}>
              {t(`planche.rampe.garde-corps.${g}`)}
            </option>
          ))}
        </select>
      </label>
      <span className="planche-rampe-aide">{t("planche.rampe.aide")}</span>
    </div>
  );
}

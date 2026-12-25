/** Barre de l'outil Toiture : conserver la commande native, sans raccourci global pour le percement. */
import {
  SOURCES_CONTOUR_TOITURE, TYPES_LUCARNE, TYPES_TOITURE, entreeOutil, lireNombreSaisi, outilParId,
  type SaisieLucarne, type SourceContourToiture, type TypeToiture, type VueOutil,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
type ApercuToiture = NonNullable<VueOutil["toiture"]>;
export type ModeToitureBarre = ApercuToiture["mode"];

export interface SaisieToitureBarre {
  readonly type: TypeToiture;
  readonly pente: string;
  readonly epaisseur: string;
  readonly base: string;
  readonly debord: string;
}

export interface SaisieLucarneBarre {
  readonly type: SaisieLucarne["type"];
  readonly pan: number | null;
  readonly x: string;
  readonly y: string;
  readonly largeur: string;
  readonly profondeur: string;
  readonly hauteur: string;
}

interface PropsBarreToiture {
  readonly saisie: SaisieToitureBarre;
  readonly onSaisie: (s: SaisieToitureBarre) => void;
  readonly lucarne: SaisieLucarneBarre;
  readonly onLucarne: (s: SaisieLucarneBarre) => void;
  readonly contour: SourceContourToiture;
  readonly onContour: (c: SourceContourToiture) => void;
  readonly apercu: ApercuToiture | undefined;
  /** Mur verrouillé qui refuse la toiture : lequel, et pourquoi. */
  readonly raison: string | null;
  readonly onMode: (mode: ModeToitureBarre) => void;
  readonly onValider: () => void;
  readonly peutModifier: boolean;
  readonly ajusterMurs: boolean;
  readonly onAjusterMurs: (actif: boolean) => void;
  readonly valide: boolean;
  readonly lecture: boolean;
  readonly ecrireMetres: (n: number) => string;
}

const champsLucarne = ["x", "y", "largeur", "profondeur", "hauteur"] as const;

export function BarreToiture({ saisie, onSaisie, lucarne, onLucarne, contour, onContour, apercu, raison, onMode, onValider, peutModifier, ajusterMurs, onAjusterMurs, valide, lecture, ecrireMetres }: PropsBarreToiture) {
  const outil = entreeOutil("toiture");
  const mode = apercu?.mode ?? "toiture";
  const champ = (c: "pente" | "epaisseur" | "base" | "debord", unite: string) => (
    <label className="planche-mur-champ">
      <span>{t(`planche.toiture.${c}`)}</span>
      <input value={saisie[c]} inputMode="decimal" disabled={lecture || (c === "pente" && saisie.type === "plate")} aria-invalid={!valide} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-toiture-champ={c} />
      <span aria-hidden="true">{unite}</span>
      {c === "base" && <small>{t("planche.toiture.du-niveau-brut")}</small>}
    </label>
  );
  const cote = (c: "egout" | "faitage", altitude: number | null | undefined) => (
    <span className="planche-option" data-planche-toiture-apercu-cote={c} data-altitude={altitude ?? ""}>
      {t(`planche.info.toiture.${c}`)} : {altitude === undefined || altitude === null ? "—" : `${ecrireMetres(altitude)} m`}
    </span>
  );
  const erreur = apercu?.refus ? [t(`planche.toiture.erreur.${apercu.refus}`), raison].filter(Boolean).join(" ") : null;
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.toiture.barre")} data-planche-options data-planche-toiture-barre data-planche-toiture-mode={mode}>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("toiture")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      <span className="planche-option" role="group" aria-label={t("planche.toiture.mode")}>
        {(["toiture", "modifier", "lucarne"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} disabled={lecture || (m === "modifier" && !peutModifier)} onClick={() => onMode(m)} data-planche-toiture-mode-valeur={m}>
            {t(`planche.toiture.mode.${m}`)}
          </button>
        ))}
      </span>
      {mode === "lucarne" ? (
        <>
          <label className="planche-mur-champ">
            <span>{t("planche.toiture.lucarne.type")}</span>
            <select value={lucarne.type} disabled={lecture} onKeyDown={arreter} onChange={(e) => onLucarne({ ...lucarne, type: e.target.value as SaisieLucarne["type"] })} data-planche-lucarne-type>
              {TYPES_LUCARNE.map((type) => <option key={type} value={type}>{t(`planche.toiture.lucarne.type.${type}`)}</option>)}
            </select>
          </label>
          <label className="planche-mur-champ">
            <span>{t("planche.toiture.lucarne.pan")}</span>
            <select value={lucarne.pan ?? ""} disabled={lecture || !apercu?.pans} onKeyDown={arreter} onChange={(e) => onLucarne({ ...lucarne, pan: e.target.value === "" ? null : Number(e.target.value) })} data-planche-lucarne-pan>
              <option value="">{apercu?.panPointe !== null && apercu?.panPointe !== undefined ? t("planche.toiture.lucarne.pan-pointe", { no: String(apercu.panPointe + 1) }) : t("planche.toiture.lucarne.pan-auto")}</option>
              {Array.from({ length: apercu?.pans ?? 0 }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
            </select>
          </label>
          {champsLucarne.map((c) => {
            const n = lireNombreSaisi(lucarne[c]);
            const coordonnee = c === "x" || c === "y";
            const pointe = coordonnee ? apercu?.centrePointe?.[c] : undefined;
            const invalide = coordonnee ? (lucarne[c] !== "" && n === null) : (n === null || n <= 0);
            return (
              <label className="planche-mur-champ" key={c}>
                <span>{t(`planche.toiture.lucarne.champ.${c}`)}</span>
                <input value={lucarne[c]} inputMode="decimal" disabled={lecture} aria-invalid={invalide} placeholder={pointe === undefined ? undefined : ecrireMetres(pointe)} onKeyDown={arreter} onChange={(e) => onLucarne({ ...lucarne, [c]: e.target.value })} data-planche-lucarne-champ={c} />
                <span aria-hidden="true">m</span>
              </label>
            );
          })}
        </>
      ) : (
        <>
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
          {champ("debord", "m")}
          {mode === "toiture" && (
            <span className="planche-option" role="group" aria-label={t("planche.toiture.contour")} data-planche-option="contour">
              {SOURCES_CONTOUR_TOITURE.map((c) => (
                <button key={c} type="button" aria-pressed={contour === c} disabled={lecture} onClick={() => onContour(c)} data-planche-option-valeur={`contour:${c}`}>
                  {t(`planche.toiture.contour.${c}`)}
                </button>
              ))}
            </span>
          )}
          {mode === "toiture" && (
            <label className="planche-option" title={t("planche.toiture.murs.aide")}>
              <input type="checkbox" checked={ajusterMurs} disabled={lecture} onKeyDown={arreter} onChange={(e) => onAjusterMurs(e.target.checked)} data-planche-toiture-ajuster-murs />
              {t("planche.toiture.murs.ajuster")}
              {ajusterMurs && (apercu?.murs ?? 0) > 0 && <> ({apercu?.murs})</>}
            </label>
          )}
          {cote("egout", apercu?.altitudeEgout)}
          {cote("faitage", apercu?.altitudeFaitage)}
        </>
      )}
      <span role="status" data-planche-toiture-apercu={apercu?.pret ? "pret" : erreur ? "refus" : "attente"}>
        {erreur ?? (apercu?.pret ? t(mode === "lucarne" ? "planche.toiture.lucarne.apercu" : "planche.toiture.apercu") : mode === "lucarne" ? t("planche.toiture.lucarne.attente") : null)}
      </span>
      <button type="button" className="planche-mur-commande" disabled={lecture || !apercu?.pret} onClick={onValider} data-planche-toiture-valider>
        {t(mode === "lucarne" ? "planche.toiture.lucarne.poser" : "planche.toiture.valider")}
      </button>
    </div>
  );
}

/**
 * Barre « Caler la texture » (famille F12, lot 5b, validation 111 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot5c-caler.png`, `f12-lot5d-fil-pipette-projection.png` et
 * `f12-lot5e-telephone.png`) : décalage u × v (mm), angle (degrés), taille du motif (mm, la taille réelle du fichier
 * rappelée), projection plane, boîte ou cylindrique (boîte et cylindre : plusieurs faces choisies), Fil du bois, Pipette,
 * Rétablir le calage par défaut, Caler et Annuler. Aperçu dans la vue, rien n'entre dans le modèle avant « Caler ».
 *
 * La conversion saisie → réglages est pure (`lireSaisieCalage`) et testée. Aucune valeur n'est proposée : la taille par
 * défaut est la taille réelle lue dans le fichier de la bibliothèque.
 */
import { entreeCommande, type ProjectionTexture, type ReglagesCalage } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci } from "./outils-planche";
import "./barre-calepinage.css";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

/** Ce que l'utilisateur a tapé (textes), tel que la barre le montre ; longueurs en mm, angle en degrés. */
export interface SaisieCalage {
  readonly decalageU: string;
  readonly decalageV: string;
  readonly angle: string;
  readonly largeur: string;
  readonly hauteur: string;
  readonly projection: ProjectionTexture;
}

const texte = (x: number) => String(Math.round(x * 1e4) / 1e4).replace(".", ",");
const mm = (m: number) => texte(Math.round(m * 1e4) / 10);
const nombre = (s: string): number | null => {
  const v = s.trim().replace(/\s| /g, "").replace(",", ".");
  return /^[-+]?\d*\.?\d+$/.test(v) ? Number(v) : null;
};

/** Saisie montrée pour des réglages (décalages et taille en mm). */
export const saisieDeReglagesCalage = (r: ReglagesCalage, projection: ProjectionTexture): SaisieCalage => ({
  decalageU: mm(r.decalageU),
  decalageV: mm(r.decalageV),
  angle: texte(r.angle),
  largeur: mm(r.largeur),
  hauteur: mm(r.hauteur),
  projection,
});

export type ChampCalage = "decalageU" | "decalageV" | "angle" | "largeur" | "hauteur";

/** Réglages lus dans la saisie (m, degrés), ou le premier champ illisible. */
export function lireSaisieCalage(s: SaisieCalage): { readonly ok: true; readonly reglages: ReglagesCalage } | { readonly ok: false; readonly champ: ChampCalage } {
  const v: Partial<Record<ChampCalage, number>> = {};
  for (const c of ["decalageU", "decalageV", "angle", "largeur", "hauteur"] as const) {
    const x = nombre(s[c]);
    if (x === null || ((c === "largeur" || c === "hauteur") && x < 1)) return { ok: false, champ: c };
    v[c] = x;
  }
  return { ok: true, reglages: { decalageU: v.decalageU! / 1000, decalageV: v.decalageV! / 1000, angle: v.angle!, largeur: v.largeur! / 1000, hauteur: v.hauteur! / 1000 } };
}

export function BarreCalerTexture({
  saisie,
  onSaisie,
  nomFace,
  tailleFichier,
  plusieurs,
  pipette,
  possible,
  lecture,
  onFilDuBois,
  onPipette,
  onDefaut,
  onCaler,
  onAnnuler,
}: {
  saisie: SaisieCalage;
  onSaisie: (s: SaisieCalage) => void;
  nomFace: string;
  /** Taille réelle lue dans le fichier, en mm (« 1 200 × 200 »). */
  tailleFichier: string;
  /** Plusieurs faces choisies : boîte et cylindre possibles. */
  plusieurs: boolean;
  /** Pipette : null (inactive), « source » (attend la face source) ou « cibles ». */
  pipette: "source" | "cibles" | null;
  possible: boolean;
  lecture: boolean;
  onFilDuBois: () => void;
  onPipette: () => void;
  onDefaut: () => void;
  onCaler: () => void;
  onAnnuler: () => void;
}) {
  const commande = entreeCommande("caler-texture");
  const lu = lireSaisieCalage(saisie);
  const plane = saisie.projection === "plane";
  const champ = (c: ChampCalage, unite: string | null, libelle?: string) => (
    <label className="planche-mur-champ">
      {libelle !== undefined && <span>{libelle}</span>}
      <input
        value={saisie[c]}
        inputMode="decimal"
        size={6}
        disabled={lecture || (!plane && c !== "largeur" && c !== "hauteur")}
        aria-invalid={!lu.ok && lu.champ === c}
        aria-label={t(`planche.caler.champ.${c}`)}
        onKeyDown={arreter}
        onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })}
        data-planche-caler-champ={c}
      />
      {unite && <span aria-hidden="true">{unite}</span>}
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre planche-calepinage-barre planche-caler-barre" role="toolbar" aria-label={t("planche.caler.barre")} data-planche-options data-planche-caler-barre>
      <div className="planche-calepinage-ligne">
        <b className="planche-mur-nom">
          <Pictogramme picto={commande.pictogramme} /> <span>{t("planche.caler.titre")}</span> <span translate="no" className="planche-calepinage-raccourci">{`(${afficherRaccourci(commande.raccourci ?? "")})`}</span>
        </b>
        <span data-planche-caler-face>{t("planche.caler.face", { nom: nomFace })}</span>
      </div>
      <div className="planche-calepinage-ligne">
        {champ("decalageU", null, t("planche.caler.decalage"))}
        <span aria-hidden="true">×</span>
        {champ("decalageV", "mm")}
        {champ("angle", "°", t("planche.caler.angle"))}
        {champ("largeur", null, t("planche.caler.motif"))}
        <span aria-hidden="true">×</span>
        {champ("hauteur", "mm")}
        <small className="planche-caler-fichier" data-planche-caler-fichier>{t("planche.caler.fichier", { taille: tailleFichier })}</small>
      </div>
      <div className="planche-calepinage-ligne">
        <span className="planche-option" role="group" aria-label={t("planche.caler.projection")}>
          <span>{t("planche.caler.projection")}</span>
          {(["plane", "boite", "cylindrique"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={saisie.projection === p} disabled={lecture || (p !== "plane" && !plusieurs)} onClick={() => onSaisie({ ...saisie, projection: p })} data-planche-caler-projection={p}>
              {t(`planche.caler.projection.${p}`)}
            </button>
          ))}
        </span>
        <small className="planche-caler-note">{t("planche.caler.projection.note")}</small>
      </div>
      <div className="planche-calepinage-ligne">
        <button type="button" disabled={lecture} onClick={onFilDuBois} data-planche-caler-fil>{t("planche.caler.fil")}</button>
        <button type="button" disabled={lecture} aria-pressed={pipette !== null} onClick={onPipette} data-planche-caler-pipette>{t("planche.caler.pipette")}</button>
        <button type="button" disabled={lecture} onClick={onDefaut} data-planche-caler-defaut>{t("planche.caler.defaut")}</button>
        <button type="button" className="est-principal" disabled={!possible || !lu.ok} onClick={onCaler} data-planche-caler-valider>{t("planche.caler.caler")}</button>
        <button type="button" onClick={onAnnuler} data-planche-caler-annuler>{t("planche.caler.annuler")}</button>
      </div>
      <p className="planche-mur-aide" data-planche-caler-aide>
        {pipette === "source" ? t("planche.caler.pipette.source") : pipette === "cibles" ? t("planche.caler.pipette.cibles") : t("planche.caler.aide")}
      </p>
    </div>
  );
}

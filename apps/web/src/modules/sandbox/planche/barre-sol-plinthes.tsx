/**
 * Barre d'options de l'outil Sol et plinthes (famille F07, lot 6 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot6a-pose.png`, point 108 validé le 05.12.2026) : nom de l'outil et son raccourci, épaisseur du sol (avec le sol
 * fini du niveau du local survolé, lu), hauteur par épaisseur de la plinthe, puis la consigne. Un champ vide = élément
 * non généré ; les valeurs sont contrôlées au clic.
 */
import { entreeOutil, outilParId } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export const CHAMPS_SOL_PLINTHES = ["sol", "hauteur", "epaisseur"] as const;
export type ChampSolPlinthes = (typeof CHAMPS_SOL_PLINTHES)[number];
export type SaisieSolPlinthesBarre = Readonly<Record<ChampSolPlinthes, string>>;

export function BarreSolPlinthes({ saisie, onSaisie, lecture, solFini }: { saisie: SaisieSolPlinthesBarre; onSaisie: (s: SaisieSolPlinthesBarre) => void; lecture: boolean; solFini: string | null }) {
  const outil = entreeOutil("sol-plinthes");
  const champ = (c: ChampSolPlinthes, libelle?: string) => (
    <label className="planche-mur-champ">
      {libelle && <span>{libelle}</span>}
      <input value={saisie[c]} inputMode="decimal" size={5} disabled={lecture} aria-label={t(`planche.sol-plinthes.champ.${c}`)} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-sol-plinthes-champ={c} />
      <span aria-hidden="true">m</span>
    </label>
  );
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.sol-plinthes.barre")} data-planche-options data-planche-sol-plinthes-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("sol-plinthes")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      {champ("sol", `${t("planche.sol-plinthes.sol")} ${t("planche.sol-plinthes.epaisseur")}`)}
      {solFini !== null && <span className="planche-rampe-aide" data-planche-sol-plinthes-solfini>{solFini}</span>}
      {champ("hauteur", `${t("planche.sol-plinthes.plinthe")} ${t("planche.sol-plinthes.hauteur")}`)}
      {champ("epaisseur", t("planche.sol-plinthes.par"))}
      <span className="planche-rampe-aide">{t("planche.sol-plinthes.aide")}</span>
    </div>
  );
}

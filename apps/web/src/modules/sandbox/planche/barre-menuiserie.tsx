/**
 * Barre d'options de l'outil Menuiserie (famille F07, lot 5 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot5a-pose.png`, point 99 validé le 05.12.2026) : nom de l'outil et son raccourci, dormant (largeur × profondeur),
 * ouvrant, vitrage, seuil, pose et sa valeur, petits-bois (colonnes × rangées, largeur), puis la consigne. Les valeurs sont
 * contrôlées au clic, selon le genre de la baie visée (une porte n'a ni vitrage ni petits-bois).
 */
import { entreeOutil, outilParId, type PoseMenuiserie } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export const CHAMPS_MENUISERIE = ["dormant", "profondeur", "ouvrant", "vitrage", "seuil", "decalage", "colonnes", "rangees", "petitBois"] as const;
export type ChampMenuiserie = (typeof CHAMPS_MENUISERIE)[number];

export type SaisieMenuiserieBarre = Readonly<Record<ChampMenuiserie, string>> & { readonly pose: PoseMenuiserie };

/** Champ numérique de la barre (unité m, sauf les carreaux) ; `libelle` absent = pas d'étiquette (suite d'un champ). */
function Champ({ c, saisie, onSaisie, lecture, libelle }: { c: ChampMenuiserie; saisie: SaisieMenuiserieBarre; onSaisie: (s: SaisieMenuiserieBarre) => void; lecture: boolean; libelle?: string }) {
  const carreaux = c === "colonnes" || c === "rangees";
  return (
    <label className="planche-mur-champ">
      {libelle && <span>{libelle}</span>}
      <input value={saisie[c]} inputMode={carreaux ? "numeric" : "decimal"} size={carreaux ? 2 : 5} disabled={lecture} aria-label={t(`planche.menuiserie.champ.${c}`)} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })} data-planche-menuiserie-champ={c} />
      {!carreaux && <span aria-hidden="true">m</span>}
    </label>
  );
}

export function BarreMenuiserie({ saisie, onSaisie, lecture }: { saisie: SaisieMenuiserieBarre; onSaisie: (s: SaisieMenuiserieBarre) => void; lecture: boolean }) {
  const outil = entreeOutil("menuiserie");
  const champ = (c: ChampMenuiserie, libelle?: string) => <Champ c={c} saisie={saisie} onSaisie={onSaisie} lecture={lecture} {...(libelle ? { libelle } : {})} />;
  return (
    <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("planche.menuiserie.barre")} data-planche-options data-planche-menuiserie-barre>
      <b className="planche-mur-nom">
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{`${nomOutil(outilParId("menuiserie")!)} (${afficherRaccourci(outil.raccourci ?? "")})`}</span>
      </b>
      {champ("dormant", t("planche.menuiserie.dormant"))}
      {champ("profondeur", t("planche.menuiserie.par"))}
      {champ("ouvrant", t("planche.menuiserie.ouvrant"))}
      {champ("vitrage", t("planche.menuiserie.vitrage"))}
      {champ("seuil", t("planche.menuiserie.seuil"))}
      <label className="planche-mur-champ">
        <span>{t("planche.menuiserie.pose")}</span>
        <select value={saisie.pose} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, pose: e.target.value === "applique" ? "applique" : "tableau" })} data-planche-menuiserie-pose>
          <option value="tableau">{t("planche.menuiserie.pose.tableau")}</option>
          <option value="applique">{t("planche.menuiserie.pose.applique")}</option>
        </select>
      </label>
      {champ("decalage")}
      {champ("colonnes", t("planche.menuiserie.petits-bois"))}
      {champ("rangees", t("planche.menuiserie.par"))}
      {champ("petitBois", t("planche.menuiserie.carreaux"))}
      <span className="planche-rampe-aide">{t("planche.menuiserie.aide")}</span>
    </div>
  );
}

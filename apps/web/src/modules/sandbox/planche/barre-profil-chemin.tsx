/**
 * Barre d'options de l'outil Profil le long d'un chemin (famille F07, lot 7 ; maquette `analyses/familles/F07-Architecture/
 * maquettes/f07-lot7a-pose.png`, point 110 validé le 05.12.2026, options A) : nom de l'outil et son raccourci, chemin
 * (tracé, rive de dalle, d'escalier, de rampe), section (la section courante des profilés, lue), sa pose et sa hauteur,
 * « + un profil » (garde la section courante et sa pose pour en superposer une autre), élément répété (composant du projet),
 * sa répartition et sa valeur. Aucune section ni aucun pas fournis par Fadi.
 */
import { POSES_SECTION, REPARTITIONS_ELEMENT, entreeOutil, outilParId, type GenreSourceChemin, type PoseSection, type RepartitionElement, type SectionChemin, type SectionCourante } from "@parcours/sandbox-planche-model";
import { majuscule, t } from "../messages";
import { ChampUnite } from "./champ-unite";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export const CHEMINS_PROFIL: readonly GenreSourceChemin[] = ["trace", "rive", "escalier", "rampe"];

export interface SaisieProfilCheminBarre {
  readonly suivre: GenreSourceChemin;
  readonly pose: PoseSection;
  readonly hauteur: string;
  /** Profils gardés par « + un profil » (posés avec la section courante). */
  readonly ajoutes: readonly SectionChemin[];
  /** Composant répété (définition), ou `null`. */
  readonly element: string | null;
  readonly repartition: RepartitionElement;
  readonly valeur: string;
}

export function BarreProfilChemin({
  saisie,
  onSaisie,
  section,
  composants,
  hauteurValable,
  lecture,
  ecrire,
}: {
  saisie: SaisieProfilCheminBarre;
  onSaisie: (s: SaisieProfilCheminBarre) => void;
  section: SectionCourante | null;
  composants: readonly { readonly id: string; readonly nom: string }[];
  hauteurValable: number | null;
  lecture: boolean;
  ecrire: (v: number) => string;
}) {
  const outil = entreeOutil("profil-chemin");
  const ajouter = () => {
    if (!section || hauteurValable === null) return;
    onSaisie({ ...saisie, ajoutes: [...saisie.ajoutes, { designation: section.designation, section: section.section, source: section.source, pose: saisie.pose, hauteur: hauteurValable }] });
  };
  return (
    <div className="planche-options-outil planche-mur-barre planche-profil-chemin-barre" role="toolbar" aria-label={t("planche.profil-chemin.barre")} data-planche-options data-planche-profil-chemin-barre>
      <b className="planche-mur-nom" title={afficherRaccourci(outil.raccourci ?? "")}>
        <Pictogramme picto={outil.pictogramme} /> <span translate="no">{nomOutil(outilParId("profil-chemin")!)}</span>
      </b>
      <label className="planche-mur-champ">
        <span>{t("planche.profil-chemin.chemin")}</span>
        <select value={saisie.suivre} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, suivre: e.target.value as GenreSourceChemin })} data-planche-profil-chemin-suivre>
          {CHEMINS_PROFIL.map((s) => (
            <option key={s} value={s}>
              {t(`planche.profil-chemin.suivre.${s}`)}
            </option>
          ))}
        </select>
      </label>
      {saisie.ajoutes.length > 0 && (
        <span className="planche-mur-champ" data-planche-profil-chemin-ajoutes={saisie.ajoutes.length}>
          {saisie.ajoutes.map((s, i) => `${i + 1}. ${s.designation} ${t("planche.profil-chemin.a")} ${ecrire(s.hauteur)} m`).join(" ; ")}
          <button type="button" disabled={lecture} onClick={() => onSaisie({ ...saisie, ajoutes: [] })} data-planche-profil-chemin-vider>
            {t("planche.profil-chemin.vider")}
          </button>
        </span>
      )}
      <span className="planche-mur-champ" data-planche-profil-chemin-section={section ? section.designation : ""}>
        <span>{t("planche.profil-chemin.section")}</span> <b>{section ? section.designation : t("planche.profil-chemin.section.aucune")}</b>{" "}
        <span className="planche-option-nom">{t("planche.profil-chemin.section.note")}</span>
      </span>
      <label className="planche-mur-champ">
        <span>{majuscule(t("planche.profil-chemin.pose"))}</span>
        <select value={saisie.pose} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, pose: e.target.value as PoseSection })} data-planche-profil-chemin-pose>
          {POSES_SECTION.map((p) => (
            <option key={p} value={p}>
              {t(`planche.profil-chemin.pose.${p}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="planche-mur-champ">
        <span>{t("planche.profil-chemin.hauteur.court")}</span>
        <ChampUnite unite="m" value={saisie.hauteur} inputMode="decimal" disabled={lecture} aria-label={t("planche.profil-chemin.hauteur")} aria-invalid={hauteurValable === null} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, hauteur: e.target.value })} data-planche-profil-chemin-hauteur />
      </label>
      <button type="button" disabled={lecture || !section || hauteurValable === null} onClick={ajouter} data-planche-profil-chemin-ajouter>
        {t("planche.profil-chemin.ajouter")}
      </button>
      <label className="planche-mur-champ">
        <span>{t("planche.profil-chemin.element")}</span>
        <select value={saisie.element ?? ""} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, element: e.target.value === "" ? null : e.target.value })} data-planche-profil-chemin-element>
          <option value="">{t("planche.profil-chemin.element.aucun")}</option>
          {composants.map((c) => (
            <option key={c.id} value={c.id} translate="no">
              {c.nom}
            </option>
          ))}
        </select>
      </label>
      {saisie.element !== null && (
        <>
          <label className="planche-mur-champ">
            <span>{t("planche.profil-chemin.repartition")}</span>
          <select value={saisie.repartition} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, repartition: e.target.value as RepartitionElement })} data-planche-profil-chemin-repartition>
            {REPARTITIONS_ELEMENT.map((r) => (
              <option key={r} value={r}>
                {t(`planche.profil-chemin.repartition.${r}`)}
              </option>
            ))}
          </select>
          </label>
          <label className="planche-mur-champ">
            <span>{majuscule(t(`planche.profil-chemin.valeur.${saisie.repartition}`))}</span>
            <ChampUnite unite={saisie.repartition === "nombre" ? "" : "m"} value={saisie.valeur} inputMode="decimal" disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, valeur: e.target.value })} data-planche-profil-chemin-valeur />
          </label>
        </>
      )}
    </div>
  );
}

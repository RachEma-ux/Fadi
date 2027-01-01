/**
 * X-360 : section « Autour du bâtiment » du panneau « Publier la présentation » (maquette `x360-maquette/`, visée le
 * 25.12.2026). Pliée au départ avec une ligne de résumé ; terrain et voisins en volume sont des réglages du panneau (sans
 * raccourci), comme l'accord de les montrer sur le lien. Crédits tels que déclarés par la source : une licence ou une
 * attribution absente se lit « licence non déclarée » ou « attribution non déclarée ». La scène allégée se lit sur deux lignes, avec puis sans les abords ;
 * au-delà du budget du téléphone, elle part sans eux (la complète les garde) et la section le dit.
 */
import type { ChoixAbords, CreditAbord, EtatAbords } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { NOMBRES } from "../../../lib/i18n";
import { SectionPliable } from "./section-pliable";
import { tailleLisible } from "./panneau-scene-presentation";

/** Mesure des deux versions de la scène allégée, faite à la préparation. */
export type MesureAbords =
  | { readonly etat: "mesure" }
  | { readonly etat: "erreur"; readonly erreur: string }
  | { readonly etat: "pret"; readonly avec: { readonly triangles: number; readonly octets: number | null }; readonly sans: { readonly triangles: number; readonly octets: number }; readonly budget: number; readonly horsAllegee: boolean };

const n = (x: number) => x.toLocaleString(NOMBRES);
const ou = (v: string | null, k: `planche.publication.abords.${"licence-non-declaree" | "attribution-non-declaree" | "sans-titre"}`) => v ?? t(k);

/** Ligne de crédit du panneau (titre · licence · attribution, une valeur absente est dite « non déclarée »). */
export function texteCredit(c: CreditAbord): string {
  return t(c.role === "terrain" ? "planche.publication.abords.credit.terrain" : "planche.publication.abords.credit.bati", {
    titre: ou(c.titre, "planche.publication.abords.sans-titre"),
    licence: ou(c.licence, "planche.publication.abords.licence-non-declaree"),
    attribution: ou(c.attribution, "planche.publication.abords.attribution-non-declaree"),
  });
}

/** Ligne de crédits du lecteur : titre, licence et attribution, comme au panneau (une valeur absente est dite « non déclarée »). */
export function texteCreditsLecteur(credits: readonly CreditAbord[]): string | null {
  if (credits.length === 0) return null;
  const un = (c: CreditAbord) => t(c.role === "terrain" ? "planche.publication.abords.lecteur.terrain" : "planche.publication.abords.lecteur.bati", { titre: ou(c.titre, "planche.publication.abords.sans-titre"), licence: ou(c.licence, "planche.publication.abords.licence-non-declaree"), attribution: ou(c.attribution, "planche.publication.abords.attribution-non-declaree") });
  return t("planche.publication.abords.lecteur", { credits: credits.map(un).join(" · ") });
}

const MOTIFS_ABORDS = ["illisible", "texte-coordonnees", "geometrie-projetee", "a-republier"] as const;
/** Motif d'un refus de la version sans abords, en phrase ; un message déjà rédigé passe tel quel. */
export function texteMotifAbords(motif: string): string {
  return (MOTIFS_ABORDS as readonly string[]).includes(motif) ? t(`planche.publication.abords.motif.${motif as (typeof MOTIFS_ABORDS)[number]}`) : motif;
}

/** Libellé d'une publication listée : montré seulement quand le serveur le dit, accord gardé sinon. */
export const cleLigneAbords = (a: { readonly accord: boolean; readonly montre?: boolean }) =>
  a.montre ? "planche.publication.abords.ligne.montre" as const : a.accord ? "planche.publication.abords.ligne.accord" as const : "planche.publication.abords.ligne.cache" as const;

/** Résumé d'une ligne de la section pliée. */
export function resumeAbords(e: EtatAbords, accord: boolean): string {
  // L'information qui protège vient d'abord : elle reste lisible quand la ligne se coupe à 390 px.
  const parts = [
    t(accord ? "planche.publication.abords.resume.montre" : "planche.publication.abords.resume.cache"),
    ...(e.terrain ? [t("planche.publication.abords.resume.terrain", { n: n(e.terrain.triangles) })] : []),
    ...(e.voisins ? [t("planche.publication.abords.resume.voisins", { volume: n(e.voisins.enVolume), sol: n(e.voisins.auSol) })] : []),
  ];
  return parts.join(" · ");
}

function Case({ coche, onChange, titre, detail, attr, desactivee }: { coche: boolean; onChange: (v: boolean) => void; titre: string; detail: string; attr: string; desactivee?: boolean }) {
  return (
    <label className="planche-publication-case" data-planche-abords-case={attr}>
      <input type="checkbox" checked={coche} disabled={desactivee} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <b>{titre}</b>
        <small>{detail}</small>
      </span>
    </label>
  );
}

export function SectionAbords({ etat, choix, onChoix, accord, onAccord, credits, mesure, calcul }: {
  etat: EtatAbords;
  choix: ChoixAbords;
  onChoix: (c: ChoixAbords) => void;
  accord: boolean;
  onAccord: (a: boolean) => void;
  credits: readonly CreditAbord[];
  mesure: MesureAbords;
  calcul: boolean;
}) {
  return (
    <SectionPliable nom="publication-abords" titre={t("planche.publication.abords.titre")} resume={resumeAbords(etat, accord)}>
      <div data-planche-abords>
        {etat.terrain && (
          <Case attr="terrain" coche={choix.terrain} desactivee={calcul} onChange={(v) => onChoix({ ...choix, terrain: v })} titre={t("planche.publication.abords.terrain")} detail={t("planche.publication.abords.terrain.detail", { n: n(etat.terrain.triangles) })} />
        )}
        {etat.voisins && (
          <Case
            attr="voisins"
            coche={choix.voisins}
            desactivee={calcul || etat.voisins.enVolume + etat.voisins.auSol === 0}
            onChange={(v) => onChoix({ ...choix, voisins: v })}
            titre={t("planche.publication.abords.voisins")}
            detail={`${t("planche.publication.abords.voisins.detail", { volume: n(etat.voisins.enVolume), sol: n(etat.voisins.auSol) })}${etat.voisins.aRecharger > 0 ? ` · ${t("planche.publication.abords.voisins.recharger", { n: n(etat.voisins.aRecharger) })}` : ""}`}
          />
        )}
        <p className="planche-publication-abords-titre">
          <b>{t("planche.publication.abords.credits")}</b>
        </p>
        {credits.length === 0 ? (
          <small data-planche-abords-credits="aucun">{t("planche.publication.abords.credits.aucun")}</small>
        ) : (
          <ul className="planche-publication-abords-credits" data-planche-abords-credits={credits.length}>
            {credits.map((c, i) => (
              <li key={i} translate="no">
                {texteCredit(c)}
              </li>
            ))}
          </ul>
        )}
        <p className="planche-publication-abords-titre" data-planche-abords-allegee={mesure.etat}>
          <b>{t("planche.publication.abords.allegee")}</b>
          {mesure.etat === "pret" ? (
            <>
              <small data-planche-abords-allegee-ligne="avec">{t("planche.publication.abords.allegee.avec", { n: n(mesure.avec.triangles), budget: n(mesure.budget), taille: mesure.avec.octets === null ? "—" : tailleLisible(mesure.avec.octets) })}</small>
              <small data-planche-abords-allegee-ligne="sans">{t("planche.publication.abords.allegee.sans", { n: n(mesure.sans.triangles), taille: tailleLisible(mesure.sans.octets) })}</small>
            </>
          ) : (
            <small>{mesure.etat === "mesure" ? t("planche.publication.abords.allegee.mesure") : t("planche.publication.abords.allegee.erreur", { erreur: texteMotifAbords(mesure.erreur) })}</small>
          )}
        </p>
        {mesure.etat === "pret" && mesure.horsAllegee && (
          <p className="planche-publication-motif" role="note" data-planche-abords-hors-budget>
            {t("planche.publication.abords.hors-budget", { budget: n(mesure.budget) })}
          </p>
        )}
        <div className="planche-publication-abords-accord">
          <Case attr="accord" coche={accord} desactivee={calcul} onChange={onAccord} titre={t("planche.publication.abords.accord")} detail={t("planche.publication.abords.accord.detail")} />
        </div>
      </div>
    </SectionPliable>
  );
}

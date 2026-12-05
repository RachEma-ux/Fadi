/**
 * Panneau d'un profil rouvert (famille F07, lot 7 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot7b-rouvert.png`, point 110 validé le 05.12.2026, options A), ouvert par double-clic sur l'objet : chemin (Modifier
 * le chemin), sections (pose, hauteur, Retirer), source, élément répété (composant, répartition, valeur, nombre posé),
 * bouts, état ; Régénérer, Retirer le profil. Chaque valeur changée régénère en un pas ; modifié à la main, il est figé.
 */
import { useEffect, useState } from "react";
import { POSES_SECTION, REPARTITIONS_ELEMENT, lireChemin, nombreElementsProfil, profilCheminIntact, repereProfilChemin, type ElementRepete, type Modele, type PoseSection, type ProfilChemin, type RepartitionElement } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

export interface PropsPanneauProfilChemin {
  readonly modele: Modele;
  readonly profil: ProfilChemin;
  readonly composants: readonly { readonly id: string; readonly nom: string }[];
  readonly lecture: boolean;
  readonly ecrire: (v: number) => string;
  readonly onPose: (index: number, pose: PoseSection) => void;
  /** Hauteur tapée validée (Entrée ou sortie du champ). */
  readonly onHauteur: (index: number, texte: string) => void;
  readonly onRetirerSection: (index: number) => void;
  readonly onElement: (element: ElementRepete | null) => void;
  /** Valeur de l'élément tapée validée. */
  readonly onValeur: (texte: string) => void;
  readonly onRegenerer: () => void;
  readonly onModifierChemin: () => void;
  readonly onRetirer: () => void;
}

function Champ({ valeur, nom, fige, onValider, donnee }: { valeur: string; nom: string; fige: boolean; onValider: (texte: string) => void; donnee: string }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return (
    <input
      className="planche-garde-corps-champ"
      value={texte}
      inputMode="decimal"
      disabled={fige}
      aria-label={nom}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") valider();
      }}
      data-planche-profil-chemin-champ={donnee}
    />
  );
}

export function PanneauProfilChemin(p: PropsPanneauProfilChemin) {
  const g = p.profil;
  const m = p.modele;
  const intact = profilCheminIntact(m, g);
  const fige = p.lecture || !intact;
  const lu = lireChemin(m, g.chemin);
  const repere = repereProfilChemin(m, g.id);
  const points = g.chemin.genre === "trace" || g.chemin.genre === "rive" ? g.chemin.points.length : (lu?.points.length ?? 0);
  const chemin = lu ? t("planche.profil-chemin.chemin.lu", { genre: t(`planche.profil-chemin.suivre.${g.chemin.genre}`), points: String(points), longueur: p.ecrire(lu.longueurPlan) }) : t("planche.profil-chemin.chemin.illisible");
  const sources = [...new Set(g.sections.map((s) => (s.source.genre === "catalogue" ? t("planche.profil-chemin.source.catalogue", { source: s.source.source, edition: s.source.edition }) : t("planche.profil-chemin.source.saisie"))))];
  const e = g.element;
  const changerElement = (x: Partial<ElementRepete>) => e && p.onElement({ ...e, ...x });
  return (
    <div className="planche-controle planche-garde-corps" data-planche-profil-chemin-id={g.id} data-planche-profil-chemin-etat={intact ? "intact" : "modifie"}>
      <p className="planche-garde-corps-titre">
        <b data-planche-profil-chemin-repere>{t("planche.profil-chemin.titre", { repere })}</b> <span>{t("planche.profil-chemin.rouvert")}</span>
      </p>
      {!intact && <p className="inspecteur-aide" data-planche-profil-chemin-modifie>{t("planche.profil-chemin.modifie")}</p>}
      <table className="planche-garde-corps-valeurs">
        <tbody>
          <tr>
            <th scope="row">{t("planche.profil-chemin.chemin")}</th>
            <td data-planche-profil-chemin-chemin={g.chemin.genre}>
              {chemin}{" "}
              <button type="button" disabled={fige} onClick={p.onModifierChemin} data-planche-profil-chemin-action="chemin">
                {t("planche.profil-chemin.modifier-chemin")}
              </button>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.profil-chemin.sections")}</th>
            <td>
              {g.sections.map((s, i) => (
                <div key={i} data-planche-profil-chemin-ligne={i}>
                  {`${i + 1}. `}
                  <b>{s.designation}</b>
                  {" · "}
                  <select value={s.pose} disabled={fige} aria-label={t("planche.profil-chemin.pose")} onKeyDown={(x) => x.stopPropagation()} onChange={(x) => p.onPose(i, x.target.value as PoseSection)} data-planche-profil-chemin-pose-ligne={i}>
                    {POSES_SECTION.map((q) => (
                      <option key={q} value={q}>
                        {t(`planche.profil-chemin.pose.${q}`)}
                      </option>
                    ))}
                  </select>{" "}
                  {t("planche.profil-chemin.a")} <Champ valeur={p.ecrire(s.hauteur)} nom={t("planche.profil-chemin.hauteur")} fige={fige} onValider={(x) => p.onHauteur(i, x)} donnee={`hauteur:${i}`} />
                  {i > 0 && (
                    <>
                      {" "}
                      <button type="button" disabled={fige} onClick={() => p.onRetirerSection(i)} data-planche-profil-chemin-retirer-section={i}>
                        {t("planche.profil-chemin.retirer-section")}
                      </button>
                    </>
                  )}
                </div>
              ))}
              <span className="planche-garde-corps-lu">{t("planche.profil-chemin.source", { source: sources.join(" ; ") })}</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.profil-chemin.element")}</th>
            <td>
              <select
                value={e?.definition ?? ""}
                disabled={fige}
                aria-label={t("planche.profil-chemin.element")}
                onKeyDown={(x) => x.stopPropagation()}
                onChange={(x) => p.onElement(x.target.value === "" ? null : { definition: x.target.value, repartition: e?.repartition ?? "ajuste", valeur: e?.valeur ?? Number.NaN })}
                data-planche-profil-chemin-element-panneau
              >
                <option value="">{t("planche.profil-chemin.element.aucun")}</option>
                {p.composants.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </select>
              {e && (
                <>
                  {" "}
                  <select value={e.repartition} disabled={fige} aria-label={t("planche.profil-chemin.repartition")} onKeyDown={(x) => x.stopPropagation()} onChange={(x) => changerElement({ repartition: x.target.value as RepartitionElement })} data-planche-profil-chemin-repartition-panneau>
                    {REPARTITIONS_ELEMENT.map((r) => (
                      <option key={r} value={r}>
                        {t(`planche.profil-chemin.repartition.${r}`)}
                      </option>
                    ))}
                  </select>{" "}
                  {t(`planche.profil-chemin.valeur.${e.repartition}`)} <Champ valeur={e.repartition === "nombre" ? String(e.valeur) : p.ecrire(e.valeur)} nom={t(`planche.profil-chemin.valeur.${e.repartition}`)} fige={fige} onValider={p.onValeur} donnee="valeur" />
                  <span data-planche-profil-chemin-poses>{` · ${t("planche.profil-chemin.poses", { nombre: String(nombreElementsProfil(m, g)) })}`}</span>
                </>
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.profil-chemin.bouts")}</th>
            <td>
              {t("planche.profil-chemin.bouts.onglet")}{" "}
              <select value="droites" disabled aria-label={t("planche.profil-chemin.bouts")}>
                <option value="droites">{t("planche.profil-chemin.bouts.droites")}</option>
              </select>
            </td>
          </tr>
        </tbody>
      </table>
      <p data-planche-profil-chemin-suivi>
        <b>{t("planche.profil-chemin.etat")}</b> {intact ? t("planche.profil-chemin.etat.suit") : t("planche.profil-chemin.etat.fige")}
      </p>
      <p className="planche-garde-corps-actions">
        <button type="button" disabled={fige} onClick={p.onRegenerer} data-planche-profil-chemin-action="regenerer">
          {t("planche.profil-chemin.regenerer")}
        </button>{" "}
        <button type="button" disabled={p.lecture} onClick={p.onRetirer} data-planche-profil-chemin-action="retirer">
          {t("planche.profil-chemin.retirer")}
        </button>
      </p>
      <p className="planche-info-note">{t("planche.profil-chemin.note")}</p>
    </div>
  );
}

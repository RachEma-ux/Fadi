/**
 * Panneau d'un profil rouvert (famille F07, lot 7 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot7b-rouvert.png`, point 110 validé le 05.12.2026, options A), ouvert par double-clic sur l'objet : chemin (Modifier
 * le chemin), sections (pose, hauteur, Retirer), source, élément répété (composant, répartition, valeur, nombre posé),
 * bouts, état ; Régénérer, Retirer le profil. Chaque valeur changée régénère en un pas ; modifié à la main, il est figé.
 */
import { useEffect, useState } from "react";
import { POSES_SECTION, REPARTITIONS_ELEMENT, lireChemin, nombreElementsProfil, profilCheminIntact, repereProfilChemin, type ElementRepete, type Modele, type PoseSection, type ProfilChemin, type RepartitionElement } from "@parcours/sandbox-planche-model";
import { majuscule, t } from "../messages";
import { ChampUnite } from "./champ-unite";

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
  /** Valeur tapée validée, avec le composant et la répartition affichés. */
  readonly onValeur: (texte: string, element: Omit<ElementRepete, "valeur">) => void;
  readonly onRegenerer: () => void;
  readonly onModifierChemin: () => void;
  readonly onRetirer: () => void;
}

function Champ({ valeur, nom, unite, fige, onValider, donnee }: { valeur: string; nom: string; unite: string; fige: boolean; onValider: (texte: string) => void; donnee: string }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return (
    <ChampUnite
      unite={unite}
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
  // Composant ou répartition choisis avant que la valeur soit connue : gardés ici, champ vide, posés avec leur valeur. Un
  // pas en mètres ne devient jamais un nombre, ni l'inverse.
  const [attente, setAttente] = useState<Omit<ElementRepete, "valeur"> | null>(null);
  useEffect(() => setAttente(null), [g.element]);
  const e = attente ?? g.element;
  const choisirElement = (x: Omit<ElementRepete, "valeur">) => {
    const pose = g.element;
    if (!pose || (pose.repartition === "nombre") !== (x.repartition === "nombre")) return setAttente(x);
    setAttente(null);
    if (pose.definition !== x.definition || pose.repartition !== x.repartition) p.onElement({ ...x, valeur: pose.valeur });
  };
  return (
    <div className="planche-controle planche-garde-corps planche-profil-chemin planche-champs" data-planche-profil-chemin-id={g.id} data-planche-profil-chemin-etat={intact ? "intact" : "modifie"}>
      <p className="planche-garde-corps-titre">
        <b data-planche-profil-chemin-repere>{t("planche.profil-chemin.titre", { repere })}</b> <span>{t("planche.profil-chemin.rouvert")}</span>
      </p>
      {!intact && <p className="inspecteur-aide" data-planche-profil-chemin-modifie>{t("planche.profil-chemin.modifie")}</p>}
      <table className="planche-garde-corps-valeurs">
        <tbody>
          <tr>
            <th scope="row">{t("planche.profil-chemin.chemin")}</th>
            <td data-planche-profil-chemin-chemin={g.chemin.genre}>
              <p>{chemin}</p>
              <button type="button" disabled={fige} onClick={p.onModifierChemin} data-planche-profil-chemin-action="chemin">
                {t("planche.profil-chemin.modifier-chemin")}
              </button>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.profil-chemin.sections")}</th>
            <td>
              {g.sections.map((s, i) => (
                <div key={i} className="planche-profil-chemin-champs" data-planche-profil-chemin-ligne={i}>
                  <p>
                    {`${i + 1}. `}
                    <b>{s.designation}</b>
                  </p>
                  <label>
                    <span>{majuscule(t("planche.profil-chemin.pose"))}</span>
                    <select value={s.pose} disabled={fige} onKeyDown={(x) => x.stopPropagation()} onChange={(x) => p.onPose(i, x.target.value as PoseSection)} data-planche-profil-chemin-pose-ligne={i}>
                      {POSES_SECTION.map((q) => (
                        <option key={q} value={q}>
                          {t(`planche.profil-chemin.pose.${q}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>{t("planche.profil-chemin.hauteur.court")}</span>
                    <Champ valeur={p.ecrire(s.hauteur)} nom={t("planche.profil-chemin.hauteur")} unite="m" fige={fige} onValider={(x) => p.onHauteur(i, x)} donnee={`hauteur:${i}`} />
                  </label>
                  {i > 0 && (
                    <button type="button" disabled={fige} onClick={() => p.onRetirerSection(i)} data-planche-profil-chemin-retirer-section={i}>
                      {t("planche.profil-chemin.retirer-section")}
                    </button>
                  )}
                </div>
              ))}
              <span className="planche-garde-corps-lu">{t("planche.profil-chemin.source", { source: sources.join(" ; ") })}</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.profil-chemin.element")}</th>
            <td>
              <div className="planche-profil-chemin-champs">
              <label>
              <span>{t("planche.profil-chemin.composant")}</span>
              <select
                value={e?.definition ?? ""}
                disabled={fige}
                aria-label={t("planche.profil-chemin.element")}
                onKeyDown={(x) => x.stopPropagation()}
                onChange={(x) => {
                  if (x.target.value !== "") return choisirElement({ definition: x.target.value, repartition: e?.repartition ?? "ajuste" });
                  setAttente(null);
                  if (g.element) p.onElement(null);
                }}
                data-planche-profil-chemin-element-panneau
              >
                <option value="">{t("planche.profil-chemin.element.aucun")}</option>
                {p.composants.map((c) => (
                  <option key={c.id} value={c.id} translate="no">
                    {c.nom}
                  </option>
                ))}
              </select>
              </label>
              {e && (
                <>
                  <label>
                  <span>{t("planche.profil-chemin.repartition")}</span>
                  <select value={e.repartition} disabled={fige} onKeyDown={(x) => x.stopPropagation()} onChange={(x) => choisirElement({ definition: e.definition, repartition: x.target.value as RepartitionElement })} data-planche-profil-chemin-repartition-panneau>
                    {REPARTITIONS_ELEMENT.map((r) => (
                      <option key={r} value={r}>
                        {t(`planche.profil-chemin.repartition.${r}`)}
                      </option>
                    ))}
                  </select>
                  </label>
                  <label>
                    <span>{majuscule(t(`planche.profil-chemin.valeur.${e.repartition}`))}</span>
                    <Champ key={attente ? "attente" : "pose"} valeur={attente || !g.element ? "" : g.element.repartition === "nombre" ? String(g.element.valeur) : p.ecrire(g.element.valeur)} nom={t(`planche.profil-chemin.valeur.${e.repartition}`)} unite={e.repartition === "nombre" ? "" : "m"} fige={fige} onValider={(x) => p.onValeur(x, e)} donnee="valeur" />
                  </label>
                  {attente ? (
                    <p role="status" data-planche-profil-chemin-attente>{t("planche.profil-chemin.element.attente")}</p>
                  ) : (
                    <p data-planche-profil-chemin-poses>{t("planche.profil-chemin.poses", { nombre: String(nombreElementsProfil(m, g)) })}</p>
                  )}
                </>
              )}
              </div>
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
        <b>{t("planche.profil-chemin.etat")}</b> {intact ? t(g.chemin.genre === "rive" ? "planche.profil-chemin.etat.rive" : "planche.profil-chemin.etat.suit") : t("planche.profil-chemin.etat.fige")}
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

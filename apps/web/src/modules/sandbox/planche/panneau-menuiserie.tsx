/**
 * Panneau d'une menuiserie générée, rouverte par double-clic (famille F07, lot 5 ; maquette
 * `analyses/familles/F07-Architecture/maquettes/f07-lot5b-rouverte.png`, point 99 validé le 05.12.2026) : baie lue (jamais
 * saisie ici), valeurs saisies (une valeur changée régénère la menuiserie en un pas), « Aligner sur une couche » (nus lus
 * sur les couches du mur), Régénérer et Retirer la menuiserie. Une menuiserie modifiée à la main n'est plus suivie : ses
 * champs sont figés et c'est dit.
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useState } from "react";
import { type MenuiserieGeneree, type Modele, type PoseMenuiserie, baieDeMenuiserie, menuiserieIntacte, nusDesCouches, repereMenuiserie } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { ChampMenuiserie } from "./barre-menuiserie";

function Champ({ valeur, nom, fige, onValider }: { valeur: string; nom: ChampMenuiserie; fige: boolean; onValider: (texte: string) => void }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return (
    <ChampNombre
      className="planche-garde-corps-champ"
      value={texte}
      inputMode="decimal"
      disabled={fige}
      aria-label={t(`planche.menuiserie.champ.${nom}`)}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") valider();
      }}
      data-planche-menuiserie-valeur={nom}
    />
  );
}

export interface PropsPanneauMenuiserie {
  readonly modele: Modele;
  readonly menuiserie: MenuiserieGeneree;
  readonly lecture: boolean;
  readonly ecrire: (v: number) => string;
  /** Valeur tapée validée (Entrée ou sortie du champ). */
  readonly onModifier: (champ: ChampMenuiserie, texte: string) => void;
  readonly onPose: (pose: PoseMenuiserie) => void;
  readonly onAligner: (retrait: number) => void;
  readonly onRegenerer: () => void;
  readonly onRetirer: () => void;
}

export function PanneauMenuiserie(p: PropsPanneauMenuiserie) {
  const g = p.menuiserie;
  const m = p.modele;
  const intact = menuiserieIntacte(m, g);
  const fige = p.lecture || !intact;
  const lu = baieDeMenuiserie(m, g);
  const b = lu?.baie;
  const vitree = b?.genre === "fenetre" || b?.genre === "porte-fenetre";
  const seuil = b?.genre === "porte" || b?.genre === "porte-fenetre";
  const champ = (c: ChampMenuiserie) => <Champ valeur={c === "colonnes" || c === "rangees" ? String(g[c]) : p.ecrire(g[c])} nom={c} fige={fige} onValider={(x) => p.onModifier(c, x)} />;
  const nus = lu ? nusDesCouches(lu.mur, lu.baie.cote) : [];
  const nom = (x: string | null) => x ?? t("planche.menuiserie.couche.sans-nom");
  return (
    <div className="planche-controle planche-garde-corps" data-planche-menuiserie={g.id} data-planche-menuiserie-etat={intact ? "intact" : "modifie"}>
      <p className="planche-garde-corps-titre">
        <b data-planche-menuiserie-repere>{t("planche.menuiserie.titre", { repere: repereMenuiserie(m, g) })}</b> <span>{t("planche.menuiserie.rouverte")}</span>
      </p>
      {!intact && <p className="inspecteur-aide" data-planche-menuiserie-modifiee>{t("planche.menuiserie.modifiee")}</p>}
      <table className="planche-garde-corps-valeurs">
        <tbody>
          <tr>
            <th scope="row">{t("planche.menuiserie.baie")}</th>
            <td data-planche-menuiserie-baie={b ? (b.repere ?? b.id) : ""}>
              {b && lu
                ? t("planche.menuiserie.baie.lue", { repere: b.repere ?? b.id, genre: t(`planche.baie.genre.${b.genre}`), largeur: p.ecrire(b.largeur), hauteur: p.ecrire(b.hauteur), allege: p.ecrire(b.allege), vantaux: String(b.vantaux), mur: lu.mur.id })
                : t("planche.menuiserie.erreur.baie-absente")}{" "}
              <span className="planche-garde-corps-lu">{t("planche.menuiserie.lu")}</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.menuiserie.dormant")}</th>
            <td>
              {t("planche.menuiserie.largeur")} {champ("dormant")} · {t("planche.menuiserie.profondeur")} {champ("profondeur")}
            </td>
          </tr>
          {vitree && (
            <>
              <tr>
                <th scope="row">{t("planche.menuiserie.ouvrant")}</th>
                <td>
                  {t("planche.menuiserie.largeur")} {champ("ouvrant")}
                </td>
              </tr>
              <tr>
                <th scope="row">{t("planche.menuiserie.vitrage")}</th>
                <td>
                  {t("planche.menuiserie.epaisseur")} {champ("vitrage")}
                </td>
              </tr>
            </>
          )}
          <tr>
            <th scope="row">{t("planche.menuiserie.seuil")}</th>
            <td>
              {seuil ? (
                <>
                  {t("planche.menuiserie.hauteur")} {champ("seuil")} <span className="planche-garde-corps-lu">{t("planche.menuiserie.seuil.aucun")}</span>
                </>
              ) : (
                <span className="planche-garde-corps-lu">{t("planche.menuiserie.seuil.sans-objet")}</span>
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.menuiserie.pose")}</th>
            <td>
              <select value={g.pose} disabled={fige} onChange={(e) => p.onPose(e.target.value === "applique" ? "applique" : "tableau")} onKeyDown={(e) => e.stopPropagation()} data-planche-menuiserie-panneau-pose>
                <option value="tableau">{t("planche.menuiserie.pose.tableau")}</option>
                <option value="applique">{t("planche.menuiserie.pose.applique")}</option>
              </select>{" "}
              {champ("decalage")} {t(g.pose === "tableau" ? "planche.menuiserie.decalage.tableau" : "planche.menuiserie.decalage.applique")}
            </td>
          </tr>
          {g.pose === "tableau" && nus.length > 0 && (
            <tr>
              <th scope="row" />
              <td data-planche-menuiserie-nus={nus.length}>
                {t("planche.menuiserie.aligner")}{" "}
                {nus.map((n, i) => (
                  <button key={i} type="button" disabled={fige} onClick={() => p.onAligner(n.retrait)} data-planche-menuiserie-aligner={i}>
                    {t("planche.menuiserie.aligner.nu", { avant: nom(n.avant), apres: nom(n.apres), retrait: p.ecrire(n.retrait) })}
                  </button>
                ))}
              </td>
            </tr>
          )}
          {vitree && (
            <tr>
              <th scope="row">{t("planche.menuiserie.petits-bois")}</th>
              <td>
                {champ("colonnes")} {t("planche.menuiserie.par")} {champ("rangees")} {t("planche.menuiserie.carreaux.vantail")} · {t("planche.menuiserie.largeur")} {champ("petitBois")}{" "}
                <span className="planche-garde-corps-lu">{t("planche.menuiserie.petits-bois.aucun")}</span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p data-planche-menuiserie-suivi>{intact ? t("planche.menuiserie.etat.suit") : t("planche.menuiserie.etat.fige")}</p>
      <div className="planche-garde-corps-actions">
        <button type="button" disabled={fige} onClick={p.onRegenerer} data-planche-menuiserie-regenerer>
          {t("planche.menuiserie.regenerer")}
        </button>
        <button type="button" disabled={p.lecture} onClick={p.onRetirer} data-planche-menuiserie-retirer>
          {t("planche.menuiserie.retirer")}
        </button>
      </div>
      <p className="planche-garde-corps-lu">{t("planche.menuiserie.note")}</p>
    </div>
  );
}

/**
 * Panneau « Tableau des menuiseries » (famille F07, lot 2 : D4-F5-008 ; maquettes `analyses/familles/F07-Architecture/
 * maquettes/f07-lot2a-tableau.png` et `f07-lot2b-csv.png`, point 25 validé le 29.11.2026). Une ligne par baie des murs de
 * la Planche, lue sur son mur : rien n'est saisi ici. Filtres par niveau et par genre, tri par colonne (clic sur le
 * titre), ligne choisie montrée dans la vue, sélection des murs hôtes, export CSV des lignes affichées.
 */
import { useState } from "react";
import { COLONNES_MENUISERIES, filtrerMenuiseries, totauxMenuiseries, trierMenuiseries, type ColonneMenuiseries, type GenreBaie, type LigneMenuiserie } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { texteMetres } from "./panneau-bibliotheque";

const GENRES: readonly GenreBaie[] = ["fenetre", "porte", "porte-fenetre", "ouverture"];

export interface PropsPanneauMenuiseries {
  readonly lignes: readonly LigneMenuiserie[];
  readonly niveaux: readonly { readonly id: string; readonly nom: string }[];
  readonly separateur: "." | ",";
  /** Repère de la baie montrée dans la vue, sinon `null`. */
  readonly montree: string | null;
  readonly onMontrer: (l: LigneMenuiserie | null) => void;
  /** Sélectionne les murs hôtes des lignes données. */
  readonly onSelectionner: (lignes: readonly LigneMenuiserie[]) => void;
  readonly onExporter: (lignes: readonly LigneMenuiserie[]) => void;
}

export function PanneauMenuiseries(p: PropsPanneauMenuiseries) {
  const m = (x: number) => texteMetres(x, p.separateur);
  const [tri, setTri] = useState<{ colonne: ColonneMenuiseries; sens: 1 | -1 }>({ colonne: "repere", sens: 1 });
  const [niveau, setNiveau] = useState<string | null>(null);
  const [genre, setGenre] = useState<GenreBaie | null>(null);
  const affichees = trierMenuiseries(filtrerMenuiseries(p.lignes, { niveau, genre }), tri.colonne, tri.sens);
  const choisie = affichees.find((l) => l.repere === p.montree) ?? null;
  const sansNiveau = p.lignes.some((l) => l.niveau === null);
  const trier = (c: ColonneMenuiseries) => setTri((x) => (x.colonne === c ? { colonne: c, sens: x.sens === 1 ? -1 : 1 } : { colonne: c, sens: 1 }));
  const sens = (l: LigneMenuiserie) => (l.sens ? t("planche.menuiseries.sens", { main: t(`planche.menuiseries.cote.${l.sens.main}`), cote: t(`planche.menuiseries.cote.${l.sens.cote}`) }) : "—");
  const totaux = totauxMenuiseries(affichees).map((x) => t(`planche.menuiseries.total.${x.genre}`, { nombre: String(x.nombre) }));
  return (
    <div className="planche-controle planche-menuiseries" data-planche-menuiseries={affichees.length}>
      <p className="planche-menuiseries-filtres">
        <span className="planche-menuiseries-intro">{t("planche.menuiseries.intro")}</span>
        <label>
          {t("planche.menuiseries.niveau")}{" "}
          <select value={niveau ?? "*"} onChange={(e) => setNiveau(e.target.value === "*" ? null : e.target.value)} data-planche-menuiseries-filtre="niveau">
            <option value="*">{t("planche.menuiseries.tous")}</option>
            {p.niveaux.map((n) => (
              <option key={n.id} value={n.id} translate="no">{n.nom}</option>
            ))}
            {sansNiveau && <option value="">{t("planche.menuiseries.sans-niveau")}</option>}
          </select>
        </label>{" "}
        <label>
          {t("planche.menuiseries.genre")}{" "}
          <select value={genre ?? "*"} onChange={(e) => setGenre(e.target.value === "*" ? null : (e.target.value as GenreBaie))} data-planche-menuiseries-filtre="genre">
            <option value="*">{t("planche.menuiseries.tous")}</option>
            {GENRES.map((g) => (
              <option key={g} value={g}>{t(`planche.menuiseries.genre.${g}`)}</option>
            ))}
          </select>
        </label>
      </p>
      {p.lignes.length === 0 ? (
        <p className="inspecteur-aide" data-planche-menuiseries-vide>{t("planche.menuiseries.vide")}</p>
      ) : affichees.length === 0 ? (
        <p className="inspecteur-aide" data-planche-menuiseries-vide="filtre">{t("planche.menuiseries.vide.filtre")}</p>
      ) : (
        <div className="planche-menuiseries-defile">
          <table className="planche-menuiseries-liste">
            <thead>
              <tr>
                {COLONNES_MENUISERIES.map((c) => (
                  <th key={c} aria-sort={tri.colonne === c ? (tri.sens === 1 ? "ascending" : "descending") : "none"}>
                    <button type="button" onClick={() => trier(c)} title={t("planche.menuiseries.trier", { colonne: t(`planche.menuiseries.col.${c}`) })} data-planche-menuiseries-trier={c}>
                      {t(`planche.menuiseries.col.${c}`)}
                      {tri.colonne === c ? (tri.sens === 1 ? " ▲" : " ▼") : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {affichees.map((l) => (
                <tr key={l.repere} className={l.repere === p.montree ? "sel" : undefined} onClick={() => p.onMontrer(l.repere === p.montree ? null : l)} aria-selected={l.repere === p.montree} data-planche-menuiseries-ligne={l.repere}>
                  <td><b>{l.repere}</b></td>
                  <td translate="no">{l.niveau?.nom ?? "—"}</td>
                  <td>{t(`planche.menuiseries.genre.${l.genre}`)}</td>
                  <td>{`${m(l.largeur)} × ${m(l.hauteur)}`}</td>
                  <td>{m(l.allege)}</td>
                  <td>{l.vantaux ?? "—"}</td>
                  <td>{sens(l)}</td>
                  <td>
                    {l.type ? l.type.nom : <span className="planche-menuiseries-sans-type">{t("planche.menuiseries.sans-type")}</span>}
                    {` · ${m(l.epaisseur)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {p.lignes.length > 0 && (
        <p className="planche-menuiseries-pied">
          <b data-planche-menuiseries-total={affichees.length}>{t("planche.menuiseries.baies", { nombre: String(affichees.length) })}</b>
          {totaux.length ? ` : ${totaux.join(", ")}` : ""}{" "}
          <button type="button" disabled={affichees.length === 0} title={t("planche.menuiseries.selectionner.aide")} onClick={() => p.onSelectionner(choisie ? [choisie] : affichees)} data-planche-menuiseries-action="selectionner">
            {t("planche.menuiseries.selectionner")}
          </button>{" "}
          <button type="button" disabled={affichees.length === 0} onClick={() => p.onExporter(affichees)} data-planche-menuiseries-action="exporter">
            {t("planche.menuiseries.exporter")}
          </button>
        </p>
      )}
      <p className="planche-info-note">{t("planche.menuiseries.note")}</p>
    </div>
  );
}

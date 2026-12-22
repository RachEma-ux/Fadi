/**
 * Panneaux « Scinder le mur » et « Joindre les murs » (cas 4, lot C1, suite point 3 : D4-F5-073 ; maquettes
 * `cas-4/maquettes/c1-suite-3a-scinder.png` et `c1-suite-3b-joindre.png`). Présentation seulement : l'aperçu (moitiés,
 * baies, cotes à réparer, geste) est calculé par la Planche sur le modèle courant, sans rien modifier ; Scinder et Joindre
 * font un seul pas d'historique.
 */
import { ChampNombre } from "./champ-nombre";
import { t } from "../messages";
import { texteMetres } from "./panneau-bibliotheque";

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export interface MoitieApercu {
  readonly nom: string;
  readonly longueur: number;
  readonly baies: readonly string[];
}

export interface PropsPanneauScinder {
  /** Mur seul sélectionné (nom affiché et longueur de son axe), sinon `null`. */
  readonly mur: { readonly nom: string; readonly longueur: number } | null;
  readonly distance: string;
  /** Aperçu de la coupe à la distance saisie ; `null` si elle est refusée ou illisible. */
  readonly apercu: { readonly a: MoitieApercu; readonly b: MoitieApercu; readonly cotes: number } | null;
  readonly erreur: string | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onDistance: (texte: string) => void;
  readonly onScinder: () => void;
  readonly onAnnuler: () => void;
}

function LigneGarde({ libelle, etat, alerte, cle }: { libelle: string; etat: string; alerte?: boolean; cle: string }) {
  return (
    <tr data-planche-garde={cle}>
      <td>{libelle}</td>
      <td className={alerte ? "planche-scinder-alerte" : "planche-scinder-ok"}>{etat}</td>
    </tr>
  );
}

export function PanneauScinderMur(p: PropsPanneauScinder) {
  const m = (x: number) => texteMetres(x, p.separateur);
  if (!p.mur) return <div className="planche-controle planche-scinder" data-planche-scinder="aucun"><p className="inspecteur-aide">{t("planche.scinder-mur.aucun")}</p></div>;
  const cotes = p.apercu?.cotes ?? 0;
  return (
    <div className="planche-controle planche-scinder" data-planche-scinder="mur">
      <p className="inspecteur-aide">{t("planche.scinder-mur.intro")}</p>
      <label className="planche-scinder-distance">
        {t("planche.scinder-mur.distance")}{" "}
        <ChampNombre value={p.distance} inputMode="decimal" disabled={p.lecture} aria-invalid={p.erreur !== null} onKeyDown={(e) => { arreter(e); if (e.key === "Enter" && p.apercu) p.onScinder(); }} onChange={(e) => p.onDistance(e.target.value)} data-planche-scinder-distance />{" "}
        <small>{t("planche.scinder-mur.longueur", { longueur: m(p.mur.longueur) })}</small>
      </label>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th>{t("planche.scinder-mur.moitie")}</th>
            <th className="n">{t("planche.scinder-mur.colonne.longueur")}</th>
            <th>{t("planche.scinder-mur.colonne.baies")}</th>
          </tr>
        </thead>
        <tbody>
          {p.apercu &&
            [p.apercu.a, p.apercu.b].map((x, k) => (
              <tr key={k} className={k === 1 ? "sel" : undefined} data-planche-scinder-moitie={k + 1} data-longueur={x.longueur}>
                <td translate="no">{x.nom}</td>
                <td className="n">{m(x.longueur)}</td>
                <td data-planche-scinder-baies={x.baies.join(" ")}>{x.baies.join(", ")}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <table className="planche-scinder-table planche-scinder-garde">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.scinder-mur.garde")}</th>
          </tr>
        </thead>
        <tbody>
          <LigneGarde cle="parametres" libelle={t("planche.scinder-mur.garde.parametres")} etat={t("planche.scinder-mur.oui")} />
          <LigneGarde cle="niveau" libelle={t("planche.scinder-mur.garde.niveau")} etat={t("planche.scinder-mur.oui")} />
          <LigneGarde cle="baies" libelle={t("planche.scinder-mur.garde.baies")} etat={t("planche.scinder-mur.reaffectees")} />
          <LigneGarde cle="raccords" libelle={t("planche.scinder-mur.garde.raccords")} etat={t("planche.scinder-mur.recalcules")} />
          <LigneGarde cle="cotes" libelle={t("planche.scinder-mur.garde.cotes", { nombre: String(cotes) })} etat={cotes ? t("planche.scinder-mur.a-reparer") : t("planche.scinder-mur.aucune")} alerte={cotes > 0} />
        </tbody>
      </table>
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={p.lecture || !p.apercu} onClick={p.onScinder} data-planche-scinder-valider>
          {t("planche.scinder-mur.scinder")}
        </button>
        <button type="button" onClick={p.onAnnuler} data-planche-scinder-annuler>
          {t("planche.scinder-mur.annuler")}
        </button>
      </div>
      {p.erreur && <p className="planche-scinder-erreur" role="alert" data-planche-scinder-erreur>{p.erreur}</p>}
      <p className="inspecteur-aide">{t("planche.scinder-mur.pied")}</p>
    </div>
  );
}

export interface PropsPanneauJoindre {
  /** Deux murs sélectionnés, dans l'ordre du choix (le premier change), sinon `null`. */
  readonly murs: { readonly a: string; readonly b: string } | null;
  /** Aperçu du geste ; `null` si le geste est refusé (erreur dite). */
  readonly apercu: { readonly genre: "fusion" | "prolonge" | "raccourci"; readonly longueur: number; readonly cotes: number } | null;
  readonly erreur: string | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onJoindre: () => void;
  readonly onAnnuler: () => void;
}

export function PanneauJoindreMurs(p: PropsPanneauJoindre) {
  const m = (x: number) => texteMetres(x, p.separateur);
  if (!p.murs) return <div className="planche-controle planche-scinder" data-planche-joindre="aucun"><p className="inspecteur-aide">{t("planche.joindre-murs.aucun")}</p></div>;
  const a = p.apercu;
  const cotes = a?.cotes ?? 0;
  const geste = !a ? "" : a.genre === "fusion" ? t("planche.joindre-murs.geste.fusion", { mur: p.murs.b }) : t(`planche.joindre-murs.geste.${a.genre}`, { mur: p.murs.b, longueur: m(a.longueur) });
  return (
    <div className="planche-controle planche-scinder" data-planche-joindre={a?.genre ?? "refuse"}>
      <p className="inspecteur-aide">{t("planche.joindre-murs.intro")}</p>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th>{t("planche.joindre-murs.mur")}</th>
            <th>{t("planche.joindre-murs.geste")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="sel" data-planche-joindre-mur="1">
            <td>{t("planche.joindre-murs.premier", { mur: p.murs.a })}</td>
            <td data-planche-joindre-geste>{geste}</td>
          </tr>
          <tr data-planche-joindre-mur="2">
            <td>{p.murs.b}</td>
            <td>{a ? (a.genre === "fusion" ? t("planche.joindre-murs.geste.retire") : t("planche.joindre-murs.geste.inchange")) : ""}</td>
          </tr>
        </tbody>
      </table>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th>{t("planche.joindre-murs.cas")}</th>
            <th>{t("planche.joindre-murs.resultat")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t("planche.joindre-murs.cas.alignes")}</td>
            <td>{t("planche.joindre-murs.resultat.alignes")}</td>
          </tr>
          <tr>
            <td>{t("planche.joindre-murs.cas.croisent")}</td>
            <td>{t("planche.joindre-murs.resultat.croisent")}</td>
          </tr>
          <tr>
            <td>{t("planche.joindre-murs.cas.paralleles")}</td>
            <td className="planche-scinder-refus">{t("planche.joindre-murs.resultat.paralleles")}</td>
          </tr>
        </tbody>
      </table>
      <table className="planche-scinder-table planche-scinder-garde">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.joindre-murs.suivi")}</th>
          </tr>
        </thead>
        <tbody>
          <LigneGarde cle="baies" libelle={t("planche.joindre-murs.suivi.baies")} etat={t("planche.joindre-murs.gardees")} />
          <LigneGarde cle="raccords" libelle={t("planche.joindre-murs.suivi.raccords")} etat={t("planche.scinder-mur.recalcules")} />
          <LigneGarde cle="cotes" libelle={t("planche.joindre-murs.suivi.cotes", { nombre: String(cotes) })} etat={cotes ? t("planche.scinder-mur.a-reparer") : t("planche.scinder-mur.aucune")} alerte={cotes > 0} />
        </tbody>
      </table>
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={p.lecture || !a} onClick={p.onJoindre} data-planche-joindre-valider>
          {t("planche.joindre-murs.joindre")}
        </button>
        <button type="button" onClick={p.onAnnuler} data-planche-joindre-annuler>
          {t("planche.scinder-mur.annuler")}
        </button>
      </div>
      {p.erreur && <p className="planche-scinder-erreur" role="alert" data-planche-joindre-erreur>{p.erreur}</p>}
      <p className="inspecteur-aide">{t("planche.joindre-murs.pied")}</p>
    </div>
  );
}

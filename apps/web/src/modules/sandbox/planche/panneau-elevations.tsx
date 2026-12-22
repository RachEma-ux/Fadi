/**
 * Panneau « Élévations développées » (cas 4, lot C1, étape 8 : D5-F6-032 ; maquettes `cas-4/maquettes/c1-etape-8a-*.png`
 * et `c1-etape-8b-*.png`). Les murs se choisissent dans le dessin (un clic par mur, raccordés bout à bout, trois au plus) ;
 * le panneau montre leur ordre, le côté vu, la profondeur des objets montrés (saisie, 0,05 m par défaut), la référence
 * des hauteurs, l'échelle et le compte des objets numérotés et sans numéro ; « Poser sur une feuille » ajoute la vue.
 */
import { ChampNombre } from "./champ-nombre";
import { ECHELLES_SERIE, type ElevationProjetee, type Feuille } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { texteMetres } from "./panneau-bibliotheque";

export interface MurChoisi {
  readonly id: string;
  readonly nom: string;
  readonly longueur: number | null;
}

export interface PropsPanneauElevations {
  readonly murs: readonly MurChoisi[];
  readonly nom: string;
  readonly cote: "interieur" | "exterieur";
  readonly profondeur: string;
  readonly echelle: number;
  readonly feuilles: readonly Feuille[];
  readonly feuille: string;
  readonly projection: ElevationProjetee | null;
  readonly erreur: string | null;
  readonly note: string | null;
  readonly apercu: string | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onNom: (v: string) => void;
  readonly onCote: (v: "interieur" | "exterieur") => void;
  readonly onProfondeur: (v: string) => void;
  readonly onEchelle: (v: number) => void;
  readonly onFeuille: (v: string) => void;
  readonly onRetirer: (id: string) => void;
  readonly onVider: () => void;
  readonly onPoser: () => void;
  readonly onApercu: () => void;
}

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function PanneauElevations(p: PropsPanneauElevations) {
  const m = (x: number) => texteMetres(x, p.separateur);
  const pr = p.projection;
  const numerotes = pr ? pr.objets.filter((o) => o.numero !== null) : [];
  const sansNumero = pr ? pr.objets.length - numerotes.length : 0;
  const reference = !pr
    ? t("planche.elevations.reference.aucune")
    : pr.reference.genre === "fini"
      ? t("planche.elevations.reference.fini", { niveau: pr.reference.niveau ?? "" })
      : pr.reference.genre === "brut"
        ? t("planche.elevations.reference.brut", { niveau: pr.reference.niveau ?? "" })
        : t("planche.elevations.reference.pied");
  const longueurVue = (id: string) => {
    if (!pr) return null;
    const w = pr.murs.find((x) => x.mur === id);
    return w ? Math.round((w.x1 - w.x0) * 1000) : null;
  };
  return (
    <div className="planche-controle planche-elevations" data-planche-elevations={p.murs.length}>
      <table className="planche-elevations-murs">
        <thead>
          <tr>
            <th>{t("planche.elevations.ordre")}</th>
            <th>{t("planche.elevations.mur")}</th>
            <th className="n">{t("planche.elevations.longueur")}</th>
            <th aria-label={t("planche.elevations.retirer")} />
          </tr>
        </thead>
        <tbody>
          {p.murs.map((w, i) => {
            const l = longueurVue(w.id);
            return (
              <tr key={w.id} className="sel" data-planche-elevation-mur={w.id}>
                <td>{i + 1}</td>
                <td translate="no">{w.nom}</td>
                <td className="n" data-planche-elevation-longueur={l ?? ""}>{l !== null ? t("planche.elevations.mm", { valeur: String(l).replace(/\B(?=(\d{3})+$)/g, " ") }) : ""}</td>
                <td>
                  {!p.lecture && (
                    <button type="button" onClick={() => p.onRetirer(w.id)} data-planche-elevation-retirer={w.id}>
                      {t("planche.elevations.retirer")}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {p.murs.length < 3 && (
            <tr>
              <td className="planche-elevations-attente">{p.murs.length + 1}</td>
              <td className="planche-elevations-attente" colSpan={3}>
                {t(p.murs.length === 0 ? "planche.elevations.cliquer.premier" : p.murs.length === 1 ? "planche.elevations.cliquer.second" : "planche.elevations.cliquer.troisieme")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <label className="planche-elevations-ligne">
        <span>{t("planche.elevations.nom")}</span>
        <input value={p.nom} disabled={p.lecture} maxLength={40} onKeyDown={arreter} onChange={(e) => p.onNom(e.target.value)} data-planche-elevation-champ="nom" />
      </label>
      <label className="planche-elevations-ligne">
        <span>{t("planche.elevations.cote")}</span>
        <select value={p.cote} disabled={p.lecture} onKeyDown={arreter} onChange={(e) => p.onCote(e.target.value as "interieur" | "exterieur")} data-planche-elevation-champ="cote">
          <option value="interieur">{t("planche.elevations.cote.interieur")}</option>
          <option value="exterieur">{t("planche.elevations.cote.exterieur")}</option>
        </select>
      </label>
      <label className="planche-elevations-ligne">
        <span>{t("planche.elevations.objets")}</span>
        <span className="planche-elevations-profondeur">
          {t("planche.elevations.objets.avant")}
          <ChampNombre value={p.profondeur} disabled={p.lecture} inputMode="decimal" onKeyDown={arreter} onChange={(e) => p.onProfondeur(e.target.value)} data-planche-elevation-champ="profondeur" />
          {t("planche.elevations.objets.apres")}
        </span>
      </label>
      <div className="planche-elevations-ligne">
        <span>{t("planche.elevations.hauteurs")}</span>
        <span className="planche-elevations-valeur" data-planche-elevation-reference={pr?.reference.genre ?? ""}>
          {reference}
        </span>
      </div>
      <label className="planche-elevations-ligne">
        <span>{t("planche.elevations.echelle")}</span>
        <select value={p.echelle} disabled={p.lecture} onKeyDown={arreter} onChange={(e) => p.onEchelle(Number(e.target.value))} data-planche-elevation-champ="echelle">
          {ECHELLES_SERIE.map((e) => (
            <option key={e} value={e}>{`1:${e}`}</option>
          ))}
        </select>
      </label>
      <label className="planche-elevations-ligne">
        <span>{t("planche.elevations.feuille")}</span>
        <select value={p.feuille} disabled={p.lecture} onKeyDown={arreter} onChange={(e) => p.onFeuille(e.target.value)} data-planche-elevation-champ="feuille">
          <option value="">{t("planche.elevations.feuille.nouvelle")}</option>
          {p.feuilles.map((f) => (
            <option key={f.id} value={f.id} translate="no">{`${f.numero} ${f.nom}`.trim()}</option>
          ))}
        </select>
      </label>
      {pr && (
        <p className="planche-elevations-caissons" data-planche-elevation-objets={`${numerotes.length}/${sansNumero}`}>
          <b>{t("planche.elevations.caissons")}</b>{" "}
          {t(numerotes.length === 1 ? "planche.elevations.caissons.numerote" : "planche.elevations.caissons.numerotes", { nombre: String(numerotes.length), liste: numerotes.map((o) => o.numero).join(", ") })}
          {sansNumero > 0 && (
            <>
              {" ; "}
              <span className="planche-elevations-sans" data-planche-elevation-sans-numero={sansNumero}>
                <b>{t("planche.elevations.caissons.sans", { nombre: String(sansNumero) })}</b>
                {t("planche.elevations.caissons.signale")}
              </span>
            </>
          )}
        </p>
      )}
      {pr && <p className="inspecteur-aide" data-planche-elevation-total={Math.round(pr.longueur * 1000)}>{t("planche.elevations.total", { longueur: m(pr.longueur) })}</p>}
      {p.erreur && <p className="planche-message" role="alert" data-planche-elevation-erreur>{p.erreur}</p>}
      {p.note && <p className="inspecteur-aide" data-planche-elevation-note>{p.note}</p>}
      <div className="planche-elevations-boutons">
        <button type="button" disabled={p.lecture || !pr} onClick={p.onPoser} data-planche-elevation-poser>
          {t("planche.elevations.poser")}
        </button>{" "}
        <button type="button" disabled={!pr} onClick={p.onApercu} data-planche-elevation-apercu-bouton>
          {t("planche.elevations.apercu")}
        </button>{" "}
        {p.murs.length > 0 && !p.lecture && (
          <button type="button" onClick={p.onVider} data-planche-elevation-vider>
            {t("planche.elevations.vider")}
          </button>
        )}
      </div>
      {p.apercu && <img className="planche-elevations-apercu" alt={t("planche.elevations.apercu")} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.apercu)}`} data-planche-elevation-apercu />}
      <p className="inspecteur-aide">{t("planche.elevations.note")}</p>
    </div>
  );
}

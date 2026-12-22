/**
 * Panneau « Réduire le maillage » (cas 4, lot C1, suite point 4 : D3-F15b-001 ; maquettes
 * `cas-4/maquettes/c1-suite-4a-reduire.png` et `c1-suite-4b-refus.png`). Présentation seulement : l'aperçu est calculé
 * hors du fil principal par la Planche, sans rien modifier ; « Réduire » fait un seul pas d'historique.
 */
import { ChampNombre } from "./champ-nombre";
import { t } from "../messages";

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export interface ApercuReduirePanneau {
  readonly facesAvant: number;
  /** `null` tant que le calcul n'a rien rendu. */
  readonly facesApres: number | null;
  /** Écart réel mesuré, en mm ; `null` tant que le calcul n'a rien rendu. */
  readonly ecartMm: number | null;
  readonly vives: number | null;
  readonly vivesGardees: number | null;
  /** (F06, lot 5) Noms des matières de l'objet et frontières gardées ; absents tant que le calcul n'a rien rendu. */
  readonly matieres?: readonly string[] | null;
  readonly frontieres?: number | null;
}

export interface PropsPanneauReduire {
  /** Objet seul sélectionné, sinon `null`. */
  readonly objet: { readonly nom: string; readonly genre: "groupe" | "composant"; readonly occurrences: number } | null;
  readonly part: string;
  readonly ecartMax: string;
  readonly angle: string;
  readonly apercu: ApercuReduirePanneau | null;
  readonly calcul: boolean;
  /** Écart au-delà de l'écart admis (18c) : cellule en rouge, bouton grisé. */
  readonly refusEcart: boolean;
  readonly erreur: string | null;
  readonly lecture: boolean;
  readonly possible: boolean;
  readonly separateur: "." | ",";
  readonly onPart: (texte: string) => void;
  readonly onEcartMax: (texte: string) => void;
  readonly onAngle: (texte: string) => void;
  readonly onReduire: () => void;
  readonly onAnnuler: () => void;
}

const entier = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

function Saisie({ valeur, unite, cle, lecture, onChange, onValider }: { valeur: string; unite: string; cle: string; lecture: boolean; onChange: (x: string) => void; onValider: () => void }) {
  return (
    <td className="planche-reduire-saisie">
      <ChampNombre value={valeur} inputMode="decimal" disabled={lecture} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") onValider(); }} onChange={(e) => onChange(e.target.value)} data-planche-reduire-saisie={cle} /> {unite}
    </td>
  );
}

export function PanneauReduireMaillage(p: PropsPanneauReduire) {
  if (!p.objet) return <div className="planche-controle planche-scinder" data-planche-reduire="aucun"><p className="inspecteur-aide">{t("planche.reduire-maillage.aucun")}</p></div>;
  const a = p.apercu;
  const mm = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(".", p.separateur);
  const note = p.objet.genre === "groupe" ? t("planche.reduire-maillage.groupe") : p.objet.occurrences > 1 ? t("planche.reduire-maillage.composant", { nombre: String(p.objet.occurrences) }) : t("planche.reduire-maillage.composant-un");
  const enCours = p.calcul ? t("planche.reduire-maillage.calcul") : "";
  return (
    <div className="planche-controle planche-scinder planche-reduire" data-planche-reduire={p.calcul ? "calcul" : p.possible ? "pret" : "refuse"}>
      <p className="inspecteur-aide">{t("planche.reduire-maillage.intro")}</p>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.reduire-maillage.cible")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="sel">
            <td>{t("planche.reduire-maillage.part")}</td>
            <Saisie cle="part" valeur={p.part} unite="%" lecture={p.lecture} onChange={p.onPart} onValider={() => p.possible && p.onReduire()} />
          </tr>
          <tr>
            <td>{t("planche.reduire-maillage.ecart-max")}</td>
            <Saisie cle="ecart" valeur={p.ecartMax} unite="mm" lecture={p.lecture} onChange={p.onEcartMax} onValider={() => p.possible && p.onReduire()} />
          </tr>
          <tr>
            <td>{t("planche.reduire-maillage.angle")}</td>
            <Saisie cle="angle" valeur={p.angle} unite="°" lecture={p.lecture} onChange={p.onAngle} onValider={() => p.possible && p.onReduire()} />
          </tr>
        </tbody>
      </table>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th>{t("planche.reduire-maillage.apercu")}</th>
            <th className="n">{t("planche.reduire-maillage.avant")}</th>
            <th className="n">{t("planche.reduire-maillage.apres")}</th>
          </tr>
        </thead>
        <tbody>
          <tr data-planche-reduire-ligne="faces">
            <td>{t("planche.reduire-maillage.faces")}</td>
            <td className="n" data-valeur={a?.facesAvant ?? ""}>{a ? entier(a.facesAvant) : ""}</td>
            <td className="n" data-valeur={a?.facesApres ?? ""}>{a?.facesApres != null ? entier(a.facesApres) : enCours}</td>
          </tr>
          <tr data-planche-reduire-ligne="ecart">
            <td>{t("planche.reduire-maillage.ecart")}</td>
            <td className="n">—</td>
            <td className={`n ${p.refusEcart ? "planche-scinder-alerte" : "planche-scinder-ok"}`} data-valeur={a?.ecartMm ?? ""}>{a?.ecartMm != null ? `${mm(a.ecartMm)} mm` : ""}</td>
          </tr>
          <tr data-planche-reduire-ligne="vives">
            <td>{t("planche.reduire-maillage.vives")}</td>
            <td className="n">{a?.vives ?? ""}</td>
            <td className={`n ${a?.vives != null && a.vivesGardees != null && a.vivesGardees < a.vives ? "planche-scinder-alerte" : "planche-scinder-ok"}`} data-valeur={a?.vivesGardees ?? ""}>{a?.vivesGardees != null ? t("planche.reduire-maillage.gardees", { nombre: String(a.vivesGardees) }) : ""}</td>
          </tr>
          {a?.matieres && a.matieres.length > 1 && (
            <>
              <tr data-planche-reduire-ligne="matieres">
                <td>{t("planche.reduire-maillage.matieres")}</td>
                <td />
                <td className="n" data-valeur={a.matieres.length}>{t("planche.reduire-maillage.matieres.valeur", { nombre: String(a.matieres.length), noms: a.matieres.join(", ") })}</td>
              </tr>
              <tr data-planche-reduire-ligne="frontieres">
                <td>{t("planche.reduire-maillage.frontieres")}</td>
                <td className="n">{a.frontieres ?? ""}</td>
                <td className="n planche-scinder-ok" data-valeur={a.frontieres ?? ""}>{a.frontieres != null ? t("planche.reduire-maillage.frontieres.gardees", { nombre: entier(a.frontieres) }) : ""}</td>
              </tr>
              <tr>
                <td colSpan={3} className="planche-reduire-frontieres-aide">{t("planche.reduire-maillage.frontieres.aide")}</td>
              </tr>
            </>
          )}
          <tr>
            <td>{t("planche.reduire-maillage.attributs")}</td>
            <td />
            <td className="n planche-scinder-ok">{t("planche.reduire-maillage.gardes")}</td>
          </tr>
        </tbody>
      </table>
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={p.lecture || !p.possible} onClick={p.onReduire} data-planche-reduire-valider>
          {t("planche.reduire-maillage.reduire")}
        </button>
        <button type="button" onClick={p.onAnnuler} data-planche-reduire-annuler>
          {t("planche.scinder-mur.annuler")}
        </button>
      </div>
      {p.erreur ? (
        <p className="planche-scinder-erreur" role="alert" data-planche-reduire-erreur>
          {p.erreur}
        </p>
      ) : (
        <p className="planche-reduire-note" data-planche-reduire-note>
          {note}
        </p>
      )}
      <p className="inspecteur-aide">{t("planche.reduire-maillage.pied")}</p>
    </div>
  );
}

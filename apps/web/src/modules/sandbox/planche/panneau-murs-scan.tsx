/**
 * Panneau « Murs depuis un plan scanné » (cas 4, lot C1, suite point 5b : D4-F23-036 ; maquette
 * `cas-4/maquettes/c1-suite-5b-scan.png`). Présentation seulement : la détection est faite hors du fil principal par la
 * Planche ; chaque proposition est acceptée, rejetée ou passée une à une (Entrée, Suppr, Tab), rien n'est appliqué en bloc.
 */
import { ChampNombre } from "./champ-nombre";
import { t } from "../messages";

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export type EtatPropositionScan = "accepte" | "rejete" | "en-cours" | "a-venir";

export interface LignePropositionScan {
  readonly id: string;
  readonly numero: number;
  readonly epaisseur: number;
  readonly longueur: number;
  /** Écart au trait (mm). */
  readonly ecartMm: number;
  readonly baies: readonly { readonly genre: "porte" | "fenetre"; readonly largeur: number }[];
  readonly etat: EtatPropositionScan;
}

export interface PropsPanneauMursScan {
  /** Nom du fond, `null` s'il n'y en a aucun. */
  readonly fond: string | null;
  readonly epaisseurMin: string;
  readonly epaisseurMax: string;
  readonly longueur: string;
  readonly lignes: readonly LignePropositionScan[] | null;
  readonly calcul: boolean;
  readonly erreur: string | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onReglage: (cle: "epaisseurMin" | "epaisseurMax" | "longueur", valeur: string) => void;
  readonly onAccepter: () => void;
  readonly onRejeter: () => void;
  readonly onSuivante: () => void;
  readonly onFermer: () => void;
}

/** Lignes montrées au plus ; les suivantes sont résumées. */
const LIGNES_MONTREES = 6;

export function PanneauMursScan(p: PropsPanneauMursScan) {
  if (p.fond === null) return <div className="planche-controle planche-scinder" data-planche-murs-scan="aucun"><p className="inspecteur-aide">{t("planche.murs-scan.aucun-fond")}</p></div>;
  const n = (x: number, d = 2) => x.toFixed(d).replace(".", p.separateur);
  const champ = (cle: "epaisseurMin" | "epaisseurMax" | "longueur", valeur: string) => (
    <ChampNombre value={valeur} inputMode="decimal" disabled={p.lecture} onKeyDown={arreter} onChange={(e) => p.onReglage(cle, e.target.value)} data-planche-murs-scan-saisie={cle} />
  );
  const lignes = p.lignes ?? [];
  const courante = lignes.findIndex((l) => l.etat === "en-cours");
  // Fenêtre de lignes autour de la proposition en cours.
  const debut = Math.max(0, Math.min(courante < 0 ? 0 : courante - 2, lignes.length - LIGNES_MONTREES));
  const montrees = lignes.slice(debut, debut + LIGNES_MONTREES);
  const autres = lignes.length - montrees.length;
  const possible = !p.lecture && courante >= 0;
  const etat = p.calcul ? "calcul" : p.erreur ? "refuse" : courante >= 0 ? "pret" : p.lignes ? "fini" : "calcul";
  return (
    <div
      className="planche-controle planche-scinder planche-murs-scan"
      data-planche-murs-scan={etat}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        // Touches du panneau : elles ne vont pas à la vue (Suppr y effacerait la sélection).
        if (e.key === "Enter" || e.key === "Delete" || e.key === "Backspace" || e.key === "Tab") e.stopPropagation();
        if (e.key === "Enter" && possible) {
          e.preventDefault();
          p.onAccepter();
        } else if ((e.key === "Delete" || e.key === "Backspace") && possible) {
          e.preventDefault();
          p.onRejeter();
        } else if (e.key === "Tab" && possible) {
          e.preventDefault();
          p.onSuivante();
        }
      }}
    >
      <p className="inspecteur-aide">{t("planche.murs-scan.intro")}</p>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.murs-scan.detection")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t("planche.murs-scan.epaisseur")}</td>
            <td className="planche-reduire-saisie">
              {champ("epaisseurMin", p.epaisseurMin)} {t("planche.murs-scan.a")} {champ("epaisseurMax", p.epaisseurMax)} m
            </td>
          </tr>
          <tr>
            <td>{t("planche.murs-scan.longueur")}</td>
            <td className="planche-reduire-saisie">{champ("longueur", p.longueur)} m</td>
          </tr>
        </tbody>
      </table>
      {p.calcul && <p className="inspecteur-aide" data-planche-murs-scan-calcul>{t("planche.murs-scan.calcul")}</p>}
      {lignes.length > 0 && (
        <table className="planche-scinder-table planche-murs-scan-table">
          <thead>
            <tr>
              <th>{t("planche.murs-scan.proposition")}</th>
              <th className="n">{t("planche.murs-scan.col.epaisseur")}</th>
              <th className="n">{t("planche.murs-scan.col.longueur")}</th>
              <th className="n">{t("planche.murs-scan.col.ecart")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {montrees.map((l) => (
              <tr key={l.id} className={l.etat === "en-cours" ? "sel" : undefined} data-planche-murs-scan-ligne={l.id} data-etat={l.etat} data-epaisseur={l.epaisseur} data-longueur={l.longueur} data-ecart={l.ecartMm}>
                <td>
                  {l.etat === "en-cours" ? <b>{t("planche.murs-scan.mur", { n: String(l.numero) })}</b> : t("planche.murs-scan.mur", { n: String(l.numero) })}
                  {l.baies.map((b, i) => (
                    <span key={i} data-planche-murs-scan-baie={b.genre}>
                      {" + "}
                      {t(`planche.murs-scan.baie.${b.genre}`, { l: n(b.largeur) })}
                    </span>
                  ))}
                </td>
                <td className="n">{n(l.epaisseur)} m</td>
                <td className="n">{n(l.longueur)} m</td>
                <td className={`n${l.etat === "accepte" ? " planche-murs-scan-ok" : ""}`}>{l.etat === "a-venir" ? "—" : `${Math.round(l.ecartMm)} mm`}</td>
                <td className={`planche-murs-scan-etat planche-murs-scan-${l.etat}`}>{t(`planche.murs-scan.etat.${l.etat}`)}</td>
              </tr>
            ))}
            {autres > 0 && (
              <tr>
                <td colSpan={5} className="planche-volume-indicatif" data-planche-murs-scan-autres={autres}>
                  {t("planche.murs-scan.autres", { n: String(autres) })}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={!possible} onClick={p.onAccepter} data-planche-murs-scan-accepter>
          {t("planche.murs-scan.accepter")}
        </button>
        <button type="button" disabled={!possible} onClick={p.onRejeter} data-planche-murs-scan-rejeter>
          {t("planche.murs-scan.rejeter")}
        </button>
        <button type="button" disabled={!possible} onClick={p.onSuivante} data-planche-murs-scan-suivante>
          {t("planche.murs-scan.suivante")}
        </button>
        <button type="button" onClick={p.onFermer} data-planche-murs-scan-fermer>
          {t("planche.murs-scan.fermer")}
        </button>
      </div>
      {p.erreur ? (
        <p className="planche-scinder-erreur" role="alert" data-planche-murs-scan-erreur>
          {p.erreur}
        </p>
      ) : (
        <p className="planche-reduire-note" data-planche-murs-scan-note>
          {t("planche.murs-scan.note")}
        </p>
      )}
      <p className="inspecteur-aide">{t("planche.murs-scan.touches")}</p>
      <p className="inspecteur-aide">{t("planche.murs-scan.pied")}</p>
    </div>
  );
}

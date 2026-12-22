/**
 * Panneau « Murs depuis un plan scanné » (cas 4, lot C1, suite point 5b : D4-F23-036 ; maquette
 * `cas-4/maquettes/c1-suite-5b-scan.png`). Présentation seulement : la détection est faite hors du fil principal par la
 * Planche ; revue des propositions une à une. Le mode historique pose immédiatement ; le lot applique un étage en un seul pas.
 */
import type { LigneRapportScan } from "@parcours/sandbox-planche-model";
import { t, tn } from "../messages";
import { ChampUnite } from "./champ-unite";
import { SectionPliable } from "./section-pliable";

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

export type ChampLotMursScan = "actif" | "niveau" | "porte" | "fenetre" | "hauteurMur" | "hauteurPorte" | "hauteurFenetre" | "allege" | "hauteurPorteScan" | "hauteurFenetreScan" | "allegeScan";
export interface PropsLotMursScan {
  readonly actif: boolean;
  readonly niveaux: readonly { id: string; nom: string }[];
  readonly niveau: string;
  readonly groupes: readonly { id: string; nom: string }[];
  readonly porte: string;
  readonly fenetre: string;
  readonly hauteurMur: string;
  readonly hauteurPorte: string;
  readonly hauteurFenetre: string;
  readonly allege: string;
  /** Cotes des ouvertures vues par le scan : vides au départ, jamais reprises de la barre Baie. */
  readonly hauteurPorteScan: string;
  readonly hauteurFenetreScan: string;
  readonly allegeScan: string;
  /** Genres d'ouvertures vus par le scan. */
  readonly genresScan: readonly ("porte" | "fenetre")[];
  readonly rapport: readonly LigneRapportScan[];
  readonly pret: boolean;
  readonly modifier: (champ: ChampLotMursScan, valeur: string | boolean) => void;
  readonly appliquer: () => void;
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
  readonly lot?: PropsLotMursScan;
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
    <input value={valeur} inputMode="decimal" disabled={p.lecture} onKeyDown={arreter} onChange={(e) => p.onReglage(cle, e.target.value)} data-planche-murs-scan-saisie={cle} />
  );
  const lignes = p.lignes ?? [];
  const courante = lignes.findIndex((l) => l.etat === "en-cours");
  // Fenêtre de lignes autour de la proposition en cours.
  const debut = Math.max(0, Math.min(courante < 0 ? 0 : courante - 2, lignes.length - LIGNES_MONTREES));
  const montrees = lignes.slice(debut, debut + LIGNES_MONTREES);
  const autres = lignes.length - montrees.length;
  const possible = !p.lecture && !p.calcul && courante >= 0;
  const lot = p.lot;
  const etat = p.calcul ? "calcul" : p.erreur ? "refuse" : courante >= 0 ? "pret" : p.lignes ? "fini" : "calcul";
  return (
    <div
      className="planche-controle planche-scinder planche-murs-scan"
      data-planche-murs-scan={etat}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLElement && e.target.closest("[data-planche-murs-scan-lot]")) {
          // Dans le formulaire de lot : accès clavier normal aux champs et au bouton Appliquer.
          e.stopPropagation();
          return;
        }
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
      <table className="planche-scinder-table planche-table-reglages">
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
      {lot && (
        <fieldset className="planche-champs" data-planche-murs-scan-lot>
          <legend>{t("planche.murs-scan.lot.titre")}</legend>
          <label className="planche-info-case">
            <input type="checkbox" checked={lot.actif} disabled={p.lecture} onChange={(e) => lot.modifier("actif", e.target.checked)} data-planche-murs-scan-lot-actif />
            {t("planche.murs-scan.lot.activer")}
          </label>
          {lot.actif && (
            <>
              <p className="inspecteur-aide">{t("planche.murs-scan.lot.aide")}</p>
              <table className="planche-scinder-table">
                <tbody>
                  <tr><td><label htmlFor="planche-scan-etage">{t("planche.murs-scan.lot.niveau")}</label></td>
                    <td><select id="planche-scan-etage" data-planche-murs-scan-lot-niveau disabled={p.lecture} value={lot.niveau} onChange={(e) => lot.modifier("niveau", e.target.value)}>
                      <option value="">{t("planche.murs-scan.lot.choisir-niveau")}</option>
                      {lot.niveaux.map((x) => <option key={x.id} value={x.id} translate="no">{x.nom}</option>)}
                    </select></td></tr>
                  {(["hauteurMur", "porte", "hauteurPorte", "fenetre", "hauteurFenetre", "allege", "hauteurPorteScan", "hauteurFenetreScan", "allegeScan"] as const).map((champ) => {
                    if ((champ === "hauteurPorte" && !lot.porte) || ((champ === "hauteurFenetre" || champ === "allege") && !lot.fenetre)) return null;
                    if ((champ === "hauteurPorteScan" && !lot.genresScan.includes("porte")) || ((champ === "hauteurFenetreScan" || champ === "allegeScan") && !lot.genresScan.includes("fenetre"))) return null;
                    return (
                      <tr key={champ}>
                        <td><label htmlFor={`planche-scan-${champ}`}>{t(`planche.murs-scan.lot.${champ}`)}</label></td>
                        <td>{champ === "porte" || champ === "fenetre" ? (
                          <select id={`planche-scan-${champ}`} disabled={p.lecture} value={lot[champ]} onChange={(e) => lot.modifier(champ, e.target.value)} data-planche-murs-scan-lot-champ={champ}>
                            <option value="">{t("planche.murs-scan.lot.aucun-groupe")}</option>
                            {lot.groupes.map((x) => <option key={x.id} value={x.id} translate="no">{x.nom} ({x.id})</option>)}
                          </select>
                        ) : (
                          <ChampUnite unite="m" id={`planche-scan-${champ}`} disabled={p.lecture} inputMode="decimal" value={lot[champ]} onChange={(e) => lot.modifier(champ, e.target.value)} data-planche-murs-scan-lot-champ={champ} />
                        )}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {(["cotes-contradictoires", "cotes-scan-absentes"] as const).map((motif) => {
                const k = lot.rapport.filter((l) => l.motif === motif).length;
                return k > 0 && <p key={motif} className={motif === "cotes-contradictoires" ? "planche-scinder-erreur" : "planche-reduire-note"} role="status" data-planche-murs-scan-lot-avis={motif}>
                  {motif === "cotes-contradictoires" ? tn("planche.murs-scan.lot.contradiction", k) : t("planche.murs-scan.lot.sans-cotes", { n: String(k) })}</p>;
              })}
              <button type="button" className="est-principal" disabled={!lot.pret || p.lecture} onClick={lot.appliquer} data-planche-murs-scan-lot-appliquer>{t("planche.murs-scan.lot.appliquer")}</button>
              <div data-planche-murs-scan-lot-rapport><SectionPliable nom="rapport-sources" titre={t("planche.murs-scan.lot.rapport")} resume={t("planche.murs-scan.lot.rapport.resume", { n: String(lot.rapport.length) })}>
                <ul>{lot.rapport.map((l, i) => (
                  <li key={`${l.source}:${l.id}:${i}`} data-planche-murs-scan-lot-motif={l.motif}>
                    {t(`planche.murs-scan.lot.source.${l.source}`)} · {l.calque ? `${l.calque} / ` : ""}{l.id}
                    {l.genre ? ` · ${t(`planche.murs-scan.lot.genre.${l.genre}`)}` : ""}
                    {" · "}{t(`planche.murs-scan.lot.motif.${l.motif}`)}
                    {l.cotes && (["dxf", "scan"] as const).map((s) => ` · ${t(`planche.murs-scan.lot.source.${s === "scan" ? "raster" : s}`)} ${t("planche.murs-scan.lot.cotes", { h: n(l.cotes![s].hauteur), a: n(l.cotes![s].allege) })}`)}
                    {l.position && ` · (X ${n(l.position.x)} ; Y ${n(l.position.y)}) m`}
                  </li>
                ))}</ul>
              </SectionPliable></div>
            </>
          )}
        </fieldset>
      )}
      {p.calcul && <p className="inspecteur-aide" data-planche-murs-scan-calcul>{t("planche.murs-scan.calcul")}</p>}
      {lignes.length > 0 && (
        <table className="planche-scinder-table planche-murs-scan-table planche-table-blocs">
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
                <td data-libelle={t("planche.murs-scan.col.epaisseur")} className="n">{n(l.epaisseur)} m</td>
                <td data-libelle={t("planche.murs-scan.col.longueur")} className="n">{n(l.longueur)} m</td>
                <td data-libelle={t("planche.murs-scan.col.ecart")} className={`n${l.etat === "accepte" ? " planche-murs-scan-ok" : ""}`}>{l.etat === "a-venir" ? "—" : `${Math.round(l.ecartMm)} mm`}</td>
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
          {t(lot?.actif ? "planche.murs-scan.lot.note" : "planche.murs-scan.note")}
        </p>
      )}
      <p className="inspecteur-aide">{t(lot?.actif ? "planche.murs-scan.lot.touches" : "planche.murs-scan.touches")}</p>
      {!lot?.actif && <p className="inspecteur-aide">{t("planche.murs-scan.pied")}</p>}
    </div>
  );
}

/**
 * Panneau « Métrés » (famille F11, lots 0 et 1, point 41 du 29.11.2026 ; maquettes
 * `analyses/familles/F11-Metres/maquettes/f11-lots-0-1-a-panneau-metres.png` et `-c-telephone.png`) : portée (sélection
 * ou tout le modèle), une ligne par objet — un composant posé plusieurs fois tient une ligne avec son nombre —, total,
 * encombrement ; un volume non évalué est signalé avec son motif et le total des volumes dit combien d'objets il compte.
 * Copier les valeurs, CSV au format français. Cliquer une ligne choisit ses objets dans la vue. Le calcul est celui du
 * modèle (`metre`, coordonnées du monde, imbrications et échelle comprises) ; ce panneau ne fait que l'afficher.
 */
import type { Id, LigneMetre, Metre } from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import "./panneau-metres.css";

const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const deux = (v: number): string => v.toFixed(2).replace(".", separateur());
const PICTO_COPIER = { source: "tabler", nom: "copy", teinte: "objets" } as const;
const PICTO_CSV = { source: "tabler", nom: "file-export", teinte: "objets" } as const;

export type PorteePanneauMetres = "selection" | "tout";

const nomLigne = (l: LigneMetre): string => (l.genre === "geometrie" ? t("planche.metres.geometrie") : l.nom);

export function PanneauMetres({
  metre,
  portee,
  nombreChoisis,
  onPortee,
  onChoisirLigne,
  onCopier,
  onCsv,
  onClasse,
  note,
}: {
  metre: Metre;
  portee: PorteePanneauMetres;
  /** Objets et éléments choisis (pour le libellé de la portée). */
  nombreChoisis: number;
  onPortee: (p: PorteePanneauMetres) => void;
  onChoisirLigne: (occurrences: readonly Id[]) => void;
  onCopier: () => void;
  onCsv: () => void;
  onClasse: () => void;
  note: string | null;
}) {
  const { lignes, total, encombrement } = metre;
  const volume = (l: { volume: number | null }, marque: string) => (l.volume === null ? `${t("planche.metres.non-evalue")}${marque}` : `${deux(l.volume)} m³`);
  const nonSolides = lignes.filter((l) => l.volume === null);
  const partiel = total.volume !== null && total.volumesEvalues < total.nombre;
  return (
    <div className="planche-controle planche-locaux planche-metres" data-planche-metres={lignes.length}>
      <p className="inspecteur-aide planche-metres-aide">{t("planche.metres.aide")}</p>
      <button type="button" onClick={onClasse} data-planche-ouvrir-metre-classe>{t("planche.metre-classe.titre")}</button>
      <div className="planche-debit-reglages">
        <label className="planche-debit-champ">
          {t("planche.metres.portee")}
          <select value={portee} onChange={(e) => onPortee(e.target.value as PorteePanneauMetres)} data-planche-metres-portee={portee}>
            <option value="selection">{t("planche.metres.portee.selection", { nombre: String(nombreChoisis) })}</option>
            <option value="tout">{t("planche.metres.portee.tout")}</option>
          </select>
        </label>
      </div>
      {lignes.length === 0 ? (
        <p className="inspecteur-aide" data-planche-metres-vide>{t(portee === "selection" ? "planche.metres.vide.selection" : "planche.metres.vide.tout")}</p>
      ) : (
        <>
          {/* Ordinateur : tableau (maquette a). */}
          <table className="planche-debit-table planche-locaux-table planche-metres-table">
            <thead>
              <tr>
                <th>{t("planche.metres.colonne.objet")}</th>
                <th className="planche-locaux-n">{t("planche.metres.colonne.nombre")}</th>
                <th className="planche-locaux-n">{t("planche.metres.colonne.aretes")}</th>
                <th className="planche-locaux-n">{t("planche.metres.colonne.faces")}</th>
                <th className="planche-locaux-n">{t("planche.metres.colonne.volume")}</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.cle} tabIndex={0} className={l.volume === null ? "est-ouvert" : ""} onClick={() => onChoisirLigne(l.occurrences)} onKeyDown={(e) => { if (e.key === "Enter") onChoisirLigne(l.occurrences); }} data-planche-metres-ligne={l.cle}>
                  <td><span translate="no">{nomLigne(l)}</span> <span className="inspecteur-aide">{t(`planche.metres.genre.${l.genre}`)}</span></td>
                  <td className="planche-locaux-n" data-planche-metres-nombre={l.nombre}>{l.nombre}</td>
                  <td className="planche-locaux-n">{`${deux(l.aretes)} m`}</td>
                  <td className="planche-locaux-n" data-planche-metres-faces={l.faces}>{`${deux(l.faces)} m²`}</td>
                  <td className="planche-locaux-n" data-planche-metres-volume={l.volume ?? "non-evalue"}>{volume(l, " ¹")}</td>
                </tr>
              ))}
              <tr className="planche-locaux-total">
                <td><b>{t("planche.metres.total")}</b></td>
                <td className="planche-locaux-n"><b>{total.nombre}</b></td>
                <td className="planche-locaux-n"><b>{`${deux(total.aretes)} m`}</b></td>
                <td className="planche-locaux-n" data-planche-metres-total-faces={total.faces}><b>{`${deux(total.faces)} m²`}</b></td>
                <td className="planche-locaux-n" data-planche-metres-total-volume={total.volume ?? "non-evalue"}><b>{volume(total, "")}</b>{partiel ? " ²" : ""}</td>
              </tr>
            </tbody>
          </table>
          {/* Téléphone : totaux d'abord, puis une carte par objet (maquette c). */}
          <div className="planche-metres-cartes">
            <dl className="planche-metres-totaux">
              <div><dt>{t("planche.metres.colonne.aretes")}</dt><dd>{`${deux(total.aretes)} m`}</dd></div>
              <div><dt>{t("planche.metres.colonne.faces")}</dt><dd>{`${deux(total.faces)} m²`}</dd></div>
              <div><dt>{t("planche.metres.colonne.volume")}{partiel ? " ²" : ""}</dt><dd>{volume(total, "")}</dd></div>
              {encombrement && <div><dt>{t("planche.metres.encombrement")}</dt><dd>{`${deux(encombrement.max.x - encombrement.min.x)} × ${deux(encombrement.max.y - encombrement.min.y)} × ${deux(encombrement.max.z - encombrement.min.z)} m`}</dd></div>}
            </dl>
            {lignes.map((l) => (
              <button key={l.cle} type="button" className={`planche-metres-carte${l.volume === null ? " est-ouvert" : ""}`} onClick={() => onChoisirLigne(l.occurrences)}>
                <span className="planche-metres-carte-tete"><span><span translate="no">{nomLigne(l)}</span> <span className="inspecteur-aide">{t(`planche.metres.genre.${l.genre}`)}</span></span><b>× {l.nombre}</b></span>
                <span className="inspecteur-aide">{`${deux(l.aretes)} m · ${deux(l.faces)} m² · ${l.volume === null ? `${t("planche.metres.volume-non-evalue")} ¹` : `${deux(l.volume)} m³`}`}</span>
              </button>
            ))}
          </div>
          {encombrement && (
            <p className="inspecteur-aide planche-metres-encombrement" data-planche-metres-encombrement>
              <b>{t("planche.metres.encombrement")}</b> : {`${deux(encombrement.max.x - encombrement.min.x)} × ${deux(encombrement.max.y - encombrement.min.y)} × ${deux(encombrement.max.z - encombrement.min.z)} m (x × y × z)`}
            </p>
          )}
          {(nonSolides.length > 0 || partiel) && (
            <p className="inspecteur-aide" data-planche-metres-motifs>
              {nonSolides.map((l) => <span key={l.cle}>{t(`planche.metres.motif.${l.motifVolume ?? "non-solide"}`, { nom: nomLigne(l) })}<br /></span>)}
              {partiel && t("planche.metres.motif.partiel", { evalues: String(total.volumesEvalues), nombre: String(total.nombre), noms: total.nonEvalues.map((n) => n || t("planche.metres.geometrie")).join(", ") })}
            </p>
          )}
          <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.metres.barre")}>
            <button type="button" className="est-principal" onClick={onCopier} data-planche-metres-copier>
              <Pictogramme picto={PICTO_COPIER} /> {t("planche.metres.copier")}
            </button>
            <button type="button" className="est-principal" onClick={onCsv} data-planche-metres-csv>
              <Pictogramme picto={PICTO_CSV} /> {t("planche.metres.csv")}
            </button>
          </div>
        </>
      )}
      <p className="inspecteur-aide planche-metres-aide">{t("planche.metres.note")}</p>
      {note && <p className="inspecteur-aide" role="status" data-planche-metres-note>{note}</p>}
    </div>
  );
}

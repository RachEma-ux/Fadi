/**
 * Section « Écart entre la parcelle et le bâtiment » du panneau Emplacement (D20, PLA-016) : points de contrôle saisis par
 * la personne, écart de chacun et écart le plus grand. Sans point, « Non évalué ». Aucune position n'est préremplie, aucune
 * tolérance n'est appliquée, rien n'est déplacé. Maquette : `analyses/livraisons/d20-ecart-parcelle/`.
 */
import { type ErreurPointControle, type PointControlePosition, type PositionConnue, type ReperesControle, type SaisiePointControle, controlerPosition, lirePointControle, texteCoordonnee } from "@parcours/sandbox-planche-model";
import { useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import "./panneau-controle-position.css";

const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
/** Couple de valeurs : la seconde garde son unité à côté d'elle, le retour à la ligne se fait entre les deux. */
const deux = (a: string, b: string): string => (LANGUE_INTERFACE === "en" ? `${a}; ${b}` : `${a}\u00a0; ${b}`);
const metres = (v: number): string => texteCoordonnee(v, separateur());
const paire = (x: number, y: number): string => deux(metres(x), metres(y));
/** Écart signé, arrondi au millimètre : un arrondi nul n'a pas de signe. */
const signe = (v: number): string => (Math.abs(v) < 0.0005 ? metres(0) : `${v > 0 ? "+" : ""}${metres(v)}`);
const degres = (v: number): string => String(v).replace("-", "−").replace(".", separateur());
const position = (p: PositionConnue): string => (p.repere === "cadastral" ? `${paire(p.e, p.n)}\u00a0m` : deux(`${degres(p.longitude)}°`, `${degres(p.latitude)}°`));

const VIDE = { nom: "", a: "", b: "", x: "", y: "", source: "" };
type Champ = keyof typeof VIDE;
/** Champ que chaque refus désigne. */
const CHAMP_REFUSE: Readonly<Record<ErreurPointControle, Champ | null>> = { nom: "nom", "nom-pris": "nom", a: "a", b: "b", x: "x", y: "y", source: "source", "position-prise": "a", trop: null };

export interface SectionControlePositionProps {
  readonly points: readonly PointControlePosition[];
  readonly reperes: ReperesControle;
  /** Extrémités de l'arête choisie, dans le repère du dessin ; `null` : pas une arête seule. */
  readonly extremites: readonly [{ readonly x: number; readonly y: number }, { readonly x: number; readonly y: number }] | null;
  readonly lecture: boolean;
  /** Un pas d'historique par ajout ou retrait. */
  readonly onPoints: (points: readonly PointControlePosition[]) => void;
}

export function SectionControlePosition({ points, reperes, extremites, lecture, onPoints }: SectionControlePositionProps) {
  const { pointDeBase, emplacement, nordEvalue } = reperes;
  const possible: Readonly<Record<PositionConnue["repere"], boolean>> = { cadastral: pointDeBase !== null, geographic: emplacement !== null && nordEvalue };
  const [choix, setChoix] = useState<PositionConnue["repere"] | null>(null);
  // Le choix reste celui de la personne ; sans choix, la façon que la Planche permet.
  const repere = choix ?? (possible.cadastral || !possible.geographic ? "cadastral" : "geographic");
  const [saisie, setSaisie] = useState(VIDE);
  const [erreur, setErreur] = useState<ErreurPointControle | null>(null);
  const { points: mesures, bilan } = controlerPosition(points, reperes);

  const changer = (suite: Partial<typeof VIDE>) => {
    setSaisie((s) => ({ ...s, ...suite }));
    setErreur(null);
  };
  const ajouter = () => {
    if (lecture || !possible[repere]) return;
    const r = lirePointControle({ ...saisie, repere } satisfies SaisiePointControle, pointDeBase?.systeme.trim() ?? "", points);
    if ("erreur" in r) return setErreur(r.erreur);
    setSaisie(VIDE);
    setErreur(null);
    onPoints([...points, r.point]);
  };
  const prendre = (p: { readonly x: number; readonly y: number }) => changer({ x: metres(p.x), y: metres(p.y) });

  return (
    <section className="planche-point-de-base planche-controle-position" data-planche-controle-position={bilan.etat}>
      <h4><IconeSandbox nom="cibler" /> {t("planche.controle-position.titre")}</h4>
      <p className="inspecteur-aide">{t("planche.controle-position.aide")}</p>
      <div className="planche-controle-position-bilan" role="status">
        <span>{t("planche.controle-position.max")}</span>
        {bilan.etat === "evalue" ? (
          <>
            <b data-planche-controle-position-max={bilan.ecartMax}>{metres(bilan.ecartMax)} m</b>
            <small>{t("planche.controle-position.max.detail", { nom: bilan.nom, n: String(bilan.nombre) })}</small>
          </>
        ) : (
          <>
            <b className="est-absent" data-planche-controle-position-max="non-evalue">{t("planche.controle-position.non-evalue")}</b>
            <small data-planche-controle-position-motif={bilan.motif}>{t(`planche.controle-position.motif.${bilan.motif}`)}</small>
          </>
        )}
      </div>
      {mesures.length > 0 && (
        <ul className="planche-controle-position-points">
          {mesures.map((m) => (
            <li key={m.point.nom} data-planche-controle-position-point={m.point.nom}>
              <div className="planche-controle-position-tete">
                <strong translate="no">{m.point.nom}</strong>
                {m.etat === "evalue" ? <b data-planche-controle-position-ecart={m.distance}>{metres(m.distance)} m</b> : <b className="est-absent" data-planche-controle-position-ecart="non-evalue">{t("planche.controle-position.non-evalue")}</b>}
                <button type="button" disabled={lecture} title={t("planche.controle-position.retirer", { nom: m.point.nom })} aria-label={t("planche.controle-position.retirer", { nom: m.point.nom })} onClick={() => onPoints(points.filter((p) => p.nom !== m.point.nom))} data-planche-controle-position-retirer><IconeSandbox nom="menuSupprimer" /></button>
              </div>
              <dl>
                <div><dt>{t("planche.controle-position.parcelle")}</dt><dd translate="no">{position(m.point.connue)}</dd></div>
                <div><dt>{t("planche.controle-position.dessin")}</dt><dd translate="no">{`${paire(m.point.dessin.x, m.point.dessin.y)}\u00a0m`}</dd></div>
                {m.etat === "evalue" && <div><dt>{t("planche.controle-position.ecart-xy")}</dt><dd translate="no">{`${deux(signe(m.ecart.x), signe(m.ecart.y))}\u00a0m`}</dd></div>}
                <div><dt>{t("planche.controle-position.source")}</dt><dd translate="no">{m.point.source}</dd></div>
              </dl>
              {m.etat === "non-evalue" && <p className="inspecteur-aide" data-planche-controle-position-motif-point={m.motif}>{t(`planche.controle-position.motif.${m.motif}`, { systeme: m.point.connue.repere === "cadastral" ? m.point.connue.systeme : "" })}</p>}
            </li>
          ))}
        </ul>
      )}
      {!lecture && (
        <>
          <h5>{t("planche.controle-position.nouveau")}</h5>
          <div className="planche-debit-reglages planche-point-de-base-formulaire">
            {champ("nom", t("planche.controle-position.nom"), { large: true, exemple: t("planche.controle-position.nom.exemple") })}
            <label className="planche-debit-champ est-large">
              <span>{t("planche.controle-position.repere")}</span>
              <select value={repere} onKeyDown={(ev) => ev.stopPropagation()} onChange={(ev) => { setChoix(ev.target.value as PositionConnue["repere"]); changer({ a: "", b: "" }); }} data-planche-controle-position-repere>
                {(["cadastral", "geographic"] as const).map((r) => <option key={r} value={r} disabled={!possible[r]}>{t(`planche.controle-position.repere.${r}`)}</option>)}
              </select>
            </label>
            {champ("a", t(`planche.controle-position.a.${repere}`))}
            {champ("b", t(`planche.controle-position.b.${repere}`))}
            {champ("x", t("planche.controle-position.x"))}
            {champ("y", t("planche.controle-position.y"))}
            {champ("source", t("planche.controle-position.source-point"), { large: true, exemple: t("planche.controle-position.source.exemple") })}
          </div>
          {!possible[repere] && <p className="inspecteur-aide" data-planche-controle-position-repere-absent>{t(`planche.controle-position.repere.${repere}.absent`)}</p>}
          <p className="inspecteur-aide">{t(extremites ? "planche.controle-position.arete.choisie" : "planche.controle-position.arete.absente")}</p>
          <div className="planche-debit-barre">
            {([0, 1] as const).map((i) => {
              const p = extremites?.[i];
              return (
                <button key={i} type="button" disabled={!p} onClick={() => p && prendre(p)} data-planche-controle-position-extremite={i + 1}>
                  <IconeSandbox nom="cibler" /> {p ? <span translate="no">{paire(p.x, p.y)}</span> : t(i === 0 ? "planche.controle-position.extremite.1" : "planche.controle-position.extremite.2")}
                </button>
              );
            })}
          </div>
          {erreur && <p className="inspecteur-aide" role="alert" data-planche-controle-position-erreur={erreur}>{t(erreur === "a" || erreur === "b" ? `planche.controle-position.erreur.${erreur}.${repere}` : `planche.controle-position.erreur.${erreur}`)}</p>}
          <div className="planche-debit-barre">
            <button type="button" className="est-principal" disabled={!possible[repere]} onClick={ajouter} data-planche-controle-position-ajouter>{t("planche.controle-position.ajouter")}</button>
          </div>
        </>
      )}
      <p className="inspecteur-aide">{t("planche.controle-position.limites")}</p>
    </section>
  );

  // Fonction de rendu (pas un composant) : les champs gardent le focus pendant la frappe.
  function champ(c: Champ, libelle: string, o: { readonly large?: boolean; readonly exemple?: string } = {}) {
    return (
      <label key={c} className={o.large ? "planche-debit-champ est-large" : "planche-debit-champ"}>
        <span>{libelle}</span>
        <input value={saisie[c]} placeholder={o.exemple} inputMode={c === "nom" || c === "source" ? "text" : "decimal"} aria-invalid={erreur !== null && CHAMP_REFUSE[erreur] === c} onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === "Enter") ajouter(); }} onChange={(ev) => changer({ [c]: ev.target.value })} data-planche-controle-position-champ={c} />
      </label>
    );
  }
}

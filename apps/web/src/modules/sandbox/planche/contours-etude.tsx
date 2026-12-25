/**
 * « Insérer les contours des variantes » d'une étude de site reçue (STU-213, maquette visée le 25.12.2026) : lecture des
 * contours placés par le serveur dans le repère de la Planche, aperçu, puis accord. Rien n'est écrit avant l'accord. Un
 * emplacement plus loin du site que l'étude n'est grande demande une confirmation à part.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { type ContourDessin, type ContoursPlaces, type InfoContoursEtude, type VarianteAPoser, type VariantePlacee } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { t } from "../messages";
import { dateHeureServeur } from "./informations-planche";
import { lireContoursEtude, type EtudeRecue, type IssueContours } from "./planches-client";

const entier = (n: number) => n.toLocaleString(NOMBRES, { maximumFractionDigits: 0 });
const chemin = (contours: readonly ContourDessin[]) => contours.map((c) => `M${c.map(([x, y]) => `${x} ${-y}`).join("L")}Z`).join("");
const sommetsDe = (polygones: readonly (readonly ContourDessin[])[]) => polygones.flat(2);

/** Centre de surface d'un contour, dans le repère de l'aperçu (y vers le bas). */
export function centreDe(c: ContourDessin): { x: number; y: number } {
  const [x0, y0] = c[0]!;
  let a = 0, x = 0, y = 0;
  c.forEach(([px, py], i) => {
    const [qx, qy] = c[(i + 1) % c.length]!;
    const k = (px - x0) * (qy - y0) - (qx - x0) * (py - y0);
    a += k; x += k * (px + qx - 2 * x0); y += k * (py + qy - 2 * y0);
  });
  return a === 0 ? { x: x0, y: -y0 } : { x: x0 + x / (3 * a), y: -(y0 + y / (3 * a)) };
}

/** Longueur ronde (1, 2 ou 5 × 10ⁿ m) d'au plus un quart de la largeur. */
export function longueurEchelle(largeur: number): number {
  const p = 10 ** Math.floor(Math.log10(largeur / 4));
  return [5, 2, 1].map((k) => k * p).find((l) => l <= largeur / 4)!;
}

function Apercu({ contours, retenues }: { contours: Extract<ContoursPlaces, { etat: "lue" }>; retenues: ReadonlySet<number> }) {
  const points = [...sommetsDe(contours.etude), ...contours.variantes.flatMap((v) => (v.etat === "lue" ? sommetsDe(v.polygones) : []))];
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => -y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Cadre de proportions 400 × 200, l'étude au milieu ; marge basse pour l'échelle.
  const u = Math.max((x1 - x0) / 340, (y1 - y0) / 140);
  const vx = (x0 + x1) / 2 - 200 * u, vy = (y0 + y1) / 2 - 90 * u;
  const echelle = longueurEchelle(400 * u);
  return (
    <svg className="planche-contours-apercu" viewBox={`${vx} ${vy} ${400 * u} ${200 * u}`} role="img" aria-label={t("planche.contours.apercu")}>
      <path d={chemin(contours.etude.flat())} className="est-etude" vectorEffect="non-scaling-stroke" />
      {contours.variantes.map((v, i) => v.etat === "lue" && retenues.has(i) && (
        <g key={i}>
          <path d={chemin(v.polygones.flat())} className="est-variante" fillRule="evenodd" vectorEffect="non-scaling-stroke" />
          <text {...centreDe(v.polygones[0]![0]!)} fontSize={11 * u} textAnchor="middle" dominantBaseline="middle">{i + 1}</text>
        </g>
      ))}
      <g transform={`translate(${vx + 376 * u} ${vy + 26 * u}) scale(${u}) rotate(${contours.nord})`} className="est-nord">
        <path d="M0 16V-8M-4 -2 0 -9 4 -2" />
        <text y={-13} fontSize={11} textAnchor="middle">N</text>
      </g>
      <g transform={`translate(${vx + 14 * u} ${vy + 188 * u})`} className="est-echelle">
        <path d={`M0 0H${echelle}`} vectorEffect="non-scaling-stroke" />
        <text x={0} y={-5 * u} fontSize={11 * u}>{`${echelle.toLocaleString(NOMBRES)}\u00a0m`}</text>
      </g>
    </svg>
  );
}

const Avis = ({ orange = false, cle, children }: { orange?: boolean; cle: string; children: React.ReactNode }) => (
  <p className={`planche-contours-avis${orange ? " est-orange" : ""}`} data-planche-contours-avis={cle}>
    <IconeSandbox nom={orange ? "constatAttention" : "menuInformations"} /><span>{children}</span>
  </p>
);

const nomVariante = (v: VariantePlacee, i: number) => v.nom ?? t("planche.contours.variante", { numero: String(i + 1) });

export function DialogueContoursEtude({ planche, version, recue, revisionsPosees, onInserer, onFermer }: {
  planche: string;
  /** Version de la Planche au serveur, sur laquelle l'emplacement est lu. */
  version: number;
  recue: EtudeRecue;
  /** Révisions de cette étude déjà dans le dessin. */
  revisionsPosees: readonly number[];
  onInserer(variantes: readonly VarianteAPoser[], nom: string, info: InfoContoursEtude): void;
  onFermer(): void;
}) {
  const dialogue = useRef<HTMLDialogElement | null>(null);
  const [issue, setIssue] = useState<IssueContours | null>(null);
  const [ecartees, setEcartees] = useState<ReadonlySet<number>>(new Set());
  const [confirme, setConfirme] = useState(false);
  // Lue une fois : la date nomme le groupe et ne change pas pendant l'aperçu.
  const [ouvertLe] = useState(() => new Date().toISOString());
  useEffect(() => {
    const d = dialogue.current;
    if (d && !d.open) d.showModal();
    return () => { if (d?.open) d.close(); };
  }, []);
  useEffect(() => {
    let vivant = true;
    void lireContoursEtude(planche, recue.id, version).then((r) => { if (vivant) setIssue(r); });
    return () => { vivant = false; };
  }, [planche, recue.id, version]);

  const lus = issue?.genre === "lue" && issue.contours.etat === "lue" ? issue.contours : null;
  const retenues = useMemo(() => new Set((lus?.variantes ?? []).flatMap((v, i) => (v.etat === "lue" && !ecartees.has(i) ? [i] : []))), [lus, ecartees]);
  const nombre = lus ? lus.variantes.reduce((n, v, i) => n + (v.etat === "lue" && retenues.has(i) ? v.polygones.flat().length : 0), 0) : 0;
  const dejaPosee = revisionsPosees.includes(recue.revision);
  const etude = recue.nom ?? t("planche.sb.info.etude.titre");
  const nom = t("planche.contours.groupe", { etude, revision: String(recue.revision), date: dateHeureServeur(ouvertLe)?.date ?? "" });
  const motif = !issue || lus ? null : issue.genre === "lue" ? (issue.contours as { motif: string }).motif : issue.genre;

  const inserer = () => {
    if (!lus || !nombre || recue.etude === null || (lus.loin && !confirme)) return;
    onInserer(
      lus.variantes.flatMap((v, i) => (v.etat === "lue" && retenues.has(i) ? [{ nom: nomVariante(v, i), contours: v.polygones.flat() }] : [])),
      nom, { etude: recue.etude, revision: recue.revision, placement: lus.placement, insereLe: ouvertLe },
    );
  };
  return (
    <dialog ref={dialogue} className="planche-contours" aria-labelledby="planche-contours-titre" data-planche-contours={issue ? (lus ? lus.placement : motif) : "lecture"}
      onCancel={(e) => { e.preventDefault(); onFermer(); }} onKeyDown={(e) => e.stopPropagation()}>
      <h3 id="planche-contours-titre">{t("planche.contours.titre")}</h3>
      <p className="planche-contours-etude"><strong translate="no">{etude}</strong>, {t("planche.sb.info.etude.revision", { revision: String(recue.revision) })}</p>
      {!issue && <p role="status">{t("planche.contours.lecture")}</p>}
      {motif && <p role="alert">{t(`planche.contours.motif.${motif}` as "planche.contours.motif.indisponible")}</p>}
      {lus && (
        <>
          <Apercu contours={lus} retenues={retenues} />
          {lus.placement === "centre" ? <Avis orange cle="centre">{t("planche.contours.centre")}</Avis>
            : lus.loin ? (
              <>
                <Avis orange cle="loin">{t("planche.contours.loin", { distance: entier(lus.distanceM!) })}</Avis>
                <label className="planche-contours-variante">
                  <input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} data-planche-contours-confirmer />
                  <span>{t("planche.contours.confirmer")}</span>
                </label>
              </>
            ) : <Avis cle="cale">{t("planche.contours.cale")}</Avis>}
          {dejaPosee && <Avis orange cle="deja">{t("planche.contours.deja", { revision: String(recue.revision) })}</Avis>}
          <ul className="planche-contours-variantes">
            {lus.variantes.map((v, i) => (
              <li key={i} data-planche-contours-variante={v.etat}>
                {v.etat === "lue" ? (
                  <label className="planche-contours-variante">
                    <input type="checkbox" checked={retenues.has(i)} onChange={() => setEcartees((x) => { const s = new Set(x); if (!s.delete(i)) s.add(i); return s; })} />
                    <span>{i + 1}. <span translate="no">{nomVariante(v, i)}</span><small>{t("planche.contours.mesure", { aire: entier(v.aireM2), points: entier(v.polygones.flat().reduce((n, c) => n + c.length, 0)) })}</small></span>
                  </label>
                ) : (
                  <div className="planche-contours-variante">
                    <IconeSandbox nom="masque" />
                    <span>{i + 1}. <span translate="no">{nomVariante(v, i)}</span><small>{t(`planche.contours.${v.etat}`)}</small></span>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {nombre > 0 && <p>{t("planche.contours.effet", { nom })}{lus.placement === "cale" && ` ${t("planche.contours.retour")}`}</p>}
        </>
      )}
      <div className="barre-groupe planche-contours-choix">
        <button type="button" onClick={onFermer} data-planche-contours-annuler>{t(lus ? "planche.sb.annuler" : "planche.contours.fermer")}</button>
        {lus && (
          <button type="button" className="button-primary" disabled={!nombre || (lus.loin && !confirme)} onClick={inserer} data-planche-contours-inserer={nombre}>
            {dejaPosee ? t("planche.contours.inserer.second") : t(nombre === 1 ? "planche.contours.inserer.un" : "planche.contours.inserer.n", { n: String(nombre) })}
          </button>
        )}
      </div>
    </dialog>
  );
}

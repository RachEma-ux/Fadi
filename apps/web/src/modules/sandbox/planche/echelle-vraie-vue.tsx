/**
 * (C2, D1c) Échelle vraie : la feuille à sa taille papier sur un écran étalonné, avec un réglet qui suit la souris, lu en
 * centimètres papier et en mètres réels à l'échelle de la fenêtre sous lui. L'étalonnage (carte ID-1 contre l'écran) est
 * une préférence de l'appareil, gardée dans le navigateur, hors de la Planche.
 */
import { type CompositionFeuille, type Etalonnage, type Feuille, CARTE_ID1, PX_PAR_MM_CSS, PX_PAR_MM_MAX, PX_PAR_MM_MIN, REGLET_MM, estEtalonnage, etalonnageDepuisCarte, fenetreSousPoint, graduationsReglet, libelleEchelle, svgFeuille } from "@parcours/sandbox-planche-model";
import { useRef, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { COMMANDES_FEUILLES } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

const CLE_ETALONNAGE = "fadi.sandbox.planche.etalonnage-ecran";

/** Étalonnage de cet appareil, ou `null` (jamais étalonné, stockage indisponible ou valeur altérée). */
export function lireEtalonnage(): Etalonnage | null {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(CLE_ETALONNAGE) ?? "null");
    return estEtalonnage(v) ? v : null;
  } catch {
    return null;
  }
}
function ecrireEtalonnage(e: Etalonnage): boolean {
  try {
    window.localStorage.setItem(CLE_ETALONNAGE, JSON.stringify(e));
    return true;
  } catch {
    return false;
  }
}

const separateur = () => (LANGUE_INTERFACE === "en" ? "." : ",");
const nombre = (v: number, d: number) => v.toFixed(d).replace(".", separateur());
const dateAffichee = (iso: string) => {
  const [a, m, j] = iso.split("-");
  return LANGUE_INTERFACE === "en" ? `${a}-${m}-${j}` : `${j}.${m}.${a}`;
};
const jourLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const arreter = (e: React.KeyboardEvent) => e.stopPropagation();

function Reglet({ pxParMm, echelle }: { pxParMm: number; echelle: number | null }) {
  const l = REGLET_MM * pxParMm;
  const h = 15 * pxParMm;
  return (
    <svg className="planche-echelle-vraie-reglet" width={l + 24} height={h} viewBox={`-12 0 ${l + 24} ${h}`} aria-hidden="true" data-planche-reglet={echelle ?? "papier"}>
      <rect x={-12} y={0} width={l + 24} height={h} rx={3} />
      {graduationsReglet(echelle).map((g) => {
        const x = g.mm * pxParMm;
        const y2 = (g.genre === "cm" ? 4 : g.genre === "demi" ? 3 : 1.8) * pxParMm;
        return (
          <g key={g.mm}>
            <line x1={x} y1={0} x2={x} y2={y2} />
            {g.cm !== undefined && <text x={x} y={8 * pxParMm} textAnchor="middle">{`${g.cm} cm`}</text>}
            {g.metres !== undefined && <text className="est-reel" x={x} y={12.5 * pxParMm} textAnchor="middle">{`${nombre(g.metres, g.metres % 1 ? 2 : 0)} m`}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function VueEchelleVraie({ feuille, composition, onRevenir }: { feuille: Feuille; composition: CompositionFeuille; onRevenir: () => void }) {
  const [etalonnage, setEtalonnage] = useState<Etalonnage | null>(() => lireEtalonnage());
  const [enCours, setEnCours] = useState(etalonnage === null);
  const [largeurCarte, setLargeurCarte] = useState(() => CARTE_ID1.largeur * (etalonnage?.pxParMm ?? PX_PAR_MM_CSS));
  const [erreur, setErreur] = useState<string | null>(null);
  const [souris, setSouris] = useState<{ x: number; y: number; echelle: number | null } | null>(null);
  const glisse = useRef<{ x0: number; l0: number } | null>(null);
  const pxParMm = etalonnage?.pxParMm ?? PX_PAR_MM_CSS;
  const borner = (l: number) => Math.min(CARTE_ID1.largeur * PX_PAR_MM_MAX, Math.max(CARTE_ID1.largeur * PX_PAR_MM_MIN, l));
  const enregistrer = () => {
    const e = etalonnageDepuisCarte(largeurCarte, jourLocal());
    if (!e) return setErreur(t("planche.feuilles.echelle-vraie.erreur-bornes"));
    if (!ecrireEtalonnage(e)) setErreur(t("planche.feuilles.echelle-vraie.erreur-stockage"));
    else setErreur(null);
    setEtalonnage(e);
    setEnCours(false);
  };
  const commande = COMMANDES_FEUILLES.find((x) => x.id === "echelle-vraie")!;
  const deplacer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const w = fenetreSousPoint(composition, x / pxParMm, y / pxParMm);
    setSouris({ x, y, echelle: w?.echelle ?? null });
  };
  const hauteurCarte = (largeurCarte * CARTE_ID1.hauteur) / CARTE_ID1.largeur;
  return (
    <div className="planche-echelle-vraie" data-planche-echelle-vraie={feuille.id} data-px-par-mm={pxParMm}>
      <div className="planche-echelle-vraie-defilement">
        <div className="planche-echelle-vraie-feuille" style={{ width: composition.largeur * pxParMm, height: composition.hauteur * pxParMm }} onPointerMove={deplacer} onPointerLeave={() => setSouris(null)} data-planche-echelle-vraie-feuille>
          <img alt={t("planche.feuilles.apercu")} width={composition.largeur * pxParMm} height={composition.hauteur * pxParMm} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgFeuille(composition))}`} draggable={false} />
          {souris && (
            <div className="planche-echelle-vraie-suiveur" style={{ left: souris.x, top: souris.y }}>
              <Reglet pxParMm={pxParMm} echelle={souris.echelle} />
            </div>
          )}
        </div>
      </div>
      <section className="planche-echelle-vraie-carte" aria-labelledby="planche-echelle-vraie-titre" onKeyDown={arreter}>
        <h4 id="planche-echelle-vraie-titre">
          {t("planche.feuilles.echelle-vraie.titre")} <kbd>{afficherRaccourci(commande.raccourci).replace(/^.*?,\s*(?=Maj\+M|Shift\+M)/, "")}</kbd>
        </h4>
        <p className="inspecteur-aide">{t("planche.feuilles.echelle-vraie.aide", { echelles: composition.echelles.map(libelleEchelle).join(", ") || "—" })}</p>
        <h5>{t("planche.feuilles.echelle-vraie.etalonnage")}</h5>
        <div className="planche-echelle-vraie-etalon">
          <div className={`planche-echelle-vraie-cadre${enCours ? " est-en-cours" : ""}`} style={{ width: largeurCarte, height: hauteurCarte }} data-planche-etalon-cadre={Math.round(largeurCarte * 10) / 10}>
            <span>{t("planche.feuilles.echelle-vraie.carte", { largeur: nombre(CARTE_ID1.largeur, 2), hauteur: nombre(CARTE_ID1.hauteur, 2) })}</span>
            {enCours && (
              <button
                type="button"
                className="planche-echelle-vraie-poignee"
                aria-label={t("planche.feuilles.echelle-vraie.poignee")}
                title={t("planche.feuilles.echelle-vraie.poignee")}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); glisse.current = { x0: e.clientX, l0: largeurCarte }; }}
                onPointerMove={(e) => { if (glisse.current) setLargeurCarte(borner(glisse.current.l0 + e.clientX - glisse.current.x0)); }}
                onPointerUp={() => { glisse.current = null; }}
                onKeyDown={(e) => {
                  arreter(e);
                  const pas = e.shiftKey ? 5 : 0.5;
                  if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); setLargeurCarte((l) => borner(l + pas)); }
                  if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); setLargeurCarte((l) => borner(l - pas)); }
                }}
                data-planche-etalon-poignee
              />
            )}
          </div>
          <p className="inspecteur-aide">{t(enCours ? "planche.feuilles.echelle-vraie.consigne" : "planche.feuilles.echelle-vraie.consigne-faite")}</p>
        </div>
        <dl>
          <dt>{t("planche.feuilles.echelle-vraie.etalonne-le")}</dt>
          <dd data-planche-etalonnage={etalonnage ? etalonnage.pxParMm : "aucun"}>
            {etalonnage ? `${dateAffichee(etalonnage.date)} · ${nombre(etalonnage.pxParMm, 2)} px/mm` : t("planche.feuilles.echelle-vraie.jamais", { valeur: nombre(PX_PAR_MM_CSS, 2) })}
            {enCours && ` (${t("planche.feuilles.echelle-vraie.en-cours", { valeur: nombre(largeurCarte / CARTE_ID1.largeur, 2) })})`}
          </dd>
        </dl>
        {erreur && <p className="inspecteur-aide" role="alert" data-planche-echelle-vraie-erreur>{erreur}</p>}
        <div className="planche-echelle-vraie-actions">
          {enCours ? (
            <>
              {etalonnage && <button type="button" onClick={() => { setLargeurCarte(CARTE_ID1.largeur * etalonnage.pxParMm); setEnCours(false); }} data-planche-etalon-annuler>{t("planche.feuilles.echelle-vraie.annuler")}</button>}
              <button type="button" onClick={enregistrer} data-planche-etalon-enregistrer>{t("planche.feuilles.echelle-vraie.enregistrer")}</button>
            </>
          ) : (
            <button type="button" onClick={() => setEnCours(true)} data-planche-etalon-refaire>{t("planche.feuilles.echelle-vraie.refaire")}</button>
          )}
          <button type="button" className="est-principal" onClick={onRevenir} data-planche-echelle-vraie-revenir>{t("planche.feuilles.echelle-vraie.revenir")}</button>
        </div>
      </section>
    </div>
  );
}

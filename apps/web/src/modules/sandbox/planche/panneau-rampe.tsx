/**
 * Rampe (famille F07, lot 3 ; maquettes `analyses/familles/F07-Architecture/maquettes/f07-lot3a-trace.png` et
 * `f07-lot3b-rouverte.png`, point 94 validé le 04.12.2026) :
 * - `ProfilRampe` : profil en long de la rampe en cours de tracé (altitudes lues sur les niveaux, pente saisie, paliers
 *   plats), reste à monter, contrôle « non évalué » ;
 * - `PanneauRampe` : panneau d'une rampe rouverte par double-clic : niveaux (dénivelé lu), largeur, épaisseur, pente,
 *   palier, tableau des tronçons et paliers, contrôle « non évalué », Modifier le chemin, Régénérer, Garde-corps sur une
 *   rive… Chaque valeur modifiée régénère la rampe en un pas. Une rampe modifiée à la main est figée.
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useState } from "react";
import { denivele, lireRampe, rampeIntacte, repereRampe, type CalculRampe, type Id, type Modele, type Rampe } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { ChampRampe } from "./barre-rampe";

const pourcent = (pente: number, ecrire: (v: number) => string) => `${ecrire(pente * 100)} %`;
/** Pente sans décimales nulles (« 5 % »), comme la maquette dans « reste à monter ». */
const pourcentCourt = (pente: number, ecrire: (v: number) => string) => `${ecrire(pente * 100).replace(/[.,]00$/, "")} %`;
const altitude = (v: number, ecrire: (v: number) => string) => (Math.abs(v) < 5e-4 ? `±${ecrire(0)}` : `${v > 0 ? "+" : "−"}${ecrire(Math.abs(v))}`);

/** Profil en long : longueur en plan cumulée en abscisse, altitude en ordonnée ; ligne pointillée du niveau d'arrivée. */
function SvgProfil({ calcul, z0, pente, ecrire }: { calcul: CalculRampe; z0: number; pente: number; ecrire: (v: number) => string }) {
  const W = 440;
  const H = 150;
  const g = 20;
  const reste = calcul.reste > 1e-9 ? calcul.reste / pente : 0;
  const total = Math.max(calcul.longueurPlan + reste, 1e-6);
  const x = (s: number) => g + (s / total) * (W - 2 * g);
  const y = (z: number) => H - g - ((z - z0) / Math.max(calcul.hauteur, 1e-6)) * (H - 2 * g - 10);
  let s = 0;
  const traits = calcul.morceaux.map((m) => {
    const a = s;
    s += m.longueur;
    return { m, a, b: s };
  });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("planche.rampe.profil.titre")} data-planche-rampe-profil-svg>
      <line x1={g} y1={y(z0)} x2={W - g} y2={y(z0)} stroke="#c9cfca" />
      <line x1={g} y1={y(z0 + calcul.hauteur)} x2={W - g} y2={y(z0 + calcul.hauteur)} stroke="#9aa5a0" strokeDasharray="4 4" />
      <text x={g + 2} y={H - 4} fontSize="11" fill="#5b6560">
        {altitude(z0, ecrire)}
      </text>
      <text x={W - g - 60} y={y(z0 + calcul.hauteur) - 6} fontSize="11" fill="#5b6560">
        {altitude(z0 + calcul.hauteur, ecrire)}
      </text>
      {traits.map(({ m, a, b }) => (
        <g key={`${m.genre}${m.rang}`}>
          <line x1={x(a)} y1={y(m.debut.z)} x2={x(b)} y2={y(m.fin.z)} stroke="#2f855a" strokeWidth={m.genre === "palier" ? 5 : 3} />
          <text x={(x(a) + x(b)) / 2 - 10} y={Math.min(y(m.debut.z), y(m.fin.z)) - 6} fontSize="11" fontWeight="700" fill="#2f855a">
            {m.genre === "palier" ? `P${m.rang}` : `T${m.rang}`}
          </text>
        </g>
      ))}
      {reste > 0 && <line x1={x(s)} y1={y(z0 + calcul.hauteur - calcul.reste)} x2={x(total)} y2={y(z0 + calcul.hauteur)} stroke="#c53030" strokeWidth={2} strokeDasharray="3 4" />}
    </svg>
  );
}

/** Ligne du contrôle de la pente et des paliers : toujours « non évalué » (aucune table sourcée n'est chargée). */
function Controle({ court }: { court: boolean }) {
  return (
    <p className="planche-rampe-controle" data-planche-rampe-controle="non-evalue">
      {t("planche.rampe.controle")} <span className="planche-rampe-non-evalue">{t("planche.rampe.non-evalue")}</span>{" "}
      <span className="planche-garde-corps-lu">{court ? t("planche.rampe.controle.court") : t("planche.rampe.controle.motif")}</span>
    </p>
  );
}

/** Profil en long pendant le tracé (encart à droite de la vue). */
export function ProfilRampe({ modele, calcul, pente, arrivee, ecrire }: { modele: Modele; calcul: CalculRampe | null; pente: number; arrivee: Id | null; ecrire: (v: number) => string }) {
  const z0 = calcul ? (calcul.points[0]?.z ?? 0) : 0;
  const nom = arrivee ? (modele.annotations?.niveaux?.[arrivee]?.nom ?? arrivee) : "";
  return (
    <aside className="planche-rampe-profil" aria-label={t("planche.rampe.profil.titre")} onPointerDown={(e) => e.stopPropagation()} data-planche-rampe-profil>
      <h3>{t("planche.rampe.profil.titre")}</h3>
      {calcul ? (
        <>
          <SvgProfil calcul={calcul} z0={z0} pente={pente} ecrire={ecrire} />
          <p className="planche-rampe-reste" data-planche-rampe-reste={calcul.reste > 1e-9 ? ecrire(calcul.reste) : "0"}>
            {calcul.reste > 1e-9 ? t("planche.rampe.reste", { hauteur: ecrire(calcul.reste), longueur: ecrire(calcul.reste / pente), pente: pourcentCourt(pente, ecrire) }) : t("planche.rampe.arrivee", { niveau: nom })}
          </p>
        </>
      ) : (
        <p className="planche-garde-corps-lu">{t("planche.rampe.profil.vide")}</p>
      )}
      <p className="planche-garde-corps-lu">{t("planche.rampe.profil.note")}</p>
      <Controle court={false} />
    </aside>
  );
}

function Champ({ valeur, nom, fige, onValider }: { valeur: string; nom: ChampRampe; fige: boolean; onValider: (texte: string) => void }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return (
    <ChampNombre
      className="planche-garde-corps-champ"
      value={texte}
      inputMode="decimal"
      disabled={fige}
      aria-label={t(`planche.rampe.${nom}`)}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") valider();
      }}
      data-planche-rampe-valeur={nom}
    />
  );
}

export interface PropsPanneauRampe {
  readonly modele: Modele;
  readonly rampe: Rampe;
  readonly niveaux: readonly { readonly id: Id; readonly nom: string }[];
  readonly lecture: boolean;
  readonly ecrire: (v: number) => string;
  /** Valeur tapée validée (Entrée ou sortie du champ) ; la pente est en pour cent. */
  readonly onModifier: (champ: ChampRampe, texte: string) => void;
  readonly onNiveau: (c: "depart" | "arrivee", id: Id) => void;
  readonly onRegenerer: () => void;
  readonly onModifierChemin: () => void;
  readonly onGardeCorps: () => void;
}

export function PanneauRampe(p: PropsPanneauRampe) {
  const r = p.rampe;
  const m = p.modele;
  const intact = rampeIntacte(m, r);
  const fige = p.lecture || !intact;
  const k = lireRampe(m, r);
  const d = denivele(m, r.depart, r.arrivee);
  const niv = m.annotations?.niveaux ?? {};
  const alt = (id: Id) => {
    const n = niv[id];
    return n && n.solFini !== undefined ? altitude(n.altitude + n.solFini, p.ecrire) : "—";
  };
  const champ = (c: ChampRampe) => <Champ valeur={p.ecrire(c === "pente" ? r.pente * 100 : r[c])} nom={c} fige={fige} onValider={(x) => p.onModifier(c, x)} />;
  const choix = (c: "depart" | "arrivee") => (
    <select value={r[c]} disabled={fige} onChange={(e) => p.onNiveau(c, e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-planche-rampe-panneau-niveau={c}>
      {p.niveaux.map((n) => (
        <option key={n.id} value={n.id} translate="no">
          {n.nom}
        </option>
      ))}
    </select>
  );
  return (
    <div className="planche-controle planche-garde-corps" data-planche-rampe={r.id} data-planche-rampe-etat={intact ? "intact" : "modifie"}>
      <p className="planche-garde-corps-titre">
        <b data-planche-rampe-repere>{repereRampe(m, r.id)}</b> <span>{t("planche.rampe.rouverte")}</span>
      </p>
      {!intact && <p className="inspecteur-aide" data-planche-rampe-modifiee>{t("planche.rampe.modifiee")}</p>}
      <table className="planche-garde-corps-valeurs">
        <tbody>
          <tr>
            <th scope="row">{t("planche.rampe.niveaux")}</th>
            <td>
              {t("planche.rampe.de.court")} {choix("depart")} ({alt(r.depart)}) {t("planche.rampe.a")} {choix("arrivee")} ({alt(r.arrivee)}) ·{" "}
              <b data-planche-rampe-denivele={d.ok ? p.ecrire(d.hauteur) : ""}>{d.ok ? t("planche.rampe.denivele", { hauteur: p.ecrire(d.hauteur) }) : t("planche.rampe.denivele.non-evalue")}</b> <span className="planche-garde-corps-lu">{t("planche.rampe.lu")}</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.rampe.largeur")}</th>
            <td>
              {champ("largeur")} · {t("planche.rampe.epaisseur")} {champ("epaisseur")}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.rampe.pente")}</th>
            <td>
              {champ("pente")} % {t("planche.rampe.pente.tous")}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.rampe.palier")}</th>
            <td>
              {champ("palier")} {t("planche.rampe.palier.chaque")}
            </td>
          </tr>
        </tbody>
      </table>
      {k ? (
        <table className="planche-garde-corps-valeurs planche-rampe-troncons" data-planche-rampe-troncons>
          <thead>
            <tr>
              <th />
              <th>{t("planche.rampe.table.longueur")}</th>
              <th>{t("planche.rampe.table.pente")}</th>
              <th>{t("planche.rampe.table.de-a")}</th>
            </tr>
          </thead>
          <tbody>
            {k.morceaux.map((mo) => (
              <tr key={`${mo.genre}${mo.rang}`} data-planche-rampe-morceau={`${mo.genre === "palier" ? "P" : "T"}${mo.rang}`}>
                <td>{`${mo.genre === "palier" ? "P" : "T"}${mo.rang}`}</td>
                <td className="planche-rampe-n">{p.ecrire(mo.longueur)}</td>
                <td className="planche-rampe-n">{mo.genre === "palier" ? t("planche.rampe.plat") : pourcent(r.pente, p.ecrire)}</td>
                <td>{mo.genre === "palier" ? altitude(mo.debut.z, p.ecrire) : `${altitude(mo.debut.z, p.ecrire)} ${t("planche.rampe.a")} ${altitude(mo.fin.z, p.ecrire)}`}</td>
              </tr>
            ))}
            <tr>
              <td>
                <b>{t("planche.rampe.total")}</b>
              </td>
              <td className="planche-rampe-n">
                <b data-planche-rampe-total={p.ecrire(k.longueurPlan)}>{p.ecrire(k.longueurPlan)}</b>
              </td>
              <td />
              <td>
                <b>{p.ecrire(k.hauteur)}</b>
              </td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="inspecteur-aide" data-planche-rampe-illisible>{t("planche.rampe.illisible")}</p>
      )}
      <Controle court />
      <p className="planche-garde-corps-actions">
        <button type="button" disabled={fige} onClick={p.onModifierChemin} data-planche-rampe-action="chemin">
          {t("planche.rampe.modifier-chemin")}
        </button>{" "}
        <button type="button" disabled={fige} onClick={p.onRegenerer} data-planche-rampe-action="regenerer">
          {t("planche.rampe.regenerer")}
        </button>{" "}
        <button type="button" disabled={p.lecture || !k} onClick={p.onGardeCorps} data-planche-rampe-action="garde-corps">
          {t("planche.rampe.garde-corps-rive")}
        </button>
      </p>
      <p className="planche-info-note">{t("planche.rampe.note")}</p>
    </div>
  );
}

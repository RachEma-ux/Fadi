/**
 * Panneau du sol et des plinthes d'un local, rouverts par double-clic (famille F07, lot 6 ; maquette
 * `analyses/familles/F07-Architecture/maquettes/f07-lot6b-rouverte.png`, point 108 validé le 05.12.2026) : local lu
 * (jamais saisi ici), valeurs saisies (une valeur changée régénère en un pas, un champ vidé retire l'élément), sol fini
 * du niveau lu et écart signalé, coupures aux baies, longueur de plinthe, Régénérer, Retirer le sol, Retirer la plinthe.
 * Modifiés à la main, ils ne sont plus suivis : les champs sont figés et c'est dit.
 */
import { nombreEcran } from "../../../lib/i18n";
import { useEffect, useState } from "react";
import { type Modele, type SolPlinthes, calculSolPlinthes, lireLocal, solPlinthesIntacte } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { ChampSolPlinthes } from "./barre-sol-plinthes";

function Champ({ valeur, nom, fige, onValider }: { valeur: string; nom: ChampSolPlinthes; fige: boolean; onValider: (texte: string) => void }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return (
    <input
      className="planche-garde-corps-champ"
      value={texte}
      inputMode="decimal"
      disabled={fige}
      aria-label={t(`planche.sol-plinthes.champ.${nom}`)}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") valider();
      }}
      data-planche-sol-plinthes-valeur={nom}
    />
  );
}

export interface PropsPanneauSolPlinthes {
  readonly modele: Modele;
  readonly entree: SolPlinthes;
  readonly lecture: boolean;
  readonly ecrire: (v: number) => string;
  /** Valeur tapée validée (Entrée ou sortie du champ) ; vide = élément retiré. */
  readonly onModifier: (champ: ChampSolPlinthes, texte: string) => void;
  readonly onRegenerer: () => void;
  readonly onRetirerSol: () => void;
  readonly onRetirerPlinthe: () => void;
}

export function PanneauSolPlinthes(p: PropsPanneauSolPlinthes) {
  const s = p.entree;
  const m = p.modele;
  const intact = solPlinthesIntacte(m, s);
  const fige = p.lecture || !intact;
  const lu = lireLocal(m, s.local);
  const k = calculSolPlinthes(m, s.local, s);
  const calcul = k.ok ? k.calcul : null;
  const niveau = lu?.niveau ? (m.annotations?.niveaux?.[lu.niveau]?.nom ?? null) : null;
  const val = (x: number | null) => (x === null ? "" : p.ecrire(x));
  const champ = (c: ChampSolPlinthes) => <Champ valeur={val(s[c])} nom={c} fige={fige} onValider={(x) => p.onModifier(c, x)} />;
  const ecart = s.sol !== null && lu?.solFiniNiveau != null && Math.abs(lu.solFiniNiveau - s.sol) > 1e-9;
  const reperes = [...new Set((calcul?.coupures ?? []).map((c) => c.repere))];
  const numero = lu?.local.numero ?? m.annotations?.locaux?.[s.local]?.numero ?? "?";
  return (
    <div className="planche-controle planche-garde-corps" data-planche-sol-plinthes={s.id} data-planche-sol-plinthes-etat={intact ? "intact" : "modifie"}>
      <p className="planche-garde-corps-titre">
        <b>{t("planche.sol-plinthes.titre", { numero })}</b> <span>{t("planche.sol-plinthes.rouverte")}</span>
      </p>
      {!intact && <p className="inspecteur-aide" data-planche-sol-plinthes-modifiee>{t("planche.sol-plinthes.modifiee")}</p>}
      <table className="planche-garde-corps-valeurs">
        <tbody>
          <tr>
            <th scope="row">{t("planche.sol-plinthes.local")}</th>
            <td data-planche-sol-plinthes-local={s.local} translate="no">
              {lu ? t("planche.sol-plinthes.local.lu", { numero: lu.local.numero, nom: lu.local.nom, surface: nombreEcran(p.ecrire(lu.surface)), niveau: niveau ?? t("planche.sol-plinthes.sans-niveau") }) : t("planche.sol-plinthes.erreur.contour")}{" "}
              <span className="planche-garde-corps-lu">{t("planche.sol-plinthes.lu")}</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.sol-plinthes.sol")}</th>
            <td>
              {t("planche.sol-plinthes.epaisseur")} {champ("sol")}{" "}
              <span className="planche-garde-corps-lu" data-planche-sol-plinthes-ecart={ecart ? "oui" : "non"}>
                {s.sol === null ? t("planche.sol-plinthes.vide") : lu?.solFiniNiveau != null ? (ecart ? t("planche.sol-plinthes.ecart", { valeur: p.ecrire(lu.solFiniNiveau) }) : t("planche.sol-plinthes.solfini.lu", { niveau: niveau ?? "", valeur: p.ecrire(lu.solFiniNiveau) })) : t("planche.sol-plinthes.solfini.absent")}
              </span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.sol-plinthes.plinthe")}</th>
            <td>
              {t("planche.sol-plinthes.hauteur")} {champ("hauteur")} · {t("planche.sol-plinthes.epaisseur")} {champ("epaisseur")}
              {s.hauteur === null && <span className="planche-garde-corps-lu"> {t("planche.sol-plinthes.vide")}</span>}
            </td>
          </tr>
          {s.hauteur !== null && (
            <>
              <tr>
                <th scope="row">{t("planche.sol-plinthes.coupures")}</th>
                <td data-planche-sol-plinthes-coupures={reperes.length}>
                  {reperes.length ? reperes.join(", ") : t("planche.sol-plinthes.coupures.aucune")} <span className="planche-garde-corps-lu">{t("planche.sol-plinthes.coupures.note")}</span>
                </td>
              </tr>
              <tr>
                <th scope="row">{t("planche.sol-plinthes.longueur")}</th>
                <td data-planche-sol-plinthes-longueur={calcul ? calcul.longueur.toFixed(3) : ""}>
                  {calcul ? t("planche.sol-plinthes.longueur.valeur", { longueur: p.ecrire(calcul.longueur) }) : ""} <span className="planche-garde-corps-lu">{t("planche.sol-plinthes.longueur.note")}</span>
                </td>
              </tr>
            </>
          )}
        </tbody>
      </table>
      <p data-planche-sol-plinthes-suivi>{intact ? t("planche.sol-plinthes.etat.suit") : t("planche.sol-plinthes.etat.fige")}</p>
      <div className="planche-garde-corps-actions">
        <button type="button" disabled={fige} onClick={p.onRegenerer} data-planche-sol-plinthes-regenerer>
          {t("planche.sol-plinthes.regenerer")}
        </button>
        <button type="button" disabled={p.lecture || s.occurrenceSol === null} onClick={p.onRetirerSol} data-planche-sol-plinthes-retirer-sol>
          {t("planche.sol-plinthes.retirer.sol")}
        </button>
        <button type="button" disabled={p.lecture || s.occurrencePlinthe === null} onClick={p.onRetirerPlinthe} data-planche-sol-plinthes-retirer-plinthe>
          {t("planche.sol-plinthes.retirer.plinthe")}
        </button>
      </div>
      <p className="planche-garde-corps-lu">{t("planche.sol-plinthes.note")}</p>
    </div>
  );
}

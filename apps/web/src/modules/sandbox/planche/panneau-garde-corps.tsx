/**
 * Panneau d'un garde-corps rouvert (famille F07, lot 1 ; maquette `analyses/familles/F07-Architecture/maquettes/
 * f07-lot01b-rouvert.png`, point 45 validé le 29.11.2026), ouvert par double-clic sur l'objet : chemin, profil en long
 * (lu, jamais saisi), hauteur, poteaux, barreaux, main courante, niveau. Chaque valeur modifiée régénère le garde-corps en
 * un pas ; Régénérer relit le chemin ; Modifier le chemin reprend l'outil. Un garde-corps modifié à la main est figé.
 */
import { ChampNombre } from "./champ-nombre";
import { useEffect, useState } from "react";
import { calculEscalier, calculGardeCorps, gardeCorpsIntact, lireChemin, repereGardeCorps, repereRampe, type GardeCorps, type Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { ChampGardeCorps } from "./barre-garde-corps";

export interface PropsPanneauGardeCorps {
  readonly modele: Modele;
  readonly gardeCorps: GardeCorps;
  readonly lecture: boolean;
  readonly ecrire: (v: number) => string;
  /** Valeur tapée validée (Entrée ou sortie du champ). */
  readonly onModifier: (champ: ChampGardeCorps, texte: string) => void;
  readonly onRegenerer: () => void;
  readonly onModifierChemin: () => void;
}

function Champ({ valeur, nom, fige, onValider }: { valeur: string; nom: ChampGardeCorps; fige: boolean; onValider: (texte: string) => void }) {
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
      aria-label={t(`planche.garde-corps.${nom}`)}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") valider();
      }}
      data-planche-garde-corps-valeur={nom}
    />
  );
}

export function PanneauGardeCorps(p: PropsPanneauGardeCorps) {
  const g = p.gardeCorps;
  const m = p.modele;
  const intact = gardeCorpsIntact(m, g);
  const fige = p.lecture || !intact;
  const lu = lireChemin(m, g.chemin);
  const calcul = lu ? calculGardeCorps(lu, g) : null;
  const niveaux = m.annotations?.niveaux ?? {};
  const niveau = m.racine.occurrences[g.occurrence]?.niveau;
  const alt = (v: number) => `${v >= -5e-4 ? "+" : ""}${p.ecrire(Math.abs(v) < 5e-4 ? 0 : v)}`;
  const champ = (c: ChampGardeCorps) => <Champ valeur={p.ecrire(g[c])} nom={c} fige={fige} onValider={(x) => p.onModifier(c, x)} />;
  const troncons = g.chemin.genre === "escalier" || g.chemin.genre === "rampe" ? 1 : g.chemin.points.length - 1;
  const chemin = !lu
    ? t("planche.garde-corps.chemin.illisible")
    : g.chemin.genre === "escalier"
      ? t("planche.garde-corps.chemin.escalier", { cote: t(`planche.garde-corps.cote.${g.chemin.cote}`), longueur: p.ecrire(lu.longueurPlan) })
      : g.chemin.genre === "rampe"
        ? t("planche.garde-corps.chemin.rampe", { cote: t(`planche.garde-corps.cote.${g.chemin.cote}`), repere: repereRampe(m, g.chemin.rampe), longueur: p.ecrire(lu.longueurPlan) })
        : t(`planche.garde-corps.chemin.${g.chemin.genre}`, { troncons: String(troncons), longueur: p.ecrire(lu.longueurPlan) });
  const surRampe = g.chemin.genre === "rampe";
  const escalier = g.chemin.genre === "escalier" ? m.annotations?.escaliers?.[g.chemin.escalier] : undefined;
  const marches = escalier ? calculEscalier(m, escalier) : null;
  const profil = !lu
    ? "—"
    : lu.profil === "horizontal"
      ? t("planche.garde-corps.profil.horizontal", { altitude: alt(lu.points[0]!.z) })
      : surRampe
        ? t("planche.garde-corps.profil.rampe", { de: alt(lu.points[0]!.z), a: alt(lu.points[lu.points.length - 1]!.z) })
        : t("planche.garde-corps.profil.pente", { marches: String(escalier?.contremarches ?? "—"), de: alt(lu.points[0]!.z - (marches?.contremarche ?? 0)), a: alt(lu.points[1]!.z) });
  return (
    <div className="planche-controle planche-garde-corps" data-planche-garde-corps={g.id} data-planche-garde-corps-etat={intact ? "intact" : "modifie"}>
      <p className="planche-garde-corps-titre">
        <b data-planche-garde-corps-repere>{repereGardeCorps(m, g.id)}</b> <span>{t("planche.garde-corps.rouvert")}</span>
      </p>
      {!intact && <p className="inspecteur-aide" data-planche-garde-corps-modifie>{t("planche.garde-corps.modifie")}</p>}
      <table className="planche-garde-corps-valeurs">
        <tbody>
          <tr>
            <th scope="row">{t("planche.garde-corps.chemin")}</th>
            <td data-planche-garde-corps-chemin={g.chemin.genre}>{chemin}</td>
          </tr>
          <tr>
            <th scope="row">{t("planche.garde-corps.profil")}</th>
            <td data-planche-garde-corps-profil={lu?.profil ?? ""}>
              {profil}
              <br />
              <span className="planche-garde-corps-lu">{t(surRampe ? "planche.garde-corps.profil.lu.rampe" : lu?.profil === "pente" ? "planche.garde-corps.profil.lu.escalier" : "planche.garde-corps.profil.lu")}</span>
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.garde-corps.hauteur")}</th>
            <td>
              {champ("hauteur")} {t(lu?.profil === "pente" && !surRampe ? "planche.garde-corps.hauteur.escalier" : "planche.garde-corps.hauteur.rive")}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.garde-corps.poteaux")}</th>
            <td>
              {t("planche.garde-corps.pas.court")} {champ("pas")}
              {calcul && <b data-planche-garde-corps-nombre="poteaux">{` ${t("planche.garde-corps.nombre.poteaux", { nombre: String(calcul.poteaux.length) })}`}</b>}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.garde-corps.barreaux")}</th>
            <td>
              {champ("barreau")}, {t("planche.garde-corps.vide.court")} {champ("vide")}
              {calcul && <b data-planche-garde-corps-nombre="barreaux">{` ${t("planche.garde-corps.nombre.barreaux", { nombre: String(calcul.barreaux.length) })}`}</b>}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.garde-corps.mainCourante")}</th>
            <td>
              {champ("mainCourante")}
              {calcul && <span data-planche-garde-corps-nombre="main-courante">{`, ${t(lu?.profil === "pente" ? "planche.garde-corps.longueur.pente" : "planche.garde-corps.longueur", { longueur: p.ecrire(calcul.mainCourante) })}`}</span>}
            </td>
          </tr>
          <tr>
            <th scope="row">{t("planche.garde-corps.niveau")}</th>
            <td>{niveau ? (niveaux[niveau]?.nom ?? niveau) : "—"}</td>
          </tr>
        </tbody>
      </table>
      <p className="planche-garde-corps-actions">
        <button type="button" disabled={fige} onClick={p.onModifierChemin} data-planche-garde-corps-action="chemin">
          {t("planche.garde-corps.modifier-chemin")}
        </button>{" "}
        <button type="button" disabled={fige} onClick={p.onRegenerer} data-planche-garde-corps-action="regenerer">
          {t("planche.garde-corps.regenerer")}
        </button>
      </p>
      <p className="planche-info-note">{t("planche.garde-corps.note")}</p>
    </div>
  );
}

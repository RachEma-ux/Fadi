/**
 * Nuanciers dans le panneau Matériaux (famille F12, lot 3, validation 98 du 4.12.2026 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot3a-nuanciers.png` à `f12-lot3e-telephone.png`) :
 * - onglet « Nuanciers » : choix du nuancier, recherche par code ou nom, grille des teintes, fiche, « Créer la matière »
 *   et « Créer et peindre » ;
 * - section « Référence de nuancier » de Modifier : teintes proches classées par ΔE 2000, « Associer » (la couleur reste)
 *   et « Associer et prendre la teinte » ;
 * - encart « Teintes du modèle » de l'onglet « Ce modèle » : référence la plus proche et ΔE de chaque matière,
 *   Sélectionner, Remplacer, Copier le tableau, Exporter en CSV.
 * Interface ≠ base de données : les teintes viennent de l'API (nuanciers chargés par l'administrateur) ; aucune n'est
 * codée ici. Les couleurs d'un nuancier sont des équivalents écran, et l'interface le dit.
 */
import { useMemo, useState } from "react";
import {
  chercherTeintes,
  csvTeintesDuModele,
  matiereDeTeinte,
  nuanciersDe,
  palierDeltaE,
  teintesDuModele,
  teintesDuNuancier,
  teintesProches,
  texteDeltaE,
  type LigneTeintesDuModele,
  type Modele,
  type PalierDeltaE,
  type TeinteNuancier,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import type { TeinteLue } from "./nuanciers-client";

export type EtatNuanciers = { readonly genre: "chargement" } | { readonly genre: "erreur" } | { readonly genre: "lu"; readonly teintes: readonly TeinteLue[]; readonly horsLigne: boolean };

const date = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
};
const cle = (x: { nuancier: string; code: string }) => `${x.nuancier}\u0000${x.code}`;
export const textePalier = (p: PalierDeltaE): string => t(`planche.nuanciers.palier.${p}`);

/** Choix du nuancier : le premier par défaut, ou celui gardé s'il existe encore. */
function useNuancier(teintes: readonly TeinteNuancier[]): readonly [string, (n: string) => void, readonly { nom: string; n: number }[]] {
  const liste = useMemo(() => nuanciersDe(teintes), [teintes]);
  const [choix, setChoix] = useState("");
  const actif = liste.some((x) => x.nom === choix) ? choix : (liste[0]?.nom ?? "");
  return [actif, setChoix, liste];
}

function ChoixNuancier({ liste, valeur, onChange }: { liste: readonly { nom: string; n: number }[]; valeur: string; onChange: (n: string) => void }) {
  return (
    <select value={valeur} onChange={(e) => onChange(e.target.value)} aria-label={t("planche.nuanciers.nuancier")} data-planche-nuancier-choix>
      {liste.map((x) => (
        <option key={x.nom} value={x.nom}>{t("planche.nuanciers.nuancier.option", { nom: x.nom, n: String(x.n) })}</option>
      ))}
    </select>
  );
}

/** Onglet « Nuanciers » (maquette f12-lot3a). */
export function PanneauNuanciers({ etat, modele, lecture, onCreer }: { etat: EtatNuanciers; modele: Modele; lecture: boolean; onCreer: (x: TeinteLue, peindre: boolean) => void }) {
  const teintes = etat.genre === "lu" ? etat.teintes : [];
  const [nuancier, setNuancier, liste] = useNuancier(teintes);
  const [recherche, setRecherche] = useState("");
  const [choisie, setChoisie] = useState<string | null>(null);
  const filtrees = useMemo(() => chercherTeintes(teintes, nuancier, recherche) as readonly TeinteLue[], [teintes, nuancier, recherche]);
  const fiche = teintes.find((x) => cle(x) === choisie) ?? null;
  return (
    <div className="planche-matieres-bibliotheque planche-nuanciers" data-planche-nuanciers={etat.genre}>
      {etat.genre === "chargement" && <p className="inspecteur-aide">{t("planche.nuanciers.chargement")}</p>}
      {etat.genre === "erreur" && <p className="planche-message" role="alert" data-planche-nuanciers-erreur>{t("planche.nuanciers.erreur")}</p>}
      {etat.genre === "lu" && teintes.length === 0 && <p className="inspecteur-aide" data-planche-nuanciers-vide>{t("planche.nuanciers.vide")}</p>}
      {teintes.length > 0 && (
        <>
          <div className="planche-matieres-outils">
            <label>
              {t("planche.nuanciers.nuancier")} <ChoixNuancier liste={liste} valeur={nuancier} onChange={setNuancier} />
            </label>
            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t("planche.nuanciers.rechercher")} aria-label={t("planche.nuanciers.rechercher")} data-planche-nuanciers-recherche />
          </div>
          <ul className="planche-matieres-grille planche-nuanciers-grille" role="listbox" aria-label={t("planche.nuanciers")}>
            {filtrees.map((x) => (
              <li key={cle(x)} role="option" tabIndex={0} aria-selected={choisie === cle(x)} className={choisie === cle(x) ? "est-actif" : undefined} onClick={() => setChoisie(cle(x))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setChoisie(cle(x)); } }} data-planche-nuancier-teinte={x.code}>
                <span className="planche-matieres-vignette-couleur" style={{ background: x.couleur }} aria-hidden="true" />
                <b>{x.code}</b>
                <small translate="no">{x.nom}</small>
                {matiereDeTeinte(modele, x) && <small className="planche-matieres-dans" data-planche-nuancier-dans-modele={x.code}><IconeSandbox nom="coche" /> {t("planche.matieres.bibliotheque.dans-modele")}</small>}
              </li>
            ))}
          </ul>
          {filtrees.length === 0 && <p className="inspecteur-aide">{t("planche.nuanciers.aucune")}</p>}
          {fiche && (
            <div className="planche-matieres-encart" data-planche-nuancier-fiche={fiche.code}>
              <p>
                <b translate="no">{fiche.code} · {fiche.nom}</b> · {fiche.nuancier} · <span className="planche-pastille" style={{ background: fiche.couleur }} aria-hidden="true" /> <code>{fiche.couleur}</code> <span className="inspecteur-aide">{t("planche.nuanciers.equivalent")}</span>
              </p>
              <p className="inspecteur-aide" data-planche-nuancier-fiche-source>
                {t("planche.nuanciers.source", { source: fiche.source })}
                {fiche.fichier && <> · {t("planche.matieres.bibliotheque.fichier", { fichier: fiche.fichier.nom, date: date(fiche.fichier.importeLe) })}</>}
                {" "}{t("planche.nuanciers.echantillon")}
              </p>
              {!lecture && (
                <p>
                  <button type="button" className="est-principal" onClick={() => onCreer(fiche, false)} data-planche-nuancier-creer>{t("planche.nuanciers.creer")}</button>{" "}
                  <button type="button" onClick={() => onCreer(fiche, true)} data-planche-nuancier-creer-peindre>{t("planche.nuanciers.creer-peindre")}</button>
                </p>
              )}
              <p className="inspecteur-aide">{t("planche.nuanciers.creer.note")}</p>
            </div>
          )}
          <p className="inspecteur-aide" data-planche-nuanciers-note>
            {t("planche.nuanciers.note")}
            {etat.genre === "lu" && etat.horsLigne && <> {t("planche.matieres.bibliotheque.hors-ligne")}</>}
          </p>
        </>
      )}
    </div>
  );
}

/** Section « Référence de nuancier » de Modifier (maquette f12-lot3b). */
export function ReferenceNuancierMatiere({ modele, id, etat, onAssocier, onRetirer }: { modele: Modele; id: string; etat: EtatNuanciers; onAssocier: (t: TeinteNuancier, prendre: boolean) => void; onRetirer: () => void }) {
  const m = modele.annotations?.materiaux[id];
  const teintes = etat.genre === "lu" ? etat.teintes : [];
  const [nuancier, setNuancier, liste] = useNuancier(teintes);
  const [code, setCode] = useState("");
  const proches = useMemo(() => {
    if (!m) return [];
    const du = chercherTeintes(teintes, nuancier, code);
    return teintesProches(du, m.couleur.toLowerCase(), 3);
  }, [teintes, nuancier, code, m]);
  if (!m) return null;
  return (
    <fieldset className="planche-nuanciers-reference" data-planche-matieres-reference={id}>
      <legend>
        <b>{t("planche.nuanciers.reference")}</b> <span className="inspecteur-aide">{t("planche.nuanciers.reference.facultative")}</span>
      </legend>
      {m.nuancier && (
        <p data-planche-matieres-reference-actuelle>
          <span className="planche-nuanciers-ref" translate="no">{m.nuancier.code} · {m.nuancier.nom} · {m.nuancier.nuancier}</span>{" "}
          <button type="button" onClick={onRetirer} data-planche-matieres-reference-retirer>{t("planche.nuanciers.retirer")}</button>
        </p>
      )}
      {teintes.length === 0 ? (
        <p className="inspecteur-aide">{etat.genre === "chargement" ? t("planche.nuanciers.chargement") : t("planche.nuanciers.vide")}</p>
      ) : (
        <>
          <div className="planche-matieres-rangee">
            <label>
              {t("planche.nuanciers.nuancier")} <ChoixNuancier liste={liste} valeur={nuancier} onChange={setNuancier} />
            </label>
            <label>
              {t("planche.nuanciers.code")} <input value={code} onChange={(e) => setCode(e.target.value)} size={8} autoComplete="off" data-planche-matieres-reference-code />
            </label>
          </div>
          <table className="planche-matieres-bilan" data-planche-matieres-reference-proches>
            <thead>
              <tr><th>{t("planche.nuanciers.proches")}</th><th>{t("planche.nuanciers.delta")}</th><th /></tr>
            </thead>
            <tbody>
              {proches.map(({ teinte, deltaE }) => (
                <tr key={cle(teinte)} data-planche-matieres-reference-teinte={teinte.code}>
                  <td><span className="planche-pastille" style={{ background: teinte.couleur }} aria-hidden="true" /> <span translate="no">{teinte.code} · {teinte.nom}</span></td>
                  <td className={`planche-nuanciers-delta est-${palierDeltaE(deltaE)}`}>{texteDeltaE(deltaE)} · {textePalier(palierDeltaE(deltaE))}</td>
                  <td>
                    <button type="button" onClick={() => onAssocier(teinte, false)} data-planche-matieres-associer={teinte.code}>{t("planche.nuanciers.associer")}</button>{" "}
                    <button type="button" onClick={() => onAssocier(teinte, true)} data-planche-matieres-associer-teinte={teinte.code}>{t("planche.nuanciers.associer-teinte")}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {proches.length === 0 && <p className="inspecteur-aide">{t("planche.nuanciers.aucune")}</p>}
        </>
      )}
      <p className="inspecteur-aide">{t("planche.nuanciers.associer.note")}</p>
    </fieldset>
  );
}

/** Encart « Teintes du modèle » (maquette f12-lot3c). */
export function EncartTeintesDuModele(p: { modele: Modele; etat: EtatNuanciers; lecture: boolean; onSelectionner: (id: string) => void; onRemplacer: (lignes: readonly LigneTeintesDuModele[]) => void; onExporter: (csv: string, nuancier: string) => void; onFermer: () => void }) {
  const teintes = p.etat.genre === "lu" ? p.etat.teintes : [];
  const [nuancier, setNuancier, liste] = useNuancier(teintes);
  const [copie, setCopie] = useState(false);
  const du = useMemo(() => teintesDuNuancier(teintes, nuancier), [teintes, nuancier]);
  const lignes = useMemo(() => teintesDuModele(p.modele, du), [p.modele, du]);
  const tresProches = lignes.filter((l) => l.palier === "tres-proche" && !l.exacte);
  const copier = () => {
    void navigator.clipboard?.writeText(csvTeintesDuModele(lignes).replace(/;/g, "\t")).then(() => setCopie(true), () => setCopie(false));
  };
  return (
    <div className="planche-matieres-encart planche-nuanciers-teintes" data-planche-teintes-modele={lignes.length}>
      <h4>
        {t("planche.nuanciers.teintes.titre")}{" "}
        {teintes.length > 0 && <span className="inspecteur-aide">{t("planche.nuanciers.teintes.comparees", { n: String(lignes.length) })}</span>}
      </h4>
      {teintes.length === 0 ? (
        <p className="inspecteur-aide" data-planche-teintes-modele-vide>{p.etat.genre === "chargement" ? t("planche.nuanciers.chargement") : t("planche.nuanciers.vide")}</p>
      ) : (
        <>
          <label>
            {t("planche.nuanciers.nuancier")} <ChoixNuancier liste={liste} valeur={nuancier} onChange={setNuancier} />
          </label>
          <table className="planche-matieres-bilan planche-nuanciers-tableau">
            <thead>
              <tr><th>{t("planche.matieres.colonne.matiere")}</th><th>{t("planche.nuanciers.teintes.proche")}</th><th>{t("planche.nuanciers.delta")}</th><th>{t("planche.matieres.colonne.emploi")}</th><th /></tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.materiau} data-planche-teintes-ligne={l.materiau} data-planche-teintes-palier={l.palier}>
                  <td><span className="planche-pastille" style={{ background: l.couleur }} aria-hidden="true" /> <span translate="no">{l.nom}</span></td>
                  <td><span className="planche-pastille" style={{ background: l.teinte.couleur }} aria-hidden="true" /> <span translate="no">{l.teinte.code} {l.teinte.nom}</span></td>
                  <td className={`planche-nuanciers-delta est-${l.palier}`} data-planche-teintes-delta={texteDeltaE(l.deltaE)}>{texteDeltaE(l.deltaE)} · {l.exacte ? t("planche.nuanciers.exacte") : textePalier(l.palier)}</td>
                  <td className="inspecteur-aide">{t(l.faces > 1 ? "planche.matieres.emploi.faces" : "planche.matieres.emploi.face", { n: String(l.faces) })}</td>
                  <td>
                    <button type="button" onClick={() => p.onSelectionner(l.materiau)} data-planche-teintes-selectionner={l.materiau}>{t("planche.nuanciers.teintes.selectionner")}</button>{" "}
                    {!p.lecture && !l.exacte && <button type="button" onClick={() => p.onRemplacer([l])} data-planche-teintes-remplacer={l.materiau}>{t("planche.nuanciers.teintes.remplacer")}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="inspecteur-aide">{t("planche.nuanciers.teintes.note")}</p>
          <p>
            <button type="button" onClick={copier} data-planche-teintes-copier>{copie ? t("planche.nuanciers.teintes.copie") : t("planche.nuanciers.teintes.copier")}</button>{" "}
            <button type="button" onClick={() => p.onExporter(csvTeintesDuModele(lignes), nuancier)} data-planche-teintes-exporter>{t("planche.nuanciers.teintes.exporter")}</button>{" "}
            {!p.lecture && <button type="button" disabled={tresProches.length === 0} onClick={() => p.onRemplacer(tresProches)} data-planche-teintes-remplacer-proches>{t("planche.nuanciers.teintes.remplacer-proches", { n: String(tresProches.length) })}</button>}
          </p>
          <p className="inspecteur-aide" data-planche-teintes-format>{t("planche.nuanciers.teintes.format")}</p>
        </>
      )}
      <p>
        <button type="button" onClick={p.onFermer} data-planche-teintes-fermer>{t("planche.nuanciers.teintes.fermer")}</button>
      </p>
    </div>
  );
}

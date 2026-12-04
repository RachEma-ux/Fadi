/**
 * Panneau « Réseaux électriques » (famille F21, lot 0 ; maquette `analyses/familles/F21-Reseaux/maquettes/f21-lot0b-panneau.png`,
 * point 42 validé par Roch le 29.11.2026). Ouvert par « Nomenclature électrique » (Ctrl+Maj+Espace, Maj+B, Maj+O) et, aux
 * lots suivants, à la première pose. Onglets Circuits, Appareils, Nomenclature. Le panneau ne calcule rien : les lignes
 * viennent de `bilanCircuits` (paquet `sandbox-planche-model`), une valeur absente s'affiche « non évaluée ».
 */
import { useState } from "react";
import type { AppareilElectrique, LigneCircuit } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { texteMetres } from "./panneau-bibliotheque";

export type OngletReseaux = "circuits" | "appareils" | "nomenclature";
export interface SaisieCircuit {
  readonly nom: string;
  readonly tableau: string;
  readonly cable: string;
}

export interface PropsPanneauReseaux {
  readonly lignes: readonly LigneCircuit[];
  readonly appareils: readonly AppareilElectrique[];
  readonly onglet: OngletReseaux;
  readonly choisi: string | null;
  readonly erreur: string | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onOnglet: (o: OngletReseaux) => void;
  readonly onChoisir: (id: string) => void;
  readonly onNouveau: () => void;
  readonly onModifier: (id: string, v: SaisieCircuit) => boolean;
  readonly onSupprimer: (id: string) => void;
}

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();
const ONGLETS: readonly OngletReseaux[] = ["circuits", "appareils", "nomenclature"];

export function PanneauReseaux(p: PropsPanneauReseaux) {
  const [edition, setEdition] = useState<{ readonly id: string; readonly v: SaisieCircuit } | null>(null);
  const nonSaisi = t("planche.reseaux.non-saisi");
  const nonEvaluee = t("planche.reseaux.non-evaluee");
  const nomCircuit = (id: string | null) => (id ? (p.lignes.find((l) => l.circuit.id === id)?.circuit.nom ?? id) : "");
  const valider = () => {
    if (edition && p.onModifier(edition.id, edition.v)) setEdition(null);
  };
  const champ = (cle: keyof SaisieCircuit) =>
    edition && (
      <input
        value={edition.v[cle]}
        maxLength={60}
        onKeyDown={(e) => {
          arreter(e);
          if (e.key === "Enter") valider();
          if (e.key === "Escape") setEdition(null);
        }}
        onChange={(e) => setEdition({ ...edition, v: { ...edition.v, [cle]: e.target.value } })}
        data-planche-reseaux-champ={cle}
      />
    );
  return (
    <div className="planche-controle planche-reseaux" data-planche-reseaux={p.onglet}>
      <div className="planche-reseaux-onglets" role="tablist">
        {ONGLETS.map((o) => (
          <button key={o} type="button" role="tab" aria-selected={p.onglet === o} className={p.onglet === o ? "actif" : ""} onClick={() => p.onOnglet(o)} data-planche-reseaux-onglet={o}>
            {t(`planche.reseaux.onglet.${o}` as CleMessage)}
          </button>
        ))}
      </div>
      {p.onglet === "circuits" && (
        <>
          <table className="planche-reseaux-table">
            <thead>
              <tr>
                <th>{t("planche.reseaux.circuit")}</th>
                <th>{t("planche.reseaux.tableau")}</th>
                <th>{t("planche.reseaux.cable")}</th>
                <th className="n">{t("planche.reseaux.appareils")}</th>
                <th className="n">{t("planche.reseaux.longueur")}</th>
              </tr>
            </thead>
            <tbody>
              {p.lignes.map((l) => {
                const enEdition = edition?.id === l.circuit.id;
                return (
                  <tr key={l.circuit.id} className={p.choisi === l.circuit.id ? "sel" : ""} onClick={() => p.onChoisir(l.circuit.id)} data-planche-reseaux-circuit={l.circuit.id}>
                    <td>{enEdition ? champ("nom") : l.circuit.nom}</td>
                    <td>{enEdition ? champ("tableau") : l.circuit.tableau || nonSaisi}</td>
                    <td>{enEdition ? champ("cable") : l.circuit.cable ?? nonSaisi}</td>
                    <td className="n">{l.appareils}</td>
                    <td className="n" data-planche-reseaux-longueur={l.longueur ?? ""}>{l.longueur === null ? nonEvaluee : `${texteMetres(l.longueur, p.separateur)} m`}</td>
                  </tr>
                );
              })}
              {p.lignes.length === 0 && (
                <tr>
                  <td colSpan={5} className="planche-reseaux-vide">{t("planche.reseaux.aucun-circuit")}</td>
                </tr>
              )}
            </tbody>
          </table>
          {p.erreur && <p className="planche-message" role="alert" data-planche-reseaux-erreur>{p.erreur}</p>}
          {!p.lecture && (
            <div className="planche-reseaux-boutons">
              {edition ? (
                <>
                  <button type="button" className="primaire" onClick={valider} data-planche-reseaux-valider>
                    {t("planche.reseaux.valider")}
                  </button>
                  <button type="button" onClick={() => setEdition(null)} data-planche-reseaux-annuler>
                    {t("planche.reseaux.annuler")}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="primaire" onClick={p.onNouveau} data-planche-reseaux-nouveau>
                    {t("planche.reseaux.nouveau")}
                  </button>
                  <button
                    type="button"
                    disabled={!p.choisi}
                    onClick={() => {
                      const l = p.lignes.find((x) => x.circuit.id === p.choisi);
                      if (l) setEdition({ id: l.circuit.id, v: { nom: l.circuit.nom, tableau: l.circuit.tableau, cable: l.circuit.cable ?? "" } });
                    }}
                    data-planche-reseaux-renommer
                  >
                    {t("planche.reseaux.renommer")}
                  </button>
                  <button type="button" disabled={!p.choisi} onClick={() => p.choisi && p.onSupprimer(p.choisi)} data-planche-reseaux-supprimer>
                    {t("planche.reseaux.supprimer")}
                  </button>
                </>
              )}
            </div>
          )}
          <div className="planche-reseaux-encart">
            {t("planche.reseaux.balise.avant")}
            <b>{t("planche.reseaux.balise.nom")}</b>
            {t("planche.reseaux.balise.apres")}
          </div>
          <p className="inspecteur-aide">{t("planche.reseaux.symboles")}</p>
        </>
      )}
      {p.onglet === "appareils" && (
        <table className="planche-reseaux-table">
          <thead>
            <tr>
              <th>{t("planche.reseaux.repere")}</th>
              <th>{t("planche.reseaux.genre")}</th>
              <th>{t("planche.reseaux.circuit")}</th>
              <th className="n">{t("planche.reseaux.hauteur")}</th>
            </tr>
          </thead>
          <tbody>
            {p.appareils.map((a) => (
              <tr key={a.id} data-planche-reseaux-appareil={a.id}>
                <td>{a.repere}</td>
                <td>{t(`planche.reseaux.genre.${a.genre}` as CleMessage)}</td>
                <td>{nomCircuit(a.circuit) || nonSaisi}</td>
                <td className="n">{a.hauteur === null ? nonEvaluee : `${texteMetres(a.hauteur, p.separateur)} m`}</td>
              </tr>
            ))}
            {p.appareils.length === 0 && (
              <tr>
                <td colSpan={4} className="planche-reseaux-vide">{t("planche.reseaux.aucun-appareil")}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {p.onglet === "nomenclature" && <p className="planche-reseaux-vide" data-planche-reseaux-nomenclature>{t("planche.reseaux.nomenclature-vide")}</p>}
    </div>
  );
}

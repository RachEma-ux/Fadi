/**
 * Panneau « Réseaux électriques » (famille F21, lots 0 et 1 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot0b-panneau.png`, `f21-lot1a-poser-appareil.png` et `f21-lot1b-trame-luminaires.png`, point 42 validé par Roch le
 * 29.11.2026 ; lot 2 : `f21-lot2a-tracer-cable.png` et `f21-lot2b-cables-circuit.png`, validation n° 102). Ouvert par
 * « Nomenclature électrique » (Ctrl+Maj+Espace, Maj+B, Maj+O), par l'outil « Poser un appareil électrique » (Maj+B, Maj+E),
 * par « Trame de luminaires » (Maj+B, Maj+G) et par l'outil « Tracer les câbles » (Maj+B, Maj+J). Onglets Circuits, Appareils, Nomenclature.
 * Le panneau ne calcule rien : lignes, places et aperçus viennent du paquet `sandbox-planche-model` ; une valeur absente
 * s'affiche « non évaluée ».
 */
import { useEffect, useState, type ReactNode } from "react";
import { reperesRegroupes, type AppareilElectrique, type LigneCircuit, type LigneNomenclatureAppareils, type LigneNomenclatureCables } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { texteMetres } from "./panneau-bibliotheque";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

export type OngletReseaux = "circuits" | "appareils" | "nomenclature";
export interface SaisieCircuit {
  readonly nom: string;
  readonly tableau: string;
  readonly cable: string;
}

/** Appareil proposé à la pose : un genre seul (symbole conventionnel) ou un élément de la bibliothèque. */
export interface ChoixAppareil {
  readonly cle: string;
  readonly libelle: string;
  /** « bibliothèque, v1, source citée » ; `null` pour un genre seul. */
  readonly detail: string | null;
}

/** Pose d'un appareil sur un mur (outil actif) : ce que la vue a lu, en texte. */
export interface PoseAppareilVue {
  readonly mode: "appareil";
  readonly choix: string;
  readonly circuit: string;
  readonly repere: string;
  readonly repereSuivant: string;
  readonly hauteur: string | null;
  readonly sol: "fini" | "pied";
  readonly distance: string | null;
  readonly angle: "gauche" | "droite";
  readonly support: string | null;
  readonly local: string | null;
  readonly peutPoser: boolean;
}

/** Trame de luminaires dans un local : saisie en texte, aperçu résumé. */
export interface TrameVue {
  readonly mode: "trame";
  readonly choix: string;
  readonly circuit: string;
  readonly local: string | null;
  readonly nx: string;
  readonly ny: string;
  readonly entraxe: string;
  readonly calage: "centree" | "bord";
  readonly recul: string;
  readonly retombee: string;
  readonly reperes: string | null;
  readonly note: string | null;
  readonly peutPoser: boolean;
}

/** Câble en cours de tracé (outil Tracer les câbles) : ce que l'outil a lu, en texte. */
export interface CableVue {
  readonly mode: "cable";
  readonly circuit: string;
  readonly depart: string | null;
  readonly arrivee: string | null;
  readonly passage: string;
  readonly chemin: string | null;
  readonly manuel: boolean;
  readonly trace: string | null;
  readonly reserve: string;
  readonly total: string | null;
  readonly plafond: string | null;
  /** Câble rouvert par « Modifier le chemin ». */
  readonly edition: boolean;
  readonly peutPoser: boolean;
}

/** Calepinage de panneaux solaires (outil Panneaux solaires, F21 lot 4) : champs de l'outil et résultat, en texte. */
export interface SolaireVue {
  readonly mode: "solaire";
  /** Pan cliqué (« Toiture t1, pan 2, pente 30° ») ; `null` tant qu'aucun pan n'est choisi. */
  readonly pan: string | null;
  readonly plate: boolean;
  readonly largeur: string;
  readonly longueur: string;
  readonly orientation: "portrait" | "paysage";
  readonly marge: string;
  readonly joint: string;
  readonly recul: string;
  readonly fixations: string;
  readonly inclinaison: string;
  /** Toiture plate : Emplacement lu (latitude, nord) ; `null` = non saisi. */
  readonly emplacement: string | null;
  readonly soleil: string | null;
  readonly entraxe: string | null;
  readonly resultat: { readonly panneaux: string; readonly surface: string; readonly fixations: string; readonly rangees: string | null } | null;
  readonly peutPoser: boolean;
}

/** Câble posé, pour la liste par circuit (onglet Circuits). */
export interface LigneCable {
  readonly id: string;
  readonly circuit: string;
  readonly nom: string;
  readonly trace: number;
  readonly reserve: number | null;
  readonly total: number;
  readonly signale: boolean;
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
  /** (Lot 1) Pose en cours (outil Poser un appareil, ou trame), sinon la liste des appareils. */
  readonly pose?: PoseAppareilVue | TrameVue | CableVue | SolaireVue | null;
  /** (Lot 2) Câbles posés, et le câble choisi dans la liste. */
  readonly cables?: readonly LigneCable[];
  readonly cableChoisi?: string | null;
  readonly onChoisirCable?: (id: string) => void;
  readonly onModifierCable?: (id: string) => void;
  /** (Lot 3) Nomenclature : appareils par local, câbles par circuit ; export du fichier CSV. */
  readonly nomenclature?: { readonly appareils: readonly LigneNomenclatureAppareils[]; readonly cables: readonly LigneNomenclatureCables[] };
  readonly onExporterNomenclature?: () => void;
  readonly onSupprimerCable?: (id: string) => void;
  readonly choixAppareils?: readonly ChoixAppareil[];
  readonly circuits?: readonly { readonly id: string; readonly nom: string }[];
  /** Repères des appareils dont le support a disparu (signalés). */
  readonly sansSupport?: readonly string[];
  readonly onPose?: (champ: string, valeur: string) => void;
  readonly onPoser?: () => void;
  readonly onAnnulerPose?: () => void;
  /** Appareil choisi dans la liste : changer son repère ou son circuit, ou le retirer (un pas chacun). */
  readonly appareilChoisi?: string | null;
  readonly onChoisirAppareil?: (id: string) => void;
  readonly onModifierAppareil?: (id: string, v: { readonly repere: string; readonly circuit: string | null }) => boolean;
  readonly onRetirerAppareil?: (id: string) => void;
}

/** Champ texte validé à Entrée ou à la sortie ; reprend la valeur lue dans la vue quand elle change. */
function ChampValide(p: { readonly valeur: string; readonly champ: string; readonly onValider: (v: string) => void; readonly desactive?: boolean; readonly large?: boolean }) {
  const [brouillon, setBrouillon] = useState(p.valeur);
  useEffect(() => setBrouillon(p.valeur), [p.valeur]);
  return (
    <input
      className={p.large ? "large" : ""}
      value={brouillon}
      disabled={p.desactive}
      inputMode="decimal"
      onChange={(e) => setBrouillon(e.target.value)}
      onBlur={() => brouillon !== p.valeur && p.onValider(brouillon)}
      onKeyDown={(e) => {
        arreter(e);
        if (e.key === "Enter") p.onValider(brouillon);
        if (e.key === "Escape") setBrouillon(p.valeur);
      }}
      data-planche-reseaux-pose-champ={p.champ}
    />
  );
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
  // Appareil choisi : changer son repère ou son circuit (édition dans la ligne), ou le retirer après confirmation.
  const [editionAppareil, setEditionAppareil] = useState<{ readonly id: string; readonly repere: string; readonly circuit: string } | null>(null);
  const [retrait, setRetrait] = useState<string | null>(null);
  const appareilChoisi = p.appareils.find((a) => a.id === p.appareilChoisi) ?? null;
  const validerAppareil = () => {
    if (editionAppareil && p.onModifierAppareil?.(editionAppareil.id, { repere: editionAppareil.repere, circuit: editionAppareil.circuit || null })) setEditionAppareil(null);
  };
  const champAppareil = editionAppareil && (
    <input
      value={editionAppareil.repere}
      maxLength={60}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        arreter(e);
        if (e.key === "Enter") validerAppareil();
        if (e.key === "Escape") setEditionAppareil(null);
      }}
      onChange={(e) => setEditionAppareil({ ...editionAppareil, repere: e.target.value })}
      aria-label={t("planche.reseaux.repere")}
      data-planche-reseaux-appareil-champ="repere"
    />
  );
  const circuitAppareil = editionAppareil && (
    <select
      value={editionAppareil.circuit}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={arreter}
      onChange={(e) => setEditionAppareil({ ...editionAppareil, circuit: e.target.value })}
      aria-label={t("planche.reseaux.circuit")}
      data-planche-reseaux-appareil-champ="circuit"
    >
      <option value="">{nonSaisi}</option>
      {(p.circuits ?? []).map((c) => (
        <option key={c.id} value={c.id} translate="no">
          {c.nom}
        </option>
      ))}
    </select>
  );
  if (p.pose?.mode === "solaire") return <FormulaireSolaire {...p} pose={p.pose} />;
  const pose = p.pose;
  return (
    <div className="planche-controle planche-reseaux" data-planche-reseaux={p.onglet}>
      <div className="planche-reseaux-onglets" role="tablist">
        {ONGLETS.map((o) => (
          <button key={o} type="button" role="tab" aria-selected={p.onglet === o} className={p.onglet === o ? "actif" : ""} onClick={() => p.onOnglet(o)} data-planche-reseaux-onglet={o}>
            {t(`planche.reseaux.onglet.${o}` as CleMessage)}
          </button>
        ))}
      </div>
      {p.onglet === "circuits" && p.pose?.mode === "cable" && <FormulaireCable {...p} pose={p.pose} />}
      {p.onglet === "circuits" && p.pose?.mode !== "cable" && (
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
                    <IconeSandbox nom="menuRenommer" /> <span>{t("planche.reseaux.renommer")}</span>
                  </button>
                  <button type="button" disabled={!p.choisi} onClick={() => p.choisi && p.onSupprimer(p.choisi)} data-planche-reseaux-supprimer>
                    <IconeSandbox nom="menuSupprimer" /> <span>{t("planche.reseaux.supprimer")}</span>
                  </button>
                </>
              )}
            </div>
          )}
          <ListeCables {...p} />
          <div className="planche-reseaux-encart">
            {t("planche.reseaux.balise.avant")}
            <b>{t("planche.reseaux.balise.nom")}</b>
            {t("planche.reseaux.balise.apres")}
          </div>
          <p className="inspecteur-aide">{t("planche.reseaux.symboles")}</p>
        </>
      )}
      {p.onglet === "appareils" && pose && pose.mode !== "cable" && <FormulairePose {...p} pose={pose} />}
      {p.onglet === "appareils" && (!p.pose || p.pose.mode === "cable") && (
        <>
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
              <tr key={a.id} className={p.appareilChoisi === a.id ? "sel" : ""} onClick={() => { setRetrait(null); p.onChoisirAppareil?.(a.id); }} data-planche-reseaux-appareil={a.id}>
                <td>{editionAppareil?.id === a.id ? champAppareil : a.repere}</td>
                <td>{t(`planche.reseaux.genre.${a.genre}` as CleMessage)}</td>
                <td>{editionAppareil?.id === a.id ? circuitAppareil : nomCircuit(a.circuit) || nonSaisi}</td>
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
          {p.erreur && <p className="planche-message" role="alert" data-planche-reseaux-erreur>{p.erreur}</p>}
          {!p.lecture && p.appareils.length > 0 && (
            <div className="planche-reseaux-boutons" data-planche-reseaux-actions-appareil>
              {editionAppareil ? (
                <>
                  <button type="button" className="primaire" onClick={validerAppareil} data-planche-reseaux-appareil-valider>
                    {t("planche.reseaux.valider")}
                  </button>
                  <button type="button" onClick={() => setEditionAppareil(null)} data-planche-reseaux-appareil-annuler>
                    {t("planche.reseaux.annuler")}
                  </button>
                </>
              ) : retrait && retrait === appareilChoisi?.id ? (
                <>
                  <p className="inspecteur-aide" role="status" data-planche-reseaux-retrait-question>
                    {t("planche.reseaux.appareil.confirmer-texte", { repere: appareilChoisi.repere })}
                  </p>
                  <button type="button" className="primaire" onClick={() => { setRetrait(null); p.onRetirerAppareil?.(appareilChoisi.id); }} data-planche-reseaux-appareil-confirmer>
                    <IconeSandbox nom="menuSupprimer" /> <span>{t("planche.reseaux.appareil.confirmer")}</span>
                  </button>
                  <button type="button" onClick={() => setRetrait(null)} data-planche-reseaux-appareil-garder>
                    {t("planche.reseaux.annuler")}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!appareilChoisi}
                    onClick={() => appareilChoisi && setEditionAppareil({ id: appareilChoisi.id, repere: appareilChoisi.repere, circuit: appareilChoisi.circuit ?? "" })}
                    data-planche-reseaux-appareil-modifier
                  >
                    <IconeSandbox nom="menuRenommer" /> <span>{t("planche.reseaux.appareil.modifier")}</span>
                  </button>
                  <button type="button" disabled={!appareilChoisi} onClick={() => appareilChoisi && setRetrait(appareilChoisi.id)} data-planche-reseaux-appareil-retirer>
                    <IconeSandbox nom="menuSupprimer" /> <span>{t("planche.reseaux.appareil.retirer")}</span>
                  </button>
                </>
              )}
            </div>
          )}
          {(p.sansSupport ?? []).length > 0 && (
            <p className="planche-message" role="alert" data-planche-reseaux-sans-support>
              {t("planche.reseaux.sans-support", { reperes: (p.sansSupport ?? []).join(", ") })}
            </p>
          )}
        </>
      )}
      {p.onglet === "nomenclature" && <Nomenclature {...p} />}
    </div>
  );
}

/** Formulaire de pose (maquettes f21-lot1a et f21-lot1b) : les valeurs lues dans la vue se corrigent ici. */
function FormulairePose(p: PropsPanneauReseaux & { readonly pose: PoseAppareilVue | TrameVue }) {
  const x = p.pose;
  const champ = (c: string) => (v: string) => p.onPose?.(c, v);
  const choixCourant = (p.choixAppareils ?? []).find((c) => c.cle === x.choix);
  const selectAppareil = (
    <select value={x.choix} disabled={p.lecture} onChange={(e) => champ("choix")(e.target.value)} onKeyDown={arreter} data-planche-reseaux-pose-champ="choix">
      {(p.choixAppareils ?? []).map((c) => (
        <option key={c.cle} value={c.cle}>
          {c.libelle}
        </option>
      ))}
    </select>
  );
  const selectCircuit = (
    <select value={x.circuit} disabled={p.lecture} onChange={(e) => champ("circuit")(e.target.value)} onKeyDown={arreter} data-planche-reseaux-pose-champ="circuit">
      <option value="">{t("planche.reseaux.non-saisi")}</option>
      {(p.circuits ?? []).map((c) => (
        <option key={c.id} value={c.id} translate="no">
          {c.nom}
        </option>
      ))}
    </select>
  );
  const ligne = (libelle: string, contenu: ReactNode, attr?: string) => (
    <tr data-planche-reseaux-pose-ligne={attr}>
      <th scope="row">{libelle}</th>
      <td>{contenu}</td>
    </tr>
  );
  return (
    <div className="planche-reseaux-pose" data-planche-reseaux-pose={x.mode}>
      <table className="planche-reseaux-fiche">
        <tbody>
          {x.mode === "appareil" ? (
            <>
              {ligne(t("planche.reseaux.pose.appareil"), <>{selectAppareil} {choixCourant?.detail && <span className="planche-reseaux-detail">{choixCourant.detail}</span>}</>)}
              {ligne(t("planche.reseaux.circuit"), selectCircuit)}
              {ligne(
                t("planche.reseaux.repere"),
                <>
                  <ChampValide valeur={x.repere} champ="repere" onValider={champ("repere")} desactive={p.lecture} /> <span className="planche-reseaux-detail">{t("planche.reseaux.pose.suivant", { repere: x.repereSuivant })}</span>
                </>,
              )}
              {ligne(
                t("planche.reseaux.hauteur"),
                x.hauteur === null ? (
                  <span className="planche-reseaux-detail">{t("planche.reseaux.pose.viser")}</span>
                ) : (
                  <>
                    <ChampValide valeur={x.hauteur} champ="hauteur" onValider={champ("hauteur")} desactive={p.lecture} /> {t(x.sol === "fini" ? "planche.reseaux.pose.depuis-fini" : "planche.reseaux.pose.depuis-pied")}
                  </>
                ),
                "hauteur",
              )}
              {ligne(
                t("planche.reseaux.pose.distance"),
                x.distance === null ? (
                  <span className="planche-reseaux-detail">{t("planche.reseaux.pose.viser")}</span>
                ) : (
                  <>
                    <ChampValide valeur={x.distance} champ="distance" onValider={champ("distance")} desactive={p.lecture} />{" "}
                    <button type="button" className="planche-reseaux-angle" onClick={() => champ("angle")(x.angle === "gauche" ? "droite" : "gauche")} data-planche-reseaux-angle={x.angle}>
                      {t(x.angle === "gauche" ? "planche.reseaux.pose.angle-gauche" : "planche.reseaux.pose.angle-droit")}
                    </button>
                  </>
                ),
                "distance",
              )}
              {ligne(t("planche.reseaux.pose.support"), x.support ?? t("planche.reseaux.pose.viser"), "support")}
              {ligne(t("planche.reseaux.pose.local"), x.local ?? t("planche.reseaux.non-evaluee"), "local")}
            </>
          ) : (
            <>
              {ligne(t("planche.reseaux.pose.luminaire"), selectAppareil)}
              {ligne(t("planche.reseaux.circuit"), selectCircuit)}
              {ligne(t("planche.reseaux.pose.local"), x.local ?? t("planche.reseaux.trame.cliquer"), "local")}
              {ligne(
                t("planche.reseaux.trame.trame"),
                <>
                  <ChampValide valeur={x.nx} champ="nx" onValider={champ("nx")} desactive={p.lecture} /> × <ChampValide valeur={x.ny} champ="ny" onValider={champ("ny")} desactive={p.lecture} /> {t("planche.reseaux.trame.ou-entraxe")} <ChampValide valeur={x.entraxe} champ="entraxe" onValider={champ("entraxe")} desactive={p.lecture} /> m
                </>,
              )}
              {ligne(
                t("planche.reseaux.trame.calage"),
                <>
                  <button type="button" className={`planche-reseaux-angle${x.calage === "centree" ? " actif" : ""}`} onClick={() => champ("calage")("centree")} data-planche-reseaux-calage="centree">
                    {t("planche.reseaux.trame.centree")}
                  </button>{" "}
                  <button type="button" className={`planche-reseaux-angle${x.calage === "bord" ? " actif" : ""}`} onClick={() => champ("calage")("bord")} data-planche-reseaux-calage="bord">
                    {t("planche.reseaux.trame.bord")}
                  </button>
                  {x.calage === "bord" && (
                    <>
                      {" "}
                      {t("planche.reseaux.trame.recul")} <ChampValide valeur={x.recul} champ="recul" onValider={champ("recul")} desactive={p.lecture} /> m
                    </>
                  )}
                </>,
              )}
              {ligne(
                t("planche.reseaux.hauteur"),
                <>
                  {t("planche.reseaux.trame.sous-plafond")} <ChampValide valeur={x.retombee} champ="retombee" onValider={champ("retombee")} desactive={p.lecture} /> {t("planche.reseaux.trame.retombee")}
                </>,
              )}
              {ligne(t("planche.reseaux.trame.reperes"), x.reperes ?? t("planche.reseaux.non-evaluee"), "reperes")}
            </>
          )}
        </tbody>
      </table>
      {x.mode === "trame" && x.note && <p className="inspecteur-aide" data-planche-reseaux-trame-note>{x.note}</p>}
      {p.erreur && <p className="planche-message" role="alert" data-planche-reseaux-erreur>{p.erreur}</p>}
      {!p.lecture && (
        <div className="planche-reseaux-boutons">
          <button type="button" className="primaire" disabled={!x.peutPoser} onClick={p.onPoser} data-planche-reseaux-poser>
            {t("planche.reseaux.pose.poser")}
          </button>
          <button type="button" onClick={p.onAnnulerPose} data-planche-reseaux-pose-annuler>
            {t("planche.reseaux.annuler")}
          </button>
        </div>
      )}
      <div className="planche-reseaux-encart">
        {x.mode === "appareil" ? (
          <>
            {t("planche.reseaux.pose.encart.avant")}
            <b>{t("planche.reseaux.pose.encart.fini")}</b>
            {t("planche.reseaux.pose.encart.apres")}
          </>
        ) : (
          t("planche.reseaux.trame.encart")
        )}
      </div>
      {x.mode === "appareil" && <p className="inspecteur-aide">{t("planche.reseaux.pose.aide")}</p>}
    </div>
  );
}

/** Câbles posés, par circuit (maquette f21-lot2b) : tracé, réserve, total ; Modifier le chemin, Supprimer. */
function ListeCables(p: PropsPanneauReseaux) {
  const cables = p.cables ?? [];
  if (!cables.length) return null;
  const m = (x: number) => `${texteMetres(x, p.separateur)} m`;
  const signales = cables.filter((c) => c.signale);
  return (
    <div className="planche-reseaux-cables" data-planche-reseaux-cables>
      {p.lignes
        .filter((l) => cables.some((c) => c.circuit === l.circuit.id))
        .map((l) => {
          const siens = cables.filter((c) => c.circuit === l.circuit.id);
          return (
            <div key={l.circuit.id} data-planche-reseaux-cables-circuit={l.circuit.id}>
              <p className="planche-reseaux-cables-titre">
                <b translate="no">{l.circuit.nom}</b> {t("planche.reseaux.cables.resume", { appareils: String(l.appareils), cables: String(siens.length), longueur: l.longueur === null ? t("planche.reseaux.non-evaluee") : m(l.longueur) })}
              </p>
              <table className="planche-reseaux-table">
                <thead>
                  <tr>
                    <th>{t("planche.reseaux.cables.cable")}</th>
                    <th className="n">{t("planche.reseaux.cables.trace")}</th>
                    <th className="n">{t("planche.reseaux.cables.reserve")}</th>
                    <th className="n">{t("planche.reseaux.cables.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {siens.map((c) => (
                    <tr key={c.id} className={p.cableChoisi === c.id ? "sel" : ""} onClick={() => p.onChoisirCable?.(c.id)} data-planche-reseaux-cable={c.id}>
                      <td translate="no">{c.nom}</td>
                      <td className="n">{m(c.trace)}</td>
                      <td className="n">{c.reserve === null ? t("planche.reseaux.non-saisi") : m(c.reserve)}</td>
                      <td className="n" data-planche-reseaux-cable-total={c.total}>{m(c.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      {!p.lecture && (
        <div className="planche-reseaux-boutons">
          <button type="button" disabled={!p.cableChoisi} onClick={() => p.cableChoisi && p.onModifierCable?.(p.cableChoisi)} data-planche-reseaux-cable-modifier>
            {t("planche.reseaux.cables.modifier")}
          </button>
          <button type="button" disabled={!p.cableChoisi} onClick={() => p.cableChoisi && p.onSupprimerCable?.(p.cableChoisi)} data-planche-reseaux-cable-supprimer>
            {t("planche.reseaux.cables.supprimer")}
          </button>
        </div>
      )}
      {signales.length > 0 && (
        <p className="planche-message" role="alert" data-planche-reseaux-cables-signales>
          {t("planche.reseaux.cables.signales", { cables: signales.map((c) => c.nom).join(", ") })}
        </p>
      )}
      <div className="planche-reseaux-encart">{t("planche.reseaux.cables.encart")}</div>
    </div>
  );
}

/** Formulaire du câble en cours (maquette f21-lot2a) : circuit, départ, arrivée, passage, chemin, longueurs. */
function FormulaireCable(p: PropsPanneauReseaux & { readonly pose: CableVue }) {
  const x = p.pose;
  const champ = (c: string) => (v: string) => p.onPose?.(c, v);
  const ligne = (libelle: string, contenu: ReactNode, attr?: string) => (
    <tr data-planche-reseaux-pose-ligne={attr}>
      <th scope="row">{libelle}</th>
      <td>{contenu}</td>
    </tr>
  );
  const nonEvaluee = t("planche.reseaux.non-evaluee");
  return (
    <div className="planche-reseaux-pose" data-planche-reseaux-pose="cable">
      <table className="planche-reseaux-fiche">
        <tbody>
          {ligne(
            t("planche.reseaux.circuit"),
            <select value={x.circuit} disabled={p.lecture} onChange={(e) => champ("circuit")(e.target.value)} onKeyDown={arreter} data-planche-reseaux-pose-champ="circuit">
              <option value="">{t("planche.reseaux.non-saisi")}</option>
              {(p.circuits ?? []).map((c) => (
                <option key={c.id} value={c.id} translate="no">
                  {c.nom}
                </option>
              ))}
            </select>,
          )}
          {ligne(t("planche.reseaux.cable.depart"), x.depart ?? t("planche.reseaux.cable.cliquer-depart"), "depart")}
          {ligne(t("planche.reseaux.cable.arrivee"), x.arrivee ?? t("planche.reseaux.cable.cliquer-arrivee"), "arrivee")}
          {ligne(
            t("planche.reseaux.cable.passage"),
            <>
              <ChampValide valeur={x.passage} champ="passage" onValider={champ("passage")} desactive={p.lecture} /> {t("planche.reseaux.cable.sous-plafond")}
            </>,
          )}
          {ligne(
            t("planche.reseaux.cable.chemin"),
            <>
              {x.chemin ?? nonEvaluee}
              {x.manuel && !p.lecture && (
                <>
                  {" "}
                  <button type="button" className="planche-reseaux-angle" onClick={() => champ("coins-calcules")("")} data-planche-reseaux-coins-calcules>
                    {t("planche.reseaux.cable.coins-calcules")}
                  </button>
                </>
              )}
            </>,
            "chemin",
          )}
          {ligne(t("planche.reseaux.cable.trace"), x.trace ?? nonEvaluee, "trace")}
          {ligne(
            t("planche.reseaux.cable.reserve"),
            <>
              <ChampValide valeur={x.reserve} champ="reserve" onValider={champ("reserve")} desactive={p.lecture} /> m <span className="planche-reseaux-detail">{t("planche.reseaux.cable.vide-non-saisie")}</span>
            </>,
          )}
          {ligne(t("planche.reseaux.cable.total"), x.total ? <b>{x.total}</b> : nonEvaluee, "total")}
        </tbody>
      </table>
      {x.plafond && <p className="inspecteur-aide" data-planche-reseaux-cable-plafond>{x.plafond}</p>}
      {p.erreur && <p className="planche-message" role="alert" data-planche-reseaux-erreur>{p.erreur}</p>}
      {!p.lecture && (
        <div className="planche-reseaux-boutons">
          <button type="button" className="primaire" disabled={!x.peutPoser} onClick={p.onPoser} data-planche-reseaux-poser>
            {t(x.edition ? "planche.reseaux.cable.enregistrer" : "planche.reseaux.pose.poser")}
          </button>
          <button type="button" onClick={p.onAnnulerPose} data-planche-reseaux-pose-annuler>
            {t("planche.reseaux.annuler")}
          </button>
        </div>
      )}
      <div className="planche-reseaux-encart">
        {t("planche.reseaux.cable.encart.avant")}
        <b>{t("planche.reseaux.cable.encart.refuse")}</b>
        {t("planche.reseaux.cable.encart.apres")}
      </div>
      <p className="inspecteur-aide">{t("planche.reseaux.cable.aide")}</p>
    </div>
  );
}

/** Panneaux solaires (maquettes f21-lot4a et f21-lot4b) : champs saisis (vides au départ), résultat calculé par l'outil. */
function FormulaireSolaire(p: PropsPanneauReseaux & { readonly pose: SolaireVue }) {
  const x = p.pose;
  const champ = (c: string) => (v: string) => p.onPose?.(c, v);
  const ligne = (libelle: string, contenu: ReactNode, attr?: string) => (
    <tr data-planche-reseaux-pose-ligne={attr}>
      <th scope="row">{libelle}</th>
      <td>{contenu}</td>
    </tr>
  );
  const nonEvaluee = t("planche.reseaux.non-evaluee");
  const metres = (c: "marge" | "joint" | "recul") => (
    <>
      <ChampValide valeur={x[c]} champ={c} onValider={champ(c)} desactive={p.lecture} /> m
    </>
  );
  return (
    <div className="planche-controle planche-reseaux" data-planche-reseaux="solaire">
      <div className="planche-reseaux-pose" data-planche-reseaux-pose="solaire">
        <table className="planche-reseaux-fiche">
          <tbody>
            {ligne(t(x.plate ? "planche.reseaux.solaire.toiture" : "planche.reseaux.solaire.pan"), x.pan ?? t("planche.reseaux.solaire.cliquer-pan"), "pan")}
            {ligne(
              t("planche.reseaux.solaire.panneau"),
              <>
                <ChampValide valeur={x.largeur} champ="largeur" onValider={champ("largeur")} desactive={p.lecture} /> x <ChampValide valeur={x.longueur} champ="longueur" onValider={champ("longueur")} desactive={p.lecture} /> m
              </>,
            )}
            {ligne(
              t("planche.reseaux.solaire.orientation"),
              <>
                {(["portrait", "paysage"] as const).map((o) => (
                  <button key={o} type="button" className={`planche-reseaux-angle${x.orientation === o ? " actif" : ""}`} aria-pressed={x.orientation === o} disabled={p.lecture} onClick={() => champ("orientation")(o)} data-planche-reseaux-orientation={o}>
                    {t(`planche.reseaux.solaire.${o}` as CleMessage)}
                  </button>
                ))}
              </>,
            )}
            {x.plate &&
              ligne(
                t("planche.reseaux.solaire.inclinaison"),
                <>
                  <ChampValide valeur={x.inclinaison} champ="inclinaison" onValider={champ("inclinaison")} desactive={p.lecture} /> {t("planche.reseaux.solaire.degres")}
                </>,
              )}
            {ligne(t("planche.reseaux.solaire.marge"), metres("marge"))}
            {ligne(t("planche.reseaux.solaire.joint"), metres("joint"))}
            {ligne(t("planche.reseaux.solaire.recul"), metres("recul"))}
            {ligne(t("planche.reseaux.solaire.fixations-par"), <ChampValide valeur={x.fixations} champ="fixations" onValider={champ("fixations")} desactive={p.lecture} />)}
            {x.plate && ligne(t("planche.reseaux.solaire.emplacement"), x.emplacement ?? t("planche.reseaux.solaire.emplacement-absent"), "emplacement")}
            {x.plate && ligne(t("planche.reseaux.solaire.soleil"), x.soleil ?? nonEvaluee, "soleil")}
            {x.plate && ligne(t("planche.reseaux.solaire.entraxe"), x.entraxe ? <b>{x.entraxe}</b> : nonEvaluee, "entraxe")}
          </tbody>
        </table>
        <p className="planche-reseaux-cables-titre">{t("planche.reseaux.solaire.resultat")}</p>
        <table className="planche-reseaux-fiche">
          <tbody>
            {x.resultat?.rangees && ligne(t("planche.reseaux.solaire.rangees"), x.resultat.rangees, "rangees")}
            {ligne(t("planche.reseaux.solaire.panneaux"), x.resultat ? <b>{x.resultat.panneaux}</b> : nonEvaluee, "panneaux")}
            {ligne(t("planche.reseaux.solaire.surface"), x.resultat?.surface ?? nonEvaluee, "surface")}
            {ligne(t("planche.reseaux.solaire.fixations"), x.resultat?.fixations ?? nonEvaluee, "fixations")}
          </tbody>
        </table>
        {p.erreur && <p className="planche-message" role="alert" data-planche-reseaux-erreur>{p.erreur}</p>}
        {!p.lecture && (
          <div className="planche-reseaux-boutons">
            <button type="button" className="primaire" disabled={!x.peutPoser} onClick={p.onPoser} data-planche-reseaux-poser>
              {t("planche.reseaux.pose.poser")}
            </button>
            <button type="button" onClick={p.onAnnulerPose} data-planche-reseaux-pose-annuler>
              {t("planche.reseaux.annuler")}
            </button>
          </div>
        )}
        <div className="planche-reseaux-encart">{t(x.plate ? "planche.reseaux.solaire.encart-plate" : "planche.reseaux.solaire.encart")}</div>
      </div>
    </div>
  );
}

/** Onglet Nomenclature (maquette f21-lot3a) : comptage de ce qui est posé, export CSV. */
function Nomenclature(p: PropsPanneauReseaux) {
  const n = p.nomenclature ?? { appareils: [], cables: [] };
  if (!n.appareils.length && !n.cables.length) return <p className="planche-reseaux-vide" data-planche-reseaux-nomenclature>{t("planche.reseaux.nomenclature-vide")}</p>;
  const total = n.appareils.reduce((s, l) => s + l.nombre, 0);
  return (
    <div data-planche-reseaux-nomenclature>
      <p className="planche-reseaux-cables-titre"><b>{t("planche.reseaux.nomenclature.appareils")}</b></p>
      <table className="planche-reseaux-table">
        <thead>
          <tr>
            <th>{t("planche.reseaux.pose.local")}</th>
            <th>{t("planche.reseaux.genre")}</th>
            <th>{t("planche.reseaux.trame.reperes")}</th>
            <th className="n">{t("planche.reseaux.nomenclature.nombre")}</th>
          </tr>
        </thead>
        <tbody>
          {n.appareils.map((l) => (
            <tr key={`${l.local ?? ""}|${l.element?.id ?? l.genre}|${l.reperes[0] ?? ""}`} data-planche-reseaux-nomenclature-appareil={l.local ?? "hors-local"}>
              <td>{l.nomLocal ?? <i>{t("planche.reseaux.nomenclature.hors-local")}</i>}</td>
              <td>
                {l.element ? l.element.nom : t(`planche.reseaux.genre.${l.genre}` as CleMessage)}
                {l.element && <span className="planche-reseaux-detail"> {t("planche.reseaux.nomenclature.bibliotheque", { version: String(l.element.version) })}</span>}
              </td>
              <td>{reperesRegroupes(l.reperes, t("planche.reseaux.nomenclature.jusqua"))}</td>
              <td className="n">{l.nombre}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={3}>
              <b>{t("planche.reseaux.nomenclature.total")}</b>
            </td>
            <td className="n" data-planche-reseaux-nomenclature-total={total}>
              <b>{total}</b>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="planche-reseaux-cables-titre"><b>{t("planche.reseaux.nomenclature.cables")}</b></p>
      <table className="planche-reseaux-table">
        <thead>
          <tr>
            <th>{t("planche.reseaux.circuit")}</th>
            <th>{t("planche.reseaux.cable")}</th>
            <th className="n">{t("planche.reseaux.nomenclature.nombre-cables")}</th>
            <th className="n">{t("planche.reseaux.longueur")}</th>
          </tr>
        </thead>
        <tbody>
          {n.cables.map((l) => (
            <tr key={l.circuit} data-planche-reseaux-nomenclature-circuit={l.circuit}>
              <td translate="no">{l.nom}</td>
              <td>{l.cable ?? t("planche.reseaux.non-saisi")}</td>
              <td className="n">{l.nombre}</td>
              <td className="n">{l.longueur === null ? t("planche.reseaux.non-evaluee") : `${texteMetres(l.longueur, p.separateur)} m`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="planche-reseaux-boutons">
        <button type="button" className="primaire" onClick={p.onExporterNomenclature} data-planche-reseaux-exporter-csv>
          {t("planche.reseaux.nomenclature.exporter")}
        </button>
      </div>
      <div className="planche-reseaux-encart">{t("planche.reseaux.nomenclature.encart")}</div>
    </div>
  );
}

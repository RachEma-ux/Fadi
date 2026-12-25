/**
 * Panneau « Scène de présentation » (cas 4, lot C2, volet P, étape 2 ; maquette `c2-p2-scene-presentation.png`, point 58
 * validé le 29.11.2026) : contenu de la scène (maquette, plan de vol accepté, étiquettes des locaux, textures), les deux
 * versions (complète, allégée) avec triangles et taille, l'interrupteur « Compresser la géométrie », puis Préparer la
 * scène et Télécharger (.glb). Les valeurs viennent de la préparation ; rien n'est écrit dans la Planche.
 */
import type { RapportScene } from "@parcours/sandbox-planche-model";
import type { ReactNode } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_SCENE_PRESENTATION, type CommandeScenePresentation, type Disponibilite, type IdCommandeScenePresentation } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { NOMBRES } from "../../../lib/i18n";
import { AvanceeLumiere } from "./lumiere-pieces";

type PictogrammeCommande = CommandeScenePresentation["picto"];

const commande = (id: IdCommandeScenePresentation) => COMMANDES_SCENE_PRESENTATION.find((c) => c.id === id)!;

/** Taille lisible d'un fichier : « 1,4 Mo », « 820 ko ». */
export function tailleLisible(octets: number): string {
  if (octets >= 1e6) return `${(octets / 1e6).toLocaleString(NOMBRES, { maximumFractionDigits: 1 })} ${t("planche.presentation.unite.mo")}`;
  return `${Math.max(1, Math.round(octets / 1e3)).toLocaleString(NOMBRES)} ${t("planche.presentation.unite.ko")}`;
}

function Ligne({ titre, valeur, detail, attr, octets }: { titre: string; valeur: string; detail: string; attr: string; octets?: number }) {
  return (
    <div className="planche-scene-p-ligne" data-planche-scene-ligne={attr} data-planche-scene-octets={octets}>
      <div className="planche-scene-p-tete">
        <b>{titre}</b>
        <span className="planche-scene-p-valeur" data-planche-scene-valeur={attr}>
          {valeur}
        </span>
      </div>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function Bouton({ id, executer, disponibilite, principal }: { id: IdCommandeScenePresentation; executer: (id: IdCommandeScenePresentation) => void; disponibilite: (id: IdCommandeScenePresentation) => Disponibilite; principal?: boolean }) {
  const c = commande(id);
  const d = disponibilite(id);
  return (
    <button
      type="button"
      className={principal ? "est-principal" : undefined}
      disabled={!d.disponible}
      title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`}
      aria-label={t(c.libelle)}
      onClick={() => executer(id)}
      data-planche-commande={id}
    >
      <Pictogramme picto={c.picto} /> {t(c.libelle)}
      {principal && <kbd>{afficherRaccourci(c.raccourci.split(",").slice(1).join(",").trim())}</kbd>}
    </button>
  );
}

export function PanneauScenePresentation({
  rapport,
  tailles,
  budget,
  ecart,
  compresser,
  onCompresser,
  lumiere,
  avancee,
  onAnnulerLumiere,
  issueLumiere,
  calcul,
  erreur,
  executer,
  disponibilite,
  children,
  lecture,
}: {
  rapport: RapportScene | null;
  /** Taille du .glb de chaque version, compressée ou non selon l'interrupteur. */
  tailles: { readonly complete: number; readonly allegee: number } | null;
  budget: number;
  /** Écart admis (m). */
  ecart: number;
  compresser: boolean;
  onCompresser: (v: boolean) => void;
  /** Case « Calculer la lumière des pièces ». */
  lumiere?: ReactNode;
  /** Part faite du calcul de la lumière ; `null` hors calcul. */
  avancee: number | null;
  onAnnulerLumiere: () => void;
  /** Issue du dernier calcul de la lumière, dite sous la note ; `null` = non demandée. */
  issueLumiere: string | null;
  calcul: boolean;
  erreur: string | null;
  executer: (id: IdCommandeScenePresentation) => void;
  disponibilite: (id: IdCommandeScenePresentation) => Disponibilite;
  /** Étape 4 : sections Ambiance et Son par plan. */
  children?: ReactNode;
  /** Étape 4 (maquette p4) : bouton « Lire la présentation » du panneau. */
  lecture?: { readonly picto: PictogrammeCommande; readonly libelle: string; readonly motif: string | null; readonly onLire: () => void };
}) {
  const tiret = "—";
  const nombre = (n: number) => n.toLocaleString(NOMBRES);
  const version = (triangles: number | undefined, taille: number | undefined) =>
    triangles === undefined ? tiret : t("planche.presentation.version.valeur", { triangles: nombre(triangles), taille: taille === undefined ? tiret : tailleLisible(taille) });
  const r = rapport;
  return (
    <div className="planche-controle planche-scene-presentation" data-planche-scene-presentation={calcul ? "calcul" : r ? "prete" : "attente"}>
      <p className="inspecteur-aide">{t("planche.presentation.aide")}</p>
      <h3 className="planche-scene-p-section">{t("planche.presentation.contenu")}</h3>
      <Ligne attr="maquette" titre={t("planche.presentation.maquette")} valeur={r ? (r.objets === 1 ? t("planche.presentation.maquette.valeur.un") : t("planche.presentation.maquette.valeur", { n: nombre(r.objets) })) : tiret} detail={t("planche.presentation.maquette.detail", { omis: r ? nombre(r.omis) : tiret }) + (r && r.versoOmis > 0 ? ` ${t("planche.presentation.maquette.verso", { n: nombre(r.versoOmis) })}` : "") + (r && r.nonMesurables > 0 ? ` ${t("planche.echange.non-mesurables", { n: nombre(r.nonMesurables) })}` : "") + (r && r.doublesLaissees > 0 ? ` ${t("planche.presentation.maquette.doubles", { n: nombre(r.doublesLaissees) })}` : "")} />
      <Ligne
        attr="plan"
        titre={t("planche.presentation.plan")}
        valeur={r ? (r.cameras > 0 ? (r.cameras === 1 ? t("planche.presentation.plan.valeur.un") : t("planche.presentation.plan.valeur", { n: nombre(r.cameras) })) : t("planche.presentation.plan.aucun")) : tiret}
        detail={t(r && r.cameras === 0 ? "planche.presentation.plan.detail.aucun" : "planche.presentation.plan.detail")}
      />
      <Ligne attr="etiquettes" titre={t("planche.presentation.etiquettes")} valeur={r ? nombre(r.etiquettes) : tiret} detail={t("planche.presentation.etiquettes.detail")} />
      <Ligne attr="textures" titre={t("planche.presentation.textures")} valeur={r ? (r.textures > 0 ? nombre(r.textures) : t("planche.presentation.textures.valeur")) : tiret} detail={t(r && r.texturesAbsentes > 0 ? "planche.presentation.textures.absentes" : "planche.presentation.textures.detail", { n: nombre(r?.texturesAbsentes ?? 0) })} />
      <h3 className="planche-scene-p-section">{t("planche.presentation.versions")}</h3>
      <Ligne attr="complete" titre={t("planche.presentation.complete")} valeur={version(r?.trianglesComplete, tailles?.complete)} detail="" octets={tailles?.complete} />
      <Ligne
        attr="allegee"
        titre={t("planche.presentation.allegee")}
        valeur={version(r?.trianglesAllegee, tailles?.allegee)}
        octets={tailles?.allegee}
        detail={t("planche.presentation.allegee.detail", { budget: nombre(budget), ecart: (ecart * 100).toLocaleString(NOMBRES) })}
      />
      {r && r.maillagesGardes > 0 && (
        <p className="inspecteur-aide planche-scene-p-avertissement" role="status" data-planche-scene-gardes>
          {t("planche.presentation.allegee.gardes", { n: nombre(r.maillagesGardes) })}
        </p>
      )}
      {r && r.maillagesGardes === 0 && !r.budgetAtteint && (
        <p className="inspecteur-aide planche-scene-p-avertissement" role="status" data-planche-scene-budget>
          {t("planche.presentation.allegee.budget")}
        </p>
      )}
      <button type="button" role="switch" aria-checked={compresser} className="planche-scene-p-interrupteur" onClick={() => onCompresser(!compresser)} data-planche-scene-compresser={compresser ? "oui" : "non"}>
        <span className="planche-outils-interrupteur" aria-hidden="true" data-actif={compresser ? "" : undefined} />
        <span className="planche-scene-p-tete">
          <b>{t("planche.presentation.compresser")}</b>
        </span>
        <small>{t("planche.presentation.compresser.detail")}</small>
      </button>
      {lumiere}
      {children}
      <p className="inspecteur-aide" role="status" data-planche-scene-note>
        {erreur ?? t(calcul ? "planche.presentation.calcul" : r ? "planche.presentation.note" : "planche.presentation.note.attente")}
      </p>
      {issueLumiere && !calcul && (
        <p className="inspecteur-aide" role="status" data-planche-lumiere-issue>
          {issueLumiere}
        </p>
      )}
      <AvanceeLumiere avancee={calcul ? avancee : null} onAnnuler={onAnnulerLumiere} />
      <div className="planche-debit-barre planche-scene-p-barre" role="toolbar" aria-label={t("panneau.scene-presentation")}>
        {lecture && (
          <button type="button" disabled={lecture.motif !== null} title={lecture.motif ?? lecture.libelle} onClick={lecture.onLire} data-planche-commande="lire-presentation">
            <Pictogramme picto={lecture.picto} /> {lecture.libelle}
          </button>
        )}
        <Bouton id="scene-presentation" executer={executer} disponibilite={disponibilite} principal />
        <Bouton id="telecharger-scene" executer={executer} disponibilite={disponibilite} />
      </div>
    </div>
  );
}

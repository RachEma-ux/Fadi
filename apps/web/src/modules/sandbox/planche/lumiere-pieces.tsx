/**
 * Lumière des pièces de la présentation (X-357), côté interface : la case cochée d'office, la progression avec Annuler, et
 * l'issue du calcul dite en clair. Le calcul lui-même est dans `lumiere-client.ts`.
 */
import { type EclairageCalcul, type ScenePresentation } from "@parcours/sandbox-planche-model";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { eclairerScene, type OptionsLumiere } from "./lumiere-client";

export type VersionsScene = Pick<ScenePresentation, "complete" | "allegee">;
export type IssueLumiere = "faite" | "nuit" | "annulee" | "trop-grande" | "echec";

/** `issue` à `null` : lumière non demandée. */
export interface SceneEclairee {
  readonly versions: VersionsScene;
  readonly issue: IssueLumiere | null;
}

type Eclairer = (s: ScenePresentation, e: EclairageCalcul, o: OptionsLumiere) => Promise<VersionsScene>;

/** Éclaire une scène ; en cas d'échec ou d'annulation, rend la scène telle quelle et dit pourquoi. */
export async function eclairerOuGarder(scene: ScenePresentation, eclairage: EclairageCalcul | null, o: OptionsLumiere = {}, eclairer: Eclairer = eclairerScene): Promise<SceneEclairee> {
  if (!eclairage) return { versions: scene, issue: "nuit" };
  try {
    return { versions: await eclairer(scene, eclairage, o), issue: "faite" };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return { versions: scene, issue: o.signal?.aborted ? "annulee" : message.includes("trop-grande") ? "trop-grande" : "echec" };
  }
}

/** Qui demande : préparer la scène et publier ont chacun leur calcul, leur progression et leur Annuler. */
export type DemandeurLumiere = "scene" | "publication";
const AUCUNE = { scene: null, publication: null } as const;

export interface LumierePieces {
  readonly voulue: boolean;
  readonly regler: (v: boolean) => void;
  /** Part faite, de 0 à 1 ; `null` hors calcul. */
  readonly avancee: Readonly<Record<DemandeurLumiere, number | null>>;
  readonly annuler: (qui: DemandeurLumiere) => void;
  /** Versions déjà éclairées de cette scène, pour cet éclairage-là seulement. */
  readonly pretes: (scene: ScenePresentation | null, eclairage: EclairageCalcul | null) => VersionsScene | null;
  readonly eclairer: (qui: DemandeurLumiere, scene: ScenePresentation, eclairage: EclairageCalcul | null) => Promise<SceneEclairee>;
}

export function useLumierePieces(): LumierePieces {
  const [voulue, regler] = useState(true);
  const [avancee, setAvancee] = useState<LumierePieces["avancee"]>(AUCUNE);
  const encours = useRef<Partial<Record<DemandeurLumiere, AbortController>>>({});
  const derniere = useRef<{ readonly scene: ScenePresentation; readonly cle: string; readonly versions: VersionsScene } | null>(null);
  const annuler = useCallback((qui: DemandeurLumiere) => encours.current[qui]?.abort(), []);
  useEffect(
    () => () => {
      annuler("scene");
      annuler("publication");
    },
    [annuler],
  );
  const pretes: LumierePieces["pretes"] = (scene, eclairage) => (derniere.current && scene === derniere.current.scene && eclairage?.cle === derniere.current.cle ? derniere.current.versions : null);
  const eclairer: LumierePieces["eclairer"] = async (qui, scene, eclairage) => {
    const faite = pretes(scene, eclairage);
    if (faite) return { versions: faite, issue: "faite" };
    // Le nouveau calcul remplace celui qui tournait pour la même demande.
    annuler(qui);
    const arret = (encours.current[qui] = new AbortController());
    const suivre = (part: number | null) => encours.current[qui] === arret && setAvancee((a) => ({ ...a, [qui]: part }));
    if (eclairage) suivre(0);
    const r = await eclairerOuGarder(scene, eclairage, { signal: arret.signal, avancer: suivre });
    suivre(null);
    if (r.issue === "faite" && eclairage) derniere.current = { scene, cle: eclairage.cle, versions: r.versions };
    return r;
  };
  return { voulue, regler, avancee, annuler, pretes, eclairer };
}

/** Progression du calcul, avec Annuler. */
export function AvanceeLumiere({ avancee, onAnnuler }: { avancee: number | null; onAnnuler: () => void }) {
  if (avancee === null) return null;
  const texte = t("planche.presentation.lumiere.avancee", { n: Math.round(avancee * 100).toLocaleString(NOMBRES) });
  return (
    <div className="planche-f17-avancement planche-lumiere-avancee" data-planche-lumiere-avancee={Math.round(avancee * 100)}>
      <label>
        <span>{texte}</span>
        <progress max={1} value={avancee} />
      </label>
      <button type="button" onClick={onAnnuler} data-planche-lumiere-annuler>
        {t("planche.presentation.lumiere.annuler")}
      </button>
    </div>
  );
}

export function ReglageLumiere({ voulue, onRegler, environnement, lieu, nuit }: { voulue: boolean; onRegler: (v: boolean) => void; environnement: boolean; /** Emplacement du projet saisi. */ lieu: boolean; nuit: boolean }) {
  const note = !environnement ? "sans-soleil" : nuit ? "nuit" : lieu ? null : "sans-lieu";
  return (
    <button type="button" role="switch" aria-checked={voulue} className="planche-scene-p-interrupteur" onClick={() => onRegler(!voulue)} data-planche-lumiere={voulue ? "oui" : "non"}>
      <span className="planche-outils-interrupteur" aria-hidden="true" data-actif={voulue ? "" : undefined} />
      <span className="planche-scene-p-tete">
        <b>{t("planche.presentation.lumiere")}</b>
      </span>
      <small>{t("planche.presentation.lumiere.detail")}</small>
      {voulue && note && <small data-planche-lumiere-note={note}>{t(`planche.presentation.lumiere.${note}`)}</small>}
      {voulue && !(note === "nuit") && <small>{t("planche.presentation.lumiere.membres")}</small>}
    </button>
  );
}

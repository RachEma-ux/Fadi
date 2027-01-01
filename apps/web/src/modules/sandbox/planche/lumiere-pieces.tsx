/**
 * Lumière des pièces de la présentation (X-357), côté interface : la case cochée d'office, la progression avec Annuler, et
 * l'issue du calcul dite en clair. Le calcul lui-même est dans `lumiere-client.ts`.
 */
import { CIEL_UNIFORME, type DestinationLumiere, type EclairageCalcul, type ScenePresentation } from "@parcours/sandbox-planche-model";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { eclairerScene, type OptionsLumiere } from "./lumiere-client";

export type VersionsScene = Pick<ScenePresentation, "complete" | "allegee">;
export type IssueLumiere = "faite" | "nuit" | "annulee" | "trop-grande" | "echec" | "copie";

/** `issue` à `null` : lumière non demandée ; `copie` : seule manque celle de la copie sans la position du terrain. */
export interface SceneEclairee {
  readonly versions: VersionsScene;
  readonly issue: IssueLumiere | null;
}

type Eclairer = (s: ScenePresentation, e: EclairageCalcul, o: OptionsLumiere, destination?: DestinationLumiere) => Promise<VersionsScene>;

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

/**
 * Ajoute la lumière de la copie sans la position du terrain (ciel uniforme, sans soleil), à côté de celle de l'auteur. Un
 * échec laisse celle de l'auteur et se dit ; une annulation vaut pour toute la demande.
 */
export async function eclairerCopie(scene: ScenePresentation, eclairee: SceneEclairee, o: OptionsLumiere = {}, eclairer: Eclairer = eclairerScene): Promise<SceneEclairee> {
  if (eclairee.issue !== "faite") return eclairee;
  try {
    return { versions: await eclairer({ ...scene, ...eclairee.versions }, CIEL_UNIFORME, o, "copie"), issue: "faite" };
  } catch {
    return { versions: eclairee.versions, issue: o.signal?.aborted ? "annulee" : "copie" };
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
  readonly eclairer: (
    qui: DemandeurLumiere,
    scene: ScenePresentation,
    eclairage: EclairageCalcul | null,
    o?: {
      /** Calcule aussi la lumière de la copie sans la position du terrain (publication en ligne). */
      readonly copie?: boolean;
      /** Part de la progression que ce calcul occupe, quand la demande en enchaîne deux. */
      readonly etendue?: readonly [number, number];
      /** `copie` : scène déjà sans objet situé, que le serveur relit par le filtre sans position. */
      readonly destination?: DestinationLumiere;
    },
  ) => Promise<SceneEclairee>;
}

interface SceneFaite {
  readonly scene: ScenePresentation;
  readonly cle: string;
  /** Place où la lumière est rangée : une scène gardée pour l'auteur ne vaut pas pour la copie, ni l'inverse. */
  readonly destination: DestinationLumiere;
  readonly versions: VersionsScene;
  /** Les mêmes, lumière de la copie comprise. */
  readonly avecCopie?: VersionsScene;
}

export function useLumierePieces(): LumierePieces {
  const [voulue, regler] = useState(true);
  const [avancee, setAvancee] = useState<LumierePieces["avancee"]>(AUCUNE);
  const encours = useRef<Partial<Record<DemandeurLumiere, AbortController>>>({});
  /** Dernières scènes éclairées : celle de l'auteur, celle avec ses abords, et la version sans abords pour le lien et pour le fichier. */
  const faites = useRef<readonly SceneFaite[]>([]);
  const garder = (f: SceneFaite) => void (faites.current = [f, ...faites.current.filter((x) => x.scene !== f.scene || x.destination !== f.destination)].slice(0, 4));
  const annuler = useCallback((qui: DemandeurLumiere) => encours.current[qui]?.abort(), []);
  useEffect(
    () => () => {
      annuler("scene");
      annuler("publication");
    },
    [annuler],
  );
  const trouver = (scene: ScenePresentation | null, eclairage: EclairageCalcul | null, destination: DestinationLumiere = "auteur") =>
    faites.current.find((x) => x.scene === scene && x.cle === eclairage?.cle && x.destination === destination);
  const pretes: LumierePieces["pretes"] = (scene, eclairage) => trouver(scene, eclairage)?.versions ?? null;
  const eclairer: LumierePieces["eclairer"] = async (qui, scene, eclairage, { copie = false, etendue = [0, 1], destination = "auteur" } = {}) => {
    const deja = trouver(scene, eclairage, destination), faite = deja?.versions, complete = copie ? deja?.avecCopie : faite;
    if (complete) return { versions: complete, issue: "faite" };
    // Le nouveau calcul remplace celui qui tournait pour la même demande.
    annuler(qui);
    const arret = (encours.current[qui] = new AbortController());
    const suivre = (part: number | null) => encours.current[qui] === arret && setAvancee((a) => ({ ...a, [qui]: part === null ? null : etendue[0] + part * (etendue[1] - etendue[0]) }));
    if (eclairage) suivre(0);
    // Deux calculs, une seule progression : la première moitié pour l'auteur, la seconde pour la copie.
    const debut = copie && !faite ? 0.5 : 0;
    const a: SceneEclairee = faite ? { versions: faite, issue: "faite" } : await eclairerOuGarder(scene, eclairage, { signal: arret.signal, avancer: (p) => suivre(copie ? p / 2 : p) }, (s, e, o) => eclairerScene(s, e, o, destination));
    if (a.issue === "faite" && eclairage) garder({ scene, cle: eclairage.cle, destination, versions: a.versions });
    const r = copie ? await eclairerCopie(scene, a, { signal: arret.signal, avancer: (p) => suivre(debut + p * (1 - debut)) }) : a;
    suivre(null);
    if (copie && r.issue === "faite" && eclairage) garder({ scene, cle: eclairage.cle, destination, versions: a.versions, avecCopie: r.versions });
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

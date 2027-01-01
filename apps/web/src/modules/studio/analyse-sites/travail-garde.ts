/**
 * Travail de l'étude ouverte, gardé quand Studio 05 est quitté sans enregistrer (`lib/saisie-gardee.ts`) : l'écran rouvert
 * le reprend entier. Au rechargement, seuls les textes de « Cadrer » ont une copie sur l'appareil ; le navigateur prévient
 * si autre chose serait perdu. Tout part avec le compte.
 */
import type {
  ContexteGeoDataStudio05, ContexteSiteStudio05, EntreeRecit, ReferenceDiagrammeEtude, SectionDossierStudio05, RevisionEtude, SelectionContexteStudio05,
} from "@parcours/domain-model";
import type { CadrageDeCote, FormulaireCadrage } from "../../../lib/cadrage-studio05";
import { saisiePour, saisiesNonEnvoyees, type SaisieGardee } from "../../../lib/saisie-gardee";
import type { CopieSurAppareil } from "../../../lib/saisie-sur-appareil";
import type { EtatPersistance, VersionLiee } from "./PersistanceEtude";
import { couleursInitialesPresentation, type CouleursPresentation, type PaletteEtude } from "./palette-presentation";
import type { BrouillonEtude, ReferenceSiteEtude, ReferencesEtude } from "./references-etude";
import type { SaisieCriteres } from "./saisie-criteres";
import type { SaisieLimite } from "./limite-emprise";
import type { SaisieOmbres } from "./ombres";

export interface ContexteEtude {
  selection: SelectionContexteStudio05 | null;
  lu: ContexteSiteStudio05 | null;
  modifie: boolean;
  indisponible: boolean;
  /** Noms du site et des zones lus avec l'étude (propriétaire seul), pour l'aperçu ; jamais enregistrés. */
  noms?: Readonly<Record<string, string>>;
}

/** Sélection sans la demande « Reprendre l'estimation », qui ne vaut que pour un enregistrement. */
export const sansReprise = (selection: SelectionContexteStudio05 | null): SelectionContexteStudio05 | null =>
  selection && { site: selection.site, zones: selection.zones };

export interface TravailEtude {
  cadre: BrouillonEtude["cadre"];
  formulaire: BrouillonEtude["cadre"];
  formulaireEnregistre: FormulaireCadrage;
  revision: number;
  famille: number | undefined;
  mode: string;
  vue: string;
  vueAvantDiagramme: string | null;
  liaisons: ReferencesEtude;
  reprise: BrouillonEtude | null;
  globe: BrouillonEtude["globe"];
  referenceSite: ReferenceSiteEtude | undefined;
  jeuxRetenus: ContexteGeoDataStudio05[];
  contexte: ContexteEtude;
  recit: EntreeRecit[];
  diagramme: ReferenceDiagrammeEtude | undefined;
  sectionsRetirees: SectionDossierStudio05[];
  couleurs: CouleursPresentation;
  palette: PaletteEtude;
  versionLiee: VersionLiee | null;
  saisieCriteres: SaisieCriteres | null;
  saisieLimite: SaisieLimite | null;
  /** Récepteur et obstacles tels qu'écrits, complets ou non. */
  saisieOmbres: SaisieOmbres;
  /** Textes repris d'un fichier : son auteur peut être un autre compte, l'appareil n'en garde pas de copie. */
  importe: boolean;
  persistance: EtatPersistance | null;
  copie: CopieSurAppareil | null;
}

const cle = (compte: string | undefined) => `studio05:etude:${compte ?? ""}`;
export const travailGarde = (compte: string | undefined): SaisieGardee<TravailEtude | null> => saisiePour<TravailEtude | null>(cle(compte), null);

/** Cadrage du travail gardé, écran ouvert ou non ; `null` : rien de gardé, ou des textes repris d'un fichier. */
export function cadrageGarde(compte: string | undefined): CadrageDeCote | null {
  const travail = saisiesNonEnvoyees().find((s) => s.cle === cle(compte))?.saisie as TravailEtude | undefined;
  return !travail || travail.importe ? null
    : { etude: travail.versionLiee?.id ?? null, formulaire: travail.formulaire, base: travail.formulaireEnregistre };
}

/** JSONB peut changer l'ordre des clés sans modifier le brouillon. */
export function signature(valeur: unknown): string {
  return JSON.stringify(valeur, (_cle, champ: unknown) => {
    if (champ === null || typeof champ !== "object" || Array.isArray(champ)) return champ;
    return Object.fromEntries(Object.entries(champ).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  });
}

export interface ContenuEtude {
  configuration: Partial<BrouillonEtude>;
  sources: RevisionEtude[];
  selectionContexte: SelectionContexteStudio05 | null;
  contexteIndisponible: boolean;
}
/** Ce que la copie de « Cadrer » ne rend pas (sources, récit, couleurs…) ; la façon de regarder l'étude ne compte pas. */
export function fondDe({ configuration, ...reste }: ContenuEtude): string {
  const { schema: _schema, cadre: _cadre, formulaire: _formulaire, revision: _revision, famille: _famille, mode: _mode, vue: _vue, globe: _globe, ...fond } = configuration;
  return signature({ ...reste, configuration: fond });
}
// Les anciens formats /1 et /2 exigent encore ces champs. Ils ne déclarent aucun paramètre ASP-L12.
export const poidsBrouillonHistorique = [35, 30, 20, 15];
/** Une étude où rien n'a encore été fait. */
export const FOND_VIERGE = fondDe({
  configuration: { references: [], poids: poidsBrouillonHistorique, contraintes: true, couleurs: couleursInitialesPresentation, recit: [] },
  sources: [], selectionContexte: null, contexteIndisponible: false,
});

/** Catalogue de sources du globe de Studio 05 : contrats de lecture, thèmes, attributs et export, sans React. */
import { ATTRIBUTS_GLOBE, type CatalogueGlobe, type VersionCatalogueGlobe, type VoletGlobe } from "@parcours/geodata-model";

/** Contenu servi. `retirees` : révision relue par une étude, ses sources qui ne sont plus au catalogue. */
export type Catalogue = Omit<CatalogueGlobe, "sha256Archive"> & { sha256Archive?: string; retirees?: string[] };
export type NoticeGlobe = Catalogue["notices"][number];
export type ReferenceVersion = Pick<VersionCatalogueGlobe, "id" | "revision">;
/** `chargement` : l'import du serveur n'a pas encore livré toutes les sources de cette révision. */
export type CatalogueActif =
  | { catalogue: Catalogue; chargement?: { chargees: number; total: number } }
  | { catalogue: null; motif: "aucun_import" | "en_cours" | "non_consultable" };

export const adresseVersion = ({ id, revision }: ReferenceVersion) =>
  `/studio05/api/catalogues/${encodeURIComponent(id)}/versions/${encodeURIComponent(revision)}`;

/** Date civile écrite dans le catalogue (AAAA-MM-JJ), sans passer par un fuseau. */
export const dateInstantane = (iso: string) => iso.split("-").reverse().join(".");

type Rangement = readonly { libelle: string; themes: readonly string[] }[];
/** Libellé d'un thème dans le rangement lu en base ; `null` s'il n'y est pas : sa clé technique n'est jamais montrée. */
export const libelleTheme = (rangement: Rangement | undefined, cle: string): string | null =>
  rangement?.find(c => c.themes.includes(cle))?.libelle ?? null;

export const VOLETS_GLOBE: Readonly<Record<VoletGlobe, string>> = { batiments: "Bâtiments", parcelles: "Parcelles", voirie: "Voirie" };
const NOMS_ATTRIBUTS: { readonly [V in VoletGlobe]: Readonly<Record<(typeof ATTRIBUTS_GLOBE)[V][number], string>> } = {
  batiments: {
    usage: "Usage", etages: "Étages", "annee-construction": "Année de construction", hauteur: "Hauteur", emprise: "Emprise au sol",
    logements: "Nombre d’unités", cos: "Coefficient d’occupation des sols (COS)", ces: "Coefficient d’emprise au sol (CES)",
  },
  parcelles: {
    identifiant: "Identifiant de parcelle", surface: "Surface de la parcelle", "categorie-fonciere": "Catégorie foncière", zonage: "Zonage",
    valeur: "Valeur foncière", transactions: "Transactions",
  },
  voirie: { "surface-relevee": "Surface de voie relevée", largeur: "Largeur de voie", "donnees-propres": "Données propres à la voirie" },
};
export const ABSENT = "Non déclaré";
const ETATS = { declare: "Déclaré", derive: "Dérivé" } as const;

/** Attributs d'un volet avec leur état : ce que la source n'écrit pas est « Non déclaré », jamais déduit d'un autre champ. */
export function attributsDuVolet(notice: NoticeGlobe, volet: VoletGlobe): { nom: string; etat: "Déclaré" | "Dérivé" | typeof ABSENT }[] {
  const declares = (notice.attributs?.[volet] ?? {}) as Readonly<Record<string, keyof typeof ETATS | undefined>>;
  return Object.entries(NOMS_ATTRIBUTS[volet]).map(([cle, nom]) => ({ nom, etat: declares[cle] ? ETATS[declares[cle]] : ABSENT }));
}

/** Volets que la source renseigne, dans l'ordre de la fiche. */
export const voletsDeclares = (notice: NoticeGlobe): VoletGlobe[] =>
  (Object.keys(VOLETS_GLOBE) as VoletGlobe[]).filter(v => Object.keys(notice.attributs?.[v] ?? {}).length > 0);

export const FORMAT_EXPORT_CATALOGUE = "studio05.catalogue-globe-export/1";
/** Version entière avec sa provenance : distincte de la configuration de l'étude, qui ne porte que sa référence. */
export function exportCatalogue(catalogue: Catalogue, exporteLe: Date) {
  const { reference, sha256Archive, pays, fournisseurs, notices, retirees = [] } = catalogue;
  return {
    format: FORMAT_EXPORT_CATALOGUE,
    exporteLe: exporteLe.toISOString(),
    provenance: {
      catalogue: reference.catalogue, instantaneDu: reference.dateInstantane, attribution: reference.attribution,
      geometrieAffichage: reference.geometrieAffichage, sha256Archive: sha256Archive ?? null,
    },
    pays, fournisseurs, notices, retirees,
  };
}

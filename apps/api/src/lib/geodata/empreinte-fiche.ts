/**
 * Empreinte que portera la version d'une fiche qualifiée, lue dans la fiche seule (fichier, puis tableau de valeurs et
 * annexes s'il y en a — douars, concepts, tableau de bord, agrégats de prix publiés, dans cet ordre ; même calcul que `db/geodata-reference.ts`) : une version déjà en base est reconnue
 * sans lire ni télécharger ses données (import automatique au déploiement, D-GD-23). Les empreintes réelles restent
 * contrôlées à la lecture : une fiche qui ne correspond pas à ses fichiers est refusée comme avant.
 */
import { createHash } from "node:crypto";

export interface EmpreintesFiche {
  version: { empreinte: string; tableau?: { empreinte: string } | undefined; annexes?: AnnexesEmpreintes | undefined };
  /** Statuts déclarés par indicateur et pièces qui les fondent : ils font partie de l'identité de l'édition. */
  indicateurs?: readonly object[] | undefined;
  archives?: unknown;
  couche?: { readonly raster?: unknown } | undefined;
}

type Annexe = { empreinte: string } | undefined;
export interface AnnexesEmpreintes { douars?: Annexe; concepts?: Annexe; tableau?: Annexe; prixPublies?: Annexe }

/** Suite des empreintes des annexes présentes (« :h1:h2… ») ; vide sans annexe (versions antérieures inchangées). */
export function suiteAnnexes(a: AnnexesEmpreintes | undefined, lire: (x: { empreinte: string }) => string = (x) => x.empreinte.toLowerCase()): string {
  return [a?.douars, a?.concepts, a?.tableau, a?.prixPublies].filter((x): x is { empreinte: string } => !!x).map((x) => `:${lire(x)}`).join("");
}

/**
 * Empreinte d'édition une fois les statuts déclarés pris en compte : changer un statut, une méthode ou une pièce donne une
 * nouvelle édition au lieu de reprendre la précédente. Sans aucune déclaration, l'empreinte reçue est rendue telle quelle
 * (versions antérieures inchangées). Un raster n'a pas d'indicateur.
 */
export function avecStatutsDeclares(empreinte: string, fiche: Pick<EmpreintesFiche, "indicateurs" | "archives" | "couche">): string {
  const archives = (fiche.archives ?? {}) as Record<string, { empreinte?: unknown } | undefined>;
  const statuts = fiche.couche?.raster ? [] : (fiche.indicateurs ?? []).flatMap((i, rang) => {
    const a = (i as { annotation?: unknown }).annotation as { statut?: unknown; versionMethode?: unknown; piece?: string } | null | undefined;
    return a ? [[rang, a.statut ?? null, a.versionMethode ?? null, a.piece ?? null, a.piece === undefined ? null : archives[a.piece]?.empreinte ?? null]] : [];
  });
  return statuts.length ? createHash("sha256").update(`${empreinte}:statuts:${JSON.stringify(statuts)}`).digest("hex") : empreinte;
}

export function empreinteAttendue(fiche: EmpreintesFiche): string {
  const t = fiche.version.tableau;
  const f = fiche.version.empreinte.toLowerCase();
  return avecStatutsDeclares(t ? createHash("sha256").update(`${f}:${t.empreinte.toLowerCase()}${suiteAnnexes(fiche.version.annexes)}`).digest("hex") : f, fiche);
}

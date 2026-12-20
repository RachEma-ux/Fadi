import { lireDroits, memeComposition, type Composition } from "@parcours/geodata-model";
import type { CarteRecue, CoucheRecue, ExportRecu, VersionRecue } from "../client";

type Source = Pick<CoucheRecue, "titre" | "typeGeometrie"> & {
  readonly version: Pick<VersionRecue, "id" | "libelle" | "licence" | "attribution" | "periode" | "crsSource" | "droits">;
};

const texteLu = (texte: string | null) => texte?.trim() || null;

/** Information avant export. Seul le verdict serveur autorise une sortie.
 * Ne pas attribuer à une version figée les droits actuels du catalogue. */
export function qualifierSources(
  carte: Pick<CarteRecue, "composition" | "disponibilite">,
  sources: ReadonlyMap<string, Source>,
) {
  return carte.composition.couches.filter(c => c.visible).reverse().map(({ coucheId, versionId }) => {
    const acces = carte.disponibilite[coucheId];
    const source = sources.get(coucheId);
    const disponible = acces?.etat === "disponible" && source?.version.id === versionId;
    const version = disponible ? source.version : null;
    const droits = lireDroits(version?.droits);
    return {
      coucheId, versionId,
      motif: acces && acces.etat !== "disponible" ? acces.motif : null,
      titre: disponible ? texteLu(source.titre) : null,
      version: version && texteLu(version.libelle),
      licence: version && texteLu(version.licence),
      attribution: version && texteLu(version.attribution),
      periode: version && texteLu(version.periode),
      crsSource: version && texteLu(version.crsSource),
      geometrie: disponible ? source.typeGeometrie : null,
      composition: droits.export,
      telechargement: droits.telechargement,
    };
  });
}

type Revision = Pick<CarteRecue, "id" | "revision" | "composition">;

/** Un verdict de composition n'est valable que pour la carte demandée.
 * Vérifier aussi le cadrage local, susceptible de changer pendant la requête. */
export function verdictImageValable(
  demande: Revision,
  actuelle: Revision | null,
  affichee: Composition,
  verdict: Pick<ExportRecu, "etat" | "carteId" | "carteRevision" | "expireLe">,
  maintenant: number,
): boolean {
  return verdict.etat === "autorise" && demande.id === verdict.carteId && demande.id === actuelle?.id
    && demande.revision === actuelle.revision && verdict.carteRevision === demande.revision
    && Date.parse(verdict.expireLe) > maintenant && memeComposition(demande.composition, affichee);
}

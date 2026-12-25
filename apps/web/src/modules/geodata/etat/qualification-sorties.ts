import { lireDroits, memeComposition, verifierUsage, type Composition } from "@parcours/geodata-model";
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

type CoucheEchange = Pick<CoucheRecue, "titre" | "typeGeometrie" | "proprietesExposees" | "raster" | "sourcePrix"> & {
  readonly version: Pick<VersionRecue, "id" | "libelle" | "droits" | "qualification">;
};

export type Reprise = "voirie" | "bati" | null;
export interface EchangeCouche {
  readonly coucheId: string;
  readonly titre: string | null;
  readonly version: string | null;
  /** « non-evalue » : la fiche de la couche n'est pas lue (en cours ou en échec), donc aucun verdict. */
  readonly etat: "possible" | "refuse" | "non-evalue";
  /** Motif d'un refus, sinon `null`. */
  readonly motif: string | null;
  /** Ce que la Planche en reprend : seulement une couche qualifiée qui se déclare voirie ou bâti. */
  readonly planche: Reprise;
  /** Couche de prix : le serveur exige en plus le droit d'exporter les prix. */
  readonly prix: boolean;
}

/**
 * Couches visibles dont les objets peuvent être repris ailleurs dans Fadi (X-200), avec le motif des autres. Les règles
 * sont celles du serveur (`objets-emprise.ts`) : consultation et export autorisés, couche d'objets, version affichée.
 * Information seulement : le serveur relit les droits à chaque lecture.
 */
export function qualifierEchange(composition: Pick<Composition, "couches">, couches: ReadonlyMap<string, CoucheEchange>,
  disponibilite: CarteRecue["disponibilite"] = {}): EchangeCouche[] {
  return composition.couches.filter((c) => c.visible).reverse().map(({ coucheId, versionId }) => {
    const c = couches.get(coucheId);
    const inconnue = { coucheId, titre: null, version: null, planche: null, prix: false };
    const acces = disponibilite[coucheId];
    if (acces && acces.etat !== "disponible") return { ...inconnue, etat: "refuse", motif: acces.motif };
    if (!c) return { ...inconnue, etat: "non-evalue", motif: null };
    if (c.version.id !== versionId) return { ...inconnue, etat: "refuse", motif: "Version non disponible." };
    const droits = lireDroits(c.version.droits);
    const usage = [verifierUsage(droits, "consultation"), verifierUsage(droits, "export")].find((u) => !u.ok);
    const motif = c.raster || c.typeGeometrie === "raster" ? "Couche matricielle : aucun objet à reprendre." : usage && !usage.ok ? usage.motif : null;
    const expose = (balise: string) => c.version.qualification?.etat === "qualifiee" && c.proprietesExposees.includes(balise);
    const planche = motif ? null : c.typeGeometrie === "ligne" && expose("highway") ? "voirie" : c.typeGeometrie === "polygone" && expose("building") ? "bati" : null;
    return { coucheId, titre: texteLu(c.titre), version: texteLu(c.version.libelle), etat: motif ? "refuse" : "possible", motif, planche, prix: c.sourcePrix === true };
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

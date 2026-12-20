import {
  RepresentationEtudeSchema,
  ResultatEtudeSchema,
  RevisionEtudeSchema,
  type RepresentationEtude,
} from "./studio-etude.js";

const AffichageEtudeSchema = RepresentationEtudeSchema.pick({
  vue: true,
  mode: true,
  camera: true,
  style: true,
  legendes: true,
}).partial();

function signatureRepresentation(representation: RepresentationEtude): string {
  return JSON.stringify(representation, (_cle, valeur: unknown) => {
    if (valeur === null || typeof valeur !== "object" || Array.isArray(valeur)) return valeur;
    return Object.fromEntries(Object.keys(valeur).sort().map(cle => [cle, Reflect.get(valeur, cle)]));
  });
}

/** Lie une représentation vierge à un résultat exact ou révise son affichage sans changer ses résultats. */
export function reviserAffichageEtude(
  actuelle: unknown,
  resultat: unknown,
  nouvelleRevision: string,
  affichage: unknown = {},
): RepresentationEtude {
  const representation = RepresentationEtudeSchema.parse(actuelle);
  const reference = ResultatEtudeSchema.parse(resultat).resultat;
  const revision = RevisionEtudeSchema.parse({ id: representation.representation.id, revision: nouvelleRevision });
  const modifications = AffichageEtudeSchema.parse(affichage);
  const resultats = representation.resultats;
  if (resultats.length && !resultats.some(lien => lien.id === reference.id && lien.revision === reference.revision)) {
    throw new Error("La représentation ne référence pas ce résultat à cette révision.");
  }
  const champs = Object.fromEntries(Object.entries(modifications).filter(([, valeur]) => valeur !== undefined));
  const candidate = RepresentationEtudeSchema.parse({
    ...representation,
    ...champs,
    resultats: resultats.length ? resultats : [reference],
  });
  if (signatureRepresentation(candidate) === signatureRepresentation(representation)) return representation;
  if (revision.revision === representation.representation.revision) {
    throw new Error("La représentation exige une nouvelle révision.");
  }
  return { ...candidate, representation: revision };
}

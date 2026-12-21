import { expect, it } from "vitest";
import { assemblerLectureSite, constituerReferenceSite } from "@parcours/geodata-model";
import {
  couplesSite,
  lireBrouillonEtude,
  lireImportEtude,
  qualifierReference,
  referenceSitePourBrouillon,
  retenirReference,
  siteCouvert,
  type CoucheSource,
  type ReferencesEtude,
} from "./references-etude";

const version = { id: "version-1", revision: "1".repeat(64) };
const autre = { id: "lien-sans-declaration", revision: "2".repeat(64) };
const choix = { coucheId: "couche-1", source: version };
const couche: CoucheSource = {
  id: choix.coucheId,
  titre: "Couche de recette",
  version: {
    id: version.id, empreinte: version.revision, libelle: "Version 1", etat: "publiee",
    droits: { consultation: "autorise", stockage: "autorise", export: "refuse" },
    source: { titre: "Source de recette" },
  },
};

it("qualifie exactement la version choisie et conserve l’ordre des liaisons non déclarées", () => {
  const declaration = { id: version.id, titre: "Source de recette", empreinte: version.revision };
  const qualifiee = qualifierReference(choix, couche);
  expect(qualifiee).toEqual({ declaration, source: version });
  const avant: ReferencesEtude = {
    references: [{ id: "fiche-documentaire", titre: "Fiche", empreinte: "registre" }],
    sources: [autre],
  };
  const apres = retenirReference(avant, qualifiee!, "fiche-documentaire");
  expect(apres).toEqual({ references: [declaration], sources: [autre, version] });
  expect(retenirReference(apres, qualifiee!)).toEqual(apres);
  expect(avant.references[0]?.id).toBe("fiche-documentaire");
});

it.each([
  { id: "autre-couche" },
  { version: { ...couche.version, id: "version-2" } },
  { version: { ...couche.version, empreinte: autre.revision } },
  { version: { ...couche.version, etat: "retiree" } },
  { version: { ...couche.version, droits: { consultation: "autorise", stockage: "refuse" } } },
  { version: { ...couche.version, droits: { stockage: "autorise" } } },
])("refuse une couche qui ne qualifie plus le choix exact (%j)", variation => {
  expect(qualifierReference(choix, { ...couche, ...variation })).toBeNull();
});

const date = new Date("2026-01-01T10:00:00Z");
const lecture = constituerReferenceSite(assemblerLectureSite({
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 1, lat: 2 } },
  maintenant: date, fiche: null, unites: null, prix: null, terrain: null, services: null,
}), [], date);
const reference = {
  format: "geodata.reference-site/2",
  lecture,
  perimetres: [{
    id: "p1", revision: "r1", role: "zone-etude", qualification: " qualification ",
    source: version,
    geometrie: {
      repere: "geographic", type: "Polygon",
      coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [1, 2], [2, 2], [2, 1], [1, 1]]],
    },
  }],
};
const brouillon = {
  schema: "studio05-brouillon/1",
  cadre: { nom: "Cadre", territoire: "", question: "", phase: "Opportunité", scenario: "A" },
  formulaire: { nom: "Formulaire", territoire: "", question: "", phase: "Opportunité", scenario: "A" },
  revision: 3,
  references: [],
  poids: [0, 0, 0, 0],
  contraintes: true,
  mode: "Environnemental",
  vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
  recit: [],
  extension: { transformations: ["déclaration de recette"] },
};

it("reprend /1 et /2 sans réduire leurs différences ni réordonner le document", () => {
  expect(lireImportEtude(lecture)).toEqual({ type: "site", reference: lecture });
  expect(lireImportEtude(reference)).toEqual({ type: "site", reference });
  const reprise = lireBrouillonEtude({ ...brouillon, referenceSite: reference });
  expect(reprise).toEqual({ ...brouillon, referenceSite: reference });
  expect(couplesSite(reprise.referenceSite)).toEqual([version]);
  expect(siteCouvert(reprise.referenceSite, [autre])).toBe(false);
  expect(siteCouvert(reprise.referenceSite, [autre, version])).toBe(true);
  expect(referenceSitePourBrouillon(reprise.referenceSite)).toBeUndefined();
});

it("refuse une référence au contenu incohérent et garde un /1 sans provenance dans le brouillon local", () => {
  expect(() => lireImportEtude({ ...lecture, empreinte: "0".repeat(64) })).toThrow();
  expect(() => lireBrouillonEtude({ ...brouillon, referenceSite: { ...reference, perimetres: [{}] } })).toThrow();
  expect(referenceSitePourBrouillon(lecture)).toEqual(lecture);
});

it("refuse une clé projet réservée avant l’adoption d’une lecture de site locale", () => {
  expect(() => lireBrouillonEtude({ ...brouillon, referenceSite: {
    ...lecture, entree: { ...lecture.entree, extension: { projectId: null } },
  } })).toThrow(/projectId/);
  expect(() => lireBrouillonEtude({ ...brouillon, referenceSite: {
    ...reference, lecture: { ...lecture, entree: { ...lecture.entree, extension: { projectId: null } } },
  } })).toThrow(/projectId/);
});

it("normalise le couple /2 pour le contrôle de couverture en conservant le document reçu", () => {
  const document = {
    ...reference,
    perimetres: reference.perimetres.map(perimetre => ({
      ...perimetre, source: { id: " " + version.id + " ", revision: " " + version.revision + " " },
    })),
  };
  const reprise = lireBrouillonEtude({ ...brouillon, referenceSite: document });
  expect(reprise.referenceSite).toEqual(document);
  expect(siteCouvert(reprise.referenceSite, [version])).toBe(true);
  expect(siteCouvert(reprise.referenceSite, [{ ...version, revision: autre.revision }])).toBe(false);
});

it("met à jour le titre natif d'une déclaration déjà liée et conserve sa place", () => {
  const provisoire = { etat: "provisoire", motif: "Qualification de recette", decision: "D-GD-54" } as const;
  const qualifiee = qualifierReference(choix, {
    ...couche, version: { ...couche.version, qualification: provisoire },
  });
  expect(qualifiee?.declaration.qualification).toEqual(provisoire);
  const ancienne = { id: "fiche", titre: "Fiche héritée", empreinte: autre.revision };
  const deja = { id: version.id, titre: "Titre local", empreinte: version.revision };
  const avant = { references: [ancienne, deja], sources: [autre, version] };
  const apres = retenirReference(avant, qualifiee!, ancienne.id);
  expect(apres).toEqual({ references: [qualifiee!.declaration], sources: avant.sources });
  expect(retenirReference({ references: [deja], sources: [version] }, qualifiee!)).toEqual({
    references: [qualifiee!.declaration], sources: [version],
  });
});

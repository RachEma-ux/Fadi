import { describe, expect, it } from "vitest";
import {
  assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, pointGeographique,
  QUALIFIEE, type EmpriseVue, type VersionLue,
} from "@parcours/geodata-model";
import { depuisDessin } from "@parcours/sandbox-planche-model";
import { preparerRepereK1, type PointControleA10, type ProvenanceRepereA10 } from "./adaptateur-k1-terrain";
import { contexteK1, FORMAT_K1, UNITES_K1, type ContratK1, type PorteeK1 } from "./contrat-geodata-k1";

// Reprise du plan tangent et des décalages du témoin C3. Les positions de ce test
// sont des entrées déclarées de la recette, sans qualification topographique.
const emplacement = { latitude: 46.5191, longitude: 6.6323, nord: 30 };
const origine = { lon: emplacement.longitude, lat: emplacement.latitude };
const temoin = [{ x: 60, y: -40 }, { x: -25.5, y: 33.3 }] as const;

function point(x: number, y: number) {
  return pointGeographique(...depuisDessin(emplacement, x, y))!;
}

const points = temoin.map((dessin, i): PointControleA10 => ({
  id: String(i), dessin, geographique: point(dessin.x, dessin.y),
  provenance: { genre: "declaration", reference: "Témoin C3, repère du dessin" },
}));
const origineEtControles = [point(0, 0), ...points.map((p) => p.geographique)];
const empriseQualifiee: EmpriseVue = [
  Math.min(...origineEtControles.map((p) => p.lon)),
  Math.min(...origineEtControles.map((p) => p.lat)),
  Math.max(...origineEtControles.map((p) => p.lon)),
  Math.max(...origineEtControles.map((p) => p.lat)),
];
const anneau = [...origineEtControles, origineEtControles[0]!].map(({ lon, lat }) => [lon, lat] as const);
const parcelle = {
  origine: "dessin" as const,
  geometrie: { repere: "geographic", type: "Polygon", coordinates: [anneau] },
  provenance: { genre: "declaration", reference: "Contour témoin C3" } as const,
};
const domaineQualifie = { emprise: empriseQualifiee, provenance: parcelle.provenance };
const demande = { domaineQualifie, parcelle, pointsControle: points };

function dossier(qualification: VersionLue["qualification"] | null = QUALIFIEE, calcul: VersionLue["droits"]["calcul"] = "autorise") {
  const maintenant = new Date("2026-11-27T10:00:00Z");
  const version: VersionLue = {
    id: "temoin", empreinte: "c".repeat(64), libelle: "Témoin", periode: null, publieeLe: null,
    licence: "Témoin", attribution: "Témoin", urlSource: null, precision: null,
    ...(qualification ? { qualification } : {}),
    source: { id: "s", titre: "Témoin", producteur: "Témoin", couverture: "" },
    droits: { consultation: "autorise", stockage: "autorise", calcul, tuiles: "autorise",
      commercial: "inconnu", partage: "autorise", telechargement: "inconnu", export: "autorise" },
    privee: false,
  };
  const lecture = assemblerLectureSite({
    entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: origine },
    maintenant, unites: null, fiche: null, prix: null, terrain: null,
    services: { ok: true, valeur: [{ coucheId: "c", accessible: true, titre: "Témoin", nombre: 0, plusProche: null, version }] },
  });
  const r = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
  if (!r.ok) throw new Error(r.erreur);
  const site = r.enveloppe;
  const terrain = { versionId: "relief", empreinteVersion: "a".repeat(64), produit: "MNT", systemeVertical: "vertical-test" } as const;
  const contrat: ContratK1 = {
    format: FORMAT_K1, site, contexte: contexteK1(site),
    repere: { crs: "EPSG:4326", axes: "lon-lat", origine, nord: emplacement.nord, zero: 0, systemeVertical: terrain.systemeVertical, unites: UNITES_K1 },
    terrain: { ...terrain, profils: [origineEtControles.map(({ lon, lat }) => ({ lon, lat, couverte: true }))] },
  };
  const portee: PorteeK1 = { empreinteSite: site.empreinte, versionsAutorisees: [...site.sources, terrain] };
  return { contrat, portee, version };
}

function repere(r: ReturnType<typeof preparerRepereK1>) {
  if (!r.ok) throw new Error(r.erreur);
  return r.valeur;
}

describe("A10 · repère K1 et points de contrôle", () => {
  it("projette l'origine et la parcelle dans le repère C3 orienté et mesure chaque point indépendant", () => {
    const { contrat, portee } = dossier();
    const avant = JSON.stringify({ contrat, demande });
    const r = repere(preparerRepereK1(contrat, portee, demande));
    expect(r.emplacement).toEqual(emplacement);
    expect(r.zero).toBe(0);
    expect(r.parcelle.etat).toBe("evalue");
    const a = r.parcelle.valeur?.polygones[0]?.[0] ?? [];
    expect(a).toHaveLength(anneau.length);
    expect(a[0]).toEqual({ x: 0, y: 0 });
    expect(a.at(-1)).toEqual(a[0]);
    expect(a[1]?.x).toBeCloseTo(60, 8);
    expect(a[1]?.y).toBeCloseTo(-40, 8);
    expect(r.controle.etat).toBe("evalue");
    expect(r.controle.valeur?.points.map((p) => p.id)).toEqual(points.map((p) => p.id));
    expect(r.controle.valeur?.ecartMax).toBeCloseTo(0, 8);
    expect(r.relief).toEqual({ etat: "non-evalue", valeur: null, motif: "version-numerique-non-attestee" });
    expect(JSON.stringify({ contrat, demande })).toBe(avant);
  });

  it("expose l'écart orienté par rapport au dessin déclaré sans corriger le BIM", () => {
    const { contrat, portee } = dossier();
    const pointsControle = points.map((p, i) => i ? p : { ...p, dessin: { x: p.dessin.x + 1, y: p.dessin.y } });
    const r = repere(preparerRepereK1(contrat, portee, { ...demande, pointsControle }));
    expect(r.controle.valeur?.points[0]?.projete.x).toBeCloseTo(60, 8);
    expect(r.controle.valeur?.points[0]?.ecart.x).toBeCloseTo(-1, 8);
    expect(r.controle.valeur?.ecartMax).toBeCloseTo(1, 8);
  });

  it("laisse l'écart non évalué sans deuxième point, sans provenance ou sans emprise qualifiée", () => {
    const { contrat, portee } = dossier();
    const essais = [
      [{ ...demande, pointsControle: points.slice(0, 1) }, "points-controle-absents"],
      [{ ...demande, pointsControle: points.map((p) => ({ ...p, provenance: { genre: "declaration", reference: " " } as const })) }, "provenance-non-qualifiee"],
      [{ ...demande, domaineQualifie: null }, "emprise-non-qualifiee"],
      [{ ...demande, domaineQualifie: { ...domaineQualifie, provenance: { genre: "declaration", reference: "" } as const } }, "emprise-non-qualifiee"],
    ] as const;
    for (const [saisie, motif] of essais) {
      expect(repere(preparerRepereK1(contrat, portee, saisie)).controle).toEqual({ etat: "non-evalue", valeur: null, motif });
    }
  });

  it("refuse les doublons, les contrôles alignés dans le BIM et un point hors emprise", () => {
    const { contrat, portee } = dossier();
    const [a, b] = points as [PointControleA10, PointControleA10];
    for (const pointsControle of [[a, a], [a, { ...b, dessin: a.dessin }]]) {
      expect(repere(preparerRepereK1(contrat, portee, { ...demande, pointsControle })).controle)
        .toMatchObject({ valeur: null, motif: "points-controle-non-independants" });
    }
    const emprise: EmpriseVue = [empriseQualifiee[0], empriseQualifiee[1], origine.lon, empriseQualifiee[3]];
    const r = repere(preparerRepereK1(contrat, portee, { ...demande, domaineQualifie: { ...domaineQualifie, emprise } }));
    expect(r.controle).toMatchObject({ valeur: null, motif: "hors-emprise-qualifiee" });
    expect(r.parcelle).toMatchObject({ valeur: null, motif: "hors-emprise-qualifiee" });
  });

  it("la source de contrôle exige une fiche, une qualification, l'empreinte et le droit de calcul", () => {
    const { contrat, portee, version } = dossier();
    const provenance: ProvenanceRepereA10 = {
      genre: "source", fiche: "docs/geodata/sources/references/geoboundaries-mar-adm1.json",
      versionId: version.id, empreinteVersion: version.empreinte,
    };
    const avec = (p: ProvenanceRepereA10) => ({ ...demande, pointsControle: points.map((c) => ({ ...c, provenance: p })) });
    const porteeQualifiee = { ...portee, fichesControleAutorisees: [provenance] };
    expect(repere(preparerRepereK1(contrat, porteeQualifiee, avec(provenance))).controle.etat).toBe("evalue");
    const refus = { etat: "non-evalue", valeur: null, motif: "provenance-non-qualifiee" };
    expect(repere(preparerRepereK1(contrat, portee, avec(provenance))).controle).toEqual(refus);
    expect(repere(preparerRepereK1(contrat, porteeQualifiee, avec({ ...provenance, fiche: "../hors.json" }))).controle).toEqual(refus);
    expect(repere(preparerRepereK1(contrat, porteeQualifiee, avec({ ...provenance, empreinteVersion: "autre" }))).controle).toEqual(refus);
    for (const d of [dossier(QUALIFIEE, "inconnu"), dossier(null)]) {
      const attendue = { ...d.portee, fichesControleAutorisees: [provenance] };
      expect(repere(preparerRepereK1(d.contrat, attendue, avec(provenance))).controle).toEqual(refus);
    }
  });

  it("conserve la planimétrie en l'absence de zéro déclaré ou de référence verticale compatible", () => {
    const { contrat, portee } = dossier();
    const sans = { ...contrat, repere: { ...contrat.repere, zero: null, systemeVertical: null } };
    const r = repere(preparerRepereK1(sans, portee, demande));
    expect(r.zero).toBeNull();
    expect(r.controle.etat).toBe("evalue");
    expect(r.parcelle.etat).toBe("evalue");
    expect(r.relief).toEqual({ etat: "non-evalue", valeur: null, motif: "zero-non-declare" });
    const autre = { ...contrat, repere: { ...contrat.repere, systemeVertical: "autre" } };
    expect(repere(preparerRepereK1(autre, portee, demande)).relief)
      .toEqual({ etat: "non-evalue", valeur: null, motif: "vertical-different" });
    expect(repere(preparerRepereK1({ ...sans, terrain: null }, portee, demande)).relief)
      .toEqual({ etat: "non-evalue", valeur: null, motif: "terrain-absent" });
  });

  it("refuse une version substituée ou retirée même lorsque le zéro est absent", () => {
    const { contrat, portee } = dossier();
    const brut = { ...contrat, repere: { ...contrat.repere, zero: null }, terrain: { ...contrat.terrain!, versionId: "autre" } };
    expect(preparerRepereK1(brut, portee, demande)).toEqual({ ok: false, erreur: "version-inaccessible" });
    expect(preparerRepereK1(contrat, { ...portee, versionsAutorisees: [] }, demande))
      .toEqual({ ok: false, erreur: "version-inaccessible" });
  });
});

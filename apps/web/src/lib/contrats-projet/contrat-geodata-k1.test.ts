import { describe, expect, it } from "vitest";
import {
  assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, type VersionLue,
} from "@parcours/geodata-model";
import { FORMAT_K1, UNITES_K1, constituerContratK1, contexteK1, lireContratK1, type ContratK1, type PorteeK1 } from "./contrat-geodata-k1";

function exemple() {
  const maintenant = new Date("2026-11-27T10:00:00Z");
  const origine = { lon: 0, lat: 33 };
  const version: VersionLue = {
    id: "contexte", empreinte: "c".repeat(64), libelle: "Test", periode: null, publieeLe: null,
    licence: "Test", attribution: "Test", urlSource: null, precision: null, privee: false,
    source: { id: "s", titre: "Test", producteur: "Test", couverture: "" },
    droits: { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise",
      commercial: "inconnu", partage: "autorise", telechargement: "inconnu", export: "autorise" },
  };
  const lecture = assemblerLectureSite({
    entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: origine },
    maintenant, unites: null, fiche: null, prix: null, terrain: null,
    services: { ok: true, valeur: [{ coucheId: "c", accessible: true, titre: "Test", nombre: 0, plusProche: null, version }] },
  });
  const resultat = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
  if (!resultat.ok) throw new Error(resultat.erreur);
  const site = resultat.enveloppe;
  const source = { versionId: "relief", empreinteVersion: "a".repeat(64), produit: "MNT", systemeVertical: "vertical-test" } as const;
  const contrat: ContratK1 = {
    format: FORMAT_K1, site, contexte: contexteK1(site),
    repere: { origine, nord: 0, zero: 0, systemeVertical: source.systemeVertical, crs: "EPSG:4326", axes: "lon-lat", unites: UNITES_K1 },
    terrain: { ...source, profils: [
      [{ ...origine, couverte: true }, { lon: 0.01, lat: 33, couverte: false }],
      [{ lon: 0, lat: 33.01, couverte: true }, { lon: 0.01, lat: 33.01, couverte: true }],
    ] },
  };
  const attendu: PorteeK1 = { empreinteSite: site.empreinte, versionsAutorisees: [...site.sources, source] };
  return { contrat, attendu };
}

describe("K1 — GeoData vers Atelier/Planche", () => {
  it("aller-retour exact avec contexte, trou de couverture et zéro déclaré", () => {
    const { contrat, attendu } = exemple();
    const donnees = JSON.parse(JSON.stringify(contrat));
    const lu = lireContratK1(donnees, attendu);
    expect(contrat.contexte).toEqual([0]);
    expect(lu).toEqual({ ok: true, contrat });
    donnees.terrain.profils[0][1].couverte = true;
    expect(lu.ok && lu.contrat.terrain?.profils[0]?.[1]?.couverte).toBe(false);
    expect(lu.ok && lireContratK1(JSON.parse(JSON.stringify(lu.contrat)), attendu)).toEqual(lu);
  });

  it("distingue le terrain absent du zéro et refuse un repère incomplet", () => {
    const { contrat, attendu } = exemple();
    const repere = { ...contrat.repere, zero: null, systemeVertical: null };
    const sans = { ...contrat, repere, terrain: null };
    expect(lireContratK1(sans, attendu)).toEqual({ ok: true, contrat: sans });
    expect(lireContratK1({ ...contrat, repere }, attendu)).toEqual({ ok: false, erreur: "vertical-different" });
    for (const changement of [{ nord: 360 }, { nord: null }, { zero: NaN }, { origine: { lon: 33, lat: 0 } },
      { axes: "lat-lon" }, { unites: { ...UNITES_K1, altitude: "mm" } }]) {
      expect(lireContratK1({ ...contrat, repere: { ...contrat.repere, ...changement } }, attendu).ok).toBe(false);
    }
  });

  it("refuse une source inaccessible, une autre empreinte ou une référence verticale différente", () => {
    const { contrat, attendu } = exemple();
    for (const changement of [{ empreinteSite: "autre" }, { versionsAutorisees: contrat.site.sources },
      { versionsAutorisees: attendu.versionsAutorisees.slice(1) },
      { versionsAutorisees: attendu.versionsAutorisees.map(s => ({ ...s, systemeVertical: "autre" })) }]) {
      expect(lireContratK1(contrat, { ...attendu, ...changement }).ok).toBe(false);
    }
  });

  it("refuse pertes de contexte, grille irrégulière, révision substituée et champs supplémentaires", () => {
    const { contrat, attendu } = exemple();
    for (const changement of [{ contexte: [] }, { contexte: [0, 0] }, { format: "futur" }, { valeur: 0 },
      { terrain: { ...contrat.terrain, empreinteVersion: "autre" } },
      { terrain: { ...contrat.terrain, profils: [contrat.terrain?.profils[0], []] } },
      { terrain: { ...contrat.terrain, profils: [[{ lon: 0, lat: 0, couverte: null }]] } }]) {
      expect(lireContratK1({ ...contrat, ...changement }, attendu).ok).toBe(false);
    }
  });
});

describe("K1-M1 — production dans la frontière neutre", () => {
  const horizontal = { nord: 0, zero: null, systemeVertical: null };

  it("émet le document planimétrique avec le nord explicitement nul et le même contexte", () => {
    const { contrat, attendu } = exemple();
    const produit = constituerContratK1(contrat.site, attendu, horizontal);
    const valeur = { ...contrat, repere: { ...contrat.repere, ...horizontal }, terrain: null };
    expect(produit).toEqual({ etat: "evalue", valeur, etatTerrain: { etat: "non-evalue", motif: "zero-vertical-non-declare" } });
    expect(lireContratK1(JSON.parse(JSON.stringify(valeur)), attendu)).toEqual({ ok: true, contrat: valeur });
  });

  it("nomme l'origine et le nord manquants, même si la référence est valide", () => {
    const { contrat, attendu } = exemple();
    const maintenant = new Date("2026-11-27T10:00:00Z");
    const lecture = assemblerLectureSite({
      entree: { nature: "zone", zoneId: "zone-temoin", repere: "geographic", crs: "EPSG:4326" },
      maintenant, unites: null, fiche: null, prix: null, terrain: null, services: null,
    });
    const sansPoint = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
    if (!sansPoint.ok) throw new Error(sansPoint.erreur);
    expect(constituerContratK1(sansPoint.enveloppe, { empreinteSite: sansPoint.enveloppe.empreinte, versionsAutorisees: [] }, horizontal))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "origine-non-declaree" });
    expect(constituerContratK1(contrat.site, attendu, { ...horizontal, nord: null }))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "nord-non-declare" });
  });

  it("refuse une portée périmée ou privée de l'autorisation d'une version", () => {
    const { contrat, attendu } = exemple();
    expect(constituerContratK1(contrat.site, { ...attendu, empreinteSite: "autre-site" }, horizontal))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "site-invalide" });
    expect(constituerContratK1(contrat.site, { ...attendu, versionsAutorisees: [] }, horizontal))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "version-inaccessible" });
  });

  it("conserve les trous de la grille et refuse les profils hors de la portée verticale déclarée", () => {
    const { contrat, attendu } = exemple();
    const terrain = contrat.terrain!;
    expect(constituerContratK1(contrat.site, attendu, contrat.repere, terrain))
      .toEqual({ etat: "evalue", valeur: contrat, etatTerrain: { etat: "evalue" } });
    expect(constituerContratK1(contrat.site, attendu, contrat.repere))
      .toMatchObject({ etat: "evalue", etatTerrain: { etat: "non-evalue", motif: "recu-terrain-non-atteste" } });
    expect(constituerContratK1(contrat.site, attendu, horizontal, terrain))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "zero-vertical-non-declare" });
    expect(constituerContratK1(contrat.site, attendu, { ...contrat.repere, systemeVertical: null }, terrain))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "datum-non-declare" });
    expect(constituerContratK1(contrat.site, attendu, contrat.repere, { ...terrain, systemeVertical: "autre-datum" }))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "vertical-different" });
    expect(constituerContratK1(contrat.site, attendu, contrat.repere, { ...terrain, empreinteVersion: "b".repeat(64) }))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "version-inaccessible" });
    expect(constituerContratK1(contrat.site, attendu, contrat.repere, { ...terrain, profils: [] }))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "terrain-invalide" });
  });
});

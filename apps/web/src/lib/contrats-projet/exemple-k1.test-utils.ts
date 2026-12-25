import {
  assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, type VersionLue,
} from "@parcours/geodata-model";
import { FORMAT_K1, UNITES_K1, contexteK1, type ContratK1, type PorteeK1 } from "./contrat-geodata-k1";

export function exemple() {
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

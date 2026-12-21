import { describe, expect, it } from "vitest";
import { constituerReferenceSite, reconstituerReferenceSite, verifierEmpreinteReference } from "./reference-site.js";
import { assemblerLectureSite, provenanceDe, rayonProximiteValide, RAYONS_PROXIMITE, type VersionLue } from "./site.js";
import { constituerEnveloppeSite, FORMAT_ENVELOPPE_SITE, FORMAT_REFERENCE_SITE_ETUDE, lireEnveloppeSite, lireReferenceSiteCompatible, originalColorgramPalette, resolvePalette } from "./index.js";
import { empreinteCanonique } from "./prix/hachage.js";

const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "inconnu", partage: "autorise", telechargement: "inconnu", export: "autorise" } as const;
const version = (id: string, autre: Partial<VersionLue> = {}): VersionLue => ({
  id, libelle: id, empreinte: "b".repeat(64), periode: null, publieeLe: null, licence: "CC-BY", attribution: "HCP", urlSource: null, precision: null, droits, privee: false,
  source: { id: "s", titre: "Source", producteur: "P", couverture: "" }, ...autre,
});
const lecture = (services: VersionLue[]) => assemblerLectureSite({
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 0, lat: 0 }, rayonM: 500 }, maintenant: new Date("2026-11-27T10:00:00Z"),
  unites: null, fiche: null, prix: null, terrain: null,
  services: { ok: true, valeur: services.map((v, i) => ({ coucheId: `c${i}`, accessible: true as const, titre: "Écoles", nombre: 3, plusProche: null, version: v })) },
});
const t = new Date("2026-11-27T10:05:00Z");

function reference(versions = [version("v")]) {
  return constituerReferenceSite(lecture(versions), [], t);
}

function enveloppe() {
  const resultat = constituerEnveloppeSite(reference(), { appliquee: originalColorgramPalette(), transmissible: true });
  if (!resultat.ok) throw new Error(resultat.erreur);
  return resultat.enveloppe;
}

function recalculer<T extends { empreinte: string }>({ empreinte: _, ...contenu }: T) {
  return { ...contenu, empreinte: empreinteCanonique(contenu) };
}

describe("G25 · référence de site étendue", () => {
  it("conserve la v1 et le zéro géographique, distingue une qualification absente", () => {
    const e = enveloppe();
    expect(e.reference).toEqual(reference());
    expect(verifierEmpreinteReference(e.reference).ok).toBe(true);
    expect(e.reference.entree.geometrie?.coordinates).toEqual([0, 0]);
    expect(e.sources).toEqual([{ sourceId: "s", versionId: "v", empreinteVersion: "b".repeat(64),
      rubrique: "services", qualification: "non-evaluee" }]);
    expect(e.colorgram).toEqual({ etat: "appliquee", style: resolvePalette(originalColorgramPalette()) });
    expect(JSON.stringify(e)).not.toMatch(/"nombre"|"bindings"|"locked"|"history"/);
    expect(lireEnveloppeSite(JSON.parse(JSON.stringify(e)))).toEqual({ ok: true, enveloppe: e });
  });

  it("conserve les motifs v1 sans réintroduire de version exclue", () => {
    const r = reference([
      version("privée", { privee: true }),
      version("provisoire", { qualification: { etat: "provisoire", motif: "test", decision: "test" } }),
      version("inconnue", { droits: { ...droits, partage: "inconnu" } }),
      version("refusée", { droits: { ...droits, export: "refuse" } }),
      version("publique", { qualification: { etat: "qualifiee", motif: null, decision: null } }),
    ]);
    expect(r.exclusions).toHaveLength(4);
    expect(constituerEnveloppeSite(r)).toMatchObject({ ok: true, enveloppe: {
      sources: [{ versionId: "publique", qualification: "qualifiee" }], reference: r, colorgram: { etat: "non-evaluee" },
    } });
  });

  it("reconstitue une référence à partir des seules provenances exactes et transmissibles", () => {
    const r = reference([version("v"), version("exclue", { droits: { ...droits, partage: "refuse" } })]);
    const p = provenanceDe(version("v", { attribution: "Attribution relue" }));
    const relecture = (provenance = p) => reconstituerReferenceSite(r, new Map([["v", provenance]]), []);
    const produit = relecture();
    expect(produit?.exclusions).toEqual([]);
    expect(r.exclusions).toHaveLength(1);
    expect(produit?.lectures).toMatchObject([{ methode: "proximite", parametres: { rayonM: 500 }, provenance: p }]);
    expect(produit?.empreinte).not.toBe(r.empreinte);
    expect(verifierEmpreinteReference(produit).ok).toBe(true);
    expect(relecture({ ...p, empreinte: "a".repeat(64) })).toBe(null);
    expect(relecture({ ...p, sourceId: "autre" })).toBe(null);
    expect(relecture({ ...p, droits: { ...droits, export: "inconnu" } })).toBe(null);
    const autreMethode = { ...r, lectures: [{ ...r.lectures[0]!, methode: "autre" }] };
    expect(reconstituerReferenceSite(autreMethode, new Map([["v", p]]), [])).toBe(null);
  });

  it("garde les bornes du rayon de proximité communes à la lecture et à sa référence", () => {
    const { min, max } = RAYONS_PROXIMITE;
    expect(rayonProximiteValide(min)).toBe(true);
    expect(rayonProximiteValide(max)).toBe(true);
    for (const valeur of [undefined, min - 1, max + 1, NaN, Infinity, String(min)]) {
      expect(rayonProximiteValide(valeur)).toBe(false);
    }
  });

  it("ne publie aucun style sans autorisation et refuse une palette invalide", () => {
    const appliquee = { ...originalColorgramPalette(), colors: [] };
    expect(constituerEnveloppeSite(reference([]), { appliquee, transmissible: false }))
      .toMatchObject({ ok: true, enveloppe: { sources: [], colorgram: { etat: "non-evaluee" } } });
    expect(constituerEnveloppeSite(reference(), { appliquee, transmissible: true }).ok).toBe(false);
  });

  it("refuse les formats inconnus et les deux niveaux d’altération", () => {
    const e = enveloppe();
    for (const v of [null, {}, e.reference, { ...e, format: "futur" }, { ...e, sources: [] },
      recalculer({ ...e, sources: [] }), recalculer({ ...e, reference: { ...e.reference, exclusions: [null] } }),
      recalculer({ ...e, colorgram: { etat: "appliquee", style: { ...resolvePalette(originalColorgramPalette()), styleRevision: "autre" } } }),
      recalculer({ ...e, colorgram: { etat: "non-evaluee", brouillon: true } })]) {
      expect(lireEnveloppeSite(v).ok).toBe(false);
    }
  });

  it("refuse les incohérences même après recalcul des empreintes", () => {
    const e = enveloppe();
    const l = e.reference.lectures[0]!;
    for (const p of [{ privee: true }, { droits: null }, { versionId: "autre" }, { empreinte: "autre" }]) {
      const r = recalculer({ ...e.reference, lectures: [{ ...l, provenance: { ...l.provenance, ...p } }] });
      expect(lireEnveloppeSite(recalculer({ ...e, reference: r })).ok).toBe(false);
    }
    const surcharge = recalculer({ ...e.reference, lectures: [{ ...l, nombre: 42 }] });
    expect(constituerEnveloppeSite(surcharge).ok).toBe(false);
    const entree = { ...e.reference.entree, point: { lon: 190, lat: 0 } };
    expect(constituerEnveloppeSite(recalculer({ ...e.reference, entree })).ok).toBe(false);
  });
});

describe("G25 — un format par contrat : enveloppe de site et référence d'étude Studio 05 ne se confondent pas", () => {
  it("l'enveloppe porte son propre format ; la référence Studio 05 garde geodata.reference-site/2", () => {
    expect(enveloppe().format).toBe("geodata.enveloppe-site/1");
    expect(FORMAT_ENVELOPPE_SITE).not.toBe(FORMAT_REFERENCE_SITE_ETUDE);
    expect(FORMAT_REFERENCE_SITE_ETUDE).toBe("geodata.reference-site/2");
  });
  it("chaque lecteur refuse le format de l'autre, y compris une enveloppe à l'ancien format", () => {
    const etude = { format: FORMAT_REFERENCE_SITE_ETUDE, lecture: reference(), perimetres: [] };
    expect(lireReferenceSiteCompatible(etude).format).toBe(FORMAT_REFERENCE_SITE_ETUDE);
    expect(lireEnveloppeSite(etude)).toEqual({ ok: false, erreur: "Format de site non pris en charge." });
    const e = enveloppe();
    expect(() => lireReferenceSiteCompatible(e)).toThrow();
    expect(lireEnveloppeSite(recalculer({ ...e, format: "geodata.reference-site/2" })).ok).toBe(false);
    expect(lireEnveloppeSite(e).ok).toBe(true);
  });
});

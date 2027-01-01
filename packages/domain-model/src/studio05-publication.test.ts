import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { lireContenuK5 } from "./contrat-etudes-studio-k5.js";
import {
  canoniqueSite, composerRapportSite, contenuCanoniqueSite, contenuK5DepuisSite, LIMITE_CARTES_IMPORTEES, LIMITE_RECIT_ABSENT,
  LIMITE_RESULTATS_SITE, LIMITE_ZONE_NON_MONTREE, limitesObligatoiresSite, memePublicationSite, publicationSitePourLecteur, publicationSiteSansZone, publierRapportSite, referenceK5PublicationSite,
  type RevisionScelleeSite,
} from "./studio05-publication.js";
import { resultatDepuisRatio } from "./studio05-resultat.js";
import { cleReferenceRecit, type CarteRecit } from "./studio05-recit.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const configuration = {
  schema: "studio05-brouillon/1",
  cadre: { nom: "Étude de recette", territoire: "Territoire", question: "Question ?", scenario: "B", phase: "Faisabilité" },
  revision: 3,
  references: [{ id: "v-1", titre: "Source déclarée", empreinte: "e1" }],
  poids: [10, 20, 30, 40], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
  recit: [],
};
const revision: RevisionScelleeSite = {
  etude: "7", etudeRevision: 2, projet: "p-1", configuration,
  sources: [{ id: "v-1", revision: "e1" }, { id: "v-site", revision: "e2" }],
};
const redaction = { conclusion: "Conclusion de l'auteur.", limites: ["Limite déclarée."] };

describe("Studio 05 · rapport et publication figée (ASP-L14b)", () => {
  it("compose depuis la révision scellée seulement, avec les limites obligatoires et sans nombre analytique", () => {
    const r = composerRapportSite(revision, redaction);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rapport).toEqual({
      format: "studio05.rapport-site/1", etude: "7", etudeRevision: 2, projet: "p-1",
      cadre: { nom: "Étude de recette", question: "Question ?", territoire: "Territoire", phase: "Faisabilité", scenario: "B" },
      referenceSite: null, contexteSite: null,
      sources: [{ id: "v-1", empreinte: "e1", titre: "Source déclarée" }, { id: "v-site", empreinte: "e2", titre: null }],
      recit: [],
      limites: { obligatoires: [LIMITE_RECIT_ABSENT, LIMITE_RESULTATS_SITE], declarees: ["Limite déclarée."] },
      conclusion: "Conclusion de l'auteur.",
      statuts: { examen: "non-examine", diffusion: "non-diffuse" },
    });
    expect(r.rapport.limites.obligatoires.map((l) => l.texte)).toEqual([
      "Récit absent : l’étude ne porte aucune carte de récit à référence enregistrée",
      "Résultats analytiques non cités : le récit ne cite aucun résultat de calcul enregistré",
    ]);
    // Les poids et l'état de présentation du brouillon ne sont pas des résultats : ils n'entrent pas dans le rapport.
    expect(JSON.stringify(r.rapport)).not.toContain("poids");
    // Reproductible : même contenu canonique.
    const r2 = composerRapportSite(structuredClone(revision), structuredClone(redaction));
    expect(r2.ok && contenuCanoniqueSite(r2.rapport)).toBe(contenuCanoniqueSite(r.rapport));
  });

  it("ne publie de la référence du site que le manifeste de ses lectures, et l'origine d'un périmètre sans le site privé", () => {
    const lecture = {
      format: "geodata.reference-site/1", constitueeLe: "2026-12-22T10:00:00.000Z",
      entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 7.1234567, lat: 46.7654321 },
        geometrie: { type: "Point", coordinates: [7.1234567, 46.7654321] } },
      lectures: [{ rubrique: "terrain", versionId: "v-site", empreinteVersion: "e2", methode: "m", parametres: { lon: 7.1234567 },
        provenance: { versionId: "v-site", empreinte: "e2" } }],
      exclusions: [], empreinte: "a".repeat(64),
    };
    const v2 = { format: "geodata.reference-site/2", lecture, perimetres: [{ id: "z", revision: "1", role: "zone-etude",
      geometrie: { repere: "geographic", type: "Polygon", coordinates: [[[7.1234567, 46.7654321]]] }, qualification: "q", source: { id: "v-site", revision: "e2" } }] };
    const contexteSite = {
      format: "fadi.site-context/1", site: { id: "s-1", revision: "4" }, transformations: [],
      perimetres: [{ role: "zone-etude", geometrie: { id: "s-1", revision: "4" }, repere: { type: "geographic", crs: "OGC:CRS84" },
        surfaceDeclaree: null, surfaceMesuree: null, estimee: true, origine: { genre: "kml", geometrie: { id: "prive-9", revision: "3" } } }],
    };
    const manifeste = { format: "studio05.manifeste-lectures/1", lectures: [{ rubrique: "terrain", versionId: "v-site", empreinteVersion: "e2" }] };
    for (const referenceSite of [lecture, v2]) {
      const r = composerRapportSite({ ...revision, configuration: { ...configuration, schema: "studio05-brouillon/2", contexteSite, referenceSite } }, redaction);
      if (!r.ok) throw new Error(r.refus);
      expect(r.rapport.referenceSite).toEqual(manifeste);
      expect(r.rapport.contexteSite?.perimetres[0]?.origine).toEqual({ genre: "kml" });
      const texte = contenuCanoniqueSite(r.rapport);
      expect(texte).not.toMatch(/7\.12|46\.76|prive-9|entree|parametres/);
    }
    const illisible = { ...revision, configuration: { ...configuration, referenceSite: { format: "geodata.reference-site/1" } } };
    expect(composerRapportSite(illisible, redaction)).toEqual({ ok: false, refus: "reference-site-illisible" });
  });

  it("porte la zone d'étude par son nom et sa surface seulement, et retire du contexte les périmètres de zones GeoData", () => {
    const contexteSite = {
      format: "fadi.site-context/1", site: { id: "s-1", revision: "4" }, transformations: [],
      perimetres: [
        { role: "parcelle-juridique", geometrie: { id: "s-1", revision: "4" }, repere: { type: "cadastral", crs: "EPSG:26191", unite: "m" },
          surfaceDeclaree: null, surfaceMesuree: null },
        { role: "zone-etude", geometrie: { id: "zone-privee-7", revision: "3" }, repere: { type: "geographic", crs: "OGC:CRS84" },
          surfaceDeclaree: null, surfaceMesuree: { m2: 1234.56, source: { id: "zone-privee-7", revision: "3" } } },
      ],
    };
    const avecZone = { ...revision, configuration: { ...configuration, schema: "studio05-brouillon/2", contexteSite },
      zoneEtude: { nom: "Zone nord", surfaceM2: 1235 } };
    const r = composerRapportSite(avecZone, redaction);
    if (!r.ok) throw new Error(r.refus);
    expect(r.rapport.zoneEtude).toEqual({ nom: "Zone nord", surfaceM2: 1235 });
    expect(r.rapport.contexteSite?.perimetres.map((p) => p.role)).toEqual(["parcelle-juridique"]);
    expect(contenuCanoniqueSite(r.rapport)).not.toContain("zone-privee-7");
    const empreinte = sha(contenuCanoniqueSite(r.rapport));
    expect(publierRapportSite(r.rapport, empreinte, sha).ok).toBe(true);
    for (const zoneEtude of [{ nom: "", surfaceM2: 1 }, { nom: "Z", surfaceM2: 1.5 }, { nom: "Z", surfaceM2: -1 },
      { nom: "Z", surfaceM2: 1, forme: [] }] as never[])
      expect(composerRapportSite({ ...avecZone, zoneEtude }, redaction)).toEqual({ ok: false, refus: "zone-etude-invalide" });
    expect(composerRapportSite({ ...avecZone, zoneEtude: { nom: "Z", surfaceM2: null } }, redaction).ok).toBe(true);
    // Sans zone d'étude : aucune clé ajoutée, le contenu canonique d'avant ne change pas.
    const sans = composerRapportSite(revision, redaction);
    expect(sans.ok && "zoneEtude" in sans.rapport).toBe(false);
  });

  it("refuse une révision invalide, une rédaction invalide ou un texte non stockable", () => {
    expect(composerRapportSite({ ...revision, configuration: { schema: "x" } }, redaction)).toEqual({ ok: false, refus: "configuration-invalide" });
    expect(composerRapportSite({ ...revision, etudeRevision: 0 }, redaction)).toEqual({ ok: false, refus: "reference-invalide" });
    expect(composerRapportSite({ ...revision, projet: "" }, redaction)).toEqual({ ok: false, refus: "reference-invalide" });
    expect(composerRapportSite({ ...revision, sources: [{ id: "a", revision: "1" }, { id: "a", revision: "2" }] }, redaction)).toEqual({ ok: false, refus: "sources-invalides" });
    expect(composerRapportSite(revision, { ...redaction, conclusion: "" })).toEqual({ ok: false, refus: "conclusion-invalide" });
    expect(composerRapportSite(revision, { ...redaction, limites: ["x".repeat(2001)] })).toEqual({ ok: false, refus: "limite-invalide" });
    expect(composerRapportSite(revision, { ...redaction, limites: Array(21).fill("x") })).toEqual({ ok: false, refus: "limite-invalide" });
    expect(composerRapportSite(revision, { ...redaction, conclusion: "a\uD800b" })).toEqual({ ok: false, refus: "rapport-non-serialisable" });
    expect(composerRapportSite(revision, { ...redaction, conclusion: "a\u0000b" })).toEqual({ ok: false, refus: "conclusion-invalide" });
  });

  it("fige la publication sur l'empreinte de son contenu canonique, et refuse une empreinte ou un rapport altérés", () => {
    const r = composerRapportSite(revision, redaction);
    if (!r.ok) throw new Error("rapport");
    const empreinte = sha(contenuCanoniqueSite(r.rapport));
    const p = publierRapportSite(JSON.parse(JSON.stringify(r.rapport)), empreinte, sha);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(Object.isFrozen(p.publication.rapport.cadre)).toBe(true);
    expect(p.publication).toMatchObject({ format: "studio05.publication-site/1", etude: "7", etudeRevision: 2, projet: "p-1", empreinte });
    expect(publierRapportSite(r.rapport, "0".repeat(64), sha)).toEqual({ ok: false, refus: "empreinte-divergente" });
    expect(publierRapportSite(r.rapport, "pas-une-empreinte", sha)).toEqual({ ok: false, refus: "empreinte-invalide" });
    const altere = { ...r.rapport, cadre: { ...r.rapport.cadre, nom: "Autre" } };
    expect(publierRapportSite(altere, empreinte, sha)).toEqual({ ok: false, refus: "empreinte-divergente" });
    const sansLimite = { ...r.rapport, limites: { ...r.rapport.limites, obligatoires: [] } };
    expect(publierRapportSite(sansLimite, sha(canoniqueSite(sansLimite)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
    const examine = { ...r.rapport, statuts: { examen: "accepte", diffusion: "non-diffuse" } };
    expect(publierRapportSite(examine, sha(canoniqueSite(examine)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
  });

  it("cite les cartes de récit relues, dans l'ordre de l'auteur, et jamais les cartes du prototype (ASP-L14b2)", () => {
    const diagramme = { format: "geospatial-diagram/1" as const, id: "gdd_1", revision: 3, zone: { id: "z1", revision: 1 }, empreinte: "a".repeat(64) };
    const carte = (id: string, reference: CarteRecit["reference"]): CarteRecit => ({
      format: "studio05-recit/2", id, titre: `Carte ${id}`, legende: "Texte de l'auteur.", mode: "Environnemental", vue: "Perspective", reference,
    });
    const c2 = carte("c2", { genre: "situation", zone: { id: "z1", revision: 2 } });
    const c1 = carte("c1", { genre: "diagramme", diagramme });
    const importee = { titre: "Sources et qualité", mode: "Environnemental", vue: "Perspective" };
    const avecRecit = { ...revision, configuration: { ...configuration, recit: [c2, importee, c1] } };
    const relues = new Set([cleReferenceRecit(c1.reference), cleReferenceRecit(c2.reference)]);
    const r = composerRapportSite(avecRecit, redaction, relues);
    if (!r.ok) throw new Error(r.refus);
    expect(r.rapport.recit).toEqual([c2, c1]);
    expect(r.rapport.limites.obligatoires).toEqual([LIMITE_CARTES_IMPORTEES, LIMITE_RESULTATS_SITE]);
    expect(JSON.stringify(r.rapport)).not.toContain("Sources et qualité");
    // Une référence non relue par le serveur n'est jamais citée : le rapport est refusé.
    expect(composerRapportSite(avecRecit, redaction, new Set([cleReferenceRecit(c1.reference)]))).toEqual({ ok: false, refus: "recit-non-relu" });
    expect(composerRapportSite(avecRecit, redaction)).toEqual({ ok: false, refus: "recit-non-relu" });
    // Relu tel quel une fois figé ; un récit ou des limites altérés ne se figent pas.
    const empreinte = sha(contenuCanoniqueSite(r.rapport));
    expect(publierRapportSite(JSON.parse(JSON.stringify(r.rapport)), empreinte, sha).ok).toBe(true);
    const sansLimiteRecit = { ...r.rapport, recit: [], limites: { ...r.rapport.limites, obligatoires: [LIMITE_RESULTATS_SITE] } };
    expect(publierRapportSite(sansLimiteRecit, sha(canoniqueSite(sansLimiteRecit)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
    const recitAltere = { ...r.rapport, recit: [importee] };
    expect(publierRapportSite(recitAltere, sha(canoniqueSite(recitAltere)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
    const doublon = { ...r.rapport, recit: [c1, c1] };
    expect(publierRapportSite(doublon, sha(canoniqueSite(doublon)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
    expect(limitesObligatoiresSite(2, 0)).toEqual([LIMITE_RESULTATS_SITE]);
  });

  it("cite une carte « résultat » relue et retire alors la limite sur les résultats (ASP-L14b3)", () => {
    const carte: CarteRecit = {
      format: "studio05-recit/2", id: "c-res", titre: "", legende: "", mode: "Environnemental", vue: "Perspective",
      reference: { genre: "resultat", resultat: { id: "00000000-0000-4000-8000-000000000001", revision: "1" },
        representation: { id: "00000000-0000-4000-8000-000000000002", revision: "1" } },
    };
    const avecResultat = { ...revision, configuration: { ...configuration, recit: [carte] } };
    expect(composerRapportSite(avecResultat, redaction)).toEqual({ ok: false, refus: "recit-non-relu" });
    const relues = new Set([cleReferenceRecit(carte.reference)]);
    // Relu mais sans ses valeurs : rien n'est publié.
    expect(composerRapportSite(avecResultat, redaction, relues)).toEqual({ ok: false, refus: "recit-non-relu" });
    const resultat = resultatDepuisRatio({
      resultatId: "00000000-0000-4000-8000-000000000001", etude: { id: "7", revision: "2" }, executionId: "e-1", empreinteEntrees: "a".repeat(64),
      entrees: { zone: { id: "zone-privee", revision: 1 }, couche: { id: "couche-1", version: "gdver_1", empreinte: "b".repeat(64) } },
      mesure: { etat: "mesure", numerateurM2: 25, denominateurM2: 100, nonClasseM2: 75, pourcentage: 25 }, limites: ["Limite de la méthode."],
    });
    const resultats = new Map([[resultat.resultat.id, { resultat, mesureLe: "2026-12-22T15:00:00.000Z", periode: "2024" }]]);
    const r = composerRapportSite(avecResultat, redaction, relues, resultats);
    if (!r.ok) throw new Error(r.refus);
    expect(r.rapport.recit).toEqual([carte]);
    // ASP-L16-7 : valeurs, unités, méthode, date et limites figées ; ni la zone ni une position.
    expect(r.rapport.resultats).toEqual([{
      carte: "c-res", resultat: { id: "00000000-0000-4000-8000-000000000001", revision: "1" },
      methode: { id: "emprise-couche-sur-perimetre", revision: "1" }, projection: "EPSG:6933", mesureLe: "2026-12-22T15:00:00.000Z",
      sources: [{ id: "gdver_1", revision: "b".repeat(64) }],
      valeurs: [{ grandeur: "pourcentage", unite: "%", valeur: 25 }, { grandeur: "numerateur", unite: "m2", valeur: 25 },
        { grandeur: "denominateur", unite: "m2", valeur: 100 }, { grandeur: "non-classe", unite: "m2", valeur: 75 }],
      limites: ["Limite de la méthode."], perimetre: "zone-etude", periode: "2024", couverture: null,
    }]);
    expect(JSON.stringify(r.rapport)).not.toContain("zone-privee");
    const relit = (rapport: unknown) => publierRapportSite(rapport, sha(canoniqueSite(rapport)), sha);
    // Une mesure illisible reste absente ; une publication d'avant, sans résultats figés, reste lisible.
    const illisible = composerRapportSite(avecResultat, redaction, relues,
      new Map([[resultat.resultat.id, { resultat: { ...resultat, valeurs: resultat.valeurs.slice(1) }, mesureLe: "2026-12-22T15:00:00.000Z", periode: null }]]));
    expect(illisible.ok && illisible.rapport.resultats?.[0]?.valeurs).toBeNull();
    expect(illisible.ok && relit(illisible.rapport).ok).toBe(true);
    const { resultats: figes, ...ancien } = r.rapport;
    expect(relit(ancien).ok).toBe(true);
    // Un résultat figé suit sa carte : retiré, d'une autre carte ou complété d'un champ, il refuse la publication.
    for (const altere of [[], [{ ...figes![0], carte: "autre" }], [{ ...figes![0], zone: "zone-privee" }], [{ ...figes![0], valeurs: [] }],
      [{ ...figes![0], perimetre: "contexte" }], [{ ...figes![0], periode: "" }], [{ ...figes![0], couverture: 2 }]]) {
      expect(relit({ ...ancien, resultats: altere })).toEqual({ ok: false, refus: "rapport-invalide" });
    }
    expect(r.rapport.limites.obligatoires).toEqual([]);
    expect(publierRapportSite(JSON.parse(JSON.stringify(r.rapport)), sha(contenuCanoniqueSite(r.rapport)), sha).ok).toBe(true);
    // La limite sur les résultats ne peut pas être ajoutée ni retirée à tort une fois figée.
    const avecLimite = { ...r.rapport, limites: { ...r.rapport.limites, obligatoires: [LIMITE_RESULTATS_SITE] } };
    expect(publierRapportSite(avecLimite, sha(canoniqueSite(avecLimite)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
    expect(limitesObligatoiresSite(1, 0, 1)).toEqual([]);
    expect(limitesObligatoiresSite(0, 1, 0)).toEqual([LIMITE_RECIT_ABSENT, LIMITE_CARTES_IMPORTEES, LIMITE_RESULTATS_SITE]);
  });

  it("canonise les clés dans l'ordre, quel que soit l'ordre d'écriture", () => {
    expect(canoniqueSite({ b: 1, a: [{ d: 2, c: null }] })).toBe('{"a":[{"c":null,"d":2}],"b":1}');
  });
});

describe("Studio 05 · contenu K5 d'une publication (ASP-L14c)", () => {
  const r = composerRapportSite(revision, redaction);
  if (!r.ok) throw new Error("rapport");
  const p = publierRapportSite(r.rapport, sha(contenuCanoniqueSite(r.rapport)), sha);
  if (!p.ok) throw new Error("publication");
  const pub = p.publication;
  const portee = { dossier: "p-1", projetStudio: "p-1" };

  it("désigne la publication par des identifiants préfixés, et la conclusion de l'auteur avec son empreinte", () => {
    expect(referenceK5PublicationSite(pub, "12")).toEqual({ projet: "p-1", etude: "s05-7", variante: "12", revision: "2" });
    const c = contenuK5DepuisSite(pub, "12", { id: "conclusion-12", empreinte: sha(redaction.conclusion) }, portee, "s05-3");
    expect(c).toEqual({ ok: true, contenu: {
      decision: "s05-3", dossier: "p-1", projetStudio: "p-1",
      etudes: [{ ref: { projet: "p-1", etude: "s05-7", variante: "12", revision: "2" }, empreinte: pub.empreinte }],
      conclusions: [{ id: "conclusion-12", source: { projet: "p-1", etude: "s05-7", variante: "12", revision: "2" }, texte: redaction.conclusion, empreinte: sha(redaction.conclusion) }],
    } });
    if (!c.ok) return;
    expect(memePublicationSite(pub, "12", c.contenu)).toBe(true);
    expect(memePublicationSite(pub, "13", c.contenu)).toBe(false);
  });

  it("refuse une autre portée, une conclusion absente ou une empreinte invalide", () => {
    expect(contenuK5DepuisSite(pub, "12", null, { dossier: "p-2", projetStudio: "p-2" }, "s05-3")).toEqual({ ok: false, refus: "portee-divergente" });
    expect(contenuK5DepuisSite(pub, "12", null, { dossier: "p-1", projetStudio: "p-2" }, "s05-3")).toEqual({ ok: false, refus: "portee-divergente" });
    expect(contenuK5DepuisSite(pub, "12", { id: "c", empreinte: "x" }, portee, "s05-3")).toEqual({ ok: false, refus: "empreinte-invalide" });
    const sans = composerRapportSite(revision, { conclusion: null, limites: [] });
    if (!sans.ok) throw new Error("rapport");
    const ps = publierRapportSite(sans.rapport, sha(contenuCanoniqueSite(sans.rapport)), sha);
    if (!ps.ok) throw new Error("publication");
    expect(contenuK5DepuisSite(ps.publication, "12", { id: "c", empreinte: sha("x") }, portee, "s05-3")).toEqual({ ok: false, refus: "conclusion-absente" });
  });

  it("n'est lu par le contrat K5 que sous une décision approuvée portant les mêmes références", () => {
    const c = contenuK5DepuisSite(pub, "12", null, portee, "s05-3");
    if (!c.ok) throw new Error("contenu");
    const identite = <T,>(x: T) => structuredClone(x);
    const droits = { auteur: identite, destinataire: identite };
    const decision = { id: "s05-3", ...portee, etudes: c.contenu.etudes, conclusions: [] };
    expect(lireContenuK5(c.contenu, portee, { ...decision, etat: "approuvee" }, droits).ok).toBe(true);
    expect(lireContenuK5(c.contenu, portee, { ...decision, etat: "non-validee" }, droits).ok).toBe(false);
    expect(lireContenuK5(c.contenu, portee, { ...decision, etat: "retiree" }, droits).ok).toBe(false);
  });
});

describe("E66 · zone d'étude lue par un autre compte que l'auteur", () => {
  const repere = { type: "geographic", crs: "OGC:CRS84" } as const;
  const perimetre = (role: "parcelle-juridique" | "zone-etude" | "contexte" | "comparaison", id: string) => ({
    role, geometrie: { id, revision: "7" }, repere, surfaceDeclaree: null, surfaceMesuree: { m2: 1234.5, source: { id, revision: "7" } },
  });
  const carte = (id: string, reference: unknown) => ({ format: "studio05-recit/2", id, titre: id, legende: "", mode: "Environnemental", vue: "Plan 2D", reference });
  const publicationDe = (perimetres: unknown[], recit: unknown[]) => ({
    format: "studio05.publication-site/1", etude: "5", etudeRevision: 1, projet: "p", empreinte: "a".repeat(64),
    rapport: {
      contexteSite: perimetres.length ? { format: "fadi.site-context/1", site: { id: "site-1", revision: "1" }, perimetres, transformations: [] } : null,
      recit, limites: { obligatoires: [LIMITE_RESULTATS_SITE], declarees: ["Limite déclarée."] },
    },
  }) as unknown as Parameters<typeof publicationSiteSansZone>[0];

  it("retire identifiant, révision et surface des zones, garde la parcelle et le contour estimé, et l'écrit", () => {
    const parcelle = perimetre("parcelle-juridique", "parcelle"), estime = { ...perimetre("zone-etude", "contour"), estimee: true };
    const lue = publicationSiteSansZone(publicationDe(
      [parcelle, estime, perimetre("zone-etude", "zone-privee"), perimetre("contexte", "zone-privee"), perimetre("comparaison", "zone-privee")],
      [carte("plan", { genre: "diagramme", diagramme: { format: "geospatial-diagram/1", id: "d-1", revision: 3, zone: { id: "zone-privee", revision: 7 }, empreinte: "b".repeat(64) } }),
        carte("situation", { genre: "situation", zone: { id: "zone-privee", revision: 7 } })]));
    expect(lue).toMatchObject({ zoneRetiree: true, empreinteControlee: true, empreinte: "a".repeat(64), rapport: { contexteSite: { perimetres: [parcelle, estime] } } });
    expect(JSON.stringify(lue)).not.toContain("zone-privee");
    expect(lue.rapport.recit.map((c) => c.reference)).toEqual([
      { genre: "diagramme", diagramme: { format: "geospatial-diagram/1", id: "d-1", revision: 3, empreinte: "b".repeat(64) } }, { genre: "situation" }]);
    expect(lue.rapport.limites).toEqual({ obligatoires: [LIMITE_RESULTATS_SITE, LIMITE_ZONE_NON_MONTREE], declarees: ["Limite déclarée."] });
  });

  it("rend telle quelle une publication qui ne désigne aucune zone", () => {
    const p = publicationDe([perimetre("parcelle-juridique", "parcelle")], [carte("r", { genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "x", revision: "1" } })]);
    expect(publicationSiteSansZone(p)).toBe(p);
  });

  const diagrammeCite = carte("plan", { genre: "diagramme", diagramme: { format: "geospatial-diagram/1", id: "d-1", revision: 3, zone: { id: "zone-privee", revision: 7 }, empreinte: "b".repeat(64) } });
  const avecZoneFigee = () => {
    const p = publicationDe([], [diagrammeCite]);
    const valeurs = [{ grandeur: "pourcentage", valeur: 40, unite: "%" }, { grandeur: "denominateur", valeur: 1235, unite: "m2" }];
    return { ...p, rapport: { ...p.rapport, zoneEtude: { nom: "Zone nord", surfaceM2: 1235 }, resultats: [{ carte: "r", valeurs }, { carte: "s", valeurs: null }] } } as unknown as typeof p;
  };
  const LIMITES_LUES = (p: ReturnType<typeof publicationSitePourLecteur>) => p.rapport.limites.obligatoires.map((l) => l.code);

  it("nom et surface figés : lus par qui peut exporter, sans identifiant de zone", () => {
    const lue = publicationSitePourLecteur(avecZoneFigee(), { auteur: false, exporte: true });
    expect(lue.rapport).toHaveProperty("zoneEtude", { nom: "Zone nord", surfaceM2: 1235 });
    expect(JSON.stringify(lue)).not.toContain("zone-privee");
    expect(lue.rapport.resultats).toEqual(avecZoneFigee().rapport.resultats);
    expect(LIMITES_LUES(lue)).toEqual([LIMITE_RESULTATS_SITE.code]);
  });

  it("nom et surface figés : sans droit d'export, ni nom, ni surface, pas même par une mesure", () => {
    const lue = publicationSitePourLecteur(avecZoneFigee(), { auteur: false, exporte: false });
    expect(lue.rapport).not.toHaveProperty("zoneEtude");
    expect(JSON.stringify(lue)).not.toMatch(/Zone nord|1235|zone-privee/);
    expect(lue.rapport.resultats?.map((r) => r.valeurs)).toEqual([[{ grandeur: "pourcentage", valeur: 40, unite: "%" }], null]);
    expect(LIMITES_LUES(lue)).toEqual([LIMITE_RESULTATS_SITE.code, LIMITE_ZONE_NON_MONTREE.code]);
  });

  it.each([true, false])("zone désignée sans nom ni surface figés : non montrée à tout autre que l'auteur (export : %s)", (exporte) => {
    const p = publicationDe([perimetre("zone-etude", "zone-privee")], [diagrammeCite]);
    const lue = publicationSitePourLecteur(p, { auteur: false, exporte });
    expect(lue.rapport).not.toHaveProperty("zoneEtude");
    expect(JSON.stringify(lue)).not.toMatch(/zone-privee|1234/);
    expect(LIMITES_LUES(lue)).toEqual([LIMITE_RESULTATS_SITE.code, LIMITE_ZONE_NON_MONTREE.code]);
  });

  it("rend l'original à l'auteur, et à tous une publication sans zone", () => {
    const p = avecZoneFigee(), ancienne = publicationDe([perimetre("zone-etude", "zone-privee")], []), sans = publicationDe([], []);
    for (const exporte of [true, false]) {
      expect(publicationSitePourLecteur(p, { auteur: true, exporte })).toBe(p);
      expect(publicationSitePourLecteur(ancienne, { auteur: true, exporte })).toBe(ancienne);
      expect(publicationSitePourLecteur(sans, { auteur: false, exporte })).toBe(sans);
    }
  });
});

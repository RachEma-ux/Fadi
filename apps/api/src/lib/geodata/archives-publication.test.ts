import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { Executeur } from "./archive-fichiers.js";
import { lireArchivesDeclarees, motifArchivesPublication, verifierAncrageManifeste } from "./archives-publication.js";

const fiche = { fichier: "donnees/temoin-source.json", empreinte: "a".repeat(64) };
const controles = { ok: true, archives: { brut: fiche } };
const conforme = { chemin: fiche.fichier, empreinte: fiche.empreinte, calculee: fiche.empreinte };

function archive(rows: object[]) {
  const query = vi.fn().mockResolvedValue({ rows });
  return { query, db: { query } as unknown as Executeur };
}

function piece(nom: string, contenu = nom) {
  return { fichier: `donnees/${nom}`, empreinte: createHash("sha256").update(contenu).digest("hex") };
}

const manifesteOsm = {
  format: "geodata-osm-contexte/2",
  sourceRegistre: "GL-OSM",
  archives: {
    brutBati: piece("bati-osm.json"),
    brutVoirie: piece("voirie-osm.json"),
    manifesteFournisseur: piece("manifeste-fournisseur.md"),
    requeteBati: piece("bati-requete.overpassql"),
    requeteVoirie: piece("voirie-requete.overpassql"),
  },
  sommesFournisseur: piece("sha256sums.txt"),
};

function preuvesOsm(complement: Record<string, ReturnType<typeof piece>> = {}, texte?: string) {
  const manifeste = { ...manifesteOsm, archives: { ...manifesteOsm.archives, ...complement } };
  const contenu = texte ?? JSON.stringify(manifeste);
  const manifesteNormalise = piece("manifeste-normalise.json", contenu);
  const archives = {
    ...manifeste.archives,
    inventaireFournisseur: manifeste.sommesFournisseur,
    manifesteNormalise,
  };
  const lignes = Object.values(archives).map(preuve => ({
    chemin: preuve.fichier,
    empreinte: preuve.empreinte,
    calculee: preuve.empreinte,
    manifeste: preuve.fichier === manifesteNormalise.fichier ? Buffer.from(contenu, "utf8") : null,
  }));
  return { archives, lignes };
}

describe("preuves d'archive d'une publication GeoData", () => {
  it("laisse passer une version antérieure sans inventaire de pièces", async () => {
    const { db, query } = archive([]);
    await expect(motifArchivesPublication(db, { ok: true })).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it("valide le chemin, l'empreinte et l'unicité à la préparation", () => {
    expect(lireArchivesDeclarees(controles.archives)).toEqual(controles.archives);
    for (const inventaire of [{}, { brut: { ...fiche, fichier: "donnees/../autre" } }, { brut: fiche, autre: fiche }]) {
      expect(() => lireArchivesDeclarees(inventaire)).toThrow("Inventaire des pièces source invalide.");
    }
  });

  it("lie le manifeste déclaré à celui du GeoJSON importé", () => {
    const archives = { manifesteNormalise: fiche };
    const geojson = { provenanceGeoData: { manifesteSha256: fiche.empreinte } };
    expect(verifierAncrageManifeste(geojson, archives)).toBe(fiche.empreinte);
    expect(verifierAncrageManifeste({}, undefined)).toBeUndefined();
    expect(() => verifierAncrageManifeste(geojson, undefined)).toThrow(/diffère/);
    expect(() => verifierAncrageManifeste({}, archives)).toThrow(/diffère/);
    expect(() => verifierAncrageManifeste(geojson, { manifesteNormalise: { ...fiche, empreinte: "b".repeat(64) } })).toThrow(/diffère/);
  });

  it("ne publie pas sur un inventaire déclaré invalide", async () => {
    const { db, query } = archive([conforme]);
    await expect(motifArchivesPublication(db, { ok: true, archives: null })).resolves.toMatch(/invalide/);
    expect(query).not.toHaveBeenCalled();
  });

  it("verrouille les archives actives et compare leur contenu à l'inventaire préparé", async () => {
    const { db, query } = archive([conforme]);
    await expect(motifArchivesPublication(db, controles)).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("encode(sha256(contenu), 'hex')"), [[fiche.fichier], null]);
    expect(query.mock.calls[0]?.[0]).toContain("retire_le IS NULL");
    expect(query.mock.calls[0]?.[0]).toContain("FOR SHARE");
  });

  it("motive une pièce absente ou retirée et une divergence des octets ou de l'empreinte enregistrée", async () => {
    await expect(motifArchivesPublication(archive([]).db, controles)).resolves.toMatch(/absente ou retirée/);
    for (const divergence of [{ ...conforme, calculee: "b".repeat(64) }, { ...conforme, empreinte: "b".repeat(64) }]) {
      await expect(motifArchivesPublication(archive([divergence]).db, controles)).resolves.toMatch(/Empreinte.*différente/);
    }
  });
});

describe("inventaire attesté de la publication GL-OSM", () => {
  it("valide l'inventaire complet à partir des octets du manifeste verrouillé", async () => {
    const { archives, lignes } = preuvesOsm();
    const { db, query } = archive(lignes);
    await expect(motifArchivesPublication(db, {
      ok: true, archives, manifesteSha256: archives.manifesteNormalise.empreinte,
    })).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/CASE\s+WHEN\s+chemin\s*=\s*\$2/i),
      [Object.values(archives).map(preuve => preuve.fichier), archives.manifesteNormalise.fichier],
    );
    expect(query.mock.calls[0]?.[0]).toContain("FOR SHARE");
  });

  it.each(["absente", "différente"] as const)(
    "refuse avant la lecture des archives une pièce manifeste %s de l'ancre de préparation",
    async etat => {
      const { archives, lignes } = preuvesOsm();
      const { manifesteNormalise, ...originaux } = archives;
      const dossier = etat === "absente" ? originaux : {
        ...originaux, manifesteNormalise: piece("autre-manifeste-normalise.json"),
      };
      const { db, query } = archive(lignes);
      await expect(motifArchivesPublication(db, {
        ok: true, archives: dossier, manifesteSha256: manifesteNormalise.empreinte,
      })).resolves.toBe("Pièce manifeste normalisé absente ou différente de l’empreinte attestée.");
      expect(query).not.toHaveBeenCalled();
    },
  );

  it("prend aussi en compte un rôle déclaré dans un autre manifeste valide", async () => {
    const { archives, lignes } = preuvesOsm({ noticeFournisseur: piece("notice.md") });
    await expect(motifArchivesPublication(archive(lignes).db, { ok: true, archives })).resolves.toBeNull();
  });

  it.each(["brutVoirie", "inventaireFournisseur"] as const)(
    "motive le refus d'une fiche incomplète sans %s",
    async role => {
      const { archives, lignes } = preuvesOsm();
      const { [role]: omise, ...partielles } = archives;
      const presentes = lignes.filter(ligne => ligne.chemin !== omise.fichier);
      await expect(motifArchivesPublication(archive(presentes).db, { ok: true, archives: partielles }))
        .resolves.toBe(`Inventaire des pièces source incomplet : rôle absent du dossier (${role}).`);
    },
  );

  it.each([
    { champ: "chemin", autreEdition: piece("autre-edition-voirie-osm.json", "voirie-osm.json") },
    { champ: "empreinte", autreEdition: piece("voirie-osm.json", "une édition différente") },
  ])("motive le refus d'un $champ différent de celui attesté", async ({ autreEdition }) => {
    const { archives, lignes } = preuvesOsm();
    const fiche = { ...archives, brutVoirie: autreEdition };
    const presentes = lignes.map(ligne => ligne.chemin === archives.brutVoirie.fichier ? {
      ...ligne, chemin: autreEdition.fichier, empreinte: autreEdition.empreinte, calculee: autreEdition.empreinte,
    } : ligne);
    await expect(motifArchivesPublication(archive(presentes).db, { ok: true, archives: fiche }))
      .resolves.toBe("Pièce source différente de celle du manifeste (brutVoirie).");
  });

  it("motive le refus d'un rôle supplémentaire absent du manifeste", async () => {
    const { archives, lignes } = preuvesOsm();
    const note = piece("note-de-banc.md");
    const presentes = [...lignes, {
      chemin: note.fichier, empreinte: note.empreinte, calculee: note.empreinte, manifeste: null,
    }];
    await expect(motifArchivesPublication(archive(presentes).db, { ok: true, archives: { ...archives, note } }))
      .resolves.toBe("Inventaire des pièces source différent de celui du manifeste : rôle supplémentaire.");
  });

  it.each([
    { cas: "illisible", texte: "{", motif: "Manifeste normalisé illisible." },
    {
      cas: "de format différent",
      texte: JSON.stringify({ ...manifesteOsm, format: "geodata-osm-contexte/1" }),
      motif: "Inventaire du manifeste normalisé invalide.",
    },
  ])("motive le refus d'un manifeste $cas", async ({ texte, motif }) => {
    const { archives, lignes } = preuvesOsm({}, texte);
    await expect(motifArchivesPublication(archive(lignes).db, { ok: true, archives }))
      .resolves.toBe(motif);
  });
});

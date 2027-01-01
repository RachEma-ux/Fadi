import { isDeepStrictEqual } from "node:util";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import type { ConfigurationStudio05, ContexteSiteStudio05 } from "@parcours/domain-model";
import { studio05Router } from "./analyse-sites-etudes.js";

const transport = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));
vi.mock("../db/client.js", () => ({
  pool: { connect: async () => transport },
}));
vi.mock("../middleware/require-auth.js", () => ({
  requireAuth: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, { user: { id: req.header("x-compte-test") ?? "proprietaire" } });
    next();
  },
}));

const etudes = "/studio05/api/studies";
const app = express().use(express.json()).use(etudes, studio05Router);
const compte = request(app);
const site = { id: "site-historique", revision: "5" };
const zone = { id: "zone-independante", revision: "3" };
const source = { id: "source-autorisee", revision: "empreinte" };
/** Noms servis à côté de la configuration, à la seule consultation du propriétaire. */
const nomsContexte = { [site.id]: "Site témoin", [zone.id]: "Zone témoin" };
const qualification = { etat: "non évaluée", motif: "unite_absente", uniteRecue: null } as const;
const geometrie = { id: site.id, revision: "1" };
const parcelle = {
  role: "parcelle-juridique",
  geometrie,
  repere: { type: "cadastral", crs: "EPSG:26191", unite: "m" },
  surfaceDeclaree: null,
  surfaceMesuree: { m2: 200, source: geometrie },
} satisfies ContexteSiteStudio05["perimetres"][number];
const zoneScellee = {
  role: "zone-etude",
  geometrie: zone,
  repere: { type: "geographic", crs: "OGC:CRS84" },
  surfaceDeclaree: null,
  surfaceMesuree: { m2: 253, source: zone },
} satisfies ContexteSiteStudio05["perimetres"][number];
const transformationZone = {
  depuis: zoneScellee.repere, vers: { type: "local", origine: zone, unite: "m" },
  methode: { id: "transformation-zone", revision: "1" },
} satisfies ContexteSiteStudio05["transformations"][number];
const transformationCadastre = {
  depuis: parcelle.repere, vers: zoneScellee.repere,
  methode: { id: "transformation-cadastre", revision: "1" },
} satisfies ContexteSiteStudio05["transformations"][number];

function configuration(contexteSite?: ContexteSiteStudio05): ConfigurationStudio05 {
  return {
    schema: contexteSite ? "studio05-brouillon/2" : "studio05-brouillon/1",
    ...(contexteSite ? { contexteSite } : {}),
    cadre: { nom: "Étude scellée", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
    revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true,
    mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
    recit: [],
  };
}

function chargerRevisions(unite: string | undefined, creationId?: string) {
  const contexte: Omit<ContexteSiteStudio05, "perimetres"> = { format: "fadi.site-context/1", site, transformations: [] };
  const avecZone = configuration({
    ...contexte, perimetres: [parcelle, zoneScellee], transformations: [transformationCadastre, transformationZone],
  });
  const sansZone = configuration({ ...contexte, perimetres: [parcelle] });
  const dejaQualifiee = configuration({ ...contexte, perimetres: [], qualificationParcelle: qualification });
  const brouillon = { ...configuration(), extension: { note: "Conservée" } };
  const ancienContexte = {
    ...contexte, perimetres: [parcelle, { ...zoneScellee, surfaceMesuree: { m2: 999, source: zone } }],
    qualificationParcelle: { etat: "non évaluée", motif: "unite_pied", uniteRecue: "ft" },
  };
  const revisions = new Map<string, Map<number, object>>([
    ["41", new Map([[1, sansZone], [2, avecZone]])],
    ["42", new Map([[1, dejaQualifiee]])],
    ["43", new Map([[1, { ...brouillon, contexteSite: ancienContexte }]])],
    ["44", new Map([[1, { ...brouillon, contexteSite: { note: "Contexte libre" } }]])],
  ]);
  const octets = () => JSON.stringify(Array.from(revisions, ([id, etude]) => [id, [...etude]]));
  const octetsAvant = octets();
  let exportAutorise = true;

  // Seuls le transport SQL et la session sont simulés. Le routeur utilise
  // la validation et la résolution de contexte de production.
  transport.query.mockImplementation(async (commande: string, parametres: unknown[] = []) => {
    const sql = commande.replace(/\s+/g, " ").trim();
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql) || sql.startsWith("SET LOCAL ")) return { rows: [] };
    if (sql.startsWith("SELECT current_setting('transaction_read_only')")) return { rows: [{ lecture: "off" }] };

    if (creationId && sql.startsWith("INSERT INTO studio05_etudes (")) {
      expect(parametres).toEqual(["proprietaire", creationId]);
      return { rows: [{ id: "45" }] };
    }
    if (creationId && sql.startsWith("INSERT INTO studio05_etudes_versions")) {
      const etude = revisions.get("45") ?? new Map<number, object>();
      const revision = etude.size + 1;
      expect(parametres.slice(0, 2)).toEqual(["45", revision]);
      if (revision === 1) expect(parametres[2]).toBe(creationId);
      expect(parametres[4]).toBe(0);
      etude.set(revision, JSON.parse(String(parametres[3])));
      revisions.set("45", etude);
      return { rows: [] };
    }
    if (creationId && sql.startsWith("SELECT revision, projet_id FROM studio05_etudes WHERE") && sql.endsWith("FOR UPDATE")) {
      expect(parametres).toEqual(["45", "proprietaire"]);
      return { rows: [{ revision: revisions.get("45")?.size, projet_id: null }] };
    }
    if (creationId && sql.startsWith("SELECT revision FROM studio05_etudes_versions WHERE")) return { rows: [] };
    if (creationId && sql.startsWith("SELECT configuration FROM studio05_etudes_versions")) {
      const [id, revision] = parametres as [string, number];
      return { rows: [{ configuration: revisions.get(id)?.get(revision) }] };
    }
    if (creationId && sql.startsWith("SELECT configuration->'limiteEmprise' AS limite FROM studio05_etudes_versions")) {
      const [id, revision] = parametres as [string, number];
      return { rows: [{ limite: (revisions.get(id)?.get(revision) as { limiteEmprise?: unknown } | undefined)?.limiteEmprise ?? null }] };
    }
    if (creationId && sql.startsWith("UPDATE studio05_etudes SET revision")) {
      expect(parametres).toEqual(["45", 2]);
      return { rows: [] };
    }
    if (sql.startsWith("SELECT e.id, v.revision, v.configuration")) {
      const [id, auteur, version] = parametres as [string, string, number | null];
      const etude = revisions.get(id);
      const revision = version ?? etude?.size ?? 0;
      const stockee = etude?.get(revision);
      return {
        rows: auteur === "proprietaire" && stockee
          ? [{ id, revision, configuration: stockee, sources: id === "45" ? [] : [source] }]
          : [],
      };
    }
    if (sql.startsWith("SELECT v.id, v.empreinte, v.droits")) {
      expect(parametres.slice(0, 2)).toEqual([[source.id], "proprietaire"]);
      return { rows: [{ id: source.id, empreinte: source.revision, droits: {
        consultation: "autorise", stockage: "autorise", export: exportAutorise ? "autorise" : "refuse",
      } }] };
    }
    // Estimation du site (STU-671) : ces études n'en portent ni n'en ont retiré aucune.
    if (sql.startsWith("SELECT configuration->'contexteSite' AS contexte, enregistre_le FROM studio05_etudes_versions")) {
      const [id, revision] = parametres as [string, number];
      const stockee = revisions.get(id)?.get(revision) as { contexteSite?: unknown } | undefined;
      return { rows: stockee ? [{ contexte: stockee.contexteSite ?? null, enregistre_le: new Date("2026-12-01T09:00:00Z") }] : [] };
    }
    if (sql.startsWith("SELECT revision, enregistre_le FROM studio05_etudes_versions WHERE") && sql.includes('"estimee": true')) return { rows: [] };
    if (/^SELECT revision, ST_Area\(zone::geography\) AS zone_aire_m2 FROM sites_projet/.test(sql) || sql.startsWith("SELECT id, nom, nature, lieu, revision")) {
      expect(parametres).toEqual([site.id, "proprietaire"]);
      return { rows: [{ ...site, revision: 5, nom: "Site témoin", zone: null, zone_aire_m2: null }] };
    }
    if (sql.startsWith("SELECT donnees FROM sites_parcelles")) {
      expect(parametres).toEqual([site.id]);
      return { rows: [{ donnees: {
        crs: "EPSG:26191", vertices: [[400000, 300000], [400020, 300000], [400020, 300020]],
        ...(unite === undefined ? {} : { units: unite }),
      } }] };
    }
    if (sql.startsWith("SELECT revision FROM sites_parcelles")) return { rows: [{ revision: 1 }] };
    if (/^SELECT (donnees FROM sites_(observations|altimetrie)|genre, cible FROM sites_liens)/.test(sql)) return { rows: [] };
    if (sql.startsWith("SELECT z.id, z.revision")) {
      expect(parametres).toEqual(["proprietaire", [zone.id]]);
      return { rows: [{ id: zone.id, revision: 3, aire_m2: 253 }] };
    }
    // Noms montrés à l'aperçu : lus pour le seul propriétaire, jamais stockés ni exportés.
    if (sql === "SELECT nom FROM sites_projet WHERE id = $1 AND proprietaire_id = $2") {
      expect(parametres).toEqual([site.id, "proprietaire"]);
      return { rows: [{ nom: nomsContexte[site.id] }] };
    }
    if (sql.startsWith("SELECT z.id, z.nom FROM geodata_zones z") && sql.includes("e.proprietaire_id = $1")) {
      expect(parametres).toEqual(["proprietaire", [zone.id]]);
      return { rows: [{ id: zone.id, nom: nomsContexte[zone.id] }] };
    }
    throw new Error(`Requête non prévue par le témoin : ${sql}`);
  });

  return {
    avecZone, dejaQualifiee, brouillon, ancienContexte,
    lireRevisionEcrite: (revision: number) => revisions.get("45")?.get(revision),
    revoquerExport: () => { exportAutorise = false; },
    verifierIntegrite: () => {
      expect(octets()).toBe(octetsAvant);
      expect(transport.query.mock.calls.map(([sql]) => sql).join("\n")).not.toMatch(/^\s*(INSERT|UPDATE|DELETE)\b/m);
    },
  };
}

afterEach(() => {
  transport.query.mockReset();
  transport.release.mockClear();
});

it.each([
  { unite: undefined, motif: "unite_absente" },
  { unite: "", motif: "unite_vide" },
  { unite: "   ", motif: "unite_blanche" },
])("garde la zone et la révision en présence de $motif", async ({ unite, motif }) => {
  const { avecZone, verifierIntegrite } = chargerRevisions(unite);
  const contexteAttendu = {
    format: "fadi.site-context/1", site, perimetres: [zoneScellee], transformations: [transformationZone],
    qualificationParcelle: { etat: "non évaluée", motif, uniteRecue: unite ?? null },
  };

  for (const chemin of [`${etudes}/41`, `${etudes}/41/versions/2`]) {
    const lecture = await compte.get(chemin);
    expect(lecture.status).toBe(200);
    expect(lecture.body).toEqual({
      id: "41", revision: 2, configuration: { ...avecZone, contexteSite: contexteAttendu }, sources: [source], nomsContexte,
    });
  }

  for (const revision of [1, 2]) {
    const exportHistorique = await compte.get(`${etudes}/41/versions/${revision}/export`);
    expect(exportHistorique.status).toBe(422);
    expect(exportHistorique.body).toMatchObject({ error: "source_reference_unavailable", motif });
    expect(exportHistorique.body).not.toHaveProperty("configuration");
  }
  verifierIntegrite();
});

it("soumet l’export déjà qualifié aux droits existants et protège la lecture privée", async () => {
  const { dejaQualifiee, revoquerExport, verifierIntegrite } = chargerRevisions(undefined);
  const chemin = `${etudes}/42/versions/1/export`;
  const exportValide = await compte.get(chemin);
  expect(exportValide.status).toBe(200);
  expect(exportValide.body).toEqual({ id: "42", revision: 1, configuration: dejaQualifiee, sources: [source] });

  revoquerExport();
  for (const adresse of [chemin, `${etudes}/41/versions/2/export`]) {
    const refus = await compte.get(adresse);
    expect(refus.status).toBe(422);
    expect(refus.body).toMatchObject({ error: "source_reference_unavailable" });
    expect(refus.body).not.toHaveProperty("motif");
    expect(refus.body).not.toHaveProperty("configuration");
  }

  for (const adresse of [`${etudes}/41`, `${etudes}/41/versions/2`, chemin]) {
    const privee = await compte.get(adresse).set("x-compte-test", "autre");
    expect(privee.status).toBe(404);
    expect(privee.body).not.toHaveProperty("qualificationParcelle");
    expect(privee.body).not.toHaveProperty("configuration");
  }
  verifierIntegrite();
});

it("retire seulement le contexte hors contrat avant les écritures d’un /1 sans sélection", async () => {
  const creationId = "50f75de4-159f-4218-856a-e72b496f509e";
  const requestId = "f0fdf800-5eab-4e6e-96fd-e947c8466035";
  const { brouillon, ancienContexte, lireRevisionEcrite } = chargerRevisions(undefined, creationId);
  const cree = await compte.post(etudes).send({ creationId, configuration: { ...brouillon, contexteSite: ancienContexte } });
  expect(cree.status).toBe(201);
  expect(cree.body).toEqual({ id: "45", revision: 1 });
  expect(lireRevisionEcrite(1)).toEqual(brouillon);

  const revise = { ...brouillon, cadre: { ...brouillon.cadre, nom: "Étude révisée" } };
  const ok = await compte.put(`${etudes}/45`).send({
    requestId, expectedRevision: 1, configuration: { ...revise, contexteSite: ancienContexte },
  });
  expect(ok.status).toBe(200);
  expect(ok.body).toEqual({ id: "45", revision: 2 });
  expect(lireRevisionEcrite(1)).toEqual(brouillon);
  expect(lireRevisionEcrite(2)).toEqual(revise);

  const exportee = await compte.get(`${etudes}/45/versions/2/export`);
  expect(exportee.status).toBe(200);
  expect(exportee.body.configuration).toEqual(revise);
});

it.each([
  { unite: undefined, motif: "unite_absente" },
  { unite: "", motif: "unite_vide" },
  { unite: "   ", motif: "unite_blanche" },
])("qualifie un /1 historique à la lecture avec le motif vérifié $motif", async ({ unite, motif }) => {
  const { brouillon, verifierIntegrite } = chargerRevisions(unite);
  const contexteSite = {
    format: "fadi.site-context/1", site, perimetres: [zoneScellee], transformations: [],
    qualificationParcelle: { etat: "non évaluée", motif, uniteRecue: unite ?? null },
  };
  const historique = `${etudes}/43`;
  for (const chemin of [historique, `${historique}/versions/1`]) {
    const lu = await compte.get(chemin);
    expect(lu.status).toBe(200);
    expect(lu.body).toEqual({
      id: "43", revision: 1, configuration: { ...brouillon, schema: "studio05-brouillon/2", contexteSite }, sources: [source], nomsContexte,
    });
  }
  const cheminExport = `${historique}/versions/1/export`;
  const refuse = await compte.get(cheminExport);
  expect(refuse.status).toBe(422);
  expect(refuse.body).toMatchObject({ error: "source_reference_unavailable", motif });
  expect(refuse.body).not.toHaveProperty("configuration");

  const autre = await compte.get(cheminExport).set("x-compte-test", "autre");
  expect(autre.status).toBe(404);
  expect(autre.body).not.toHaveProperty("motif");
  verifierIntegrite();
});

it.each([
  { id: "43", titre: "sans parcelle non évaluée" },
  { id: "44", titre: "hors contrat et non interprétable" },
])("omet le contexte /1 $titre et refuse son export sans motif cadastral", async ({ id }) => {
  const { brouillon, verifierIntegrite } = chargerRevisions("m");
  const chemin = `${etudes}/${id}`;
  const lu = await compte.get(chemin);
  expect(lu.status).toBe(200);
  expect(lu.body).toEqual({ id, revision: 1, configuration: brouillon, sources: [source] });
  const refuse = await compte.get(`${chemin}/versions/1/export`);
  expect(refuse.status).toBe(422);
  expect(refuse.body.error).toBe("source_reference_unavailable");
  expect(refuse.body).not.toHaveProperty("configuration");
  expect(refuse.body).not.toHaveProperty("motif");
  verifierIntegrite();
});

it("rejoue les POST et PUT /1 historiques sans réécrire les révisions ni ignorer les conflits", async () => {
  const id = "46";
  const creationId = "c3b17b97-bfd0-43f4-aeee-e94f0d2e559f";
  const requestId = "5b144d2d-15a7-4da3-8277-a2edbbb89ba5";
  const premiere = { ...configuration(), contexteSite: { note: "Champ historique conservé dans l’archive" } };
  const seconde = { ...premiere, contexteSite: null, cadre: { ...premiere.cadre, nom: "Deuxième révision" } };
  const revisions = [
    { revision: 1, requeteId: creationId, configuration: premiere, sources: [source] },
    { revision: 2, requeteId: requestId, configuration: seconde, sources: [source] },
  ];
  const octetsAvant = JSON.stringify(revisions);
  let sourceAccessible = true;

  transport.query.mockImplementation(async (commande: string, parametres: unknown[] = []) => {
    const sql = commande.replace(/\s+/g, " ").trim();
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql) || sql.startsWith("SET LOCAL ")) return { rows: [] };
    if (sql.startsWith("SELECT current_setting('transaction_read_only')")) return { rows: [{ lecture: "off" }] };
    if (sql.startsWith("INSERT INTO studio05_etudes (")) {
      expect(parametres).toEqual(["proprietaire", creationId]);
      expect(sql).toContain("ON CONFLICT (utilisateur_id, creation_id) DO NOTHING");
      return { rows: [] };
    }
    if (sql.startsWith("SELECT id FROM studio05_etudes WHERE utilisateur_id")) {
      expect(parametres).toEqual(["proprietaire", creationId]);
      return { rows: [{ id }] };
    }
    if (sql.startsWith("SELECT revision, projet_id FROM studio05_etudes WHERE") && sql.endsWith("FOR UPDATE")) {
      expect(parametres).toEqual([id, "proprietaire"]);
      return { rows: [{ revision: 2, projet_id: null }] };
    }
    if (sql.startsWith("SELECT revision FROM studio05_etudes_versions WHERE")) {
      expect(parametres).toEqual([id, requestId]);
      return { rows: [{ revision: 2 }] };
    }
    if (sql.startsWith("SELECT configuration FROM studio05_etudes_versions")) {
      expect(parametres).toEqual([id, 1]);
      return { rows: [{ configuration: premiere }] };
    }
    if (sql.startsWith("SELECT configuration->'limiteEmprise' AS limite FROM studio05_etudes_versions")) {
      // Un rejeu relit la limite de la révision qu'il rejoue, jamais celle de la tête.
      expect(parametres).toEqual([id, 2]);
      return { rows: [{ limite: null }] };
    }
    if (sql.startsWith("SELECT v.revision,")) {
      const [etudeId, requeteId, corps, sources] = parametres as [string, string, string, string];
      expect(etudeId).toBe(id);
      const archive = revisions.find(revision => revision.requeteId === requeteId);
      if (!archive) return { rows: [] };

      // Émule l'égalité JSONB sur la projection effectivement demandée par le SQL.
      const contexteIgnore = sql.includes("v.configuration - 'contexteSite'");
      if (contexteIgnore) {
        expect(sql).toContain("WHEN v.configuration->>'schema' = 'studio05-brouillon/1' THEN v.configuration - 'contexteSite'");
        expect(sql).toContain("ELSE v.configuration - 'comparaison' - 'schemaBrouillon' END)::text = ($3::jsonb)::text");
      }
      expect(sql).toContain("= ($4::jsonb)::text AND (CASE");
      const { contexteSite: _contexte, ...sansContexte } = archive.configuration;
      const comparee = contexteIgnore ? sansContexte : archive.configuration;
      const identique = isDeepStrictEqual(comparee, JSON.parse(corps))
        && isDeepStrictEqual(archive.sources, JSON.parse(sources));
      return { rows: [{ revision: archive.revision, identique }] };
    }
    if (sql.startsWith("SELECT current_setting('transaction_read_only')")) return { rows: [{ lecture: "off" }] };
    if (sql.startsWith("SELECT v.id, v.empreinte, v.droits")) {
      expect(parametres.slice(0, 2)).toEqual([[source.id], "proprietaire"]);
      const droit = sourceAccessible ? "autorise" : "refuse";
      return { rows: [{ id: source.id, empreinte: source.revision, droits: { consultation: droit, stockage: droit, export: droit } }] };
    }
    throw new Error(`Requête non prévue par le témoin : ${sql}`);
  });

  const rejeux = [
    { envoyer: () => compte.post(etudes), entree: { creationId, configuration: premiere, sources: [source] }, revision: 1 },
    { envoyer: () => compte.put(`${etudes}/${id}`), entree: { requestId, expectedRevision: 1, configuration: seconde, sources: [source] }, revision: 2 },
  ];
  for (const { envoyer, entree, revision } of rejeux) {
    const valide = await envoyer().send(entree);
    expect(valide.status).toBe(200);
    expect(valide.body).toEqual({ id, revision });

    const modifiee = { ...entree.configuration, cadre: { ...entree.configuration.cadre, nom: "Conflit" } };
    for (const variante of [{ ...entree, configuration: modifiee }, { ...entree, sources: [] }]) {
      const conflit = await envoyer().send(variante);
      expect(conflit.status).toBe(409);
      expect(conflit.body.error).toBe("revision_conflict");
    }
  }

  sourceAccessible = false;
  for (const { envoyer, entree } of rejeux) {
    const refus = await envoyer().send(entree);
    expect(refus.status).toBe(422);
    expect(refus.body.error).toBe("source_reference_unavailable");
  }

  expect(JSON.stringify(revisions)).toBe(octetsAvant);
  const mutations = transport.query.mock.calls.map(([sql]) => String(sql).trim())
    .filter(sql => /^(INSERT|UPDATE|DELETE)\b/.test(sql));
  expect(mutations.every(sql => sql.startsWith("INSERT INTO studio05_etudes (") && sql.includes("DO NOTHING"))).toBe(true);
});

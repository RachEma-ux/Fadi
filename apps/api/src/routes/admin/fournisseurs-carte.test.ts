import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * T11-2 : API d'administration des fournisseurs de cartes. Base, journal et fournisseur simulés : on vérifie les
 * refus, la révision, l'écriture seule des secrets et qu'aucune valeur ne ressort (réponse, journal, essai).
 * Revue de A : hôtes exacts par fournisseur (aucun hôte approuvé hors MapTiler, donc aucun relais saisissable),
 * jeton navigateur posé seulement avec la confirmation de sa restriction d'origine, essai sur le secret du mode.
 */
const VALEUR = "valeur-de-recette-t11-2";
const etat = vi.hoisted(() => ({
  lignes: new Map<string, Record<string, unknown>>(),
  secrets: new Map<string, { id: string; nature: string; valeur: string; origine: boolean }>(), // clé « id/nature »
  audits: [] as unknown[],
  chiffrement: true,
  amont: [] as string[],
  hotes: [] as string[][],
}));

vi.mock("../../db/client.js", () => ({ pool: {}, db: { transaction: async (f: (tx: unknown) => unknown) => f({}) } }));
vi.mock("../../lib/audit.js", () => ({ audit: async (_ex: unknown, e: unknown) => void etat.audits.push(e), clientIp: () => null }));
vi.mock("../../lib/geodata/fournisseurs.js", () => ({ lireFournisseurs: async () => [{ id: "cartographie", libelle: "C", fournisseurs: [{ id: "openstreetmap", libelle: "OSM", types: [] }] }] }));
vi.mock("../../lib/fournisseurs-carte/amont.js", async (orig) => ({
  ...(await orig<typeof import("../../lib/fournisseurs-carte/amont.js")>()),
  lireTuileAmont: async (url: string, o: { hotes: readonly string[] }) => { etat.amont.push(url); etat.hotes.push([...o.hotes]); return { ok: true, type: "image/png", octets: Buffer.alloc(1) }; },
}));
vi.mock("../../lib/fournisseurs-carte/depot.js", async () => {
  const { EncryptionUnavailable } = await import("../../lib/security/secret-box.js");
  const fiche = (id: string) => {
    const l = etat.lignes.get(id);
    if (!l) return null;
    const s = [...etat.secrets.values()].filter((x) => x.id === id);
    return { ligne: l, secrets: s.map((x) => ({ nature: x.nature, poseLe: "2026-12-21T00:00:00.000Z", origineConfirmee: x.origine })) };
  };
  return {
    lireFournisseursCarte: async () => [...etat.lignes.keys()].map(fiche),
    lireFournisseurCarte: async (_ex: unknown, id: string) => fiche(id),
    creerFournisseurCarte: async (_ex: unknown, s: { id: string }) => {
      if (etat.lignes.has(s.id)) return false;
      etat.lignes.set(s.id, { ...s, revision: 1, creeLe: "2026-12-21T00:00:00.000Z", modifieLe: "2026-12-21T00:00:00.000Z" });
      return true;
    },
    remplacerFournisseurCarte: async (_ex: unknown, s: { id: string }, revision: number) => {
      const l = etat.lignes.get(s.id);
      if (!l || l["revision"] !== revision) return null;
      etat.lignes.set(s.id, { ...l, ...s, revision: revision + 1 });
      return revision + 1;
    },
    supprimerFournisseurCarte: async (_ex: unknown, id: string) => { for (const k of [...etat.secrets.keys()]) if (k.startsWith(`${id}/`)) etat.secrets.delete(k); return etat.lignes.delete(id); },
    poserSecret: async (_ex: unknown, id: string, nature: string, valeur: string, _par: string, origine = false) => {
      if (!etat.chiffrement) throw new EncryptionUnavailable();
      etat.secrets.set(`${id}/${nature}`, { id, nature, valeur, origine });
    },
    retirerSecret: async (_ex: unknown, id: string, nature: string) => etat.secrets.delete(`${id}/${nature}`),
    ouvrirSecret: async (_ex: unknown, id: string, nature: string) => etat.secrets.get(`${id}/${nature}`)?.valeur ?? null,
  };
});

const { adminFournisseursCarteRouter } = await import("./fournisseurs-carte.js");
const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as { user?: unknown }).user = { id: "admin-1" }; next(); });
app.use("/admin", adminFournisseursCarteRouter);

const maptiler = {
  id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true, attribution: "© MapTiler © OpenStreetMap contributors", zoomMax: null,
  styles: [{ id: "satellite", libelle: "Satellite", modele: "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}" }],
  conditions: { relaisAutorise: false, exportAutorise: false, reference: null, justification: null },
};
const osm = {
  ...maptiler, id: "openstreetmap", nom: "OpenStreetMap", type: "xyz", mode: "relais", attribution: "© OpenStreetMap contributors",
  styles: [{ id: "plan", libelle: "Plan", modele: "https://tuiles.example.org/{z}/{x}/{y}.png" }],
  conditions: { relaisAutorise: true, exportAutorise: false, reference: "https://example.org/conditions", justification: null },
};

beforeEach(() => { etat.lignes.clear(); etat.secrets.clear(); etat.audits.length = 0; etat.amont.length = 0; etat.hotes.length = 0; etat.chiffrement = true; });

describe("/admin/fournisseurs-carte", () => {
  it("crée MapTiler en clé dérivée ; refuse un relais sans hôte approuvé, un hôte étranger, une clé en clair et le reste", async () => {
    expect((await request(app).post("/admin/fournisseurs-carte").send(maptiler)).status).toBe(201);
    expect((await request(app).post("/admin/fournisseurs-carte").send(maptiler)).status).toBe(409);
    const relaisOsm = await request(app).post("/admin/fournisseurs-carte").send(osm);
    expect(relaisOsm.status).toBe(400);
    expect(relaisOsm.body.erreurs.join(" ")).toMatch(/Aucun hôte n'est approuvé/);
    const etranger = { ...maptiler, id: "maptiler", styles: [{ ...maptiler.styles[0]!, modele: "https://tuiles.example.org/{z}/{x}/{y}.jpg?key={cle}" }] };
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler").send({ ...etranger, revision: 1 })).body.erreurs.join(" ")).toMatch(/hôte non approuvé/);
    const enClair = { ...maptiler, styles: [{ ...maptiler.styles[0]!, modele: "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=VALEUR" }] };
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler").send({ ...enClair, revision: 1 })).body.erreurs.join(" ")).toMatch(/ne peut valoir que \{cle\}/);
    const relaisMaptiler = await request(app).post("/admin/fournisseurs-carte").send({ ...maptiler, mode: "relais", conditions: osm.conditions });
    expect(relaisMaptiler.status).toBe(400);
    expect((await request(app).post("/admin/fournisseurs-carte").send({ ...osm, id: "hors-catalogue" })).body.erreurs.join(" ")).toMatch(/catalogue GeoData/);
    const liste = await request(app).get("/admin/fournisseurs-carte");
    expect(liste.body.fournisseurs.map((f: { id: string }) => f.id)).toEqual(["maptiler"]);
    expect(etat.audits).toHaveLength(1);
  });

  it("remplace à révision attendue (409 si périmée, 400 sans révision, 404 inconnu)", async () => {
    await request(app).post("/admin/fournisseurs-carte").send(maptiler);
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler").send({ ...maptiler, actif: false })).status).toBe(400);
    const ok = await request(app).put("/admin/fournisseurs-carte/maptiler").send({ ...maptiler, actif: false, revision: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.fournisseur).toMatchObject({ actif: false, revision: 2 });
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler").send({ ...maptiler, revision: 1 })).status).toBe(409);
    await request(app).delete("/admin/fournisseurs-carte/maptiler");
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler").send({ ...maptiler, revision: 2 })).status).toBe(404);
  });

  it("le secret est en écriture seule : il ne ressort ni des réponses, ni du journal, ni du résultat d'essai", async () => {
    await request(app).post("/admin/fournisseurs-carte").send(maptiler);
    expect((await request(app).post("/admin/fournisseurs-carte/maptiler/essai")).body).toEqual({ resultat: "cle-absente" });
    // Une clé serveur ne rend pas utilisable un fournisseur en clé dérivée, et l'essai ne l'ouvre pas.
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/cle-api").send({ valeur: VALEUR })).status).toBe(204);
    expect((await request(app).get("/admin/fournisseurs-carte")).body.fournisseurs[0]).toMatchObject({ natureCle: "jeton-navigateur", utilisable: false });
    expect((await request(app).post("/admin/fournisseurs-carte/maptiler/essai")).body).toEqual({ resultat: "cle-absente" });
    // Le jeton navigateur exige la confirmation de restriction d'origine.
    for (const sans of [{ valeur: VALEUR }, { valeur: VALEUR, origineRestreinte: "true" }, { valeur: VALEUR, origineRestreinte: false }]) {
      const r = await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/jeton-navigateur").send(sans);
      expect(r.status).toBe(400);
      expect(r.body.erreurs.join(" ")).toMatch(/restreinte à l’adresse de Fadi/);
    }
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/jeton-navigateur").send({ valeur: VALEUR, origineRestreinte: true })).status).toBe(204);
    expect(etat.secrets.get("maptiler/jeton-navigateur")).toMatchObject({ nature: "jeton-navigateur", origine: true });
    const liste = await request(app).get("/admin/fournisseurs-carte");
    expect(liste.body.fournisseurs[0]).toMatchObject({ utilisable: true, secrets: [{ nature: "cle-api", present: true, origineConfirmee: false }, { nature: "jeton-navigateur", present: true, origineConfirmee: true }] });
    const essai = await request(app).post("/admin/fournisseurs-carte/maptiler/essai");
    expect(essai.body).toEqual({ resultat: "valide" });
    expect(etat.amont[0]).toContain(`key=${VALEUR}`);
    expect(etat.hotes[0]).toEqual(["api.maptiler.com"]);
    const audite = (etat.audits as { action: string; metadata: unknown }[]).filter((a) => a.action === "admin.fournisseur_carte.secret_set").map((a) => a.metadata);
    expect(audite).toEqual([{ nature: "cle-api" }, { nature: "jeton-navigateur", origineConfirmee: true }]);
    expect(JSON.stringify([liste.body, essai.body, etat.audits])).not.toContain(VALEUR);
    expect((await request(app).delete("/admin/fournisseurs-carte/maptiler/secrets/jeton-navigateur")).status).toBe(204);
    expect((await request(app).get("/admin/fournisseurs-carte")).body.fournisseurs[0]).toMatchObject({ utilisable: false });
    expect((await request(app).delete("/admin/fournisseurs-carte/maptiler/secrets/jeton-navigateur")).status).toBe(404);
  });

  it("refuse une valeur invalide, une nature inconnue, et répond 409 sans clé de chiffrement (503 serait lu comme un serveur injoignable)", async () => {
    await request(app).post("/admin/fournisseurs-carte").send(maptiler);
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/cle-api").send({ valeur: "a b" })).status).toBe(400);
    expect((await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/mot-de-passe").send({ valeur: VALEUR })).status).toBe(404);
    expect((await request(app).put("/admin/fournisseurs-carte/inconnu/secrets/cle-api").send({ valeur: VALEUR })).status).toBe(404);
    etat.chiffrement = false;
    const r = await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/cle-api").send({ valeur: VALEUR });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("encryption_unavailable");
    expect(etat.secrets.size).toBe(0);
  });

  it("contre-revue de A (P2) : essai refusé sur un modèle conservé hors de la liste fermée, sans ouvrir la clé ni appeler", async () => {
    etat.lignes.set("maptiler", { ...maptiler, styles: [{ id: "geo", libelle: "Géo", modele: "https://api.maptiler.com/geocoding/{z}/{x}/{y}.json?key={cle}" }], revision: 1, creeLe: "x", modifieLe: "x" });
    etat.secrets.set("maptiler/jeton-navigateur", { id: "maptiler", nature: "jeton-navigateur", valeur: VALEUR, origine: true });
    const r = await request(app).post("/admin/fournisseurs-carte/maptiler/essai");
    expect(r.body).toEqual({ resultat: "modele-non-admis" });
    expect(etat.amont).toEqual([]);
    expect(JSON.stringify(etat.audits)).toContain("modele-non-admis");
  });

  it("la suppression emporte ses secrets et se journalise", async () => {
    await request(app).post("/admin/fournisseurs-carte").send(maptiler);
    await request(app).put("/admin/fournisseurs-carte/maptiler/secrets/cle-api").send({ valeur: VALEUR });
    expect((await request(app).delete("/admin/fournisseurs-carte/maptiler")).status).toBe(204);
    expect((await request(app).delete("/admin/fournisseurs-carte/maptiler")).status).toBe(404);
    expect(etat.secrets.size).toBe(0);
    expect((etat.audits as { action: string }[]).map((a) => a.action)).toEqual(["admin.fournisseur_carte.created", "admin.fournisseur_carte.secret_set", "admin.fournisseur_carte.deleted"]);
  });
});

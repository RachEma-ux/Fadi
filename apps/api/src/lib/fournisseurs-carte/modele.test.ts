import { describe, expect, it } from "vitest";
import { cleRequise, controlerModeleFournisseur, modeleAutorise, ficheFournisseur, HOTES_FOURNISSEURS, MODELES_FOURNISSEURS, jugerFournisseur, jugerValeurSecret, lienSecret, natureDuMode, type ContexteJugement } from "./modele.js";

/** T11-1 : saisie d'un fournisseur de fonds par l'administrateur (arbitrages du 21.12.2026). */
// Hôtes de test : `tuiles.example.org` pour openstreetmap, la liste réelle pour MapTiler.
const ctx: ContexteJugement = { catalogue: new Set(["openstreetmap", "openaerialmap"]), reserves: new Set(["orthophoto"]), hotes: (id) => (id === "openstreetmap" ? ["tuiles.example.org"] : HOTES_FOURNISSEURS[id] ?? []),
  modeles: (id) => (id === "openstreetmap" ? [/^https:\/\/tuiles\.example\.org\/\{z\}\/\{x\}\/\{y\}\.png$/] : MODELES_FOURNISSEURS[id] ?? []) };
const osm = {
  id: "openstreetmap", nom: "OpenStreetMap", type: "xyz", mode: "relais", actif: true, attribution: "© OpenStreetMap contributors", zoomMax: 19,
  styles: [{ id: "plan", libelle: "Plan", modele: "https://tuiles.example.org/{z}/{x}/{y}.png" }],
  conditions: { relaisAutorise: true, exportAutorise: false, reference: "https://example.org/conditions", justification: null },
};
const maptiler = {
  id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true, attribution: "© MapTiler © OpenStreetMap contributors", zoomMax: null,
  styles: [{ id: "satellite", libelle: "Satellite", modele: "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}" }],
  conditions: { relaisAutorise: false, exportAutorise: false, reference: null, justification: null },
};
const erreurs = (j: ReturnType<typeof jugerFournisseur>) => (j.ok ? [] : j.erreurs);

describe("jugerFournisseur", () => {
  it("admet un fournisseur XYZ du catalogue en relais déclaré, et MapTiler en clé dérivée", () => {
    expect(jugerFournisseur(osm, ctx)).toMatchObject({ ok: true, valeur: { id: "openstreetmap", mode: "relais", zoomMax: 19 } });
    expect(jugerFournisseur(maptiler, ctx)).toMatchObject({ ok: true, valeur: { id: "maptiler", type: "maptiler" } });
  });

  it("refuse MapTiler en relais (aucun accord écrit)", () => {
    expect(erreurs(jugerFournisseur({ ...maptiler, mode: "relais", conditions: { ...osm.conditions } }, ctx)).join(" ")).toMatch(/MapTiler n'admet pas le relais/);
  });

  it("refuse un fournisseur hors du catalogue GeoData, ou un identifiant déjà pris par un fond du serveur", () => {
    expect(erreurs(jugerFournisseur({ ...osm, id: "fournisseur-invente" }, ctx)).join(" ")).toMatch(/pas au catalogue GeoData/);
    expect(erreurs(jugerFournisseur({ ...osm, id: "orthophoto" }, ctx)).join(" ")).toMatch(/déjà celui d'un fond/);
    expect(erreurs(jugerFournisseur({ ...osm, id: "neutre" }, ctx)).join(" ")).toMatch(/déjà celui d'un fond/);
  });

  it("refuse le relais sans conditions déclarées, et l'export sans justification", () => {
    expect(erreurs(jugerFournisseur({ ...osm, conditions: { relaisAutorise: false } }, ctx)).join(" ")).toMatch(/Relais : déclarez/);
    expect(erreurs(jugerFournisseur({ ...osm, conditions: { relaisAutorise: true } }, ctx)).join(" ")).toMatch(/Relais : déclarez/);
    expect(erreurs(jugerFournisseur({ ...osm, conditions: { ...osm.conditions, exportAutorise: true } }, ctx)).join(" ")).toMatch(/Export autorisé/);
  });

  it("refuse une adresse de tuiles non https, sans jetons, ou avec un jeton inconnu", () => {
    const avec = (modele: string) => erreurs(jugerFournisseur({ ...osm, styles: [{ id: "plan", libelle: "Plan", modele }] }, ctx)).join(" ");
    expect(avec("http://tuiles.example.org/{z}/{x}/{y}.png")).toMatch(/https/);
    expect(avec("https://tuiles.example.org/{z}/{x}.png")).toMatch(/\{y\}/);
    expect(avec("https://tuiles.example.org/{z}/{x}/{y}.png?t={jeton}")).toMatch(/Seuls les jetons/);
  });

  it("l'identifiant d'un remplacement vient de l'adresse, pas du corps", () => {
    expect(jugerFournisseur({ ...osm, id: "autre" }, ctx, "openstreetmap")).toMatchObject({ ok: true, valeur: { id: "openstreetmap" } });
  });
});

describe("secrets", () => {
  it("valeur : non vide, sans espace ni contrôle, 2000 caractères au plus", () => {
    expect(jugerValeurSecret("abc-123")).toEqual({ ok: true, valeur: "abc-123" });
    expect(jugerValeurSecret("")).toMatchObject({ ok: false });
    expect(jugerValeurSecret("a b")).toMatchObject({ ok: false });
    expect(jugerValeurSecret("a\u0000")).toMatchObject({ ok: false });
    expect(jugerValeurSecret("a".repeat(2001))).toMatchObject({ ok: false });
  });

  it("le lien d'un secret dépend du fournisseur et de la nature", () => {
    expect(lienSecret("openstreetmap", "cle-api")).not.toBe(lienSecret("maptiler", "cle-api"));
  });

  it("la fiche dit si une clé est requise et présente, sans jamais une valeur", () => {
    const j = jugerFournisseur(maptiler, ctx);
    if (!j.ok) throw new Error("saisie refusée");
    const l = { ...j.valeur, revision: 1, creeLe: "2026-12-21T00:00:00.000Z", modifieLe: "2026-12-21T00:00:00.000Z" };
    expect(cleRequise(l.styles)).toBe(true);
    expect(ficheFournisseur(l, [])).toMatchObject({ utilisable: false, natureCle: "jeton-navigateur", secrets: [{ nature: "cle-api", present: false, poseLe: null }, { nature: "jeton-navigateur", present: false }] });
    // Revue de A (P1) : la clé serveur ne rend jamais utilisable un fournisseur en clé dérivée ; le jeton navigateur
    // seulement, et seulement avec l'origine confirmée à la pose.
    expect(ficheFournisseur(l, [{ nature: "cle-api", poseLe: "2026-12-21T01:00:00.000Z", origineConfirmee: false }]).utilisable).toBe(false);
    expect(ficheFournisseur(l, [{ nature: "jeton-navigateur", poseLe: "2026-12-21T01:00:00.000Z", origineConfirmee: false }]).utilisable).toBe(false);
    const f = ficheFournisseur(l, [{ nature: "jeton-navigateur", poseLe: "2026-12-21T01:00:00.000Z", origineConfirmee: true }]);
    expect(f).toMatchObject({ utilisable: true, secrets: [{ nature: "cle-api", present: false }, { nature: "jeton-navigateur", present: true, origineConfirmee: true }] });
    expect(Object.keys(f.secrets[1]!).sort()).toEqual(["nature", "origineConfirmee", "poseLe", "present"]);
  });

  it("chaque mode a sa nature de secret, jamais celle de l'autre", () => {
    expect(natureDuMode("relais")).toBe("cle-api");
    expect(natureDuMode("cle-derivee")).toBe("jeton-navigateur");
  });
});

describe("modèles d'adresse (revue de A, P2)", () => {
  it("hôte exact de la liste fermée du fournisseur ; aucun hôte approuvé : refus", () => {
    expect(controlerModeleFournisseur("maptiler", "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}")).toEqual([]);
    expect(controlerModeleFournisseur("maptiler", "https://api.maptiler.com.example.org/{z}/{x}/{y}.jpg?key={cle}").join(" ")).toMatch(/hôte non approuvé/);
    expect(controlerModeleFournisseur("maptiler", "https://evil.example.org/{z}/{x}/{y}.jpg").join(" ")).toMatch(/hôte non approuvé/);
    expect(controlerModeleFournisseur("openstreetmap", "https://tile.openstreetmap.org/{z}/{x}/{y}.png").join(" ")).toMatch(/Aucun hôte n'est approuvé/);
    expect(erreurs(jugerFournisseur({ ...osm, styles: [{ id: "plan", libelle: "Plan", modele: "https://autre.example.org/{z}/{x}/{y}.png" }] }, ctx)).join(" ")).toMatch(/hôte non approuvé/);
  });

  it("aucune authentification en clair : identifiant, mot de passe ou paramètre de clé littéral", () => {
    const admis = [/^https:\/\/tuiles\.example\.org\/\{z\}\/\{x\}\/\{y\}\.png(?:\?(?:token=\{cle\}|style=plan))?$/];
    const avec = (modele: string) => controlerModeleFournisseur("openstreetmap", modele, () => ["tuiles.example.org"], () => admis).join(" ");
    expect(avec("https://tuiles.example.org/{z}/{x}/{y}.png?key=abc123")).toMatch(/« key » ne peut valoir que \{cle\}/);
    expect(avec("https://tuiles.example.org/{z}/{x}/{y}.png?access_token=abc")).toMatch(/« access_token »/);
    expect(avec("https://tuiles.example.org/{z}/{x}/{y}.png?token={cle}")).toBe("");
    expect(avec("https://tuiles.example.org/{z}/{x}/{y}.png?style=plan")).toBe("");
    expect(erreurs(jugerFournisseur({ ...osm, styles: [{ id: "plan", libelle: "Plan", modele: "https://tuiles.example.org/{z}/{x}/{y}.png?apikey=secret1" }] }, ctx)).join(" ")).toMatch(/« apikey »/);
  });

  it("modèles d'adresse fermés par fournisseur (revue de A, P2) : chemin, format et paramètres fixés", () => {
    const mt = (modele: string) => controlerModeleFournisseur("maptiler", modele).join(" ");
    expect(mt("https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}")).toBe("");
    expect(mt("https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key={cle}")).toBe("");
    expect(mt("https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key={cle}")).toBe("");
    for (const refuse of [
      "https://api.maptiler.com/geocoding/{z}/{x}/{y}.json?key={cle}",
      "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}&renvoi=https://ailleurs.example",
      "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg",
      "https://api.maptiler.com/maps/../../{z}/{x}/{y}.jpg?key={cle}",
      "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?token={cle}",
    ]) expect(mt(refuse), refuse).toMatch(/modèle non admis/);
    expect(controlerModeleFournisseur("inconnu", "https://api.maptiler.com/maps/satellite/{z}/{x}/{y}.jpg?key={cle}", () => ["api.maptiler.com"]).join(" ")).toMatch(/modèle non admis/);
  });

  it("contre-revue de A (P2) : divergence entre l'analyse GeoData et l'analyse du modèle brut = refus, jamais zéro erreur", () => {
    // Lisibles une fois les jetons remplacés (`validerModele` passe), illisibles bruts : l'ancien contrôle rendait [].
    for (const divergent of [
      "https://evil.example.org:{z}/{x}/{y}.png",
      "https://api.maptiler.com:{z}/maps/satellite/{x}/{y}.jpg?key={cle}",
    ]) {
      expect(() => new URL(divergent), divergent).toThrow();
      const e = controlerModeleFournisseur("maptiler", divergent).join(" ");
      expect(e, divergent).toMatch(/modèle non admis/);
      expect(e, divergent).toMatch(/illisible/);
      expect(modeleAutorise("maptiler", divergent), divergent).toBe(false);
      expect(erreurs(jugerFournisseur({ ...maptiler, styles: [{ id: "s", libelle: "S", modele: divergent }] }, ctx)).join(" "), divergent).toMatch(/modèle non admis/);
    }
  });

  it("contre-revue de A (P2) : la liste fermée est jugée même quand la forme GeoData échoue déjà", () => {
    const e = erreurs(jugerFournisseur({ ...maptiler, styles: [{ id: "s", libelle: "S", modele: "http://evil.example.org/{z}/{x}/{y}.png" }] }, ctx)).join(" ");
    expect(e).toMatch(/https/);
    expect(e).toMatch(/modèle non admis/);
    expect(e).toMatch(/hôte non approuvé/);
  });

  it("modeleAutorise : les modèles MapTiler admis passent, tout le reste est refusé", () => {
    expect(modeleAutorise("maptiler", "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}")).toBe(true);
    expect(modeleAutorise("maptiler", "https://api.maptiler.com/geocoding/{z}/{x}/{y}.json?key={cle}")).toBe(false);
    expect(modeleAutorise("openstreetmap", "https://tile.openstreetmap.org/{z}/{x}/{y}.png")).toBe(false);
    expect(modeleAutorise("inconnu", "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}")).toBe(false);
  });
});

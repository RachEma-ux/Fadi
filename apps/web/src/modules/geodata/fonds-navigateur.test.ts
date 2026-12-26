import { describe, expect, it, vi } from "vitest";
import { fondNeuf, fondsServeurAbsolus, sansCleNonServis, type FondsNavigateur } from "./fonds-navigateur";

/** T11-4 : fonds fournis par la plateforme côté client ; la clé personnelle (#887) reste un repli. */
const nav = (extra: Partial<FondsNavigateur> = {}): FondsNavigateur => ({ fonds: [], sansCle: [{ fournisseurId: "maptiler", nom: "MapTiler" }], defaut: null, fournisseurDefaut: "maptiler", ...extra });

describe("fonds de la plateforme dans GeoData", () => {
  it("une adresse de relais devient absolue sans toucher aux jetons ; une adresse externe est gardée", () => {
    const [relais, externe, neutre] = fondsServeurAbsolus([
      { id: "serveur:osm:plan", tuiles: ["/geodata/api/fonds-relais/osm/plan/{z}/{x}/{y}"] },
      { id: "serveur:maptiler:satellite", tuiles: ["https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=k"] },
      { id: "neutre", tuiles: null },
    ], "https://fadi.example");
    expect(relais!.tuiles).toEqual(["https://fadi.example/geodata/api/fonds-relais/osm/plan/{z}/{x}/{y}"]);
    expect(externe!.tuiles).toEqual(["https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=k"]);
    expect(neutre!.tuiles).toBeNull();
    expect(fondsServeurAbsolus([{ tuiles: ["//autre.example/{z}/{x}/{y}"] }], "https://fadi.example")[0]!.tuiles).toEqual(["//autre.example/{z}/{x}/{y}"]);
  });

  it("MapTiler servi par Fadi : plus de « clé absente », et il devient le fond d'une nouvelle carte", () => {
    const servis = [{ id: "serveur:maptiler:satellite" }];
    expect(sansCleNonServis(nav(), servis)).toEqual([]);
    expect(sansCleNonServis(nav(), [])).toEqual([{ fournisseurId: "maptiler", nom: "MapTiler" }]);
    expect(fondNeuf(nav(), servis)).toBe("serveur:maptiler:satellite");
    expect(fondNeuf(nav({ defaut: "navigateur:maptiler:satellite" }), [])).toBe("navigateur:maptiler:satellite");
  });
});

describe("LIV-018 · clé MapTiler par l'accès contrôlé", () => {
  it("la clé remise par l'accès contrôlé (usage « fond ») est retenue ; un refus vaut aucune clé, sauf l'identité non vérifiée qui garde la clé déjà remise", async () => {
    const { cleFondControlee } = await import("./fonds-navigateur");
    const prete = vi.fn().mockResolvedValue({ statut: "prete", cle: "cle-plateforme" });
    expect(await cleFondControlee("", prete)).toBe("cle-plateforme");
    expect(prete).toHaveBeenCalledWith("fond");
    expect(await cleFondControlee("ancienne", prete)).toBe("cle-plateforme");
    // Sans clé ou session changée : aucune clé, même si la page en avait une.
    for (const statut of ["sans-cle", "session-changee"] as const) {
      expect(await cleFondControlee("ancienne", vi.fn().mockResolvedValue({ statut }))).toBe("");
    }
    // Identité non vérifiée (serveur muet un instant) : la clé déjà remise à la page est gardée ; aucune si la page n'en avait pas.
    expect(await cleFondControlee("ancienne", vi.fn().mockResolvedValue({ statut: "identite-non-verifiee" }))).toBe("ancienne");
    expect(await cleFondControlee("", vi.fn().mockResolvedValue({ statut: "identite-non-verifiee" }))).toBe("");
  });

  it("aucun fichier du module ne lit la clé MapTiler dans le stockage du navigateur", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const racine = new URL(".", import.meta.url).pathname;
    const fichiers = (d: string): string[] => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? fichiers(f) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [f] : []; });
    for (const f of fichiers(racine)) expect(readFileSync(f, "utf8"), f).not.toMatch(/CLE_(LOCALE|SESSION)_MAPTILER/);
    expect(readFileSync(join(racine, "fonds-navigateur.ts"), "utf8")).toContain('from "../../lib/maptiler"');
  });
});

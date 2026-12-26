import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classesPrecache, construireCarte, PLAFOND_INITIAL_OCTETS, famillesDe, fermetureStatique, PLANCHE_PARTAGES_COQUILLE, SOURCE_ATELIER, verifierDecoupage, type SortieBuild } from "./carte-morceaux";

const W = "/w/apps/web/src/modules/studio";
const NM = "/w/node_modules";

/** Build synthétique conforme : entrée légère, coquille Studio, planche, vue 3D (three.js), Worker, Atelier (OCCT). */
function sortiesConformes(): SortieBuild[] {
  return [
    { type: "chunk", fileName: "assets/index-a.js", taille: 100, isEntry: true, facadeModuleId: "/w/apps/web/index.html", moduleIds: ["/w/apps/web/src/main.tsx"], imports: [], dynamicImports: ["assets/StudioShell-b.js", "assets/Atelier-z.js"], css: ["assets/index-a.css"] },
    { type: "asset", fileName: "assets/index-a.css", taille: 10 },
    { type: "chunk", fileName: "assets/StudioShell-b.js", taille: 50, facadeModuleId: null, moduleIds: [`${W}/StudioShell.tsx`, `${W}/chargement/DemarrageStudio.tsx`], imports: ["assets/index-a.js"], dynamicImports: ["assets/VariantWorkspace-c.js"], css: [] },
    { type: "chunk", fileName: "assets/VariantWorkspace-c.js", taille: 300, facadeModuleId: `${W}/VariantWorkspace.tsx`, moduleIds: [`${W}/VariantWorkspace.tsx`, `${W}/planche2d/Dessin2D.tsx`], imports: ["assets/StudioShell-b.js", "assets/partage-d.js"], dynamicImports: ["assets/Vue3DStudio-e.js"], css: ["assets/VariantWorkspace-c.css"] },
    { type: "asset", fileName: "assets/VariantWorkspace-c.css", taille: 5 },
    { type: "chunk", fileName: "assets/partage-d.js", taille: 20, moduleIds: [`${W}/planche2d/raccourcis.ts`], imports: [], dynamicImports: [], css: [] },
    { type: "chunk", fileName: "assets/Vue3DStudio-e.js", taille: 40, facadeModuleId: `${W}/vue3d/Vue3DStudio.tsx`, moduleIds: [`${W}/vue3d/Vue3DStudio.tsx`], imports: ["assets/three-f.js", "assets/VariantWorkspace-c.js"], dynamicImports: [], css: [] },
    { type: "chunk", fileName: "assets/three-f.js", taille: 700, moduleIds: [`${NM}/three/build/three.module.js`], imports: [], dynamicImports: [], css: [] },
    { type: "asset", fileName: "assets/studio.worker-g.js", taille: 500, nomsOriginaux: [] },
    // Lot F2 : Worker du noyau exact de Studio et binaire .wasm (fichier séparé, chargé par URL).
    { type: "asset", fileName: "assets/noyau-exact.worker-h.js", taille: 200, nomsOriginaux: [] },
    { type: "asset", fileName: "assets/occt-wasm-i.wasm", taille: 21000, nomsOriginaux: [] },
    { type: "asset", fileName: "assets/manifold-j.wasm", taille: 800, nomsOriginaux: [] },
    { type: "chunk", fileName: "assets/Atelier-z.js", taille: 900, facadeModuleId: "/w/apps/web/src/modules/atelier/nouveau/AtelierNouveau.tsx", moduleIds: ["/w/apps/web/src/modules/atelier/nouveau/AtelierNouveau.tsx", `${NM}/occt-wasm/dist/occt-wasm.js`], imports: ["assets/index-a.js"], dynamicImports: [], css: [] },
  ];
}

describe("Carte des morceaux et contrôle du découpage (B.3-06)", () => {
  it("familles lourdes reconnues par leur module", () => {
    expect(famillesDe([`${NM}/three/build/three.module.js`, `${NM}/occt-wasm/x.js`, `${NM}/manifold-3d/m.js`])).toEqual(["three", "occt", "manifold"]);
    expect(famillesDe(["C:\\w\\apps\\web\\src\\modules\\studio\\vue3d\\Vue3DStudio.tsx"])).toEqual(["studio-3d"]);
    expect(famillesDe([`${W}/planche2d/raccourcis.ts`])).toEqual([]);
  });

  it("famille planche : tout planche2d/, sauf les modules légers partagés avec la coquille (liste explicite)", () => {
    expect(PLANCHE_PARTAGES_COQUILLE).toEqual(["CatalogueOutils.tsx", "catalogue.ts", "raccourcis.ts", "profils.ts", "etats-outils.ts"]);
    for (const m of PLANCHE_PARTAGES_COQUILLE) {
      expect(famillesDe([`${W}/planche2d/${m}`]), m).toEqual([]);
      expect(existsSync(new URL(`../planche2d/${m}`, import.meta.url)), m).toBe(true);
    }
    for (const m of ["Dessin2D.tsx", "BarreOutils.tsx", "brouillon.ts", "outils/ligne.ts", "rendus/canevas.ts", "accrochage/index.ts", "planche2d.css", "catalogue.test.ts", "profils-extra.ts"]) {
      expect(famillesDe([`${W}/planche2d/${m}`]), m).toEqual(["studio-planche"]);
    }
    expect(famillesDe([`${W}/VariantWorkspace.tsx`])).toEqual(["studio-planche"]);
    expect(famillesDe([`${W}/planche2d/catalogue.ts?used`])).toEqual([]);
  });

  it("build conforme : fichiers de chaque moteur, propres et partagés, verdict sans violation", () => {
    const c = construireCarte(sortiesConformes(), "b1");
    expect(c.verification).toEqual({ ok: true, violations: [] });
    expect(c.initial).toEqual(["/assets/index-a.css", "/assets/index-a.js"]);
    expect(c.moteurs["coquille-studio"].fichiers).toEqual(["/assets/StudioShell-b.js", "/assets/index-a.css", "/assets/index-a.js"]);
    expect(c.moteurs["planche-2d"].propres).toEqual(["/assets/VariantWorkspace-c.css", "/assets/VariantWorkspace-c.js", "/assets/partage-d.js"]);
    expect(c.moteurs["rendu-3d"].propres).toEqual(["/assets/Vue3DStudio-e.js", "/assets/three-f.js"]);
    expect(c.moteurs["rendu-3d"].taille).toBe(740);
    expect(c.moteurs.calcul.fichiers).toEqual(["/assets/studio.worker-g.js"]);
    // Lot F2 : le noyau exact (Worker et .wasm annexe) est un moteur à part ; ni l'entrée ni la 3D ne l'atteignent.
    expect(c.moteurs["noyau-exact"].fichiers).toEqual(["/assets/noyau-exact.worker-h.js", "/assets/occt-wasm-i.wasm"]);
    expect(c.initial).not.toContain("/assets/occt-wasm-i.wasm");
    expect(c.moteurs["rendu-3d"].fichiers).not.toContain("/assets/occt-wasm-i.wasm");
    // L'import dynamique n'entre jamais dans la fermeture statique.
    expect(fermetureStatique(c.morceaux, ["/assets/StudioShell-b.js"])).not.toContain("/assets/VariantWorkspace-c.js");
  });

  it("V03 : zod dans l'entrée, ou le modèle de la Planche dans l'ouverture de l'Atelier, font échouer le build", () => {
    expect(existsSync(new URL(`../../../../${SOURCE_ATELIER}`, import.meta.url))).toBe(true);
    const zod = sortiesConformes().map((o) => (o.isEntry ? { ...o, moduleIds: [...o.moduleIds!, `${NM}/zod/v4/core/core.js`] } : o));
    expect(construireCarte(zod, "b1").verification.violations.join("\n")).toMatch(/initial : .* contient « zod »/);
    const planche: SortieBuild = { type: "chunk", fileName: "assets/planche-p.js", taille: 1, moduleIds: ["/w/packages/sandbox-planche-model/src/geometrie-libre.ts"], imports: [], dynamicImports: [], css: [] };
    const ouvrir = (cle: "imports" | "dynamicImports") => construireCarte([...sortiesConformes().map((o) => (o.fileName === "assets/Atelier-z.js" ? { ...o, [cle]: [planche.fileName] } : o)), planche], "b1");
    expect(ouvrir("imports").verification.violations.join("\n")).toMatch(/atelier : \/assets\/planche-p\.js/);
    expect(ouvrir("dynamicImports").verification.ok).toBe(true);
  });

  it("V03 : les paquets lus par l'entrée restent déclarés sans effet de bord", () => {
    for (const p of ["core-geometry", "domain-model", "geodata-model", "sandbox-planche-model"]) {
      const paquet = JSON.parse(readFileSync(new URL(`../../../../../../packages/${p}/package.json`, import.meta.url), "utf8")) as { sideEffects?: boolean };
      expect(paquet.sideEffects, p).toBe(false);
    }
  });

  it("three.js importé statiquement par l'entrée : violation nommée", () => {
    const s = sortiesConformes().map((o) => (o.fileName === "assets/index-a.js" ? { ...o, imports: ["assets/three-f.js"] } : o));
    const c = construireCarte(s, "b1");
    expect(c.verification.ok).toBe(false);
    expect(c.verification.violations.join("\n")).toMatch(/initial : \/assets\/three-f\.js contient « three »/);
  });

  it("planche importée statiquement par la coquille : violation ; noyau exact dans la 3D : violation", () => {
    const s = sortiesConformes().map((o) => {
      if (o.fileName === "assets/StudioShell-b.js") return { ...o, imports: [...(o.imports ?? []), "assets/VariantWorkspace-c.js"] };
      if (o.fileName === "assets/Vue3DStudio-e.js") return { ...o, moduleIds: [...(o.moduleIds ?? []), `${NM}/manifold-3d/manifold.js`] };
      return o;
    });
    const v = construireCarte(s, "b1").verification.violations.join("\n");
    expect(v).toMatch(/coquille-studio : .*« studio-planche »/);
    expect(v).toMatch(/rendu-3d : .*« manifold »/);
  });

  it("modèle de l'Atelier ou de la Planche, ou zod, dans l'entrée du site : violation nommée (première ouverture au téléphone)", () => {
    const P = "/w/packages";
    for (const [module, famille] of [[`${P}/atelier-model/src/index.ts`, "modele-atelier"], [`${P}/planche-model/src/import-planche.ts`, "modele-planche"], ["/w/node_modules/zod/v4/classic/schemas.js", "zod"]] as const) {
      const s = sortiesConformes().map((o) => (o.fileName === "assets/index-a.js" ? { ...o, moduleIds: [...(o.moduleIds ?? []), module] } : o));
      expect(construireCarte(s, "b1").verification.violations.join("\n")).toMatch(new RegExp(`initial : /assets/index-a\\.js contient « ${famille} »`));
    }
    // Chargés à la demande (Atelier, Planche), ils ne touchent pas l'entrée.
    const s = sortiesConformes().map((o) => (o.fileName === "assets/Atelier-z.js" ? { ...o, moduleIds: [...(o.moduleIds ?? []), `${P}/atelier-model/src/index.ts`] } : o));
    expect(construireCarte(s, "b1").verification.ok).toBe(true);
  });

  it("bundle initial au-delà du plafond : violation chiffrée ; au plafond : conforme", () => {
    expect(PLAFOND_INITIAL_OCTETS).toBe(1_000_000);
    const avec = (taille: number) => sortiesConformes().map((o) => (o.fileName === "assets/index-a.js" ? { ...o, taille } : o));
    expect(construireCarte(avec(PLAFOND_INITIAL_OCTETS - 10), "b1").verification.ok).toBe(true);
    const v = construireCarte(avec(PLAFOND_INITIAL_OCTETS), "b1").verification.violations;
    expect(v).toEqual([`initial : ${PLAFOND_INITIAL_OCTETS + 10} octets > plafond ${PLAFOND_INITIAL_OCTETS} — démarrage léger : charger à la demande ce qui a été ajouté à l'entrée du site`]);
  });

  it("moteur introuvable dans le build : violation", () => {
    const s = sortiesConformes().filter((o) => !o.fileName.startsWith("assets/studio.worker"));
    expect(verifierDecoupage(construireCarte(s, "b1"))).toEqual(["calcul : morceau introuvable dans le build"]);
    const sansExact = sortiesConformes().filter((o) => !o.fileName.startsWith("assets/noyau-exact.worker"));
    expect(verifierDecoupage(construireCarte(sansExact, "b1"))).toEqual(["noyau-exact : morceau introuvable dans le build"]);
    const sansPlanche = sortiesConformes().filter((o) => !o.fileName.startsWith("assets/VariantWorkspace"));
    expect(construireCarte(sansPlanche, "b1").verification.violations).toContain("planche-2d : morceau introuvable dans le build");
  });

  it("classes du précache : disjointes, complètes, coquille puis profil puis facultatif (B.3-07)", () => {
    const c = construireCarte(sortiesConformes(), "b1");
    const liste = ["/index.html", "/chargement.json", "/assets/index-a.js", "/assets/index-a.css", "/assets/StudioShell-b.js", "/assets/VariantWorkspace-c.js",
      "/assets/VariantWorkspace-c.css", "/assets/partage-d.js", "/assets/Vue3DStudio-e.js", "/assets/three-f.js", "/assets/studio.worker-g.js", "/assets/noyau-exact.worker-h.js", "/assets/Atelier-z.js", "/parcelle/index.html"];
    const k = classesPrecache(c, liste);
    expect(k.coquille).toEqual(["/index.html", "/assets/index-a.js", "/assets/index-a.css"]);
    expect(k.profil).toEqual(["/chargement.json", "/assets/StudioShell-b.js", "/assets/VariantWorkspace-c.js", "/assets/VariantWorkspace-c.css", "/assets/partage-d.js"]);
    expect(k.facultatif).toEqual(["/assets/Vue3DStudio-e.js", "/assets/three-f.js", "/assets/studio.worker-g.js", "/assets/noyau-exact.worker-h.js", "/assets/Atelier-z.js", "/parcelle/index.html"]);
    expect([...k.coquille, ...k.profil, ...k.facultatif].sort()).toEqual([...liste].sort());
  });
});

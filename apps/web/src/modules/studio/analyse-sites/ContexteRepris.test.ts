// Studio 05 (P.118 bis) : la zone d'étude tirée du contour indicatif du site se lit « estimée », la parcelle juridique
// absente n'est pas inventée.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContexteRepris } from "./ContexteRepris";

const geometrie = { id: "s1", revision: "3" };

describe("ContexteRepris — zone d'étude estimée", () => {
  it("titre et surface marqués estimés ; une zone GeoData choisie garde ses libellés", () => {
    const html = (estimee: boolean) => renderToStaticMarkup(createElement(ContexteRepris, { contexte: {
      format: "fadi.site-context/1", site: geometrie, transformations: [],
      perimetres: [{ role: "zone-etude", geometrie, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null,
        surfaceMesuree: { m2: 3712.4, source: geometrie }, ...(estimee ? { estimee: true as const } : {}) }],
    } }));
    expect(html(true)).toContain("Zone d’étude estimée (contour indicatif du site, non cadastral)");
    expect(html(true)).toContain("Surface ellipsoïdale estimée (m²)");
    expect(html(true)).not.toContain("Parcelle");
    expect(html(false)).not.toContain("estimée");
  });

  it("aucun identifiant technique hors de la section pliée ; noms du site et de la zone, surface arrondie au m²", () => {
    const site = { id: "site_abc", revision: "1" }, zone = { id: "gdzone_def", revision: "2" };
    const html = (noms?: Record<string, string>) => renderToStaticMarkup(createElement(ContexteRepris, { contexte: {
      format: "fadi.site-context/1", site, transformations: [],
      perimetres: [
        { role: "parcelle-juridique", geometrie: site, repere: { type: "cadastral", crs: "EPSG:26191", unite: "m" },
          surfaceDeclaree: { m2: 400, source: site }, surfaceMesuree: { m2: 400.4, source: site } },
        { role: "zone-etude", geometrie: zone, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null,
          surfaceMesuree: { m2: 1230173.781610459, source: zone } },
      ],
    }, noms }));
    const avec = html({ site_abc: "Site de recette", gdzone_def: "Zone de recette" });
    const [visible, plie] = avec.split("<details");
    expect(visible).not.toMatch(/site_abc|gdzone_def/);
    expect(plie).toContain("site_abc / 1");
    expect(plie).toContain("gdzone_def / 2");
    expect(visible).toContain('<span translate="no">Site de recette</span>');
    expect(visible).toContain('<span translate="no">Zone de recette</span>');
    expect(visible).toContain("1\u202f230\u202f174");
    expect(visible).not.toContain("781610459");
    // Sans nom lu (fichier importé, impression), le libellé du rôle suffit : rien n'est inventé.
    expect(html().split("<details")[0]).not.toMatch(/site_abc|gdzone_def|translate="no"/);
  });

  it("à l'impression : « Nom non imprimé » à la place des noms (traduisible), références ouvertes (P2 et P3 du 22.12.2026)", () => {
    const site = { id: "site_abc", revision: "1" }, zone = { id: "gdzone_def", revision: "2" };
    const html = renderToStaticMarkup(createElement(ContexteRepris, { impression: true, noms: { site_abc: "Site de recette" }, contexte: {
      format: "fadi.site-context/1", site, transformations: [],
      perimetres: [{ role: "zone-etude", geometrie: zone, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null,
        surfaceMesuree: { m2: 12, source: zone } }],
    } }));
    expect(html).not.toContain("Site de recette");
    expect(html.split("<details")[0]!.match(/<span>Nom non imprimé<\/span>/g)).toHaveLength(2);
    expect(html).toContain('<details class="as-references-techniques" open="" data-contexte-references="true">');
    expect(html).toContain("site_abc / 1");
    expect(html).toContain("gdzone_def / 2");
  });
});

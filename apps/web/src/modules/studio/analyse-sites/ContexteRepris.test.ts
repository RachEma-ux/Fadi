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
});

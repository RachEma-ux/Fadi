import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Materiau, SurfaceMatiere } from "@parcours/sandbox-planche-model";
import { inverserVert, reunirRugositeEtCreux } from "./images-scene";
import { SectionSurface, contenuSurface, resumeSurface, useSaisieSurface } from "./section-surface";

const image = (c: string) => ({ empreinte: c.repeat(64), largeurPx: 1024, hauteurPx: 1024, type: "image/jpeg" as const });
const texture = { ...image("a"), largeur: 2, hauteur: 2, licence: "Licence d'essai" };
function Essai({ matiere }: { matiere: Materiau }) {
  return <SectionSurface matiere={matiere} saisie={useSaisieSurface(matiere)} />;
}
const rendu = (surface?: SurfaceMatiere, plus: Partial<Materiau> = { texture }) => renderToStaticMarkup(<Essai matiere={{ id: "m", nom: "M", couleur: "#808080", ...(surface ? { surface } : {}), ...plus }} />);

describe("section « Rugosité et relief »", () => {
  it("pliée par défaut, « Non évalué » sans donnée, et aucune valeur proposée", () => {
    const html = rendu();
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toMatch(/<summary>.*Rugosité et relief.*Non évalué.*<\/summary>/);
    expect(html).toMatch(/<input[^>]*data-planche-surface-rugosite="true" value=""/);
  });

  it("le résumé dit la valeur ou le nombre d'images ; l'image remplace la valeur", () => {
    expect(resumeSurface({ rugosite: 0.4 })).toBe("Rugosité 0,4");
    expect(resumeSurface({ rugosite: 0.4, imageRugosite: image("b"), imageCreux: image("d") })).toBe("2 images");
    expect(contenuSurface({ rugosite: 0.4, imageRelief: image("c"), sensRelief: "opengl" })).toBe("Rugosité, relief");
    expect(contenuSurface(undefined)).toBe("");
  });

  it("chaque image a son retrait ; le sens n'apparaît qu'avec le relief", () => {
    const html = rendu({ imageRelief: image("c"), sensRelief: "directx" });
    expect(html).toContain('data-planche-surface-retirer="imageRelief"');
    expect(html).toMatch(/<option value="directx" selected=""/);
    expect(rendu({ rugosite: 0.4 })).not.toContain("data-planche-surface-sens");
  });

  it("dit le jour de lecture à la source quand il est connu", () => {
    expect(rendu({ rugosite: 0.4 }, { texture, lueLe: "2026-12-25" })).toMatch(/data-planche-surface-lue="true">[^<]*25\.12\.2026/);
    expect(rendu({ rugosite: 0.4 })).not.toContain("data-planche-surface-lue");
  });
});

describe("images de surface de la scène", () => {
  const px = (r: number, v: number, b: number) => new Uint8ClampedArray([r, v, b, 255]);
  it("creux dans le rouge, rugosité dans le vert, blanc sans l'une d'elles", () => {
    const unir = (r: Uint8ClampedArray | null, c: Uint8ClampedArray | null) => { const s = new Uint8ClampedArray(4); reunirRugositeEtCreux(s, r, c); return [...s]; };
    expect(unir(px(90, 90, 90), px(200, 200, 200))).toEqual([200, 90, 0, 255]);
    expect(unir(px(90, 90, 90), null)).toEqual([255, 90, 0, 255]);
    expect(unir(null, px(200, 200, 200))).toEqual([200, 255, 0, 255]);
  });
  it("le relief DirectX se tourne en inversant le vert seul", () => {
    const p = px(120, 30, 250);
    inverserVert(p);
    expect([...p]).toEqual([120, 225, 250, 255]);
  });
});

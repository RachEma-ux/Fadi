/** F10, lot 1 : calage d'un fond par résolution et échelle (point 30 validé le 29.11.2026). */
import { describe, expect, it } from "vitest";
import { type Fond, calerFond, choisirMethode, echelleParResolution, estFond, importerFond, resolutionDeclaree, saisirResolution, versPlan } from "./fonds.js";
import { modeleVide } from "./geometrie-libre.js";

const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const fondDe = (m: ReturnType<typeof modeleVide>, id: string) => m.annotations!.fonds![id] as Fond;

function png(pHYs: { x: number; y: number; unite: number } | null): Uint8Array {
  const octets = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const bloc = (type: string, donnees: number[]) => {
    const n = donnees.length;
    octets.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...[...type].map((c) => c.charCodeAt(0)), ...donnees, 0, 0, 0, 0);
  };
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  bloc("IHDR", [...u32(10), ...u32(10), 8, 2, 0, 0, 0]);
  if (pHYs) bloc("pHYs", [...u32(pHYs.x), ...u32(pHYs.y), pHYs.unite]);
  bloc("IDAT", [0]);
  bloc("IEND", []);
  return new Uint8Array(octets);
}
function jpeg(unite: number, x: number, y = x): Uint8Array {
  const app0 = [0xff, 0xe0, 0, 16, ...[..."JFIF"].map((c) => c.charCodeAt(0)), 0, 1, 1, unite, x >> 8, x & 255, y >> 8, y & 255, 0, 0];
  return new Uint8Array([0xff, 0xd8, ...app0, 0xff, 0xda, 0, 2]);
}

describe("Résolution déclarée par le fichier", () => {
  it("PNG pHYs en points par mètre → ppp ; sans unité ou absent → null", () => {
    expect(resolutionDeclaree(png({ x: 11811, y: 11811, unite: 1 }))).toBe(300);
    expect(resolutionDeclaree(png({ x: 2835, y: 2835, unite: 1 }))).toBe(72.01);
    expect(resolutionDeclaree(png({ x: 1, y: 1, unite: 0 }))).toBeNull();
    expect(resolutionDeclaree(png(null))).toBeNull();
  });
  it("JPEG JFIF en pouces ou en centimètres ; rapport d'aspect seul ou anisotrope → null ; autre format → null", () => {
    expect(resolutionDeclaree(jpeg(1, 300))).toBe(300);
    expect(resolutionDeclaree(jpeg(2, 118))).toBe(299.72);
    expect(resolutionDeclaree(jpeg(0, 1))).toBeNull();
    expect(resolutionDeclaree(jpeg(1, 300, 150))).toBeNull();
    expect(resolutionDeclaree(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("Calage par résolution et échelle", () => {
  const importe = (pppLu: number | null, original?: { largeurPx: number; hauteurPx: number }) => {
    const r = importerFond(modeleVide(), {
      nom: "plan-rdc-scan.png",
      image: PNG_1PX,
      largeurPx: 3508,
      hauteurPx: 2480,
      altitude: 0,
      pppLu,
      ...(original ? { original: { id: "sbxfond_00000000-0000-0000-0000-000000000000", empreinte: "0".repeat(64), taille: 10, type: "image/png" as const, ...original } } : {}),
    });
    if (!r.ok) throw new Error(r.erreur);
    return r;
  };

  it("300 ppp lus, 1:100 saisi : 1 px = 8,47 mm, A4 → 29,70 × 21,00 m ; coin haut gauche et rotation inchangés ; un pas", () => {
    const r = importe(300);
    expect(fondDe(r.modele, r.id).resolution).toEqual({ ppp: 300, lue: 300, echelle: null });
    let m = choisirMethode(r.modele, r.id, "resolution");
    if (!m.ok) throw new Error();
    expect(calerFond(m.modele, r.id)).toEqual({ ok: false, erreur: "echelle-dessin" });
    m = saisirResolution(m.modele, r.id, { echelle: 100 });
    if (!m.ok) throw new Error();
    const avant = fondDe(m.modele, r.id);
    const coin = versPlan(avant.pose, { u: 0, v: 0 });
    const c = calerFond(m.modele, r.id);
    if (!c.ok) throw new Error(c.erreur);
    const f = fondDe(c.modele, r.id);
    expect(f.pose.echelle).toBeCloseTo(0.0254 / 3, 12);
    expect(f.largeurPx * f.pose.echelle).toBeCloseTo(29.7, 2);
    expect(f.hauteurPx * f.pose.echelle).toBeCloseTo(21.0, 2);
    expect(versPlan(f.pose, { u: 0, v: 0 }).x).toBeCloseTo(coin.x, 9);
    expect(versPlan(f.pose, { u: 0, v: 0 }).y).toBeCloseTo(coin.y, 9);
    expect(f.pose.rotation).toBe(avant.pose.rotation);
    expect(f.cale).toBe(true);
    expect(estFond(r.id, f)).toBe(true);
  });

  it("sans résolution lue : refusé tant qu'elle n'est pas saisie ; valeurs invalides refusées", () => {
    const r = importe(null);
    expect(fondDe(r.modele, r.id).resolution).toBeUndefined();
    let m = choisirMethode(r.modele, r.id, "resolution");
    if (!m.ok) throw new Error();
    m = saisirResolution(m.modele, r.id, { echelle: 50 });
    if (!m.ok) throw new Error();
    expect(calerFond(m.modele, r.id)).toEqual({ ok: false, erreur: "resolution" });
    expect(saisirResolution(m.modele, r.id, { ppp: -1 })).toEqual({ ok: false, erreur: "resolution" });
    expect(saisirResolution(m.modele, r.id, { echelle: 0 })).toEqual({ ok: false, erreur: "echelle-dessin" });
    const s = saisirResolution(m.modele, r.id, { ppp: 600 });
    if (!s.ok) throw new Error();
    expect(fondDe(s.modele, r.id).resolution).toEqual({ ppp: 600, lue: null, echelle: 50 });
    expect(calerFond(s.modele, r.id).ok).toBe(true);
  });

  it("la résolution porte sur l'original : image réduite de moitié pour l'affichage → un pixel affiché vaut deux pixels d'origine", () => {
    const r = importe(300, { largeurPx: 7016, hauteurPx: 4960 });
    const f = { ...fondDe(r.modele, r.id), resolution: { ppp: 300, lue: 300, echelle: 100 } };
    expect(echelleParResolution(f)).toBeCloseTo((2 * 0.0254 * 100) / 300, 12);
  });

  it("un fond reçu avec une résolution invalide ou une méthode inconnue est refusé", () => {
    const r = importe(300);
    const f = fondDe(r.modele, r.id);
    expect(estFond(r.id, { ...f, methode: "resolution" })).toBe(true);
    expect(estFond(r.id, { ...f, methode: "autre" })).toBe(false);
    expect(estFond(r.id, { ...f, resolution: { ppp: 0, lue: null, echelle: null } })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { constituerReferenceSite } from "../reference-site.js";
import { assemblerLectureSite } from "../site.js";
import { constituerEnveloppeSite, lireEnveloppeSite } from "../contrats.js";
import { empreinteCanonique } from "../prix/hachage.js";
import {
  COLORGRAM_DEFAULT_PROFILE, createColorgramSession, estPaletteOrigine, lirePresentationStudio, originalColorgramPalette, presentationStudio,
  resolvePalette, validateColorgramSession, validatePalette, type PaletteV1,
} from "./index.js";

/** Ce que l'application écrivait avant le rôle Eau : cinq rôles, cinq couleurs d'origine. */
const REVISION_AVANT = JSON.stringify(["geodata-native", "1", "#F3F4F1", "#D4DACE", "#FFFFFF", "#E6E6E6", "#3A3F45"]);
function sansEau(p: PaletteV1) {
  const { water, ...bindings } = p.bindings;
  return { ...p, colors: p.colors.filter((c) => c.id !== water), bindings };
}
const styleSansEau = (p: PaletteV1) => {
  const style = resolvePalette(p);
  const { water: _, ...roles } = style.roles;
  return { ...style, roles };
};
const lire = (x: unknown): PaletteV1 => {
  const v = validatePalette(x);
  if (!v.ok) throw new Error(v.path);
  return v.value;
};

describe("Colorgram X-224 — rôle Eau", () => {
  it("une couleur d'eau affectée est résolue et change l'identité du style", () => {
    const o = originalColorgramPalette();
    const p = { ...o, colors: o.colors.map((c) => (c.id === o.bindings.water ? { ...c, hex: "#0A5C8C" as const } : c)) };
    expect(resolvePalette(p).roles.water).toBe("#0A5C8C");
    expect(resolvePalette(p).styleRevision).not.toBe(resolvePalette(o).styleRevision);
    expect(estPaletteOrigine(p)).toBe(false);
  });

  it("une palette d'avant le rôle Eau se lit avec un rôle non affecté et garde l'identité de son style", () => {
    const lue = lire(sansEau(originalColorgramPalette()));
    expect(lue.bindings.water).toBeNull();
    expect(resolvePalette(lue).roles.water).toBe(COLORGRAM_DEFAULT_PROFILE.roles.water);
    expect(resolvePalette(lue).styleRevision).toBe(REVISION_AVANT);
    expect(resolvePalette(originalColorgramPalette()).styleRevision).toBe(REVISION_AVANT);
    expect(estPaletteOrigine(lue)).toBe(true);
    // Toute autre clé absente reste refusée.
    const { roads: _, ...bindings } = originalColorgramPalette().bindings;
    expect(validatePalette({ ...originalColorgramPalette(), bindings })).toEqual({ ok: false, path: "bindings" });
  });

  it("un brouillon et une présentation Studio d'avant restent lisibles", () => {
    const s = createColorgramSession("carte", "1", { id: "h", at: "2026-12-06T00:00:00Z", action: "initial" });
    const avant = {
      ...s, draft: sansEau(s.draft), applied: sansEau(s.applied), appliedStyle: styleSansEau(s.applied),
      history: s.history.map((h) => ({ ...h, snapshot: sansEau(h.snapshot) })),
    };
    const lue = validateColorgramSession(JSON.parse(JSON.stringify(avant)));
    expect(lue.ok && lue.value.appliedStyle.styleRevision).toBe(REVISION_AVANT);
    const p = presentationStudio({ id: "c", revision: 2, colorgram: null });
    expect(p.style.styleRevision).toBe(REVISION_AVANT);
    expect(lirePresentationStudio({ ...p, style: styleSansEau(originalColorgramPalette()) })).not.toBeNull();
  });

  it("une enveloppe de site d'avant est relue telle quelle, sous la même empreinte", () => {
    const reference = constituerReferenceSite(assemblerLectureSite({
      entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 0, lat: 0 }, rayonM: 500 },
      maintenant: new Date("2026-11-27T10:00:00Z"), unites: null, fiche: null, prix: null, terrain: null, services: { ok: true, valeur: [] },
    }), [], new Date("2026-11-27T10:05:00Z"));
    const r = constituerEnveloppeSite(reference, { appliquee: originalColorgramPalette(), transmissible: true });
    if (!r.ok) throw new Error(r.erreur);
    const { empreinte: _, ...contenu } = { ...r.enveloppe, colorgram: { etat: "appliquee" as const, style: styleSansEau(originalColorgramPalette()) } };
    const avant = { ...contenu, empreinte: empreinteCanonique(contenu) };
    expect(lireEnveloppeSite(JSON.parse(JSON.stringify(avant)))).toEqual({ ok: true, enveloppe: avant });
    const truquee = { ...contenu, colorgram: { etat: "appliquee", style: { ...contenu.colorgram.style, roles: { ...contenu.colorgram.style.roles, ground: "#000000" } } } };
    expect(lireEnveloppeSite({ ...truquee, empreinte: empreinteCanonique(truquee) }).ok).toBe(false);
  });
});

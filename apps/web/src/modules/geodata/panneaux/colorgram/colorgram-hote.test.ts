import { describe, expect, it, vi } from "vitest";
import { appliquer, editColorgramSession, originalColorgramPalette, resolvePalette, type PaletteV1, type SessionColorgram } from "@parcours/geodata-model";
import en from "../../../../lib/i18n/en.json";
import type { BrouillonColorgramRecu, CatalogueColorgramRecu } from "../../client";
import {
  adapterCatalogue, adapterPersonnelles, allerA, choixEnregistrementPalette, SESSION_LOCALE, estConflit, favorisParGenre, MESSAGES,
  messageErreur, paletteDeCarte, sessionDuBrouillon, sessionNeuve, SynchroBrouillon, type Horloge,
} from "./colorgram-hote";

let n = 0;
const horloge: Horloge = { id: () => `h${++n}`, maintenant: () => "2026-12-05T18:00:00.000Z" };
const autre: PaletteV1 = { ...originalColorgramPalette(), colors: originalColorgramPalette().colors.map((c, i) => ({ ...c, hex: i === 0 ? "#123456" : c.hex })) };
const brouillon = (s: SessionColorgram, revision: number): BrouillonColorgramRecu => ({ carte: s.mapId, revision, session: s, creeLe: "", modifieLe: "" });
const erreur = (statut: number, code: string, corps: Record<string, unknown> = {}, message = "Refus serveur") => Object.assign(new Error(message), { statut, code, corps });

/** Minuteur manuel : l'anti-rebond est déclenché explicitement. */
function minuteur() {
  const actifs = new Map<number, () => void>();
  let id = 0;
  return {
    temps: { setTimeout: (f: () => void) => { actifs.set(++id, f); return id; }, clearTimeout: (k: unknown) => { actifs.delete(k as number); } },
    nombre: () => actifs.size,
    declencher: () => { const fs = [...actifs.values()]; actifs.clear(); fs.forEach((f) => f()); },
  };
}

describe("Colorgram CG-B — session et catalogue (purs)", () => {
  it("session neuve : palette d'origine, ou palette enregistrée avec la carte (brouillon = appliqué)", () => {
    const s = sessionNeuve("gdcarte_1", "3", null, horloge);
    expect(s).toMatchObject({ mapId: "gdcarte_1", baseMapRevision: "3", cursor: 0, draft: originalColorgramPalette() });
    const t = sessionNeuve("gdcarte_1", "3", autre, horloge);
    expect(t.draft).toEqual(autre);
    expect(t.applied).toEqual(autre);
    expect(t.appliedStyle).toEqual(resolvePalette(autre));
    expect(t.history).toHaveLength(1);
    expect(sessionNeuve(SESSION_LOCALE, "0", null, horloge).mapId).toBe("local");
  });

  it("palette de carte : lue seulement si le modèle la valide ; carte ancienne ou illisible → null", () => {
    expect(paletteDeCarte({ colorgram: { schemaVersion: 1, palette: autre } })).toEqual(autre);
    expect(paletteDeCarte({ colorgram: null })).toBeNull();
    expect(paletteDeCarte({})).toBeNull();
    expect(paletteDeCarte({ colorgram: { palette: { faux: true } } })).toBeNull();
    expect(paletteDeCarte(null)).toBeNull();
  });

  it("brouillon reçu revalidé ; historique restauré par curseur, hors bornes inchangé", () => {
    const s = sessionNeuve("gdcarte_1", "1", null, horloge);
    const r = editColorgramSession(s, { type: "modifier", id: s.draft.colors[0]!.id, hex: "#ABCDEF" }, { id: "e1", at: "t", action: "Modifier une couleur" });
    if (!r.ok) throw new Error("édition");
    expect(sessionDuBrouillon(brouillon(r.value, 2))).toEqual(r.value);
    expect(sessionDuBrouillon(brouillon({ ...r.value, cursor: 9 }, 2))).toBeNull();
    expect(allerA(r.value, 0).draft).toEqual(s.draft);
    expect(allerA(r.value, 0).cursor).toBe(0);
    expect(allerA(r.value, 5)).toBe(r.value);
  });

  it("catalogue : ambiances et démonstrations lues en base, entrées invalides écartées, « vide » transmis tel quel", () => {
    const c: CatalogueColorgramRecu = {
      ambiances: [{ id: "Night", hue: 230, saturation: 30, lightness: 20 }, { id: "Inventee", hue: 1, saturation: 1, lightness: 1 }],
      palettes: [{ id: "demo-1", nom: "Démo", publieeLe: null, palette: autre }, { id: "demo-2", nom: "Faux", publieeLe: null, palette: { faux: 1 } as unknown as PaletteV1 }],
      etats: { ambiances: "chargees", palettes: "chargees" }, fichiers: [],
    };
    const a = adapterCatalogue(c);
    expect([...a.parametres.keys()]).toEqual(["Night"]);
    expect(a.demonstrations).toEqual([{ id: "demo-1", name: "Démo", palette: autre }]);
    expect(a.ecartees).toBe(2);
    const vide = adapterCatalogue({ ambiances: [], palettes: [], etats: { ambiances: "vide", palettes: "vide" }, fichiers: [] });
    expect(vide).toMatchObject({ demonstrations: [], etats: { ambiances: "vide", palettes: "vide" } });
    expect(vide.parametres.size).toBe(0);
  });

  it("palettes privées, favoris de démonstration ; même nom → remplacement sous révision, sinon création", () => {
    const privees = [{ id: "p1", nom: "Nuit", revision: 4, palette: autre, creeLe: "", modifieLe: "" }];
    expect(adapterPersonnelles(privees)).toEqual([{ id: "p1", name: "Nuit", palette: autre }]);
    expect(favorisParGenre([{ genre: "demonstration", paletteId: "d1", creeLe: "" }, { genre: "personnelle", paletteId: "p1", creeLe: "" }])).toEqual({ demonstration: ["d1"], personnelle: ["p1"] });
    expect(choixEnregistrementPalette(" nuit ", privees)).toEqual({ type: "modifier", id: "p1", revision: 4, nom: "nuit" });
    expect(choixEnregistrementPalette("Aube", privees)).toEqual({ type: "creer", nom: "Aube" });
  });

  it("erreurs : message du serveur ou du réseau, jamais de valeur inventée ; conflit reconnu par statut et code", () => {
    expect(messageErreur(erreur(0, "reseau", {}, "Réseau indisponible"))).toBe("Réseau indisponible");
    expect(messageErreur({})).toBe("Action impossible. Réessayez.");
    expect(estConflit(erreur(409, "revision_conflict"))).toBe(true);
    expect(estConflit(erreur(409, "limite_brouillons"))).toBe(false);
  });

  it("chaque message de l'hôte a sa traduction anglaise", () => {
    const d = en as Record<string, string>;
    for (const m of Object.values(MESSAGES)) expect(d[m], m).toBeTruthy();
  });
});

describe("Colorgram CG-B — écriture du brouillon (anti-rebond, révision, conflit)", () => {
  const s0 = sessionNeuve("gdcarte_1", "1", null, horloge);
  const s1 = appliquer(s0);

  it("anti-rebond : la dernière session programmée est seule écrite, sous la révision attendue, puis la révision suit", async () => {
    const m = minuteur();
    const ecrire = vi.fn(async (_c: string, r: number | null, s: SessionColorgram) => brouillon(s, (r ?? 0) + 1));
    const ecrit = vi.fn();
    const sy = new SynchroBrouillon("gdcarte_1", null, ecrire, { ecrit, conflit: vi.fn(), erreur: vi.fn() }, 800, m.temps);
    sy.programmer(s0);
    sy.programmer(s1);
    expect(m.nombre()).toBe(1);
    expect(ecrire).not.toHaveBeenCalled();
    m.declencher();
    await sy.vider();
    expect(ecrire).toHaveBeenCalledTimes(1);
    expect(ecrire).toHaveBeenLastCalledWith("gdcarte_1", null, s1);
    expect(sy.revision).toBe(1);
    sy.programmer(s0);
    await sy.vider();
    expect(ecrire).toHaveBeenLastCalledWith("gdcarte_1", 1, s0);
    expect(sy.revision).toBe(2);
    expect(ecrit).toHaveBeenCalledTimes(2);
  });

  it("409 : rien n'est réécrit, le brouillon serveur et sa révision sont rendus à l'hôte", async () => {
    const serveur = brouillon(s1, 7);
    const ecrire = vi.fn(async () => { throw erreur(409, "revision_conflict", { revisionCourante: 7, brouillon: serveur }); });
    const conflit = vi.fn();
    const sy = new SynchroBrouillon("gdcarte_1", 3, ecrire, { ecrit: vi.fn(), conflit, erreur: vi.fn() }, 800, minuteur().temps);
    sy.programmer(s0);
    await sy.vider();
    expect(conflit).toHaveBeenCalledWith(serveur);
    expect(sy.revision).toBe(7);
    expect(sy.attente).toBe(false);
    await sy.vider();
    expect(ecrire).toHaveBeenCalledTimes(1);
  });

  it("réseau indisponible : message clair, la session reste en attente et repart à l'écriture suivante", async () => {
    let echec = true;
    const ecrire = vi.fn(async (_c: string, r: number | null, s: SessionColorgram) => { if (echec) throw erreur(0, "reseau", {}, "Réseau indisponible"); return brouillon(s, (r ?? 0) + 1); });
    const message = vi.fn();
    const sy = new SynchroBrouillon("gdcarte_1", 2, ecrire, { ecrit: vi.fn(), conflit: vi.fn(), erreur: message }, 800, minuteur().temps);
    sy.programmer(s1);
    await sy.vider();
    expect(message).toHaveBeenCalledWith("Réseau indisponible");
    expect(sy.attente).toBe(true);
    echec = false;
    await sy.vider();
    expect(ecrire).toHaveBeenLastCalledWith("gdcarte_1", 2, s1);
    expect(sy.revision).toBe(3);
  });

  it("brouillon supprimé ailleurs (404) : recréé une seule fois avec la session de l'onglet", async () => {
    const ecrire = vi.fn(async (_c: string, r: number | null, s: SessionColorgram) => { if (r !== null) throw erreur(404, "not_found"); return brouillon(s, 1); });
    const sy = new SynchroBrouillon("gdcarte_1", 5, ecrire, { ecrit: vi.fn(), conflit: vi.fn(), erreur: vi.fn() }, 800, minuteur().temps);
    sy.programmer(s1);
    await sy.vider();
    expect(ecrire.mock.calls.map((c) => c[1])).toEqual([5, null]);
    expect(sy.revision).toBe(1);
  });

  it("arrêtée : plus aucune écriture", async () => {
    const m = minuteur();
    const ecrire = vi.fn(async (_c: string, _r: number | null, s: SessionColorgram) => brouillon(s, 1));
    const sy = new SynchroBrouillon("gdcarte_1", null, ecrire, { ecrit: vi.fn(), conflit: vi.fn(), erreur: vi.fn() }, 800, m.temps);
    sy.programmer(s1);
    sy.arreter();
    expect(m.nombre()).toBe(0);
    await sy.vider();
    expect(ecrire).not.toHaveBeenCalled();
  });
});

describe("GWS-533 · renommer une palette privée", () => {
  const p = (id: string, nom: string, revision = 3) => ({ id, nom, revision, palette: {} as never, creeLe: "", modifieLe: "" });
  it("révision de la liste, nom nettoyé ; un nom porté par une autre palette est refusé, la palette elle-même peut changer de casse", async () => {
    const { choixRenommagePalette } = await import("./colorgram-hote");
    const liste = [p("a", "Quartier ocre", 4), p("b", "Front de mer")];
    expect(choixRenommagePalette("a", "  Variante ", liste)).toEqual({ ok: true, id: "a", revision: 4, nom: "Variante" });
    expect(choixRenommagePalette("a", "front de MER", liste)).toEqual({ ok: false, motif: "nomPris" });
    expect(choixRenommagePalette("a", "QUARTIER OCRE", liste)).toMatchObject({ ok: true, nom: "QUARTIER OCRE" });
    expect(choixRenommagePalette("z", "Autre", liste)).toEqual({ ok: false, motif: "paletteIntrouvable" });
  });
});

describe("GWS-557 · palette Colorgram dans l'image exportée", () => {
  const pal = (sol: string, contour: string): PaletteV1 => ({ schemaVersion: 1, mood: "Auto" as never, colors: [{ id: "s", hex: sol as never, locked: false }, { id: "c", hex: contour as never, locked: false }],
    bindings: { ground: "s", vegetation: null, roads: null, buildings: null, studyBoundary: "c", water: null } });
  const libelles = { ground: "Sol", vegetation: "Végétation", roads: "Voirie", buildings: "Bâtiments", studyBoundary: "Contour de la zone", water: "Eau" };
  it("provenance par égalité exacte : privée, puis démonstration, sinon composée ; jamais supposée", async () => {
    const { provenancePalette } = await import("./colorgram-hote");
    const a = pal("#C9A46B", "#3A3F45");
    expect(provenancePalette(a, [{ id: "p", name: "Quartier ocre", palette: pal("#c9a46b", "#3a3f45") }], [])).toBe("Palette privée « Quartier ocre »");
    expect(provenancePalette(a, [], [{ id: "d", name: "Dunes", palette: a }])).toBe("Palette de démonstration « Dunes »");
    expect(provenancePalette(a, [{ id: "p", name: "Proche", palette: pal("#C9A46B", "#000000") }], [])).toBe("Palette composée dans Colorgram");
    // Plusieurs palettes identiques : toutes nommées.
    expect(provenancePalette(a, [{ id: "p1", name: "Ocre", palette: a }, { id: "p2", name: "Ocre bis", palette: a }], [])).toBe("Palettes privées identiques « Ocre », « Ocre bis »");
    // Une seule palette dont le nom porte une virgule : singulier.
    expect(provenancePalette(a, [{ id: "p1", name: "Ocre, clair", palette: a }], [])).toBe("Palette privée « Ocre, clair »");
  });
  it("liste absente (non lue) et liste vide sont distinguées", async () => {
    const { provenancePalette } = await import("./colorgram-hote");
    const a = pal("#C9A46B", "#3A3F45");
    expect(provenancePalette(a, [], [])).toBe("Palette composée dans Colorgram");
    expect(provenancePalette(a, null, [])).toBe("Provenance de la palette non évaluée");
    expect(provenancePalette(a, [], null)).toBe("Provenance de la palette non évaluée");
    // Trouvée dans la liste lue : nommée même si l'autre liste manque.
    expect(provenancePalette(a, null, [{ id: "d", name: "Dunes", palette: a }])).toBe("Palette de démonstration « Dunes »");
  });
  it("seuls les rôles peints sur la carte sont légendés ; couleurs natives : aucun bloc", async () => {
    const { colorgramExporte } = await import("./colorgram-hote");
    const ZONE = new Set(["studyBoundary"] as const);
    const r = colorgramExporte(pal("#C9A46B", "#3A3F45"), "image", libelles, [], [], ZONE);
    // Sous un fond image, seul le contour est peint (couleurs du fournisseur protégées).
    expect(r?.roles).toEqual([{ libelle: "Contour de la zone", couleur: "#3A3F45" }]);
    expect(r?.provenance).toBe("Palette composée dans Colorgram");
    expect(colorgramExporte(originalColorgramPalette(), "neutre", libelles, [], [], ZONE)).toBeNull();
    // Aucune zone d'étude affichée : le contour de zone n'est pas légendé.
    const avecZone = colorgramExporte(pal("#C9A46B", "#3A3F45"), "neutre", libelles, [], [], ZONE)!.roles.map((x) => x.libelle);
    const sansZone = colorgramExporte(pal("#C9A46B", "#3A3F45"), "neutre", libelles, [], [], new Set())!.roles.map((x) => x.libelle);
    expect(avecZone).toContain(libelles.studyBoundary);
    expect(sansZone).not.toContain(libelles.studyBoundary);
  });
});

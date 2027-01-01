/**
 * Colorgram CG-A — cas limites, propriétés et entrées hostiles (revue Claude du noyau livré par Codex 1, #692).
 * Hasard injecté par un générateur à graine : chaque séquence est rejouable à l'identique.
 */
import { describe, expect, it } from "vitest";
import {
  COLORGRAM_DEFAULT_PROFILE, COLORGRAM_HISTORY_LIMIT, COLORGRAM_MOODS, COLORGRAM_ROLES, COLORGRAM_TEXT_LIMIT,
  annuler, appliquer, colorgramShades, createColorgramSession, editColorgramPalette, editColorgramSession,
  generateColorgramHex, normalizeColorgramHex, originalColorgramPalette, resolvePalette, retablir,
  validateColorgramSession, validatePalette,
  type ColorgramEdit, type PaletteV1, type SessionColorgram,
} from "./index.js";

const HEX = /^#[0-9A-F]{6}$/;
const meta = (n: number) => ({ id: `h-${n}`, at: "2026-12-05T17:00:00+01:00", action: `action ${n}` });
const parameters = { hue: 200, saturation: 40, lightness: 50 };

/** mulberry32 : générateur déterministe à graine, valeurs dans [0, 1). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ok<T>(result: { ok: true; value: T } | { ok: false; path: string }): T {
  if (!result.ok) throw new Error(`refusé : ${result.path}`);
  return result.value;
}

const roundTrip = (session: SessionColorgram) => validateColorgramSession(JSON.parse(JSON.stringify(session)));

/** Commande aléatoire tirée d'une graine (IDs pris dans la palette courante, parfois inconnus). */
function randomCommand(palette: PaletteV1, rnd: () => number, counter: { n: number }): ColorgramEdit | "annuler" | "retablir" | "appliquer" {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
  const id = rnd() < 0.1 ? "inconnu" : pick(palette.colors).id;
  switch (Math.floor(rnd() * 13)) {
    case 0: return { type: "modifier", id, hex: `#${Math.floor(rnd() * 0xffffff).toString(16).padStart(6, "0")}` };
    case 1: return { type: "verrouiller", id, locked: rnd() < 0.5 };
    case 2: return { type: "choisirAmbiance", mood: pick(COLORGRAM_MOODS) };
    case 3: return { type: "affecter", role: pick(COLORGRAM_ROLES), id: rnd() < 0.2 ? null : pick(palette.colors).id };
    case 4: return { type: "generer", parameters, random: rnd };
    case 5: return { type: "melanger", id, parameters, random: rnd };
    case 6: return { type: "ajouter", id: `n-${counter.n++}`, parameters, random: rnd };
    case 7: return { type: "supprimer", id };
    case 8: return { type: "charger", palette: originalColorgramPalette(), newId: () => `n-${counter.n++}` };
    case 9: return { type: "origine" };
    case 10: return "annuler";
    case 11: return "retablir";
    default: return "appliquer";
  }
}

/** Rejoue `steps` opérations aléatoires et vérifie les invariants du contrat après chacune. */
function simulate(seed: number, steps: number): SessionColorgram {
  const rnd = seeded(seed);
  const counter = { n: 0 };
  let session = createColorgramSession("carte", "7", meta(0));
  for (let step = 1; step <= steps; step++) {
    const before = session;
    const command = randomCommand(session.draft, rnd, counter);
    if (command === "annuler") session = annuler(session);
    else if (command === "retablir") session = retablir(session);
    else if (command === "appliquer") session = appliquer(session);
    else {
      const result = editColorgramSession(session, command, meta(step));
      if (result.ok) session = result.value;
      // Brouillon distinct de l'appliqué : aucune édition ne touche l'appliqué.
      expect(session.applied).toBe(before.applied);
      expect(session.appliedStyle).toBe(before.appliedStyle);
      // Verrous jamais modifiés ni supprimés par les opérations ordinaires.
      if (command.type !== "verrouiller" && command.type !== "charger") {
        for (const locked of before.draft.colors.filter(color => color.locked)) {
          expect(session.draft.colors.find(color => color.id === locked.id)).toEqual(locked);
        }
      }
      if (command.type === "charger" && before.draft.colors.some(color => color.locked)) {
        for (const locked of before.draft.colors.filter(color => color.locked)) {
          expect(session.draft.colors.find(color => color.id === locked.id)).toEqual(locked);
        }
      }
    }
    if (command === "annuler" || command === "retablir") expect(session.applied).toBe(before.applied);
    // Bornes et format.
    expect(session.draft.colors.length).toBeGreaterThanOrEqual(2);
    expect(session.draft.colors.length).toBeLessThanOrEqual(10);
    expect(session.draft.colors.every(color => HEX.test(color.hex))).toBe(true);
    expect(new Set(session.draft.colors.map(color => color.id)).size).toBe(session.draft.colors.length);
    expect(session.history.length).toBeLessThanOrEqual(COLORGRAM_HISTORY_LIMIT);
    expect(session.history[session.cursor]?.snapshot).toEqual(session.draft);
    // Tout état produit par le modèle se réhydrate à l'identique.
    expect(roundTrip(session)).toEqual({ ok: true, value: session });
  }
  return session;
}

describe("Colorgram — propriétés", () => {
  it("invariants tenus sur 12 séquences aléatoires de 80 opérations, et rejeu déterministe", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const session = simulate(seed, 80);
      expect(simulate(seed, 80)).toEqual(session);
    }
  });

  it("annuler jusqu'au début puis rétablir jusqu'au bout restitue chaque instantané, verrous compris", () => {
    // La séquence tirée peut finir sur une annulation : l'aller-retour part du dernier instantané.
    let session = simulate(99, 60);
    while (session.cursor < session.history.length - 1) session = retablir(session);
    let back = session;
    const seen: PaletteV1[] = [session.draft];
    while (back.cursor > 0) { back = annuler(back); seen.unshift(back.draft); }
    expect(annuler(back)).toBe(back);
    expect(back.draft).toEqual(session.history[0]!.snapshot);
    let forward = back;
    for (let index = 1; index < seen.length; index++) {
      forward = retablir(forward);
      expect(forward.draft).toEqual(seen[index]);
    }
    expect(forward.cursor).toBe(session.history.length - 1);
    expect(retablir(forward)).toBe(forward);
    expect(forward.applied).toBe(session.applied);
  });

  it("plafond de 80 : l'instantané le plus ancien sort, le curseur reste sur le dernier ; redo coupé après annulation", () => {
    let session = createColorgramSession("carte", "1", meta(0));
    for (let index = 1; index <= 200; index++) {
      session = ok(editColorgramSession(session, { type: "modifier", id: "c-roads", hex: `#0000${(index % 256).toString(16).padStart(2, "0")}` }, meta(index)));
    }
    expect(session.history).toHaveLength(COLORGRAM_HISTORY_LIMIT);
    expect(session.cursor).toBe(COLORGRAM_HISTORY_LIMIT - 1);
    expect(session.history[0]!.id).toBe(`h-${200 - COLORGRAM_HISTORY_LIMIT + 1}`);
    let undone = session;
    for (let index = 0; index < 10; index++) undone = annuler(undone);
    const branched = ok(editColorgramSession(undone, { type: "modifier", id: "c-ground", hex: "#101010" }, meta(500)));
    expect(branched.history).toHaveLength(COLORGRAM_HISTORY_LIMIT - 10 + 1);
    expect(retablir(branched)).toBe(branched);
  });

  it("idempotence : appliquer, origine, choisir la même ambiance, revalider", () => {
    const session = simulate(7, 40);
    const once = appliquer(session);
    expect(appliquer(once)).toEqual(once);
    const origin = ok(editColorgramPalette(session.draft, { type: "origine" }));
    expect(ok(editColorgramPalette(origin, { type: "origine" }))).toEqual(origin);
    const palette = session.draft;
    expect(ok(editColorgramPalette(palette, { type: "choisirAmbiance", mood: palette.mood }))).toEqual(palette);
    expect(ok(validatePalette(ok(validatePalette(palette))))).toEqual(palette);
    expect(resolvePalette(palette)).toEqual(resolvePalette(JSON.parse(JSON.stringify(palette)) as PaletteV1));
  });

  it("le résolveur est déterministe et indépendant des réglages du brouillon (verrous, ambiance, ordre)", () => {
    const palette = originalColorgramPalette();
    const reordered: PaletteV1 = { ...palette, mood: "Night", colors: [...palette.colors].reverse().map(color => ({ ...color, locked: true })) };
    expect(resolvePalette(reordered)).toEqual(resolvePalette(palette));
    expect(resolvePalette(palette).styleRevision).toBe(resolvePalette(originalColorgramPalette()).styleRevision);
    const other = ok(editColorgramPalette(palette, { type: "modifier", id: "c-roads", hex: "#000001" }));
    expect(resolvePalette(other).styleRevision).not.toBe(resolvePalette(palette).styleRevision);
  });
});

describe("Colorgram — bornes 2 à 10 et résolution par ID", () => {
  it("chaque taille de 2 à 10 se valide, se résout et se réhydrate ; 1 et 11 sont refusées", () => {
    let palette = originalColorgramPalette();
    const sizes = new Map<number, PaletteV1>();
    for (const id of ["c-water", "c-studyBoundary", "c-buildings", "c-roads"]) palette = ok(editColorgramPalette(palette, { type: "supprimer", id }));
    sizes.set(2, palette);
    for (let size = 3; size <= 10; size++) {
      palette = ok(editColorgramPalette(palette, { type: "ajouter", id: `x-${size}`, parameters, random: seeded(size) }));
      sizes.set(size, palette);
    }
    for (const [size, value] of sizes) {
      expect(value.colors).toHaveLength(size);
      expect(validatePalette(JSON.parse(JSON.stringify(value)))).toEqual({ ok: true, value });
      const roles = resolvePalette(value).roles;
      for (const role of COLORGRAM_ROLES) {
        const bound = value.colors.find(color => color.id === value.bindings[role]);
        expect(roles[role]).toBe(bound?.hex ?? COLORGRAM_DEFAULT_PROFILE.roles[role]);
      }
    }
    const ten = sizes.get(10)!;
    expect(ok(editColorgramPalette(ten, { type: "ajouter", id: "x-11", parameters, random: seeded(1) }))).toBe(ten);
    expect(validatePalette({ ...ten, colors: [...ten.colors, { id: "x-11", hex: "#000000", locked: false }] }).ok).toBe(false);
    const two = sizes.get(2)!;
    for (const color of two.colors) expect(ok(editColorgramPalette(two, { type: "supprimer", id: color.id }))).toBe(two);
  });

  it("supprimer une couleur à n'importe quelle position ne détache que ses rôles, sans décalage", () => {
    const base = originalColorgramPalette();
    for (const removed of base.colors) {
      const palette = ok(editColorgramPalette(base, { type: "supprimer", id: removed.id }));
      const roles = resolvePalette(palette).roles;
      for (const role of COLORGRAM_ROLES) {
        expect(palette.bindings[role]).toBe(base.bindings[role] === removed.id ? null : base.bindings[role]);
        expect(roles[role]).toBe(COLORGRAM_DEFAULT_PROFILE.roles[role]);
      }
    }
    // Couleur partagée : sa suppression détache tous ses rôles et seulement eux.
    let shared = ok(editColorgramPalette(base, { type: "modifier", id: "c-roads", hex: "#AA0000" }));
    shared = ok(editColorgramPalette(shared, { type: "affecter", role: "buildings", id: "c-roads" }));
    const after = ok(editColorgramPalette(shared, { type: "supprimer", id: "c-roads" }));
    expect(after.bindings).toEqual({ ...shared.bindings, roads: null, buildings: null });
  });

  it("origine avec verrous restaure par ID (régression : la restauration par position décalait les rôles)", () => {
    let palette = originalColorgramPalette();
    palette = ok(editColorgramPalette(palette, { type: "supprimer", id: "c-vegetation" }));
    for (const id of ["c-roads", "c-buildings", "c-studyBoundary"]) palette = ok(editColorgramPalette(palette, { type: "modifier", id, hex: "#000000" }));
    palette = ok(editColorgramPalette(palette, { type: "modifier", id: "c-ground", hex: "#123456" }));
    palette = ok(editColorgramPalette(palette, { type: "verrouiller", id: "c-ground", locked: true }));
    const restored = ok(editColorgramPalette(palette, { type: "origine" }));
    expect(resolvePalette(restored).roles).toEqual({ ...COLORGRAM_DEFAULT_PROFILE.roles, ground: "#123456" });
    expect(restored.colors.map(color => color.id)).toEqual(palette.colors.map(color => color.id));
    // Une couleur ajoutée et liée reprend le défaut de son rôle ; une couleur sans origine ni rôle reste telle quelle.
    let extra = ok(editColorgramPalette(palette, { type: "ajouter", id: "x-veg", parameters, random: seeded(3) }));
    extra = ok(editColorgramPalette(extra, { type: "affecter", role: "vegetation", id: "x-veg" }));
    extra = ok(editColorgramPalette(extra, { type: "ajouter", id: "x-libre", parameters, random: seeded(4) }));
    const restoredExtra = ok(editColorgramPalette(extra, { type: "origine" }));
    expect(restoredExtra.colors.find(color => color.id === "x-veg")?.hex).toBe(COLORGRAM_DEFAULT_PROFILE.roles.vegetation);
    expect(restoredExtra.colors.find(color => color.id === "x-libre")).toEqual(extra.colors.find(color => color.id === "x-libre"));
  });

  it("origine accepte trois couleurs de référence et conserve le profil GeoData par défaut", () => {
    const palette = originalColorgramPalette();
    const brouillon = ok(editColorgramPalette(palette, { type: "modifier", id: "c-buildings", hex: "#123456" }));
    const couleursOrigine = { buildings: "#C8C0B4", vegetation: "#A1B59A", roads: "#E5E2DB" } as const;

    expect(ok(editColorgramPalette(brouillon, { type: "origine" }))).toEqual(palette);
    expect(ok(editColorgramPalette(brouillon, { type: "origine", couleursOrigine: {} }))).toEqual(palette);
    const origine = ok(editColorgramPalette(brouillon, { type: "origine", couleursOrigine }));
    expect(resolvePalette(origine).roles).toEqual({ ...COLORGRAM_DEFAULT_PROFILE.roles, ...couleursOrigine });
    expect(origine.bindings).toEqual(palette.bindings);

    const verrouille = ok(editColorgramPalette(brouillon, { type: "verrouiller", id: "c-ground", locked: true }));
    const couleursNonEnumerables = Object.defineProperty({}, "buildings", { value: couleursOrigine.buildings });
    expect(ok(editColorgramPalette(verrouille, { type: "origine", couleursOrigine: couleursNonEnumerables })))
      .toEqual(ok(editColorgramPalette(verrouille, { type: "origine" })));
  });

  it("origine suit les rôles réaffectés, préserve le verrou et s'annule en une entrée", () => {
    let session = createColorgramSession("carte", "1", meta(0));
    const editions = [
      { type: "modifier", id: "c-vegetation", hex: "#123456" },
      { type: "verrouiller", id: "c-vegetation", locked: true },
      { type: "affecter", role: "buildings", id: "c-roads" },
      { type: "affecter", role: "roads", id: "c-buildings" },
    ] satisfies ColorgramEdit[];
    for (const commande of editions) session = ok(editColorgramSession(session, commande, meta(session.history.length)));
    session = appliquer(session);

    const couleursOrigine = { buildings: "#C8C0B4", vegetation: "#A1B59A", roads: "#E5E2DB" } as const;
    const restaure = ok(editColorgramSession(session, { type: "origine", couleursOrigine }, meta(session.history.length)));
    expect(resolvePalette(restaure.draft).roles).toEqual({
      ...COLORGRAM_DEFAULT_PROFILE.roles, ...couleursOrigine, vegetation: "#123456",
    });
    expect(restaure.draft.colors.find(color => color.id === "c-vegetation")).toMatchObject({ locked: true, hex: "#123456" });
    expect(restaure.draft.bindings).toEqual(session.draft.bindings);
    expect(restaure.applied).toBe(session.applied);
    expect(restaure.history).toHaveLength(session.history.length + 1);
    expect(annuler(restaure).draft).toEqual(session.draft);
    expect(retablir(annuler(restaure))).toEqual(restaure);
    expect(ok(editColorgramSession(restaure, { type: "origine", couleursOrigine }, meta(restaure.history.length)))).toBe(restaure);
  });

  it("charger avec verrous : moins de couleurs entrantes que de places libres, ou palette pleine", () => {
    let current = originalColorgramPalette();
    current = ok(editColorgramPalette(current, { type: "verrouiller", id: "c-roads", locked: true }));
    const small = ok(editColorgramPalette(originalColorgramPalette(), { type: "supprimer", id: "c-ground" }));
    const twoColors = ok(editColorgramPalette(small, { type: "supprimer", id: "c-vegetation" }));
    const loaded = ok(editColorgramPalette(current, { type: "charger", palette: { ...twoColors, mood: "Sea" }, newId: () => { throw new Error("aucun ajout attendu"); } }));
    expect(loaded.colors.map(color => color.id)).toEqual(current.colors.map(color => color.id));
    expect(loaded.colors[2]).toEqual(current.colors[2]);
    expect(loaded.bindings).toEqual(current.bindings);
    expect(loaded.mood).toBe("Sea");
    expect(editColorgramPalette(current, { type: "charger", palette: { ...twoColors, mood: "Inconnue" } as unknown as PaletteV1, newId: () => "z" }))
      .toEqual({ ok: false, path: "palette.mood" });
  });
});

describe("Colorgram — commandes invalides à l'exécution (régressions)", () => {
  const session = createColorgramSession("carte", "1", meta(0));
  const refused: [ColorgramEdit, string][] = [
    [{ type: "choisirAmbiance", mood: "Bogus" } as unknown as ColorgramEdit, "mood"],
    [{ type: "origine", couleursOrigine: { neige: "#00AACC" } } as unknown as ColorgramEdit, "couleursOrigine"],
    [{ type: "origine", couleursOrigine: { buildings: "#ZZZZZZ" } }, "couleursOrigine"],
    [{ type: "verrouiller", id: "c-ground", locked: "oui" } as unknown as ColorgramEdit, "colors[0]"],
    [{ type: "affecter", role: "neige", id: "c-ground" } as unknown as ColorgramEdit, "bindings"],
    [{ type: "affecter", role: "roads", id: "absent" }, "bindings.roads"],
    [{ type: "modifier", id: "c-ground", hex: "#12345" }, "hex"],
    [{ type: "modifier", id: "c-ground", hex: 42 } as unknown as ColorgramEdit, "hex"],
    [{ type: "generer", parameters: { hue: Number.NaN, saturation: 1, lightness: 1 }, random: () => 0.5 }, "parameters"],
    [{ type: "generer", parameters: null, random: () => 0.5 } as unknown as ColorgramEdit, "parameters"],
    [{ type: "generer", parameters, random: () => Number.NaN }, "random"],
    [{ type: "melanger", id: "c-roads", parameters, random: () => Number.POSITIVE_INFINITY }, "random"],
    [{ type: "ajouter", id: "n", parameters, random: "x" } as unknown as ColorgramEdit, "random"],
    [{ type: "ajouter", id: " ", parameters, random: () => 0.5 }, "colors[6]"],
    [{ type: "charger", palette: { schemaVersion: 1 } as unknown as PaletteV1, newId: () => "n" }, "palette.mood"],
    [{ type: "inconnue" } as unknown as ColorgramEdit, "edit.type"],
    [null as unknown as ColorgramEdit, "edit"],
  ];
  it.each(refused)("refuse %j (chemin %s) sans toucher la session", (command, path) => {
    expect(editColorgramSession(session, command, meta(1))).toEqual({ ok: false, path });
  });

  it("refuse des métadonnées d'historique non réhydratables", () => {
    const command: ColorgramEdit = { type: "modifier", id: "c-ground", hex: "#123456" };
    for (const bad of [{ id: "", at: "t", action: "a" }, { id: "h", at: 1, action: "a" }, { id: "h", at: "t", action: "a".repeat(COLORGRAM_TEXT_LIMIT + 1) }, null]) {
      expect(editColorgramSession(session, command, bad as never)).toEqual({ ok: false, path: "metadata" });
    }
    expect(() => createColorgramSession("", "1", meta(0))).toThrow(RangeError);
    expect(() => createColorgramSession("carte", "1", { id: "h", at: "t" } as never)).toThrow(RangeError);
  });

  it("une palette d'entrée invalide n'est jamais propagée, même par une commande sans effet", () => {
    const corrupt = { ...originalColorgramPalette(), mood: "Bogus" } as unknown as PaletteV1;
    expect(editColorgramPalette(corrupt, { type: "supprimer", id: "inconnu" })).toEqual({ ok: false, path: "palette" });
  });

  it("génération : HEX canonique pour tout hasard fini, y compris hors de [0, 1], et nuances robustes", () => {
    const rnd = seeded(5);
    for (let index = 0; index < 500; index++) {
      const p = { hue: (rnd() - 0.5) * 2000, saturation: (rnd() - 0.2) * 200, lightness: (rnd() - 0.2) * 200 };
      const value = (rnd() - 0.5) * 10;
      expect(generateColorgramHex(p, index % 10, () => value)).toMatch(HEX);
    }
    expect(generateColorgramHex(parameters, 3, () => 1.5)).toBe(generateColorgramHex(parameters, 3, () => 1));
    expect(colorgramShades("#zzzzzz" as never)).toEqual([]);
    expect(colorgramShades("#abcdef")[5]).toBe("#ABCDEF");
    for (const shade of colorgramShades("#3A3F45")) expect(shade).toMatch(HEX);
    expect(colorgramShades("#3A3F45")[0]).toBe("#000000");
    expect(colorgramShades("#3A3F45")[10]).toBe("#FFFFFF");
    expect(normalizeColorgramHex(" #abcdef")).toBeNull();
    expect(normalizeColorgramHex(7 as never)).toBeNull();
  });
});

describe("Colorgram — réhydratation d'entrées hostiles", () => {
  const valid = () => {
    let session = createColorgramSession("carte", "1", meta(0));
    session = ok(editColorgramSession(session, { type: "verrouiller", id: "c-roads", locked: true }, meta(1)));
    session = appliquer(ok(editColorgramSession(session, { type: "modifier", id: "c-ground", hex: "#0A0B0C" }, meta(2))));
    return JSON.parse(JSON.stringify(annuler(session))) as Record<string, unknown>;
  };

  it("refuse les formes invalides avec un chemin explicite", () => {
    const base = valid();
    const history = base["history"] as Record<string, unknown>[];
    const cases: [unknown, string][] = [
      [null, "schemaVersion"], [[], "schemaVersion"], ["session", "schemaVersion"], [42, "schemaVersion"],
      [{ ...base, schemaVersion: "1" }, "schemaVersion"],
      [{ ...base, mapId: "" }, "map"], [{ ...base, mapId: "x".repeat(101) }, "map"],
      [{ ...base, baseMapRevision: 3 }, "map"], [{ ...base, baseMapRevision: "r".repeat(COLORGRAM_TEXT_LIMIT + 1) }, "map"],
      [{ ...base, draft: { ...(base["draft"] as object), colors: "x" } }, "draft.colors"],
      [{ ...base, applied: undefined }, "applied.schemaVersion"],
      [{ ...base, appliedStyle: { ...(base["appliedStyle"] as object), roles: { ...((base["appliedStyle"] as Record<string, object>)["roles"]), ground: "#FFFFFF" } } }, "appliedStyle"],
      [{ ...base, appliedStyle: { ...(base["appliedStyle"] as object), roles: { ...((base["appliedStyle"] as Record<string, object>)["roles"]), neige: "#FFFFFF" } } }, "appliedStyle"],
      [{ ...base, appliedStyle: { ...(base["appliedStyle"] as object), roles: { ...((base["appliedStyle"] as Record<string, object>)["roles"]), ground: "#fff" } } }, "appliedStyle.roles"],
      [{ ...base, history: [] }, "history"],
      [{ ...base, history: Array(COLORGRAM_HISTORY_LIMIT + 1).fill(history[0]) }, "history"],
      [{ ...base, history: { length: 1, 0: history[0] } }, "history"],
      [{ ...base, history: [{ ...history[0], at: null }, ...history.slice(1)] }, "history[0]"],
      [{ ...base, history: [{ ...history[0], snapshot: { ...(history[0]!["snapshot"] as object), bindings: {} } }, ...history.slice(1)] }, "history[0].snapshot.bindings"],
      [{ ...base, cursor: 1.5 }, "cursor"], [{ ...base, cursor: -1 }, "cursor"], [{ ...base, cursor: "1" }, "cursor"],
      [{ ...base, cursor: history.length }, "cursor"], [{ ...base, cursor: 0 }, "cursor"],
    ];
    for (const [input, path] of cases) expect(validateColorgramSession(input)).toEqual({ ok: false, path });
  });

  it("refuse les clés __proto__ et constructor injectées par JSON.parse", () => {
    const base = JSON.stringify(valid());
    const bindings = '"bindings":{"ground":"c-ground"';
    expect(validateColorgramSession(JSON.parse(base.replace(bindings, `"bindings":{"__proto__":null,"ground":"c-ground"`))).ok).toBe(false);
    expect(validateColorgramSession(JSON.parse(base.replace(bindings, `"bindings":{"constructor":"c-ground","ground":"c-ground"`))).ok).toBe(false);
    const palette = JSON.parse(`{"__proto__":{"schemaVersion":1},"mood":"Auto","colors":[],"bindings":{}}`);
    expect(validatePalette(palette).ok).toBe(false);
    expect(({} as Record<string, unknown>)["schemaVersion"]).toBeUndefined();
  });

  it("ne lève jamais d'exception sur 2 000 mutations aléatoires et ne garde que des sessions qui se réhydratent à l'identique", () => {
    const rnd = seeded(2026);
    const junk = [null, true, 0, -1, 1.5, "", "x", "#FFFFFF", "#ffffff", [], {}, [null], { id: "c-ground" }, "c-ground", 1e308, "Auto", 1];
    const paths = (value: unknown, prefix: string[] = []): string[][] => {
      if (value === null || typeof value !== "object") return [prefix];
      return [prefix, ...Object.keys(value).flatMap(key => paths((value as Record<string, unknown>)[key], [...prefix, key]))];
    };
    for (let index = 0; index < 2000; index++) {
      const input = valid();
      const all = paths(input).filter(path => path.length > 0);
      const path = all[Math.floor(rnd() * all.length)]!;
      let target = input as Record<string, unknown>;
      for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>;
      const last = path[path.length - 1]!;
      if (rnd() < 0.15) delete target[last]; else target[last] = junk[Math.floor(rnd() * junk.length)];
      let result: ReturnType<typeof validateColorgramSession> | undefined;
      expect(() => { result = validateColorgramSession(input); }).not.toThrow();
      if (result?.ok) expect(roundTrip(result.value)).toEqual(result);
    }
  });

  it("le profil versionné inconnu est réhydraté tel qu'enregistré ; le profil connu ne peut pas être falsifié", () => {
    const palette = ok(editColorgramPalette(originalColorgramPalette(), { type: "supprimer", id: "c-studyBoundary" }));
    const profileV2 = { id: COLORGRAM_DEFAULT_PROFILE.id, version: "2", roles: { ...COLORGRAM_DEFAULT_PROFILE.roles, studyBoundary: "#00FF00" as const } };
    let session = createColorgramSession("carte", "1", meta(0));
    session = appliquer(ok(editColorgramSession(session, { type: "supprimer", id: "c-studyBoundary" }, meta(1))), profileV2);
    expect(session.applied).toEqual(palette);
    expect(roundTrip(session)).toEqual({ ok: true, value: session });
    const json = JSON.parse(JSON.stringify(session)) as { appliedStyle: Record<string, unknown> };
    json.appliedStyle["defaultProfileVersion"] = COLORGRAM_DEFAULT_PROFILE.version;
    expect(validateColorgramSession(json).ok).toBe(false);
  });
});

describe("Colorgram — pureté du noyau", () => {
  it("n'importe ni classification, ni catégories, ni React, ni API navigateur", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = new URL("./", import.meta.url);
    const sources = readdirSync(dir).filter(name => name.endsWith(".ts") && !name.endsWith(".test.ts"));
    expect(sources.sort()).toEqual(["adaptateur.ts", "ambiances.ts", "historique.ts", "index.ts", "palette.ts", "rendu.ts", "resolveur.ts", "types.ts"]);
    for (const name of sources) {
      const source = readFileSync(new URL(name, dir), "utf8");
      for (const spec of source.matchAll(/from\s+["']([^"']+)["']/g)) expect(spec[1], `${name} importe ${spec[1]}`).toMatch(/^\.\/[a-z]+\.js$/);
      expect(source, name).not.toMatch(/\b(window|document|localStorage|navigator|Date\.now|Math\.random|fetch)\b/);
    }
  });
});

import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, eclater, grouper, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { CIEL_UNIFORME, CLE_CIEL_UNIFORME, type DestinationLumiere, type EclairageCalcul, eclairageDePresentation, lumiereDeLaScene, pixelsDeLumiere, poserLumiere, surfacesDeLumiere, vuesDeLumiere } from "./lumiere-gltf.js";
import { type CarteLumiere, calculerLumiere } from "./lumiere-scene.js";
import { presentationSansPosition, type PresentationLue } from "./presentation-sans-position.js";
import type { SonPlan } from "./presentation.js";
import { ambiancePubliee } from "./publication-presentation.js";
import { type GltfDecompose, type ImagesMatiere, type ScenePresentation, decomposerGlb, glbDeScene, preparerScenePresentation } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;
const carre = (d: number, cote = 4) => ajouterRectangle(modeleVide(), v3(d, 0, 0), v3(cote, 0, 0), v3(0, cote, 0)).modele.racine;
/** Un mur, et un terrain dont chaque sommet porte la marque 77.125. */
function modele(mur = "Mur"): Modele {
  const occ = (id: string, definition: string, plus = {}) => ({ id, definition, transformation: I, ...plus });
  return {
    ...modeleVide(),
    racine: { ...modeleVide().racine, occurrences: { m: occ("m", "dm", { nom: mur }), t: occ("t", "dt", { nom: "Relief", donnees: { "terrain-site": {} } }) } },
    definitions: { dm: { id: "dm", nom: "Mur", genre: "groupe", contenu: carre(1) }, dt: { id: "dt", nom: "Terrain-Secret", genre: "groupe", contenu: carre(77.125) } },
  } as Modele;
}
const publiee = (m = modele(), plus: Partial<PresentationLue> = {}): PresentationLue => {
  const s = preparerScenePresentation(m, { nom: "Villa" });
  return { nom: "Villa", scenes: { complete: glbDeScene(s.complete), allegee: glbDeScene(s.allegee) }, ambiance: ambiancePubliee(undefined), sons: {}, ...plus };
};
const flottants = (o: Uint8Array) => { const { bin } = decomposerGlb(o); return [...new Float32Array(bin.slice().buffer)]; };
const modifier = (p: PresentationLue, f: (j: Record<string, never>) => void): PresentationLue => {
  const s = decomposerGlb(p.scenes.complete);
  f(s.json as Record<string, never>);
  return { ...p, scenes: { ...p.scenes, complete: glbDeScene(s) } };
};

describe("présentation publiée, sans position", () => {
  it("retire aussi le terrain éclaté, ou éclaté puis regroupé", () => {
    const eclate = eclater({ ...modele(), prochainId: 500 }, "t").modele, regroupe = grouper(eclate, Object.keys(eclate.racine.faces), { nom: "Forme" }).modele;
    for (const m of [eclate, regroupe]) {
      const avant = publiee(m), r = presentationSansPosition(avant);
      expect(flottants(avant.scenes.complete)).toHaveLength(flottants(publiee().scenes.complete).length);
      if (!r.ok) throw new Error(r.motif);
      expect(r.facesRetirees).toBe(m === eclate ? 1 : 0);
      expect(decomposerGlb(r.scenes.complete).json["meshes"]).toHaveLength(1);
    }
  });

  it("retire le terrain avec ses octets, garde le bâtiment, laisse les noms techniques", () => {
    const avant = publiee();
    expect(flottants(avant.scenes.complete)).toContain(77.125);
    const r = presentationSansPosition(avant);
    if (!r.ok) throw new Error(r.motif);
    for (const o of [r.scenes.complete, r.scenes.allegee]) {
      const s = decomposerGlb(o), texte = JSON.stringify(s.json);
      expect(flottants(o)).not.toContain(77.125);
      expect(s.json["meshes"]).toHaveLength(1);
      expect((s.json["accessors"] as { min?: number[] }[])[0]!.min).toEqual([1, 0, 0]);
      for (const x of ["Secret", "Relief", "Mur", "77.125", "situe\""]) expect(texte).not.toContain(x);
      expect(Math.max(...(s.json["bufferViews"] as { byteOffset: number; byteLength: number }[]).map((v) => v.byteOffset + v.byteLength))).toBeLessThanOrEqual(s.bin.byteLength);
    }
  });

  it("refuse une présentation publiée avant la marque des objets situés, ou illisible", () => {
    const ancienne = modifier(publiee(), (j) => { delete (j as unknown as { scenes: { extras: { fadi: { objetsSitues?: boolean } } }[] }).scenes[0]!.extras.fadi.objetsSitues; });
    expect(presentationSansPosition(ancienne)).toEqual({ ok: false, motif: "a-republier" });
    expect(presentationSansPosition(modifier(publiee(), (j) => Object.assign((j as unknown as { scenes: { extras: { fadi: object } }[] }).scenes[0]!.extras.fadi, { objetsSitues: true })))).toEqual({ ok: false, motif: "a-republier" });
    expect(presentationSansPosition({ ...publiee(), scenes: { complete: new Uint8Array(30), allegee: new Uint8Array(30) } })).toEqual({ ok: false, motif: "illisible" });
    expect(presentationSansPosition(modifier(publiee(), (j) => Object.assign(j, { extensionsUsed: ["AUTRE"] })))).toEqual({ ok: false, motif: "illisible" });
  });

  it("refuse une scène piégée : références démultipliées, chaîne sans fin de nœuds, tailles fausses", () => {
    type Scene3D = { nodes: { mesh?: number; children?: number[] }[]; scenes: { nodes: number[] }[]; meshes: { primitives: object[] }[]; accessors: object[]; bufferViews: { byteLength: number; extensions?: Record<string, { byteLength: number }> }[] };
    const piege = (f: (j: Scene3D) => void) => presentationSansPosition(modifier(publiee(), f as unknown as (j: Record<string, never>) => void));
    const refus = { ok: false, motif: "illisible" };
    // Le même octet recopié pour chaque accesseur : quelques Mio deviendraient des Gio.
    expect(piege((j) => {
      const { primitives } = j.meshes[0]!, prim = primitives[0] as { attributes: { POSITION: number } }, a = j.accessors[prim.attributes.POSITION]!, n = j.accessors.length;
      for (let k = 0; k < 5_000; k += 1) { j.accessors.push({ ...a }); primitives.push({ ...prim, attributes: { POSITION: n + k } }); }
    })).toEqual(refus);
    // Un maillage de 40 000 morceaux posé 40 000 fois.
    expect(piege((j) => {
      const { primitives } = j.meshes[0]!, n = j.nodes.length;
      for (let k = 0; k < 40_000; k += 1) { primitives.push({}); j.nodes.push({ mesh: 0 }); j.scenes[0]!.nodes.push(n + k); }
    })).toEqual(refus);
    expect(piege((j) => {
      const n = j.nodes.length;
      for (let k = 0; k < 20_000; k += 1) j.nodes.push({ children: [n + k + 1] });
      j.scenes[0]!.nodes.push(n);
    })).toEqual(refus);
    expect(piege((j) => { j.nodes[0]!.children = [0]; j.scenes[0]!.nodes = [0]; })).toEqual(refus);
    expect(piege((j) => { for (const v of j.bufferViews) { v.byteLength = 1e9; for (const e of Object.values(v.extensions ?? {})) e.byteLength = 1e9; } })).toEqual(refus);
    // Une valeur imbriquée là où Fadi écrit un nombre ou un point.
    let creux: unknown = 1;
    for (let k = 0; k < 3_000; k += 1) creux = [creux];
    expect(piege((j) => Object.assign(j.nodes[0]!, { camera: creux }))).toEqual(refus);
    expect(piege((j) => Object.assign(j.accessors[0]!, { min: creux }))).toEqual(refus);
    expect(presentationSansPosition(publiee(modele(), { ambiance: { creux } as never }))).toEqual(refus);
  }, 5_000);

  it("refuse un bâtiment tracé en coordonnées projetées ou en degrés", () => {
    const situe = (o: { x: number; y: number }, cote: number): Modele => ({ ...modeleVide(), racine: ajouterRectangle(modeleVide(), v3(o.x, o.y, 0), v3(cote, 0, 0), v3(0, cote, 0)).modele.racine });
    expect(presentationSansPosition(publiee(situe({ x: 318_765, y: 345_678 }, 10)))).toEqual({ ok: false, motif: "geometrie-projetee" });
    expect(presentationSansPosition(publiee(situe({ x: 7.12, y: 33.76 }, 0.01)))).toEqual({ ok: false, motif: "geometrie-projetee" });
  });

  it("nomme à l'auteur le texte qui porte des coordonnées : nom, plan de vol, son", () => {
    expect(presentationSansPosition(publiee(undefined, { nom: "Villa 33.76543, -7.12345" }))).toEqual({ ok: false, motif: "texte-coordonnees", objets: [{ genre: "presentation", texte: "Villa …, -…" }] });
    const plan = modifier(publiee(), (j) => { (j as unknown as { scenes: { extras: { fadi: { plans: unknown[] } } }[] }).scenes[0]!.extras.fadi.plans = [{ nature: "ensemble", texte: "Vue EPSG:26191", position: { x: 0, y: 0, z: 1 }, cible: { x: 0, y: 0, z: 0 } }]; });
    expect(presentationSansPosition(plan)).toMatchObject({ objets: [{ genre: "plan", texte: "Vue EPSG:…" }] });
    const son = { nom: "mer 33.76543, -7.12345.mp3", type: "audio/mpeg", donnees: "data:audio/mpeg;base64,", taille: 30, origine: "fichiers" } as SonPlan;
    expect(presentationSansPosition(publiee(undefined, { sons: { p: son } }))).toMatchObject({ objets: [{ genre: "son" }] });
  });

  it("refuse deux nombres à virgule sans unité, garde les mesures écrites avec la leur", () => {
    const nommee = (nom: string) => presentationSansPosition(publiee(undefined, { nom }));
    for (const nom of ["Site 30.76 / -20.12", "Site 30,7 et 20,1", "Site 30‘76 / 20‘12", "Site 30ʼ76 ; 20˙12", `30.76 ${".".repeat(90)} 20.12`, "Villa 5,36 (4,01)"]) expect(nommee(nom), nom).toMatchObject({ ok: false, motif: "texte-coordonnees", objets: [{ genre: "presentation" }] });
    for (const nom of ["Villa R+3", "Porte 0,90 x 2,10", "T3, 62,15 m² et terrasse 8,40 m²", "Niveau +3,20", "Version 1.2.3", "Écran 1024,5 et 2,5"]) expect(nommee(nom), nom).toMatchObject({ ok: true });
  });

  it("un son sort sans ses étiquettes ; s'il ne se nettoie pas sûrement, il est laissé de côté et nommé à l'auteur", () => {
    const bloc = (nom: string, c: Buffer) => { const t = Buffer.alloc(8); t.write(nom, "latin1"); t.writeUInt32LE(c.length, 4); return Buffer.concat([t, c]); };
    const corps = Buffer.concat([bloc("fmt ", Buffer.from([1, 0, 1, 0, 0x40, 0x1f, 0, 0, 0x80, 0x3e, 0, 0, 2, 0, 16, 0])), bloc("LIST", Buffer.from("+33.7654-007.1234/", "utf16le")), bloc("data", Buffer.alloc(8))]);
    const wav = Buffer.concat([bloc("RIFF", Buffer.concat([Buffer.from("WAVE"), corps]))]);
    const son = (nom: string, o: Buffer) => ({ nom, type: "audio/wav", donnees: `data:audio/wav;base64,${o.toString("base64")}`, taille: o.length, origine: "fichiers" }) as SonPlan;
    const r = presentationSansPosition(publiee(undefined, { sons: { p: son("mer.wav", wav), q: son("vent.wav", Buffer.from("inconnu")) } }));
    if (!r.ok) throw new Error(r.motif);
    expect(Object.keys(r.sons)).toEqual(["p"]);
    expect(Buffer.from(r.sons["p"]!.donnees.split(",")[1]!, "base64").length).toBe(r.sons["p"]!.taille);
    expect(r.sons["p"]!.taille).toBe(52);
    expect(r.sonsRetires).toEqual(["vent.wav"]);
  });

  it("un nom d'objet technique ne sort pas et ne fait donc pas refuser", () => {
    expect(presentationSansPosition(publiee(modele("Borne 33.76543, -7.12345"))).ok).toBe(true);
  });

  it("image d'une matière : ses pixels restent, ses métadonnées et l'image d'un objet retiré partent", () => {
    const segment = (m: number, ...o: number[]) => [0xff, m, 0, o.length + 2, ...o];
    const secret = [..."GPS 46.5"].map((c) => c.charCodeAt(0));
    const jpeg = (n: number) => Uint8Array.of(0xff, 0xd8, ...segment(0xe1, ...secret), ...segment(0xdb, n), ...segment(0xda, n), 5, 6, 0xff, 0xd9, ...secret);
    const image = (n: number): ImagesMatiere => ({ complete: { octets: jpeg(n), type: "image/jpeg" }, allegee: { octets: jpeg(n), type: "image/jpeg" } });
    const texture = { empreinte: "a".repeat(64), largeur: 1, hauteur: 1, licence: "Essai", largeurPx: 8, hauteurPx: 8, type: "image/jpeg" as const };
    let m = modele();
    m = modifierAnnotations(m, (a) => {
      a.materiaux["brique"] = { id: "brique", nom: "Brique", couleur: "#803020", texture };
      a.materiaux["ortho"] = { id: "ortho", nom: "Ortho", couleur: "#203080", texture: { ...texture, empreinte: "b".repeat(64) } };
    }).modele;
    const occ = m.racine.occurrences;
    m = { ...m, racine: { ...m.racine, occurrences: { m: { ...occ["m"]!, materiau: "brique" }, t: { ...occ["t"]!, materiau: "ortho" } } } };
    const s = preparerScenePresentation(m, { nom: "Villa", images: new Map([["brique", image(77)], ["ortho", image(99)]]) });
    const p = publiee(m, { scenes: { complete: glbDeScene(s.complete), allegee: glbDeScene(s.allegee) } });
    expect(decomposerGlb(p.scenes.complete).json["images"]).toHaveLength(2);
    const r = presentationSansPosition(p);
    if (!r.ok) throw new Error(r.motif);
    const { json: j, bin } = decomposerGlb(r.scenes.complete);
    expect(j["images"]).toHaveLength(1);
    const v = j["bufferViews"][j["images"][0].bufferView];
    expect([...bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)]).toEqual([0xff, 0xd8, ...segment(0xdb, 77), ...segment(0xda, 77), 5, 6, 0xff, 0xd9]);
    expect(new TextDecoder("latin1").decode(bin)).not.toContain("GPS");
    expect(j["materials"].map((x: { pbrMetallicRoughness: { baseColorTexture?: { index: number } } }) => x.pbrMetallicRoughness.baseColorTexture?.index)).toEqual([0, undefined]);
    // Une image que Fadi n'écrit pas dans une scène : refus, jamais recopiée telle quelle.
    const refus = (f: (i: { mimeType: string; bufferView: number }) => void) => presentationSansPosition(modifier(p, (x) => (x as unknown as { images: { mimeType: string; bufferView: number }[] }).images.forEach(f)));
    expect(refus((i) => { i.mimeType = "image/webp"; })).toEqual({ ok: false, motif: "illisible" });
    expect(refus((i) => { i.bufferView = 900; })).toEqual({ ok: false, motif: "illisible" });
  });

  describe("lumière des pièces", () => {
    const png = (c: CarteLumiere) => {
      const px = pixelsDeLumiere(c), lignes = Buffer.concat(Array.from({ length: c.hauteur }, (_, y) => Buffer.concat([Buffer.of(0), Buffer.from(px.buffer, 4 * c.largeur * y, 4 * c.largeur)])));
      const nombre = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
      const bloc = (nom: string, d: Buffer) => { const x = Buffer.concat([Buffer.from(nom, "latin1"), d]); return Buffer.concat([nombre(d.length), x, nombre(crc32(x))]); };
      return { type: "image/png" as const, octets: new Uint8Array(Buffer.concat([Buffer.of(137, 80, 78, 71, 13, 10, 26, 10), bloc("IHDR", Buffer.concat([nombre(c.largeur), nombre(c.hauteur), Buffer.of(8, 6, 0, 0, 0)])), bloc("IDAT", deflateSync(lignes)), bloc("IEND", Buffer.alloc(0))])) };
    };
    const eclairer = (g: GltfDecompose, s: ScenePresentation, e: EclairageCalcul, d: DestinationLumiere) => {
      const carte = calculerLumiere(surfacesDeLumiere(g, s.moyennes, d), { pas: 0.5, rayons: 16, rebonds: 1, ciel: e.ciel, soleil: e.soleil, vues: vuesDeLumiere(g) });
      return poserLumiere(g, carte, png(carte), e.cle, d);
    };
    /** Présentation éclairée comme à la publication : pour l'auteur, puis pour la copie. */
    const eclairee = (m: Modele, soleil: { x: number; y: number; z: number }) => {
      const s = preparerScenePresentation(m, { nom: "Villa" }), e = eclairageDePresentation(true, soleil)!;
      const scene = eclairer(eclairer(s.complete, s, e, "auteur"), s, CIEL_UNIFORME, "copie");
      return { cle: e.cle, auteur: scene, p: publiee(m, { scenes: { complete: glbDeScene(scene), allegee: glbDeScene(scene) } }) };
    };
    const copie = (p: PresentationLue) => {
      const r = presentationSansPosition(p);
      if (!r.ok) throw new Error(r.motif);
      return r.scenes.complete;
    };
    /** Le même modèle, avec un relief qui domine le mur d'un autre côté. */
    const autreRelief = (): Modele => {
      const m = modele();
      return { ...m, definitions: { ...m.definitions, dt: { ...m.definitions["dt"]!, contenu: ajouterRectangle(modeleVide(), v3(-3, -9, 5), v3(9, 0, 0), v3(0, 30, 0)).modele.racine } } };
    };
    const MATIN = { x: 0.6, y: -0.3, z: 0.74 }, SOIR = { x: -0.7, y: -0.2, z: 0.68 };

    it("la copie porte le ciel uniforme ; ni le soleil, ni le nord, ni le relief ne changent un seul de ses octets", () => {
      const a = eclairee(modele(), MATIN), b = eclairee(modele(), SOIR), c = eclairee(autreRelief(), SOIR);
      expect(a.cle).not.toBe(b.cle);
      expect(Buffer.from(a.p.scenes.complete).equals(Buffer.from(b.p.scenes.complete))).toBe(false);
      const lue = copie(a.p);
      expect(Buffer.from(copie(b.p)).equals(Buffer.from(lue))).toBe(true);
      expect(Buffer.from(copie(c.p)).equals(Buffer.from(lue))).toBe(true);
      const s = decomposerGlb(lue), l = lumiereDeLaScene(s)!;
      expect(l.lumiere.cle).toBe(CLE_CIEL_UNIFORME);
      // L'image de la copie, et elle seule : celle du soleil n'y est plus.
      expect(s.json["images"]).toHaveLength(1);
      expect(Buffer.from(l.image).equals(Buffer.from(lumiereDeLaScene(a.auteur)!.image))).toBe(false);
      const attributs = s.json["meshes"][0].primitives[0].attributes;
      expect(Object.keys(attributs).sort()).toEqual(["NORMAL", "POSITION", "TEXCOORD_1"]);
      expect(s.json["accessors"][attributs.TEXCOORD_1]).toMatchObject({ componentType: 5123, normalized: true, type: "VEC2" });
      expect(JSON.stringify(s.json)).not.toMatch(/lumiereSansPosition|TEXCOORD_2|jour/);
    });

    it("lumière de l'auteur seule : la copie n'en garde rien ; un nom ou un nombre glissé ne passe pas", () => {
      const s = preparerScenePresentation(modele(), { nom: "Villa" }), seule = eclairer(s.complete, s, eclairageDePresentation(true, MATIN)!, "auteur");
      const sans = decomposerGlb(copie(publiee(modele(), { scenes: { complete: glbDeScene(seule), allegee: glbDeScene(seule) } })));
      expect(lumiereDeLaScene(sans)).toBeNull();
      expect(sans.json["images"]).toBeUndefined();
      expect(sans.json["meshes"][0].primitives[0].attributes.TEXCOORD_1).toBeUndefined();
      const { p } = eclairee(modele(), MATIN);
      type Fadi = { scenes: { extras: { fadi: { lumiereSansPosition: Record<string, unknown> } } }[] };
      const avec = (x: Record<string, unknown>) => modifier(p, (j) => Object.assign((j as unknown as Fadi).scenes[0]!.extras.fadi.lumiereSansPosition, x));
      expect(JSON.stringify(decomposerGlb(copie(avec({ cle: "33.76543", note: "33.76543" }))).json)).not.toContain("33.76543");
      for (const x of [{ image: 9 }, { largeur: 1e9 }, { hauteur: "4" }, { expositions: [1, "33.76543"] }, { expositions: null }]) expect(presentationSansPosition(avec(x))).toEqual({ ok: false, motif: "illisible" });
    });
  });
});

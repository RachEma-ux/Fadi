import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE } from "./composition.js";
import {
  FORMAT_DIAGRAMME, entreesCanoniquesDiagramme, lireDefinitionDiagramme,
  type DefinitionDiagramme, type EtatRenduDiagramme, type SourceDiagramme,
} from "./contrats-diagramme.js";
import {
  avancerTimeline, bornerProgression, chapitreVoisin, chapitresTimeline, etatRenduA, etatTimeline,
  lireTimeline, progressionDuChapitre,
} from "./timeline-diagramme.js";

const hash = "a".repeat(64);
type Etape = { id: string; titre?: string; instantMs: number; couches: string[] };
const TROIS: Etape[] = [
  { id: "debut", instantMs: 0, couches: ["sol"] },
  { id: "crue", instantMs: 1000, couches: ["sol", "eau"] },
  { id: "decrue", instantMs: 61000, couches: ["eau"] },
];

/** Définition validée et figée par le contrat L01, comme à la réouverture. */
function definition(timeline: Etape[] | null = TROIS): DefinitionDiagramme {
  const sources: SourceDiagramme[] = ["sol", "eau"].map(coucheId => ({
    coucheId, versionId: "v1", empreinte: hash, analytique: true,
    spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
      repereLocal: { etat: "sans objet" } },
  }));
  const brute = {
    format: FORMAT_DIAGRAMME, id: "essai", revision: 1, gabarit: { id: "plan", version: "1" },
    demande: { format: "geospatial-diagram-reference/1",
      zone: { zoneId: "zone", revision: 1, crsSource: "OGC:CRS84" },
      composition: { carteId: "carte", revision: 2 }, methode: { id: "intersection", version: "1" } },
    sources, decoupage: { mode: "zone", tolerance: 0, unite: "deg" },
    disponibilite: { etat: "disponible" }, resultats: [],
    presentation: {
      carte: { ...COMPOSITION_INITIALE, couches: sources.map(({ coucheId, versionId }) => ({
        coucheId, versionId, visible: true, opacite: 1, filtre: null, style: { mode: "categories" },
      })) },
      legende: [], masque: null, projection: "mercator", espacementM: 0, annotations: [],
      ...(timeline ? { timeline } : {}),
    },
  };
  const lu = lireDefinitionDiagramme(JSON.parse(JSON.stringify(brute)));
  if (!lu) throw new Error("fixture invalide");
  return lu;
}

/** Gel profond : toute écriture dans la définition lèverait une erreur (module strict). */
function geler<T>(v: T): T {
  if (v && typeof v === "object") {
    Object.freeze(v);
    for (const x of Object.values(v)) geler(x);
  }
  return v;
}

const RENDU: EtatRenduDiagramme = Object.freeze({
  selection: Object.freeze(["sol"]), survol: null,
  camera: Object.freeze({ lon: 6.6, lat: 46.5, zoom: 12, cap: 0 }), instantMs: null,
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("titre du chapitre (GDE-L13)", () => {
  it("rend le titre écrit par l'auteur et n'en invente aucun", () => {
    const lue = lireTimeline(definition([{ ...TROIS[0]!, titre: "Démonstration 1" }, TROIS[1]!]));
    expect(lue.etat === "presente" && lue.etapes.map(e => e.titre)).toEqual(["Démonstration 1", undefined]);
    expect(lue.etat === "presente" && "titre" in lue.etapes[1]!).toBe(false);
  });
  it("refuse un titre vide ou de plus de 120 caractères", () => {
    expect(() => definition([{ ...TROIS[0]!, titre: "x".repeat(121) }])).toThrow("fixture invalide");
    expect(() => definition([{ ...TROIS[0]!, titre: " " }])).toThrow("fixture invalide");
  });
});

describe("GDE-L10a · lecture de la timeline", () => {
  it("timeline absente ou vide : état « absente », jamais zéro étape jouée", () => {
    for (const t of [lireTimeline(definition(null)), lireTimeline(definition([]))]) {
      expect(t).toEqual({ etat: "absente" });
      expect(etatTimeline(t, 0.5)).toEqual({ etat: "absente" });
      expect(chapitresTimeline(t)).toEqual([]);
      expect(progressionDuChapitre(t, "debut")).toBeNull();
      expect(chapitreVoisin(t, 0, "suivant")).toBeNull();
      expect(etatRenduA({ ...RENDU, instantMs: 5 }, t, 0.5).instantMs).toBeNull();
    }
  });

  it("un chapitre par étape, désigné par l'id seul, à parts narratives égales", () => {
    const c = chapitresTimeline(lireTimeline(definition()));
    expect(c.map(x => x.id)).toEqual(["debut", "crue", "decrue"]);
    expect(c.map(x => [x.debut, x.fin])).toEqual([[0, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1]]);
    expect(c.map(x => x.instantMs)).toEqual([0, 1000, 61000]);
    for (const x of c) expect(Object.keys(x).sort()).toEqual(["debut", "fin", "id", "index", "instantMs"]);
  });
});

describe("GDE-L10a · T06 temps narratif ≠ temps physique", () => {
  const t = lireTimeline(definition());

  it("couches de l'étape active et instant interpolé pour l'affichage", () => {
    expect(etatTimeline(t, 0)).toMatchObject({ chapitre: "debut", index: 0, fraction: 0, couches: ["sol"], instantMs: 0 });
    expect(etatTimeline(t, 1 / 6)).toMatchObject({ chapitre: "debut", couches: ["sol"], instantMs: 500 });
    expect(etatTimeline(t, 0.5)).toMatchObject({ chapitre: "crue", couches: ["sol", "eau"], instantMs: 31000 });
    expect(etatTimeline(t, 1)).toMatchObject({ chapitre: "decrue", index: 2, fraction: 1, couches: ["eau"], instantMs: 61000 });
  });

  it("un écart d'instants de 1 s ou de 60 s dure le même temps narratif", () => {
    const c = chapitresTimeline(t);
    expect(c[0]!.fin - c[0]!.debut).toBeCloseTo(c[1]!.fin - c[1]!.debut, 12);
  });

  it("bornes : progression hors [0, 1] ou non finie ramenée aux bornes", () => {
    expect(bornerProgression(-2)).toBe(0);
    expect(bornerProgression(7)).toBe(1);
    expect(bornerProgression(Number.NaN)).toBe(0);
    expect(bornerProgression(Infinity)).toBe(1);
    expect(etatTimeline(t, -1)).toMatchObject({ progression: 0, chapitre: "debut" });
    expect(etatTimeline(t, 2)).toMatchObject({ progression: 1, chapitre: "decrue" });
  });

  it("une seule étape : un chapitre couvrant toute la lecture, instant constant", () => {
    const u = lireTimeline(definition([{ id: "seule", instantMs: 0, couches: ["eau"] }]));
    expect(etatTimeline(u, 0.7)).toMatchObject({ chapitre: "seule", index: 0, instantMs: 0, couches: ["eau"] });
    expect(chapitreVoisin(u, 0.7, "suivant")).toBeNull();
    expect(chapitreVoisin(u, 0.7, "precedent")).toBe(0);
    expect(chapitreVoisin(u, 0, "precedent")).toBeNull();
  });
});

describe("GDE-L10a · T06 accès direct et retour arrière", () => {
  const t = lireTimeline(definition());

  it("accès direct par id ; id inconnu refusé", () => {
    expect(progressionDuChapitre(t, "crue")).toBeCloseTo(1 / 3, 12);
    expect(etatTimeline(t, progressionDuChapitre(t, "decrue")!)).toMatchObject({ chapitre: "decrue" });
    expect(progressionDuChapitre(t, "inconnu")).toBeNull();
  });

  it("suivant, puis retour au début du chapitre, puis au précédent", () => {
    expect(chapitreVoisin(t, 0.1, "suivant")).toBeCloseTo(1 / 3, 12);
    expect(chapitreVoisin(t, 0.9, "suivant")).toBeNull();
    expect(chapitreVoisin(t, 0.5, "precedent")).toBeCloseTo(1 / 3, 12);
    expect(chapitreVoisin(t, 1 / 3, "precedent")).toBe(0);
    expect(chapitreVoisin(t, 0, "precedent")).toBeNull();
  });

  it("aller puis retour rend exactement les mêmes états", () => {
    const aller = [0, 0.25, 0.5, 0.75, 1].map(p => etatTimeline(t, p));
    const retour = [1, 0.75, 0.5, 0.25, 0].map(p => etatTimeline(t, p)).reverse();
    expect(retour).toEqual(aller);
  });
});

describe("GDE-L10a · T06 lecture animée", () => {
  const t = lireTimeline(definition());
  const options = { dureeMs: 3000, mouvementReduit: false };

  function rejouer(mouvementReduit = false): string {
    let p = 0;
    const suite: unknown[] = [];
    for (const cible of [1, 0.2, progressionDuChapitre(t, "decrue")!]) {
      for (let i = 0; i < 400 && p !== cible; i++) {
        p = avancerTimeline(p, cible, 16, { ...options, mouvementReduit });
        suite.push(etatTimeline(t, p));
      }
    }
    return JSON.stringify(suite);
  }

  it("la timeline est rejouée à l'identique", () => {
    expect(rejouer()).toBe(rejouer());
    expect(rejouer(true)).toBe(rejouer(true));
  });

  it("pas borné vers la cible, sans la dépasser, dans les deux sens", () => {
    expect(avancerTimeline(0, 1, 300, options)).toBeCloseTo(0.1, 12);
    expect(avancerTimeline(0.95, 1, 300, options)).toBe(1);
    expect(avancerTimeline(0.5, 0, 300, options)).toBeCloseTo(0.4, 12);
  });

  it("G5-018 : cadence fractionnaire, à 60 images par seconde", () => {
    // L'écran part toujours de l'origine de la lecture : l'instant est exact, même si des images sont sautées.
    for (const pas of [16.67, 1000 / 60, 1000 / 144]) {
      for (const n of [1, 2, 37, 90, 179]) expect(avancerTimeline(0, 1, n * pas, options)).toBe(Math.min(1, (n * pas) / 3000));
      // Même avancée image par image, la lecture ne dérive pas ; l'arrondi peut coûter une image de plus, jamais davantage.
      let p = 0, images = 0;
      while (p < 1 && images < 1000) {
        p = avancerTimeline(p, 1, pas, options);
        images++;
        if (p < 1) expect(Math.abs(p * 3000 - images * pas)).toBeLessThan(1e-9);
      }
      expect([0, 1]).toContain(images - Math.ceil(3000 / pas - 1e-6));
    }
  });

  it("pas invalide : aucun mouvement", () => {
    for (const dt of [0, -16, Number.NaN, Infinity]) expect(avancerTimeline(0.3, 1, dt, options)).toBe(0.3);
    expect(avancerTimeline(0.3, 1, 16, { dureeMs: 0, mouvementReduit: false })).toBe(0.3);
  });

  it("mouvement réduit : saut direct, sans pas intermédiaires", () => {
    expect(avancerTimeline(0, 0.9, 16, { ...options, mouvementReduit: true })).toBe(0.9);
    expect(avancerTimeline(0, 0.9, 0, { ...options, mouvementReduit: true })).toBe(0.9);
    expect(JSON.parse(rejouer(true))).toHaveLength(3);
  });

  it("aucune requête de calcul pendant l'animation et définition inchangée", () => {
    const appels = vi.fn(() => { throw new Error("requête interdite"); });
    vi.stubGlobal("fetch", appels);
    const d = geler(definition());
    const avant = JSON.stringify(d), empreinte = entreesCanoniquesDiagramme(d);
    const lue = lireTimeline(d);
    let p = 0, rendu = RENDU;
    while (p < 1) {
      p = avancerTimeline(p, 1, 16, options);
      rendu = etatRenduA(rendu, lue, p);
      etatTimeline(lue, p);
    }
    chapitreVoisin(lue, p, "precedent");
    expect(appels).toHaveBeenCalledTimes(0);
    expect(Object.isFrozen(d.presentation.timeline)).toBe(true);
    expect(JSON.stringify(d)).toBe(avant);
    expect(entreesCanoniquesDiagramme(d)).toBe(empreinte);
  });

  it("l'état de rendu ne change que par son instant", () => {
    const r = etatRenduA(RENDU, t, 0.5);
    expect(r).not.toBe(RENDU);
    expect(r).toEqual({ ...RENDU, instantMs: 31000 });
    expect(r.camera).toBe(RENDU.camera);
    expect(r.selection).toBe(RENDU.selection);
    expect(RENDU.instantMs).toBeNull();
  });
});

describe("GDE-L10-R · frontières de lecture", () => {
  it("retrouve les 22 identifiants et leurs voisins aux accès directs", () => {
    const etapes = Array.from({length:22}, (_, i) => ({id:"c"+i, instantMs:i*1000, couches:["sol"]}));
    const t = lireTimeline(definition(etapes));
    for (const [i, e] of etapes.entries()) {
      const p = progressionDuChapitre(t,e.id)!;
      expect(etatTimeline(t,p)).toMatchObject({chapitre:e.id, index:i, fraction:0, instantMs:e.instantMs});
      expect(chapitreVoisin(t,p,"suivant")).toBe(i === 21 ? null : (i+1)/22);
      expect(chapitreVoisin(t,p,"precedent")).toBe(i === 0 ? null : (i-1)/22);
    }
    expect(etatTimeline(t,15/22 - 1e-10)).toMatchObject({chapitre:"c14"});
  });
  it.each([100,50])("atteint la deuxième étape en 3000 ms par pas de %i ms", dt => {
    const t = lireTimeline(definition());
    let p = 0;
    for (let ms = 0; ms < 3000; ms += dt)
      p = avancerTimeline(p,1,dt,{dureeMs:9000,mouvementReduit:false});
    expect(etatTimeline(t,p)).toMatchObject({chapitre:"crue",fraction:0,instantMs:1000,couches:["sol","eau"]});
    expect(chapitreVoisin(t,p,"precedent")).toBe(0);
  });
  it.each([100, 50])("atteint les deux transitions de T06 par pas de %i ms", dt => {
    const couches = ["sol", "eau", "volumes"];
    const t = { etat: "presente", etapes: TROIS.map((e, i) => ({ ...e, couches: couches.slice(0, i + 1) })) } as const;
    let p = 0;
    for (let ms = dt; ms <= 9000; ms += dt) {
      p = avancerTimeline(p, 1, dt, { dureeMs: 9000, mouvementReduit: false });
      if (ms === 3000 || ms === 6000) {
        const index = ms / 3000;
        expect(etatTimeline(t, p)).toMatchObject({
          index, fraction: 0, instantMs: TROIS[index]!.instantMs, couches: couches.slice(0, index + 1),
        });
        expect(chapitreVoisin(t, p, "precedent")).toBe((index - 1) / 3);
      }
    }
    expect(p).toBe(1);
  });
});

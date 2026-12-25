import { describe, expect, it, vi } from "vitest";
import { cleSurface, FORMAT_CONTEXTE_SURFACE, FORMAT_SURFACE_TERRAIN, lireDroits, MOTIFS_LIEN_FERME, type DemandeSurface, type LienRelief, type RecuContexte, type RecuSurface } from "@parcours/geodata-model";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { traductionsIncompletes } from "../../aide-essai-traduction";
import { ErreurGeoData } from "../../client";
import { PHRASES_LIEN_FERME } from "../../liens-reliefs";
import { modeTroisDSource } from "./adaptateur-3d";
import { contexteTroisD, modeTroisD, motifsModeTroisD, presentationNative } from "./messages";
import { lireContexte, preparerContexte } from "./contexte-source";
import { ligneCoupe } from "./ModeProfil";
import { couleursAltitude, maillerSurface } from "./surface-3d";
import { liensDesRetenues, surfacesSource } from "./surfaces-source";
import { lireSurface, messagesSurface } from "./use-surface";

const droits = lireDroits({ consultation: "autorise", calcul: "autorise" });
const polygone = (o: number, s: number, e: number, n: number) => ({ type: "Polygon" as const, coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] });
const couche = (id: string, emprise: ReturnType<typeof polygone> | null = polygone(0, 0, 2, 2)) => ({ id, titre: `Couche ${id}`, emprise, version: { id: `v-${id}`, etat: "publiee", droits } });
const ouvert: LienRelief = { etat: "ouvert", versionId: "relief-1", empreinte: "a".repeat(64), produit: "MNT", titre: "Relief témoin", emprise: [1, 1, 5, 5] };
const ferme = (motif: (typeof MOTIFS_LIEN_FERME)[number]): LienRelief => ({ etat: "ferme", motif, motifRetrait: null, titre: "Relief témoin" });
const retenue = (id: string, relief: LienRelief | null) => ({ reference: { type: "couche" as const, coucheId: id, versionId: `v-${id}` }, relief });
const mode = (couches: ReturnType<typeof couche>[], liens: ReturnType<typeof retenue>[]) =>
  modeTroisDSource(liens.map((l) => l.reference), couches, undefined, liensDesRetenues(liens));

describe("SRC-166 — ouverture par le lien attesté", () => {
  it("ouvre la zone commune à la donnée et à son relief", () => {
    const s = surfacesSource([couche("a")], liensDesRetenues([retenue("a", ouvert)]));
    expect(s.refusees).toEqual([]);
    expect(s.ouvertes).toEqual([expect.objectContaining({ titre: "Couche a", emprise: [1, 1, 2, 2], lien: ouvert })]);
    expect(mode([couche("a")], [retenue("a", ouvert)])).toEqual({ disponible: true, aide: "Voir le relief relié en trois dimensions." });
  });
  it.each(MOTIFS_LIEN_FERME)("un lien fermé (%s) ferme la 3D et dit pourquoi", (motif) => {
    expect(mode([couche("a")], [retenue("a", ferme(motif))])).toEqual({ disponible: false, motif: PHRASES_LIEN_FERME[motif] });
  });
  it("sans lien, sans emprise ou hors du relief : un motif chacun, rien de déduit", () => {
    expect(mode([couche("a")], [retenue("a", null)])).toEqual({ disponible: false, motif: motifsModeTroisD.surfaceNonQualifiee });
    expect(mode([couche("a", null)], [retenue("a", ouvert)])).toEqual({ disponible: false, motif: motifsModeTroisD.empriseInconnue });
    // Deux emprises qui se touchent seulement par un bord ne donnent aucune surface.
    expect(mode([couche("a", polygone(0, 0, 1, 2))], [retenue("a", ouvert)])).toEqual({ disponible: false, motif: motifsModeTroisD.horsRelief });
  });
  it("le lien d'une autre version n'ouvre rien, et un lien fermé s'explique avant une donnée jamais reliée", () => {
    const voisine = { ...retenue("a", ouvert), reference: { type: "couche" as const, coucheId: "a", versionId: "v-autre" } };
    expect(surfacesSource([couche("a")], liensDesRetenues([voisine])).ouvertes).toEqual([]);
    expect(mode([couche("a"), couche("b")], [retenue("a", null), retenue("b", ferme("relief-retire"))]))
      .toEqual({ disponible: false, motif: PHRASES_LIEN_FERME["relief-retire"] });
  });
  it("une donnée refusée reste nommée à côté de celle qui s'ouvre", () => {
    const s = surfacesSource([couche("a"), couche("b")], liensDesRetenues([retenue("a", ouvert), retenue("b", ferme("relief-droit"))]));
    expect(s.ouvertes.map((x) => x.titre)).toEqual(["Couche a"]);
    expect(s.refusees).toEqual([{ cle: expect.any(String), titre: "Couche b", motif: PHRASES_LIEN_FERME["relief-droit"] }]);
  });
  it("Profil : la coupe reste dans la zone commune, dans la direction choisie", () => {
    expect(ligneCoupe([1, 1, 2, 3], "ouest-est", 50)).toEqual([[1, 2], [2, 2]]);
    expect(ligneCoupe([1, 1, 2, 3], "sud-nord", 25)).toEqual([[1.25, 1], [1.25, 3]]);
  });
});

function recu(d: DemandeSurface, valeurs: (number | null)[], largeur = 3): RecuSurface {
  const hauteur = valeurs.length / largeur;
  return {
    format: FORMAT_SURFACE_TERRAIN, versionId: d.versionId, empreinte: d.empreinte, produit: d.produit, droits, srid: 32630, geographique: false,
    referenceVerticale: { statut: "non-declaree", indice: null }, unite: "m",
    grille: { largeur, hauteur, origine: [0, 0], pas: [10, 10], facteur: d.facteur }, valeurs,
    couverture: { valides: valeurs.filter((v) => v !== null).length, lues: valeurs.length },
    pas: { metres: 10, declare: { valeur: 10, unite: "m" } }, precision: { declareeM: null, mesureeM: null },
    provenance: { titre: "Relief témoin", attribution: "Témoin", licence: "Témoin", date: null, doi: null, publieeLe: "2026-12-25", etiquette: null },
    cle: cleSurface(d, 32630, droits),
  };
}
const surface = { cle: "a", titre: "Couche a", lien: ouvert as Extract<LienRelief, { etat: "ouvert" }>, emprise: [1, 1, 2, 2] as const };
const VALEURS = [100, 101, 102, 103, null, 105, 106, 107, 108, 109, 110, 111];

describe("SRC-169 — lecture attestée", () => {
  const signal = new AbortController().signal;
  it("demande les cellules natives, puis une seule fois le facteur rendu par le serveur", async () => {
    const lire = vi.fn((d: DemandeSurface) => d.facteur === 1
      ? Promise.reject(new ErreurGeoData(413, "facteur_insuffisant", "", { facteurMinimal: 4 })) : Promise.resolve(recu(d, VALEURS)));
    expect(await lireSurface(surface, signal, lire)).toMatchObject({ etat: "pret", recu: { grille: { facteur: 4 } } });
    expect(lire.mock.calls.map(([d]) => d.facteur)).toEqual([1, 4]);
    const insiste = vi.fn(() => Promise.reject(new ErreurGeoData(413, "facteur_insuffisant", "", { facteurMinimal: 4 })));
    expect(await lireSurface(surface, signal, insiste)).toEqual({ etat: "erreur", message: messagesSurface.grand });
    expect(insiste).toHaveBeenCalledTimes(2);
  });
  it("n'affiche rien d'un reçu d'une autre version, et dit un relief fermé pendant la lecture", async () => {
    expect(await lireSurface(surface, signal, (d) => Promise.resolve({ ...recu(d, VALEURS), versionId: "autre" }))).toEqual({ etat: "erreur", message: messagesSurface.recu });
    for (const [statut, message] of [[404, messagesSurface.ferme], [409, messagesSurface.ferme], [422, messagesSurface.vide], [500, messagesSurface.reseau]] as const) {
      expect(await lireSurface(surface, signal, () => Promise.reject(new ErreurGeoData(statut, "x", "")))).toEqual({ etat: "erreur", message });
    }
  });
});

describe("SRC-168 — maillage", () => {
  const d: DemandeSurface = { versionId: "relief-1", empreinte: "a".repeat(64), produit: "MNT", emprise: [1, 1, 2, 2], facteur: 1 };
  it("garde un trou pour une cellule sans valeur, et l'altitude vraie sous l'exagération", () => {
    const m = maillerSurface(recu(d, VALEURS))!;
    const plein = maillerSurface(recu(d, VALEURS.map((v) => v ?? 104)))!;
    expect(m.indices.length).toBeLessThan(plein.indices.length);
    expect([m.min, m.max, m.altitudeBase]).toEqual([100, 111, 100]);
    expect(Math.max(...m.positions.filter((_, i) => i % 3 === 2))).toBe(11);
    expect(couleursAltitude(m)).toHaveLength(m.positions.length);
  });
  it("aucune surface d'une seule rangée ou de cellules isolées", () => {
    expect(maillerSurface(recu(d, [1, 2, 3]))).toBeNull();
    expect(maillerSurface(recu(d, [1, null, null, null, null, null]))).toBeNull();
  });
});

describe("PLA-110 — contexte dans la vue", () => {
  const d: DemandeSurface = { versionId: "relief-1", empreinte: "a".repeat(64), produit: "MNT", emprise: [1, 1, 2, 2], facteur: 1 };
  const r = recu(d, VALEURS);
  const contour = [[5, -5], [15, -5], [15, -15]] as const;
  const c: RecuContexte = { format: FORMAT_CONTEXTE_SURFACE, versionId: d.versionId, empreinte: d.empreinte, srid: 32630, tronque: false, objets: [
    { theme: "bati", code: "A", etat: "place", position: [5, -5], altitude: 100, attribution: "Témoin", licence: "Témoin",
      volumes: [{ id: "1", contour, bas: 100, haut: 106 }, { id: "2", contour, bas: 100, haut: null }] },
    { theme: "vegetation", code: null, etat: "non-place", motif: "releve", detail: null },
    { theme: "bati", code: "B", etat: "non-place", motif: "placement", detail: "Référence verticale absente ou différente." },
  ] };
  it("élève le seul volume dont les deux cotes sont relevées, et compte l'autre", () => {
    const p = preparerContexte(c, r);
    expect(p.volumes).toEqual([{ theme: "bati", bas: 100, haut: 106, contour: [[-10, 15], [0, 15], [0, 5]] }]);
    expect(p.ancres).toEqual([{ theme: "bati", x: -10, y: 15, z: 100 }]);
    expect(p.themes).toEqual([
      { theme: "bati", poses: [{ code: "A", sansHauteur: 1, attribution: "Témoin", licence: "Témoin" }], refus: [{ code: "B", motif: "Référence verticale absente ou différente." }] },
      { theme: "vegetation", poses: [], refus: [{ code: contexteTroisD.sansCode, motif: contexteTroisD.motifs.releve }] },
    ]);
  });
  it("refuse le contexte d'une autre version, d'un autre fichier ou d'un autre repère", async () => {
    const signal = new AbortController().signal;
    expect(await lireContexte(d, r, signal, () => Promise.resolve(c))).toMatchObject({ etat: "pret" });
    for (const autre of [{ versionId: "x" }, { empreinte: "b".repeat(64) }, { srid: 4326 }]) {
      expect(await lireContexte(d, r, signal, () => Promise.resolve({ ...c, ...autre }))).toEqual({ etat: "erreur" });
    }
    expect(await lireContexte(d, r, signal, () => Promise.reject(new Error("réseau")))).toEqual({ etat: "erreur" });
  });
});

it("tous les textes du mode 3D et du Profil existent en anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  // « Attribution » et « Licence » s'écrivent de même en anglais.
  const { arrets, attribution: _a, licence: _l, ...simples } = modeTroisD;
  expect(traductionsIncompletes((s) => t.traduire(s), [...Object.values(simples), ...Object.values(arrets), ...Object.values(motifsModeTroisD),
    ...Object.values(messagesSurface), "Une cellule lue sur 16",
    ...Object.values(contexteTroisD).flatMap((x) => typeof x === "string" ? [x] : Object.values(x) as string[]), "3 volumes sans hauteur relevée : non évalués, non élevés.",
    "Référence verticale absente ou différente.", "Aucune altitude attestée à l’ancre.", presentationNative.lireCoupe, "Voir le relief relié en trois dimensions."])).toEqual([]);
});

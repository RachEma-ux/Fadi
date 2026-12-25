import { expect, it } from "vitest";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal, supprimerLocal } from "./locaux.js";
import { lireZip } from "./zip.js";
import { v3 } from "./vecteur.js";
import { citerTexteSurface, releverSurfaces, saisirSurface, TEXTE_CITE_MAX } from "./planche-c3-surfaces.js";
import { categoriesAttestables, detailAttestation, pdfAttestation, releverAttestation } from "./planche-c3-attestation.js";
import { preparerEmissionC5, type JeuJalonC5 } from "./lot-echange.js";
import { poserJalon, registreVide } from "./versions-l7.js";
import type { Modele } from "./geometrie-libre.js";

function local(m: Modele, x: number, largeur: number, numero: string, nom: string) {
  const suite = ajouterRectangle(m, v3(x, 0, 0), v3(largeur, 0, 0), v3(0, 4, 0)).modele;
  const face = Object.keys(suite.racine.faces).find((f) => !m.racine.faces[f])!;
  const r = creerLocal(suite, face, { numero, nom });
  if (!r.ok) throw Error(r.erreur);
  return r;
}
const a = local(modeleVide(), 0, 5, "101", "Séjour");
const b = local(a.modele, 10, 3, "102", "Cuisine");
const part = { genre: "part", categorie: "Essai", source: "Texte d'essai, art. 2" } as const;
const complet = saisirSurface(saisirSurface(b.modele, "p1", { ...part, local: a.id, pourcentage: 100 })!, "p2", { ...part, local: b.id, pourcentage: 50 })!;
const retrait = supprimerLocal(complet, b.id);
if (!retrait.ok) throw Error(retrait.erreur);
const partiel = retrait.modele;
const date = "2026-12-20T09:10:00.000Z";
const lire = (octets: Uint8Array) => Array.from(octets, (c) => String.fromCharCode(c)).join("");
const options = { jalon: { nom: "Permis", indice: "A", date }, date: new Date(date), empreinte: "ab".repeat(32) };

it("donne le total entier, ou la somme connue dite partielle", () => {
  expect(releverAttestation(complet, "Essai")).toMatchObject({ total: 26, partiel: false, nonEvalues: 0 });
  const r = releverAttestation(partiel, "Essai")!;
  expect(r).toMatchObject({ total: 20, partiel: true, nonEvalues: 1 });
  expect(r.lignes.map((l) => l.motif)).toContain("local-supprime");
  expect(detailAttestation(r)).toBe("2 locaux, 1 non évalué");
  // Le relevé des catégories, lui, reste sans total.
  expect(releverSurfaces(partiel)?.categories).toMatchObject([{ total: null }]);
  expect(releverAttestation(complet, "Autre")).toBeNull();
  expect(categoriesAttestables(complet)).toEqual(["Essai"]);
});

it("cite un texte pour toute la règle, le garde et le retire", () => {
  const cite = citerTexteSurface(complet, "Essai", part.source, "  Seule la surface intérieure est comptée. ")!;
  expect(releverSurfaces(cite)?.parts.map((p) => p.texte)).toEqual(Array(2).fill("Seule la surface intérieure est comptée."));
  const modifie = saisirSurface(cite, "p2", { ...part, local: b.id, pourcentage: 25 })!;
  expect(releverAttestation(modifie, "Essai")?.sources).toEqual([{ source: part.source, textes: ["Seule la surface intérieure est comptée."] }]);
  const autre = saisirSurface(cite, "p2", { ...part, source: "Autre essai", local: b.id, pourcentage: 25 })!;
  expect(releverAttestation(autre, "Essai")?.sources.find((s) => s.source === "Autre essai")?.textes).toEqual([]);
  expect(releverAttestation(citerTexteSurface(cite, "Essai", part.source, " ")!, "Essai")?.sources[0]?.textes).toEqual([]);
  expect(citerTexteSurface(complet, "Essai", part.source, "x".repeat(TEXTE_CITE_MAX + 1))).toBeNull();
  expect(citerTexteSurface(complet, "Essai", "absente", "x")).toBeNull();
});

it("écrit dans le PDF le motif, le mot partiel et le texte cité seulement s'il est saisi", () => {
  const sans = pdfAttestation(releverAttestation(partiel, "Essai")!, options);
  if (!sans.ok) throw Error(sans.motif);
  const lu = lire(sans.octets);
  expect(lu).toContain("partiel : 1 local non");
  expect(lu).toContain("local supprim");
  expect(lu).toContain(options.empreinte);
  expect(lu).not.toContain("Texte cit");
  const avec = pdfAttestation(releverAttestation(citerTexteSurface(partiel, "Essai", part.source, "Phrase")!, "Essai")!, options);
  if (!avec.ok) throw Error(avec.motif);
  expect(lire(avec.octets)).toContain("Texte cit");
});

it("refuse un caractère que le PDF ne sait pas écrire et passe à la page suivante sans rien perdre", () => {
  const r = releverAttestation(complet, "Essai")!;
  expect(pdfAttestation({ ...r, lignes: r.lignes.map((l) => ({ ...l, nom: "غرفة" })) }, options)).toEqual({ ok: false, motif: "caracteres" });
  const long = pdfAttestation({ ...r, lignes: Array.from({ length: 90 }, (_, i) => ({ ...r.lignes[0]!, nom: `Piece-${i}-fin` })) }, options);
  if (!long.ok) throw Error(long.motif);
  const lu = lire(long.octets);
  for (let i = 0; i < 90; i++) expect(lu).toContain(`Piece-${i}-fin`);
  expect(lu).toContain("(4 / 4)");
});

it("scelle l'attestation dans le paquet du jalon, à l'identique", () => {
  const { jalon } = poserJalon(registreVide(), partiel, { id: "j1", nom: "Permis", date });
  const o: JeuJalonC5 = { date, sorties: ["surfaces"], jeu: "Essai", destinataire: "", schema: "IFC4", georef: false, categorieSurfaces: "Essai" };
  const r = preparerEmissionC5(jalon, partiel, o);
  if (!r.ok) throw Error(r.motif);
  const pdf = lireZip(r.lot.octets)!.find((f) => f.nom.endsWith("attestation-surfaces.pdf"))!;
  expect(lire(pdf.donnees)).toContain(jalon.empreinte);
  expect(r.lot.manifeste).toContain(jalon.empreinte);
  expect(preparerEmissionC5(jalon, partiel, o)).toMatchObject({ ok: true, sha256: r.sha256 });
  expect(preparerEmissionC5(jalon, partiel, { ...o, categorieSurfaces: "Autre" })).toEqual({ ok: false, motif: "surfaces" });
});

it("dit l'écart entre le total des surfaces exactes et la somme des lignes arrondies, seulement s'il existe", () => {
  let m = modeleVide();
  for (let i = 0; i < 3; i++) {
    const r = local(m, i * 10, 1.0011, String(101 + i), "Local");
    m = saisirSurface(r.modele, `p${i}`, { ...part, local: r.id, pourcentage: 100 })!;
  }
  const juste = pdfAttestation(releverAttestation(complet, "Essai")!, options), arrondi = pdfAttestation(releverAttestation(m, "Essai")!, options);
  if (!juste.ok || !arrondi.ok) throw Error("pdf");
  expect(lire(juste.octets)).not.toContain("lignes arrondies");
  expect(lire(arrondi.octets)).toContain("les lignes arrondies donnent 12,00 m");
  expect(lire(arrondi.octets)).toContain("12,01 m");
});

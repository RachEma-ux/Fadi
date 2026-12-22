import { describe, expect, it } from "vitest";
import { appliquerLot, CLASSES, CONTRAT_COMMANDES, m, modeleVide, pt, type Classe, type Commande, type ModeleAtelier, type OccurrenceQuelconque } from "@parcours/atelier-model";
import en from "../../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../../lib/i18n/traduire";
import { memeContenu, SaisieGardee } from "../../../../../lib/saisie-gardee";
import { MODIFICATIONS } from "./index";
import { Ecriture, essayer, lireSaisie, messageLisible, superposer, type Brouillon, type Champ, type Ligne, type Morceau } from "./modele";

const lot = (etat: ModeleAtelier, commands: Commande[]) => appliquerLot(etat, { requestId: "t", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "t", commands }).etat;
const CSV = (tete: string, l: string) => `${tete};source;edition;page\n${l};Catalogue d'essai;1;p. 1\n`;
/** Témoin synthétique : aucune valeur réelle. */
export function temoin(): ModeleAtelier {
  const carre = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];
  return lot(modeleVide(), [
    { type: "niveau.creer", params: { id: "rdc", nom: "Bas", elevation: 0, ordre: 0 } },
    ...["structure", "timber", "sheetmetal", "mep", "mechanical"].map((id) => ({ type: "ontologie.activer", params: { nom: id } })),
    { type: "catalogue.importer", params: { id: "cat-s", nom: "Profilés d'essai", ontologie: "structure", csv: CSV("designation;forme;hauteur_mm;largeur_mm;epaisseur_ame_mm;epaisseur_aile_mm;masse_kg_m", "Essai 200;I;200;100;6;9;22") } },
    { type: "catalogue.importer", params: { id: "cat-b", nom: "Sections d'essai", ontologie: "timber", csv: CSV("designation;largeur_mm;hauteur_mm;essence;classe_resistance", "45x145;45;145;épicéa;C24") } },
    { type: "poteau.creer", params: { id: "po", niveauId: "rdc", nom: "PO", point: pt(0, 0), largeur: m(0.2), profondeur: m(0.2), hauteur: m(3), formeId: "rectangle" } },
    { type: "poutre.creer", params: { id: "p1", niveauId: "rdc", nom: "P-1", a: pt(0, 0), b: pt(6, 0), za: 2.8, section: { forme: "rectangle", largeur: m(0.2), hauteur: m(0.3) }, materiau: "beton" } },
    { type: "poutre.creer", params: { id: "p2", niveauId: "rdc", nom: "P-2", a: pt(0, 2), b: pt(6, 2), za: 2.8, section: { catalogueId: "cat-s", designation: "Essai 200" }, materiau: "acier" } },
    { type: "plaque.creer", params: { id: "pl", niveauId: "rdc", nom: "PL", contour: carre, epaisseur: m(0.02), z: 3, materiau: "acier" } },
    { type: "trame.creer", params: { id: "tr", niveauId: "rdc", nom: "T1", origine: pt(0, 0), angle: { value: 0, unit: "deg" }, files: [{ nom: "A", position: 0 }, { nom: "B", position: 6 }], rangs: [{ nom: "1", position: 0 }] } },
    { type: "assemblageStructurel.creer", params: { id: "as", niveauId: "rdc", nom: "A-1", type: "gousset", elements: ["p1", "po"], position: pt(0, 0), z: 2.8, platine: { largeur: m(0.2), hauteur: m(0.3), epaisseur: m(0.015) }, boulons: { rangees: 2, parRangee: 2, diametre: m(0.016), entraxe: m(0.07), longueur: m(0.06) } } },
    { type: "soudure.creer", params: { id: "so", type: "angle", a: "p1", b: "pl", gorge: m(0.005), longueur: m(0.3), position: pt(0, 0), z: 2.8 } },
    { type: "armature.creer", params: { id: "ar", niveauId: "rdc", nom: "AR", hoteId: "p1", forme: "cadre", diametre: m(0.008), points: carre, z: 0.1, nombre: 4, espacement: m(0.2) } },
    { type: "coulage.creer", params: { id: "co", niveauId: "rdc", nom: "C-1", elements: ["p1"] } },
    { type: "mur.tracer", params: { id: "mu", niveauId: "rdc", a: pt(0, 5), b: pt(5, 5), epaisseur: m(0.2), hauteur: m(3) } },
    { type: "elementBois.creer", params: { id: "eb", niveauId: "rdc", nom: "EB", a: pt(0, 4), b: pt(3, 4), za: 0, section: { catalogueId: "cat-b", designation: "45x145" } } },
    { type: "elementBois.creer", params: { id: "eb2", niveauId: "rdc", nom: "EB2", a: pt(0, 4), b: pt(0, 6), za: 0, section: { largeur: m(0.045), hauteur: m(0.1) } } },
    { type: "ossature.creer", params: { id: "os", niveauId: "rdc", nom: "OS", genre: "mur", hoteId: "mu", position: pt(0, 5), entraxe: m(0.6), sectionMontant: { largeur: m(0.045), hauteur: m(0.145) } } },
    { type: "panneauClt.creer", params: { id: "cl", niveauId: "rdc", nom: "CL", pose: "mur", a: pt(0, 7), b: pt(4, 7), hauteur: m(2.7), epaisseur: m(0.1), couches: 5 } },
    { type: "panneauClt.creer", params: { id: "cl2", niveauId: "rdc", nom: "CL2", pose: "plancher", contour: carre, epaisseur: m(0.1), couches: 5 } },
    { type: "assemblageBois.creer", params: { id: "ab", niveauId: "rdc", nom: "AB", type: "equerre", a: "eb", b: "eb2", position: pt(0, 4), z: 0, quincaillerie: [{ designation: "Équerre", nombre: 2 }], platine: { largeur: m(0.1), hauteur: m(0.1), epaisseur: m(0.002) } } },
    { type: "tole.creer", params: { id: "to", niveauId: "rdc", nom: "TO", position: pt(0, 9), longueur: m(0.4), largeur: m(0.25), epaisseur: m(0.002), rayonInterieur: m(0.003), plis: [{ bord: "x1", angle: { value: 90, unit: "deg" }, longueur: m(0.03) }] } },
  ]);
}
const etat = temoin();
const objets = Object.values(etat.objets).filter((o) => MODIFICATIONS[o.classe]);
const obj = (id: string) => etat.objets[id]!;
const ecrire = (o: OccurrenceQuelconque, patch: Brouillon) => {
  const mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat), b = { ...base, ...patch }, e = new Ecriture(b, base);
  mod.ecrire(e, o, etat);
  const cmds: Commande[] = [...(Object.keys(e.params).length ? [{ type: mod.commande, params: { id: o.id, params: e.params } }] : []), ...e.autres];
  return { e, cmds, base, b, apres: () => { const r = essayer(etat, o.id, cmds); if (r.refus !== null) throw new Error(r.refus); return r; } };
};
/** Tous les champs montrés, y compris ceux d'une case cochée ou d'une origine saisie. */
const champs = (o: OccurrenceQuelconque, b: Brouillon): Champ[] => MODIFICATIONS[o.classe]!.sections(b, o, etat).flatMap((s) => s.champs);

describe("modifier un objet posé (O62)", () => {
  it.each(objets.map((o) => [o.id, o.classe] as const))("%s (%s) : rien de changé, rien d'envoyé ; chaque clé montrée existe dans le brouillon", (id) => {
    const { cmds, base } = ecrire(obj(id), {});
    expect(cmds).toEqual([]);
    for (const c of champs(obj(id), base)) expect(base[c.cle], c.cle).not.toBeUndefined();
  });

  it.each(objets.map((o) => [o.id, o.classe] as const))("%s (%s) : chaque champ vidé est enregistré vide ou retient l'application avec son motif", (id) => {
    const o = obj(id), mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat);
    for (const c of champs(o, base)) {
      if ((c.genre !== "texte" && c.genre !== "nombre") || !base[c.cle]) continue;
      const r = ecrire(o, { [c.cle]: "" });
      if (r.e.erreurs[c.cle]) { expect(r.e.erreurs[c.cle], c.cle).toMatch(/\S/); continue; }
      const lu = mod.lire(r.apres().objet, etat);
      expect(lu[c.cle], `${c.cle} ne doit recevoir aucune valeur inventée`).toBe("");
    }
  });

  it.each(objets.map((o) => [o.id, o.classe] as const))("%s (%s) : un nombre changé est relu tel quel, les autres paramètres ne bougent pas", (id) => {
    const o = obj(id), mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat);
    for (const c of champs(o, base)) {
      if (c.genre !== "nombre" || !base[c.cle]) continue;
      const v = String(Number(String(base[c.cle]).replace(",", ".")) + 1);
      const r = ecrire(o, { [c.cle]: v });
      if (Object.keys(r.e.erreurs).length) continue; // hors des bornes de la classe : le motif est montré
      const lu = mod.lire(r.apres().objet, etat);
      for (const k of Object.keys(base)) if (k === c.cle) expect(lu[k], k).toBe(v.replace(".", ",")); else if (!k.startsWith(`${c.cle.split(".")[0]}.`)) expect(lu[k], k).toEqual(base[k]);
    }
  });

  it("une valeur exacte non touchée n'est jamais arrondie par l'écran", () => {
    const e2 = lot(etat, [{ type: "poutre.modifier", params: { id: "p1", params: { section: { forme: "rectangle", largeur: m(0.123456789), hauteur: m(0.3) } } } }]);
    const o = e2.objets["p1"]!, mod = MODIFICATIONS.poutre!, base = mod.lire(o, e2), e = new Ecriture({ ...base, "section.hauteur": "360" }, base);
    mod.ecrire(e, o, e2);
    expect(e.params["section"]).toEqual({ forme: "rectangle", largeur: m(0.123456789), hauteur: m(0.36) });
  });

  it("section de catalogue : sa masse et sa source partent avec les dimensions saisies, et c'est dit avant", () => {
    const o = obj("p2"), r = ecrire(o, { "section.origine": "saisie", "section.designation": "" });
    const p = r.apres().objet as typeof o & { params: { section: { profil: unknown; masseLineique: unknown } } };
    expect([p.params.section.profil, p.params.section.masseLineique]).toEqual([null, null]);
    expect(MODIFICATIONS.poutre!.avertissements!((...d) => r.e.change(...d), o, etat, r.b).map((a) => a.titre)).toContain("La section quitte son catalogue");
    expect(ecrire(o, { "section.origine": "cat-s", "section.designation": "" }).e.erreurs["section.designation"]).toBeTruthy();
  });

  it("avertissement : seulement si la saisie touche les objets liés, qui sont nommés", () => {
    const av = (patch: Brouillon) => { const r = ecrire(obj("p1"), patch); return MODIFICATIONS.poutre!.avertissements!((...d) => r.e.change(...d), obj("p1"), etat, r.b); };
    expect(av({ nom: "P-9" })).toEqual([]);
    expect(av({ "section.hauteur": "360" })[0]!.liens.map((l) => l.objetId).sort()).toEqual(["ar", "as", "co", "so"]);
  });

  it("tôle : deux plis sur le même bord, angle nul ou facteur K sans source sont refusés avec leur motif", () => {
    const plis = MODIFICATIONS.tole!.lire(obj("to"), etat)["plis"] as readonly Ligne[];
    const r = ecrire(obj("to"), { plis: [...plis, { _id: "n1", bord: "x1", angle: "0", longueur: "", rayon: "" }], "pliage.origine": "k", "pliage.k": "0,4" });
    expect(Object.keys(r.e.erreurs).sort()).toEqual(["pliage.source", "plis.n1.angle", "plis.n1.bord", "plis.n1.longueur"]);
    const ok = ecrire(obj("to"), { plis: [], "pliage.origine": "" }).apres().objet as { params: { plis: unknown[] } };
    expect(ok.params.plis).toEqual([]);
  });

  it("coulage : un élément pris à un autre coulage le quitte", () => {
    const e2 = lot(etat, [{ type: "coulage.creer", params: { id: "co2", niveauId: "rdc", nom: "C-2", elements: [] } }]);
    const o = e2.objets["co2"]!, mod = MODIFICATIONS.coulage!, base = mod.lire(o, e2), e = new Ecriture({ ...base, elements: ["p1"] }, base);
    mod.ecrire(e, o, e2);
    const r = essayer(e2, "co2", e.autres);
    expect((r.etat!.objets["co"] as { params: { elements: string[] } }).params.elements).toEqual([]);
  });

  it("un objet changé ailleurs pendant la saisie : rien d'écrasé, le conflit est nommé, les autres champs suivent", () => {
    const base: Brouillon = { nom: "A", h: "300", l: "200" };
    expect(superposer({ ...base, h: "360" }, base, { nom: "A", h: "400", l: "250" })).toEqual({ affiche: { nom: "A", h: "360", l: "250" }, ailleurs: ["h", "l"], conflits: ["h"] });
    expect(superposer({ ...base, h: "360" }, base, { ...base, h: "360" }).conflits).toEqual([]);
  });

  it("la saisie gardée reconnaît le modèle qu'elle vient d'écrire et suit ensuite une annulation", async () => {
    const o = obj("p1"), mod = MODIFICATIONS.poutre!, r = ecrire(o, { "section.hauteur": "0,36 m" }), attendu = mod.lire(r.apres().objet, etat);
    const s = new SaisieGardee<Brouillon>(r.base, memeContenu);
    s.taper(r.b);
    await s.soumettre(attendu, async () => attendu);
    expect([s.etat().saisie["section.hauteur"], s.propre()]).toEqual(["360", true]);
    s.recevoir(attendu); s.recevoir(r.base);
    expect([s.etat().saisie["section.hauteur"], s.etat().autre]).toEqual(["300", null]);
  });

  it("nombres : unité acceptée dans un champ en millimètres, texte refusé", () => {
    expect([lireSaisie("360", 1000, true), lireSaisie("0,36 m", 1000, true), lireSaisie("36 cm", 1000, true), lireSaisie("abc", 1000, true)]).toEqual([0.36, 0.36, 0.36, null]);
  });
  it("un message de refus ne montre aucun identifiant technique", () => {
    expect(messageLisible(etat, "commands[0].elements : po (poteau) : matériau béton non déclaré")).toBe("« PO » (poteau) : matériau béton non déclaré");
  });
});

describe("modifier un objet posé : anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  /** Une phrase d'interface restée en français : ni traduite, ni identique dans les deux langues au dictionnaire. */
  const manque = (texte: string) => /[A-Za-zÀ-ÿ]{3}/.test(texte) && t.traduire(texte) === texte && (en as Record<string, string>)[texte] === undefined;
  const interfaceDe = (m: Morceau) => (typeof m === "string" ? [m] : []);
  it("chaque titre, champ, résumé, motif, avertissement et résultat a sa traduction", () => {
    const textes = new Set<string>();
    for (const o of objets) {
      const mod = MODIFICATIONS[o.classe]!, base = mod.lire(o, etat);
      textes.add(CLASSES[o.classe as Classe].libelle);
      const vide: Brouillon = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof v === "string" && !k.endsWith("origine") && !["type", "forme", "role", "materiau", "a", "b", "hoteId", "section.forme"].includes(k) ? "" : v]));
      const saisi: Brouillon = Object.fromEntries(Object.entries({ ...vide, ...(o.classe === "ossature" ? { "lisse.propre": true } : {}) }).map(([k, v]) => [k, k.endsWith("origine") ? (o.classe === "tole" ? "k" : "saisie") : v]));
      const lignes: Brouillon = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Array.isArray(v) && typeof v[0] === "object" ? [] : v]));
      for (const b of [base, vide, saisi, lignes]) {
        const e = new Ecriture(b, base);
        mod.ecrire(e, o, etat);
        for (const x of Object.values(e.erreurs)) textes.add(x);
        for (const a of mod.avertissements?.(() => true, o, etat, b) ?? []) { textes.add(a.titre); textes.add(a.texte); }
        for (const s of mod.sections(b, o, etat)) {
          textes.add(s.titre);
          for (const x of s.resume.flatMap(interfaceDe)) textes.add(x);
          const suite = (c: Champ): void => {
            textes.add(c.libelle);
            if (c.aide) textes.add(c.aide);
            if (c.genre === "choix") for (const x of c.options) if (!x.donnee) textes.add(x.libelle);
            if (c.genre === "liste") { textes.add(c.ajouter); textes.add(`${c.ligne} 1`); c.colonnes.forEach(suite); }
            if (c.genre === "objets") textes.add(c.ajouter);
          };
          s.champs.forEach(suite);
        }
      }
      for (const r of mod.resultats?.(o, etat) ?? []) { textes.add(r.libelle); if (!r.donnee) textes.add(r.valeur); }
    }
    expect([...textes].filter(manque)).toEqual([]);
  });
});

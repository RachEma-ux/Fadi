import { describe, expect, it } from "vitest";
import {
  ajouterNiveau, deplacer, exporterIfcStructure, lireIfcStructure, lireModelePlanche, modeleVide, modifierSolFini,
  poserObjetEscalierV2, rubriqueBim, v3, type ParametresTypologieEscalierV2,
} from "@parcours/sandbox-planche-model";
import { exporterDocumentEscalierEtude, lireDocumentEscalierEtude, projeterEscalierEtudeNatif } from "./escaliers-v2-bim-etude";

const ok = <T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const base = { hauteurM: 3.2, contremarches: 16, gironM: 0.30, largeurM: 1, epaisseurM: 0.1,
  materiau: "bois", contexte: "interieur", gardeCorps: { cote: "deux", hauteurM: 1 } } as const;
const types = [
  { ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" },
  { ...base, type: "helicoidal", hauteurM: 4.8, contremarches: 24, gironM: 0.32, rayonInterieurM: 0.35,
    sens: "droite", degagementEntreToursM: 2 },
  { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 },
] satisfies readonly ParametresTypologieEscalierV2[];

function fixture(parametres: ParametresTypologieEscalierV2) {
  const bas = ok(ajouterNiveau(modeleVide(), { nom: "Départ", altitude: 1.2, hauteur: parametres.hauteurM }));
  const haut = ok(ajouterNiveau(bas.modele, { nom: "Arrivée", altitude: 1.2 + parametres.hauteurM, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0.08)).modele, haut.id, 0.08)).modele;
  const poser = (xM: number, yM: number, angleRad: number) => ok(poserObjetEscalierV2(m, parametres, { xM, yM, angleRad, depart: bas.id, arrivee: haut.id }));
  return { poser, bas, haut };
}

describe("Échanges exacts des escaliers natifs d’étude", () => {
  it.each(types)("exporte les paramètres $type et projette les contours des solides en coordonnées monde", (p) => {
    const { poser, bas, haut } = fixture(p);
    const r = poser(10, -25, Math.PI / 2), origine = poser(0, 0, 0);
    const avant = JSON.stringify(r.modele);
    const json = ok(exporterDocumentEscalierEtude(r.modele, r.occurrence));
    expect(json.nom).toBe("escalier-etude-v1.json");
    expect(lireDocumentEscalierEtude(json.contenu)).toEqual({
      format: "fadi-escalier-etude/1", id: r.id, implantation: { xM: 10, yM: -25, angleRad: Math.PI / 2, depart: bas.id, arrivee: haut.id }, parametres: p,
    });
    expect(json.contenu).not.toMatch(/signature|occurrence|conformite|tremie/i);
    const proj = projeterEscalierEtudeNatif(r.modele, r.occurrence)!;
    const q = projeterEscalierEtudeNatif(origine.modele, origine.occurrence)!;
    expect(proj).toMatchObject({ genre: "projection-etude", unite: "m" });
    expect(proj.traits.length).toBeGreaterThan(10);
    expect(proj.traits).toHaveLength(q.traits.length);
    for (const [i, tr] of q.traits.entries()) {
      expect(proj.traits[i]).toHaveLength(tr.length);
      for (const [j, [x,y]] of tr.entries()) {
        const xy = proj.traits[i]![j]!;
        expect(xy[0]).toBeCloseTo(10 - y, 6); expect(xy[1]).toBeCloseTo(-25 + x, 6);
      }
    }
    const rouvert = lireModelePlanche(JSON.parse(avant))!;
    expect(projeterEscalierEtudeNatif(rouvert, r.occurrence)).toEqual(proj);
    const change = deplacer(r.modele, [r.occurrence], v3(1, 0, 0)).modele;
    expect(projeterEscalierEtudeNatif(change, r.occurrence)).toBeNull();
    expect(exporterDocumentEscalierEtude(change, r.occurrence)).toEqual({ ok: false });
    expect(JSON.stringify(r.modele)).toBe(avant);
  });

  it("refuse document falsifié, hors-version, pose incohérente ou taille trop grande", () => {
    const r = fixture(types[0]!).poser(1,2,0);
    const d = lireDocumentEscalierEtude(ok(exporterDocumentEscalierEtude(r.modele, r.occurrence)).contenu)!;
    for (const invalide of [{...d, format:"fadi-escalier/2"}, {...d, classe:"IfcStair"},
      {...d, implantation: {...d.implantation, depart:d.implantation.arrivee}}, {...d, parametres: {...d.parametres, sens:"vers mars"}}]) {
      expect(lireDocumentEscalierEtude(JSON.stringify(invalide))).toBeNull();
    }
    expect(lireDocumentEscalierEtude(" ".repeat(20_000))).toBeNull();
  });

  it.each(types)("l’export général écrit l’escalier natif $type en IfcStair d’un seul tenant, sans volées (G2 P2)", (p) => {
    const r = fixture(p).poser(1,2,0);
    const bim = rubriqueBim(r.modele, r.occurrence)!;
    const x = exporterIfcStructure(r.modele, { schema: "IFC4", nom: "Etude", maintenant: new Date(0), georef: false, reference: null });
    const o = lireIfcStructure(x.contenu).objets[0]!;
    expect(bim).toMatchObject({ classe: "IfcStair", origine: "escalier" });
    expect(o).toMatchObject({ classe: "IfcStair", globalId: bim.globalId });
    expect(lireIfcStructure(x.contenu).objets.filter((v) => v.classe === "IfcStairFlight")).toHaveLength(0);
    expect(o.triangles.length).toBeGreaterThan(0);
  });
});

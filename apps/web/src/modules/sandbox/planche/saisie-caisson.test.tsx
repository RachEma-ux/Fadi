import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BarreCaisson, saisieCaissonVide, type SaisieCaisson } from "./barre-caisson";
import { lireSaisieCaisson } from "./saisie-caisson";
import { lireEntreeBois } from "./bibliotheque-client";

const m = { id:"contreplaque", version:4, nom:"Panneau A", source:"Catalogue A", genre:"matiere-panneau", reference:"P-A", dimensions:{ epaisseur:0.019 } } as const;
const s: SaisieCaisson = { ...saisieCaissonVide(), largeur:"1 m", hauteur:"80 cm", profondeur:"600 mm", epaisseur:"19 mm", fond:"rapporte", fondEpaisseur:"6 mm",
  colonnes:"2", rangees:"25; 75", modeRangees:"pourcentages", matiere:"panneau-peint", matiereSourcee:"contreplaque@4" };

describe("barre native Caisson", () => {
  it("conserve la provenance exacte et ne remplace jamais une référence non chargée", () => {
    expect(lireEntreeBois(m)).toEqual(m);
    expect(lireEntreeBois({ ...m, dimensions:{ epaisseur:NaN } })).toBeNull();
    expect(lireEntreeBois({ ...m, dimensions:{ epaisseur:0.019, prix:1 } })).toBeNull();
    expect(lireSaisieCaisson(s, null, false, ",")).toBeNull();
    expect(lireSaisieCaisson({ ...s, matiereSourcee:"contreplaque@3" }, [m], false, ",")).toBeNull();
    expect(lireSaisieCaisson(s, [m], false, ",")).toMatchObject({
      cotes:{ largeur:1, hauteur:0.8, profondeur:0.6, epaisseur:0.019, rangees:{ mode:"pourcentages", valeurs:[25,75] } },
      matiere:{ id:"panneau-peint", catalogueId:"contreplaque", version:4, reference:"P-A", source:"Catalogue A" },
    });
  });
  it("expose les contrôles dans la barre d’outil, pas en fenêtre flottante", () => {
    const construire = (id: "caisson" | "boite-en-caisson", lecture = false) => renderToStaticMarkup(<BarreCaisson
      outilId={id} saisie={s} catalogue={[m]} matieres={[]} lecture={lecture} valide onSaisie={()=>{}} onConfirmer={()=>{}} />);
    const c = construire("caisson");
    expect(c).toContain('role="toolbar"');
    expect(c).toContain('data-planche-caisson-champ="largeur"');
    expect(c).toContain('value="contreplaque@4"');
    const b = construire("boite-en-caisson",true);
    expect(b).not.toContain('data-planche-caisson-champ="largeur"');
    expect(b).toMatch(/<button[^>]+disabled[^>]+data-planche-caisson-confirmer/);
  });
});

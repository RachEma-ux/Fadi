/** Modifier une tôle pliée posée (O62) : face de base, plis, paramètres de pliage ; le développé est recalculé. */
import { developpeTole, type Occurrence } from "@parcours/atelier-model";
import { cataloguesPour, DEG, ecrireNombre, enMm, fmt, L, nombreChamp, PT, texteChamp, type Brouillon, type Ligne, type Modification } from "./modele";
import { avertirLies, champsPosition, donnee, position3, resumePosition, texteNomme } from "./structure";

/** Bords de la face de base, dans le sens de sa longueur puis de sa largeur (la tôle peut être tournée sur le plan). */
export const BORDS_TOLE = [["x1", "Droite (fin de la longueur)"], ["x0", "Gauche (début de la longueur)"], ["y1", "Haut (fin de la largeur)"], ["y0", "Bas (début de la largeur)"]] as const;
const AUCUN = "", FACTEUR_K = "k";
const degres = (t: string) => `${t || "?"}°`;

const tole: Modification<Occurrence<"tole">> = {
  commande: "tole.modifier", attribut: "data-modifier-tole",
  lire: ({ params: p }) => ({
    nom: p.nom ?? "", repere: p.repere ?? "", materiau: p.materiau ?? "", "face.longueur": enMm(p.longueur), "face.largeur": enMm(p.largeur), "face.epaisseur": enMm(p.epaisseur), "face.rayon": enMm(p.rayonInterieur),
    plis: p.plis.map((x, i) => ({ _id: String(i), bord: x.bord, angle: ecrireNombre(x.angle.value), longueur: enMm(x.longueur), rayon: enMm(x.rayon) })),
    "pliage.origine": !p.pliage ? AUCUN : "catalogueId" in p.pliage ? p.pliage.catalogueId : FACTEUR_K,
    "pliage.k": p.pliage && "facteurK" in p.pliage ? ecrireNombre(p.pliage.facteurK) : "", "pliage.source": p.pliage && "facteurK" in p.pliage ? p.pliage.source : "",
    ...position3(p), angle: ecrireNombre(p.angle.value),
  }),
  sections: (b: Brouillon, _o, etat) => {
    const plis = b["plis"] as readonly Ligne[], origine = String(b["pliage.origine"]);
    const tables = cataloguesPour(etat, "sheetmetal", origine), table = tables.find((t) => t.id === origine);
    const v = (k: string) => String(b[`face.${k}`]) || "?";
    return [
      { id: "nom", titre: "Nom et matériau", icone: "studio-text", resume: [texteNomme(b, "nom"), donnee(String(b["materiau"]).trim(), "matériau non évalué")], champs: [texteChamp("nom", "Nom"), texteChamp("repere", "Repère", 40), texteChamp("materiau", "Matériau", 60, "Écrit comme dans la table de pliage.")] },
      { id: "face", titre: "Face de base", icone: "studio-rectangle", resume: [`${v("longueur")} × ${v("largeur")} mm`, `épaisseur ${v("epaisseur")} mm`, `rayon ${v("rayon")} mm`], champs: [nombreChamp("face.longueur", "Longueur", "mm"), nombreChamp("face.largeur", "Largeur", "mm"), nombreChamp("face.epaisseur", "Épaisseur", "mm"), nombreChamp("face.rayon", "Rayon intérieur", "mm")] },
      { id: "plis", titre: "Plis", icone: "studio-angular-dimension", resume: plis.length === 0 ? ["aucun"] : [plis.length === 1 ? "1 pli" : `${plis.length} plis`, ...plis.map((x) => degres(x["angle"] ?? ""))], champs: [{
        cle: "plis", libelle: "Plis", genre: "liste", ligne: "Pli", min: 0, max: 4, ajouter: "Ajouter un pli",
        colonnes: [{ cle: "bord", libelle: "Bord", genre: "choix", options: BORDS_TOLE.map(([valeur, libelle]) => ({ valeur, libelle })) }, nombreChamp("angle", "Angle", "°"), nombreChamp("longueur", "Aile", "mm"), nombreChamp("rayon", "Rayon", "mm")],
        nouvelle: (lignes) => ({ bord: BORDS_TOLE.map(([x]) => x as string).find((x) => !lignes.some((l) => l["bord"] === x)) ?? "x1", angle: "", longueur: "", rayon: "" }),
      }] },
      { id: "pliage", titre: "Paramètres de pliage", icone: "studio-catalog", resume: origine === AUCUN ? ["aucun : développé non évalué"] : table ? ["table", { donnee: table.nom }] : [`facteur K ${String(b["pliage.k"]) || "?"}`, donnee(String(b["pliage.source"]).trim(), "source à déclarer")], champs: [
        { cle: "pliage.origine", libelle: "Origine", genre: "choix", options: [{ valeur: AUCUN, libelle: "Aucun" }, { valeur: FACTEUR_K, libelle: "Facteur K déclaré" }, ...tables.map((t) => ({ valeur: t.id, libelle: t.nom, donnee: true }))] },
        ...(origine === FACTEUR_K ? [nombreChamp("pliage.k", "Facteur K"), texteChamp("pliage.source", "Source du facteur", 120)] : []),
      ] },
      { id: "position", titre: "Position", icone: "studio-polyline", resume: [resumePosition(b)], champs: [...champsPosition(), nombreChamp("angle", "Orientation", "°")] },
    ];
  },
  ecrire: (e, { params: p }) => {
    const mm = (cle: string, original: number) => L(e.nombre(cle, { original, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0);
    for (const k of ["nom", "repere", "materiau"] as const) e.groupe(k, [k], () => e.texte(k));
    for (const k of ["longueur", "largeur"] as const) e.groupe(k, [`face.${k}`], () => mm(`face.${k}`, p[k].value));
    e.groupe("epaisseur", ["face.epaisseur"], () => mm("face.epaisseur", p.epaisseur.value));
    e.groupe("rayonInterieur", ["face.rayon"], () => mm("face.rayon", p.rayonInterieur.value));
    if (e.change("face.longueur", "face.largeur", "face.epaisseur")) {
      const v = (k: "longueur" | "largeur" | "epaisseur") => (e.params[k] as { value: number } | undefined)?.value ?? p[k].value;
      if (v("epaisseur") >= Math.min(v("longueur"), v("largeur")) / 2) e.refuser("face.epaisseur", "Trop épaisse pour cette face de base.");
    }
    e.groupe("plis", ["plis"], () => {
      const pris = new Set<string>();
      return e.liste("plis").map((l) => {
        const cle = `plis.${l["_id"]}`, bord = l["bord"] ?? "";
        if (pris.has(bord)) e.refuser(`${cle}.bord`, "Ce bord porte déjà un pli.");
        pris.add(bord);
        const angle = e.cellule("plis", l, "angle", { original: (i) => p.plis[i]?.angle.value, exige: true, min: -180, max: 180 });
        if (angle === 0) e.refuser(`${cle}.angle`, "Un pli a un angle différent de zéro.");
        const mmPli = (col: "longueur" | "rayon", exige: boolean) => e.cellule("plis", l, col, { original: (i) => p.plis[i]?.[col]?.value, echelle: 1000, longueur: true, exige, positif: true });
        const rayon = mmPli("rayon", false);
        return { bord, angle: DEG(angle ?? 0), longueur: L(mmPli("longueur", true) ?? 0), ...(rayon === null ? {} : { rayon: L(rayon) }) };
      });
    });
    e.groupe("pliage", ["pliage"], () => {
      const origine = e.brut("pliage.origine");
      if (origine === AUCUN) return null;
      if (origine !== FACTEUR_K) return { catalogueId: origine };
      if (!e.brut("pliage.k").trim()) e.refuser("pliage.k", "Saisissez le facteur, ou choisissez « Aucun ».");
      return { facteurK: e.nombre("pliage.k", { original: p.pliage && "facteurK" in p.pliage ? p.pliage.facteurK : null, min: 0, max: 1 }), source: e.texte("pliage.source", "Un facteur K déclaré porte sa source.") };
    });
    const n = (cle: string, original: number) => e.nombre(cle, { original, longueur: cle !== "angle", exige: true }) ?? 0;
    e.groupe("position", ["pos.x", "pos.y"], () => PT(n("pos.x", p.position.x), n("pos.y", p.position.y)));
    e.groupe("z", ["pos.z"], () => n("pos.z", p.z));
    e.groupe("angle", ["angle"], () => DEG(n("angle", p.angle.value)));
  },
  avertissements: (change, o, etat) => [
    ...(change("face", "plis", "pliage", "materiau") ? [{ titre: "La fabrication change", texte: "Le développé et la table de pliage de cette tôle sont recalculés. Une feuille déjà éditée n'est plus à jour.", liens: [] }] : []),
    ...(change("face", "plis", "pos", "angle") ? avertirLies(etat, o.id, true) : []),
  ],
  resultats: (o, etat) => {
    const d = developpeTole(etat, o);
    return [{ libelle: "Développé", valeur: d.nonEvalues.length ? "non évalué (paramètres de pliage absents)" : `${fmt(d.encombrement.longueur * 1000, 1)} × ${fmt(d.encombrement.largeur * 1000, 1)} mm · ${fmt(d.aire, 4)} m²`, selon: ["face", "plis", "pliage"], attribut: "data-tole-developpe" }];
  },
};
export const MODIFICATIONS_TOLERIE = { tole };

/** F11.4 : classement explicite et réversible, à partir de chemins d'objets natifs. */
import { type Contexte, type Id, type Modele, type Matrice4, IDENTITE, composer, modifierAnnotations } from "./geometrie-libre.js";
import { quantitesGeometrieClassee, type PorteeMetre } from "./metres.js";
import { metresParois } from "./metres-parois.js";
import { cleFaceMetre, cleOccurrenceMetre, csvNomenclature } from "./metres-nomenclatures.js";
import { longueurAxe, geometrieMurIntacte } from "./murs.js";
import { mesurerLocal } from "./locaux.js";
import { surfaceDalle, dalleIntacte } from "./dalles.js";
import { surfaceRampante, toitureIntacte } from "./toitures.js";
import { entitesCachees } from "./variantes.js";
import { METRE_CLASSE_VIDE, estConfigurationMetreClasse, type ConfigurationMetreClasse, type CategorieMetreClasse,
  type GenreMetreClasse, type UniteMetreClasse, type RegleMetreClasse } from "./metre-classe-configuration.js";

export type CibleMetreClasse = { readonly occurrence: string } | { readonly face: string };
export interface ObjetMetreClasse {
  readonly cle: string; readonly nom: string; readonly genre: GenreMetreClasse; readonly chemin: readonly Id[];
  readonly balise: Id | null; readonly matieres: readonly Id[]; readonly cible: CibleMetreClasse;
  /** Une baie sans objet graphique peut désigner son hôte, pas le recolorer. */
  readonly couleurPossible?: false;
  readonly quantite: (unite: UniteMetreClasse) => number | null;
}
export interface AttributionMetreClasse {
  readonly objet: ObjetMetreClasse; readonly categorie: CategorieMetreClasse | null;
  readonly source: "manuelle" | "regle" | "aucune"; readonly regles: readonly RegleMetreClasse[];
  readonly quantite: number | null;
}
export interface LigneMetreClasse {
  readonly categorie: CategorieMetreClasse; readonly objets: readonly AttributionMetreClasse[];
  readonly quantite: number | null; readonly nonMesurables: number;
}
export interface SousTotalMetreClasse {
  readonly lot: string; readonly unite: UniteMetreClasse;
  readonly quantite: number | null; readonly nonMesurables: number;
}
export interface TableauMetreClasse {
  readonly lignes: readonly LigneMetreClasse[]; readonly sousTotaux: readonly SousTotalMetreClasse[];
  readonly nonClasses: readonly AttributionMetreClasse[]; readonly tronque: boolean;
}
export const METRE_CLASSE_LIMITE_OBJETS = 10000;
export const configMetreClasse = (m: Modele): ConfigurationMetreClasse => m.annotations?.metreClasse ?? METRE_CLASSE_VIDE;
export const enregistrerMetreClasse = (m: Modele, c: ConfigurationMetreClasse) => {
  if (!estConfigurationMetreClasse(c)) return null;
  return modifierAnnotations(m, a => {
    if (c.categories.length || c.regles.length || c.affectations.length) a.metreClasse = c;
    else delete a.metreClasse;
  });
};
const cle = (genre: string, id: Id, chemin: readonly Id[]) => JSON.stringify([genre, chemin, id]);
const nomNormal = (s: string) => s.trim().normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const mesure = (x: number | null | undefined): number | null => typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null;
const precede = (a: readonly Id[], b: readonly Id[]): boolean => a.every((x, i) => b[i] === x);
const compare = new Intl.Collator("fr", { numeric: true }).compare;
export interface OptionsMetreClasse {
  readonly portee: PorteeMetre;
  readonly visible?: { readonly faces: ReadonlySet<string>; readonly occurrences: ReadonlySet<string> };
}

/** L'inventaire sépare les objets natifs, ignore les quantités IFC et ne recompte pas les pièces de leur maillage. */
export function inventaireMetreClasse(m: Modele, opt: OptionsMetreClasse) {
  const a = m.annotations;
  const murs = new Map(Object.values(a?.murs ?? {}).map(w => [w.occurrence,w]));
  const dalles=new Map(Object.values(a?.dalles ?? {}).map(x=>[x.occurrence,x]));
  const toitures=new Map(Object.values(a?.toitures ?? {}).map(x=>[x.occurrence,x]));
  const genres = new Map<Id,GenreMetreClasse>();
  for (const w of murs.values()) genres.set(w.occurrence,"mur");
  for (const [genre, table] of [["dalle",a?.dalles],["toiture",a?.toitures],["escalier",a?.escaliers],["escalier",a?.escaliersV2]] as const)
    for (const x of Object.values(table ?? {})) genres.set(x.occurrence,genre);
  const objets: ObjetMetreClasse[] = [];
  let traverse = 0, tronque = false;
  const selection = opt.portee.portee === "selection" ? opt.portee : null;
  const parent = selection?.chemin ?? [];
  const choisis = new Set(selection?.ids ?? []);
  const caches = opt.visible ? entitesCachees(m) : new Set<Id>();
  let parois: Map<Id, ReturnType<typeof metresParois>["parois"][number]> | undefined;
  const paroi = (id: Id) => (parois ??= new Map(metresParois(m).parois.map(p => [p.id,p]))).get(id);
  const limite = () => {
    if (++traverse <= 50000 && objets.length < METRE_CLASSE_LIMITE_OBJETS) return false;
    tronque = true;
    return true;
  };
  const baliseVisible = (id: Id | undefined) => !id || a?.balises[id]?.visible !== false;
  const porte = (id: Id, ch: readonly Id[]) => !selection || (precede(parent,ch) &&
    choisis.has(ch.length > parent.length ? ch[parent.length]! : id));
  const collecter = (c: Contexte, W: Matrice4, ch: readonly Id[], b: Id | null, materiau: Id | null) => {
    if (ch.length > 32) { tronque = true; return; }
    if (selection && !precede(ch,parent) && !precede(parent,ch)) return;
    for (const o of Object.values(c.occurrences)) {
      if (limite()) return;
      if (o.ifc || (opt.visible && (o.masquee || !baliseVisible(o.balise) || (!ch.length && caches.has(o.id))))) continue;
      const d = m.definitions[o.definition]; if (!d) continue;
      const path = [...ch,o.id], def = d.contenu, M = composer(W,o.transformation);
      const natif = !ch.length ? genres.get(o.id) : undefined, mur = !ch.length ? murs.get(o.id) : undefined;
      const dalle = !ch.length ? dalles.get(o.id) : undefined, toit = !ch.length ? toitures.get(o.id) : undefined;
      const balise = o.balise ?? b, herite = o.materiau ?? materiau, occurrence = cleOccurrenceMetre(path);
      const faces = Object.values(def.faces);
      const aGeometrie = faces.length > 0 || Object.keys(def.aretes).length > 0;
      if (porte(o.id,ch) && (natif || aGeometrie || !Object.keys(def.occurrences).length) && (!opt.visible || opt.visible.occurrences.has(occurrence))) {
        const matieres = [...new Set([...(herite ? [herite] : []), ...faces.flatMap(f => [f.materiauRecto,f.materiauVerso].filter((x): x is Id => !!x))])];
        let Q: ReturnType<typeof quantitesGeometrieClassee> | undefined;
        objets.push({ cle:cle("occurrence",o.id,path), nom:o.nom ?? d.nom, genre:natif ?? "objet", chemin:path, balise, matieres,
          cible:{ occurrence }, quantite:u => {
            if (u === "u") return 1;
            if (mur) {
              if (u === "m") return geometrieMurIntacte(m,mur) ? mesure(longueurAxe(mur)) : null;
              if (u === "m²") return mesure(paroi(mur.id)?.net);
            }
            if (dalle && u === "m²") return dalleIntacte(m,dalle) ? mesure(surfaceDalle(dalle)) : null;
            if (toit && u === "m²") return toitureIntacte(m,toit) ? mesure(surfaceRampante(toit)) : null;
            Q ??= quantitesGeometrieClassee(m,def,M,!!natif);
            return mesure(u === "m" ? (natif ? null : Q.longueur) : u === "m²" ? Q.surface : Q.volume);
          },
        });
        if (mur) for (const baie of mur.baies ?? []) {
          if (limite()) return;
          const menuiserie = baie.menuiserie ? a?.menuiseriesGenerees?.[baie.menuiserie] : undefined;
          const menuiserieVisible = menuiserie && m.racine.occurrences[menuiserie.occurrence];
          const trace = menuiserieVisible ? cleOccurrenceMetre([menuiserieVisible.id]) : occurrence;
          if (opt.visible && !opt.visible.occurrences.has(trace)) continue;
          objets.push({ cle:cle("baie",baie.id,path), nom:baie.repere?.trim() || baie.genre,
            genre:"baie", chemin:path, balise:menuiserieVisible?.balise ?? balise,
            matieres:menuiserieVisible?.materiau ? [menuiserieVisible.materiau] : [], cible:{ occurrence:trace }, ...(!menuiserieVisible ? { couleurPossible:false as const } : {}),
            quantite:u => u === "u" ? 1 : u === "m²" ? mesure(paroi(mur.id)?.baies.find(x=>x.id===baie.id)?.surface) : null });
        }
      }
      if (!natif) collecter(def,M,path,balise,herite);
    }
  };
  collecter(m.racine,IDENTITE,[],null,null);
  // Une menuiserie issue d'une baie n'est pas comptée comme une seconde occurrence physique.
  const menu = new Set(Object.values(a?.menuiseriesGenerees ?? {}).map(x=>x.occurrence));
  const inventaire = objets.filter(x=>x.genre !== "objet" || x.chemin.length !== 1 || !menu.has(x.chemin[0]!));
  for (const local of Object.values(a?.locaux ?? {})) {
    if (limite()) break;
    const f = m.racine.faces[local.face];
    const face = cleFaceMetre(local.face,[]);
    if (!f || !porte(local.face,[]) || (opt.visible && !opt.visible.faces.has(face))) continue;
    let localMesure: ReturnType<typeof mesurerLocal> | undefined;
    inventaire.push({cle:cle("local",local.id,[]),nom:local.nom,genre:"local",chemin:[],balise:f.balise ?? null,
      matieres:f.materiauRecto ? [f.materiauRecto] : [], cible:{face}, quantite:u=>{
        if (u==="u") return 1;
        const r = localMesure ??= mesurerLocal(m,local);
        return mesure(u==="m" ? r.perimetre : u==="m²" ? r.surface : r.volume);
      }});
  }
  return { objets:inventaire, tronque };
}

const correspond = (r: RegleMetreClasse, valeur: string, o: ObjetMetreClasse, nom: string): boolean =>
  r.champ === "genre" ? o.genre === valeur : r.champ === "balise" ? o.balise === valeur :
    r.champ === "matiere" ? o.matieres.includes(valeur) : !!valeur && nom.includes(valeur);
export function tableauMetreClasse(m: Modele, opt: OptionsMetreClasse): TableauMetreClasse {
  const c = configMetreClasse(m), inv = inventaireMetreClasse(m,opt);
  const categories = new Map(c.categories.map(x=>[x.id,x]));
  const manuelles = new Map(c.affectations.map(a=>[a.objet,a.categorie]));
  const reglesCompilees = c.regles.map(r => [r,r.champ === "nom" ? nomNormal(r.valeur) : r.valeur] as const);
  const groupes = new Map<string,AttributionMetreClasse[]>();
  const nonClasses: AttributionMetreClasse[] = [];
  for (const objet of inv.objets) {
    const nom = nomNormal(objet.nom);
    const regles = reglesCompilees.filter(([r,v])=>correspond(r,v,objet,nom)).map(([r])=>r);
    const a = manuelles.get(objet.cle);
    const categorie = categories.get(a ?? regles[0]?.categorie ?? "") ?? null;
    const attribution:AttributionMetreClasse = { objet,categorie,source:categorie ? (a ? "manuelle" : "regle") : "aucune",regles,
      quantite:categorie ? objet.quantite(categorie.unite) : null };
    if (!categorie) nonClasses.push(attribution);
    else {
      const g = groupes.get(categorie.id);
      if (g) g.push(attribution); else groupes.set(categorie.id,[attribution]);
    }
  }
  const lignes: LigneMetreClasse[] = [];
  const totaux = new Map<string,SousTotalMetreClasse>();
  for (const categorie of [...c.categories].sort((x,y)=>compare(x.lot,y.lot)||compare(x.code,y.code))) {
    const objets = groupes.get(categorie.id);
    if (!objets?.length) continue;
    let quantite:number|null = null, nonMesurables = 0;
    for (const o of objets) if (o.quantite === null) nonMesurables++; else quantite = (quantite ?? 0)+o.quantite;
    lignes.push({categorie,objets,quantite,nonMesurables});
    const k=JSON.stringify([categorie.lot,categorie.unite]), t=totaux.get(k);
    totaux.set(k,{lot:categorie.lot,unite:categorie.unite,
      quantite: t?.quantite == null && quantite === null ? null : (t?.quantite ?? 0)+(quantite ?? 0),
      nonMesurables:(t?.nonMesurables ?? 0)+nonMesurables});
  }
  return { lignes, sousTotaux:[...totaux.values()], nonClasses, tronque:inv.tronque };
}
export const formatQuantiteMetreClasse = new Intl.NumberFormat("fr-FR",{ useGrouping:false, maximumFractionDigits:6 });
export function csvMetreClasse(t: TableauMetreClasse): string | null {
  if (t.tronque) return null;
  const q = (x:number|null) => x === null ? "" : formatQuantiteMetreClasse.format(x);
  return csvNomenclature(["Type","Lot","Code d'ouvrage","Libellé","Unité","Quantité","Non mesurables","Objets"],[
    ...t.lignes.map(l=>["Catégorie",l.categorie.lot,l.categorie.code,l.categorie.libelle,l.categorie.unite,q(l.quantite),l.nonMesurables,l.objets.map(o=>o.objet.nom).join(" | ")]),
    ...t.sousTotaux.map(s=>["Sous-total",s.lot,"","",s.unite,q(s.quantite),s.nonMesurables,""]),
    ...t.nonClasses.map(o=>["Non classé","","",o.objet.nom,"","","",""]),
  ]);
}

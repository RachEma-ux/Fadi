import { calculerSeuils, couleursPalette, formatNombre, type StyleCouche, classer, legende, COULEUR_ABSENTE, type ValeurIndicateur, couleurCategorie, diagrammeZone, lireDroits, validerComposition, validerGeoJSON, verifierUsage, type Composition } from "@parcours/geodata-model";
import { api, ErreurGeoData, type IndicateurRecu, type ValeurRecue, type CoucheRecue, type ZoneRecue } from "../client";
import type { Categorie } from "../composition-ops";
import { decimalesSeuils } from "../classement-ops";
import { langueNombres } from "../nombres-affiches";

export const REFUS = "Lecture refusée pour cette zone ou une de ses couches.";
export const ABSENTE = "Référence absente ou version indisponible.";
export const ECHEC = "Impossible de vérifier les sources du diagramme.";
type Lecture = Pick<typeof api, "zones" | "couche" | "categories" | "codesFiltres"> & Partial<Pick<typeof api,"valeurs">>;

export function valeursDiagramme(lignes:ValeurRecue[]):ValeurIndicateur[]{
  return lignes.map(v=>{
    if(v.valeur!==null&&Number.isFinite(v.valeur))return {valeur:v.valeur,motifAbsence:null};
    if(!v.motifAbsence)throw new Error(ABSENTE);
    return {valeur:null,motifAbsence:v.motifAbsence};
  });
}

/** Même classification sur toutes les valeurs autorisées dans les deux entrées GDE. */
export function styleIndicateurDiagramme(indicateurId: string, lignes: ValeurRecue[]): StyleCouche | null {
  const valeurs = valeursDiagramme(lignes);
  if (!valeurs.some(v => v.valeur !== null)) return null;
  const seuils = calculerSeuils(valeurs, "quantiles", 5);
  const couleurs = couleursPalette("jaune-rouge", seuils.length + 1);
  return { mode: "thematique", indicateurId, methode: "quantiles", seuils, couleurs };
}

/** La composition éditable conserve aussi les références masquées. Seules les
 * références visibles, relues et autorisées peuvent alimenter le dessin. */
export async function lireDiagramme(zone: Pick<ZoneRecue, "id" | "revision">, composition: Composition, lire: Lecture = api) {
  try {
    const validation = validerComposition(composition);
    if (!validation.ok) return { erreur: ABSENTE } as const;
    const actuelle = (await lire.zones()).zones.find(z => z.id === zone.id && z.revision === zone.revision && z.nature === "zone");
    if (!actuelle?.geometrie) return { erreur: ABSENTE } as const;
    const plan = diagrammeZone(actuelle);
    const geo = validerGeoJSON({ type: "Feature", properties: {}, geometry: actuelle.geometrie });
    if (!plan || !geo.ok || !geo.rapport.emprise) return { erreur: "Plan indisponible pour cette géométrie." } as const;
    const couches = new Map<string, CoucheRecue>();
    const categories = new Map<string, readonly Categorie[]>();
    const couleurs = new Map<string, Map<string, string>>();
    const filtres = new Map<string, string[]>();
    const colorations=new Map<string,{indicateur:IndicateurRecu;entrees:ReturnType<typeof legende>}>();
    const couleursIndicateur=new Map<string,Map<string,string>>();
    const rasters = new Set<string>();
    for (const k of validation.composition.couches) {
      if (!k.visible) continue;
      const c = await lire.couche(k.coucheId);
      if (c?.id !== k.coucheId || c.version?.id !== k.versionId || c.version.etat !== "publiee") return { erreur: ABSENTE } as const;
      const droits = lireDroits(c.version.droits);
      if (!verifierUsage(droits, "consultation").ok || !verifierUsage(droits, "tuiles").ok) return { erreur: REFUS } as const;
      if (!c.version.attribution?.trim() || !c.version.licence?.trim() || !c.version.source?.titre?.trim()) {
        return { erreur: "Provenance ou licence manquante." } as const;
      }
      if ((k.style.mode === "raster") !== !!c.raster) return { erreur: ABSENTE } as const;
      if (c.raster) rasters.add(c.id);
      if (k.filtre) filtres.set(c.id, (await lire.codesFiltres(c.id, k.filtre)).codes);
      const codes=filtres.get(c.id);
      const admis=codes&&new Set(codes);
      const style=k.style;
      if(style.mode==="thematique"){
        const indicateur=c.indicateurs?.find(i=>i.id===style.indicateurId);
        if(!indicateur||!lire.valeurs)return {erreur:ABSENTE} as const;
        const lignes=(await lire.valeurs(indicateur.id)).valeurs;
        const valeurs=valeursDiagramme(lignes);
        const parCode=new Map<string,string>();
        lignes.forEach((v,i)=>{
          const rang=classer(valeurs[i]!,style.seuils);
          parCode.set(v.code,rang==="absente"?COULEUR_ABSENTE:style.couleurs[rang]!);
        });
        couleursIndicateur.set(c.id,parCode);
        const visibles=valeurs.filter((_,i)=>!admis||admis.has(lignes[i]!.code));
        const decimales=decimalesSeuils(style.seuils,[]);
        colorations.set(c.id,{indicateur,entrees:legende(visibles,style.seuils,style.couleurs,
          n=>formatNombre(n,decimales,langueNombres())+(indicateur.unite?" "+indicateur.unite:""))});
      }
      if (k.style.mode === "categories") {
        const valeurs = (await lire.categories(c.id)).categories;
        categories.set(c.id, valeurs.filter(v=>!admis||admis.has(v.code)));
        couleurs.set(c.id, new Map(valeurs.map(v => [v.code, couleurCategorie(v.rang)])));
      }
      couches.set(c.id, c);
    }
    return { zone: actuelle, plan, emprise: geo.rapport.emprise, couches, categories, couleurs, filtres, rasters, colorations, couleursIndicateur } as const;
  } catch (e) {
    if (e instanceof ErreurGeoData) {
      if (e.statut === 401 || e.statut === 403) return { erreur: REFUS } as const;
      if (e.statut === 404 || e.statut === 410) return { erreur: ABSENTE } as const;
    }
    return { erreur: ECHEC } as const;
  }
}
export type LectureDiagramme = Awaited<ReturnType<typeof lireDiagramme>>;
export type DiagrammeLu = Extract<LectureDiagramme, { plan: unknown }>;

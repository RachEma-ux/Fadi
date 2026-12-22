/** Contrats numériques purs; ni moteur graphique ni accès fournisseur. */
import { celluleGrille, contientPointGrille, empriseGrille } from "./grille-reguliere.js";

export interface ReferenceResultat { datasetId: string; versionId: string; artifactId: string; rightsDecisionIds: readonly string[] }
export interface ResultatAnalytique { id: string; revision: string; unit: string; nature: 'observed'|'official'|'estimated'|'modelled'|'scenario'|'derived'; value: number|null; inputs: readonly ReferenceResultat[]; methodologyRef: string; qualityReportId: string }
const NATURES: readonly ResultatAnalytique["nature"][] = ["observed", "official", "estimated", "modelled", "scenario", "derived"];
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const renseigne = (v: unknown): v is string => typeof v === "string" && !!v.trim();
/** Preuve de forme seulement : chaque droit référencé est à vérifier auprès du serveur lors de l'usage. */
export function verifierPreuveAnalytique(r: unknown): r is ResultatAnalytique {
  if (!estObjet(r) || ![r.id, r.revision, r.unit, r.methodologyRef, r.qualityReportId].every(renseigne) ||
      !NATURES.some(n => n === r.nature) ||
      (r.value !== null && (typeof r.value !== "number" || !Number.isFinite(r.value))) ||
      !Array.isArray(r.inputs) || !r.inputs.length) return false;
  for (const x of r.inputs) {
    if (!estObjet(x) || ![x.datasetId, x.versionId, x.artifactId].every(renseigne) ||
        !Array.isArray(x.rightsDecisionIds) || !x.rightsDecisionIds.length) return false;
    for (const id of x.rightsDecisionIds) if (!renseigne(id)) return false;
  }
  return true;
}
export interface ChampRegulier { width: number; height: number; x0: number; y0: number; dx: number; dy: number; values: readonly (number|null)[]; mask?: readonly boolean[] }
/** Interpolation bilinéaire stricte : aucune extrapolation, aucune substitution de NoData par zéro. */
export function echantillonnerChamp(g: ChampRegulier, x: number, y: number): number|null {
  if (![g.x0,g.y0,g.dx,g.dy,x,y].every(Number.isFinite) || g.dx <= 0 || g.dy <= 0 || !Number.isSafeInteger(g.width) || !Number.isSafeInteger(g.height) || g.width < 2 || g.height < 2 || !Number.isSafeInteger(g.width*g.height) || g.values.length !== g.width*g.height || (g.mask && g.mask.length !== g.values.length)) return null;
  const emprise = empriseGrille(g);
  if (!emprise || !contientPointGrille(emprise, x, y)) return null;
  const horizontal = celluleGrille(x, emprise.x0, g.dx, g.width - 1, emprise.xmax);
  const vertical = celluleGrille(y, emprise.y0, g.dy, g.height - 1, emprise.ymax);
  let total = 0;
  for (const dy of [0, 1] as const) {
    if (!vertical.support[dy]) continue;
    for (const dx of [0, 1] as const) {
      if (!horizontal.support[dx]) continue;
      const ix = (vertical.indice + dy) * g.width + horizontal.indice + dx;
      const z = g.values[ix];
      if (z === null || z === undefined || !Number.isFinite(z) || (g.mask && g.mask[ix] !== true)) return null;
      // Le produit peut s’arrondir à zéro. Le voisin contribue dès que les deux supports sont présents.
      const poids = horizontal.poids[dx] * vertical.poids[dy];
      total += z * poids;
    }
  }
  return Number.isFinite(total)?total:null;
}
export interface ChampVectoriel { u: ChampRegulier; v: ChampRegulier; frame: 'east_north'; unit: 'm/s' }
export function echantillonnerVecteur(g: ChampVectoriel,x:number,y:number): {u:number;v:number;speed:number}|null {
  const a=g.u,b=g.v;
  if(g.frame!=='east_north'||g.unit!=='m/s'||a.width!==b.width||a.height!==b.height||a.x0!==b.x0||a.y0!==b.y0||a.dx!==b.dx||a.dy!==b.dy)return null;
  const u=echantillonnerChamp(a,x,y),v=echantillonnerChamp(b,x,y);if(u===null||v===null)return null;
  const speed=Math.hypot(u,v);return Number.isFinite(speed)?{u,v,speed}:null;
}

/** G16. Toute restitution garde la mention, y compris en cas de blocage partiel. */
export interface BlocageEnvironnement {
  etat: "blocage qualifié";
  valeur: null;
  motif: string;
}

export interface BilanEnvironnement {
  mention: "non réglementaire";
  longitude: number;
  latitude: number;
  bruit: BlocageEnvironnement;
  risques: BlocageEnvironnement;
  couvertureVegetale: BlocageEnvironnement;
  occupationSol: BlocageEnvironnement | {
    etat: "classe dominante";
    valeur: { code: number; libelle: string };
    source: {
      version: string; empreinte: string; periode: string; licence: string; attribution: string;
      precision: string; pasDegres: readonly [number, number];
    };
  };
}

/** Étalon LAeq en dB(A) sur des périodes disjointes consécutives au même récepteur.
 * Durée totale exigée pour éviter de combler implicitement une lacune de mesure. */
export function niveauEquivalent(
  periodes: readonly { secondes: number; dBA: number | null }[], dureeSecondes: number,
): number | null {
  if (!Number.isSafeInteger(dureeSecondes) || dureeSecondes <= 0) return null;
  let total = 0;
  let maximum = -Infinity;
  for (const { secondes, dBA } of periodes) {
    if (!Number.isSafeInteger(secondes) || secondes <= 0 || dBA === null || !Number.isFinite(dBA)) return null;
    total += secondes;
    maximum = Math.max(maximum, dBA);
  }
  if (total !== dureeSecondes) return null;
  const energie = periodes.reduce((s, p) => s + p.secondes * 10 ** ((p.dBA! - maximum) / 10), 0);
  return maximum + 10 * Math.log10(energie / total);
}

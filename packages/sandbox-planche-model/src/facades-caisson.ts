/** F08.5 : cotes locales sur la face d’un caisson. Aucune géométrie, matière ou quincaillerie de repli. */
const EPS = 1e-7;
const positif = (v:number) => Number.isFinite(v) && v > EPS;
const auMoinsZero = (v:number) => Number.isFinite(v) && v >= 0;
export interface IntervalleFacade { readonly debut:number; readonly fin:number }
export interface TrameFacade { readonly largeur:number; readonly hauteur:number; readonly rangs: readonly number[]; readonly colonnes: readonly number[] }
export interface JeuxFacade {
  readonly gauche:number; readonly droite:number; readonly bas:number; readonly haut:number;
  readonly horizontal:number; readonly vertical:number;
}
export interface CadreFacade {
  readonly montant:number;
  readonly traverse:number;
  readonly panneauCentral?: number;
}
export type ReferenceFacade = { readonly id:string; readonly version:number; readonly source:string };

export function referenceFacadeQualifiee(r: ReferenceFacade | null): r is ReferenceFacade {
  return !!r && /^[a-z0-9][a-z0-9._-]{0,63}$/.test(r.id) && Number.isInteger(r.version) && r.version >= 1 && r.version <= 1_000_000
    && r.source.trim().length > 0 && r.source.length <= 500 && !/[\u0000-\u001f\u007f]/.test(r.source);
}

/** Le recouvrement est un débord saisi aux quatre bords externes ; les jeux internes ne changent jamais. */
export type RecouvrementFacade = Pick<JeuxFacade,"gauche"|"droite"|"bas"|"haut">;
export interface RectangleFacade { readonly x:IntervalleFacade; readonly z:IntervalleFacade }
type PieceFacade = RectangleFacade & { readonly genre:"panneau"|"montant"|"traverse"|"remplissage"; readonly epaisseur:number };
export interface FacadeCalculee extends RectangleFacade { readonly rangee:number; readonly colonne:number; readonly pieces:readonly PieceFacade[] }
export type CalculFacade =
  | { readonly ok:true; readonly facades:readonly FacadeCalculee[]; readonly profil:ReferenceFacade }
  | { readonly ok:false; readonly motif:"cotes"|"trame"|"jeux"|"profil"|"cadre"|"source" };

function intervalles(longueur:number, repartition:readonly number[], avant:number, apres:number, pas:number): IntervalleFacade[] | null {
  if (!repartition.length || repartition.length > 20 || !repartition.every(positif)) return null;
  const poids = repartition.reduce((a,b)=>a+b,0);
  const utile = longueur - avant - apres - (repartition.length-1)*pas;
  if (!positif(utile) || !Number.isFinite(poids)) return null;
  let t = avant;
  return repartition.map((p,i)=>{
    const debut = t;
    const fin = i === repartition.length-1 ? longueur-apres : t+utile*p/poids;
    t = fin+pas;
    return { debut,fin };
  });
}

export function calculerFacades(
  trame:TrameFacade, jeux:JeuxFacade, recouvrement:RecouvrementFacade, profil:ReferenceFacade | null,
  epaisseur:number, cadre?: CadreFacade,
): CalculFacade {
  if (![trame.largeur,trame.hauteur,epaisseur].every(positif)) return { ok:false, motif:"cotes" };
  if (!referenceFacadeQualifiee(profil)) return { ok:false, motif:"source" };
  if (!Object.values(jeux).every(auMoinsZero) || !Object.values(recouvrement).every(auMoinsZero)) return { ok:false, motif:"jeux" };
  const xs = intervalles(trame.largeur,trame.colonnes,jeux.gauche-recouvrement.gauche,jeux.droite-recouvrement.droite,jeux.horizontal);
  const zs = intervalles(trame.hauteur,trame.rangs,jeux.bas-recouvrement.bas,jeux.haut-recouvrement.haut,jeux.vertical);
  if (!xs || !zs || [...xs,...zs].some(i=>!positif(i.fin-i.debut))) return { ok:false,motif:"trame" };
  if (cadre && (![cadre.montant,cadre.traverse].every(positif) ||
      (cadre.panneauCentral !== undefined && (!positif(cadre.panneauCentral) || cadre.panneauCentral > epaisseur)) ||
      xs.some(x=>!positif(x.fin-x.debut-2*cadre.montant)) || zs.some(z=>!positif(z.fin-z.debut-2*cadre.traverse)))) return { ok:false,motif:"cadre" };
  const facades: FacadeCalculee[] = [];
  for (const [rangee,z] of zs.entries()) for (const [colonne,x] of xs.entries()) {
    const pieces: PieceFacade[] = [];
    if (!cadre) pieces.push({ genre:"panneau", x, z, epaisseur });
    else {
      const interieur = { debut:x.debut+cadre.montant, fin:x.fin-cadre.montant };
      const ouverture = { debut:z.debut+cadre.traverse, fin:z.fin-cadre.traverse };
      pieces.push({ genre:"montant", x:{debut:x.debut,fin:interieur.debut}, z, epaisseur },
        { genre:"montant", x:{debut:interieur.fin,fin:x.fin}, z, epaisseur },
        { genre:"traverse", x:interieur, z:{debut:z.debut,fin:ouverture.debut}, epaisseur },
        { genre:"traverse", x:interieur, z:{debut:ouverture.fin,fin:z.fin}, epaisseur });
      if (cadre.panneauCentral !== undefined) pieces.push({ genre:"remplissage", x:interieur, z:ouverture, epaisseur:cadre.panneauCentral });
    }
    facades.push({ x,z,rangee,colonne,pieces });
  }
  return { ok:true, facades, profil };
}

export interface PoigneeFacade { readonly entraxe:number; readonly position:"haute"|"basse"|"centree"; readonly retrait:number }
export function pointsPoignee(f:RectangleFacade, p:PoigneeFacade): readonly [{ readonly x:number; readonly z:number },{ readonly x:number; readonly z:number }] | null {
  if (!positif(p.entraxe) || !auMoinsZero(p.retrait) || !positif(f.x.fin-f.x.debut-p.entraxe)) return null;
  if (p.position !== "haute" && p.position !== "basse" && p.position !== "centree") return null;
  const x=(f.x.debut+f.x.fin)/2;
  const z=p.position === "haute" ? f.z.fin-p.retrait : p.position === "basse" ? f.z.debut+p.retrait : (f.z.debut+f.z.fin)/2;
  return positif(z-f.z.debut) && positif(f.z.fin-z) ? [{x:x-p.entraxe/2,z},{x:x+p.entraxe/2,z}] : null;
}

export function cotesTiroir(volume:{ readonly largeur:number; readonly hauteur:number; readonly profondeur:number }, coulisse:{
  readonly reference:ReferenceFacade | null; readonly jeuLateral:number; readonly recul:number; readonly jeuHaut:number;
}) {
  if (!referenceFacadeQualifiee(coulisse.reference) || ![coulisse.jeuLateral,coulisse.recul,coulisse.jeuHaut].every(auMoinsZero)) return null;
  const c = { largeur:volume.largeur-2*coulisse.jeuLateral, hauteur:volume.hauteur-coulisse.jeuHaut, profondeur:volume.profondeur-coulisse.recul };
  return Object.values(c).every(positif) ? { ...c, reference:coulisse.reference } : null;
}

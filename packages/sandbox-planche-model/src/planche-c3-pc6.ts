type Local={x:number;y:number;z:number};
type Pixel={x:number;y:number};
export type PointPC6={local:Local;photo:Pixel};
export type ImagePC6={nom:string;sha256:string;largeur:number;hauteur:number};
export type FichePC6={
  format:"PC6-1";repere:"local";unite:"m";image:ImagePC6;
  camera:{position:Local;cible:Local;projection:"perspective";champImage:number;
    /** Verticales droites ; absent = perspective ordinaire (fiches d'avant). */
    verticales?:true};
  points:PointPC6[];
};
export function pointPC6(p:PointPC6,image:ImagePC6) {
  return local(p?.local) && pixel(p?.photo) && p.photo.x>=0 && p.photo.x<image.largeur &&
    p.photo.y>=0 && p.photo.y<image.hauteur;
}
function pixel(p:Pixel) { return Number.isFinite(p?.x) && Number.isFinite(p?.y); }
function local(p:Local) { return pixel(p) && Number.isFinite(p.z); }
export function estFichePC6(x:unknown,image:ImagePC6):x is FichePC6 {
  const f=x as FichePC6;
  const c=f?.camera;
  return f?.format==="PC6-1" && f.repere==="local" && f.unite==="m" &&
    f.image?.sha256===image.sha256 && f.image.largeur===image.largeur && f.image.hauteur===image.hauteur &&
    c?.projection==="perspective" && (c.verticales===undefined || c.verticales===true) && Number.isFinite(c.champImage) && c.champImage>0 && c.champImage<=120 &&
    local(c.position) && local(c.cible) && (c.position.x!==c.cible.x || c.position.y!==c.cible.y || c.position.z!==c.cible.z) &&
    Array.isArray(f.points) && f.points.length>0 && f.points.every(p=>pointPC6(p,image));
}

/** La capture de la Planche recadre la perspective. Enregistrer le champ vertical
 * de l'image, indépendant de la taille du navigateur. */
export function champRecadre(champ:number,rapport:number) {
  return Math.atan(Math.tan(champ*Math.PI/360)*rapport)*360/Math.PI;
}
export function residusPC6(f:FichePC6,cadre:{x:number;y:number;l:number;h:number},projeter:(p:Local)=>Pixel|null) {
  return f.points.map(p=>{
    const e=projeter(p.local);
    if (!e || !pixel(e) || !(cadre.l>0 && cadre.h>0)) return null;
    const dx=(e.x-cadre.x)*f.image.largeur/cadre.l-p.photo.x;
    const dy=(e.y-cadre.y)*f.image.hauteur/cadre.h-p.photo.y;
    return {dx,dy,distance:Math.hypot(dx,dy)};
  });
}

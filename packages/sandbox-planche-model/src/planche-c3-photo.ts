/** C3.8 — Lecture locale du premier segment JPEG EXIF. Les offsets TIFF sont
 * relatifs à son en-tête et ne peuvent pas désigner le reste de l'image. */
import { positionSoleil } from "./soleil-l5.js";

export interface MetadonneesPhoto {
  readonly position: {readonly repere:"geographic";readonly latitude:number;readonly longitude:number;readonly datum:string|null}|null;
  readonly azimutVrai:number|null;
  readonly focaleEquivalente35mm:number|null;
  readonly dateOriginale:string|null;
  readonly decalageOriginal:string|null;
}

function segmentExif(image:Uint8Array):DataView|null {
  if (image[0]!==0xff || image[1]!==0xd8) return null;
  let i=2;
  while (i<image.length) {
    if (image[i]!==0xff) return null;
    while (image[i]===0xff) i++;
    const marqueur=image[i++];
    if (!marqueur || marqueur===0xda || marqueur===0xd9 || i+2>image.length) return null;
    const taille=image[i]!*256+image[i+1]!;
    if (taille<2 || i+taille>image.length) return null;
    if (marqueur===0xe1 && taille>=16 && [69,120,105,102,0,0].every((x,j)=>image[i+2+j]===x)) {
      return new DataView(image.buffer,image.byteOffset+i+8,taille-8);
    }
    i+=taille;
  }
  return null;
}

export function lirePhotoJpeg(image:Uint8Array):MetadonneesPhoto|null {
  const v=segmentExif(image);
  if (!v) return null;
  const ordre=v.getUint16(0);
  if (ordre!==0x4949 && ordre!==0x4d4d) return null;
  const petit=ordre===0x4949;
  const entier=(i:number)=>v.getUint16(i,petit);
  const long=(i:number)=>v.getUint32(i,petit);
  if (entier(2)!==42) return null;
  function repertoire(i:number) {
    const entrees=new Map<number,number>();
    if (!v || i<8 || i+2>v.byteLength) return entrees;
    const n=entier(i);
    if (i+2+12*n+4>v.byteLength) return entrees;
    for (let k=0;k<n;k++) {
      const p=i+2+k*12;
      const tag=entier(p);
      // Une balise ambiguë n'est pas exploitable.
      entrees.set(tag,entrees.has(tag)?0:p);
    }
    return entrees;
  }
  const racine=repertoire(long(4));
  if (!racine.size) return null;
  function sousRepertoire(tag:number) {
    const p=racine.get(tag);
    return repertoire(p && entier(p+2)===4 && long(p+4)===1?long(p+8):0);
  }
  const exif=sousRepertoire(0x8769);
  const gps=sousRepertoire(0x8825);
  function texte(p:number|undefined) {
    if (!p || !v || entier(p+2)!==2) return null;
    const n=long(p+4);
    const debut=n<=4?p+8:long(p+8);
    if (n<2 || debut<8 || debut+n>v.byteLength || v.getUint8(debut+n-1)!==0) return null;
    let s="";
    for (let i=0;i<n-1;i++) {
      const c=v.getUint8(debut+i);
      if (c<32 || c>126) return null;
      s+=String.fromCharCode(c);
    }
    return s.trim() || null;
  }
  function fraction(tag:number,n:number,k:number) {
    const p=gps.get(tag);
    if (!v || !p || entier(p+2)!==5 || long(p+4)!==n) return null;
    const debut=long(p+8);
    if (debut<8 || debut+n*8>v.byteLength) return null;
    const j=debut+8*k;
    const den=long(j+4);
    return den?long(j)/den:null;
  }
  function angle(tag:number,positif:string,negatif:string,max:number) {
    const ref=texte(gps.get(tag-1));
    if (ref!==positif && ref!==negatif) return null;
    const d=fraction(tag,3,0),m=fraction(tag,3,1),s=fraction(tag,3,2);
    if (d===null || m===null || s===null || m>=60 || s>=60) return null;
    const valeur=d+m/60+s/3600;
    return valeur<=max ? (ref===negatif?-valeur:valeur) : null;
  }
  const latitude=angle(2,"N","S",90),longitude=angle(4,"E","W",180);
  const azimut=fraction(17,1,0);
  const f=exif.get(0xa405);
  const focale=f && entier(f+2)===3 && long(f+4)===1?entier(f+8):null;
  return {
    position:latitude===null || longitude===null?null:{repere:"geographic",latitude,longitude,datum:texte(gps.get(18))},
    azimutVrai:texte(gps.get(16))==="T" && azimut!==null && azimut<360?azimut:null,
    focaleEquivalente35mm:focale || null,
    dateOriginale:texte(exif.get(0x9003)),
    decalageOriginal:texte(exif.get(0x9011)),
  };
}

/** DateTimeOriginal et OffsetTimeOriginal. Aucune lecture du fuseau de l'appareil. */
export function instantPhoto(meta:MetadonneesPhoto) {
  const d=/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(meta.dateOriginale ?? "");
  const z=/^([+-])(\d{2}):(\d{2})$/.exec(meta.decalageOriginal ?? "");
  if (!d || !z || Number(z[2])>23 || Number(z[3])>59 || z[0]==="-00:00") return null;
  const civil=d[1]+"-"+d[2]+"-"+d[3]+"T"+d[4]+":"+d[5]+":"+d[6];
  const date=new Date(civil+"Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,19)!==civil) return null;
  const decalageMinutes=(z[1]==="-"?-1:1)*(Number(z[2])*60+Number(z[3]));
  const utc=new Date(date.getTime()-decalageMinutes*60000).toISOString();
  const p=meta.position;
  const soleil=p ? positionSoleil({annee:date.getUTCFullYear(),mois:date.getUTCMonth()+1,jour:date.getUTCDate(),
    heure:date.getUTCHours()+date.getUTCMinutes()/60+date.getUTCSeconds()/3600,decalageMinutes,
    latitude:p.latitude,longitude:p.longitude}) : null;
  return {utc,decalageMinutes,soleil:soleil && {hauteur:soleil.hauteur,azimut:soleil.azimut,heureSolaire:soleil.heureSolaire}};
}

import { expect,it } from "vitest";
import { instantPhoto,lirePhotoJpeg } from "./planche-c3-photo.js";

function exemple(petit:boolean) {
  const image=new Uint8Array(320).subarray(3,317);
  image.set([255,216,255,225,1,52,69,120,105,102,0,0]);
  const t=new DataView(image.buffer,image.byteOffset+12,300);
  const court=(i:number,v:number)=>t.setUint16(i,v,petit);
  const long=(i:number,v:number)=>t.setUint32(i,v,petit);
  const texte=(i:number,s:string)=>image.set(new TextEncoder().encode(s),12+i);
  function champ(i:number,tag:number,type:number,n:number,v:number) {
    court(i,tag); court(i+2,type); long(i+4,n); long(i+8,v);
  }
  court(0,petit?0x4949:0x4d4d); court(2,42); long(4,8);
  court(8,2);
  champ(10,0x8769,4,1,38); champ(22,0x8825,4,1,80);
  court(38,3);
  champ(40,0x9003,2,20,176); texte(176,"2026:01:01 00:15:00");
  champ(52,0x9011,2,7,196); texte(196,"+01:00");
  champ(64,0xa405,3,1,0); court(72,35);
  court(80,7);
  champ(82,1,2,2,0); texte(90,"S");
  champ(94,2,5,3,208);
  champ(106,3,2,2,0); texte(114,"W");
  champ(118,4,5,3,232);
  champ(130,16,2,2,0); texte(138,"T");
  champ(142,17,5,1,256);
  champ(154,18,2,7,264); texte(264,"WGS-84");
  [10,30,0,20,0,0,0].forEach((x,i)=>{long(208+i*8,x);long(212+i*8,1);});
  image.set([255,217],312);
  return {image,long,texte};
}

it.each([true,false])("lit les deux ordres TIFF et conserve le zéro du nord vrai (%s)",petit=>{
  const {image}=exemple(petit);
  const original=image.slice();
  const meta=lirePhotoJpeg(image)!;
  expect(meta.position).toEqual({repere:"geographic",latitude:-10.5,longitude:-20,datum:"WGS-84"});
  expect(meta.azimutVrai).toBe(0);
  expect(meta.focaleEquivalente35mm).toBe(35);
  expect(instantPhoto(meta)?.utc).toBe("2025-12-31T23:15:00.000Z");
  expect(instantPhoto(meta)?.soleil?.azimut).toBeTypeOf("number");
  expect(image).toEqual(original);
});

it("refuse les dates impossibles et ne substitue ni heure locale ni nord magnétique",()=>{
  const {image,texte}=exemple(true);
  texte(138,"M");
  const meta=lirePhotoJpeg(image)!;
  expect(meta.azimutVrai).toBeNull();
  expect(instantPhoto({...meta,dateOriginale:"2026:02:30 12:00:00"})).toBeNull();
  for (const decalageOriginal of [null,"-00:00","+01:60","+24:00"]) expect(instantPhoto({...meta,decalageOriginal})).toBeNull();
  expect(instantPhoto({...meta,position:null})?.soleil).toBeNull();
});

it("ne lit pas hors du segment et ne complète pas les rationnels invalides",()=>{
  const {image,long}=exemple(false);
  for (let i=0;i<312;i++) expect(lirePhotoJpeg(image.subarray(0,i))).toBeNull();
  long(212,0);
  expect(lirePhotoJpeg(image)?.position).toBeNull();
  long(48,0xffffffff);
  expect(lirePhotoJpeg(image)?.dateOriginale).toBeNull();
  long(4,0xffffffff);
  expect(lirePhotoJpeg(image)).toBeNull();
});

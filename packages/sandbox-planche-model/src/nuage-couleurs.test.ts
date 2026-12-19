import { expect,it } from "vitest";
import { lireLas,lireNuagePoints,lireXyz } from "./nuage-points.js";
const encode=(s:string)=>new TextEncoder().encode(s);
function las(pdrf:3|7){
  const header=pdrf===7?375:227, rgb=pdrf===7?30:28, pas=36;
  const b=new Uint8Array(header+4*pas), dv=new DataView(b.buffer);
  b.set(encode("LASF")); b.set([1,pdrf===7?4:2],24);
  dv.setUint16(94,header,true);dv.setUint32(96,header,true);
  b[104]=pdrf;dv.setUint16(105,pas,true);
  if(pdrf===7)dv.setUint32(247,4,true);else dv.setUint32(107,4,true);
  for(const p of [131,139,147])dv.setFloat64(p,.01,true);
  for(const [i,r] of [[0,[65535,257,123]],[1,[0,100,1024]],[2,[33,67,511]],[3,[60000,40000,10000]]] as const){
    dv.setInt32(header+i*pas,-100+100*i,true);
    r.forEach((x,j)=>dv.setUint16(header+i*pas+rgb+j*2,x,true));
  }
  return b;
}
it("LAS 1.2 format 3 / LAS 1.4 format 7 : la décimation conserve le RGB 16-bit correspondant",()=>{
  for(const f of [3,7] as const){
    const n=lireLas(las(f),2);
    expect([...n.points]).toEqual([0,0,0,2,0,0]);
    expect([...n.couleurs!]).toEqual([65535,257,123,33,67,511]);
    expect(n.origine).toEqual({x:-1,y:0,z:0});
  }
});
it("PTS : champs XYZ + intensité + RGB ou XYZ + RGB ; aucun RGB déduit en XYZ",()=>{
  const t="2\n0 0 0 -1700 255 17 0\n2 0 0 0 11 255 1\n";
  expect([...lireXyz(t,"pts",1).couleurs!]).toEqual([65535,4369,0]);
  expect(lireXyz(t,"xyz").couleurs).toBeUndefined();
  expect(lireXyz("2\n0 0 0 -100\n1 0 0 -200","pts").couleurs).toBeUndefined();
});
it("PLY : lit les canaux déclarés, même dans un ordre différent des coordonnées",()=>{
  const t="ply\nformat ascii 1.0\nelement vertex 2\nproperty uchar blue\nproperty float z\nproperty ushort red\nproperty float x\nproperty uchar green\nproperty float y\nend_header\n7 0 513 0 12 0\n4 0 1024 2 5 0\n";
  const n=lireNuagePoints("test.ply",encode(t));
  expect([...n.points]).toEqual([0,0,0,2,0,0]);
  expect([...n.couleurs!]).toEqual([513,3084,1799,1024,1285,1028]);
});

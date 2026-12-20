/** Capture éphémère : seule l'image du canevas, sans UI ; jamais une capture d'écran du navigateur. */
export async function pngPourAgent(original:Blob|null):Promise<string|null>{
  if(!original||original.type!=="image/png")return null;
  let bitmap:ImageBitmap|undefined;
  try{
    bitmap=await createImageBitmap(original);
    const canvas=document.createElement("canvas");
    let taille=1024;
    while(taille>=128){
      const e=Math.min(1,taille/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*e));canvas.height=Math.max(1,Math.round(bitmap.height*e));
      const c=canvas.getContext("2d");if(!c)return null;
      c.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const png=await new Promise<Blob|null>(r=>canvas.toBlob(r,"image/png"));
      if(png&&png.size<=180_000){
        let texte="";for(const o of new Uint8Array(await png.arrayBuffer()))texte+=String.fromCharCode(o);
        return btoa(texte);
      }
      taille=Math.floor(taille/2);
    }
    return null;
  }catch{return null;}finally{bitmap?.close();}
}

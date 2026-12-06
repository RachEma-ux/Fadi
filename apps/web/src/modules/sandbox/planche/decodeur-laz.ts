import {
  AFFICHES_MAX, ErreurNuagePoints, lireEnregistrementsNuageLas, verifierEnteteLaz, type NuagePointsLu,
} from "@parcours/sandbox-planche-model";

export interface CodecLaz {
  readonly HEAPU8: Uint8Array;
  _malloc(octets:number):number;
  _free(p:number):void;
  readonly LASZip: new()=>FluxLaz;
}
interface FluxLaz {
  open(p:number,nombreOctets:number):void;
  getPoint(p:number):void;
  getCount():number;
  getPointLength():number;
  getPointFormat():number;
  delete():void;
}

/** Le paquet est injecté par le worker. Le parseur pur reste commun au LAS et au LAZ. */
export async function lireLazAvec(
  octets:Uint8Array, charger:()=>Promise<CodecLaz>, max=AFFICHES_MAX,
):Promise<NuagePointsLu> {
  const entete=verifierEnteteLaz(octets); // le refus arrive sans télécharger le WASM.
  let codec: CodecLaz | undefined, flux: FluxLaz | undefined;
  let source=0, destination=0;
  try {
    codec=await charger();
    source=codec._malloc(octets.length);
    destination=codec._malloc(entete.taille);
    if(!source||!destination)throw new Error("Mémoire de décodage indisponible.");
    codec.HEAPU8.set(octets,source);
    flux=new codec.LASZip();
    flux.open(source,octets.length);
    if(flux.getCount()!==entete.nombre||flux.getPointLength()!==entete.taille||flux.getPointFormat()!==entete.formatPoint)
      throw new Error("L’en-tête et les enregistrements ne concordent pas.");
    let precedent=-1;
    return lireEnregistrementsNuageLas(entete,"laz",max,(i)=>{
      while(precedent<i){flux!.getPoint(destination);precedent++;}
      return new DataView(codec!.HEAPU8.buffer,destination,entete.taille);
    });
  } catch {
    throw new ErreurNuagePoints("laz-codec","Le fichier LAZ est incomplet, invalide ou non pris en charge.");
  } finally {
    try { flux?.delete(); }
    finally {
      if(source)codec?._free(source);
      if(destination)codec?._free(destination);
    }
  }
}

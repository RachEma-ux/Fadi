// pngjs (dépendance de qrcode) n'a pas de types : seule la lecture synchrone sert aux témoins DB-3.
declare module "pngjs" {
  export const PNG: { sync: { read(donnees: Buffer): { width: number; height: number; data: Buffer } } };
}

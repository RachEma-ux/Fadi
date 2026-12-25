/** Image choisie pour une matière (F12, O71) : préparée dans le navigateur, sans trace de la photo. */
import { describe, expect, it } from "vitest";
import { preparerImage, type OutilsImage } from "./image-deposee";
import { texteRefusImage } from "./choix-image-matiere";

// Image fabriquée (24 × 16 px, orientation Exif 6, date, appareil et position inventés), la même que l'essai du modèle.
const JPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/4QDORXhpZgAATU0AKgAAAAgABAEPAAIAAAAOAAAAPgESAAMAAAABAAYAAAEyAAIAAAAUAAAATIglAAQAAAABAAAAYAAAAABBcHBhcmVpbEVzc2FpADIwMjA6MDE6MDIgMDM6MDQ6MDUAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAJYAAwACAAAAAkUAAAAABAAFAAAAAwAAAK4AAAAAAAAAAQAAAAEAAAACAAAAAQAAAAMAAAABAAAABAAAAAEAAAAFAAAAAQAAAAYAAAAB//4AE2NvbW1lbnRhaXJlLWVzc2Fp/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4pMTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJTUjI+WmFaUGBKUVJP/9sAQwEODg4TERMmFRUmTzUtNU9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P/8IAEQgAEAAYAwEiAAIRAQMRAf/EABcAAQEBAQAAAAAAAAAAAAAAAAACAQX/xAAWAQEBAQAAAAAAAAAAAAAAAAAFAAT/2gAMAwEAAhADEAAAAefU1ttBS/8A/8QAFhABAQEAAAAAAAAAAAAAAAAAARAA/9oACAEBAAEFAsUn/8QAFxEAAwEAAAAAAAAAAAAAAAAAAQQQM//aAAgBAwEBPwFbUT//xAAXEQADAQAAAAAAAAAAAAAAAAABBBAz/9oACAECAQE/AWczP//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEABj8CX//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEAAT8hR//aAAwDAQACAAMAAAAQA+//xAAWEQEBAQAAAAAAAAAAAAAAAACxARD/2gAIAQMBAT8QaXP/xAAWEQEBAQAAAAAAAAAAAAAAAACxARD/2gAIAQIBAT8QEzP/xAAWEAEBAQAAAAAAAAAAAAAAAAAQQQD/2gAIAQEAAT8Q1tn/2XZpZGVvLWNhY2hlZS1lc3NhaQ==";
const lire = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
const fichier = (o: Uint8Array<ArrayBuffer>, nom = "IMG_20200102_030405.jpg") => new File([o], nom, { type: "image/jpeg" });
/** Même image redressée : ici, seules ses dimensions changent (en-tête SOF), l'Exif reste pour vérifier qu'il part après. */
const redressee = () => {
  const o = lire(JPEG);
  for (let i = 0; i < o.length; i++) if (o[i] === 0xff && o[i + 1] === 0xc2) { [o[i + 6], o[i + 8]] = [o[i + 8]!, o[i + 6]!]; break; }
  return o;
};
const outils = (plus: Partial<OutilsImage> = {}): OutilsImage => ({ redresser: async (_f, type) => new Blob([redressee()], { type }), seDecode: async () => true, ...plus });
const texte = (b: Uint8Array) => Buffer.from(b).toString("latin1");

describe("preparerImage", () => {
  it("applique l'orientation à l'image reçue, puis retire la position et la date ; dépôt, copie et empreinte sont les mêmes octets", async () => {
    let recu: Blob | null = null;
    const r = await preparerImage(fichier(lire(JPEG)), outils({ redresser: async (f, type) => { recu = f; return new Blob([redressee()], { type }); } }));
    if ("refus" in r) throw new Error(r.refus);
    expect(texte(new Uint8Array(await recu!.arrayBuffer()))).toContain("Exif");
    expect([r.largeurPx, r.hauteurPx, r.type]).toEqual([16, 24, "image/jpeg"]);
    const envoyes = new Uint8Array(await r.fichier.arrayBuffer());
    for (const mot of ["Exif", "AppareilEssai", "2020:01:02", "commentaire-essai", "video-cachee"]) expect(texte(envoyes)).not.toContain(mot);
    expect(r.image).toBe(`data:image/jpeg;base64,${Buffer.from(envoyes).toString("base64")}`);
    const somme = await crypto.subtle.digest("SHA-256", envoyes);
    expect(r.empreinte).toBe(Buffer.from(somme).toString("hex"));
  });
  it("le nom du fichier, souvent daté, reste à l'écran et ne part pas", async () => {
    const r = await preparerImage(fichier(lire(JPEG)), outils());
    expect(r).toMatchObject({ nom: "IMG_20200102_030405.jpg" });
    expect((r as { fichier: File }).fichier.name).toBe("texture.jpg");
  });
  it("refuse sans rien perdre : type, image coupée, rotation impossible, image qui ne se décode pas, côté, poids", async () => {
    expect(await preparerImage(fichier(new Uint8Array([1, 2, 3])), outils())).toEqual({ refus: "type" });
    expect(await preparerImage(fichier(lire(JPEG).slice(0, 700)), outils())).toEqual({ refus: "illisible" });
    expect(await preparerImage(fichier(lire(JPEG)), outils({ redresser: async () => null }))).toEqual({ refus: "rotation" });
    expect(await preparerImage(fichier(lire(JPEG)), outils({ seDecode: async () => { throw new Error("decodage"); } }))).toEqual({ refus: "illisible" });
    const grande = redressee();
    for (let i = 0; i < grande.length; i++) if (grande[i] === 0xff && grande[i + 1] === 0xc2) { grande[i + 7] = 9600 >> 8; grande[i + 8] = 9600 & 0xff; break; }
    expect(await preparerImage(fichier(grande), outils())).toEqual({ refus: "cote", px: 9600 });
    const lourde = fichier(lire(JPEG));
    Object.defineProperty(lourde, "size", { value: 40 * 1024 * 1024 });
    expect(await preparerImage(lourde, outils())).toEqual({ refus: "lourde", octets: 40 * 1024 * 1024 });
    expect(texteRefusImage("mur.jpg", { refus: "cote", px: 9600 }).replace(/\s/g, " ")).toBe("« mur.jpg » n'est pas déposée : 9 600 px de côté, 8 192 au plus.");
  });
});

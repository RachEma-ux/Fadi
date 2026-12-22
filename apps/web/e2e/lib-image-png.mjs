/**
 * Contenu d'une image PNG exportée, lu dans la page (aucune bibliothèque) : taille, part des pixels opaques et nombre de
 * teintes distinctes. Une image vide a un nom, une taille et des octets corrects : seuls ses pixels la trahissent, et deux
 * images vides sont « identiques ».
 *
 * @param {import("playwright").Page} page
 * @param {Buffer} octets
 */
export async function lireImagePng(page, octets) {
  return page.evaluate(async (base64) => {
    const donnees = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([donnees], { type: "image/png" }));
    const toile = document.createElement("canvas");
    toile.width = image.width;
    toile.height = image.height;
    const g = toile.getContext("2d");
    g.drawImage(image, 0, 0);
    const pixels = g.getImageData(0, 0, toile.width, toile.height).data;
    const teintes = new Set();
    let opaques = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] === 255) opaques++;
      if (pixels[i + 3] > 0) teintes.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
    }
    return { largeur: toile.width, hauteur: toile.height, opaques: opaques / (toile.width * toile.height), teintes: teintes.size };
  }, octets.toString("base64"));
}

/** Vrai si l'image montre un dessin : entièrement peinte, avec plus d'une teinte. */
export const imageDessinee = (i) => i.largeur > 0 && i.hauteur > 0 && i.opaques === 1 && i.teintes > 1;

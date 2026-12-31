/**
 * Composition de l'image PNG d'un export autorisé (D-GD-07, plan GD-09) : la carte telle qu'affichée, son titre, la date,
 * une barre d'échelle, la légende de chaque couche visible et TOUTES les attributions rendues par le serveur. Appelée
 * seulement après le verdict « autorisé » du serveur ; rien n'est omis silencieusement.
 */
import { MESSAGES_EXPORT_CARTE as messagesExport } from "./panneaux/export-carte/messages";
import { COULEUR_HACHURES, formatNombre, type EntreeLegende } from "@parcours/geodata-model";
import type { DessinCouche } from "@parcours/geodata-model";
import { toileHachures } from "./carte/hachures";
import { langueNombres } from "./nombres-affiches";
import { cadrerImage, LARGEUR_LEGENDE, type CadreImage, type TailleImage } from "./taille-image";

export interface LegendeExport { readonly titre: string; readonly entrees: readonly EntreeLegende[] | null; readonly couleur?: string; /** Entrées sans effectif (une couleur par entité). */ readonly sansEffectif?: boolean; /** Trait et hachures choisis (GEO-048), et opacité du remplissage. */ readonly dessin?: DessinCouche; readonly opacite?: number }

/** Palette Colorgram de l'image : provenance, identité du style et couleur de chaque rôle peint sur la carte. */
export interface ColorgramExport { readonly provenance: string; readonly style: string; readonly roles: readonly { readonly libelle: string; readonly couleur: string }[] }

export interface ContenuPng {
  readonly titre: string;
  readonly date: Date;
  readonly metresParPixel: number;
  readonly legendes: readonly LegendeExport[];
  readonly attributions: readonly string[];
  /** `null` : image hors d'une carte enregistrée (relief). */
  readonly revision: number | null;
  /** Mini-carte de situation (lot G), si elle est affichée. */
  readonly miniCarte?: HTMLCanvasElement | null;
  /** GWS-557 : palette Colorgram appliquée (rôles peints, provenance) ; absente pour les couleurs natives. */
  readonly colorgram?: ColorgramExport | null;
}

/** Attributions repliées sur la largeur de l'image, jamais tronquées (concept § 6.4). */
function replierAttributions(attributions: readonly string[], largeurImage: number, ratio: number): string[] {
  const mesure = document.createElement("canvas").getContext("2d")!;
  mesure.font = `${11 * ratio}px system-ui, sans-serif`;
  const largeurUtile = largeurImage - 28 * ratio;
  return attributions.flatMap((a) => replier(mesure, a, largeurUtile));
}
const hauteurBas = (lignes: number, ratio: number) => (64 + 18 * Math.max(1, lignes)) * ratio;
const largeurTexteLegende = (ratio: number) => Math.round(LARGEUR_LEGENDE * ratio) - 24 * ratio;
const hauteurTitreLegende = (lignes: number) => 16 + 15 * Math.max(0, lignes - 1);

/** Provenance et style de la palette Colorgram, repliés sur la colonne de légende. */
function lignesColorgram(colorgram: ColorgramExport | null | undefined, ratio: number): { provenance: string[]; style: string[] } {
  if (!colorgram) return { provenance: [], style: [] };
  const mesure = document.createElement("canvas").getContext("2d")!;
  const largeur = largeurTexteLegende(ratio);
  mesure.font = `${11 * ratio}px system-ui, sans-serif`;
  const provenance = replier(mesure, colorgram.provenance, largeur);
  mesure.font = `${10 * ratio}px system-ui, sans-serif`;
  return { provenance, style: replier(mesure, `Style ${colorgram.style}`, largeur) };
}

/** Hauteur de la légende mesurée AVANT d'allouer l'image : aucune entrée ne sort du canevas (20 couches possibles). */
function hauteurLegende({ legendes, colorgram }: Pick<ContenuPng, "legendes" | "colorgram">, ratio: number): number {
  const mesure = document.createElement("canvas").getContext("2d")!;
  mesure.font = `600 ${12 * ratio}px system-ui, sans-serif`;
  const largeur = largeurTexteLegende(ratio);
  const hauteurTitre = (titre: string) => hauteurTitreLegende(replier(mesure, titre, largeur).length);
  const { provenance, style } = lignesColorgram(colorgram, ratio);
  const hauteurColorgram = colorgram ? 16 + 15 * provenance.length + 13 * style.length + 2 + 15 * colorgram.roles.length + 8 : 0;
  return (66 + hauteurColorgram + legendes.reduce((h, l) => h + hauteurTitre(l.titre) + 15 * (l.entrees?.length ?? 1) + 8, 0)) * ratio;
}

/** Cadre de la carte dans une image de taille choisie (GEO-105), d'après la légende et les attributions à y porter. */
export function cadrerPng(taille: TailleImage, vue: TailleImage, p: Pick<ContenuPng, "legendes" | "attributions" | "colorgram">): ReturnType<typeof cadrerImage> {
  return cadrerImage(taille, vue, (t) => hauteurBas(replierAttributions(p.attributions, taille.largeur, t).length, t), (t) => hauteurLegende(p, t));
}

/** `cadre` : taille choisie, la carte ayant été redessinée pour ce cadre ; absent, l'image garde la taille de la vue. */
export async function composerPng(p: ContenuPng & { carte: HTMLCanvasElement; cadre?: CadreImage; /** Pixels de la toile par pixel d'écran, quand la toile est une copie. */ ratio?: number }): Promise<Blob> {
  const densite = p.cadre?.densite ?? p.ratio ?? p.carte.width / Math.max(1, p.carte.clientWidth || p.carte.width);
  const ratio = p.cadre?.textes ?? densite;
  const largeurCarte = p.cadre?.largeur ?? p.carte.width;
  const hauteurCarte = p.cadre?.hauteur ?? p.carte.height;
  if (p.carte.width < largeurCarte || p.carte.height < hauteurCarte) throw new Error(messagesExport.dimensionNonRendue);
  const largeurLegende = Math.round(LARGEUR_LEGENDE * ratio);
  const lignesAttribution = replierAttributions(p.attributions, largeurCarte + largeurLegende, ratio);
  const bas = Math.ceil(hauteurBas(lignesAttribution.length, ratio));
  const hauteurHaut = p.cadre ? hauteurCarte : Math.ceil(Math.max(hauteurCarte, 120 * ratio, hauteurLegende(p, ratio)));
  const c = document.createElement("canvas");
  c.width = largeurCarte + largeurLegende;
  c.height = hauteurHaut + bas;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  // Place exacte de la carte : le surplus du canevas (moins d'un pixel CSS) est partagé entre les deux bords.
  g.drawImage(p.carte, Math.floor((p.carte.width - largeurCarte) / 2), Math.floor((p.carte.height - hauteurCarte) / 2), largeurCarte, hauteurCarte, 0, 0, largeurCarte, hauteurCarte);
  if (p.miniCarte && p.miniCarte.width > 0) {
    // Encart de situation : même proportion que la mini-carte affichée, cadre blanc puis trait foncé.
    const lm = Math.min(200 * ratio, largeurCarte / 3);
    const hm = lm * (p.miniCarte.height / p.miniCarte.width);
    const xm = 10 * ratio, ym = hauteurCarte - hm - 10 * ratio;
    g.fillStyle = "#ffffff";
    g.fillRect(xm - 3 * ratio, ym - 3 * ratio, lm + 6 * ratio, hm + 6 * ratio);
    g.drawImage(p.miniCarte, xm, ym, lm, hm);
    g.strokeStyle = "#29434a";
    g.lineWidth = ratio;
    g.strokeRect(xm, ym, lm, hm);
  }
  const t = (taille: number, gras = false) => { g.font = `${gras ? "600 " : ""}${taille * ratio}px system-ui, sans-serif`; };
  g.fillStyle = "#173b43";
  let y = 24 * ratio;
  const x0 = largeurCarte + 14 * ratio;
  t(15, true);
  g.fillText(p.titre.slice(0, 40), x0, y);
  y += 20 * ratio;
  t(11);
  g.fillText(`${p.revision === null ? "" : `Révision ${p.revision} · `}${p.date.toISOString().slice(0, 16).replace("T", " ")} UTC`, x0, y);
  y += 22 * ratio;
  for (const l of p.legendes) {
    t(12, true);
    g.fillStyle = "#173b43";
    const titre = replier(g, l.titre, largeurTexteLegende(ratio));
    titre.forEach((ligne, i) => g.fillText(ligne, x0, y + i * 15 * ratio));
    y += hauteurTitreLegende(titre.length) * ratio;
    const entrees = l.entrees ?? [{ classe: 0, couleur: l.couleur ?? "#2b8cbe", libelle: "Objets de la couche", effectif: 0 }];
    for (const e of entrees) {
      // Ligne de reste (« … et N autres entités ») : sans pastille.
      if (e.couleur && l.dessin && !l.entrees) {
        // Échantillon du dessin choisi : remplissage, hachures puis trait, comme sur la carte.
        g.save();
        g.globalAlpha = l.opacite ?? 1;
        g.fillStyle = e.couleur;
        g.fillRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
        g.globalAlpha = 1;
        if (l.dessin.hachures) {
          g.fillStyle = g.createPattern(toileHachures(l.dessin.hachures, l.dessin.trait ?? COULEUR_HACHURES, ratio), "repeat")!;
          g.fillRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
        }
        const trait = Math.min(l.dessin.epaisseur ?? 1, 4);
        if (trait > 0) { g.strokeStyle = l.dessin.trait ?? e.couleur; g.lineWidth = trait * ratio; g.strokeRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio); }
        g.restore();
      } else if (e.couleur) {
        g.fillStyle = e.couleur;
        g.fillRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
        // Filet : une classe presque blanche (premières teintes des palettes) reste visible sur le papier.
        g.strokeStyle = "#6b7c7c";
        g.lineWidth = ratio;
        g.strokeRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
      }
      if (e.classe === "absente") {
        // Valeur absente : hachures en plus de la couleur (la couleur n'est pas le seul signe).
        g.save();
        g.beginPath();
        g.rect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
        g.clip();
        g.strokeStyle = "#464646";
        g.lineWidth = ratio;
        for (let k = -12; k <= 14; k += 4) { g.beginPath(); g.moveTo(x0 + k * ratio, y + 2 * ratio); g.lineTo(x0 + (k + 12) * ratio, y - 10 * ratio); g.stroke(); }
        g.restore();
      }
      g.fillStyle = "#173b43";
      t(11);
      g.fillText(`${e.libelle}${l.entrees && !l.sansEffectif ? ` (${e.effectif})` : ""}`.slice(0, 44), e.couleur ? x0 + 20 * ratio : x0, y);
      y += 15 * ratio;
    }
    y += 8 * ratio;
  }
  // GWS-557 : palette Colorgram appliquée, avec sa provenance et la couleur de chaque rôle peint (rien pour les couleurs natives).
  if (p.colorgram) {
    const colorgramReplie = lignesColorgram(p.colorgram, ratio);
    t(12, true);
    g.fillStyle = "#173b43";
    g.fillText("Palette Colorgram", x0, y);
    y += 16 * ratio;
    t(11);
    for (const ligne of colorgramReplie.provenance) { g.fillText(ligne, x0, y); y += 15 * ratio; }
    // Identité du style : sa propre ligne, plus discrète.
    t(10);
    g.fillStyle = "#464646";
    for (const ligne of colorgramReplie.style) { g.fillText(ligne, x0, y); y += 13 * ratio; }
    y += 2 * ratio;
    t(11);
    for (const r of p.colorgram.roles) {
      g.fillStyle = r.couleur;
      g.fillRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
      g.strokeStyle = "#29434a";
      g.lineWidth = ratio / 2;
      g.strokeRect(x0, y - 10 * ratio, 14 * ratio, 12 * ratio);
      g.fillStyle = "#173b43";
      g.fillText(`${r.libelle} · ${r.couleur.toUpperCase()}`, x0 + 20 * ratio, y);
      y += 15 * ratio;
    }
    y += 8 * ratio;
  }
  // Barre d'échelle : plus grande longueur ronde d'au plus 120 px de texte.
  const cible = (120 * ratio * p.metresParPixel) / densite;
  const puissance = 10 ** Math.floor(Math.log10(cible));
  const ronde = [1, 2, 5, 10].map((k) => k * puissance).filter((v) => v <= cible).pop() ?? puissance;
  const px = (ronde / p.metresParPixel) * densite;
  const yb = hauteurHaut + 22 * ratio;
  g.fillStyle = "#173b43";
  g.fillRect(14 * ratio, yb, px, 4 * ratio);
  t(11);
  g.fillText(ronde >= 1000 ? `${formatNombre(ronde / 1000, 0, langueNombres())} km (échelle au centre)` : `${formatNombre(ronde, 0)} m (échelle au centre)`, 14 * ratio + px + 8 * ratio, yb + 5 * ratio);
  let ya = yb + 26 * ratio;
  for (const a of lignesAttribution) { g.fillText(a, 14 * ratio, ya); ya += 18 * ratio; }
  return new Promise((resoudre, rejeter) => c.toBlob((b) => (b ? resoudre(b) : rejeter(new Error("Capture de la carte refusée par le navigateur."))), "image/png"));
}

/**
 * Impression directe (lot G, D-GD-27) : la fenêtre est ouverte AU CLIC (sinon le navigateur la bloque), avec un avis
 * d'attente ; l'image autorisée y est posée ensuite, puis la boîte d'impression s'ouvre. Renvoie null si la fenêtre est
 * bloquée.
 */
export function ouvrirFenetreImpression(titre: string): { poser(png: Blob): void; erreur(message: string): void } | null {
  const w = window.open("", "_blank", "width=1100,height=800");
  if (!w) return null;
  // Langue de la page (posée par l'interface bilingue) : la fenêtre d'impression est hors de sa traduction automatique.
  const LANGUE = document.documentElement.lang.startsWith("en") ? "en" : "fr";
  const echapper = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  w.document.write(`<!doctype html><html lang="${LANGUE}"><head><meta charset="utf-8"><title>${echapper(titre)}</title><style>body{margin:0;font:14px system-ui,sans-serif;color:#173b43}p{margin:24px}img{display:block;max-width:100%;height:auto;margin:0 auto}@page{size:landscape;margin:10mm}</style></head><body><p id="etat">${LANGUE === "en" ? "Preparing to print…" : "Préparation de l'impression…"}</p></body></html>`);
  w.document.close();
  return {
    poser(png) {
      const url = URL.createObjectURL(png);
      const img = w.document.createElement("img");
      img.alt = titre;
      img.onload = () => { w.document.getElementById("etat")?.remove(); w.focus(); w.print(); setTimeout(() => URL.revokeObjectURL(url), 60_000); };
      img.src = url;
      w.document.body.appendChild(img);
    },
    erreur(message) {
      const e = w.document.getElementById("etat");
      if (e) e.textContent = message;
    },
  };
}

/** Taille relue dans l'en-tête du fichier PNG : celle que l'écran annonce. */
export async function taillePng(png: Blob): Promise<TailleImage> {
  const v = new DataView(await png.slice(0, 24).arrayBuffer());
  return { largeur: v.getUint32(16), hauteur: v.getUint32(20) };
}

export function telecharger(blob: Blob, nom: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Texte replié sur une largeur, jamais tronqué (un mot plus long que la largeur est coupé à la lettre). */
export function replier(g: CanvasRenderingContext2D, texte: string, largeur: number): string[] {
  const lignes: string[] = [];
  let ligne = "";
  for (const m of texte.split(" ")) {
    const essai = ligne ? `${ligne} ${m}` : m;
    if (g.measureText(essai).width <= largeur) { ligne = essai; continue; }
    if (ligne) lignes.push(ligne);
    ligne = "";
    for (const lettre of m) {
      if (ligne && g.measureText(ligne + lettre).width > largeur) { lignes.push(ligne); ligne = lettre; } else ligne += lettre;
    }
  }
  return ligne ? [...lignes, ligne] : lignes;
}

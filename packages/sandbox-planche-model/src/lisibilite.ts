/**
 * Lisibilité avant émission et fichier hors ligne (C2, volet D, étape D2c : D7-F11-148, D7-F11-144). Pur : ni React,
 * ni DOM.
 *
 * - Lisibilité : défauts de la feuille telle qu'imprimée, chacun avec sa zone (mm papier) pour « Aller au défaut » ; rien
 *   n'est corrigé. Textes sous 1,8 mm (plus petite hauteur ISO 3098), traits sous 0,13 mm (plus fine plume d'origine),
 *   textes de cote qui se chevauchent, fenêtres hors du cadre, hachures trop denses, caractères absents de la police.
 * - Fichier hors ligne : un seul `.html`, sans réseau ni compte : la feuille en SVG millimétrique (un groupe par calque),
 *   les calques en cases à cocher, le zoom et la recherche de texte ; script et style écrits dans le fichier.
 */
import { type CompositionFeuille, type PolicesPdf, largeurTexteFeuille, pochesTropDenses, rapportPolicePdf, svgFeuille } from "./feuilles.js";
import { HAUTEURS_ISO_3098 } from "./echelles.js";

/** Plus petite hauteur de texte lisible (mm) : la plus petite de la série ISO 3098. */
export const TEXTE_MIN = HAUTEURS_ISO_3098[0]!;
/** Plus fin trait lisible (mm) : la plume « caché » d'origine. */
export const TRAIT_MIN = 0.13;

export type GenreDefautLisibilite = "texte-petit" | "trait-fin" | "cotes-superposees" | "hors-cadre" | "hachures-denses" | "caractere-absent" | "section-ouverte";
export const GENRES_DEFAUT_LISIBILITE: readonly GenreDefautLisibilite[] = ["texte-petit", "trait-fin", "cotes-superposees", "hors-cadre", "hachures-denses", "caractere-absent", "section-ouverte"];

export interface DefautLisibilite {
  readonly genre: GenreDefautLisibilite;
  /** Rang de la feuille dans le jeu (0 pour une feuille seule). */
  readonly page: number;
  /** Zone du défaut (mm papier). */
  readonly zone: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number };
  /** Précision : texte en cause, épaisseur, caractères absents. */
  readonly detail: string;
}

type Boite = { x: number; y: number; largeur: number; hauteur: number };
const boiteTexte = (p: { x: number; y: number; taille: number; texte: string; ancre?: "debut" | "fin" | "milieu" }): Boite => {
  const l = largeurTexteFeuille(p.texte, p.taille);
  const x = p.ancre === "fin" ? p.x - l : p.ancre === "milieu" ? p.x - l / 2 : p.x;
  return { x, y: p.y - p.taille * 0.75, largeur: l, hauteur: p.taille * 0.95 };
};
const chevauche = (a: Boite, b: Boite) => a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;
const nombre = (v: number) => String(Math.round(v * 100) / 100);

/** Défauts de lisibilité d'un jeu de feuilles composées ; liste vide = rien à signaler. */
export function controlerLisibilite(pages: readonly CompositionFeuille[], o: { readonly polices?: PolicesPdf } = {}): DefautLisibilite[] {
  const defauts: DefautLisibilite[] = [];
  pages.forEach((c, page) => {
    const cotes: { boite: Boite; texte: string }[] = [];
    // Traits fins regroupés par épaisseur : une ligne par épaisseur, zone englobante.
    const fins = new Map<number, Boite>();
    for (const p of c.primitives) {
      if (p.genre === "texte") {
        const b = boiteTexte(p);
        if (p.taille < TEXTE_MIN - 1e-9) defauts.push({ genre: "texte-petit", page, zone: b, detail: `${p.texte} (${nombre(p.taille)} mm)` });
        if (p.cote) cotes.push({ boite: b, texte: p.texte });
      } else if ((p.genre === "trait" || p.genre === "cadre") && p.epaisseur < TRAIT_MIN - 1e-9) {
        const pts = p.genre === "trait" ? [p.a, p.b] : [{ x: p.x, y: p.y }, { x: p.x + p.largeur, y: p.y + p.hauteur }];
        const x0 = Math.min(...pts.map((q) => q.x));
        const y0 = Math.min(...pts.map((q) => q.y));
        const x1 = Math.max(...pts.map((q) => q.x));
        const y1 = Math.max(...pts.map((q) => q.y));
        const e = Math.round(p.epaisseur * 1000) / 1000;
        const z = fins.get(e);
        if (!z) fins.set(e, { x: x0, y: y0, largeur: x1 - x0, hauteur: y1 - y0 });
        else {
          const nx = Math.min(z.x, x0);
          const ny = Math.min(z.y, y0);
          fins.set(e, { x: nx, y: ny, largeur: Math.max(z.x + z.largeur, x1) - nx, hauteur: Math.max(z.y + z.hauteur, y1) - ny });
        }
      }
    }
    for (const [e, zone] of fins) defauts.push({ genre: "trait-fin", page, zone, detail: `${nombre(e)} mm` });
    for (let i = 0; i < cotes.length; i++)
      for (let j = i + 1; j < cotes.length; j++)
        if (chevauche(cotes[i]!.boite, cotes[j]!.boite)) {
          const a = cotes[i]!.boite;
          const b = cotes[j]!.boite;
          const x = Math.min(a.x, b.x);
          const y = Math.min(a.y, b.y);
          defauts.push({ genre: "cotes-superposees", page, zone: { x, y, largeur: Math.max(a.x + a.largeur, b.x + b.largeur) - x, hauteur: Math.max(a.y + a.hauteur, b.y + b.hauteur) - y }, detail: `${cotes[i]!.texte} / ${cotes[j]!.texte}` });
        }
    for (const w of c.fenetres) if (w.depasse) defauts.push({ genre: "hors-cadre", page, zone: { x: w.x, y: w.y, largeur: w.largeur, hauteur: w.hauteur }, detail: w.titre });
    for (const zone of pochesTropDenses(c)) defauts.push({ genre: "hachures-denses", page, zone, detail: "" });
    // (C2, D3a, D7-F11-003) Section ouverte : contour coupé non fermé, montré, jamais comblé.
    for (const o of c.ouvertes ?? []) {
      const xs = o.points.map((q) => q.x);
      const ys = o.points.map((q) => q.y);
      const x = Math.min(...xs) - 2;
      const y = Math.min(...ys) - 2;
      defauts.push({ genre: "section-ouverte", page, zone: { x, y, largeur: Math.max(...xs) + 2 - x, hauteur: Math.max(...ys) + 2 - y }, detail: c.fenetres.find((w) => w.id === o.fenetre)?.titre ?? "" });
    }
    if (o.polices) {
      const { absents } = rapportPolicePdf([c], o.polices);
      if (absents.length) defauts.push({ genre: "caractere-absent", page, zone: { x: 0, y: 0, largeur: c.largeur, hauteur: c.hauteur }, detail: absents.join(" ") });
    }
  });
  return defauts;
}

// ————————————————————————————————————————————————————————————— Fichier hors ligne

export interface LibellesHorsLigne {
  readonly langue: "fr" | "en";
  readonly calques: string;
  readonly zoomPlus: string;
  readonly zoomMoins: string;
  readonly zoomAjuste: string;
  readonly recherche: string;
  /** « {n} résultat(s) » : `{n}` remplacé par le nombre. */
  readonly resultats: string;
  readonly note: string;
}

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Fichier `.html` autonome d'une feuille : SVG en millimètres par calques, cases à cocher des calques, zoom (boutons et
 * molette) et recherche de texte. Aucune ressource externe : ni script, ni style, ni police chargés.
 */
export function htmlHorsLigne(c: CompositionFeuille, titre: string, l: LibellesHorsLigne): string {
  const svg = svgFeuille(c, { calques: true });
  const calques = c.calques ?? [];
  const cases = calques
    .map((k) => `<label><input type="checkbox" checked data-calque="${echapper(k.id)}"> ${echapper(k.nom)}</label>`)
    .join("");
  const mesures = c.fenetres.map((w) => ({
    x: w.x, y: w.y, l: w.mesurePapier?.largeur ?? w.largeur, h: w.mesurePapier?.hauteur ?? w.hauteur,
    e: !w.perimee && !w.vide && w.mesurePapier && Number.isFinite(w.echelle) && w.echelle > 0 ? w.echelle : null,
  }));
  const mesurable = mesures.some((w) => w.e !== null);
  const lib = l.langue === "en"
    ? { mesurer: "Measure on the drawing", debut: "Choose the first point in a scaled view.", fin: "Choose the second point in the same view.", refus: "Both points must belong to one unambiguous scaled view.", valeur: "Projected distance: {m} m" }
    : { mesurer: "Mesurer sur le dessin", debut: "Choisissez le premier point dans une vue à l’échelle.", fin: "Choisissez le second point dans la même vue.", refus: "Les deux points doivent appartenir à une seule vue à l’échelle, sans ambiguïté.", valeur: "Distance projetée : {m} m" };
  const scriptMesure = mesurable ? `
  const zones = ${JSON.stringify(mesures)};
  const lib = ${JSON.stringify(lib)};
  const mesurer = document.getElementById("mesurer");
  const resultat = document.getElementById("mesure-resultat");
  let premierPoint = null;
  const cibleDe = (p) => {
    const trouvees = zones.filter((z) => p.x >= z.x && p.x <= z.x + z.l && p.y >= z.y && p.y <= z.y + z.h);
    return trouvees.length === 1 && trouvees[0].e !== null ? trouvees[0] : null;
  };
  mesurer.onclick = () => {
    const actif = mesurer.getAttribute("aria-pressed") !== "true";
    mesurer.setAttribute("aria-pressed", String(actif));
    premierPoint = null;
    resultat.textContent = actif ? lib.debut : "";
  };
  svg.addEventListener("click", (evt) => {
    if (mesurer.getAttribute("aria-pressed") !== "true") return;
    const matrice = svg.getScreenCTM();
    if (!matrice) return;
    const p = new DOMPoint(evt.clientX, evt.clientY).matrixTransform(matrice.inverse());
    const cible = cibleDe(p);
    if (!cible || (premierPoint && premierPoint.cible !== cible)) {
      premierPoint = null;
      resultat.textContent = lib.refus;
      return;
    }
    if (!premierPoint) {
      premierPoint = { x: p.x, y: p.y, cible };
      resultat.textContent = lib.fin;
      return;
    }
    const m = Math.hypot(p.x - premierPoint.x, p.y - premierPoint.y) * cible.e / 1000;
    resultat.textContent = lib.valeur.replace("{m}", new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 3 }).format(m));
    premierPoint = null;
  });
  ` : "";
  const script = `(() => {
  const feuille = document.getElementById("feuille");
  const svg = feuille.querySelector("svg");
  const largeur = ${c.largeur};
  let zoom = 1;
  const regler = (z) => { zoom = Math.min(16, Math.max(0.25, z)); svg.style.width = (largeur * zoom * 3.7795) + "px"; svg.style.height = "auto"; };
  const ajuster = () => regler((feuille.clientWidth - 16) / (largeur * 3.7795));
  document.getElementById("plus").onclick = () => regler(zoom * 1.25);
  document.getElementById("moins").onclick = () => regler(zoom / 1.25);
  document.getElementById("ajuste").onclick = ajuster;
  feuille.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); regler(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }, { passive: false });
  for (const c of document.querySelectorAll("input[data-calque]")) c.onchange = () => { for (const g of svg.querySelectorAll('g[data-calque="' + CSS.escape(c.dataset.calque) + '"]')) g.style.display = c.checked ? "" : "none"; };
  const sansAccents = (t) => t.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
  const recherche = document.getElementById("recherche");
  const compte = document.getElementById("compte");
  recherche.oninput = () => {
    const q = sansAccents(recherche.value.trim());
    let n = 0, premier = null;
    for (const t of svg.querySelectorAll("text")) {
      const ok = q !== "" && sansAccents(t.textContent).includes(q);
      t.classList.toggle("trouve", ok);
      if (ok) { n++; premier = premier || t; }
    }
    compte.textContent = q ? ${JSON.stringify(l.resultats)}.replace("{n}", String(n)) : "";
    if (premier) premier.scrollIntoView({ block: "center", inline: "center" });
  };
  ${scriptMesure}
  ajuster();
})();`;
  return `<!doctype html>
<html lang="${l.langue}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${echapper(titre)}</title>
<style>
body{margin:0;font:14px/1.4 system-ui,sans-serif;background:rgb(236,240,238);color:rgb(29,42,37);display:grid;grid-template-columns:16rem 1fr;height:100vh}
aside{padding:12px;overflow:auto;background:rgb(255,255,255);border-right:1px solid rgb(205,214,209)}
aside h1{font-size:16px;margin:0 0 8px}
aside h2{font-size:13px;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.04em}
aside label{display:block;margin:2px 0}
aside input[type=search]{width:100%;box-sizing:border-box;padding:4px}
aside button{margin:0 4px 4px 0;min-width:2.2rem;min-height:28px}
aside p{font-size:12px;color:rgb(80,95,88)}
#feuille{overflow:auto;padding:8px}
#feuille svg{background:rgb(255,255,255);box-shadow:0 1px 6px rgba(0,0,0,.2);display:block}
text.trouve{fill:rgb(26,95,214);font-weight:700}
@media (max-width:700px){body{grid-template-columns:1fr;grid-template-rows:auto 1fr}aside{border-right:0;border-bottom:1px solid rgb(205,214,209);max-height:40vh}}
</style>
</head>
<body>
<aside>
<h1>${echapper(titre)}</h1>
<div><button type="button" id="moins" aria-label="${echapper(l.zoomMoins)}">-</button><button type="button" id="plus" aria-label="${echapper(l.zoomPlus)}">+</button><button type="button" id="ajuste">${echapper(l.zoomAjuste)}</button></div>
<label>${echapper(l.recherche)}<input type="search" id="recherche" autocomplete="off"></label>
<div id="compte" role="status"></div>
${mesurable ? `<button id="mesurer" type="button" aria-pressed="false">${echapper(lib.mesurer)}</button><div id="mesure-resultat" role="status"></div>` : ""}

<h2>${echapper(l.calques)}</h2>
${cases}
<p>${echapper(l.note)}</p>
</aside>
<main id="feuille">${svg}</main>
<script>${script}</script>
</body>
</html>
`;
}

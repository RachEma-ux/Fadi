/**
 * Page d'impression d'un élément de GeoData (fiche, dossier d'une collection) : copie de l'élément, toutes sections
 * dépliées, sans ses boutons, dans une page à part (aucune iframe, ARC-10 ; aucune règle de style hors de `.geodata-page`).
 * La même page se télécharge. Le texte copié est celui de l'écran, donc dans la langue de l'écran.
 */

/** Feuille de style de la page d'impression (la page de Fadi n'est jamais modifiée). */
const STYLE_IMPRESSION = `
  body{font:12px/1.4 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#000;margin:12mm}
  h3{font-size:16px;margin:4px 0} h4{font-size:13px;margin:12px 0 4px} summary{font-weight:600;font-size:13px;margin:10px 0 4px;list-style:none}
  .gd-discret{color:#444;font-size:11px} .gd-ecran-seulement,button{display:none!important} .gd-imprime-seulement{display:block}
  dl{margin:0} dl>div{display:grid;grid-template-columns:40% 1fr;gap:6px;padding:2px 0;border-bottom:1px solid #ddd} dt{font-weight:600} dd{margin:0}
  dl>div.gd-ventilation-bloc{display:block}
  table{border-collapse:collapse;width:100%;margin:2px 0 8px} caption{text-align:left;font-weight:600;padding:2px 0}
  th,td{border-bottom:1px solid #ddd;padding:2px 5px;text-align:right} th[scope="row"],thead th:first-child{text-align:left}
  tr{page-break-inside:avoid} [dir="rtl"]{text-align:right;font-family:"Noto Naskh Arabic","Geeza Pro",Arial,sans-serif}
  abbr{text-decoration:none}
  table.gd-croise{table-layout:auto} .gd-croise tr.gd-ligne-total th,.gd-croise tr.gd-ligne-total td{font-weight:700;border-top:2px solid #555}
  .gd-croise th[scope="row"]{padding-left:8px} .gd-pastille-cat{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}
  .gd-part{display:block;height:3px;border-radius:2px;margin-top:2px;margin-left:auto} .gd-alerte{color:#9a3412}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`;

const echapper = (x: string) => x.replace(/[<>&"]/g, "");
const entete = (titre: string, style: string) =>
  `<!doctype html><html lang="${document.documentElement.lang || "fr"}"><head><meta charset="utf-8"><title>${echapper(titre)}</title><style>${STYLE_IMPRESSION}${style}</style></head><body>`;

/** Copie dépliée de l'élément ; la page d'impression cache ses commandes. */
export function copieImprimable(element: HTMLElement): HTMLElement {
  const copie = element.cloneNode(true) as HTMLElement;
  copie.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
  return copie;
}

/** Ouvre la page, l'imprime et la ferme ; false si le navigateur a bloqué la fenêtre. */
export function imprimerCopie(copie: HTMLElement, titre: string, style = ""): boolean {
  const actif = document.activeElement as HTMLElement | null;
  const w = window.open("", "_blank", "width=960,height=720");
  if (!w) return false;
  w.document.open();
  w.document.write(`${entete(titre, style)}</body></html>`);
  w.document.close();
  const page = w.document.importNode(copie, true);
  w.document.body.appendChild(page);
  const imprimer = () => { w.focus(); w.print(); w.close(); actif?.focus(); };
  // Une image pas encore décodée s'imprimerait vide.
  const images = [...page.querySelectorAll("img")];
  if (images.length) void Promise.allSettled(images.map((i) => i.decode())).then(imprimer);
  else imprimer();
  return true;
}

/** La même page, en fichier, sans aucune commande. */
export function fichierDeCopie(copie: HTMLElement, titre: string, style = ""): Blob {
  copie.querySelectorAll(".gd-ecran-seulement").forEach((e) => e.remove());
  return new Blob([`${entete(titre, style)}${copie.outerHTML}</body></html>`], { type: "text/html;charset=utf-8" });
}

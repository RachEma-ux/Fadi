/** Une révision se dit par son rang et sa date ; son identifiant entier est en infobulle, sur l'élément ou l'un des siens. */
const NOM = String.raw`\d+ · \S.*\d{2}:\d{2}`;

/** Attend que `lieu` nomme la révision `id` après `prefixe` (rang et date, identifiant en infobulle) ; faux au bout de 15 s. */
export async function nommeRevision(lieu, id, prefixe = "") {
  const attendu = new RegExp(`${prefixe.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${NOM}`), fin = Date.now() + 15_000;
  for (;;) {
    const vu = await lieu.evaluate((e, cherche) => ({ texte: e.textContent ?? "", id: e.title === cherche || !!e.closest(`[title="${cherche}"]`) || [...e.querySelectorAll("[title]")].some((x) => x.title === cherche) }), id).catch(() => null);
    if (vu?.id && attendu.test(vu.texte) && !vu.texte.includes(id.slice(-8))) return true;
    if (Date.now() > fin) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
}

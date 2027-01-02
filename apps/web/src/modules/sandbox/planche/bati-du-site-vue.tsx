/**
 * Contexte du site dans la Planche : section « Bâti du site » du panneau « Variantes » (GEO-007) et lignes « Ponts » de la
 * commande « Charger le contexte depuis l'emplacement » (GEO-034). Composants purs : la Planche applique les opérations, un
 * pas d'annulation chacune.
 */
import type { BatiDuSite, PontsLus } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

const accorde = (cle: "resume.masques" | "resume.base" | "masquer" | "reafficher", n: number, nom = "") => t(`planche.bati-site.${cle}-${n === 1 ? "1" : "n"}`, { n: String(n), nom });

export function SectionBatiDuSite({ bati, variante, lecture, onMasquer, onReafficher }: {
  bati: BatiDuSite; /** Nom de la variante active ; `null` : la base. */ variante: string | null; lecture: boolean; onMasquer: () => void; onReafficher: () => void;
}) {
  const evalue = bati.etat === "evalue" ? bati : null;
  const n = evalue?.coupent.length ?? 0;
  const resume = bati.masques > 0 && variante !== null ? accorde("resume.masques", bati.masques, variante)
    : !evalue ? t("planche.bati-site.resume.non-evalue")
      : variante === null ? accorde("resume.base", evalue.batiments)
        : t(`planche.bati-site.resume.coupent-${n === 0 ? "0" : n === 1 ? "1" : "n"}`, { n: String(n) });
  return (
    <details className="planche-bati-site" data-planche-bati-site={bati.masques}>
      <summary><b>{t("planche.bati-site.titre")}</b><span data-planche-bati-site-resume>{resume}</span></summary>
      {evalue && variante !== null && <>
        <div className="planche-bati-site-ligne"><span>{t("planche.bati-site.limite")}</span><span>{evalue.limites.map((l, i) => l ? <span key={i} translate="no">{i > 0 ? `, ${l}` : l}</span> : <span key={i}>{t("planche.bati-site.limite.sans-reference")}</span>)}</span></div>
        <div className="planche-bati-site-ligne"><span>{t("planche.bati-site.batiments")}</span><span>{evalue.batiments}</span></div>
        <div className="planche-bati-site-ligne"><span>{t("planche.bati-site.coupent")}</span><b data-planche-bati-site-coupent>{n}</b></div>
        {bati.masques > 0 && <div className="planche-bati-site-ligne"><span>{t("planche.bati-site.masques", { nom: variante })}</span><b data-planche-bati-site-masques>{bati.masques}</b></div>}
      </>}
      {bati.etat === "non-evalue" && <p className="inspecteur-aide" data-planche-bati-site-motif={bati.motif}>{t(`planche.bati-site.motif.${bati.motif}`)}</p>}
      {variante !== null && bati.masques === 0 && n > 0 && <button type="button" className="est-principal" disabled={lecture} onClick={onMasquer} data-planche-bati-site-masquer><IconeSandbox nom="masquerBati" />{accorde("masquer", n, variante)}</button>}
      {variante !== null && bati.masques > 0 && n > 0 && n !== bati.masques && <button type="button" disabled={lecture} onClick={onMasquer} data-planche-bati-site-recompter><IconeSandbox nom="masquerBati" />{t("planche.bati-site.recompter")}</button>}
      {variante !== null && bati.masques > 0 && <button type="button" className="est-principal" disabled={lecture} onClick={onReafficher} data-planche-bati-site-reafficher><IconeSandbox nom="reafficherBati" />{accorde("reafficher", bati.masques)}</button>}
      {variante !== null ? (bati.masques > 0 || n > 0) && <p className="inspecteur-aide">{t(bati.masques > 0 ? "planche.bati-site.note.apres" : "planche.bati-site.note.avant", { nom: variante })}</p>
        : evalue && <p className="inspecteur-aide">{t("planche.bati-site.note.base")}</p>}
    </details>
  );
}

/** Ponts lus avec la voirie : comptés, avec leur hauteur connue ou non évaluée. */
export function LignesPonts({ ponts }: { ponts: PontsLus }) {
  if (ponts.etat === "non-evalue") return <div>Ponts<span data-c3-ponts="non-evalue">Non évalué (la source ne dit pas quelles voies sont des ponts)</span></div>;
  const connues = ponts.ponts.filter((p) => p.hauteur.etat === "evaluee").length, sans = ponts.ponts.length - connues;
  return <>
    <div>Ponts lus<span data-c3-ponts={ponts.ponts.length}>{ponts.ponts.length}</span></div>
    {ponts.voiesMuettes > 0 && <div>Voies sans indication de pont<span>{ponts.voiesMuettes}</span></div>}
    {ponts.ponts.length > 0 && <>
      <div>Ponts à hauteur connue<span data-c3-ponts-connus>{connues}</span></div>
      <div>Ponts à hauteur non évaluée<span data-c3-ponts-non-evalues>{sans}</span></div>
      {sans > 0 && <p>Sans hauteur connue, le pont est tracé en tirets, à plat.</p>}
      <p>Tracés sur le relief, les ponts suivent le sol : leur hauteur n’est pas appliquée.</p>
    </>}
  </>;
}

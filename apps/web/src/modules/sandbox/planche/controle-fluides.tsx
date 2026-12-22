import { useEffect, useMemo, useRef } from "react";
import {
  bilanFluides, conduitsNonEvalues, controleFluides, entreeSandbox, fluidesDuModele, positionBout, traceConduit,
  type Fluides, type Modele, type PointFluide, type SectionFluide,
} from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";

const nombre = (n: number) => n.toLocaleString(LANGUE_INTERFACE, { maximumSignificantDigits: 15 });
function section(s: SectionFluide) {
  if (s.forme === "tuyau" && s.diametre !== null) return t("planche.fluides.controle.diametre") + " " + nombre(s.diametre) + " mm";
  if (s.forme === "gaine" && s.largeur !== null && s.hauteur !== null)
    return t("planche.fluides.controle.gaine", { largeur: nombre(s.largeur), hauteur: nombre(s.hauteur) });
  return t("planche.fluides.sansSection");
}

function longueur(m: number | null) {
  return m === null ? t("planche.fluides.sansPente") : m.toLocaleString(LANGUE_INTERFACE, { maximumFractionDigits: 3 }) + " m";
}

type Point = PointFluide & { z?: number | null };
export function ControleFluides({ modele, demande, cadrer }: {
  modele: Modele;
  demande: number;
  cadrer: (points: readonly Point[]) => void;
}) {
  const racine = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!demande) return;
    racine.current?.focus({ preventScroll: true });
    racine.current?.scrollIntoView({ block: "nearest" });
  }, [demande]);
  const f = fluidesDuModele(modele);
  const lignes = useMemo(() => bilanFluides(f, null).lignes, [f]);
  const constats = useMemo(() => controleFluides(modele), [modele]);
  return <section className="fadi-fluides" ref={racine} tabIndex={-1} data-controle-fluides="">
    <h3><Pictogramme picto={entreeSandbox("commande", "controle-fluides")!.pictogramme} /> {t("planche.fluides.controle.titre")}</h3>
    {f.reseaux.map(r => {
      const groupe = lignes.filter(l => l.reseau === r.id);
      const total = groupe.some(l => l.longueur === null) ? null : groupe.reduce((n, l) => n + l.longueur!, 0);
      return <article key={r.id}>
        <div><strong><i style={{ backgroundColor: r.couleur }} /> {r.nom}</strong> {r.nature}</div>
        <p>{t("planche.fluides.ecoulement")} {t(r.ecoulement ? "planche.fluides.oui" : "planche.fluides.non")}</p>
        <div><span>{t("planche.fluides.conduits")} {groupe.reduce((n, l) => n + l.nombre, 0)}</span>
          <span>{t("planche.fluides.longueur")} {longueur(total)}</span></div>
      </article>;
    })}
    {!f.equipements.length ? <p>{t("planche.fluides.controle.vide")}</p> :
      !constats.some(c => c.genre === "port-libre") && <p>{t("planche.fluides.controle.sansLibre")}</p>}
    {constats.length > 0 && <p>{t("planche.fluides.controle.aide")}</p>}
    {constats.map((c, i) => {
      let points: readonly Point[] = [];
      const details: string[] = [];
      if ("bout" in c) {
        const b = c.bout;
        const p = positionBout(f, b);
        if (p) points = [p];
        details.push("port" in b ? b.equipement + " / " + b.port : t("planche.fluides.controle.detail") + " " + b.piquage);
        if (c.genre === "sections-differentes") details.push(...new Set(c.sections.map(section)));
      } else if ("conduit" in c) {
        const conduit = f.conduits.find(x => x.id === c.conduit)!;
        points = traceConduit(f, conduit).chemin;
        details.push(f.reseaux.find(x => x.id === conduit.reseau)!.nom, c.conduit);
        if (c.genre === "pente-inconnue") details.unshift(t("planche.fluides.controle.pente"));
        if (c.genre === "contact-ambigu") details.unshift(t("planche.fluides.controle.contact"));
        if ("porteur" in c) details.push(c.porteur);
        if (c.genre === "contre-pente" && conduit.pente !== null) details.push("+" + nombre(conduit.pente) + " %");
      }
      if (c.genre === "coordination-absente") details.push(t("planche.fluides.controle.traversee"));
      const libelle = {
        "port-libre": "planche.fluides.controle.libre",
        "sections-differentes": "planche.fluides.controle.ecart",
        "section-inconnue": "planche.fluides.controle.absente",
        "pente-inconnue": "planche.fluides.controle.penteAbsente",
        "contre-pente": "planche.fluides.controle.pente",
        "contact-ambigu": "planche.fluides.controle.ambigu",
        traversee: "planche.fluides.controle.traversee",
        "coordination-absente": "planche.fluides.controle.coordination",
        "coordination-tronquee": "planche.fluides.controle.tronque",
        "geometrie-incomplete": "planche.fluides.controle.geometrie",
      } as const;
      return <article key={i} data-constat={c.genre}>
        <div><strong>{t(libelle[c.genre])}</strong>
          {points.length > 0 && <button type="button" onClick={() => cadrer(points)}>
            <Pictogramme picto={{ source: "tabler", nom: "focus-2", teinte: "camera" }} />
            {t("planche.fluides.controle.voir")}
          </button>}
        </div>
        {details.map((detail, j) => <p key={j}>{detail}</p>)}
      </article>;
    })}
  </section>;
}

export function NomenclatureFluides({ f, m }: { f: Fluides; m: Modele }) {
  const { lignes, tes } = bilanFluides(f, null);
  const nonEvalues = useMemo(() => conduitsNonEvalues(m), [m]);
  return <section className="fadi-fluides" data-nomenclature-fluides="">
    <h3>{t("planche.fluides.controle.liste")}</h3>
    {nonEvalues > 0 && <p data-fluides-non-evalues={nonEvalues}>
      {t(nonEvalues === 1 ? "planche.fluides.controle.nonEvalue" : "planche.fluides.controle.nonEvalues", { n: String(nonEvalues) })}
    </p>}
    {f.reseaux.map(r => {
      const groupe = lignes.filter(l => l.reseau === r.id);
      return groupe.length > 0 && <article key={r.id}>
        <div><strong>{r.nom}</strong><span>{t("planche.fluides.tes")} {tes.get(r.id) ?? 0}</span></div>
        {groupe.map((l, i) => <div key={i}>
          <strong>{section(l.section)}</strong>
          <span>{t("planche.fluides.conduits")} {l.nombre}</span>
          <span>{t("planche.fluides.longueur")} {longueur(l.longueur)}</span>
          <span>{t("planche.fluides.coudes")} {l.coudes}</span>
        </div>)}
      </article>;
    })}
  </section>;
}

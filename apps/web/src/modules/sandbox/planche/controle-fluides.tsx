import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  bilanFluides, conduitsNonEvalues, controleFluides, entreeSandbox, fluidesDuModele, nomObjet, nomPortFluide, positionBout, rangsFluides, traceConduit,
  type Fluides, type Modele, type PointFluide, type ReseauFluide, type SectionFluide,
} from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { SectionPliable } from "./section-pliable";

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

const resumeReseau = (n: number, total: number | null) =>
  t(n === 1 ? "planche.fluides.controle.reseau" : "planche.fluides.controle.reseaux", { n: String(n), longueur: longueur(total) });

function NomReseau({ r }: { r: ReseauFluide }) {
  return <><i style={{ backgroundColor: r.couleur }} /> <span translate="no">{r.nom}</span></>;
}

const LIBELLES = {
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
type ConstatControle = ReturnType<typeof controleFluides>[number];
/** Écarts constatés, signalés section pliée ; un contrôle qui n'a pas pu se faire n'est pas un écart. */
const ECARTS: ReadonlySet<ConstatControle["genre"]> = new Set(["sections-differentes", "contre-pente", "traversee"]);

function Constat({ c, modele, f, rangs, cadrer }: {
  c: ConstatControle; modele: Modele; f: Fluides; rangs: ReturnType<typeof rangsFluides>; cadrer: (points: readonly Point[]) => void;
}) {
  let points: readonly Point[] = [];
  let titre: ReactNode = null;
  const details: ReactNode[] = [];
  if ("bout" in c) {
    const b = c.bout;
    const p = positionBout(f, b);
    if (p) points = [p];
    titre = "port" in b
      ? t("planche.fluides.nom.equipement", { n: String(rangs.equipements.get(b.equipement) ?? ""), port: nomPortFluide(f, b.equipement, b.port) })
      : t("planche.fluides.nom.raccord", { n: String(rangs.raccords.get(b.piquage) ?? "") });
    if (c.genre === "sections-differentes") details.push(...new Set(c.sections.map(section)));
  } else if ("conduit" in c) {
    const conduit = f.conduits.find(x => x.id === c.conduit)!;
    points = traceConduit(f, conduit).chemin;
    titre = t("planche.fluides.nom.conduit", { n: String(rangs.conduits.get(c.conduit) ?? "") });
    details.push(<span translate="no">{f.reseaux.find(x => x.id === conduit.reseau)!.nom}</span>);
    if (c.genre === "contact-ambigu") details.push(t("planche.fluides.controle.contact"));
    if ("porteur" in c) {
      const nom = nomObjet(modele, c.porteur);
      details.push(nom ? <span translate="no">{nom}</span> : t("planche.fluides.nom.porteur"));
    }
    if (c.genre === "contre-pente" && conduit.pente !== null) details.push("+" + nombre(conduit.pente) + " %");
  } else details.push(t("planche.fluides.controle.traversee"));
  return <article data-constat={c.genre}>
    <div>{titre && <strong>{titre}</strong>}
      {points.length > 0 && <button type="button" onClick={() => cadrer(points)}>
        <Pictogramme picto={{ source: "tabler", nom: "focus-2", teinte: "camera" }} />
        {t("planche.fluides.controle.voir")}
      </button>}
    </div>
    {details.map((detail, j) => <p key={j}>{detail}</p>)}
  </article>;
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
  const groupes = [...new Set(constats.map(c => c.genre))];
  const contexte = { modele, f, rangs: rangsFluides(f), cadrer };
  return <section className="fadi-fluides" ref={racine} tabIndex={-1} data-controle-fluides="">
    {!demande && <h3><Pictogramme picto={entreeSandbox("commande", "controle-fluides")!.pictogramme} /> {t("planche.fluides.controle.titre")}</h3>}
    {f.reseaux.map(r => {
      const groupe = lignes.filter(l => l.reseau === r.id);
      const total = groupe.some(l => l.longueur === null) ? null : groupe.reduce((n, l) => n + l.longueur!, 0);
      const n = groupe.reduce((x, l) => x + l.nombre, 0);
      return <SectionPliable key={r.id} nom={`fluides-reseau-${r.id}`} titre={<NomReseau r={r} />} resume={resumeReseau(n, total)}>
        <p translate="no">{r.nature}</p>
        <p>{t("planche.fluides.ecoulement")} {t(r.ecoulement ? "planche.fluides.oui" : "planche.fluides.non")}</p>
        <p>{t("planche.fluides.conduits")} {n}</p>
        <p>{t("planche.fluides.longueur")} {longueur(total)}</p>
      </SectionPliable>;
    })}
    {!f.equipements.length ? <p>{t("planche.fluides.controle.vide")}</p> :
      !constats.some(c => c.genre === "port-libre") && <p>{t("planche.fluides.controle.sansLibre")}</p>}
    {constats.length > 0 && <p>{t("planche.fluides.controle.aide")}</p>}
    {groupes.map(genre => {
      const siens = constats.filter(c => c.genre === genre);
      return <SectionPliable key={genre} nom={`fluides-${genre}`} titre={t(LIBELLES[genre])} alerte={ECARTS.has(genre)}
        resume={t(siens.length === 1 ? "planche.fluides.controle.constat" : "planche.fluides.controle.constats", { n: String(siens.length) })}>
        {siens.map((c, i) => <Constat key={i} c={c} {...contexte} />)}
      </SectionPliable>;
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
      if (!groupe.length) return null;
      const total = groupe.some(l => l.longueur === null) ? null : groupe.reduce((n, l) => n + l.longueur!, 0);
      return <SectionPliable key={r.id} nom={`nomenclature-fluides-${r.id}`} titre={<NomReseau r={r} />}
        resume={resumeReseau(groupe.reduce((n, l) => n + l.nombre, 0), total)}>
        <p>{t("planche.fluides.tes")} {tes.get(r.id) ?? 0}</p>
        {groupe.map((l, i) => <article key={i}>
          <strong>{section(l.section)}</strong>
          <p>{t("planche.fluides.conduits")} {l.nombre}</p>
          <p>{t("planche.fluides.longueur")} {longueur(l.longueur)}</p>
          <p>{t("planche.fluides.coudes")} {l.coudes}</p>
        </article>)}
      </SectionPliable>;
    })}
  </section>;
}

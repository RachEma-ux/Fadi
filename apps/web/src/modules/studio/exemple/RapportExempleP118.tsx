import type { CodeRefusDalleP118, CodeRefusPoteauP118, CroisementBaieP118, ElementNonRepresenteP118, MotifRampeNonEvalueeP118, RapportFacadeP118, RapportPoteauxP118 } from "@parcours/atelier-model/studio-exemples";
import { AnomaliesContour } from "../AnomaliesContour";
import { SectionPliee } from "../analyse-sites/SectionPliee";
import type { StudioExempleRapport } from "../../../lib/api";
import { LANGUE, LOCALE } from "../../../lib/i18n";
import { elementAffiche, texteNonAffichees } from "./non-representes";
import { LIBELLES_REFUS_DALLES, LIBELLES_REFUS_POTEAUX, MESSAGES_EXEMPLE_STUDIO as messages, MOTIFS_RAMPE_NON_EVALUEE } from "./messages";
import "./rapport-exemple.css";

const FAMILLE_DALLE = "paths · floor-slab";
const AIRE = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const LONGUEUR = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 });
const metres = (v: number) => messages.metres.replace("{0}", LONGUEUR.format(v));
const compte = (n: number, un: string, plusieurs: string) => (n > 1 ? plusieurs : un).replace("{0}", String(n));
const valeurs = (liste: (number | null)[]) => [...new Set(liste.filter((v): v is number => v !== null))].sort((a, b) => a - b);

/** Dalles de source (conversion 4, LOD-S2) : bilan replié par défaut, résumé d’une ligne sous le titre, détail par niveau replié. */
function BilanDalles({ niveaux }: { niveaux: StudioExempleRapport["niveaux"] }) {
  const parNiveau = niveaux.flatMap((n) => (n.rapport.dalles ? [{ n, d: n.rapport.dalles }] : []));
  if (!parNiveau.length) return null;
  const total = (champ: "converties" | "refusees" | "vides" | "videsConvertis" | "planSeul") => parNiveau.reduce((s, { d }) => s + d[champ], 0);
  const dalles = parNiveau.flatMap(({ n, d }) => d.dalles.map((x) => ({ niveauId: n.niveauId, niveau: n.nom, ...x })));
  const representation = valeurs(dalles.map((x) => x.epaisseurRepresentation));
  const declarees = valeurs(dalles.map((x) => x.epaisseurDeclaree)).filter((v) => !representation.includes(v));
  const anormales = dalles.flatMap((x) => (x.anomalies ? [{ ...x, anomalies: x.anomalies }] : []));
  const resume = [
    compte(total("converties"), messages.resumeDalle, messages.resumeDalles),
    compte(total("videsConvertis"), messages.resumeVide, messages.resumeVides),
    compte(total("refusees"), messages.resumeRefusee, messages.resumeRefusees),
    ...(anormales.length ? [compte(anormales.length, messages.resumeContour, messages.resumeContours)] : []),
  ].join(" · ");
  return (
    <details data-studio-dalles-source>
      <summary><span>{messages.dalles}</span> <span data-studio-dalles-resume>{resume}</span></summary>
      <dl>
        <div><dt>{messages.dallesReprises}</dt><dd data-studio-dalles-converties>{total("converties")}</dd></div>
        <div><dt>{messages.videsReportes}</dt><dd data-studio-dalles-vides>{total("videsConvertis")}</dd></div>
        {total("vides") > total("videsConvertis") && <div><dt>{messages.videsNonReportes}</dt><dd data-studio-dalles-vides-non-reportes>{total("vides") - total("videsConvertis")}</dd></div>}
        <div><dt>{messages.dallesRefusees}</dt><dd data-studio-dalles-refusees>{total("refusees")}</dd></div>
        {anormales.length > 0 && (
          <div data-studio-dalles-anomalies={anormales.length}>
            <dt>{messages.contoursAnomalie}</dt>
            <dd>
              {anormales.map((x) => <div key={`${x.niveauId}·${x.id}`}><span translate="no">{x.niveau}</span> (<code translate="no">{x.id}</code>) : <AnomaliesContour a={x.anomalies} /></div>)}
              <small>{messages.motifContoursAnomalie}</small>
            </dd>
          </div>
        )}
        {total("planSeul") > 0 && <div><dt>{messages.planSeul}</dt><dd>{total("planSeul")}</dd></div>}
        <div><dt>{messages.epaisseurStructurelle}</dt><dd>{messages.nonEvalue}</dd></div>
        {representation.length > 0 && <div><dt>{messages.epaisseurRepresentation}</dt><dd data-studio-dalles-representation>{representation.map(metres).join(", ")}</dd></div>}
        {declarees.length > 0 && (
          <div data-studio-dalles-epaisseur-declaree>
            <dt>{messages.epaisseurDeclaree}</dt>
            <dd>{declarees.map(metres).join(", ")}<br /><small>{messages.motifEpaisseurDeclaree}</small></dd>
          </div>
        )}
        <div><dt>{messages.materiau}</dt><dd>{messages.nonEvalue}</dd></div>
        <div><dt>{messages.quantitesStructurelles}</dt><dd>{messages.nonEvalue}</dd></div>
        <div><dt>{messages.source}</dt><dd>{messages.modelNatif}</dd></div>
      </dl>
      {dalles.length > 0 && (
        <details data-studio-dalles-par-niveau>
          <summary><span>{messages.dallesParNiveau}</span> <span data-studio-dalles-par-niveau-resume>{compte(parNiveau.filter(({ d }) => d.dalles.length > 0).length, messages.resumeNiveau, messages.resumeNiveaux)}</span></summary>
          <table>
            <thead><tr>
              <th scope="col">{messages.colNiveau}</th><th scope="col">{messages.colDalle}</th><th scope="col">{messages.colSommets}</th>
              <th scope="col">{messages.colVides}</th><th scope="col">{messages.colAireContour}</th><th scope="col">{messages.colAireNette}</th>
            </tr></thead>
            <tbody>
              {dalles.map((x) => (
                <tr key={`${x.niveauId}·${x.id}`} data-studio-dalle={x.id}>
                  <td translate="no">{x.niveau}</td><td><code translate="no">{x.id}</code></td><td>{x.sommets}</td><td>{x.vides.length}</td>
                  <td>{AIRE.format(x.aireContour)}</td><td data-studio-dalle-aire-nette>{AIRE.format(x.aireNette)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>{messages.legendeAires}</p>
        </details>
      )}
    </details>
  );
}

/** Refus de source identifiés (poteaux, dalles) : libellé du code et identifiant natif quand il est documenté. */
function ListeRefus({ refus, libelle, autre, aria }: {
  refus: StudioExempleRapport["niveaux"][number]["rapport"]["refus"];
  libelle: (code: CodeRefusPoteauP118 | CodeRefusDalleP118 | undefined) => string | undefined; autre: string; aria: string;
}) {
  if (!refus.length) return null;
  return (
    <ul aria-label={aria}>
      {refus.map(({ code, sourceId, repere }, i) => (
        <li key={`${sourceId ?? repere ?? code}-${i}`}>
          <span>{libelle(code) || autre}</span>
          {(sourceId ?? repere) && <> <code translate="no">{sourceId ?? repere}</code></>}
        </li>
      ))}
    </ul>
  );
}

/** « 1,94 m » reste sur une ligne : l’espace entre un nombre et son unité devient insécable, à l’affichage seulement. */
const uniteInsecable = (nom: string) => nom.replace(/(\d) (m²?)(?![\p{L}\d])/gu, "$1\u00a0$2");

/** Espaces déclarés (conversion 7) : données du programme sans contour ; tracés du plan nommés par leur code, aires comparées. */
function BilanLocaux({ niveaux }: { niveaux: StudioExempleRapport["niveaux"] }) {
  const parNiveau = niveaux.flatMap((n) => (n.rapport.locaux ? [{ n, l: n.rapport.locaux }] : []));
  if (!parNiveau.length) return null;
  const total = (champ: "repris" | "refuses" | "airesDeclarees" | "sansTrace" | "airesEnEcart") => parNiveau.reduce((s, { l }) => s + l[champ], 0);
  const resume = [
    compte(total("repris"), messages.resumeLocal, messages.resumeLocaux),
    compte(total("sansTrace"), messages.resumeSansTrace, messages.resumeSansTrace),
    compte(total("refuses"), messages.resumeLocalRefuse, messages.resumeLocauxRefuses),
  ].join(" · ");
  return (
    <details data-studio-locaux-source>
      <summary><span>{messages.locaux}</span> <span data-studio-locaux-resume>{resume}</span> <span data-studio-locaux-ecarts>{compte(total("airesEnEcart"), messages.resumeAireEnEcart, messages.resumeAiresEnEcart)}</span></summary>
      <dl>
        <div><dt>{messages.locauxEnregistres}</dt><dd data-studio-locaux-repris>{total("repris")}</dd></div>
        <div><dt>{messages.airesDeclarees}</dt><dd data-studio-locaux-aires>{total("airesDeclarees")}</dd></div>
        <div><dt>{messages.locauxSansTrace}</dt><dd data-studio-locaux-sans-trace>{total("sansTrace")}</dd></div>
        <div><dt>{messages.locauxRefuses}</dt><dd data-studio-locaux-refuses>{total("refuses")}</dd></div>
        <div><dt>{messages.contourLocaux}</dt><dd>{messages.nonEvalue}<br /><small>{messages.motifContourLocaux}</small></dd></div>
        <div><dt>{messages.source}</dt><dd>{messages.modelNatif}</dd></div>
      </dl>
      <details data-studio-locaux-par-niveau>
        <summary><span>{messages.locauxParNiveau}</span> <span data-studio-locaux-par-niveau-resume>{compte(parNiveau.length, messages.resumeNiveau, messages.resumeNiveaux)}</span></summary>
        <table>
          <thead><tr>
            <th scope="col">{messages.colCode}</th><th scope="col">{messages.colEspace}</th>
            <th scope="col">{messages.colAireDeclaree}</th><th scope="col">{messages.colTraces}</th>
          </tr></thead>
          {parNiveau.map(({ n, l }) => (
            <tbody key={n.niveauId}>
              <tr><th scope="rowgroup" colSpan={4} translate="no">{n.nom}</th></tr>
              {l.locaux.map((x) => (
                <tr key={x.id} data-studio-local={x.id}>
                  <td><code translate="no">{x.code}</code></td><td translate="no">{uniteInsecable(x.nom)}</td>
                  <td data-studio-local-aire>{x.aireDeclaree === null ? messages.nonEvalue : AIRE.format(x.aireDeclaree)}</td>
                  <td data-studio-local-traces>{x.traces.length || messages.aucunTrace}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </details>
    </details>
  );
}

function BilanPoteaux({ niveaux }: { niveaux: StudioExempleRapport["niveaux"] }) {
  const bilans = niveaux.flatMap(({ rapport }) => rapport.poteaux ? [rapport.poteaux] : []);
  // Une somme partielle ne donne pas le bilan de l’étude entière.
  const complet = bilans.length > 0 && bilans.length === niveaux.length;
  const total = (champ: keyof RapportPoteauxP118) => complet
    ? bilans.reduce((nombre, bilan) => nombre + bilan[champ], 0)
    : messages.nonEvalue;
  const hauteursNonEvaluees = total("hauteursNonEvaluees");
  const convertis = total("convertis"), refuses = total("refuses");
  // Résumé d’une ligne : sans bilan complet, « Non évalué » une fois, jamais une somme partielle.
  const resume = typeof convertis === "number" && typeof refuses === "number"
    ? `${compte(convertis, messages.resumePoteau, messages.resumePoteaux)} · ${compte(refuses, messages.resumeRefuse, messages.resumeRefuses)}`
    : messages.nonEvalue;
  return (
    <details data-studio-poteaux-source>
      <summary><span>{messages.poteaux}</span> <span data-studio-poteaux-resume>{resume}</span></summary>
      <dl>
        <div><dt>{messages.enregistres}</dt><dd data-studio-poteaux-convertis>{total("convertis")}</dd></div>
        <div><dt>{messages.sections}</dt><dd data-studio-poteaux-sections>{total("sectionsNonEvaluees")}</dd></div>
        <div><dt>{messages.hauteursDeclarees}</dt><dd data-studio-poteaux-hauteurs>{total("hauteursDeclarees")}</dd></div>
        {hauteursNonEvaluees !== 0 && <div><dt>{messages.hauteursNonEvaluees}</dt><dd>{hauteursNonEvaluees}</dd></div>}
        <div><dt>{messages.refuses}</dt><dd data-studio-poteaux-refuses>{total("refuses")}</dd></div>
        <div><dt>{messages.materiau}</dt><dd>{messages.nonEvalue}</dd></div>
        <div><dt>{messages.source}</dt><dd>{messages.modelNatif}</dd></div>
      </dl>
    </details>
  );
}

/** Désignation lisible d'une baie : « Fenêtre 12 (F02) » ; l'identifiant complet est donné à part, en petit. */
function designationBaie(id: string, repere: string | null): string {
  const m = /-(doors|windows)-(\d+)$/.exec(id);
  const nom = m ? (m[1] === "doors" ? messages.porte : messages.fenetre).replace("{0}", m[2]!) : null;
  return nom ? (repere ? `${nom} (${repere})` : nom) : repere ?? messages.baie;
}
/** Désignation lisible du mur ou du poteau croisant, avec le nom et le type écrits par la source. */
function designationPar({ famille, nom, type }: CroisementBaieP118["par"]): string {
  if (famille === "columns") return messages.poteau;
  if (!nom) return type ?? messages.mur;
  return type && !nom.toLowerCase().includes(type.toLowerCase()) && !/^garde-corps/i.test(nom) ? `${type} ${nom}` : nom;
}
/**
 * Références du modèle (identifiants EX118-…) d'une liste de baies ou de portes : repliées à part, en petit, chacune
 * dans son propre code ; le texte courant n'en montre aucune. Seuls le nom d'étage et les codes viennent de la source :
 * la désignation (« Fenêtre 12 ») est un libellé d'écran, traduit.
 */
function ReferencesModele({ lignes }: { lignes: { cle: string; etage: string; designation: string; ids: string[] }[] }) {
  if (lignes.length === 0) return null;
  return (
    <div data-studio-facade-references>
      <SectionPliee titre={messages.referencesModele} resume={compte(lignes.length, messages.resumeReference, messages.resumeReferences)}>
        <ul className="rapport-facade-id">
          {lignes.map((l) => (
            <li key={l.cle}><span translate="no">{l.etage}</span> · {l.designation} : {l.ids.map((id, i) => <span key={`${i}-${id}`}>{i > 0 && " · "}<code translate="no">{id}</code></span>)}</li>
          ))}
        </ul>
      </SectionPliee>
    </div>
  );
}

/** Un élément non représenté : section pliée, libellés d'écran, couleur en pastille, longs textes dans leur langue. */
function ElementNonRepresente({ element }: { element: ElementNonRepresenteP118 }) {
  const a = elementAffiche(element, LANGUE);
  return (
    <div data-studio-facade-element={element.rubrique}>
      <SectionPliee titre={<span translate="no">{a.titre}</span>} resume={a.resume}>
        <dl translate="no">
          {a.lignes.map((l) => (
            <div key={l.cle}><dt>{l.libelle}</dt><dd>{l.couleur
              ? <span className="rapport-facade-couleur"><span className="rapport-facade-pastille" style={{ background: l.couleur }} aria-hidden="true" /><small>{l.valeur}</small></span>
              : l.valeur}</dd></div>
          ))}
        </dl>
        {a.textes.map((t) => <div key={t.cle} className="rapport-facade-texte"><h6 translate="no">{t.libelle}</h6><p translate="no">{t.texte}</p></div>)}
        {a.nonAffichees > 0 && <p className="rapport-facade-non-affichees" translate="no" data-studio-facade-non-affichees={a.nonAffichees}>{texteNonAffichees(a.nonAffichees, LANGUE)}</p>}
      </SectionPliee>
    </div>
  );
}

/**
 * Contrôle de la rampe sur l'étude : évalué s'il a été fait sur au moins un niveau ; sinon le motif (déclaration
 * manquante, aucun niveau à l'altitude de départ, ou rapport sans ce contrôle). Jamais « aucune » sans contrôle.
 */
function controleRampe(facades: RapportFacadeP118[]): { evalue: true } | { evalue: false; motif: string } {
  const etats = facades.map((f) => (f as Partial<RapportFacadeP118>).rampe ?? null);
  if (etats.some((e) => e?.etat === "controle")) return { evalue: true };
  const nonEvalue = etats.find((e): e is { etat: "non-evalue"; motif: MotifRampeNonEvalueeP118 } => e?.etat === "non-evalue");
  if (nonEvalue) return { evalue: false, motif: MOTIFS_RAMPE_NON_EVALUEE[nonEvalue.motif] ?? messages.motifRampeInconnu };
  if (etats.length > 0 && etats.every((e) => e?.etat === "autre-niveau")) return { evalue: false, motif: messages.motifRampeAutreNiveau };
  return { evalue: false, motif: messages.motifRampeAbsentDuRapport };
}

/**
 * Façades du projet retenu (conversion 6), en sections pliées du Studio : source et statut, puis baies croisées par
 * étage, portes sur la rampe, portes près de la fosse et éléments non représentés. Signalés, jamais corrigés.
 */
function BilanFacade({ niveaux }: { niveaux: StudioExempleRapport["niveaux"] }) {
  const parNiveau = niveaux.flatMap(({ nom, rapport }) => rapport.facade ? [{ nom, facade: rapport.facade as RapportFacadeP118 }] : []);
  if (parNiveau.length === 0) return null;
  const premiere = parNiveau[0]!.facade;
  // Source lue dans le fichier retenu versé ; absente (non lue, ou rapport antérieur) : « Non évalué ».
  const source = premiere.source && typeof premiere.source === "object" ? premiere.source : null;
  const statut = source ? premiere.statut ?? null : null;
  const nonRepresentes = source && Array.isArray(premiere.nonRepresentes) ? premiere.nonRepresentes : null;
  const motifs = parNiveau.reduce((n, { facade }) => n + facade.roles.length, 0);
  const etages = parNiveau.filter(({ facade }) => facade.croisements.length > 0);
  const croisements = etages.reduce((n, { facade }) => n + facade.croisements.length, 0);
  // Rampe non contrôlée : « Non évalué » avec le motif, jamais un zéro inventé.
  const rampe = controleRampe(parNiveau.map(({ facade }) => facade));
  const rampeEvaluee = rampe.evalue;
  const motifRampe = rampe.evalue ? null : rampe.motif;
  const conflits = rampeEvaluee ? parNiveau.flatMap(({ nom, facade }) => (facade.conflitsRampe ?? []).map((c) => ({ nom, ...c }))) : [];
  const proches = rampeEvaluee ? parNiveau.flatMap(({ nom, facade }) => (facade.prochesFosse ?? []).map((c) => ({ nom, ...c }))) : [];
  // Résumé plié court (tient à 390 px) ; le texte complet ouvre la section.
  const resume = [
    compte(croisements, messages.courtCroisement, messages.courtCroisements),
    ...(conflits.length ? [compte(conflits.length, messages.resumeConflitRampe, messages.resumeConflitsRampe)] : []),
    ...(nonRepresentes ? [compte(nonRepresentes.length, messages.courtNonRepresente, messages.courtNonRepresentes)] : []),
  ].join(" · ");
  const Complet = ({ texte }: { texte: string }) => <p className="rapport-facade-complet">{texte}</p>;
  const ligneRampe = (c: (typeof conflits)[number], gabarit: string) => (
    <><span translate="no">{c.nom}</span> · {designationBaie(c.baieId, c.repere)} · {gabarit.replace("{0}", metres(c.distanceBord))}</>
  );
  const reference = (nom: string, baieId: string, repere: string | null, ids: string[]) => ({ cle: `${nom}-${ids.join("-")}`, etage: nom, designation: designationBaie(baieId, repere), ids });
  return (
    <div data-studio-facade-source>
      <SectionPliee titre={messages.facade} resume={resume}>
        <dl>
          <div><dt>{messages.source}</dt><dd data-studio-facade-origine>{source
            ? <><span translate="no">{source.proposition}</span>{source.revision !== null && <> · {messages.revisionSource.replace("{0}", String(source.revision))}</>}</>
            : messages.nonEvalue}</dd></div>
          <div><dt>{messages.statutSource}</dt><dd data-studio-facade-statut>{statut ? <span translate="no">{statut}</span> : messages.nonEvalue}</dd></div>
          <div><dt>{messages.motifsEcrits}</dt><dd data-studio-facade-motifs>{motifs}</dd></div>
        </dl>
        <div className="as-sections-pliees">
          <div data-studio-facade-croisements>
            <SectionPliee titre={messages.titreCroisements.replace("{0}", String(croisements))} resume={croisements ? compte(etages.length, messages.courtEtage, messages.courtEtages) : messages.aucunCroisement}>
              {etages.map(({ nom, facade }) => (
                <section key={nom}>
                  <h5 translate="no">{nom}</h5>
                  <ul>
                    {facade.croisements.map((c, i) => (
                      <li key={`${i}-${c.baieId}-${c.par.id}`} data-studio-facade-croisement={c.baieId}>
                        {designationBaie(c.baieId, c.repere)} {messages.croiseePar.replace("{0}", designationPar(c.par))} · {messages.distanceCentre.replace("{0}", metres(Math.abs(c.distanceCentre)))}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <ReferencesModele lignes={etages.flatMap(({ nom, facade }) => facade.croisements.map((c) => reference(nom, c.baieId, c.repere, [c.baieId, c.par.id])))} />
            </SectionPliee>
          </div>
          <div data-studio-facade-conflits-rampe>
            <SectionPliee titre={messages.titreConflitsRampe.replace("{0}", !rampeEvaluee ? messages.nonEvalue : conflits.length ? String(conflits.length) : messages.aucune)} resume={motifRampe ?? messages.courtRegleRampe}>
              <Complet texte={messages.resumeRegleRampe} />
              {!rampeEvaluee ? <p data-studio-facade-rampe-non-evaluee>{messages.nonEvalueMotif.replace("{0}", motifRampe!)}</p> : conflits.length ? (
                <ul>{conflits.map((c) => <li key={`${c.nom}-${c.baieId}`} data-studio-facade-conflit-rampe={c.baieId}>{ligneRampe(c, messages.conflitRampeDistance)}</li>)}</ul>
              ) : <p>{messages.aucunConflitRampe}</p>}
              <ReferencesModele lignes={conflits.map((c) => reference(c.nom, c.baieId, c.repere, [c.baieId]))} />
            </SectionPliee>
          </div>
          <div data-studio-facade-proches-fosse>
            <SectionPliee titre={messages.titreProchesFosse.replace("{0}", !rampeEvaluee ? messages.nonEvalue : proches.length ? String(proches.length) : messages.aucune)} resume={motifRampe ?? messages.courtProchesFosse}>
              <Complet texte={messages.resumeProchesFosse} />
              {!rampeEvaluee ? <p>{messages.nonEvalueMotif.replace("{0}", motifRampe!)}</p> : proches.length ? (
                <ul>{proches.map((c) => <li key={`${c.nom}-${c.baieId}`} data-studio-facade-proche-fosse={c.baieId}>{ligneRampe(c, messages.procheFosseDistance)}</li>)}</ul>
              ) : <p>{messages.aucuneProcheFosse}</p>}
              <ReferencesModele lignes={proches.map((c) => reference(c.nom, c.baieId, c.repere, [c.baieId]))} />
            </SectionPliee>
          </div>
          <div data-studio-facade-non-representes>
            <SectionPliee titre={messages.titreNonRepresentes.replace("{0}", nonRepresentes ? String(nonRepresentes.length) : messages.nonEvalue)}
              resume={nonRepresentes ? messages.courtNonRepresentesListe : messages.sourceNonLue}>
              <Complet texte={messages.completNonRepresentes} />
              {nonRepresentes
                ? <div className="rapport-facade-elements">{nonRepresentes.map((x, i) => <ElementNonRepresente key={i} element={x} />)}</div>
                : <p>{messages.nonEvalueMotif.replace("{0}", messages.sourceNonLue)}</p>}
            </SectionPliee>
          </div>
        </div>
      </SectionPliee>
    </div>
  );
}

export function RapportExempleP118({ rapport }: { rapport: StudioExempleRapport }) {
  // Le rapport de conversion 3 introduit les poteaux de source.
  const historique = rapport.version < 3;
  const absents = rapport.niveaux.reduce((n, x) => n + x.rapport.absents.reduce((m, a) => m + a.nombre, 0), 0);
  return (
    <details data-studio-exemple-rapport>
      <summary>{historique ? messages.rapportHistorique.replace("{0}", String(absents)) : messages.rapport}</summary>
      {!historique && <BilanPoteaux niveaux={rapport.niveaux} />}
      {!historique && <BilanLocaux niveaux={rapport.niveaux} />}
      {!historique && <BilanDalles niveaux={rapport.niveaux} />}
      {!historique && <BilanFacade niveaux={rapport.niveaux} />}
      {rapport.niveaux.map((n, rang) => {
        const refusPoteaux = historique ? [] : n.rapport.refus.filter((refus) => refus.famille === "columns");
        // Dalles refusées (LOD-S2) : identifiant de la dalle, et celui du vide en cause quand il y en a un.
        const refusDalles = n.rapport.refus.filter((r) => r.famille === FAMILLE_DALLE || r.famille === `${FAMILLE_DALLE} · holes`).map((r) => ({ ...r, sourceId: r.sourceId ?? r.id }));
        const refusAutres = n.rapport.refus.length - refusPoteaux.length - refusDalles.length;
        return (
          <section key={`${rang}-${n.niveauId}`} data-studio-exemple-niveau={n.niveauId}>
            <h4 translate="no">{n.nom}</h4>
            {n.rapport.absents.length ? (
              <ul>
                {n.rapport.absents.map((a, i) => (
                  <li key={`${i}-${a.famille}`} translate={historique || a.origine?.famille !== "columns" ? "no" : undefined}>
                    <code translate="no">{a.famille}</code> × {a.nombre} — <span>{a.raison}</span>
                  </li>
                ))}
              </ul>
            ) : <p>{messages.aucunAbsent}</p>}
            {refusAutres > 0 && <p>{messages.nombreRefus.replace("{0}", String(refusAutres))}</p>}
            <ListeRefus refus={refusPoteaux} aria={messages.refuses} autre={messages.refusAutre}
              libelle={(code) => (code && code in LIBELLES_REFUS_POTEAUX ? LIBELLES_REFUS_POTEAUX[code as CodeRefusPoteauP118] : undefined)} />
            <ListeRefus refus={refusDalles} aria={messages.dallesRefusees} autre={messages.refusDalleAutre}
              libelle={(code) => (code && code in LIBELLES_REFUS_DALLES ? LIBELLES_REFUS_DALLES[code as CodeRefusDalleP118] : undefined)} />
          </section>
        );
      })}
    </details>
  );
}

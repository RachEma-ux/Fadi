/**
 * Ontologie mécanique (P2-2, T01) : les outils Pièce, Assemblage et Liaison vivent dans l'inspecteur comme les autres
 * outils (sélection → paramètres → validation), les fiches des objets mécaniques dans la fiche d'objet ; aucun écran,
 * aucun ruban. Le solveur tourne dans le réducteur (navigateur et serveur) : la fiche montre son diagnostic.
 */
import { useEffect, useRef, useState } from "react";
import { DDL_LIAISON, doublonDeReference, inertieAssemblage, inertiePiece, LIBELLES_LIAISON, liaisonsDe, numerosAssemblages, PILOTAGE, piecesDe, piecesDeReference, premierObstacle, referencePrise, sousAssemblagesDe, trajectoire, TYPES_LIAISON, type Commande, type ModeleAtelier, type Occurrence, type OccurrenceQuelconque, type TypeLiaison, accord } from "@parcours/atelier-model";
import { etatUi, type EtatUi } from "../etat-ui";
import { citer } from "../../../../lib/i18n";
import { nombreEcrit, volumeEcrit } from "./libelles-champs";
import { lireNombre } from "../../../../lib/non-evalue";
import { AjouterPieces } from "./modification/AjouterPieces";
import type { Envoyer } from "./modification/ModifierObjet";

const fmt = nombreEcrit;
const SOURCES = ["solide-exact", "solide", "poteau", "bloc-occurrence", "piece-mecanique"];
const nomDe = (o: OccurrenceQuelconque) => ((o.params as unknown as { nom?: string | null }).nom ?? null) || o.id;
type OnCommandes = ((commandes: Commande[], label: string) => void) | undefined;

function assemblagesDuNiveau(etat: ModeleAtelier, niveauId: string | null): Occurrence<"assemblage">[] {
  return (Object.values(etat.objets) as OccurrenceQuelconque[]).filter((o): o is Occurrence<"assemblage"> => o.classe === "assemblage" && (!niveauId || o.niveauId === niveauId)).sort((a, b) => a.params.nom.localeCompare(b.params.nom, "fr"));
}

/** Outil Pièce mécanique (DA-10-01) : chaque solide sélectionné devient une pièce, posée dans l'assemblage choisi. */
export function OutilPieceMecanique({ etat, ui, readOnly, onCommandes }: { etat: ModeleAtelier; ui: EtatUi; readOnly: boolean; onCommandes?: OnCommandes }) {
  const sources = ui.selection.map((id) => etat.objets[id]).filter((o): o is OccurrenceQuelconque => !!o && SOURCES.includes(o.classe));
  const assemblages = assemblagesDuNiveau(etat, ui.niveauId);
  const poser = (k: string, v: unknown) => etatUi.set((u) => ({ parametresOutil: { ...u.parametresOutil, [k]: v } }));
  const assemblageId = (ui.parametresOutil["assemblagePiece"] as string | undefined) ?? "";
  const materiau = (ui.parametresOutil["materiauPiece"] as string | undefined) ?? "";
  const fixe = ui.parametresOutil["pieceFixe"] === true;
  const creer = () => {
    if (!onCommandes || !sources.length) return;
    const commandes: Commande[] = sources.map((o) => ({ type: "pieceMecanique.creer", params: { sourceId: o.id, nom: nomDe(o), ...(assemblageId ? { assemblageId } : {}), ...(materiau.trim() ? { materiau: materiau.trim() } : {}), fixe } }));
    onCommandes(commandes, sources.length === 1 ? `Pièce ${nomDe(sources[0]!)}` : `${sources.length} pièces mécaniques`);
  };
  return (
    <section className="outil-mecanique" aria-label="Pièce mécanique" data-outil-piece>
      <p className="inspecteur-aide">Sélectionnez un ou plusieurs solides (exacts, extrudés, poteaux) : chacun devient une pièce dont la géométrie est copiée de sa source (la source reste un objet du dessin).</p>
      {sources.length === 0 ? <p className="inspecteur-alerte" role="note" data-piece-message>Aucune source dans la sélection : choisissez un solide exact, un solide, un poteau ou une pièce.</p> : <p className="inspecteur-meta" data-piece-pret>{accord(sources.length, "source")} : {sources.map(nomDe).join(", ")}</p>}
      <div className="champ">
        <label htmlFor="outil-assemblagePiece">Assemblage</label>
        <select id="outil-assemblagePiece" value={assemblageId} onChange={(e) => poser("assemblagePiece", e.target.value)}>
          <option value="">Aucun (pièce libre)</option>
          {assemblages.map((a) => <option key={a.id} value={a.id}>{a.params.nom}</option>)}
        </select>
      </div>
      <div className="champ">
        <label htmlFor="outil-materiauPiece">Matériau (déclaré)</label>
        <input id="outil-materiauPiece" value={materiau} maxLength={80} placeholder="nom seulement, aucune propriété inventée" onChange={(e) => poser("materiauPiece", e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </div>
      <label className="case"><input type="checkbox" checked={fixe} data-piece-fixe onChange={(e) => poser("pieceFixe", e.target.checked)} /> Pièce fixe (bâti de l'assemblage)</label>
      <div className="boutons">
        <button type="button" data-piece-creer disabled={readOnly || !onCommandes || !sources.length} onClick={creer}>Créer la pièce</button>
      </div>
    </section>
  );
}

/** Outil Assemblage (DA-10-06 / 07) : un assemblage au centre de la sélection (ou de la vue), avec les pièces sélectionnées. */
export function OutilAssemblage({ etat, ui, readOnly, onCommandes }: { etat: ModeleAtelier; ui: EtatUi; readOnly: boolean; onCommandes?: OnCommandes }) {
  const [nom, setNom] = useState("");
  const [numero, setNumero] = useState("");
  const pieces = ui.selection.filter((id) => etat.objets[id]?.classe === "piece-mecanique" && !(etat.objets[id] as Occurrence<"piece-mecanique">).params.assemblageId);
  const creer = () => {
    if (!onCommandes || !ui.niveauId) return;
    const sel = ui.selection.map((id) => etat.objets[id]).filter((o): o is OccurrenceQuelconque => !!o);
    const pts = sel.flatMap((o) => (o.classe === "piece-mecanique" || o.classe === "solide-exact" ? o.params.emprise : o.classe === "assemblage" ? [o.params.position] : []));
    const position = pts.length ? { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length, frame: "local" as const, unit: "m" as const } : { x: Math.round(ui.vue.cx * 100) / 100, y: Math.round(ui.vue.cy * 100) / 100, frame: "local" as const, unit: "m" as const };
    onCommandes([{ type: "assemblage.creer", params: { niveauId: ui.niveauId, nom: nom.trim() || "Assemblage", numero: numero.trim() || null, position, pieces } }], `Assemblage ${nom.trim() || "Assemblage"}`);
    setNom(""); setNumero("");
  };
  return (
    <section className="outil-mecanique" aria-label="Assemblage" data-outil-assemblage>
      <p className="inspecteur-aide">Un assemblage porte un repère (position, angle), ses pièces et leurs liaisons ; les pièces sélectionnées y entrent, posées là où elles sont.</p>
      <div className="champ"><label htmlFor="outil-nomAssemblage">Nom</label><input id="outil-nomAssemblage" value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-assemblage-nom /></div>
      <div className="champ"><label htmlFor="outil-numeroAssemblage">Numéro</label><input id="outil-numeroAssemblage" value={numero} maxLength={40} placeholder="préfixe de numérotation" onChange={(e) => setNumero(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></div>
      <p className="inspecteur-meta">{accord(pieces.length, "pièce libre sélectionnée", "pièces libres sélectionnées")}</p>
      <div className="boutons"><button type="button" data-assemblage-creer disabled={readOnly || !onCommandes || !ui.niveauId} onClick={creer}>Créer l'assemblage</button></div>
    </section>
  );
}

/** Vecteur en cours de saisie : une case vide vaut `null`, jamais 0. */
type VecteurSaisi = { x: number | null; y: number | null; z: number | null };

const V = ({ id, libelle, valeur, onChange }: { id: string; libelle: string; valeur: VecteurSaisi; onChange: (v: VecteurSaisi) => void }) => (
  <div className="champ champ-vecteur">
    <label htmlFor={`${id}-x`}>{libelle}</label>
    <span className="vecteur">
      {(["x", "y", "z"] as const).map((k) => (
        <input key={k} id={`${id}-${k}`} type="number" step="any" aria-label={`${libelle} ${k}`} value={valeur[k] ?? ""} onChange={(e) => onChange({ ...valeur, [k]: lireNombre(e.target.value) })} onKeyDown={(e) => e.stopPropagation()} />
      ))}
    </span>
  </div>
);

/** Outil Liaison (DA-10-08 / 09) : deux pièces du même assemblage, un type, les références locales, la valeur pilotée. */
export function OutilLiaison({ etat, ui, readOnly, onCommandes }: { etat: ModeleAtelier; ui: EtatUi; readOnly: boolean; onCommandes?: OnCommandes }) {
  const pieces = ui.selection.map((id) => etat.objets[id]).filter((o): o is Occurrence<"piece-mecanique"> => o?.classe === "piece-mecanique");
  const type = (ui.parametresOutil["typeLiaison"] as TypeLiaison | undefined) ?? "pivot";
  const poser = (k: string, v: unknown) => etatUi.set((u) => ({ parametresOutil: { ...u.parametresOutil, [k]: v } }));
  const vec = (k: string, d: VecteurSaisi) => (ui.parametresOutil[k] as VecteurSaisi | undefined) ?? d;
  const refs = { pa: vec("liaisonPa", { x: 0, y: 0, z: 0 }), da: vec("liaisonDa", { x: 0, y: 0, z: 1 }), ea: vec("liaisonEa", { x: 1, y: 0, z: 0 }), pb: vec("liaisonPb", { x: 0, y: 0, z: 0 }), db: vec("liaisonDb", { x: 0, y: 0, z: 1 }), eb: vec("liaisonEb", { x: 1, y: 0, z: 0 }) };
  const valeurSaisie = ui.parametresOutil["valeurLiaison"] as number | null | undefined;
  const valeur = valeurSaisie === undefined ? 0 : valeurSaisie;
  const pilotage = PILOTAGE[type];
  let message: string | null = null;
  if (pieces.length !== 2) message = "Sélectionnez exactement deux pièces mécaniques (Maj + clic).";
  else if (!pieces[0]!.params.assemblageId || pieces[0]!.params.assemblageId !== pieces[1]!.params.assemblageId) message = "Les deux pièces doivent appartenir au même assemblage.";
  else if (Object.values(refs).some((v) => v.x === null || v.y === null || v.z === null) || (pilotage && valeur === null)) message = "Valeur non évaluée : une case de la liaison est vide.";
  const creer = () => {
    if (!onCommandes || message) return;
    const [a, b] = pieces as [Occurrence<"piece-mecanique">, Occurrence<"piece-mecanique">];
    onCommandes([{ type: "liaison.creer", params: { type, a: a.id, b: b.id, ...refs, ...(pilotage ? { valeur } : {}) } }], `${LIBELLES_LIAISON[type]} ${a.params.nom} / ${b.params.nom}`);
  };
  return (
    <section className="outil-mecanique" aria-label="Liaison" data-outil-liaison>
      <div className="champ">
        <label htmlFor="outil-typeLiaison">Liaison</label>
        <select id="outil-typeLiaison" value={type} onChange={(e) => poser("typeLiaison", e.target.value)}>
          {TYPES_LIAISON.map((t) => <option key={t} value={t}>{LIBELLES_LIAISON[t]} ({DDL_LIAISON[t]} ddl)</option>)}
        </select>
      </div>
      <p className="inspecteur-aide">Références dans le repère de chaque pièce : point, axe (direction principale), direction secondaire (angle ou guidage). La première pièce sélectionnée est A, la seconde B.</p>
      {message ? <p className="inspecteur-alerte" role="note" data-liaison-message>{message}</p> : <p className="inspecteur-meta" data-liaison-pret>A : {pieces[0]!.params.nom} · B : {pieces[1]!.params.nom}</p>}
      <details className="inspecteur-proprietes">
        <summary>Références géométriques</summary>
        <V id="outil-liaisonPa" libelle="Point A" valeur={refs.pa} onChange={(v) => poser("liaisonPa", v)} />
        <V id="outil-liaisonDa" libelle="Axe A" valeur={refs.da} onChange={(v) => poser("liaisonDa", v)} />
        <V id="outil-liaisonEa" libelle="Direction A" valeur={refs.ea} onChange={(v) => poser("liaisonEa", v)} />
        <V id="outil-liaisonPb" libelle="Point B" valeur={refs.pb} onChange={(v) => poser("liaisonPb", v)} />
        <V id="outil-liaisonDb" libelle="Axe B" valeur={refs.db} onChange={(v) => poser("liaisonDb", v)} />
        <V id="outil-liaisonEb" libelle="Direction B" valeur={refs.eb} onChange={(v) => poser("liaisonEb", v)} />
      </details>
      {pilotage && (
        <div className="champ">
          <label htmlFor="outil-valeurLiaison">{pilotage.libelle} ({pilotage.unite === "deg" ? "°" : "m"})</label>
          <input id="outil-valeurLiaison" type="number" step="any" value={valeur ?? ""} onChange={(e) => poser("valeurLiaison", lireNombre(e.target.value))} onKeyDown={(e) => e.stopPropagation()} data-liaison-valeur />
        </div>
      )}
      <div className="boutons"><button type="button" data-liaison-creer disabled={readOnly || !onCommandes || !!message} onClick={creer}>Créer la liaison</button></div>
    </section>
  );
}

/**
 * Référence de la pièce (DA-10-13) : unique dans le projet, révision et origine déclarées ; les pièces identiques qui
 * portent la même référence changent ensemble.
 */
function ReferencePiece({ o, etat, readOnly, onCommandes }: { o: Occurrence<"piece-mecanique">; etat: ModeleAtelier; readOnly: boolean; onCommandes?: OnCommandes }) {
  const catalogues = Object.values(etat.definitions).filter((d) => d.classe === "catalogue").sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const provenance = o.params.provenance;
  const [reference, setReference] = useState(o.params.reference ?? "");
  const [revision, setRevision] = useState(o.params.revision ?? "");
  const [origine, setOrigine] = useState<"" | "conception" | "catalogue">(provenance?.type ?? "");
  const [catalogueId, setCatalogueId] = useState(provenance?.type === "catalogue" ? provenance.catalogueId : (catalogues[0]?.id ?? ""));
  const [designation, setDesignation] = useState(provenance?.type === "catalogue" ? provenance.designation : "");
  const ref = reference.trim();
  const prise = ref ? referencePrise(etat, o, ref) : null;
  const rangement = (x: Occurrence<"piece-mecanique">) => { const a = x.params.assemblageId ? etat.objets[x.params.assemblageId] : undefined; return `${citer(x.params.nom)}${a?.classe === "assemblage" ? ` (${a.params.nom})` : ""}`; };
  // Doublon d'un ancien projet : signalé tant que la référence reste celle-là, sans empêcher le reste.
  const doublon = ref === (o.params.reference ?? "") ? doublonDeReference(etat, o) : null;
  const identiques = piecesDeReference(etat, o).length;
  const fige = readOnly || !onCommandes;
  const complete = !!ref && !prise && (origine !== "catalogue" || (!!catalogueId && !!designation.trim()));
  const enregistrer = () => {
    if (fige || !complete) return;
    onCommandes?.([{ type: "pieceMecanique.modifier", params: { id: o.id, params: {
      reference: ref, revision: revision.trim() || null,
      provenance: origine === "catalogue" ? { type: "catalogue", catalogueId, designation: designation.trim() } : origine === "conception" ? { type: "conception" } : null,
    } } }], `${o.params.nom} : référence ${ref}`);
  };
  const id = `ref-${o.id}`;
  // La raison du refus vient à l'écran avec le champ, dès la saisie : le panneau défile, pas la personne.
  const raison = useRef<HTMLParagraphElement>(null);
  const refusSaisi = prise && ref !== (o.params.reference ?? "") ? prise.id : null;
  useEffect(() => {
    if (refusSaisi) raison.current?.scrollIntoView({ block: "nearest" });
  }, [refusSaisi]);
  return (
    <fieldset className="editeur-section reference-piece" data-reference-piece>
      <legend>Référence de la pièce</legend>
      <div className="champ"><label htmlFor={id}>Référence</label><input id={id} value={reference} maxLength={80} placeholder="non numérotée" disabled={fige} aria-invalid={!!prise} aria-describedby={prise ? `${id}-refus` : undefined} onChange={(e) => setReference(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") enregistrer(); }} data-piece-reference-saisie /></div>
      {prise && (
        <p ref={raison} className="inspecteur-alerte" role="alert" id={`${id}-refus`} data-piece-reference-refus>
          <span translate="no">{prise.params.reference}</span> <span>est déjà la référence de</span> <span translate="no">{rangement(prise)}</span>. <span>Choisissez une autre référence.</span>
        </p>
      )}
      {doublon && <p className="inspecteur-aide" data-piece-reference-doublon><span>Une pièce différente porte aussi cette référence :</span> <span translate="no">{rangement(doublon)}</span>.</p>}
      <div className="champ"><label htmlFor={`${id}-rev`}>Révision</label><input id={`${id}-rev`} value={revision} maxLength={40} placeholder="non renseignée" disabled={fige} onChange={(e) => setRevision(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") enregistrer(); }} data-piece-revision /></div>
      <div className="champ"><label htmlFor={`${id}-ori`}>Origine</label>
        <select id={`${id}-ori`} value={origine} disabled={fige} onChange={(e) => setOrigine(e.target.value as typeof origine)} data-piece-origine>
          <option value="">Non renseignée</option>
          <option value="conception">Conception</option>
          <option value="catalogue" disabled={!catalogues.length && origine !== "catalogue"}>{catalogues.length ? "Catalogue du projet" : "Catalogue du projet (aucun importé)"}</option>
        </select>
      </div>
      {origine === "catalogue" && (
        <>
          <div className="champ"><label htmlFor={`${id}-cat`}>Catalogue</label><select id={`${id}-cat`} value={catalogueId} disabled={fige} onChange={(e) => setCatalogueId(e.target.value)} data-piece-catalogue>{catalogues.map((c) => <option key={c.id} value={c.id} translate="no">{c.nom}</option>)}</select></div>
          <div className="champ"><label htmlFor={`${id}-des`}>Désignation</label><input id={`${id}-des`} value={designation} placeholder="telle qu'écrite dans le catalogue" disabled={fige} onChange={(e) => setDesignation(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") enregistrer(); }} data-piece-designation /></div>
        </>
      )}
      <div className="boutons"><button type="button" disabled={fige || !complete} onClick={enregistrer} data-piece-reference-enregistrer>Enregistrer</button></div>
      <p className="inspecteur-aide" data-piece-identiques><span>Une référence désigne une seule pièce dans le projet.</span>{identiques > 1 && <> <span>{`${accord(identiques, "pièce identique porte", "pièces identiques portent")} celle-ci : elles changent ensemble.`}</span></>}</p>
    </fieldset>
  );
}

export function FichePieceMecanique({ o, etat, readOnly = true, onCommandes }: { o: Occurrence<"piece-mecanique">; etat: ModeleAtelier; readOnly?: boolean; onCommandes?: OnCommandes }) {
  const asm = o.params.assemblageId ? etat.objets[o.params.assemblageId] : undefined;
  const [mv, setMv] = useState(o.params.masseVolumique ? String(o.params.masseVolumique.valeur) : "");
  const [source, setSource] = useState(o.params.masseVolumique?.source ?? "");
  const inertie = inertiePiece(etat, o);
  const mvNombre = Number(mv.replace(",", "."));
  const declarer = () => {
    if (!onCommandes) return;
    if (!mv.trim()) { onCommandes([{ type: "pieceMecanique.modifier", params: { id: o.id, params: { masseVolumique: null } } }], `${o.params.nom} : masse volumique retirée`); return; }
    if (!Number.isFinite(mvNombre) || mvNombre <= 0 || !source.trim()) return;
    onCommandes([{ type: "pieceMecanique.modifier", params: { id: o.id, params: { masseVolumique: { valeur: mvNombre, source: source.trim() } } } }], `${o.params.nom} : masse volumique ${mvNombre} kg/m³`);
  };
  const liaisons = (Object.values(etat.objets) as OccurrenceQuelconque[]).filter((l): l is Occurrence<"liaison"> => l.classe === "liaison" && (l.params.a === o.id || l.params.b === o.id));
  const p = o.params.pose;
  const angle = (Math.hypot(p.rx, p.ry, p.rz) * 180) / Math.PI;
  return (
    <div className="fiche-mecanique" data-fiche-piece>
      <ReferencePiece key={JSON.stringify([o.params.reference, o.params.revision, o.params.provenance])} o={o} etat={etat} readOnly={readOnly} onCommandes={onCommandes} />
      <dl className="inspecteur-champs">
        <div className="champ"><dt>Numéro</dt><dd data-piece-numero>{o.params.numero === null ? "non numérotée" : `${asm ? `${numerosAssemblages(etat).get(asm.id)}.` : ""}${o.params.numero}`}</dd></div>
        <div className="champ"><dt>Assemblage</dt><dd>{asm && asm.classe === "assemblage" ? <span translate="no">{asm.params.nom}</span> : "aucun (pièce libre)"}{o.params.fixe ? " · fixe" : ""}</dd></div>
        <div className="champ"><dt>Matériau</dt><dd>{o.params.materiau ?? "non évalué"}</dd></div>
        <div className="champ"><dt>Volume</dt><dd data-piece-volume>{o.params.volume === null ? "non évalué" : `${volumeEcrit(o.params.volume)} m³`}</dd></div>
        <div className="champ"><dt>Masse</dt><dd data-piece-masse>{inertie.masse === null ? "non évaluée (aucune masse volumique sourcée)" : `${fmt(inertie.masse, 2)} kg (${o.params.masseVolumique!.valeur} kg/m³, ${o.params.masseVolumique!.source})`}</dd></div>
        <div className="champ"><dt>Centre de volume</dt><dd>({fmt(inertie.centre[0])} ; {fmt(inertie.centre[1])} ; {fmt(inertie.centre[2])}) m</dd></div>
        <div className="champ"><dt>Inertie au centre</dt><dd data-piece-inertie>{inertie.inertie ? `Ixx ${volumeEcrit(inertie.inertie[0]!)} · Iyy ${volumeEcrit(inertie.inertie[4]!)} · Izz ${volumeEcrit(inertie.inertie[8]!)} kg·m²` : `géométrique seulement : ${fmt(inertie.inertieGeometrique[0]!, 4)} · ${fmt(inertie.inertieGeometrique[4]!, 4)} · ${fmt(inertie.inertieGeometrique[8]!, 4)} m⁵`}</dd></div>
        <div className="champ"><dt>Pose</dt><dd data-piece-pose>({fmt(p.x)} ; {fmt(p.y)} ; {fmt(p.z)}) m · {fmt(angle, 1)}°</dd></div>
        <div className="champ"><dt>Source</dt><dd>{o.params.sourceId ?? "—"}{o.params.empreinteBrep ? <> · brep <code>{o.params.empreinteBrep}</code></> : null}</dd></div>
        <div className="champ"><dt>Liaisons</dt><dd>{liaisons.length ? liaisons.map((l) => `${LIBELLES_LIAISON[l.params.type]} (${l.id})`).join(", ") : "aucune"}</dd></div>
      </dl>
      <fieldset className="editeur-section" data-piece-masse-volumique>
        <legend>Masse volumique déclarée (kg/m³) et sa source</legend>
        <div className="champ"><label htmlFor={`mv-${o.id}`}>Masse volumique (kg/m³ ; vide : non évaluée)</label><input id={`mv-${o.id}`} inputMode="decimal" value={mv} disabled={readOnly || !onCommandes} onChange={(e) => setMv(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-piece-mv /></div>
        <div className="champ"><label htmlFor={`mvs-${o.id}`}>Source (fiche matière, norme citée…)</label><input id={`mvs-${o.id}`} value={source} maxLength={160} disabled={readOnly || !onCommandes} onChange={(e) => setSource(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-piece-mv-source /></div>
        <div className="boutons"><button type="button" data-piece-mv-appliquer disabled={readOnly || !onCommandes || (!!mv.trim() && (!Number.isFinite(mvNombre) || mvNombre <= 0 || !source.trim()))} onClick={declarer}>Déclarer</button></div>
        <p className="inspecteur-aide">Aucune densité n'est connue du code : sans valeur sourcée, masse et inertie massique restent « non évaluées ».</p>
      </fieldset>
      <p className="inspecteur-aide">Géométrie copiée de sa source : elle se refait par une nouvelle pièce, jamais par un paramètre ; la pose vient du solveur quand une liaison la tient.</p>
    </div>
  );
}

export function FicheAssemblage({ o, etat, readOnly, onCommandes }: { o: Occurrence<"assemblage">; etat: ModeleAtelier; readOnly: boolean; onCommandes?: Envoyer }) {
  const pieces = piecesDe(etat, o.id);
  const liaisons = liaisonsDe(etat, o.id);
  const numeros = numerosAssemblages(etat);
  const numero = numeros.get(o.id)!;
  // Ni lui-même ni ce qu'il contient : un assemblage ne se contient pas.
  const contenants = [...numeros].filter(([id, n]) => id !== o.id && !n.startsWith(`${numero}.`));
  const nomAssemblage = (id: string) => (etat.objets[id] as Occurrence<"assemblage">).params.nom;
  const sous = sousAssemblagesDe(etat, o.id);
  return (
    <div className="fiche-mecanique" data-fiche-assemblage>
      <dl className="inspecteur-champs">
        <div className="champ"><dt>Numéro</dt><dd data-assemblage-numero><strong>{numero}</strong></dd></div>
        <div className="champ"><dt><label htmlFor={`dans-${o.id}`}>Contenu dans</label></dt><dd>
          <select id={`dans-${o.id}`} value={o.params.parentId ?? ""} disabled={readOnly || !onCommandes} data-assemblage-parent
            onChange={(e) => onCommandes?.([{ type: "assemblage.modifier", params: { id: o.id, params: { parentId: e.target.value || null } } }], e.target.value ? `Ranger ${o.params.nom} dans ${nomAssemblage(e.target.value)}` : `Sortir ${o.params.nom} de son assemblage`)}>
            <option value="">Aucun</option>
            {contenants.map(([id, n]) => <option key={id} value={id} translate="no">{n} · {nomAssemblage(id)}</option>)}
          </select></dd></div>
        <div className="champ"><dt>Pièces contenues</dt><dd data-assemblage-pieces>{pieces.length}{pieces.length ? ` : ${pieces.map((p) => `${p.params.numero !== null ? `${p.params.numero}. ` : ""}${p.params.nom}`).join(", ")}` : ""}</dd></div>
        {sous.length > 0 && <div className="champ"><dt>Sous-assemblages</dt><dd translate="no" data-assemblage-sous>{sous.map((a) => `${numeros.get(a.id)} · ${a.params.nom}`).join(", ")}</dd></div>}
        <div className="champ"><dt>Liaisons</dt><dd>{liaisons.length}</dd></div>
        <div className="champ"><dt>Diagnostic du solveur</dt><dd data-assemblage-diagnostic>{o.params.diagnostic ?? "aucune liaison"}</dd></div>
        <div className="champ"><dt>Repère</dt><dd>({fmt(o.params.position.x)} ; {fmt(o.params.position.y)}) m · {fmt(o.params.angle.value, 2)}° · z {fmt(o.params.z)} m</dd></div>
        <InertieAssemblageLigne etat={etat} id={o.id} />
      </dl>
      {onCommandes && <AjouterPieces key={`pieces-${o.id}`} o={o} etat={etat} desactive={readOnly} onCommandes={onCommandes} />}
      {liaisons.length > 0 && <dl className="inspecteur-champs">{liaisons.map((l) => <PilotageLiaison key={l.id} l={l} etat={etat} readOnly={readOnly} onCommandes={onCommandes} />)}</dl>}
      <AnimationAssemblage key={`anim-${o.id}`} liaisons={liaisons} etat={etat} />
      <div className="boutons">
        <button type="button" data-assemblage-numeroter disabled={readOnly || !onCommandes || !pieces.length} onClick={() => onCommandes?.([{ type: "assemblage.numeroter", params: { id: o.id } }], `Numéroter ${o.params.nom}`)}>Numéroter les pièces</button>
      </div>
      <p className="inspecteur-aide">Nomenclature : mode Documents → tableau « Nomenclature des assemblages » ; éclaté : vue axonométrique avec l'option « éclaté » sur cet assemblage.</p>
    </div>
  );
}

function PilotageLiaison({ l, etat, readOnly, onCommandes }: { l: Occurrence<"liaison">; etat: ModeleAtelier; readOnly: boolean; onCommandes?: OnCommandes }) {
  const pilotage = PILOTAGE[l.params.type];
  const [valeur, setValeur] = useState(String(l.params.valeur ?? 0));
  const a = etat.objets[l.params.a], b = etat.objets[l.params.b];
  const appliquer = () => {
    const v = lireNombre(valeur);
    if (v === null || !onCommandes) return;
    onCommandes([{ type: "liaison.piloter", params: { id: l.id, valeur: v } }], `${LIBELLES_LIAISON[l.params.type]} : ${pilotage?.libelle.toLowerCase() ?? "valeur"} ${v}`);
  };
  return (
    <div className="champ" data-liaison={l.id}>
      <dt>{LIBELLES_LIAISON[l.params.type]} {a ? nomDe(a) : l.params.a} / {b ? nomDe(b) : l.params.b}</dt>
      <dd>
        {pilotage ? (
          <>
            <input type="number" step="any" aria-label={`${pilotage.libelle} de la liaison ${l.id}`} value={valeur} disabled={readOnly || !onCommandes} onChange={(e) => setValeur(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") appliquer(); }} data-liaison-pilotage />
            <span> {pilotage.unite === "deg" ? "°" : "m"} </span>
            <button type="button" disabled={readOnly || !onCommandes || lireNombre(valeur) === null} data-liaison-appliquer onClick={appliquer}>Appliquer</button>
          </>
        ) : <span>{l.params.ddl} ddl</span>}
        <span className="nav-detail"> · {l.params.etat ?? "non résolue"}</span>
      </dd>
    </div>
  );
}

function InertieAssemblageLigne({ etat, id }: { etat: ModeleAtelier; id: string }) {
  const a = inertieAssemblage(etat, id);
  if (!a.pieces.length) return null;
  return (
    <div className="champ"><dt>Masse et inertie</dt><dd data-assemblage-inertie>{a.masse === null ? `non évaluées (masse volumique manquante : ${accord(a.nonEvaluees.length, "pièce")})` : `${fmt(a.masse, 2)} kg · centre (${fmt(a.centreDeMasse![0])} ; ${fmt(a.centreDeMasse![1])} ; ${fmt(a.centreDeMasse![2])}) m · Izz ${fmt(a.inertie![8]!, 3)} kg·m²`}</dd></div>
  );
}

/** Depuis la fiche de l'assemblage (les liaisons n'ont pas de niveau : on les anime d'ici) : une liaison pilotable au choix. */
function AnimationAssemblage({ liaisons, etat }: { liaisons: Occurrence<"liaison">[]; etat: ModeleAtelier }) {
  const pilotables = liaisons.filter((l) => !!PILOTAGE[l.params.type]);
  const [id, setId] = useState(pilotables[0]?.id ?? "");
  const l = pilotables.find((x) => x.id === id) ?? pilotables[0];
  if (!l) return null;
  return (
    <div data-animation-assemblage>
      {pilotables.length > 1 && (
        <div className="champ"><label htmlFor={`anim-liaison-${l.id}`}>Liaison animée</label>
          <select id={`anim-liaison-${l.id}`} value={l.id} onChange={(e) => setId(e.target.value)} data-animation-liaison-choix>{pilotables.map((x) => <option key={x.id} value={x.id}>{LIBELLES_LIAISON[x.params.type]} {x.id}</option>)}</select>
        </div>
      )}
      <AnimationLiaison key={`anim-${l.id}`} o={l} etat={etat} />
    </div>
  );
}

/** Animation d'un mécanisme (DA-17-04, 05, 06) : trajectoire dérivée d'une liaison pilotée (rien n'est écrit), analyse de mouvement, course libre. */
function AnimationLiaison({ o, etat }: { o: Occurrence<"liaison">; etat: ModeleAtelier }) {
  const pilotage = PILOTAGE[o.params.type];
  const [de, setDe] = useState(String(o.params.valeur ?? 0));
  const [a, setA] = useState(String((o.params.valeur ?? 0) + (pilotage?.unite === "deg" ? 90 : 0.5)));
  const [nombre, setNombre] = useState("7");
  const [pas, setPas] = useState(0);
  const [resultat, setResultat] = useState<ReturnType<typeof trajectoire> | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  if (!pilotage) return null;
  const calculer = () => {
    try { setResultat(trajectoire(etat, o.id, Number(de.replace(",", ".")), Number(a.replace(",", ".")), Number(nombre), { collisions: true })); setPas(0); setErreur(null); }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)); setResultat(null); }
  };
  const obstacle = resultat ? premierObstacle(resultat) : null;
  const courant = resultat?.pas[pas];
  // Aperçu : emprises des pièces au pas courant (repère du niveau), trajectoire des centres en pointillé.
  const emprises = courant ? Object.entries(courant.emprises) : [];
  const tous = resultat ? resultat.pas.flatMap((p) => Object.values(p.emprises).flat()) : [];
  const xs = tous.map((q) => q.x), ys = tous.map((q) => q.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const marge = Math.max(0.2, (Math.max(x1 - x0, y1 - y0) || 1) * 0.1);
  return (
    <fieldset className="editeur-section" data-animation-liaison>
      <legend>Animation du mécanisme</legend>
      <div className="champ"><label htmlFor={`anim-de-${o.id}`}>De ({pilotage.unite === "deg" ? "°" : "m"})</label><input id={`anim-de-${o.id}`} inputMode="decimal" value={de} onChange={(e) => setDe(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-animation-de /></div>
      <div className="champ"><label htmlFor={`anim-a-${o.id}`}>À ({pilotage.unite === "deg" ? "°" : "m"})</label><input id={`anim-a-${o.id}`} inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-animation-a /></div>
      <div className="champ"><label htmlFor={`anim-n-${o.id}`}>Pas (2 à 200)</label><input id={`anim-n-${o.id}`} inputMode="numeric" value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></div>
      <div className="boutons"><button type="button" data-animation-calculer onClick={calculer}>Calculer la trajectoire</button></div>
      {erreur && <p className="inspecteur-alerte" role="alert">{erreur}</p>}
      {resultat && courant && (
        <>
          <p className="inspecteur-meta" data-animation-bilan>
            {resultat.pas.length} pas · {accord(resultat.echecs.length, "non résolu", "non résolus")} · {obstacle ? `premier obstacle au pas ${obstacle.indice + 1} (${fmt(obstacle.valeur, 2)} ${pilotage.unite === "deg" ? "°" : "m"})${obstacle.objets ? ` : ${obstacle.objets.join(" × ")}` : ""}` : "course libre sur toute la plage"}
          </p>
          <div className="champ"><label htmlFor={`anim-pas-${o.id}`}>Pas courant : {pas + 1} — valeur {fmt(courant.valeur, 2)} {pilotage.unite === "deg" ? "°" : "m"}</label>
            <input id={`anim-pas-${o.id}`} type="range" min={0} max={resultat.pas.length - 1} step={1} value={pas} onChange={(e) => setPas(Number(e.target.value))} data-animation-pas />
          </div>
          <svg className="animation-apercu" viewBox={`${x0 - marge} ${-(y1 + marge)} ${x1 - x0 + 2 * marge} ${y1 - y0 + 2 * marge}`} role="img" aria-label="Aperçu de la trajectoire" data-animation-apercu>
            {resultat.pas.map((p, i) => Object.entries(p.emprises).map(([id, e]) => <polygon key={`${i}-${id}`} points={e.map((q) => `${q.x},${-q.y}`).join(" ")} fill="none" stroke="#8c96a0" strokeOpacity={0.35} strokeWidth={0.01} />))}
            {emprises.map(([id, e]) => <polygon key={id} points={e.map((q) => `${q.x},${-q.y}`).join(" ")} fill={courant.collisions.some((c) => c.objets.includes(id)) ? "#c0504d" : "#4f8fb3"} fillOpacity={0.5} stroke="#2f3f4f" strokeWidth={0.02} data-animation-piece={id} />)}
          </svg>
          {courant.collisions.length > 0 && <p className="inspecteur-alerte" role="note" data-animation-collisions>{courant.collisions.map((c) => `${c.objets.join(" × ")} : ${volumeEcrit(c.volume, 4)} m³`).join(" ; ")}</p>}
          <p className="inspecteur-aide">Dérivé : rien n'est écrit au modèle ; les volumes communs sont signalés, jamais corrigés.</p>
        </>
      )}
    </fieldset>
  );
}

export function FicheLiaison({ o, etat, readOnly, onCommandes }: { o: Occurrence<"liaison">; etat: ModeleAtelier; readOnly: boolean; onCommandes?: OnCommandes }) {
  return (
    <div className="fiche-mecanique" data-fiche-liaison>
      <dl className="inspecteur-champs">
        <div className="champ"><dt>Type</dt><dd>{LIBELLES_LIAISON[o.params.type]} · {accord(o.params.ddl, "ddl restant", "ddl restants")}</dd></div>
        <div className="champ"><dt>État</dt><dd data-liaison-etat>{o.params.etat ?? "non résolue"}</dd></div>
        <PilotageLiaison l={o} etat={etat} readOnly={readOnly} onCommandes={onCommandes} />
      </dl>
      <AnimationLiaison key={`anim-${o.id}`} o={o} etat={etat} />
    </div>
  );
}

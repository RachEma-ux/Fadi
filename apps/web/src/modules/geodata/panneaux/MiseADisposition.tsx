/**
 * T12-3 · onglet « Mettre à disposition » du panneau Données (maquette v2 visée le 22.12.2026) : jeu de contexte pour
 * Studio 05. Gabarit, bornage, couches avec leur résumé d'une ligne (détail plié), explication d'un dépassement et ses
 * trois gestes, enregistrement à révision attendue (409). Les comptes viennent du serveur et sont relus à chaque
 * changement de bornage ou de filtre ; un compte inconnu est « Non évalué », jamais zéro. Aucune donnée ici : gabarits,
 * jeux et comptes sont lus par l'API.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  coteMaxAuCentre, coucheCandidate, etatCoucheJeu, gabaritsProposes, LIMITES_LECTURE_EMPRISE, preremplirJeu, resumeJeu, validerJeu,
  type CentreContexte, type CompteObjets, type CoucheJeu, type EtatCoucheJeu, type GabaritContexte, type GesteDepassement, type GeometrieSite, type OrigineCentre,
} from "@parcours/geodata-model";
import { apiContexte, ErreurGeoData, type JeuContexteRecu, type ResumeJeuContexteRecu } from "../client";
import {
  anneauBornage, centreChoisi, cleCompte, compteDeReponse, filtreSaisi, ICONES_GESTES, libelleBornage, LIBELLES_GESTES, nombreFr,
  plafondReleve, refusRelever, resumeBornage, resumeCouche, texteDepassement, texteResumeJeu,
} from "../jeu-contexte-ops";
import { IconeTabler } from "./IconeTabler";

const ICONES_GEOMETRIE = { ligne: "road", polygone: "building", point: "world" } as const;

function Sommaire(p: { icone?: Parameters<typeof IconeTabler>[0]["nom"]; titre: string; resume: string; avant?: ReactNode }) {
  return (
    <summary className="gd-jeu-sommaire">
      <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
      {p.avant}
      <span className="gd-jeu-texte">
        <span className="gd-jeu-titre">{p.icone && <IconeTabler nom={p.icone} />}{p.titre}</span>
        <span className="gd-discret">{p.resume}</span>
      </span>
    </summary>
  );
}

export function MiseADisposition(p: {
  /** Site confirmé (SU-3) : l'emplacement du site sert de centre ; sans site, seul le centre de la vue est proposé. */
  site: GeometrieSite | null;
  vue: { lon: number; lat: number };
  sitePriveActif: boolean;
  /** Bornage tracé sur la carte (masqué à l'export) ; `null` le retire. */
  onBornage(anneau: readonly (readonly [number, number])[] | null): void;
}) {
  const [entrees, setEntrees] = useState<unknown[] | null>(null);
  const [gabarits, setGabarits] = useState<GabaritContexte[]>([]);
  const [jeux, setJeux] = useState<ResumeJeuContexteRecu[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const [conflit, setConflit] = useState<JeuContexteRecu | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Jeu en cours d'édition (brouillon local) ; `id` / `revision` nuls tant qu'il n'est pas enregistré.
  const [ouvert, setOuvert] = useState<{ id: string; revision: number } | null>(null);
  const [nom, setNom] = useState("Jeu de contexte");
  const [gabaritId, setGabaritId] = useState<string | null>(null);
  const [origine, setOrigine] = useState<OrigineCentre>(p.site ? "site" : "vue");
  const [cote, setCote] = useState("1000");
  // Centre figé au choix de l'origine (ou lu du jeu ouvert) : déplacer la carte ne relance aucun compte.
  const [centre, setCentre] = useState<CentreContexte | null>(() => centreChoisi(p.site ? "site" : "vue", p.site, p.vue));
  const [couches, setCouches] = useState<CoucheJeu[]>([]);
  const [comptes, setComptes] = useState<ReadonlyMap<string, CompteObjets>>(new Map());
  const [filtreOuvert, setFiltreOuvert] = useState<string | null>(null);
  const [bornageOuvert, setBornageOuvert] = useState(false);
  const champCote = useRef<HTMLInputElement>(null);

  const relireListes = () => {
    apiContexte.gabarits().then((r) => setGabarits(r.gabarits)).catch(() => setGabarits([]));
    apiContexte.jeux().then((r) => setJeux(r.jeux)).catch(() => setJeux([]));
  };
  useEffect(() => {
    apiContexte.entrees().then(setEntrees).catch((e: unknown) => { setEntrees([]); setErreur(e instanceof Error ? e.message : String(e)); });
    relireListes();
  }, []);

  const candidates = useMemo(() => (entrees ?? []).map(coucheCandidate).filter((c): c is NonNullable<typeof c> => c !== null), [entrees]);
  const gabarit = gabarits.find((g) => g.id === gabaritId) ?? null;
  const coteM = Number(cote);
  const bornage = anneauBornage(centre, coteM, gabarit?.coteMaxM ?? null);
  const emprise = "emprise" in bornage ? bornage.emprise : null;
  const cleEmprise = emprise ? emprise.join(",") : "";

  // Tracé du bornage sur la carte, retiré à la fermeture de l'onglet.
  useEffect(() => { p.onBornage("anneau" in bornage ? bornage.anneau : null); }, [cleEmprise]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => p.onBornage(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Comptes : relus pour chaque couche retenue dont la clé (couche, version, filtre, bornage) n'a pas encore de compte.
  useEffect(() => {
    if (!emprise) return;
    const manquantes = couches.filter((c) => !comptes.has(cleCompte(c, emprise)));
    if (!manquantes.length) return;
    const arret = new AbortController();
    const minuterie = window.setTimeout(() => {
      for (const c of manquantes) {
        apiContexte.compte(c.coucheId, c.versionId, emprise, c.filtre, arret.signal)
          .then((compte) => compteDeReponse({ ok: true, compte }))
          .catch((e: unknown) => (arret.signal.aborted ? null : compteDeReponse({ ok: false, statut: e instanceof ErreurGeoData ? e.statut : 0 })))
          .then((compte) => { if (compte) setComptes((m) => new Map(m).set(cleCompte(c, emprise), compte)); });
      }
    }, 400);
    return () => { window.clearTimeout(minuterie); arret.abort(); };
  }, [cleEmprise, couches, comptes]); // eslint-disable-line react-hooks/exhaustive-deps

  const etatDe = (c: CoucheJeu): EtatCoucheJeu | null => {
    const compte = emprise ? comptes.get(cleCompte(c, emprise)) : undefined;
    return compte ? etatCoucheJeu(c, compte) : null;
  };
  const etats = couches.map(etatDe);
  const resume = resumeJeu(etats.filter((e): e is EtatCoucheJeu => e !== null));
  const nonDemandes = etats.filter((e) => e === null).length;
  const resumeCouches = texteResumeJeu({ ...resume, nonEvaluees: resume.nonEvaluees + nonDemandes });

  const majCouche = (id: string, f: (c: CoucheJeu) => CoucheJeu) => setCouches((cs) => cs.map((c) => (c.coucheId === id ? f(c) : c)));
  const basculer = (k: (typeof candidates)[number]) => setCouches((cs) => cs.some((c) => c.coucheId === k.coucheId)
    ? cs.filter((c) => c.coucheId !== k.coucheId)
    : [...cs, { coucheId: k.coucheId, versionId: k.versionId, plafond: LIMITES_LECTURE_EMPRISE.objetsMax, filtre: null }]);

  function choisirGabarit(id: string) {
    const g = gabarits.find((x) => x.id === id) ?? null;
    setGabaritId(g?.id ?? null);
    if (!g) return;
    const r = preremplirJeu(g, entrees ?? [], centre ?? { repere: "geographic", longitude: p.vue.lon, latitude: p.vue.lat }, origine);
    setCouches(r.jeu.couches);
    setCote(String(r.jeu.coteM));
    if (!ouvert) setNom(g.nom);
    setAnnonce(r.critereSansCouche.length
      ? `Gabarit appliqué ; aucune couche du catalogue pour : ${r.critereSansCouche.map((x) => x.replace("|", ", ")).join(" ; ")}.`
      : "Gabarit appliqué.");
  }

  function charger(j: JeuContexteRecu) {
    setOuvert({ id: j.id, revision: j.revision });
    setNom(j.nom); setGabaritId(j.gabaritId); setOrigine(j.origineCentre); setCentre(j.centre); setCote(String(j.coteM)); setCouches(j.couches);
    setConflit(null); setErreur(j.motifCentre ? libelleBornage(j.motifCentre) : null);
  }
  function nouveau() {
    setOuvert(null); setNom("Jeu de contexte"); setGabaritId(null); setCouches([]); setConflit(null); setErreur(null);
  }
  async function ouvrir(id: string) {
    if (!id) return nouveau();
    try { charger(await apiContexte.jeu(id)); } catch (e) { setErreur(e instanceof Error ? e.message : String(e)); }
  }

  async function enregistrer() {
    if (!centre) return setErreur(libelleBornage("centre-invalide"));
    const corps = { nom: nom.trim(), gabaritId, centre, origineCentre: origine, coteM, couches };
    const v = validerJeu(corps, gabarit, ouvert === null);
    if (!v.ok) return setErreur(`Jeu non enregistré : ${v.motifs.map(libelleBornage).join(" ")}`);
    setEnCours(true); setErreur(null); setConflit(null);
    try {
      const j = ouvert ? await apiContexte.enregistrerJeu(ouvert.id, { ...corps, revisionAttendue: ouvert.revision }) : await apiContexte.creerJeu(corps);
      setOuvert({ id: j.id, revision: j.revision });
      setAnnonce(`Jeu « ${j.nom} » enregistré : Studio 05 peut l'importer.`);
      relireListes();
    } catch (e) {
      if (e instanceof ErreurGeoData && e.statut === 409 && e.corps["jeu"]) setConflit(e.corps["jeu"] as JeuContexteRecu);
      else if (e instanceof ErreurGeoData && Array.isArray(e.corps["motifs"])) setErreur(`Jeu non enregistré : ${(e.corps["motifs"] as string[]).map(libelleBornage).join(" ")}`);
      else setErreur(e instanceof Error ? e.message : String(e));
    } finally { setEnCours(false); }
  }
  async function supprimer() {
    if (!ouvert) return;
    try { await apiContexte.supprimerJeu(ouvert.id); setAnnonce(`Jeu « ${nom} » supprimé.`); nouveau(); relireListes(); }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)); }
  }

  const recentrer = (o: OrigineCentre) => { setOrigine(o); setCentre(centreChoisi(o, p.site, p.vue)); };
  const geste = (c: CoucheJeu, e: Extract<EtatCoucheJeu, { etat: "depassement" }>, g: GesteDepassement) => {
    if (g === "reduire-cote") { setBornageOuvert(true); window.setTimeout(() => champCote.current?.focus(), 0); }
    else if (g === "filtrer-classe") setFiltreOuvert(c.coucheId);
    else { const n = plafondReleve(e); if (n !== null) majCouche(c.coucheId, (x) => ({ ...x, plafond: n })); }
  };

  const coteMax = centre ? coteMaxAuCentre(centre.latitude) : null;
  const gabaritsAffiches = gabarits.filter((g) => g.etat === "actif" || g.id === gabaritId);
  const pretes = resume.pretes;

  return (
    <div className="gd-jeu-contexte" data-gd-jeu-contexte>
      <h3><IconeTabler nom="file-import" /> Jeu de contexte pour Studio 05</h3>
      <p role="status" aria-live="polite" className="gd-discret">{annonce}</p>
      {erreur && <p className="gd-alerte" role="alert">{erreur}</p>}
      {conflit && (
        <div className="gd-alerte" role="alert" data-gd-jeu-conflit>
          <p><IconeTabler nom="alert-triangle" /> <strong>Le jeu a été modifié ailleurs depuis son ouverture.</strong></p>
          <div className="gd-actions"><button type="button" onClick={() => charger(conflit)}><IconeTabler nom="rotate-clockwise" /> Recharger le jeu enregistré</button></div>
        </div>
      )}

      <div className="gd-jeu-rangee">
        <label className="gd-champ">Jeu
          <select value={ouvert?.id ?? ""} onChange={(e) => void ouvrir(e.target.value)} data-gd-jeu-choix>
            <option value="">Nouveau jeu</option>
            {jeux.map((j) => <option key={j.id} value={j.id}>{j.nom}</option>)}
          </select>
        </label>
        <label className="gd-champ">Nom<input value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} data-gd-jeu-nom /></label>
      </div>

      <details className="gd-rubrique" data-gd-jeu-gabarit>
        <Sommaire icone="template" titre="Gabarit" resume={gabarit ? `${gabarit.nom} · côté ${nombreFr(gabarit.coteDefautM)} m` : "Aucun gabarit (jeu libre)"} />
        <label className="gd-champ">Gabarit de l'administrateur
          <select value={gabaritId ?? ""} onChange={(e) => (e.target.value ? choisirGabarit(e.target.value) : setGabaritId(null))}>
            <option value="">Aucun gabarit (jeu libre)</option>
            {gabaritsAffiches.map((g) => <option key={g.id} value={g.id}>{g.nom} · côté {nombreFr(g.coteDefautM)} m{g.etat === "archive" ? " (archivé)" : ""}</option>)}
          </select>
        </label>
        <p className="gd-discret">{gabaritsProposes(gabarits).length
          ? "Le gabarit préremplit les couches, le côté et les plafonds. Vous pouvez ensuite les modifier sous les limites du serveur."
          : "Aucun gabarit actif : l'administrateur GeoData les crée dans Paramètres."}</p>
      </details>

      <details className="gd-rubrique" open={bornageOuvert} onToggle={(e) => setBornageOuvert(e.currentTarget.open)} data-gd-jeu-bornage>
        <Sommaire icone="border-outer" titre="Bornage" resume={"emprise" in bornage ? resumeBornage(origine, coteM) : libelleBornage(bornage.motif)} />
        <div className="gd-jeu-rangee">
          <label className="gd-champ">Centre
            <select value={origine} onChange={(e) => recentrer(e.target.value as OrigineCentre)}>
              <option value="site" disabled={!p.site}>Emplacement du site{p.site ? "" : " (aucun site confirmé)"}</option>
              <option value="vue">Centre de la vue</option>
            </select>
          </label>
          <label className="gd-champ">Côté (m)<input ref={champCote} type="number" min={1} step={10} inputMode="numeric" value={cote} onChange={(e) => setCote(e.target.value)} data-gd-jeu-cote /></label>
        </div>
        <div className="gd-actions"><button type="button" onClick={() => recentrer(origine)} data-gd-jeu-recentrer><IconeTabler nom="focus-centered" /> {origine === "site" ? "Recentrer sur le site" : "Recentrer sur la vue"}</button></div>
        <p className="gd-discret">{coteMax !== null
          ? `Limite du serveur : côté de ${nombreFr(Math.floor(coteMax))} m au plus à cette latitude${gabarit ? ` ; gabarit : ${nombreFr(gabarit.coteMaxM)} m au plus` : ""}. Le bornage est tracé sur la carte et masqué à l'export.`
          : "Le bornage est tracé sur la carte et masqué à l'export."}</p>
        {p.sitePriveActif && <p className="gd-discret"><IconeTabler nom="shield-lock" /> Site privé actif : le bornage ne quitte pas le serveur ; OpenStreetMap ne reçoit qu'un bloc élargi, jamais la position du site.</p>}
      </details>

      <details className="gd-rubrique" data-gd-jeu-couches>
        <Sommaire icone="stack-2" titre="Couches" resume={resumeCouches} />
        {entrees === null && <p className="gd-discret">Lecture du catalogue…</p>}
        {entrees !== null && !candidates.length && <p className="gd-discret">Aucune couche ne peut sortir de GeoData : il faut une couche d'objets qualifiée, consultable et exportable.</p>}
        <ul className="gd-liste">
          {candidates.map((k) => {
            const c = couches.find((x) => x.coucheId === k.coucheId) ?? null;
            const e = c ? etatDe(c) : null;
            const r = resumeCouche(e);
            const classe = e?.etat === "depassement" ? " gd-jeu-depasse" : c && (!e || e.etat === "non-evaluee") ? " gd-jeu-ne" : "";
            return (
              <li key={k.coucheId} className={`gd-carte-couche${classe}`} data-gd-jeu-couche={k.coucheId} data-gd-jeu-etat={c ? e?.etat ?? "non-demande" : "non-retenue"}>
                <details>
                  <Sommaire icone={ICONES_GEOMETRIE[k.geometrie]} titre={k.titre} resume={c ? `${r.chiffres} · ${r.etat}` : "Non retenue"}
                    avant={<input type="checkbox" checked={!!c} onChange={() => basculer(k)} onClick={(ev) => ev.stopPropagation()} aria-label={`Retenir ${k.titre}`} />} />
                  {c && (
                    <>
                      <dl className="gd-jeu-chiffres">
                        <dt>Disponibles</dt><dd>{e && e.etat !== "non-evaluee" ? (e.disponibles === null ? `plus de ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}` : nombreFr(e.disponibles)) : "Non évalué"}</dd>
                        <dt>Retenus</dt><dd>{e?.etat === "prete" ? nombreFr(e.retenus) : e?.etat === "depassement" ? "aucun" : "Non évalué"}</dd>
                        <dt>Plafond</dt><dd>{nombreFr(c.plafond)}</dd>
                        <dt>Limite du serveur</dt><dd>{nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}</dd>
                      </dl>
                      <label className="gd-champ">Plafond retenu
                        <input type="number" min={1} max={LIMITES_LECTURE_EMPRISE.objetsMax} value={c.plafond}
                          onChange={(ev) => { const n = Math.trunc(Number(ev.target.value)); if (n >= 1 && n <= LIMITES_LECTURE_EMPRISE.objetsMax) majCouche(c.coucheId, (x) => ({ ...x, plafond: n })); }} />
                      </label>
                      {(filtreOuvert === c.coucheId || c.filtre) && <FiltreCouche couche={c} proprietes={k.proprietes} onFiltre={(f) => majCouche(c.coucheId, (x) => ({ ...x, filtre: f }))} />}
                      <p className="gd-discret">{`Version ${c.versionId}${k.attribution ? ` · ${k.attribution}` : ""}`}</p>
                    </>
                  )}
                </details>
                {c && e?.etat === "depassement" && (
                  <div data-gd-jeu-depassement>
                    <div className="gd-alerte" role="alert"><IconeTabler nom="alert-triangle" /> <strong>{texteDepassement(e)}</strong> Cette couche ne sera pas importée : aucun objet n'est retiré en silence. Choisissez l'un des trois gestes.</div>
                    <div className="gd-actions">
                      {(["reduire-cote", "filtrer-classe", "relever-plafond"] as const).map((g) => (
                        <button key={g} type="button" disabled={!e.gestes.includes(g)} title={g === "relever-plafond" ? refusRelever(e) ?? undefined : undefined}
                          onClick={() => geste(c, e, g)} data-gd-jeu-geste={g}><IconeTabler nom={ICONES_GESTES[g]} /> {LIBELLES_GESTES[g]}</button>
                      ))}
                    </div>
                    {refusRelever(e) && <p className="gd-discret">{refusRelever(e)}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </details>

      <div className="gd-actions">
        <button type="button" disabled={enCours || !nom.trim() || !emprise} onClick={() => void enregistrer()} data-gd-jeu-enregistrer>
          <IconeTabler nom="device-floppy" /> Enregistrer le jeu de contexte
        </button>
        {ouvert && <button type="button" onClick={() => void supprimer()} data-gd-jeu-supprimer><IconeTabler nom="trash" /> Supprimer le jeu</button>}
      </div>
      <p className="gd-discret">{`Studio 05 importera ${pretes > 1 ? `les ${nombreFr(pretes)} couches prêtes` : pretes === 1 ? "la couche prête" : "les couches prêtes"}. Les couches en dépassement ou non évaluées restent visibles avec leur motif et ne sont pas importées.`}</p>
    </div>
  );
}

function FiltreCouche(p: { couche: CoucheJeu; proprietes: readonly string[]; onFiltre(f: CoucheJeu["filtre"]): void }) {
  const [propriete, setPropriete] = useState(p.couche.filtre?.propriete ?? p.proprietes[0] ?? "");
  const [valeurs, setValeurs] = useState(p.couche.filtre?.valeurs.join("\n") ?? "");
  const f = filtreSaisi(propriete, valeurs);
  return (
    <fieldset className="gd-jeu-filtre" data-gd-jeu-filtre>
      <legend><IconeTabler nom="filter" /> Filtrer par classe</legend>
      {!p.proprietes.length && <p className="gd-discret">Cette couche n'expose aucune propriété : elle ne peut pas être filtrée.</p>}
      {!!p.proprietes.length && (
        <div className="gd-jeu-rangee">
          <label className="gd-champ">Propriété
            <select value={propriete} onChange={(e) => setPropriete(e.target.value)}>{p.proprietes.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          </label>
          <label className="gd-champ">Valeurs retenues (une par ligne)<textarea rows={3} value={valeurs} onChange={(e) => setValeurs(e.target.value)} placeholder={"primary\nsecondary"} /></label>
        </div>
      )}
      <div className="gd-actions">
        <button type="button" disabled={f === undefined} onClick={() => p.onFiltre(f ?? null)}><IconeTabler nom="check" /> Appliquer le filtre</button>
        {p.couche.filtre && <button type="button" onClick={() => { setValeurs(""); p.onFiltre(null); }}><IconeTabler nom="trash" /> Retirer le filtre</button>}
      </div>
    </fieldset>
  );
}

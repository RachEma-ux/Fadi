/**
 * Adaptation 4 de l'outil Parcelle, appliquée par `extract-parcelle.mjs` : chaque section pliable porte sous son titre
 * un résumé d'une ligne, lu dans l'état réel de la parcelle ouverte. Ce qui manque est dit « Non évalué » ; aucune
 * valeur n'est déduite ni proposée. Les sections restent pliées à l'ouverture.
 *
 * Le résumé suit les saisies, les chargements et les collectes ; il n'écrit rien dans le dossier.
 */

const STYLE = `<style id="fold-summary-style">
.fold-titre{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0}
.fold-resume{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted);font-size:12px;line-height:1.4;font-weight:400}
</style>`;

/** Fonction pure, embarquée telle quelle dans le document : état de la parcelle → résumé par section. */
export function resumesParcelle({ parcelle, mesures, site, nombreParcelles, exemple = false }) {
  const ABSENT = "Non évalué";
  const nombre = (n) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  const accord = (n, singulier, pluriel) => `${n} ${n > 1 ? pluriel : singulier}`;
  const rempli = (v) => v !== null && v !== undefined && String(v).trim() !== "";
  const surface = mesures ? `${nombre(mesures.surface)} m²` : null;
  const saisies = parcelle.points.filter((p) => rempli(p.x) || rempli(p.y));
  // Projet sans parcelle : rien n'est ouvert, donc ni référentiel, ni source, ni couche à annoncer.
  const vide = !saisies.length && !nombreParcelles;
  const voies = parcelle.frontage?.roads ?? [];
  const aConfirmer = voies.some((v) => ["frontage-s01", "frontage-imported-118"].includes(v.id) && v.confirmed !== true);
  const distances = [
    ...voies.flatMap((v) => [v.regulatory?.axis, v.regulatory?.alignment]),
    ...(parcelle.frontage?.customDistances ?? []).map((d) => d.regulatory),
  ].filter(rempli).length;
  const { parcel, construction } = parcelle.dossier;
  const referencees = (sources) => {
    const n = sources.filter((s) => rempli(s.reference) || rempli(s.url)).length;
    return n ? `${accord(n, "source référencée", "sources référencées")} sur ${sources.length}` : ABSENT;
  };
  const autorisees = construction.dimensions.filter((d) => rempli(d.value)).length;
  const dimensions = autorisees ? `${accord(autorisees, "dimension renseignée", "dimensions renseignées")} sur ${construction.dimensions.length}` : ABSENT;
  const contraintes = parcel.constraints.filter((c) => rempli(c.label) || rempli(c.value)).length;
  const couches = ["labels", "shapes", "dimensions", "lambertArea", "roadAxis", "roads"];
  const affichees = couches.filter((c) => parcelle.display[c]).length;
  const manque = [parcelle.design?.metricConfirmed ? null : "référentiel", rempli(parcelle.design?.reference) ? null : "source"].filter(Boolean);
  return {
    "fold-my-parcels": nombreParcelles ? accord(nombreParcelles, "parcelle enregistrée", "parcelles enregistrées") : "Aucune parcelle enregistrée",
    "open-file-panel": saisies.length ? `${exemple ? "Exemple · " : ""}${parcelle.name}` : ABSENT,
    "site-info-panel": [site?.commune, site?.country].filter(rempli).join(", ") || ABSENT,
    "design-source-panel": vide ? ABSENT : manque.length ? `À confirmer : ${manque.join(" et ")}` : "Référentiel et source renseignés",
    "fold-reference": vide ? ABSENT : parcelle.crs === "EPSG:2154" ? "Lambert-93 · EPSG:2154" : "Lambert Nord Maroc · EPSG:26191",
    "fold-vertices": !saisies.length ? ABSENT : `${accord(saisies.length, "borne", "bornes")} · ${mesures ? "contour fermé" : "contour non valide"}`,
    "fold-frontage": voies.length ? `${accord(voies.length, "voie riveraine", "voies riveraines")}${aConfirmer ? " · à confirmer" : ""}` : ABSENT,
    "fold-regulatory": distances ? accord(distances, "distance réglementaire renseignée", "distances réglementaires renseignées") : ABSENT,
    "fold-draw": mesures ? "Contour tracé sur la carte" : ABSENT,
    "fold-display": vide ? ABSENT : `${accord(affichees, "couche affichée", "couches affichées")} sur ${couches.length}`,
    "fold-parcel": surface ? `${surface} calculés` : ABSENT,
    "fold-parcel-dimensions": surface ? `${surface} · périmètre ${nombre(mesures.perimetre)} m` : ABSENT,
    "fold-parcel-constraints": contraintes ? accord(contraintes, "contrainte renseignée", "contraintes renseignées") : ABSENT,
    "fold-parcel-sources": referencees(parcel.sources),
    "fold-construction": dimensions,
    "fold-construction-dimensions": dimensions,
    "fold-construction-sources": referencees(construction.sources),
  };
}

/** Pose les lignes de résumé et les tient à jour ; exécutée dans la portée de l'outil (`captureFile`, `result`…). */
const POSE = `    // Résumé d'une ligne sous le titre de chaque section pliable (parcelle-resumes.mjs) : état réel, sinon « Non évalué ».
    const resumesParcelle=${resumesParcelle.toString().replace(/\n/g, "\n    ")};
    const lignesResume=new Map(),ecrits=new Map(); // ecrits : dernier texte posé, que l'affichage soit traduit ou non
    for(const pli of $('coordinates').querySelectorAll('details[data-panel-fold]')){const entete=pli.querySelector(':scope > summary'),titre=document.createElement('span'),ligne=document.createElement('span');titre.className='fold-titre';ligne.className='fold-resume';titre.append(entete.firstElementChild,ligne);entete.prepend(titre);lignesResume.set(pli.id,ligne);}
    let resumeEnAttente=0;
    function ecrireResumes(){resumeEnAttente=0;let textes;try{textes=resumesParcelle({parcelle:captureFile(),mesures:result?{surface:result.area,perimetre:result.perimeter}:null,site:window.__parcelSiteInfo,nombreParcelles:fileManager?.count()??0,exemple:!!fileManager?.exempleOuvert?.()});}catch{textes={};}for(const [id,ligne] of lignesResume){const texte=textes[id]??'Non évalué';if(ecrits.get(id)!==texte){ecrits.set(id,texte);ligne.translate=!['open-file-panel','site-info-panel'].includes(id)||texte==='Non évalué'||texte.startsWith('Exemple · ');ligne.textContent=texte;ligne.title=texte;}}}
    const planifierResumes=()=>{if(!resumeEnAttente)resumeEnAttente=setTimeout(ecrireResumes,60);};
    for(const type of ['input','change','click'])$('coordinates').addEventListener(type,planifierResumes);
    new MutationObserver(planifierResumes).observe($('coordinates'),{childList:true,characterData:true,subtree:true});
    ecrireResumes();
`;

const ANCRE_STYLE = '<style id="dossier-panels-style">';
const ANCRE_POSE = "    let remembered='';try{remembered=localStorage.getItem(KEY_STORAGE)||'';}catch{}";

export function adapterResumes(doc) {
  let out = doc;
  for (const [ancre, ajout] of [[ANCRE_STYLE, `${STYLE}\n\n`], [ANCRE_POSE, POSE]]) {
    if (out.split(ancre).length !== 2) throw new Error(`résumés : point d'ancrage absent ou multiple (${ancre.slice(0, 50)}…)`);
    out = out.replace(ancre, () => ajout + ancre);
  }
  return out;
}

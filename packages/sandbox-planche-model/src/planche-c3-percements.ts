/** C3.8 — Le rapprochement se fait uniquement sur le repère d'ouvrage fourni.
 * Aucune recherche du voisin le plus proche, aucun appariement par ordre de lecture. */
export interface RelevePercements {
  readonly repere:"local"|"cadastral"|"geographic";
  readonly reference:string;
  readonly unite:string;
  readonly source:string;
  readonly lignes:readonly CotesPercement[];
}
export interface CotesPercement {
  readonly ouvrage:string;
  readonly cotes:Readonly<Record<string,number|null>>;
}
export interface TolerancePercement {
  readonly valeur:number|null;
  readonly unite:string;
  readonly source:string;
}
type Etat = "satisfait"|"ecart"|"non-evalue";
const texte = (v:unknown):v is string=>typeof v==="string" && !!v.trim();
const fini = (v:unknown):v is number=>typeof v==="number" && Number.isFinite(v);
function indexer(r:RelevePercements) {
  const index = new Map<string,CotesPercement[]>();
  for (const ligne of r.lignes) {
    const cle = ligne.ouvrage.trim();
    const groupe = index.get(cle) ?? [];
    groupe.push(ligne);
    index.set(cle,groupe);
  }
  return index;
}

export function rapprocherPercements(accord:RelevePercements,recu:RelevePercements,tolerance:TolerancePercement) {
  const a = indexer(accord);
  const b = indexer(recu);
  const commun = ["local","cadastral","geographic"].includes(accord.repere) && accord.repere===recu.repere &&
    texte(accord.reference) && accord.reference.trim()===recu.reference.trim() &&
    texte(accord.unite) && accord.unite.trim()===recu.unite.trim();
  const sources = texte(accord.source) && texte(recu.source);
  const seuil = fini(tolerance.valeur) && tolerance.valeur>=0 && texte(tolerance.source) &&
    tolerance.unite.trim()===accord.unite.trim() ? tolerance.valeur : null;
  const lignes = [...new Set([...a.keys(),...b.keys()])].map(ouvrage=>{
    const autorises = a.get(ouvrage) ?? [];
    const observes = b.get(ouvrage) ?? [];
    const motif:"sans-identifiant"|"ambigu"|"sans-accord"|"non-recu"|"repere"|"source"|null = !ouvrage ? "sans-identifiant" : autorises.length>1 || observes.length>1 ? "ambigu" :
      !autorises.length ? "sans-accord" : !observes.length ? "non-recu" : !commun ? "repere" : !sources ? "source" : null;
    const avant = autorises[0]?.cotes ?? {};
    const apres = observes[0]?.cotes ?? {};
    const details = motif ? [] : [...new Set([...Object.keys(avant),...Object.keys(apres)])].map(cote=>{
      const x = Object.hasOwn(avant,cote) ? avant[cote] : null;
      const y = Object.hasOwn(apres,cote) ? apres[cote] : null;
      const ecart = texte(cote) && fini(x) && fini(y) && fini(y-x) ? y-x : null;
      const etat:Etat = ecart===null || seuil===null ? "non-evalue" : Math.abs(ecart)<=seuil ? "satisfait":"ecart";
      return {cote,accord:x,recu:y,ecart,etat};
    });
    const etat:Etat = details.some(d=>d.etat==="ecart") ? "ecart" :
      details.length && details.every(d=>d.etat==="satisfait") ? "satisfait" : "non-evalue";
    return {ouvrage,motif,etat,details,accords:autorises.length,recus:observes.length};
  });
  return {commun,seuil,lignes};
}

export function estRelevePercements(x:unknown):x is RelevePercements {
  if (!x || typeof x!=="object") return false;
  const r=x as Partial<RelevePercements>;
  return ["local","cadastral","geographic"].includes(r.repere ?? "") &&
    [r.reference,r.unite,r.source].every(v=>typeof v==="string") && Array.isArray(r.lignes) &&
    r.lignes.every(l=>l && typeof l.ouvrage==="string" && l.cotes && typeof l.cotes==="object" &&
      !Array.isArray(l.cotes) && Object.values(l.cotes).every(v=>v===null || fini(v)));
}

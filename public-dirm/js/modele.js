// Modèle de données du widget public : fonctions pures, sans accès au navigateur ni à Grist.
import { NBSP, REGLAGES_DEFAUT, FIXES_DEFAUT, gabarit, estActif } from "./reglages.js";

export { REGLAGES_DEFAUT, estActif };

// Libellé par défaut d'une clé de réglage (utilisé hors modèle, par exemple dans les tests).
const txDefaut = (cle, valeurs) => gabarit(REGLAGES_DEFAUT[cle] ?? FIXES_DEFAUT[cle] ?? "", valeurs);

// Rubriques d’une fiche détaillée : colonne Grist et clé de réglage du libellé affiché.
export const RUBRIQUES = [
  ["Type_de_soutien", "rubrique_type_de_soutien"],
  ["Beneficiaires", "rubrique_beneficiaires"],
  ["Depenses", "rubrique_depenses"],
  ["Comment_y_acceder", "rubrique_comment_y_acceder"],
  ["Precision_calendrier", "rubrique_calendrier"],
  ["Niveau_d_aide", "rubrique_niveau_d_aide"],
  ["Dans_quel_cas", "rubrique_dans_quel_cas"],
  ["Point_de_vigilance", "rubrique_point_de_vigilance"],
  ["Exemple_de_projet", "rubrique_exemple_de_projet"],
];

// Tableau « colonnes » de Grist (fetchTable) → liste de lignes.
/**
 * Choix et type des colonnes, lus dans les métadonnées de Grist (_grist_Tables et _grist_Tables_column) :
 * { "Table.Colonne": { type, choix } }. Les listes de choix des formulaires se gèrent donc dans Grist (colonnes de type Choix).
 */
export function colonnesDe(metaTables, metaColonnes) {
  const nomTable = new Map(lignes(metaTables).map((t) => [t.id, t.tableId]));
  const res = {};
  for (const c of lignes(metaColonnes)) {
    const table = nomTable.get(c.parentId);
    if (!table || !c.colId) continue;
    let options = {};
    try { options = JSON.parse(c.widgetOptions || "{}") ?? {}; } catch { /* options illisibles : aucun choix */ }
    res[`${table}.${c.colId}`] = { type: c.type, choix: Array.isArray(options.choices) ? options.choices.map(String) : [] };
  }
  return res;
}

export function lignes(table) {
  if (!table || !Array.isArray(table.id)) return [];
  const cles = Object.keys(table);
  return table.id.map((id, i) => {
    const r = {};
    for (const c of cles) r[c] = table[c][i];
    return r;
  });
}

// Colonne « liste de références » de Grist → tableau d’identifiants.
export function liste(valeur) {
  if (!Array.isArray(valeur)) return [];
  const v = valeur[0] === "L" ? valeur.slice(1) : valeur;
  return v.filter((x) => Number.isInteger(x) && x > 0);
}

export function ref(valeur) {
  return Number.isInteger(valeur) && valeur > 0 ? valeur : 0;
}

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const parOrdre = (a, b) => (a.Ordre ?? 0) - (b.Ordre ?? 0) || a.id - b.id;

// Liens d’une fiche détaillée : « [libellé](https://…) | [libellé](https://…) » ou adresses seules.
export function analyserLiens(valeur) {
  const brut = typeof valeur === "string" ? valeur : "";
  const liens = [];
  const reste = brut.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, libelle, url) => {
    liens.push({ libelle: libelle.trim(), url });
    return " ";
  });
  for (const m of reste.matchAll(/https?:\/\/[^\s|)]+/g)) liens.push({ libelle: m[0], url: m[0] });
  const vus = new Set();
  return liens.filter((l) => !vus.has(l.url) && vus.add(l.url));
}

// « Organisme – Nom ». Un organisme générique (par exemple « Autres ») n’est pas affiché devant le nom.
export function libelleFinancement(f, organismes, masques = []) {
  if (!f) return "";
  const brut = organismes.get(ref(f.Organisme)) ?? "";
  const org = masques.some((x) => x.toLowerCase() === brut.toLowerCase()) ? "" : brut;
  const nom = texte(f.Nom);
  return org && nom ? `${org} – ${nom}` : nom || org;
}

// Statut d’un appel quand la colonne calculée de Grist n’est pas fournie.
export function statutAppel(a, aujourdhui, seuilJours = 30) {
  const part = texte(a.Statut_particulier);
  if (part) return part;
  const jour = Math.floor(aujourdhui.getTime() / 86400000) * 86400;
  const ouv = a.Ouverture || 0;
  const clo = a.Cloture || 0;
  if (!ouv && !clo) return "Au fil de l’eau";
  if (ouv && jour < ouv) return "À venir";
  if (clo && jour > clo) return "Clos";
  if (clo && (clo - jour) / 86400 <= seuilJours) return "Clôture proche";
  return "Ouvert";
}

// Construit le modèle à partir des tables lues (format fetchTable de Grist).
export function construireModele(tables, aujourdhui = new Date(), seuilJours = 30, masques = []) {
  const T = {};
  for (const [nom, t] of Object.entries(tables)) T[nom] = lignes(t);

  const textes = {};
  for (const r of T.Parametrages ?? T.Textes_communs ?? []) textes[r.Cle] = texte(r.Texte ?? r.Valeur);
  // Seules les clés de CLES_REGLAGES se lisent dans Grist ; les textes fixes gardent leur valeur du code.
  const reglage = (cle) => (cle in REGLAGES_DEFAUT ? textes[cle] || REGLAGES_DEFAUT[cle] : FIXES_DEFAUT[cle] ?? "");
  const tx = (cle, valeurs) => gabarit(reglage(cle), valeurs);

  const themes = (T.Themes ?? []).filter((t) => t.Publie).map((t) => ({ ...t, facade: texte(t.Facade) })).sort(parOrdre);
  const idsThemes = new Set(themes.map((t) => t.id));

  const besoinsParTheme = new Map(themes.map((t) => [t.id, []]));
  for (const b of [...(T.Besoins ?? [])].sort(parOrdre)) {
    const th = ref(b.Theme);
    if (idsThemes.has(th)) besoinsParTheme.get(th).push({ id: b.id, theme: th, libelle: texte(b.Libelle) });
  }

  const ordreSousTheme = new Map((T.Sous_themes ?? []).map((s) => [s.id, s.Ordre ?? 0]));
  const organismes = new Map((T.Organismes ?? []).map((o) => [o.id, texte(o.Nom)]));
  const financements = new Map((T.Financements ?? []).map((f) => [f.id, f]));
  const liensFiche = new Map((T.Fiches_detaillees ?? []).map((f) => [f.id, analyserLiens(f.Liens)]));
  // Liens d’exemples de projets (colonne facultative de la fiche) et liens globaux d’un financement (colonne facultative des financements).
  const liensExemples = new Map((T.Fiches_detaillees ?? []).map((f) => [f.id, analyserLiens(f.Liens_exemples)]));
  const liensFinancement = new Map((T.Financements ?? []).map((f) => [f.id, analyserLiens(f.Liens)]));
  // Sources d’une ligne : celles de sa fiche si elle en a (mesure distincte), sinon celles de son financement.
  const liensDeLaLigne = (p) => {
    const propres = liensFiche.get(ref(p.Fiche_detaillee)) ?? [];
    return propres.length ? propres : liensFinancement.get(ref(p.Financement)) ?? [];
  };
  const fiches = new Map((T.Fiches_detaillees ?? []).map((f) => [f.id, {
    titre: texte(f.Titre),
    rubriques: RUBRIQUES.map(([colonne, cleLibelle]) => ({ cle: colonne, libelle: reglage(cleLibelle), texte: texte(f[colonne]), liens: colonne === "Exemple_de_projet" ? liensExemples.get(f.id) ?? [] : [] })).filter((r) => r.texte || r.liens.length),
    liens: liensFiche.get(f.id) ?? [],
  }]));
  const sousThemes = new Map((T.Sous_themes ?? []).map((s) => [s.id, { titre: texte(s.Titre), ordre: s.Ordre ?? 0 }]));

  const lignesPanorama = (T.Panorama ?? [])
    .filter((p) => p.Visible && idsThemes.has(ref(p.Theme)))
    .map((p) => ({
      id: p.id,
      theme: ref(p.Theme),
      ordreSousTheme: ordreSousTheme.get(ref(p.Sous_theme)) ?? 0,
      ordre: p.Ordre ?? 0,
      sousTheme: ref(p.Sous_theme),
      financement: ref(p.Financement),
      aUtiliser: texte(p.A_utiliser_pour),
      fonctionnement: texte(p.Fonctionnement),
      acces: texte(p.Acces),
      fiche: fiches.get(ref(p.Fiche_detaillee)) ?? null,
      nom: texte(p.Dispositif) || libelleFinancement(financements.get(ref(p.Financement)), organismes, masques) || texte(p.Nom_affiche),
      besoins: liste(p.Besoins),
      liens: liensDeLaLigne(p),
    }))
    .sort((a, b) => a.ordreSousTheme - b.ordreSousTheme || a.ordre - b.ordre || a.id - b.id);

  // Besoins d’un appel (règle B), thème par thème : ceux des lignes du panorama qui ont le même financement que l’appel
  // dans ce thème. La colonne « Besoins » enregistrée dans les appels n’est plus lue.
  // Un thème où l’appel figure mais où aucune ligne de son financement n’a de besoin affiche l’appel dès que le thème est coché.
  const besoinsParFinancementEtTheme = new Map();
  for (const p of T.Panorama ?? []) {
    const cle = `${ref(p.Financement)}:${ref(p.Theme)}`;
    const ensemble = besoinsParFinancementEtTheme.get(cle) ?? new Set();
    liste(p.Besoins).forEach((b) => ensemble.add(b));
    besoinsParFinancementEtTheme.set(cle, ensemble);
  }
  const besoinsDeLAppelParTheme = (financement, themesAppel) =>
    new Map(themesAppel.map((t) => [t, financement ? [...(besoinsParFinancementEtTheme.get(`${financement}:${t}`) ?? [])] : []]));

  const appels = (T.Appels_a_projets ?? [])
    .filter((a) => a.Visible)
    .map((a) => ({
      id: a.id,
      nom: texte(a.Nom),
      lien: /^https?:\/\//.test(texte(a.Lien)) ? texte(a.Lien) : "",
      financeur: libelleFinancement(financements.get(ref(a.Financement)), organismes, masques),
      financement: ref(a.Financement),
      texte: texte(a.Texte),
      conditions: texte(a.Conditions), // colonne facultative : menu déroulant « conditions d’accès »
      themes: liste(a.Themes),
      besoinsParTheme: besoinsDeLAppelParTheme(ref(a.Financement), liste(a.Themes)),
      statut: texte(a.Statut) || statutAppel(a, aujourdhui, seuilJours),
      ouverture: a.Ouverture || 0,
      cloture: a.Cloture || 0,
      heure: texte(a.Heure_cloture),
    }));

  const montage = (T.Montage_financier ?? [])
    .filter((q) => q.Visible && idsThemes.has(ref(q.Theme)))
    .sort(parOrdre)
    .map((q) => ({ id: q.id, theme: ref(q.Theme), question: texte(q.Question), reponse: texte(q.Reponse) }));

  return { themes, themesTotal: (T.Themes ?? []).length, besoinsParTheme, lignes: lignesPanorama, appels, montage, sousThemes, textes, reglage, tx };
}

// ---------- Dates ----------

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// Date Grist (secondes, minuit UTC) → « 20 novembre 2026 » (espaces insécables).
export function dateLongue(secondes) {
  if (!secondes) return "";
  const d = new Date(secondes * 1000);
  return [d.getUTCDate() === 1 ? "1er" : String(d.getUTCDate()), MOIS[d.getUTCMonth()], d.getUTCFullYear()].join(NBSP);
}

// Écart en jours entre aujourd’hui (heure de Paris) et une date Grist.
function joursAvant(secondes, aujourdhui) {
  const p = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(aujourdhui);
  const g = (t) => Number(p.find((x) => x.type === t).value);
  const jour = Date.UTC(g("year"), g("month") - 1, g("day")) / 1000;
  return Math.round((secondes - jour) / 86400);
}

export function delai(secondes, aujourdhui, tx = txDefaut) {
  if (!secondes) return "";
  const n = joursAvant(secondes, aujourdhui);
  if (n < 0) return "";
  if (n === 0) return tx("delai_aujourdhui");
  if (n === 1) return tx("delai_demain");
  return tx("delai_jours", { n });
}

// Texte du calendrier d’un appel (textes paramétrables : calendrier_* et delai_*).
export function calendrierAppel(a, aujourdhui, tx = txDefaut) {
  const heure = a.heure ? `${NBSP}${tx("calendrier_heure", { heure: a.heure })}` : "";
  if (a.statut === "Clos") return { date: a.cloture ? tx("calendrier_clos", { date: dateLongue(a.cloture) }) : tx("calendrier_clos_sans_date"), delai: "" };
  if (a.cloture) return { date: `${tx("calendrier_cloture", { date: dateLongue(a.cloture) })}${heure}`, delai: delai(a.cloture, aujourdhui, tx) };
  if (a.ouverture && a.statut === "À venir") return { date: tx("calendrier_ouverture", { date: dateLongue(a.ouverture) }), delai: "" };
  if (a.statut === "Au fil de l’eau") return { date: tx("calendrier_fil_eau"), delai: "" };
  return { date: "", delai: "" };
}

// ---------- Résultats ----------

const estClos = (a) => a.statut === "Clos";

// Appels à afficher : un de leurs besoins est coché ; sans besoin, un de leurs thèmes est coché.
/**
 * Un appel est retenu si, dans l’un de ses thèmes cochés, un des besoins de ses lignes est coché ;
 * dans un thème coché où il n’a aucun besoin (pas de financement, ou aucune ligne liée à un besoin), le thème suffit.
 */
export function appelRetenu(a, themesSel, besoinsSel) {
  return a.themes.some((t) => {
    if (!themesSel.has(t)) return false;
    const bs = a.besoinsParTheme.get(t) ?? [];
    return bs.length ? bs.some((b) => besoinsSel.has(b)) : true;
  });
}

export function appelsConcernes(M, themesSel, besoinsSel) {
  const retenus = M.appels.filter((a) => appelRetenu(a, themesSel, besoinsSel));
  const tri = (a, b) => (a.cloture || Infinity) - (b.cloture || Infinity) || a.nom.localeCompare(b.nom, "fr");
  const ouverts = retenus.filter((a) => !estClos(a)).sort(tri);
  const clos = retenus.filter(estClos).sort((a, b) => (b.cloture || 0) - (a.cloture || 0) || a.nom.localeCompare(b.nom, "fr"));
  return [...ouverts, ...clos];
}

// Résultats pour la sélection : par thème, puis par besoin coché.
export function resultats(M, themesSel, besoinsSel) {
  const blocs = [];
  const distinctes = new Set();
  for (const t of M.themes) {
    if (!themesSel.has(t.id)) continue;
    const parBesoin = [];
    for (const b of M.besoinsParTheme.get(t.id) ?? []) {
      if (!besoinsSel.has(b.id)) continue;
      const ls = M.lignes.filter((l) => l.theme === t.id && l.besoins.includes(b.id));
      ls.forEach((l) => distinctes.add(l.id));
      parBesoin.push({ besoin: b, lignes: ls });
    }
    if (parBesoin.length) blocs.push({ theme: t, besoins: parBesoin });
  }
  const appels = blocs.length ? appelsConcernes(M, themesSel, besoinsSel) : [];
  return { blocs, nbFinancements: distinctes.size, appels, nbClos: appels.filter(estClos).length, nbProches: appels.filter((a) => a.statut === "Clôture proche").length };
}

export const pluriel = (n, un, plusieurs) => `${n}${NBSP}${n > 1 ? plusieurs : un}`;

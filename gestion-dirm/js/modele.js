// Logique pure du widget de gestion : aucune dépendance au DOM ni à Grist (testable sous Node).

/* ---------- Décodage des valeurs de cellules Grist ---------- */

/** Liste de références Grist ["L", 1, 2] (ou déjà [1, 2]) -> [1, 2]. */
export function liste(valeur) {
  const v = Array.isArray(valeur) ? (valeur[0] === "L" ? valeur.slice(1) : valeur) : [];
  return v.filter(Number.isInteger);
}

/** Référence Grist -> identifiant de ligne, ou 0 si vide. */
export function ref(valeur) {
  return Number.isInteger(valeur) && valeur > 0 ? valeur : 0;
}

/** Table Grist en colonnes {id:[…], Col:[…]} -> tableau d'objets {id, Col…}. */
export function lignes(table) {
  if (!table || !Array.isArray(table.id)) return [];
  const cles = Object.keys(table).filter((k) => k !== "id");
  return table.id.map((id, i) => {
    const o = { id };
    for (const k of cles) o[k] = table[k][i];
    return o;
  });
}

const LISTES = { Panorama: ["Besoins"], Appels_a_projets: ["Themes", "Besoins"], Montage_financier: ["Financements"] };
const REFS = {
  Sous_themes: ["Theme"], Besoins: ["Theme"], Montage_financier: ["Theme"],
  Panorama: ["Sous_theme", "Financement", "Fiche_detaillee", "Theme"], Appels_a_projets: ["Financement"],
};

/** Index du document : une Map (id -> ligne) par table, valeurs de références normalisées. */
export function construireModele(tables) {
  const M = {};
  for (const [nom, brut] of Object.entries(tables)) {
    const l = lignes(brut);
    for (const x of l) {
      for (const c of LISTES[nom] ?? []) x[c] = liste(x[c]);
      for (const c of REFS[nom] ?? []) x[c] = ref(x[c]);
    }
    M[nom] = new Map(l.map((x) => [x.id, x]));
  }
  // Colonnes présentes dans chaque table : les colonnes facultatives (liens des financements, liens d'exemples) peuvent manquer.
  Object.defineProperty(M, "colonnes", { value: Object.fromEntries(Object.entries(tables).map(([nom, brut]) => [nom, Object.keys(brut ?? {})])), enumerable: false });
  // Organisme d'un financement : référence vers Organismes (identifiant dans `Organisme`, nom dans `OrganismeNom`).
  // Une ancienne colonne de texte est encore lue (nom seul, sans lien).
  for (const f of M.Financements?.values() ?? []) {
    const brut = f.Organisme;
    f.Organisme = Number.isInteger(brut) && brut > 0 ? brut : 0;
    f.OrganismeNom = typeof brut === "string" ? brut : (M.Organismes?.get(f.Organisme)?.Nom ?? "");
  }
  return M;
}

/* ---------- Dates et statut des appels à projets ---------- */

/** Secondes epoch (Date Grist) -> « AAAA-MM-JJ », ou « ». */
export function jourDepuisEpoch(s) {
  return typeof s === "number" && Number.isFinite(s) && s !== 0 ? new Date(s * 1000).toISOString().slice(0, 10) : "";
}

/** « AAAA-MM-JJ » -> secondes epoch UTC (minuit), ou null. */
export function epochDepuisJour(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000 : null;
}

export const jourLocal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Même règle que la formule Statut de Grist. `aujourdhui` : « AAAA-MM-JJ ». */
export function statutAppel(a, aujourdhui, seuilJours = 30) {
  if (a.Statut_particulier) return a.Statut_particulier;
  const ouverture = jourDepuisEpoch(a.Ouverture);
  const cloture = jourDepuisEpoch(a.Cloture);
  if (ouverture && ouverture > aujourdhui) return "À venir";
  if (!cloture) return "Au fil de l’eau";
  if (cloture < aujourdhui) return "Clos";
  const jours = Math.round((Date.parse(cloture) - Date.parse(aujourdhui)) / 86400000);
  return jours <= seuilJours ? "Clôture proche" : "Ouvert";
}

/* ---------- Ordre d'affichage ---------- */

const cleOrdre = (v) => (Number.isFinite(v) ? v : 1e9);

/** Lignes d'un groupe, dans l'ordre d'affichage (Ordre, puis identifiant). */
export function trier(membres) {
  return [...membres].sort((a, b) => cleOrdre(a.Ordre) - cleOrdre(b.Ordre) || a.id - b.id);
}

/** Déplacer une ligne de `delta` rangs (−1 : monter, +1 : descendre) dans son groupe.
 *  Renvoie [[id, nouvelOrdre], …] pour les seules lignes à modifier ; le groupe est renuméroté 1…n. */
export function deplacement(membres, id, delta) {
  const tri = trier(membres);
  const i = tri.findIndex((l) => l.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= tri.length) return [];
  [tri[i], tri[j]] = [tri[j], tri[i]];
  const avant = new Map(membres.map((l) => [l.id, l.Ordre]));
  return tri.map((l, k) => [l.id, k + 1]).filter(([x, ordre]) => avant.get(x) !== ordre);
}

/* ---------- Libellés ---------- */

/** Nom de l'organisme d'un financement (« » s'il n'en a pas). */
export const nomOrganisme = (f) => f?.OrganismeNom ?? (typeof f?.Organisme === "string" ? f.Organisme : "");

/** « Organisme – Nom » quand l'organisme est renseigné, sinon le nom. */
export function libelleFinancement(f) {
  if (!f) return "";
  const nom = f.Nom || "(sans nom)";
  const org = nomOrganisme(f);
  return org ? `${org} – ${nom}` : nom;
}

export const nomAffiche = (p, M) => p.Dispositif || libelleFinancement(M.Financements.get(p.Financement));

/* ---------- Visibilité publique : pourquoi une ligne est (in)visible ---------- */

/** Raisons pour lesquelles une ligne du panorama n'est pas visible (tableau vide : elle l'est). */
export function raisonsPanorama(p, M) {
  const r = [];
  const theme = M.Themes.get(p.Theme);
  const fin = M.Financements.get(p.Financement);
  if (!p.Publie) r.push("ligne non publiée");
  if (theme && !theme.Publie) r.push("thème non publié");
  if (!fin) r.push("aucun financement");
  else if (!fin.Actif) r.push("financement masqué");
  return r;
}

export function raisonsAppel(a, M) {
  const r = [];
  const fin = M.Financements.get(a.Financement);
  if (!a.Publie) r.push("appel non publié");
  if (fin && !fin.Actif) r.push("financement masqué");
  return r;
}

export function raisonsMontage(q, M) {
  const r = [];
  if (!q.Publie) r.push("étape non publiée");
  const theme = M.Themes.get(q.Theme);
  if (theme && !theme.Publie) r.push("thème non publié");
  if (q.Financements.some((id) => M.Financements.get(id) && !M.Financements.get(id).Actif)) r.push("financement cité masqué");
  return r;
}

/* ---------- Contenu d'une fiche (un thème) ---------- */

export function fiche(M, themeId) {
  const tous = (nom) => [...M[nom].values()];
  const theme = M.Themes.get(themeId);
  const sousThemes = trier(tous("Sous_themes").filter((s) => s.Theme === themeId));
  const besoins = trier(tous("Besoins").filter((b) => b.Theme === themeId));
  const panorama = tous("Panorama").filter((p) => p.Theme === themeId);
  const parSousTheme = new Map(sousThemes.map((s) => [s.id, trier(panorama.filter((p) => p.Sous_theme === s.id))]));
  const sansSousTheme = trier(panorama.filter((p) => !parSousTheme.has(p.Sous_theme)));
  const appels = tous("Appels_a_projets").filter((a) => a.Themes.includes(themeId));
  // Fiches détaillées désignées par les lignes de ce thème, dans l'ordre du panorama.
  const ordrePanorama = [...parSousTheme.values()].flat().concat(sansSousTheme);
  const fichesIds = [];
  for (const p of ordrePanorama) if (p.Fiche_detaillee && !fichesIds.includes(p.Fiche_detaillee)) fichesIds.push(p.Fiche_detaillee);
  const montage = trier(tous("Montage_financier").filter((q) => q.Theme === themeId));
  return { theme, sousThemes, besoins, parSousTheme, sansSousTheme, appels, fichesIds, montage };
}

/** Lignes d'un groupe d'ordre : la même table, le même thème (et le même sous-thème pour le panorama). */
export function groupeOrdre(M, table, l) {
  const tous = [...M[table].values()];
  if (table === "Themes") return tous;
  if (table === "Panorama") return tous.filter((p) => p.Theme === l.Theme && p.Sous_theme === l.Sous_theme);
  return tous.filter((x) => x.Theme === l.Theme);
}

/** Thèmes qui utilisent un financement (par les lignes de panorama). */
export function themesDuFinancement(M, financementId) {
  const ids = new Set();
  for (const p of M.Panorama.values()) if (p.Financement === financementId && p.Theme) ids.add(p.Theme);
  return trier([...ids].map((id) => M.Themes.get(id)).filter(Boolean));
}

/* ---------- Recherche et ajout de financements ---------- */

/** Minuscules, sans accents ni ponctuation, espaces simples : pour comparer des libellés. */
export function normaliser(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Financements dont l'organisme + le nom contiennent tous les mots de la requête (ordre alphabétique).
 *  Requête vide : tous les financements. */
export function rechercherFinancements(M, requete) {
  const mots = normaliser(requete).split(" ").filter(Boolean);
  return [...M.Financements.values()]
    .filter((f) => {
      const cible = normaliser(`${nomOrganisme(f)} ${f.Nom}`);
      return mots.every((m) => cible.includes(m));
    })
    .sort((a, b) => libelleFinancement(a).localeCompare(libelleFinancement(b), "fr", { numeric: true }));
}

/** Financements existants proches d'un organisme + nom saisis.
 *  `identiques` : même organisme et même nom (à une mise en forme près) ; `proches` : l'un contient l'autre. */
export function financementsSimilaires(M, organisme, nom) {
  const n = normaliser(nom);
  const o = normaliser(organisme);
  const res = { identiques: [], proches: [] };
  if (!n) return res;
  for (const f of M.Financements.values()) {
    const fn = normaliser(f.Nom);
    const fo = normaliser(nomOrganisme(f));
    if (!fn) continue;
    if (fn === n && fo === o) res.identiques.push(f);
    else if ((fn.includes(n) || n.includes(fn)) && (!o || !fo || o === fo || fo.includes(o) || o.includes(fo))) res.proches.push(f);
  }
  return res;
}

/** Rang à donner à une nouvelle ligne placée à la fin d'un groupe. */
export function prochainOrdre(membres) {
  const ordres = membres.map((l) => l.Ordre).filter(Number.isFinite);
  return (ordres.length ? Math.max(...ordres) : membres.length) + 1;
}

/** Lignes de panorama d'un thème qui utilisent déjà un financement. */
export function lignesDuFinancementDansTheme(M, financementId, themeId) {
  return [...M.Panorama.values()].filter((p) => p.Financement === financementId && p.Theme === themeId);
}

/** Appels existants dont le nom est identique ou proche de celui saisi (comparaison sans accents ni ponctuation). */
export function appelsSimilaires(M, nom) {
  const n = normaliser(nom);
  const res = { identiques: [], proches: [] };
  if (n.length < 4) return res;
  for (const a of M.Appels_a_projets.values()) {
    const an = normaliser(a.Nom);
    if (an.length < 4) continue;
    if (an === n) res.identiques.push(a);
    else if (an.includes(n) || n.includes(an)) res.proches.push(a);
  }
  return res;
}

/** Fiches détaillées dont le titre est identique ou proche de celui saisi. */
export function fichesSimilaires(M, titre) {
  const n = normaliser(titre);
  const res = { identiques: [], proches: [] };
  if (n.length < 4) return res;
  for (const f of M.Fiches_detaillees.values()) {
    const ft = normaliser(f.Titre);
    if (ft.length < 4) continue;
    if (ft === n) res.identiques.push(f);
    else if (ft.includes(n) || n.includes(ft)) res.proches.push(f);
  }
  return res;
}

/** « AAAA-MM-JJ » d'il y a un an, ou « » si la date est invalide. */
export function ilYaUnAn(aujourdhui) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(aujourdhui ?? "");
  return m ? jourDepuisEpoch(Date.UTC(Number(m[1]) - 1, Number(m[2]) - 1, Number(m[3])) / 1000) : "";
}

/** Appel encore publié dont la clôture remonte à plus d'un an (quel que soit son statut particulier). */
export function clotureAncienne(a, aujourdhui) {
  const limite = ilYaUnAn(aujourdhui);
  const cloture = jourDepuisEpoch(a.Cloture);
  return Boolean(a.Publie && limite && cloture && cloture < limite);
}

/* ---------- Suppression ---------- */

const sansElement = (liste, id) => {
  const reste = liste.filter((x) => x !== id);
  return reste.length ? ["L", ...reste] : null;
};

/** Ce qu'entraîne la suppression d'une ligne (pour informer avant de confirmer). */
export function impactSuppression(M, table, id) {
  const tous = (nom) => [...M[nom].values()];
  if (table === "Panorama") {
    const p = M.Panorama.get(id);
    const fiche = p?.Fiche_detaillee ? M.Fiches_detaillees.get(p.Fiche_detaillee) : null;
    const autres = fiche ? tous("Panorama").filter((x) => x.Fiche_detaillee === fiche.id && x.id !== id) : [];
    return { ficheOrpheline: fiche && !autres.length ? fiche : null };
  }
  if (table === "Fiches_detaillees") return { lignes: tous("Panorama").filter((x) => x.Fiche_detaillee === id) };
  if (table === "Besoins") {
    const lignes = tous("Panorama").filter((x) => x.Besoins.includes(id));
    return { lignes, appels: [], lignesSansBesoin: lignes.filter((x) => x.Besoins.length === 1) };
  }
  if (table === "Financements") return usagesFinancement(M, id);
  if (table === "Organismes") return { financements: tous("Financements").filter((f) => f.Organisme === id) };
  if (table === "Appels_a_projets") return { themes: M.Appels_a_projets.get(id)?.Themes ?? [] };
  // Thème et sous-thème : on ne les supprime que s'ils sont vides (ces listes disent ce qui reste à supprimer).
  if (table === "Themes") {
    return {
      sousThemes: tous("Sous_themes").filter((x) => x.Theme === id),
      besoins: tous("Besoins").filter((x) => x.Theme === id),
      lignes: tous("Panorama").filter((x) => x.Theme === id),
      montage: tous("Montage_financier").filter((x) => x.Theme === id),
      appels: tous("Appels_a_projets").filter((x) => x.Themes.includes(id)),
    };
  }
  if (table === "Sous_themes") return { lignes: tous("Panorama").filter((x) => x.Sous_theme === id) };
  return {};
}

/** Actions Grist à envoyer en un seul lot : nettoyage des liens, puis suppression.
 *  `avecFiche` : pour une ligne du panorama, supprime aussi sa fiche si plus aucune ligne ne la désigne. */
export function actionsSuppression(M, table, id, { avecFiche = false } = {}) {
  const imp = impactSuppression(M, table, id);
  const actions = [];
  if (table === "Fiches_detaillees" && imp.lignes.length) {
    actions.push(["BulkUpdateRecord", "Panorama", imp.lignes.map((x) => x.id), { Fiche_detaillee: imp.lignes.map(() => 0) }]);
  }
  if (table === "Besoins") {
    if (imp.lignes.length) actions.push(["BulkUpdateRecord", "Panorama", imp.lignes.map((x) => x.id), { Besoins: imp.lignes.map((x) => sansElement(x.Besoins, id)) }]);
  }
  actions.push(["RemoveRecord", table, id]);
  if (table === "Panorama" && avecFiche && imp.ficheOrpheline) actions.push(["RemoveRecord", "Fiches_detaillees", imp.ficheOrpheline.id]);
  return actions;
}

/* ---------- Maintenance : usages et doublons de financements ---------- */

/** Ce qui utilise un financement : lignes de panorama, appels et questions du montage. */
export function usagesFinancement(M, id) {
  const tous = (nom) => [...M[nom].values()];
  return {
    lignes: tous("Panorama").filter((p) => p.Financement === id),
    appels: tous("Appels_a_projets").filter((a) => a.Financement === id),
    questions: tous("Montage_financier").filter((q) => q.Financements.includes(id)),
  };
}

/** Identifiants des financements qui partagent le même organisme et le même nom (à une mise en forme près). */
export function doublonsFinancements(M) {
  const groupes = new Map();
  for (const f of M.Financements.values()) {
    const cle = normaliser(`${nomOrganisme(f)} ${f.Nom}`);
    if (!cle) continue;
    groupes.set(cle, [...(groupes.get(cle) ?? []), f.id]);
  }
  return new Set([...groupes.values()].filter((g) => g.length > 1).flat());
}

/** Un appel appartient à un thème quand il le cite : c'est ainsi que les fiches du client le rattachent. */
export function appelDuTheme(M, a, themeId) {
  return a.Themes.includes(themeId);
}

/**
 * Besoins d'un appel (règle B) : ceux des lignes du panorama qui ont le même financement que l'appel,
 * dans les thèmes où l'appel figure. Rien n'est saisi à la main : la colonne « Besoins » des appels n'est plus utilisée.
 */
export function besoinsDeduitsAppel(M, a) {
  if (!a.Financement) return [];
  const themes = a.Themes.length ? new Set(a.Themes) : null;
  const besoins = new Set();
  for (const p of M.Panorama.values()) if (p.Financement === a.Financement && (!themes || themes.has(p.Theme))) p.Besoins.forEach((b) => besoins.add(b));
  return [...besoins];
}

/* ---------- Actions sur toute une fiche (un thème) ---------- */

/** Ce que contient la fiche d'un thème (lignes de panorama, appels, questions du montage). */
export function elementsDuTheme(M, id) {
  const tous = (nom) => [...M[nom].values()];
  return {
    lignes: tous("Panorama").filter((p) => p.Theme === id),
    appels: tous("Appels_a_projets").filter((a) => appelDuTheme(M, a, id)),
    montage: tous("Montage_financier").filter((q) => q.Theme === id),
  };
}

/** Publication de tout ce qui n'est pas encore publié dans la fiche : éléments, points d'attention, actions Grist. */
export function planPublication(M, id, aujourdhui) {
  const theme = M.Themes.get(id);
  const { lignes, appels, montage } = elementsDuTheme(M, id);
  const aPublier = {
    theme: theme && !theme.Publie ? [theme] : [],
    lignes: lignes.filter((p) => !p.Publie),
    appels: appels.filter((a) => !a.Publie),
    montage: montage.filter((q) => !q.Publie),
  };
  const total = aPublier.theme.length + aPublier.lignes.length + aPublier.appels.length + aPublier.montage.length;
  const alertes = {
    financementsMasques: aPublier.lignes.filter((p) => {
      const f = M.Financements.get(p.Financement);
      return !f || !f.Actif;
    }),
    appelsPartages: aPublier.appels.filter((a) => a.Themes.some((t) => t !== id)),
    lignesSansBesoin: aPublier.lignes.filter((p) => p.Besoins.length === 0),
    appelsAnciens: aPublier.appels.filter((a) => clotureAncienne({ ...a, Publie: true }, aujourdhui)),
  };
  const actions = [];
  for (const [cle, table] of [["theme", "Themes"], ["lignes", "Panorama"], ["appels", "Appels_a_projets"], ["montage", "Montage_financier"]]) {
    const ids = aPublier[cle].map((x) => x.id);
    if (ids.length) actions.push(["BulkUpdateRecord", table, ids, { Publie: ids.map(() => true) }]);
  }
  return { aPublier, total, alertes, actions };
}

/** Suppression d'un thème et de tout son contenu. Les appels partagés avec d'autres thèmes sont conservés et détachés ;
 *  les fiches détaillées ne sont supprimées que si seules les lignes supprimées les désignent. Financements et organismes ne sont jamais touchés. */
export function planSuppressionTheme(M, id) {
  const tous = (nom) => [...M[nom].values()];
  const sousThemes = tous("Sous_themes").filter((x) => x.Theme === id);
  const besoins = tous("Besoins").filter((x) => x.Theme === id);
  const lignes = tous("Panorama").filter((p) => p.Theme === id);
  const montage = tous("Montage_financier").filter((q) => q.Theme === id);
  const lies = tous("Appels_a_projets").filter((a) => a.Themes.includes(id));
  const exclusif = (a) => a.Themes.every((t) => t === id);
  const appelsSupprimes = lies.filter(exclusif);
  const appelsDetaches = lies.filter((a) => !exclusif(a));
  const idsLignes = new Set(lignes.map((p) => p.id));
  const fichesSupprimees = [...new Set(lignes.map((p) => p.Fiche_detaillee).filter(Boolean))]
    .filter((fid) => tous("Panorama").filter((p) => p.Fiche_detaillee === fid).every((p) => idsLignes.has(p.id)))
    .map((fid) => M.Fiches_detaillees.get(fid))
    .filter(Boolean);
  const actions = [];
  if (appelsDetaches.length) {
    const liste = (valeurs) => (valeurs.length ? ["L", ...valeurs] : null);
    actions.push([
      "BulkUpdateRecord",
      "Appels_a_projets",
      appelsDetaches.map((a) => a.id),
      { Themes: appelsDetaches.map((a) => liste(a.Themes.filter((t) => t !== id))) },
    ]);
  }
  const retirer = (table, l) => {
    if (l.length) actions.push(["BulkRemoveRecord", table, l.map((x) => x.id)]);
  };
  retirer("Panorama", lignes);
  retirer("Fiches_detaillees", fichesSupprimees);
  retirer("Appels_a_projets", appelsSupprimes);
  retirer("Montage_financier", montage);
  retirer("Besoins", besoins);
  retirer("Sous_themes", sousThemes);
  actions.push(["RemoveRecord", "Themes", id]);
  return { sousThemes, besoins, lignes, montage, appelsSupprimes, appelsDetaches, fichesSupprimees, actions };
}

/* ---------- Demandes reçues (formulaires du widget public) ---------- */

export const STATUTS_DEMANDE = ["Nouveau", "En cours", "Traité", "Sans suite"];

/**
 * Réglages par défaut de la page « Demandes reçues ». Chaque clé peut être remplacée dans config.js (voir l'exemple commenté) ;
 * sans rien dans config.js, ces valeurs s'appliquent.
 */
export const REGLAGES_DEMANDES = {
  // Table des réglages (clé / texte) : « Parametrages », ou l'ancien nom « Textes_communs ». Facultative.
  tablesReglages: ["Parametrages", "Textes_communs"],
  // Vérification des nouvelles demandes sans recharger la page, toutes les N secondes (0 = jamais).
  actualisationDemandes: 60,
  // Tables où le formulaire du widget public enregistre les envois (facultatives : le widget s'ouvre même si elles n'existent pas).
  tablesDemandes: { besoins: "Demandes_financement", dispositifs: "Propositions_financeurs" },
  // Valeurs de la colonne « Statut » de ces deux tables (liste de choix dans Grist). Une case vide vaut « Nouveau ».
  statutsDemande: STATUTS_DEMANDE,
  // Courriel de réponse (texte à faire valider par la DIRM). {nom} et {intitule} sont remplacés par les données de la demande.
  courriels: {
    besoins: {
      sujet: "Votre demande de financement – DSF Sud-Atlantique",
      corps: "Bonjour {nom},\n\nNous avons bien reçu votre demande concernant « {intitule} » via le guide des financements du DSF Sud-Atlantique.\n\n{financements}[Votre réponse]\n\nCordialement,\nLa DIRM Sud-Atlantique",
    },
    dispositifs: {
      sujet: "Votre proposition de dispositif – DSF Sud-Atlantique",
      corps: "Bonjour {nom},\n\nNous avons bien reçu votre proposition « {intitule} » pour le guide des financements du DSF Sud-Atlantique.\n\n[Votre réponse]\n\nCordialement,\nLa DIRM Sud-Atlantique",
    },
  },
};

/** Colonnes de coordonnées effacées par « Anonymiser » (le contenu de la demande est conservé pour les statistiques). */
export const CHAMPS_PERSONNELS = { besoins: ["Nom_prenom", "Courriel", "Telephone"], dispositifs: ["Contact", "Courriel"] };

/** Les deux tables facultatives : présence, colonnes disponibles et lignes. */
export function construireDemandes(brutBesoins, brutDispositifs) {
  const une = (brut) => (brut && Array.isArray(brut.id) ? { presente: true, colonnes: Object.keys(brut), lignes: lignes(brut) } : { presente: false, colonnes: [], lignes: [] });
  return { besoins: une(brutBesoins), dispositifs: une(brutDispositifs) };
}

/** Statut d'une demande : la colonne « Statut », sinon l'ancienne case « Traitee », sinon « Nouveau ». */
export function statutDemande(d, statuts = STATUTS_DEMANDE) {
  const s = typeof d.Statut === "string" ? d.Statut.trim() : "";
  if (statuts.includes(s)) return s;
  return d.Traitee === true ? "Traité" : "Nouveau";
}

export const trierDemandes = (liste) => [...liste].sort((a, b) => (b.Date_envoi || 0) - (a.Date_envoi || 0) || b.id - a.id);

/** « A ; B ; C » -> ["A", "B", "C"]. */
export const decouper = (texte) => String(texte ?? "").split(";").map((x) => x.trim()).filter(Boolean);

/** Filtre : recherche libre sur les champs donnés, statut, et thème (nom du thème cité dans `champThemes`). */
export function filtrerDemandes(liste, { q = "", statut = "", theme = "" }, champsTexte, champThemes, statuts = STATUTS_DEMANDE) {
  const mots = normaliser(q).split(" ").filter(Boolean);
  return liste.filter((d) => {
    if (statut && statutDemande(d, statuts) !== statut) return false;
    if (theme && !decouper(d[champThemes]).includes(theme)) return false;
    if (!mots.length) return true;
    const cible = normaliser(champsTexte.map((c) => d[c] ?? "").join(" "));
    return mots.every((x) => cible.includes(x));
  });
}

const MOTS_VIDES = new Set(["pour", "dans", "avec", "des", "les", "une", "aux", "sur", "par", "entre", "leur", "plus", "ainsi"]);

/** Mots utiles d'un intitulé, pour lancer une recherche dans les financements (trois au plus). */
export function termesRecherche(texte) {
  return normaliser(texte).split(" ").filter((x) => x.length >= 4 && !MOTS_VIDES.has(x)).slice(0, 3).join(" ");
}

export const courrielValide = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s ?? "").trim());
export const telephoneValide = (s) => /^[0-9 +().-]{6,20}$/.test(String(s ?? "").trim());

/** Lien « mailto: » avec objet et texte pré-remplis ; chaîne vide si l'adresse n'est pas valable. */
export function lienCourriel(destinataire, { sujet, corps }, valeurs = {}) {
  if (!courrielValide(destinataire)) return "";
  const remplir = (t) => t.replace(/\{(\w+)\}/g, (_, cle) => valeurs[cle] || "");
  // financements proposés dans la réponse : à la place de {financements}, ou avant « [Votre réponse] » si le modèle n'a pas cette variable
  const avecFinancements = valeurs.financements && !corps.includes("{financements}") ? corps.replace("[Votre réponse]", "{financements}[Votre réponse]") : corps;
  return `mailto:${destinataire.trim()}?subject=${encodeURIComponent(remplir(sujet))}&body=${encodeURIComponent(remplir(avecFinancements))}`;
}

/* ---------- Réglages (table Paramétrages) et adresses de la page publique ---------- */

/** Lignes de la table de réglages (colonnes Cle et Texte) -> { cle: texte }. */
export function construireReglages(brut) {
  if (!brut || !Array.isArray(brut.id)) return {};
  const r = {};
  for (const l of lignes(brut)) if (typeof l.Cle === "string" && l.Cle.trim()) r[l.Cle.trim()] = String(l.Texte ?? l.Valeur ?? "").trim();
  return r;
}

/**
 * Adresses à diffuser à partir de l'adresse de la page publique saisie dans Paramétrages (clé url_page_publique) :
 * l'adresse normale et l'adresse en pseudo plein écran (?embed=true). Null si l'adresse n'est pas une adresse https/http valable.
 */
export function adressesPubliques(url) {
  const brute = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(brute)) return null;
  try {
    const u = new URL(brute);
    u.searchParams.delete("embed");
    const normale = u.toString();
    u.searchParams.set("embed", "true");
    return { normale, pleinEcran: u.toString() };
  } catch {
    return null;
  }
}

/**
 * Les colonnes de références d'une demande (thèmes, besoins) deviennent des noms séparés par « ; » pour tout l'affichage
 * et les recherches ; les identifiants restent dans d._ids. Les anciennes demandes (texte) ne changent pas.
 */
export function resoudreReferences(demandes, M) {
  const ids = (v) => (Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : null);
  const colonnes = { besoins: { Themes_choisis: ["Themes", "Nom"], Besoins_choisis: ["Besoins", "Libelle"] }, dispositifs: { Themes_concernes: ["Themes", "Nom"] } };
  for (const [t, champs] of Object.entries(colonnes)) {
    for (const d of demandes[t]?.lignes ?? []) {
      d._ids = {};
      for (const [col, [table, champ]] of Object.entries(champs)) {
        const liste = ids(d[col]);
        if (!liste) continue;
        d._ids[col] = liste;
        d[col] = liste.map((id) => M[table].get(id)?.[champ]).filter(Boolean).join(" ; ");
      }
    }
  }
  return demandes;
}

/** Liens « [libellé](https://adresse) » d'un texte (et adresses seules) : [{ libelle, url }]. */
export function analyserLiens(texte) {
  const res = [];
  for (const m of String(texte ?? "").matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s|)]+)/g)) {
    const url = m[2] ?? m[3];
    if (url && !res.some((x) => x.url === url)) res.push({ libelle: m[1] ?? url, url });
  }
  return res;
}

/** Liens d'une ligne du panorama : ceux de sa fiche s'ils existent, sinon ceux de son financement (comme sur la page publique). */
export function liensDeLigne(M, p) {
  const propres = analyserLiens(M.Fiches_detaillees.get(p.Fiche_detaillee)?.Liens);
  return propres.length ? propres : analyserLiens(M.Financements.get(p.Financement)?.Liens);
}

/** Texte ajouté à une réponse par courriel : les lignes du guide proposées, avec leur lien. Chaîne vide s'il n'y en a pas. */
export function texteFinancementsPourReponse(M, idsLignes) {
  const lignes = idsLignes.map((id) => M.Panorama.get(id)).filter(Boolean);
  if (!lignes.length) return "";
  const items = lignes.map((p) => {
    const nom = p.Nom_affiche || M.Financements.get(p.Financement)?.Nom || "Financement";
    const lien = liensDeLigne(M, p)[0]?.url;
    return `- ${nom}${lien ? ` : ${lien}` : ""}`;
  });
  return `Dans le guide, ${lignes.length > 1 ? "vous pouvez consulter ces financements" : "vous pouvez consulter ce financement"} :\n${items.join("\n")}\n\n`;
}

/**
 * Recherche libre dans les lignes du panorama, dès la première lettre : un mot court (1 ou 2 lettres) doit être le début d'un mot,
 * un mot plus long peut se trouver n'importe où ; tous les mots doivent être trouvés (sans tenir compte des accents ni de la casse).
 */
export function chercherLignes(M, texte, limite = 20) {
  const mots = normaliser(texte).split(" ").filter(Boolean);
  if (!mots.length) return { lignes: [], total: 0 };
  const commence = (cible, mot) => cible.split(" ").some((w) => w.startsWith(mot));
  const trouvees = [];
  for (const p of M.Panorama.values()) {
    const f = M.Financements.get(p.Financement);
    const organisme = f ? M.Organismes.get(f.Organisme)?.Nom ?? "" : "";
    const theme = M.Themes.get(p.Theme);
    const nom = p.Nom_affiche || f?.Nom || "";
    const cible = normaliser([nom, f?.Nom, organisme, theme?.Nom, p.A_utiliser_pour, p.Fonctionnement, p.Acces].filter(Boolean).join(" "));
    if (!mots.every((x) => (x.length <= 2 ? commence(cible, x) : cible.includes(x)))) continue;
    const ciblesNom = normaliser(`${nom} ${organisme}`);
    const debutNom = mots.filter((x) => commence(ciblesNom, x)).length;
    const dansNom = mots.filter((x) => ciblesNom.includes(x)).length;
    trouvees.push({ id: p.id, nom, financement: f ? [organisme, f.Nom].filter(Boolean).join(" – ") : "", theme: theme ? `${theme.Code} · ${theme.Nom}` : "", ordre: theme?.Code ?? "", debutNom, dansNom,
      aUtiliser: p.A_utiliser_pour ?? "", fonctionnement: p.Fonctionnement ?? "", acces: p.Acces ?? "", liens: liensDeLigne(M, p) });
  }
  trouvees.sort((a, b) => b.debutNom - a.debutNom || b.dansNom - a.dansNom || a.ordre.localeCompare(b.ordre, "fr", { numeric: true }) || a.nom.localeCompare(b.nom, "fr"));
  return { lignes: trouvees.slice(0, limite), total: trouvees.length };
}

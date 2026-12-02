// Widget public « Financements mobilisables » : choix des thèmes et des besoins, résultats, formulaires.
import { CONFIG } from "./config.js";
import { enregistrerEnvoi } from "./envoi.js";
import { construireModele, resultats, calendrierAppel, pluriel, estActif, colonnesDe, REGLAGES_DEFAUT } from "./modele.js";
import { rendre as rendreMd } from "./markdown.js";
import { typographieFr, lignesDe, surUneLigne } from "./typo.js";
import { h, $, vider, FINE, lienExterne } from "./dom.js";
import { ouvrirFormulaire } from "./formulaires.js";

let M = null;
const etat = { themes: new Set(), besoins: new Set(), facade: "" };
const TABLES_REGLAGES = CONFIG.tablesReglages ?? ["Parametrages", "Textes_communs"];
const ORDRE_FACADES = CONFIG.facades ?? ["Manche-Est - Mer du Nord", "Nord-Atlantique - Manche Ouest", "Sud-Atlantique", "Méditerranée"];
let boutonOrigine = null;

const BADGES = {
  "Ouvert": "fr-badge--success",
  "Au fil de l’eau": "fr-badge--info",
  "Clôture proche": "fr-badge--warning",
  "À venir": "fr-badge--new",
  "Annoncé": "fr-badge--new",
  "Phase 2 réservée": "fr-badge--new",
  "Ouvert sous conditions": "fr-badge--info",
};

// ---------- Chargement ----------

function chargerScript(src) {
  if (window.grist) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Impossible de charger l’API de Grist."));
    document.head.append(s);
  });
}

function afficherErreur(message) {
  const zone = $("erreurs");
  vider(zone);
  zone.append(h("div", { class: "fr-alert fr-alert--error" }, h("h2", { class: "fr-alert__title" }, "Les financements ne peuvent pas être affichés"), h("p", {}, message)));
}

let colonnes = {}; // choix des colonnes de type Choix (formulaires), lus dans Grist

async function charger() {
  const tables = {};
  const lues = await Promise.all(CONFIG.tables.filter((t) => !TABLES_REGLAGES.includes(t)).map(async (t) => [t, await window.grist.docApi.fetchTable(t)]));
  for (const [nom, t] of lues) tables[nom] = t;
  // Réglages de la page d'accueil : table « Parametrages » (ou l'ancienne « Textes_communs »), facultative.
  for (const nom of TABLES_REGLAGES) {
    try {
      tables.Parametrages = await window.grist.docApi.fetchTable(nom);
      break;
    } catch {
      /* table absente : réglages par défaut */
    }
  }
  // Métadonnées de Grist (définition des colonnes) : les listes de choix des formulaires viennent des colonnes de type Choix.
  try {
    colonnes = colonnesDe(await window.grist.docApi.fetchTable("_grist_Tables"), await window.grist.docApi.fetchTable("_grist_Tables_column"));
  } catch (err) {
    console.warn("Widget public : définition des colonnes illisible, les champs à choix seront en saisie libre.", err);
    colonnes = {};
  }
  M = construireModele(tables, new Date(), CONFIG.seuilClotureJours, CONFIG.organismesNonAffiches);
  if (!M.themes.length) console.warn(`Widget public : aucun thème publié (${M.themesTotal} thème(s) dans le document). Cochez « Publie » sur au moins un thème de la table Themes.`);
}

// ---------- Éléments communs ----------

function paragraphes(texte) {
  return texte.split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => h("p", {}, p));
}

function caseACocher(id, libelle, coche, surChangement, fort = false) {
  const input = h("input", { type: "checkbox", id, checked: coche || false, onchange: (e) => surChangement(e.target.checked) });
  return h("div", { class: fort ? "fr-checkbox-group pub-toutsel" : "fr-checkbox-group" }, input, h("label", { class: "fr-label", for: id }, fort ? h("strong", {}, libelle) : libelle));
}

const adresseSure = (url, defaut) => (/^(https?:\/\/|assets\/)/.test(url) ? url : defaut);

/** Titres, logo et textes de la page d'accueil : valeurs de la table Paramétrages, sinon valeurs par défaut. */
/** Écrit un texte réglé dans Grist : typographie française automatique, « | » ou Alt+Entrée = saut de ligne. */
function ecrireTexte(el, texte) {
  vider(el);
  lignesDe(texte).forEach((ligne, i) => el.append(...(i ? [h("br")] : []), typographieFr(ligne)));
}

function appliquerReglages() {
  const r = M.reglage;
  document.title = surUneLigne(r("titre_page"));
  ecrireTexte($("marque-intitule"), r("marque_intitule"));
  $("logo-marianne").src = adresseSure(r("logo_marianne_url"), REGLAGES_DEFAUT.logo_marianne_url);
  const logo = $("logo-dsf");
  logo.src = adresseSure(r("logo_dsf_url"), REGLAGES_DEFAUT.logo_dsf_url);
  logo.alt = r("logo_dsf_alt");
  // Textes fixes de la page : l'attribut data-reglage de chaque élément désigne sa clé.
  document.querySelectorAll("[data-reglage]").forEach((el) => ecrireTexte(el, M.tx(el.dataset.reglage)));
  document.querySelectorAll("[data-etape]").forEach((el) => { el.textContent = M.tx("etiquette_etape", { n: el.dataset.etape }); });
}

function rendreAvertissement() {
  const zone = $("avert");
  vider(zone);
  const texte = M.textes.bandeau_avertissement;
  if (texte) {
    zone.append(h("section", { class: "pub-avert", "aria-labelledby": "t-avert" },
      h("h2", { class: "pub-avert__titre", id: "t-avert" }, M.reglage("titre_avertissement")),
      h("div", { class: "pub-avert__texte pub-justifie" }, rendreMd(texte, { niveauTitre: 3 }))));
  }
  const contact = $("contact");
  vider(contact);
  if (M.textes.contact) contact.append(`${M.tx("intro_contact")} `, h("a", { href: `mailto:${M.textes.contact}` }, M.textes.contact), ".");
}

// ---------- Façade maritime (filtre masqué tant que le réglage « filtre_facade » n'est pas activé) ----------

const themesAffiches = () => (etat.facade ? M.themes.filter((t) => !t.facade || t.facade === etat.facade) : M.themes);

function facadesDisponibles() {
  const rang = (f) => (ORDRE_FACADES.includes(f) ? ORDRE_FACADES.indexOf(f) : 99);
  return [...new Set(M.themes.map((t) => t.facade).filter(Boolean))].sort((x, y) => rang(x) - rang(y) || x.localeCompare(y, "fr"));
}

function rendreFacades() {
  const bloc = $("bloc-facade");
  const facades = facadesDisponibles();
  bloc.hidden = !(estActif(M.reglage("filtre_facade")) && facades.length);
  if (bloc.hidden) {
    etat.facade = "";
    return;
  }
  const panneau = $("panneau-facade");
  vider(panneau);
  const options = [["", M.tx("libelle_toutes_facades")], ...facades.map((f) => [f, f])];
  panneau.append(h("fieldset", { class: "pub-groupe" }, h("legend", { class: "fr-sr-only" }, M.tx("titre_etape_facade")),
    h("div", { class: "pub-cases" }, options.map(([valeur, libelle], i) => h("div", { class: "fr-radio-group" },
      h("input", { type: "radio", name: "facade", id: `fa-${i}`, value: valeur, checked: valeur === etat.facade, onchange: () => surFacade(valeur) }),
      h("label", { class: "fr-label", for: `fa-${i}` }, libelle))))));
}

function surFacade(facade) {
  etat.facade = facade;
  const visibles = new Set(themesAffiches().map((t) => t.id));
  for (const id of [...etat.themes]) {
    if (visibles.has(id)) continue;
    etat.themes.delete(id);
    for (const b of M.besoinsParTheme.get(id) ?? []) etat.besoins.delete(b.id);
  }
  rendreThemes();
  majSelection();
}

// ---------- Étape 1 : thèmes ----------

function rendreThemes() {
  const panneau = $("panneau-themes");
  vider(panneau);
  if (!themesAffiches().length) {
    panneau.append(h("p", { class: "pub-mention" }, M.themes.length ? M.tx("message_aucun_theme_facade") : M.tx("message_aucun_theme_publie")));
    return;
  }
  const liste = h("div", { class: "pub-cases" }, themesAffiches().map((t) => caseACocher(`th-${t.id}`, t.Nom, etat.themes.has(t.id), (coche) => surTheme(t.id, coche))));
  panneau.append(h("fieldset", { class: "pub-groupe" }, h("legend", { class: "fr-sr-only" }, "Thèmes"), caseACocher("th-tous", M.tx("libelle_tout_selectionner"), false, surTousThemes, true), liste));
}

function surTheme(id, coche) {
  if (coche) etat.themes.add(id);
  else {
    etat.themes.delete(id);
    for (const b of M.besoinsParTheme.get(id) ?? []) etat.besoins.delete(b.id);
  }
  majSelection();
}

function surTousThemes(coche) {
  etat.themes = new Set(coche ? themesAffiches().map((t) => t.id) : []);
  if (!coche) etat.besoins = new Set();
  themesAffiches().forEach((t) => { const c = $(`th-${t.id}`); if (c) c.checked = coche; });
  majSelection();
}

function majThemes() {
  if (!themesAffiches().length) {
    $("compte-themes").textContent = M.tx("compte_aucun_theme");
    return;
  }
  const n = etat.themes.size;
  $("compte-themes").textContent = n ? pluriel(n, "thème sélectionné", "thèmes sélectionnés") : M.tx("message_themes_attente");
  const tous = $("th-tous");
  if (tous) tous.checked = themesAffiches().length > 0 && n === themesAffiches().length;
  themesAffiches().forEach((t) => { const c = $(`th-${t.id}`); if (c) c.checked = etat.themes.has(t.id); });
  const tags = $("tags-themes");
  vider(tags);
  M.themes.filter((t) => etat.themes.has(t.id)).forEach((t) => tags.append(h("li", {}, h("p", { class: "fr-tag" }, t.Nom))));
}

function rendrePresentations() {
  const zone = $("presentations");
  vider(zone);
  for (const t of M.themes.filter((x) => etat.themes.has(x.id))) {
    const sigles = String(t.Sigles_utiles ?? "").split(";").map((s) => s.trim()).filter(Boolean);
    zone.append(h("div", { class: "fr-callout pub-presentation" },
      h("h3", { class: "fr-callout__title fr-h6" }, t.Nom),
      paragraphes(String(t.Description ?? "")).map((p) => { p.className = "fr-callout__text pub-justifie"; return p; }),
      sigles.length ? h("details", { class: "pub-sigles" }, h("summary", {}, M.tx("libelle_sigles")), h("ul", {}, sigles.map((s) => h("li", {}, s)))) : null));
  }
}

// ---------- Étape 2 : besoins ----------

function rendreBesoins() {
  const liste = $("liste-besoins");
  const panneau = $("panneau-besoins");
  const choisis = M.themes.filter((t) => etat.themes.has(t.id));
  vider(panneau);
  liste.hidden = choisis.length === 0;
  $("aide-besoins").textContent = choisis.length ? M.tx("aide_besoins") : M.tx("aide_besoins_attente");
  if (!choisis.length) return;
  const tous = caseACocher("bs-tous", M.tx("libelle_tout_selectionner"), false, surTousBesoins, true);
  panneau.append(tous);
  for (const t of choisis) {
    const bes = M.besoinsParTheme.get(t.id) ?? [];
    panneau.append(h("fieldset", { class: "pub-groupe" },
      h("legend", {}, `${t.Nom} · ${pluriel(bes.length, "besoin", "besoins")}`),
      bes.length ? h("div", { class: "pub-cases" }, bes.map((b) => caseACocher(`bs-${b.id}`, b.libelle, etat.besoins.has(b.id), (coche) => surBesoin(b.id, coche))))
        : h("p", { class: "pub-mention" }, M.tx("message_aucun_besoin"))));
  }
  majBesoins();
}

const besoinsDisponibles = () => M.themes.filter((t) => etat.themes.has(t.id)).flatMap((t) => M.besoinsParTheme.get(t.id) ?? []);

function surBesoin(id, coche) {
  if (coche) etat.besoins.add(id);
  else etat.besoins.delete(id);
  majBesoins();
  rendreResultats();
}

function surTousBesoins(coche) {
  const dispo = besoinsDisponibles();
  etat.besoins = new Set(coche ? dispo.map((b) => b.id) : []);
  dispo.forEach((b) => { const c = $(`bs-${b.id}`); if (c) c.checked = coche; });
  majBesoins();
  rendreResultats();
}

function majBesoins() {
  const dispo = besoinsDisponibles();
  const n = dispo.filter((b) => etat.besoins.has(b.id)).length;
  $("compte-besoins").textContent = n ? pluriel(n, "besoin sélectionné", "besoins sélectionnés") : M.tx("message_besoins_attente");
  const tous = $("bs-tous");
  if (tous) tous.checked = dispo.length > 0 && n === dispo.length;
}

// ---------- Étape 3 : résultats ----------

function tableDsfr(legende, entetes, lignes, classe = "") {
  return h("div", { class: `fr-table fr-table--no-caption pub-table ${classe}`.trim() }, h("div", { class: "fr-table__wrapper" }, h("div", { class: "fr-table__container" }, h("div", { class: "fr-table__content" },
    h("table", {}, h("caption", {}, legende), h("thead", {}, h("tr", {}, entetes.map((e) => h("th", { scope: "col" }, e)))), h("tbody", {}, lignes))))));
}

const aDetail = (l) => Boolean(l.aUtiliser || l.fonctionnement || l.acces || l.fiche?.rubriques.length || l.liens.length);

/** Contenu déplié d'un financement : textes du panorama, rubriques de la fiche détaillée, liens (construit à l'ouverture). */
function detailLigne(l) {
  const dl = h("dl", { class: "pub-def" });
  const liste = (liens) => h("ul", { class: "pub-liens" }, liens.map((k) => h("li", {}, lienExterne(k.url, k.libelle))));
  const ajouter = (libelle, markdown, liens = []) => {
    if (!markdown && !liens.length) return;
    dl.append(h("dt", {}, libelle), h("dd", { class: "pub-justifie" }, markdown ? rendreMd(markdown) : null, liens.length ? liste(liens) : null));
  };
  ajouter(M.tx("libelle_a_utiliser"), l.aUtiliser);
  ajouter(M.tx("libelle_fonctionnement"), l.fonctionnement);
  ajouter(M.tx("libelle_acces"), l.acces);
  const rubriques = l.fiche?.rubriques ?? [];
  for (const r of rubriques.filter((x) => x.cle !== "Exemple_de_projet")) ajouter(r.libelle, r.texte);
  // Deux espaces distincts : les sources du financement, puis les exemples de projets (jamais présentés comme des liens de candidature).
  if (l.liens.length) dl.append(h("dt", {}, M.tx("libelle_liens")), h("dd", {}, liste(l.liens)));
  for (const r of rubriques.filter((x) => x.cle === "Exemple_de_projet")) ajouter(r.libelle, r.texte, r.liens);
  return dl.children.length ? dl : null;
}

function elementFinancement(l, idBesoin) {
  if (!aDetail(l)) return h("li", { class: "pub-fin" }, h("span", { class: "pub-fin__nom" }, l.nom));
  const idDetail = `det-${idBesoin}-${l.id}`;
  return h("li", { class: "pub-fin" },
    h("button", { type: "button", class: "pub-fin__bouton", "aria-expanded": "false", "aria-controls": idDetail, "data-ligne": l.id, "data-fin": l.financement || false },
      h("span", { class: "pub-fin__nom" }, l.nom), h("span", { class: "fr-icon-arrow-down-s-line pub-chevron", "aria-hidden": "true" })),
    h("div", { class: "pub-fin__detail", id: idDetail, hidden: true }));
}

function basculerFinancement(bouton, forcer) {
  const panneau = $(bouton.getAttribute("aria-controls"));
  const ouvrir = forcer ?? bouton.getAttribute("aria-expanded") !== "true";
  if (ouvrir && !panneau.firstChild) {
    const detail = detailLigne(M.lignes.find((x) => x.id === Number(bouton.dataset.ligne)) ?? {});
    if (detail) panneau.append(detail);
  }
  bouton.setAttribute("aria-expanded", String(ouvrir));
  panneau.hidden = !ouvrir;
}

/** Depuis un appel : ouvre et montre la ligne de son financement dans le tableau général. */
function versFinancement(idFinancement) {
  const bouton = document.querySelector(`#resultats-corps button.pub-fin__bouton[data-fin="${idFinancement}"]`);
  if (!bouton) return;
  basculerFinancement(bouton, true);
  bouton.scrollIntoView({ block: "center" });
  bouton.focus();
}

function surClicResultats(ev) {
  const fin = ev.target.closest("button.pub-fin__bouton");
  if (fin) return basculerFinancement(fin);
  const vers = ev.target.closest("button[data-vers-fin]");
  if (vers) versFinancement(vers.dataset.versFin);
}

function montageTheme(theme) {
  const questions = M.montage.filter((q) => q.theme === theme.id);
  if (!questions.length) return null;
  return h("details", { class: "pub-liste pub-montage" },
    h("summary", {}, h("span", { class: "pub-liste__compte" }, `${M.tx("libelle_montage")} · ${pluriel(questions.length, "question", "questions")}`), h("span", { class: "fr-icon-arrow-down-s-line pub-chevron", "aria-hidden": "true" })),
    h("div", { class: "pub-liste__panneau" }, h("dl", { class: "pub-qr" }, questions.flatMap((q) => [h("dt", {}, q.question), h("dd", { class: "pub-justifie" }, rendreMd(q.reponse))]))));
}

function blocTheme(bloc) {
  const lignes = bloc.besoins.map(({ besoin, lignes: ls }) => h("tr", {},
    h("th", { scope: "row" }, besoin.libelle),
    h("td", {}, ls.length ? h("ul", { class: "pub-financeurs" }, ls.map((l) => elementFinancement(l, besoin.id))) : h("span", { class: "pub-mention" }, M.tx("message_aucun_financement_besoin")))));
  return h("div", { class: "pub-theme" },
    h("h3", { class: "fr-h5 pub-theme__titre" }, bloc.theme.Nom),
    tableDsfr(`Financements correspondant aux besoins sélectionnés, thème ${bloc.theme.Nom}`, [M.tx("entete_besoin"), M.tx("entete_financements")], lignes, "pub-table--financements"),
    montageTheme(bloc.theme));
}

function ligneAppel(a, financementsAffiches) {
  const cal = calendrierAppel(a, new Date(), M.tx);
  const classeBadge = BADGES[a.statut] ?? "";
  const rattache = a.financeur && a.financement && financementsAffiches.has(a.financement)
    ? [`${M.tx("libelle_dispositif")}${FINE}: `, h("button", { type: "button", class: "pub-lien-fin", "data-vers-fin": a.financement }, a.financeur)]
    : a.financeur;
  return h("tr", { class: a.statut === "Clos" ? "pub-ligne-close" : false },
    h("th", { scope: "row" }, a.lien ? lienExterne(a.lien, a.nom) : a.nom, rattache ? h("span", { class: "pub-financeur" }, rattache) : null),
    h("td", {}, h("p", { class: `fr-badge fr-badge--sm fr-badge--no-icon ${classeBadge}`.trim() }, a.statut)),
    h("td", {}, cal.date, cal.delai ? h("span", { class: "pub-delai" }, cal.delai) : null),
    h("td", { class: "pub-appel__texte" }, a.texte ? rendreMd(a.texte) : null,
      a.conditions ? h("details", { class: "pub-conditions" }, h("summary", {}, M.tx("libelle_conditions")), h("div", { class: "pub-conditions__texte" }, rendreMd(a.conditions))) : null));
}

function rendreResultats() {
  const resume = $("resume");
  const corps = $("resultats-corps");
  vider(corps);
  $("zone-pdf").hidden = true;
  const dispo = besoinsDisponibles();
  if (!etat.themes.size) { resume.textContent = M.tx("message_resultats_attente"); return; }
  if (!dispo.some((b) => etat.besoins.has(b.id))) { resume.textContent = M.tx("message_resultats_besoin"); return; }

  const r = resultats(M, etat.themes, etat.besoins);
  const appels = r.appels.length;
  resume.textContent = `${pluriel(r.nbFinancements, "financement mobilisable", "financements mobilisables")} et ${pluriel(appels, "appel à projets", "appels à projets")} pour votre sélection.`;
  if (!r.nbFinancements && !appels) {
    corps.append(h("div", { class: "pub-vide" }, h("h3", { class: "fr-h5" }, M.tx("titre_aucun_resultat")),
      h("p", {}, M.tx("message_aucun_resultat"))));
    return;
  }
  $("zone-pdf").hidden = false;
  corps.append(h("p", { class: "pub-info" }, h("span", { class: "fr-icon-external-link-line", "aria-hidden": "true" }), ` ${M.tx("info_liens_externes")}`));
  corps.append(h("section", { class: "pub-section", "aria-labelledby": "t-financements" },
    h("h3", { class: "fr-h4", id: "t-financements" }, M.tx("titre_financements")), r.blocs.map(blocTheme)));
  const financementsAffiches = new Set(r.blocs.flatMap((b) => b.besoins.flatMap((x) => x.lignes.map((l) => l.financement))).filter(Boolean));
  const titreZoom = M.reglage("titre_zoom_appels");
  if (appels) {
    corps.append(h("section", { class: "pub-section", "aria-labelledby": "t-appels" },
      h("h3", { class: "fr-h4", id: "t-appels" }, `${titreZoom} · ${pluriel(appels, "appel", "appels")}`),
      h("p", { class: "pub-chapo-zoom" }, M.reglage("intro_zoom_appels")),
      r.nbProches ? h("div", { class: "fr-alert fr-alert--warning fr-alert--sm pub-alerte-delai" }, h("p", {}, `${pluriel(r.nbProches, "appel se termine", "appels se terminent")} dans les ${CONFIG.seuilClotureJours}${FINE}prochains jours.`)) : null,
      tableDsfr("Appels à projets correspondant aux besoins sélectionnés", [M.tx("entete_appel"), M.tx("entete_statut"), M.tx("entete_calendrier"), M.tx("entete_objet")], r.appels.map((a) => ligneAppel(a, financementsAffiches)), "pub-table--appels"),
      r.nbClos ? h("p", { class: "pub-info" }, h("span", { class: "fr-icon-information-line", "aria-hidden": "true" }), ` ${M.tx("note_appels_clos")}`) : null));
  } else {
    corps.append(h("section", { class: "pub-section", "aria-labelledby": "t-appels" }, h("h3", { class: "fr-h4", id: "t-appels" }, titreZoom),
      h("p", {}, M.tx("message_aucun_appel"))));
  }
}

function majSelection() {
  majThemes();
  rendrePresentations();
  rendreBesoins();
  rendreResultats();
}

// ---------- Formulaires ----------

function fermerFormulaire() {
  $("vue-formulaire").hidden = true;
  vider($("vue-formulaire"));
  $("vue-principale").hidden = false;
  boutonOrigine?.focus();
}

function ouvrir(type, bouton) {
  boutonOrigine = bouton;
  const themesChoisis = M.themes.filter((t) => etat.themes.has(t.id));
  const ctx = {
    themes: themesChoisis.map((t) => ({ id: t.id, nom: t.Nom })),
    besoins: besoinsDisponibles().filter((b) => etat.besoins.has(b.id)).map((b) => ({ id: b.id, nom: b.libelle })),
    themesPublies: M.themes.map((t) => ({ id: t.id, nom: t.Nom })),
    contact: M.textes.contact || "",
    tx: M.tx,
    choix: (table, colonne) => colonnes[`${table}.${colonne}`]?.choix ?? [],
    rgpdUrl: /^https?:\/\//.test(M.textes.rgpd_url ?? "") ? M.textes.rgpd_url : "",
    retour: fermerFormulaire,
    enregistrer: (table, champs) => enregistrerEnvoi(table, champs, { config: CONFIG.envoiFormulaires, docApi: window.grist.docApi }),
  };
  $("vue-principale").hidden = true;
  $("vue-formulaire").hidden = false;
  ouvrirFormulaire(type, ctx).focus();
  window.scrollTo(0, 0);
}

// ---------- PDF ----------

let urlPdf = null;
let declencheurPdf = null;

function libererPdf() {
  if (urlPdf) URL.revokeObjectURL(urlPdf);
  urlPdf = null;
  $("dlg-pdf-apercu").removeAttribute("src");
}

function fermerPdf() {
  const dlg = $("dlg-pdf");
  if (typeof dlg.close === "function") dlg.close();
  else {
    dlg.removeAttribute("open");
    surFermeturePdf();
  }
}

function surFermeturePdf() {
  libererPdf();
  declencheurPdf?.focus();
}

async function ouvrirPdf(declencheur) {
  declencheurPdf = declencheur;
  const dlg = $("dlg-pdf");
  const etatPdf = $("dlg-pdf-etat");
  const lien = $("dlg-pdf-telecharger");
  $("dlg-pdf-corps").hidden = true;
  lien.hidden = true;
  etatPdf.textContent = M.tx("pdf_attente");
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
  try {
    const { genererPdf } = await import("./pdf.js");
    const r = await genererPdf({ M, themesSel: etat.themes, besoinsSel: etat.besoins, aujourdhui: new Date(), config: CONFIG.pdf, facade: etat.facade });
    libererPdf();
    urlPdf = URL.createObjectURL(r.blob);
    $("dlg-pdf-message").textContent = M.tx("pdf_message", { date: r.date, pages: r.libelle });
    $("dlg-pdf-apercu").src = urlPdf;
    lien.href = urlPdf;
    lien.download = r.nom;
    etatPdf.textContent = M.tx("pdf_pret", { pages: r.libelle });
    $("dlg-pdf-corps").hidden = false;
    lien.hidden = false;
  } catch (err) {
    console.error(err);
    etatPdf.textContent = M.tx("pdf_erreur");
  }
}

// ---------- Démarrage ----------

async function demarrer() {
  try {
    await chargerScript(CONFIG.scriptApiGrist);
    window.grist.ready({ requiredAccess: "full" });
    await charger();
  } catch (err) {
    console.error(err);
    afficherErreur("Vérifiez que le widget a accès au document et que les tables nécessaires sont lisibles.");
    $("compte-themes").textContent = "";
    return;
  }
  appliquerReglages();
  rendreAvertissement();
  rendreFacades();
  rendreThemes();
  majSelection();
  $("resultats-corps").addEventListener("click", surClicResultats);
  $("btn-demande").addEventListener("click", (e) => ouvrir("demande", e.currentTarget));
  $("btn-financeur").addEventListener("click", (e) => ouvrir("financeur", e.currentTarget));
  $("btn-pdf").addEventListener("click", (e) => ouvrirPdf(e.currentTarget));
  $("dlg-pdf-x").addEventListener("click", fermerPdf);
  $("dlg-pdf-fermer").addEventListener("click", fermerPdf);
  $("dlg-pdf").addEventListener("close", surFermeturePdf);
}

demarrer();

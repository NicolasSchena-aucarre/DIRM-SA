// Les deux formulaires du bas de page : « Signaler votre besoin » et « Proposer votre dispositif ».
import { CONFIG } from "./config.js";
import { h, $, vider, FINE, NBSP } from "./dom.js";

// Styles des formulaires : chargés à la première ouverture seulement (sobriété : ils ne servent pas aux résultats).
const STYLES_FORMULAIRE = ["form", "input", "select"].map((n) => `dsfr/component/${n}/${n}.min.css`);
function chargerStyles() {
  for (const href of STYLES_FORMULAIRE) {
    if (!document.querySelector(`link[href="${href}"]`)) document.head.append(h("link", { rel: "stylesheet", href }));
  }
}

let compteur = 0;
const nouvelId = (base) => `${base}-${++compteur}`;

/** Champ à choix : les options viennent de la colonne Grist (type Choix) ; sans option lisible, le champ devient une saisie libre. */
function champChoix(ctx, table, col, type) {
  const options = ctx.choix(table, col);
  return options.length ? { type, options } : { type: "text" };
}

function specDemande(ctx) {
  const tx = ctx.tx;
  const table = CONFIG.tablesEnvoi.demande;
  return {
    table: CONFIG.tablesEnvoi.demande,
    titre: tx("encart_besoin_titre"),
    chapo: tx("dem_chapo"),
    envoi: tx("dem_envoi"),
    merci: [tx("dem_merci_titre"), tx("dem_merci_texte")],
    recap: true,
    consentement: tx("dem_consentement"),
    sections: [
      { legende: tx("dem_legende_vous"), champs: [
        { id: "profil", col: "Profil", ...champChoix(ctx, table, "Profil", "select"), label: tx("dem_label_profil") },
        { id: "nom", col: "Nom_prenom", type: "text", label: tx("dem_label_nom"), autocomplete: "name" },
        { id: "structure", col: "Structure", type: "text", label: tx("dem_label_structure"), autocomplete: "organization" },
        { id: "mel", col: "Courriel", type: "email", label: tx("form_label_mel"), hint: tx("form_aide_mel"), autocomplete: "email" },
        { id: "tel", col: "Telephone", type: "tel", label: tx("dem_label_tel"), hint: tx("dem_aide_tel"), autocomplete: "tel", requis: false },
      ] },
      { legende: tx("dem_legende_projet"), champs: [
        { id: "intitule", col: "Intitule", type: "text", label: tx("dem_label_intitule") },
        { id: "desc", col: "Description", type: "textarea", label: tx("dem_label_desc"), hint: tx("dem_aide_desc") },
        { id: "aide", col: "Type_aide", ...champChoix(ctx, table, "Type_aide", "select"), label: tx("dem_label_aide") },
        { id: "cal", col: "Calendrier", ...champChoix(ctx, table, "Calendrier", "select"), label: tx("dem_label_cal") },
      ] },
    ],
    // thèmes et besoins : colonnes de références (liste d'identifiants)
    extra: () => ({ Themes_choisis: ["L", ...ctx.themes.map((t) => t.id)], Besoins_choisis: ["L", ...ctx.besoins.map((b) => b.id)] }),
  };
}

function specFinanceur(ctx) {
  const tx = ctx.tx;
  const table = CONFIG.tablesEnvoi.financeur;
  return {
    table: CONFIG.tablesEnvoi.financeur,
    titre: tx("encart_dispositif_titre"),
    chapo: tx("fin_chapo"),
    envoi: tx("fin_envoi"),
    merci: [tx("fin_merci_titre"), tx("fin_merci_texte")],
    recap: false,
    consentement: tx("fin_consentement"),
    sections: [
      { legende: tx("fin_legende_organisme"), champs: [
        { id: "org", col: "Organisme", type: "text", label: tx("fin_label_org"), autocomplete: "organization" },
        { id: "type", col: "Type_organisme", ...champChoix(ctx, table, "Type_organisme", "radio"), label: tx("fin_label_type") },
        { id: "contact", col: "Contact", type: "text", label: tx("fin_label_contact"), autocomplete: "name" },
        { id: "mel", col: "Courriel", type: "email", label: tx("form_label_mel"), hint: tx("form_aide_mel"), autocomplete: "email" },
      ] },
      { legende: tx("fin_legende_dispositif"), champs: [
        { id: "disp", col: "Dispositif", type: "text", label: tx("fin_label_disp") },
        { id: "url", col: "Url", type: "url", label: tx("fin_label_url"), hint: tx("fin_aide_url"), autocomplete: "url" },
        { id: "themes", col: "Themes_concernes", type: "checkboxes", ref: true, label: tx("fin_label_themes"), options: ctx.themesPublies, vide: tx("fin_erreur_themes") },
        { id: "modalite", col: "Modalite_depot", ...champChoix(ctx, table, "Modalite_depot", "radio"), label: tx("fin_label_modalite") },
        { id: "pres", col: "Presentation", type: "textarea", label: tx("fin_label_pres"), hint: tx("fin_aide_pres") },
      ] },
    ],
    extra: () => ({}),
  };
}

// ---------- Construction des champs ----------

// Astérisque des champs obligatoires (décoratif : le champ porte l'attribut « required »).
const asterisque = (champ) => (champ.requis !== false ? h("span", { class: "pub-requis", "aria-hidden": "true" }, `${NBSP}*`) : null);

function etiquette(champ, pour) {
  return h("label", { class: "fr-label", for: pour }, champ.label, asterisque(champ), champ.hint ? h("span", { class: "fr-hint-text" }, champ.hint) : null);
}

function construireChamp(champ, prefixe, tx) {
  const id = `${prefixe}-${champ.id}`;
  champ.domId = id;
  const requis = champ.requis !== false;
  if (champ.type === "select") {
    const select = h("select", { class: "fr-select", id, name: champ.id, required: requis || false },
      h("option", { value: "", selected: true, disabled: true, hidden: true }, tx("form_choix_vide")),
      champ.options.map((o) => h("option", { value: o }, o)));
    return h("div", { class: "fr-select-group", "data-champ": champ.id }, etiquette(champ, id), select);
  }
  if (champ.type === "textarea") {
    return h("div", { class: "fr-input-group", "data-champ": champ.id }, etiquette(champ, id), h("textarea", { class: "fr-input", id, name: champ.id, rows: 5, required: requis || false }));
  }
  if (champ.type === "radio" || champ.type === "checkboxes") {
    const unique = champ.type === "radio";
    const legende = nouvelId(`${id}-legende`);
    const elements = (champ.options ?? []).map((o, i) => {
      const valeur = typeof o === "string" ? o : String(o.id);
      const libelle = typeof o === "string" ? o : o.nom;
      const oid = `${id}-${i}`;
      return h("div", { class: "fr-fieldset__element" },
        h("div", { class: unique ? "fr-radio-group" : "fr-checkbox-group" },
          h("input", { type: unique ? "radio" : "checkbox", id: oid, name: unique ? id : `${id}-${i}`, value: valeur }),
          h("label", { class: "fr-label", for: oid }, libelle)));
    });
    return h("fieldset", { class: "fr-fieldset", id, "data-champ": champ.id, "aria-labelledby": legende },
      h("legend", { class: "fr-fieldset__legend fr-text--regular", id: legende }, champ.label, asterisque(champ)), elements);
  }
  return h("div", { class: "fr-input-group", "data-champ": champ.id },
    etiquette(champ, id),
    h("input", { class: "fr-input", type: champ.type, id, name: champ.id, autocomplete: champ.autocomplete || false, required: requis || false }));
}

function lire(champ, form) {
  const id = champ.domId;
  if (champ.type === "radio") return form.querySelector(`input[name="${id}"]:checked`)?.value ?? "";
  if (champ.type === "checkboxes") return [...form.querySelectorAll(`#${id} input:checked`)].map((i) => i.value);
  return (form.elements[champ.id]?.value ?? "").trim();
}

// ---------- Validation ----------

function messageErreur(champ, valeur, tx) {
  const vide = Array.isArray(valeur) ? valeur.length === 0 : valeur === "";
  const requis = champ.requis !== false;
  if (vide) {
    if (!requis) return "";
    if (champ.type === "checkboxes") return champ.vide || tx("form_erreur_cases");
    if (champ.type === "select" || champ.type === "radio") return tx("form_erreur_choix");
    return tx("form_erreur_champ");
  }
  if (champ.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valeur)) return tx("form_erreur_mel");
  if (champ.type === "url" && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(valeur)) return tx("form_erreur_url");
  if (champ.type === "tel" && !/^[0-9 +().-]{6,20}$/.test(valeur)) return tx("form_erreur_tel");
  return "";
}

function effacerErreurs(form) {
  form.querySelectorAll(".fr-error-text").forEach((n) => n.remove());
  form.querySelectorAll("[class*='--error']").forEach((n) => [...n.classList].filter((c) => c.endsWith("--error")).forEach((c) => n.classList.remove(c)));
  form.querySelectorAll("[aria-describedby$='-erreur']").forEach((n) => n.removeAttribute("aria-describedby"));
}

function marquerErreur(champ, message, groupe) {
  const erreurId = `${champ.domId}-erreur`;
  const type = champ.type === "select" ? "select" : champ.type === "radio" || champ.type === "checkboxes" ? "fieldset" : "input";
  groupe.classList.add(type === "select" ? "fr-select-group--error" : type === "fieldset" ? "fr-fieldset--error" : "fr-input-group--error");
  const controle = type === "fieldset" ? groupe : groupe.querySelector("input, select, textarea");
  controle?.setAttribute("aria-describedby", erreurId);
  if (type === "input") controle?.classList.add("fr-input--error");
  if (type === "select") controle?.classList.add("fr-select--error");
  groupe.append(h("p", { class: "fr-error-text", id: erreurId }, message));
}

// ---------- Vue du formulaire ----------

export function ouvrirFormulaire(type, ctx) {
  chargerStyles();
  const tx = ctx.tx;
  const spec = type === "demande" ? specDemande(ctx) : specFinanceur(ctx);
  const prefixe = type === "demande" ? "dem" : "fin";
  const zone = $("vue-formulaire");
  vider(zone);
  const titre = h("h2", { class: "fr-h3", tabindex: "-1", id: `${prefixe}-titre` }, spec.titre);
  const retour = h("button", { type: "button", class: "fr-link fr-icon-arrow-left-line fr-link--icon-left", onclick: ctx.retour }, tx("form_retour"));

  const sections = spec.sections.map((s) => h("fieldset", { class: "fr-fieldset pub-form-section" },
    h("legend", { class: "fr-fieldset__legend fr-h5" }, s.legende),
    s.champs.map((c) => h("div", { class: "fr-fieldset__element" }, construireChamp(c, prefixe, tx)))));

  const idRgpd = `${prefixe}-rgpd`;
  const consent = { id: "consent", domId: idRgpd, type: "consent", label: spec.consentement };
  const lienRgpd = ctx.rgpdUrl ? h("a", { href: ctx.rgpdUrl, target: "_blank", rel: "noopener noreferrer" }, tx("libelle_rgpd"), h("span", { class: "fr-sr-only" }, " (nouvelle fenêtre)")) : null;
  const blocConsent = h("div", { class: "fr-checkbox-group", "data-champ": "consent" },
    h("input", { type: "checkbox", id: idRgpd, name: "consent" }),
    h("label", { class: "fr-label", for: idRgpd }, h("span", {}, spec.consentement, h("span", { class: "pub-requis", "aria-hidden": "true" }, `${NBSP}*`)), lienRgpd ? h("span", { class: "fr-hint-text" }, lienRgpd) : null));

  const piege = h("div", { class: "pub-piege", "aria-hidden": "true" }, h("label", { for: `${prefixe}-site` }, "Ne pas remplir"), h("input", { type: "text", id: `${prefixe}-site`, name: "site_web", tabindex: "-1", autocomplete: "off" }));
  const zoneAlerte = h("div", { id: `${prefixe}-alertes`, class: "pub-form-alertes" });
  const bouton = h("button", { type: "submit", class: "fr-btn" }, spec.envoi);
  const annuler = h("button", { type: "button", class: "fr-btn fr-btn--secondary", onclick: ctx.retour }, tx("form_annuler"));

  const recap = spec.recap && (ctx.themes.length || ctx.besoins.length)
    ? h("div", { class: "pub-recap" },
        h("p", {}, h("strong", {}, tx("form_recap_titre")), " ", h("span", { class: "pub-mention" }, tx("form_recap_note"))),
        h("ul", { class: "fr-tags-group" }, [...ctx.themes, ...ctx.besoins].map((x) => h("li", {}, h("p", { class: "fr-tag fr-tag--sm" }, x.nom)))))
    : null;

  const form = h("form", { novalidate: true, class: "pub-form", "aria-labelledby": `${prefixe}-titre` }, zoneAlerte, sections, blocConsent, piege,
    h("div", { class: "pub-form-boutons" }, bouton, annuler));

  // `recap` est nul pour le formulaire financeur ou sans sélection : append(null) écrirait « null » dans la page.
  zone.append(...[h("p", { class: "pub-retour" }, retour), titre, h("p", { class: "pub-chapo" }, spec.chapo),
    h("p", { class: "pub-aide-texte" }, tx("form_obligatoire")), recap, form].filter(Boolean));

  const champs = spec.sections.flatMap((s) => s.champs);

  function confirmer() {
    vider(zone);
    const t = h("h2", { class: "fr-alert__title", tabindex: "-1" }, spec.merci[0]);
    zone.append(h("div", { class: "fr-alert fr-alert--success", role: "status" }, t, h("p", {}, spec.merci[1])),
      h("p", { class: "pub-form-boutons" }, h("button", { type: "button", class: "fr-btn", onclick: ctx.retour }, tx("form_retour"))));
    t.focus();
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (form.elements.site_web.value) { confirmer(); return; } // envoi automatique : on fait semblant, rien n’est enregistré
    effacerErreurs(form);
    zoneAlerte.replaceChildren();
    const erreurs = [];
    const valeurs = {};
    for (const c of champs) {
      const v = lire(c, form);
      valeurs[c.col] = c.ref ? ["L", ...v.map(Number)] : Array.isArray(v) ? v.join(" ; ") : v;
      const m = messageErreur(c, v, tx);
      if (m) { erreurs.push({ champ: c, message: m }); marquerErreur(c, m, form.querySelector(`[data-champ="${c.id}"]`)); }
    }
    if (!form.elements.consent.checked) {
      erreurs.push({ champ: consent, message: tx("form_erreur_consentement") });
      blocConsent.classList.add("fr-checkbox-group--error");
      blocConsent.append(h("p", { class: "fr-error-text", id: `${idRgpd}-erreur` }, tx("form_erreur_consentement")));
      form.elements.consent.setAttribute("aria-describedby", `${idRgpd}-erreur`);
    }
    if (erreurs.length) {
      const resume = h("div", { class: "fr-alert fr-alert--error", role: "alert", tabindex: "-1" },
        h("h3", { class: "fr-alert__title" }, erreurs.length > 1 ? tx("form_erreurs_plusieurs", { n: erreurs.length }) : tx("form_erreurs_un")),
        h("ul", {}, erreurs.map((er) => h("li", {}, h("a", { href: `#${er.champ.domId}`, onclick: (ev) => { ev.preventDefault(); const cible = document.getElementById(er.champ.domId); (cible.matches("fieldset") ? cible.querySelector("input") : cible)?.focus(); } }, `${er.champ.label.replace(/ \(facultatif\)$/, "")}${FINE}: ${er.message}`)))));
      zoneAlerte.append(resume);
      resume.focus();
      return;
    }
    bouton.disabled = true;
    bouton.textContent = tx("form_envoi_en_cours");
    try {
      await ctx.enregistrer(spec.table, { Date_envoi: Math.floor(Date.now() / 1000), ...valeurs, ...spec.extra(), Consentement: true });
      confirmer();
    } catch (err) {
      console.error(err);
      bouton.disabled = false;
      bouton.textContent = spec.envoi;
      const contact = ctx.contact ? tx("form_echec_contact", { courriel: ctx.contact }) : "";
      const alerte = h("div", { class: "fr-alert fr-alert--error", role: "alert", tabindex: "-1" }, h("h3", { class: "fr-alert__title" }, tx("form_echec_titre")), h("p", {}, tx("form_echec_texte", { contact })));
      zoneAlerte.append(alerte);
      alerte.focus();
    }
  });

  return titre;
}

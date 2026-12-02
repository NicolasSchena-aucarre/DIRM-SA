// Enregistrement d’un envoi de formulaire dans Grist.
// Un visiteur anonyme est en lecture seule dans Grist : « applyUserActions » lui est refusé.
// Si une clé de partage est configurée pour la table, l’envoi passe donc par l’adresse
// des formulaires publiés de Grist (/api/s/{clé}/tables/{table}/records), qui l’accepte sans connexion.
// Sans clé configurée, on retombe sur l’API du widget (utile pour les personnes connectées avec droits d’écriture).
export async function enregistrerEnvoi(table, champs, { config, docApi, fetchFn = (...a) => fetch(...a) }) {
  const cle = config?.cles?.[table];
  const adresse = (config?.adresseApi ?? "").replace(/\/+$/, "");
  if (cle && adresse) {
    const rep = await fetchFn(`${adresse}/api/s/${encodeURIComponent(cle)}/tables/${encodeURIComponent(table)}/records`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ records: [{ fields: champs }] }),
    });
    if (!rep.ok) throw new Error(`Envoi refusé par Grist (${rep.status})`);
    return;
  }
  await docApi.applyUserActions([["AddRecord", table, null, champs]]);
}

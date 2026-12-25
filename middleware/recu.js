const { api, page } = require('./api');

// Page imprimable d'un reçu fourni par l'API (commande, publicité ou abonnement)
module.exports = (chemin, retour) => page('recu', async (req, res) => {
  const r = await api.get(req, chemin(parseInt(req.params.id, 10) || 0));
  if (!r.success && !req.sessionExpiree) { req.flash('error', r.message); res.redirect(retour); return {}; }
  return { title: r.data ? `${r.data.document} ${r.data.numero}` : 'Reçu', page: 'recu', recu: r.data, retour };
});

const { api, page } = require('./api');

// Historique des actions, commun à l'administration et au propriétaire du restaurant
const ROLES = ['admin', 'restaurant', 'serveur', 'livreur'];
module.exports = (vue, chemin, base, listeRestaurants) => page(vue, async (req) => {
  const lire = (cle) => (typeof req.query[cle] === 'string' ? req.query[cle].slice(0, 80) : '');
  const filtres = { q: lire('q'), qui: lire('qui'), restaurant_id: lire('restaurant_id'), du: lire('du'), au: lire('au') };
  const { qui, ...reste } = filtres;
  const [j, r] = await Promise.all([
    api.get(req, chemin, { ...reste, ...(ROLES.includes(qui) ? { role: qui } : { poste: qui }), page: lire('page') || 1 }),
    listeRestaurants ? api.get(req, '/admin/restaurants') : { data: [] },
  ]);
  return { title: 'Historique des actions', page: 'journal', base, filtres, restaurants: r.data || [], journal: j.data || { total: 0, lignes: [], page: 1, limit: 50 } };
});

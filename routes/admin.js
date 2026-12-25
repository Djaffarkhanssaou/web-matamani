const router = require('express').Router();
const axios = require('axios');
const { api, page, action, BASE } = require('../middleware/api');
const { requireAdmin } = require('../middleware/auth');
const { retour, verifierCsrf } = require('../middleware/securite');
const upload = require('../middleware/upload');
const recu = require('../middleware/recu');
const journal = require('../middleware/journal');

router.use(requireAdmin);
const id = (req) => parseInt(req.params.id, 10) || 0;

router.get('/dashboard', page('admin/dashboard', async (req) => {
  const [s, r, c] = await Promise.all([
    api.get(req, '/admin/stats'),
    api.get(req, '/admin/restaurants', { statut: 'en_attente' }),
    api.get(req, '/admin/commandes'),
  ]);
  return { title: 'Administration', page: 'dashboard', stats: s.data || {}, enAttente: r.data || [], commandes: (c.data || []).slice(0, 8) };
}));

router.get('/restaurants', page('admin/restaurants', async (req) => {
  const statut = req.query.statut || 'tous';
  const r = await api.get(req, '/admin/restaurants', { statut: statut === 'tous' ? undefined : statut });
  return { title: 'Restaurants', page: 'restaurants', restaurants: r.data || [], filterStatut: statut };
}));
router.post('/restaurants/:id/valider', action((req) => api.put(req, `/admin/restaurants/${id(req)}/statut`, { statut: 'actif' }),
  (req) => req.body.retour === 'dashboard' ? '/admin/dashboard' : '/admin/restaurants'));
router.post('/restaurants/:id/suspendre', action((req) => api.put(req, `/admin/restaurants/${id(req)}/statut`, { statut: 'suspendu' }), '/admin/restaurants'));
router.post('/restaurants/:id/supprimer', action((req) => api.delete(req, `/admin/restaurants/${id(req)}`), '/admin/restaurants'));

// Fiche d'un élément : retour à la liste s'il n'existe pas
const fiche = (vue, chemin, liste, donnees) => page(vue, async (req, res) => {
  const r = await api.get(req, `${chemin}/${id(req)}`);
  if (!r.success && !req.sessionExpiree) { req.flash('error', r.message); res.redirect(liste); return {}; }
  return donnees(r.data || {});
});
const texte = (v) => (typeof v === 'string' ? v.slice(0, 80) : '');

router.get('/restaurants/:id', fiche('admin/restaurant', '/admin/restaurants', '/admin/restaurants',
  (d) => ({ title: d.nom, page: 'restaurants', restaurant: d })));
router.post('/restaurants/:id/abonnement', action((req) => api.put(req, `/admin/restaurants/${id(req)}/abonnement`, {
  formule: req.body.formule, mois: req.body.mois, montant: req.body.montant, mode: req.body.mode,
}), (req) => `/admin/restaurants/${id(req)}`));

router.get('/commandes', page('admin/commandes', async (req) => {
  const filtres = { q: texte(req.query.q), statut: texte(req.query.statut), restaurant_id: texte(req.query.restaurant_id) };
  const [r, l] = await Promise.all([api.get(req, '/admin/commandes', filtres), api.get(req, '/admin/restaurants')]);
  return { title: 'Commandes', page: 'commandes', commandes: r.data || [], restaurants: l.data || [], filtres };
}));
router.get('/commandes/:id', fiche('admin/commande', '/admin/commandes', '/admin/commandes',
  (d) => ({ title: `Commande #${d.commande?.id}`, page: 'commandes', ...d })));
router.get('/commandes/:id/recu', recu((n) => `/commandes/${n}/recu`, '/admin/commandes'));

// ── Contrôle : historique, réclamations, avis, paiements ──────────────────
router.get('/journal', journal('admin/journal', '/admin/journal', '/admin/journal', true));
router.get('/reclamations', page('admin/reclamations', async (req) => {
  const r = await api.get(req, '/admin/reclamations');
  return { title: 'Réclamations', page: 'reclamations', reclamations: r.data || [] };
}));
router.get('/avis', page('admin/avis', async (req) => {
  const r = await api.get(req, '/admin/avis');
  return { title: 'Avis des clients', page: 'avis', avis: r.data || [] };
}));
router.post('/avis/:id', action((req) => api.put(req, `/admin/avis/${id(req)}`, { masque: req.body.masque === '1' }), '/admin/avis'));
router.get('/paiements', page('admin/paiements', async (req) => {
  const r = await api.get(req, '/admin/paiements');
  return { title: 'Paiements et reçus', page: 'paiements', paiements: r.data || [] };
}));
router.get('/paiements/:id/recu', recu((n) => `/admin/paiements/${n}/recu`, '/admin/paiements'));
router.post('/reglages', action((req) => api.put(req, '/admin/reglages', {
  publicite_jour: req.body.publicite_jour, premium_mois: req.body.premium_mois,
}), '/admin/publicites'));

router.get('/utilisateurs', page('admin/utilisateurs', async (req) => {
  const role = req.query.role || 'tous';
  const r = await api.get(req, '/admin/utilisateurs', { role: role === 'tous' ? undefined : role });
  return { title: 'Utilisateurs', page: 'utilisateurs', utilisateurs: r.data || [], filterRole: role };
}));
router.post('/utilisateurs/:id/statut', action((req) => api.put(req, `/admin/utilisateurs/${id(req)}/statut`,
  { statut: req.body.statut === 'suspendu' ? 'suspendu' : 'actif' }), (req) => (req.body.retour && /^\/admin\/[a-z]+$/.test(req.body.retour) ? req.body.retour : '/admin/utilisateurs')));

router.post('/utilisateurs/:id/mot-de-passe', action((req) => api.put(req, `/admin/utilisateurs/${id(req)}/mot-de-passe`,
  { mot_de_passe: req.body.mot_de_passe }), (req) => (/^\/admin\/[a-z]+$/.test(req.body.retour) ? req.body.retour : '/admin/utilisateurs')));

router.get('/clients', page('admin/clients', async (req) => {
  const r = await api.get(req, '/admin/utilisateurs', { role: 'client' });
  return { title: 'Clients', page: 'clients', clients: r.data || [] };
}));
router.get('/livreurs', page('admin/livreurs', async (req) => {
  const r = await api.get(req, '/admin/livreurs');
  return { title: 'Livreurs', page: 'livreurs', livreurs: r.data || [] };
}));

// ── Entreprises de livraison partenaires ──────────────────────────────────
router.get('/entreprises', page('admin/entreprises', async (req) => {
  const [e, l] = await Promise.all([api.get(req, '/admin/entreprises'), api.get(req, '/admin/livreurs')]);
  const livreurs = (l.data || []).filter(x => x.entreprise_id);
  return { title: 'Entreprises de livraison', page: 'entreprises', entreprises: e.data || [], livreurs };
}));
router.post('/entreprises', action((req) => api.post(req, '/admin/entreprises', {
  nom: req.body.nom, telephone: req.body.telephone, email: req.body.email, adresse: req.body.adresse,
}), '/admin/entreprises'));
router.post('/entreprises/:id/statut', action((req) => api.put(req, `/admin/entreprises/${id(req)}/statut`,
  { statut: req.body.statut === 'suspendu' ? 'suspendu' : 'actif' }), '/admin/entreprises'));
router.post('/entreprises/:id/livreurs', action((req) => api.post(req, `/admin/entreprises/${id(req)}/livreurs`, {
  nom: req.body.nom, nom_utilisateur: req.body.nom_utilisateur, telephone: req.body.telephone, email: req.body.email,
  mot_de_passe: req.body.mot_de_passe, vehicule: req.body.vehicule, immatriculation: req.body.immatriculation,
}), '/admin/entreprises'));

// ── Vérification des livreurs partenaires ─────────────────────────────────
router.get('/livreurs/:id/verification', page('admin/verification-livreur', async (req, res) => {
  const r = await api.get(req, `/admin/livreurs/${id(req)}/verification`);
  if (!r.success && !req.sessionExpiree) { req.flash('error', r.message); res.redirect('/admin/entreprises'); return {}; }
  return { title: 'Vérification du livreur', page: 'entreprises', livreur: r.data };
}));
router.post('/livreurs/:id/verification', action((req) => api.put(req, `/admin/livreurs/${id(req)}/verification`, {
  statut: req.body.statut === 'verifie' ? 'verifie' : 'refuse', motif: req.body.motif,
}), (req) => `/admin/livreurs/${id(req)}/verification`));

// Les documents sont privés dans l'API : le site les relaie avec le jeton de l'administrateur
const TYPES_DOCS = ['piece', 'plaque', 'vehicule'];
router.get('/livreurs/:id/documents/:type', async (req, res) => {
  if (!TYPES_DOCS.includes(req.params.type)) return res.status(404).send('Document introuvable');
  try {
    const r = await axios.get(`${BASE}/admin/livreurs/${id(req)}/documents/${req.params.type}`, {
      responseType: 'arraybuffer', timeout: 15000, maxContentLength: 12 * 1024 * 1024,
      headers: { Authorization: `Bearer ${req.session.token}` },
    });
    const type = String(r.headers['content-type'] || 'application/octet-stream');
    const autorise = /^(image\/(jpeg|png|webp|gif)|application\/pdf)/.test(type);
    res.set({
      'Content-Type': autorise ? type : 'application/octet-stream',
      'Content-Disposition': autorise ? 'inline' : 'attachment',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    });
    return res.send(Buffer.from(r.data));
  } catch (e) {
    return res.status(e.response?.status === 404 ? 404 : 502).send('Document introuvable');
  }
});

router.get('/publicites', page('admin/publicites', async (req) => {
  const [p, t, r] = await Promise.all([api.get(req, '/admin/publicites'), api.get(req, '/admin/reglages'), api.get(req, '/admin/restaurants', { statut: 'actif' })]);
  return { title: 'Publicités', page: 'publicites', publicites: p.data || [], tarifs: t.data || { publicite_jour: 0, premium_mois: 0 }, restaurants: r.data || [], filtre: texte(req.query.etat) || 'toutes' };
}));
router.post('/publicites', upload.single('image'), verifierCsrf, action((req) => {
  const { restaurant_id, annonceur, type, titre, description, lien, date_debut, date_fin, montant, priorite } = req.body;
  return api.post(req, '/admin/publicites', { restaurant_id, annonceur, type, titre, description, lien, date_debut, date_fin, montant, priorite }, { image: req.file });
}, '/admin/publicites'));
router.post('/publicites/:id/statut', action((req) => api.put(req, `/admin/publicites/${id(req)}/statut`, {
  statut: req.body.statut, motif: req.body.motif, montant: req.body.montant, priorite: req.body.priorite,
}), '/admin/publicites'));
router.post('/publicites/:id/paiement', action((req) => api.post(req, `/admin/publicites/${id(req)}/paiement`, { mode: req.body.mode }), '/admin/publicites'));

router.get('/statistiques', page('admin/statistiques', async (req) => {
  const r = await api.get(req, '/admin/stats');
  return { title: 'Statistiques', page: 'statistiques', stats: r.data || {} };
}));

router.get('/parametres', (req, res) => res.render('admin/parametres', { title: 'Paramètres', page: 'parametres' }));
router.post('/mot-de-passe', async (req, res, next) => {
  try {
    const { ancien, nouveau, confirmation } = req.body;
    if (nouveau !== confirmation) { req.flash('error', 'Les deux nouveaux mots de passe sont différents'); return retour(req, res, '/admin/parametres'); }
    const r = await api.put(req, '/auth/password', { ancien_mot_de_passe: ancien, nouveau_mot_de_passe: nouveau });
    if (r.success) req.session.token = r.data.token;
    req.flash(r.success ? 'success' : 'error', r.message);
    return retour(req, res, '/admin/parametres');
  } catch (e) { return next(e); }
});

module.exports = router;

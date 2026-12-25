// Notifications du compte connecté, affichées par la cloche de la barre du haut.
// Elles sont relues régulièrement : rien n'est perdu quand la connexion en direct est coupée.
const router = require('express').Router();
const { api, action } = require('../middleware/api');
const { requireAuth } = require('../middleware/auth');

router.get('/', requireAuth, action((req) => api.get(req, '/notifications', { limit: 20 }), '/'));
router.post('/lire', requireAuth, action((req) => api.put(req, '/notifications/tout-lire'), '/'));
router.post('/:id(\\d+)/lue', requireAuth, action((req) => api.put(req, `/notifications/${req.params.id}/lue`), '/'));

module.exports = router;

require('dotenv').config();
const { peut, proprietaire, accueil } = require('./middleware/auth');
const express  = require('express');
const flash    = require('connect-flash');
const helmet   = require('helmet');
const path     = require('path');
const crypto   = require('crypto');
const { csrf, retour } = require('./middleware/securite');
const { api, API_PUBLIC } = require('./middleware/api');
const { icon } = require('./middleware/icones');
const { sessionCookie } = require('./middleware/session');

const app  = express();
const PORT = parseInt(process.env.PORT, 10) || 3000;
const PRODUCTION = process.env.NODE_ENV === 'production';

let sessionSecret = process.env.SESSION_SECRET || '';
if (sessionSecret.length < 32) {
  if (PRODUCTION) {
    console.error('SESSION_SECRET doit contenir au moins 32 caractères aléatoires. Arrêt.');
    process.exit(1);
  }
  console.warn('Attention : SESSION_SECRET absent ou trop court, un secret temporaire est utilisé.');
  sessionSecret = crypto.randomBytes(48).toString('hex');
}

// Sur Vercel, le site est toujours derrière le proxy HTTPS de Vercel
if (process.env.VERCEL && !process.env.TRUST_PROXY) app.set('trust proxy', 1);
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'", 'https://fonts.googleapis.com'],
      'style-src-attr': ["'unsafe-inline'"],
      'font-src': ["'self'", 'https://fonts.gstatic.com'],
      'img-src': ["'self'", 'data:', 'blob:', API_PUBLIC],
      'connect-src': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': PRODUCTION ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));

app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: PRODUCTION ? '7d' : 0 }));

// Session dans un cookie chiffré : fonctionne sur plusieurs instances (Vercel) sans base de sessions
app.use(sessionCookie({
  name: 'matamani.sid',
  secret: sessionSecret,
  secure: PRODUCTION,
  sameSite: 'lax',
  maxAge: 8 * 60 * 60 * 1000,
}));
app.use(flash());
app.use(csrf);

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.peut = (...droits) => peut(req.session.user, ...droits);
  res.locals.estProprietaire = proprietaire(req.session.user);
  res.locals.icon = icon;
  res.locals.apiPublic = API_PUBLIC;
  res.locals.statutCommande = (s) => ({
    en_preparation: ['À accepter', 'b-alerte'], confirmee: ['Acceptée', 'b-info'], prete: ['Prête', 'b-succes'], en_route: ['En route', 'b-violet'],
    servie: ['Servie', 'b-succes'], livree: ['Terminée', 'b-succes'], annulee: ['Annulée', 'b-danger'],
  }[s] || [s || '—', 'b-gris']);
  res.locals.typeCommande = (t) => ({ sur_place: ['Sur place', 'b-violet'], livraison: ['Livraison', 'b-orange'], a_emporter: ['À emporter', 'b-info'] }[t] || [t, 'b-gris']);
  res.locals.statutCompte = (s) => ({ actif: ['Actif', 'b-succes'], en_attente: ['En attente', 'b-alerte'], suspendu: ['Suspendu', 'b-danger'] }[s] || [s, 'b-gris']);
  res.locals.page = '';
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.media = (chemin) => (!chemin ? '' : /^https?:\/\//.test(chemin) ? chemin : API_PUBLIC + chemin);
  // Espace insécable classique : certaines polices n'ont pas le glyphe de l'espace fine
  res.locals.nombre = (n) => Number(n || 0).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0');
  res.locals.fcfa = (n) => `${res.locals.nombre(n)} FCFA`;
  res.locals.dateFr = (d, avecHeure = true) => {
    if (!d) return '—';
    const date = new Date(d);
    if (Number.isNaN(date.getTime())) return String(d);
    return date.toLocaleString('fr-FR', avecHeure
      ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }
      : { day: '2-digit', month: 'short', year: 'numeric' });
  };
  res.locals.initiales = (nom) => String(nom || '?').split(/\s+/).map(m => m[0]).join('').slice(0, 2).toUpperCase();
  next();
});

app.use('/auth',       require('./routes/auth'));
app.use('/restaurant', require('./routes/restaurant'));
app.use('/admin',      require('./routes/admin'));
app.use('/evenements', require('./routes/evenements'));
app.use('/notifications', require('./routes/notifications'));

// Pages publiques exigées par Google Play et l'App Store (liens à indiquer dans les fiches des applications)
const infosLegales = () => ({
  societe: process.env.LEGAL_SOCIETE || 'MATAMANI',
  contact: process.env.CONTACT_EMAIL || 'contact@matamani.sn',
  maj: process.env.LEGAL_MAJ || '25 décembre 2026',
});
app.get('/confidentialite', (req, res) => res.render('legal', { title: 'Politique de confidentialité', page: 'confidentialite', ...infosLegales() }));
app.get('/conditions', (req, res) => res.render('legal', { title: "Conditions d'utilisation", page: 'conditions', ...infosLegales() }));
app.get('/credits-photos', async (req, res, next) => {
  try {
    const r = await api.get({}, '/restaurants/photos/credits');
    res.render('legal', { title: 'Crédits photos', page: 'credits', photos: r.data || [], ...infosLegales() });
  } catch (e) { next(e); }
});
app.get('/suppression-compte', (req, res) => res.render('legal', { title: 'Supprimer mon compte', page: 'suppression', ...infosLegales() }));

app.get('/', (req, res) => {
  if (!req.session.user) return res.redirect('/auth/login');
  return res.redirect(accueil(req.session.user));
});

app.use((req, res) => res.status(404).render('erreur', { title: 'Page introuvable', code: 404, message: "Cette page n'existe pas." }));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.code === 'EBADCSRFTOKEN') {
    if (req.xhr || (req.headers.accept || '').includes('application/json'))
      return res.status(403).json({ success: false, message: 'Session expirée, rechargez la page.' });
    req.flash('error', 'Votre session a expiré, veuillez réessayer.');
    return retour(req, res, '/');
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    req.flash('error', 'Image trop volumineuse (4 Mo maximum).');
    return retour(req, res, '/');
  }
  console.error(err);
  res.status(500).render('erreur', { title: 'Erreur', code: 500, message: 'Une erreur est survenue. Réessayez dans un instant.' });
});

// En local (node server.js) le serveur écoute sur un port ; sur Vercel, l'application exportée est utilisée
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`MATAMANI Web démarré : http://localhost:${PORT}`);
  });
}

module.exports = app;

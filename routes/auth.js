const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { api } = require('../middleware/api');
const { redirectIfLoggedIn } = require('../middleware/auth');
const { verifierCsrf } = require('../middleware/securite');
const upload = require('../middleware/upload');

const limiteConnexion = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => {
    req.flash('error', 'Trop de tentatives de connexion. Réessayez dans 15 minutes.');
    res.redirect('/auth/login');
  },
});

router.get('/login', redirectIfLoggedIn, (req, res) => res.render('auth/login', { title: 'Connexion' }));

router.post('/login', redirectIfLoggedIn, limiteConnexion, async (req, res, next) => {
  try {
    const nomUtilisateur = String(req.body.nom_utilisateur || '').trim().toLowerCase();
    const motDePasse = String(req.body.password || '');
    if (!nomUtilisateur || !motDePasse) {
      req.flash('error', "Saisissez votre nom d'utilisateur et votre mot de passe");
      return res.redirect('/auth/login');
    }
    const r = await api.post(req, '/auth/login', { nom_utilisateur: nomUtilisateur, mot_de_passe: motDePasse });
    if (!r.success) {
      req.flash('error', r.message);
      return res.redirect('/auth/login');
    }
    const { token, user } = r.data;
    if (!['admin', 'restaurant'].includes(user.role)) {
      req.flash('error', "Cet espace est réservé aux restaurants et à l'administration. Utilisez l'application mobile.");
      return res.redirect('/auth/login');
    }
    // Nouvel identifiant de session après connexion (protection contre la fixation de session)
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = user;
      req.session.token = token;
      req.session.save(() => res.redirect(user.role === 'admin' ? '/admin/dashboard' : '/restaurant/dashboard'));
    });
  } catch (e) { next(e); }
});

router.get('/register', redirectIfLoggedIn, (req, res) => res.render('auth/register', { title: 'Inscrire mon restaurant', valeurs: {} }));

router.post('/register', redirectIfLoggedIn, upload.single('logo'), verifierCsrf, async (req, res, next) => {
  try {
    const { nom, nom_utilisateur, email, telephone, adresse, description, password, confirmPassword } = req.body;
    const valeurs = { nom, nom_utilisateur, email, telephone, adresse, description };
    const echec = (message) => res.status(400).render('auth/register', { title: 'Inscrire mon restaurant', valeurs, error: [message] });
    if (!nom || !nom_utilisateur || !telephone || !password) return echec('Veuillez remplir les champs obligatoires');
    if (password !== confirmPassword) return echec('Les deux mots de passe sont différents');
    const r = await api.post(req, '/auth/register-restaurant',
      { nom, nom_utilisateur, email, telephone, adresse, description, mot_de_passe: password },
      { logo: req.file });
    if (!r.success) return echec(r.message);
    req.flash('success', 'Demande envoyée ! Vous pourrez vous connecter dès que votre restaurant sera validé.');
    return res.redirect('/auth/login');
  } catch (e) { next(e); }
});

const deconnexion = async (req, res) => {
  if (req.session.token) await api.post(req, '/auth/logout');
  req.session.destroy(() => {
    res.clearCookie('matamani.sid');
    res.redirect('/auth/login');
  });
};
router.post('/logout', deconnexion);

module.exports = router;

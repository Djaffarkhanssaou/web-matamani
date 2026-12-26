const axios = require('axios');
require('dotenv').config();

const BASE = process.env.API_URL || 'http://localhost:4000/api';
// Adresse publique de l'API pour afficher les images (/uploads/...)
const API_PUBLIC = (process.env.API_PUBLIC_URL || BASE.replace(/\/api\/?$/, '')).replace(/\/$/, '');

// Un serveur en veille peut mettre près d'une minute à répondre la première fois
const client = axios.create({ baseURL: BASE, timeout: 50000, maxContentLength: 10 * 1024 * 1024 });

// Appel à l'API avec le jeton de la session. Ne lève jamais d'exception.
async function requete(req, method, url, { data, params, fichiers } = {}) {
  const headers = {};
  const token = req.session?.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let corps = data;

  if (fichiers && Object.values(fichiers).some(Boolean)) {
    const form = new FormData();
    Object.entries(data || {}).forEach(([k, v]) => { if (v !== undefined && v !== null) form.append(k, String(v)); });
    Object.entries(fichiers).forEach(([champ, f]) => {
      if (f) form.append(champ, new Blob([f.buffer], { type: f.mimetype }), f.originalname);
    });
    corps = form;
  }

  try {
    const r = await client.request({ method, url, data: corps, params, headers });
    return { success: true, status: r.status, data: r.data.data, message: r.data.message };
  } catch (e) {
    const status = e.response?.status || 503;
    if (status === 401 && req.session) req.sessionExpiree = true;
    const message = e.response?.data?.message
      || (e.code === 'ECONNREFUSED' || e.code === 'ECONNABORTED' ? "Le service est momentanément indisponible." : 'Une erreur est survenue');
    return { success: false, status, data: null, message };
  }
}

const api = {
  get: (req, url, params) => requete(req, 'get', url, { params }),
  post: (req, url, data, fichiers) => requete(req, 'post', url, { data, fichiers }),
  put: (req, url, data, fichiers) => requete(req, 'put', url, { data, fichiers }),
  delete: (req, url) => requete(req, 'delete', url),
};

const veutJson = (req) => req.xhr || (req.headers.accept || '').includes('application/json');

const expirer = (req, res) => {
  const json = veutJson(req);
  req.session.regenerate(() => {
    if (json) return res.status(401).json({ success: false, message: 'Session expirée' });
    req.flash('error', 'Votre session a expiré. Veuillez vous reconnecter.');
    res.redirect('/auth/login');
  });
};

// Page : charge les données puis rend la vue
const page = (vue, charger) => async (req, res, next) => {
  try {
    const donnees = await charger(req, res);
    if (req.sessionExpiree) return expirer(req, res);
    if (res.headersSent) return undefined;
    return res.render(vue, donnees);
  } catch (e) { return next(e); }
};

// Action : exécute l'appel, puis renvoie du JSON (fetch) ou redirige avec un message
const action = (executer, redirection) => async (req, res, next) => {
  try {
    const r = await executer(req, res);
    if (req.sessionExpiree) return expirer(req, res);
    if (res.headersSent) return undefined;
    if (veutJson(req)) return res.status(r.success ? 200 : (r.status || 400)).json(r);
    req.flash(r.success ? 'success' : 'error', r.message || (r.success ? 'Enregistré' : 'Erreur'));
    const cible = typeof redirection === 'function' ? redirection(req) : redirection;
    return res.redirect(cible);
  } catch (e) { return next(e); }
};

module.exports = { api, page, action, veutJson, expirer, API_PUBLIC, BASE };

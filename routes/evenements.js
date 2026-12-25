// Notifications en temps réel pour le navigateur.
// Le serveur web ouvre la connexion WebSocket vers l'API avec le jeton de la session
// et relaie les messages en Server-Sent Events : le jeton n'est jamais exposé au JavaScript de la page.
const router = require('express').Router();
const WebSocket = require('ws');
const { requireAuth } = require('../middleware/auth');
const { BASE } = require('../middleware/api');

// Sans WS_URL, l'adresse est déduite de celle de l'API : https://api.exemple/api → wss://api.exemple/ws
const WS_URL = process.env.WS_URL || BASE.replace(/^http/, 'ws').replace(/\/api\/?$/, '/ws');
const TYPES_RELAYES = new Set([
  'NEW_COMMANDE', 'NEW_RESERVATION', 'NEW_RECLAMATION', 'NEW_NOTIFICATION', 'COMMANDE_STATUT_UPDATE',
  'RESERVATION_STATUT_UPDATE', 'RESERVATION_ANNULEE', 'TABLE_STATUT',
]);

router.get('/', requireAuth, (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const envoyer = (evenement, donnees) => res.write(`event: ${evenement}\ndata: ${JSON.stringify(donnees)}\n\n`);
  let ferme = false;
  let socket;
  let relance;

  const connecter = () => {
    if (ferme) return;
    // Le jeton voyage dans l'en-tête Sec-WebSocket-Protocol, jamais dans l'adresse (journalisée par les proxys)
    socket = new WebSocket(WS_URL, ['matamani', req.session.token]);
    socket.on('open', () => envoyer('etat', { connecte: true }));
    socket.on('message', (brut) => {
      try {
        const msg = JSON.parse(brut.toString());
        if (TYPES_RELAYES.has(msg.type)) envoyer('message', msg);
      } catch { /* message ignoré */ }
    });
    socket.on('close', (code) => {
      envoyer('etat', { connecte: false });
      // 4002/4003 : jeton refusé ou session terminée, inutile d'insister
      if (!ferme && code !== 4002 && code !== 4003) relance = setTimeout(connecter, 5000);
    });
    socket.on('error', () => {});
  };
  connecter();

  const battement = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    ferme = true;
    clearInterval(battement);
    clearTimeout(relance);
    if (socket) socket.terminate();
  });
});

module.exports = router;

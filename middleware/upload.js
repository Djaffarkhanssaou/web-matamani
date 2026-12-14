const multer = require('multer');

// Les images restent en mémoire puis sont transmises à l'API, qui les vérifie et les stocke
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)),
});

module.exports = upload;

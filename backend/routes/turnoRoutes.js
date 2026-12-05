const express = require('express');
const router = express.Router();
const turnoController = require('../controllers/turnoController');
const { verificarToken, verificarRol } = require('../middlewares/authMiddleware');

router.get('/actual', verificarToken, turnoController.turnoActual);
router.post('/abrir', verificarToken, turnoController.abrirTurno);
router.post('/cerrar', verificarToken, turnoController.cerrarMiTurno);
router.get('/', verificarToken, turnoController.listarTurnos);
router.get('/:id/cobros', verificarToken, turnoController.cobrosDeTurno);
router.post('/:id/cerrar', verificarToken, verificarRol('administrador'), turnoController.cerrarTurnoPorId);

module.exports = router;

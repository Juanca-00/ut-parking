const express = require('express');
const router = express.Router();
const ticketController = require('../controllers/ticketController');
const { verificarToken, verificarRol } = require('../middlewares/authMiddleware');

router.get('/catalogo', verificarToken, ticketController.obtenerCatalogoYEstado);
// Solo el administrador puede modificar capacidad, cupo de camionetas y tarifas
router.put('/catalogo', verificarToken, verificarRol('administrador'), ticketController.actualizarCatalogo);

router.post('/entrada', verificarToken, ticketController.registrarEntrada);
router.get('/activos', verificarToken, ticketController.obtenerActivos);
router.put('/salida/:id', verificarToken, ticketController.registrarSalida);
router.get('/corte', verificarToken, ticketController.obtenerCorteCaja);
router.get('/:id/comprobante', verificarToken, ticketController.obtenerComprobante);

module.exports = router;
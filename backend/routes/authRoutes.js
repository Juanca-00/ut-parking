const express = require('express');
const router = express.Router();
const { check } = require('express-validator');
const authController = require('../controllers/authController');
const { verificarToken, verificarRol } = require('../middlewares/authMiddleware');

// GET /api/auth/estado (público): ¿falta configurar el primer administrador?
router.get('/estado', authController.estadoSistema);

// POST /api/auth/register
router.post(
  '/register',
  [
    check('nombre', 'El nombre es obligatorio y debe tener entre 3 y 60 caracteres').not().isEmpty().isLength({ min: 3, max: 60 }).trim().escape(),
    check('correo', 'Ingresa un correo electrónico con formato válido').isEmail().normalizeEmail(),
    check('password', 'La contraseña debe tener al menos 8 caracteres').isLength({ min: 8 }),
    check('rol', 'El rol debe ser operador o administrador').optional().isIn(['operador', 'administrador']),
    check('consentimientoAceptado', 'Debes aceptar el Aviso de Privacidad').optional().isBoolean()
  ],
  authController.registrarUsuario
);

// POST /api/auth/login
router.post(
  '/login',
  [
    check('correo', 'Ingresa un correo electrónico válido').isEmail().normalizeEmail(),
    check('password', 'La contraseña es obligatoria').not().isEmpty()
  ],
  authController.loginUsuario
);

// POST /api/auth/consentimiento: el usuario acepta el aviso de privacidad en su primer inicio de sesión
router.post('/consentimiento', verificarToken, authController.aceptarConsentimiento);

// PATCH /api/auth/password: cambiar mi contraseña (operador o administrador)
router.patch('/password', verificarToken, authController.cambiarMiPassword);

// Personal (solo administrador)
router.get('/usuarios', verificarToken, verificarRol('administrador'), authController.listarUsuarios);
router.patch('/usuarios/:id/activo', verificarToken, verificarRol('administrador'), authController.cambiarEstadoUsuario);
router.patch('/usuarios/:id/password', verificarToken, verificarRol('administrador'), authController.restablecerPassword);

module.exports = router;
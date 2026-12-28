const express = require("express");
const router = express.Router();
const {
  registarUtilizador,
  loginUtilizador,
  obterUtilizadorAtual,
  logoutUtilizador
} = require("../controllers/authController");

router.post("/auth/register", registarUtilizador);
router.post("/auth/login", loginUtilizador);
router.get("/auth/me", obterUtilizadorAtual);
router.post("/auth/logout", logoutUtilizador);

module.exports = router;
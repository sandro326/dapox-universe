const express = require("express");
const router = express.Router();
const { verificarEstado } = require("../controllers/statusController");

router.get("/status", verificarEstado);

module.exports = router;
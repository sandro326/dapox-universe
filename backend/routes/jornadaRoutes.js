const express = require("express");
const router = express.Router();
const {
  listarJornada,
  guardarNaJornada,
  atualizarItemJornada,
  removerDaJornada
} = require("../controllers/jornadaController");

router.get("/", listarJornada);
router.post("/", guardarNaJornada);
router.patch("/:animeId", atualizarItemJornada);
router.delete("/:animeId", removerDaJornada);

module.exports = router;
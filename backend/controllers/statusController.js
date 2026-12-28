const pool = require("../db");

async function verificarEstado(req, res) {
  try {
    await pool.query("SELECT 1");
    res.status(200).json({
      projeto: "DAPOX — Anime Universe",
      servidor: "ativo",
      baseDados: "conectada"
    });
  } catch (error) {
    res.status(500).json({
      projeto: "DAPOX — Anime Universe",
      servidor: "ativo",
      baseDados: "erro_ligacao",
      detalhe: error.message
    });
  }
}

module.exports = {
  verificarEstado
};
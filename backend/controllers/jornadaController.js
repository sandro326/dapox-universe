const pool = require("../db");

const ESTADOS_VALIDOS = ["a_assistir", "concluido", "na_lista", "pausado"];

function obterUtilizadorId(req, res) {
  if (!req.session || !req.session.utilizadorId) {
    res.status(401).json({ erro: "Precisas de iniciar sessão para usar a tua jornada." });
    return null;
  }
  return req.session.utilizadorId;
}

async function garantirAnimeNaBD(anime) {
  const anilistId = Number(anime.anilist_id || anime.id);
  const titulo = String(anime.titulo || anime.title || "").trim();
  const capaUrl = anime.capa_url || anime.coverImage || null;
  const totalEpisodios =
    anime.total_episodios !== undefined && anime.total_episodios !== null && anime.total_episodios !== ""
      ? Number(anime.total_episodios)
      : null;
  const notaAnilist =
    anime.nota_anilist !== undefined && anime.nota_anilist !== null && anime.nota_anilist !== ""
      ? Number(anime.nota_anilist)
      : null;

  if (!anilistId || !titulo) {
    throw new Error("DADOS_ANIME_INVALIDOS");
  }

  await pool.execute(
    `INSERT INTO animes (anilist_id, titulo, capa_url, total_episodios, nota_anilist)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       titulo = VALUES(titulo),
       capa_url = COALESCE(VALUES(capa_url), capa_url),
       total_episodios = COALESCE(VALUES(total_episodios), total_episodios),
       nota_anilist = COALESCE(VALUES(nota_anilist), nota_anilist)`,
    [anilistId, titulo, capaUrl, totalEpisodios, notaAnilist]
  );

  const [rows] = await pool.execute(
    "SELECT id, anilist_id, titulo, capa_url, total_episodios, nota_anilist FROM animes WHERE anilist_id = ? LIMIT 1",
    [anilistId]
  );

  return rows[0];
}

async function listarJornada(req, res) {
  const utilizadorId = obterUtilizadorId(req, res);
  if (!utilizadorId) return;

  try {
    const estadoFiltro = req.query.estado;
    let sql = `
      SELECT
        j.id AS jornada_id,
        j.estado,
        j.episodios_vistos,
        j.nota_pessoal,
        j.atualizado_em,
        a.id AS anime_id,
        a.anilist_id,
        a.titulo,
        a.capa_url,
        a.total_episodios,
        a.nota_anilist
      FROM jornada_utilizador j
      INNER JOIN animes a ON a.id = j.anime_id
      WHERE j.utilizador_id = ?
    `;
    const params = [utilizadorId];

    if (estadoFiltro && estadoFiltro !== "todos") {
      if (!ESTADOS_VALIDOS.includes(estadoFiltro)) {
        return res.status(400).json({ erro: "Estado de filtro inválido." });
      }
      sql += " AND j.estado = ?";
      params.push(estadoFiltro);
    }

    sql += " ORDER BY j.atualizado_em DESC";

    const [itens] = await pool.execute(sql, params);
    return res.json({ itens });
  } catch (err) {
    console.error("Erro ao listar jornada:", err);
    return res.status(500).json({ erro: "Erro ao carregar a jornada." });
  }
}

async function guardarNaJornada(req, res) {
  const utilizadorId = obterUtilizadorId(req, res);
  if (!utilizadorId) return;

  try {
    const {
      anime,
      estado = "a_assistir",
      episodios_vistos = 0,
      nota_pessoal = null
    } = req.body;

    if (!anime) {
      return res.status(400).json({ erro: "Dados do anime em falta." });
    }

    if (!ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({ erro: "Estado inválido." });
    }

    const animeBD = await garantirAnimeNaBD(anime);

    let epVistos = Number(episodios_vistos) || 0;
    if (epVistos < 0) epVistos = 0;
    if (animeBD.total_episodios && epVistos > animeBD.total_episodios) {
      epVistos = animeBD.total_episodios;
    }

    let nota = nota_pessoal === null || nota_pessoal === "" ? null : Number(nota_pessoal);
    if (nota !== null && (!Number.isInteger(nota) || nota < 1 || nota > 10)) {
      return res.status(400).json({ erro: "A nota pessoal deve ser um número inteiro entre 1 e 10." });
    }

    await pool.execute(
      `INSERT INTO jornada_utilizador (utilizador_id, anime_id, estado, episodios_vistos, nota_pessoal)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         estado = VALUES(estado),
         episodios_vistos = VALUES(episodios_vistos),
         nota_pessoal = COALESCE(VALUES(nota_pessoal), nota_pessoal)`,
      [utilizadorId, animeBD.id, estado, epVistos, nota]
    );

    return res.status(201).json({
      mensagem: "Anime guardado na tua jornada.",
      anime: animeBD
    });
  } catch (err) {
    if (err.message === "DADOS_ANIME_INVALIDOS") {
      return res.status(400).json({ erro: "O anime precisa de um ID válido e de um título." });
    }
    console.error("Erro ao guardar na jornada:", err);
    return res.status(500).json({ erro: "Erro ao guardar o anime na jornada." });
  }
}

async function atualizarItemJornada(req, res) {
  const utilizadorId = obterUtilizadorId(req, res);
  if (!utilizadorId) return;

  try {
    const animeId = Number(req.params.animeId);
    if (!animeId) {
      return res.status(400).json({ erro: "ID do anime inválido." });
    }

    const [existentes] = await pool.execute(
      `SELECT j.id, j.estado, j.episodios_vistos, j.nota_pessoal, a.total_episodios
       FROM jornada_utilizador j
       INNER JOIN animes a ON a.id = j.anime_id
       WHERE j.utilizador_id = ? AND j.anime_id = ?
       LIMIT 1`,
      [utilizadorId, animeId]
    );

    if (existentes.length === 0) {
      return res.status(404).json({ erro: "Este anime não está na tua jornada." });
    }

    const atual = existentes[0];
    let novoEstado = req.body.estado !== undefined ? req.body.estado : atual.estado;
    let novosEpisodios = req.body.incrementar_ep
      ? atual.episodios_vistos + 1
      : req.body.episodios_vistos !== undefined
        ? Number(req.body.episodios_vistos)
        : atual.episodios_vistos;
    let novaNota =
      req.body.nota_pessoal !== undefined
        ? (req.body.nota_pessoal === null || req.body.nota_pessoal === "" ? null : Number(req.body.nota_pessoal))
        : atual.nota_pessoal;

    if (!ESTADOS_VALIDOS.includes(novoEstado)) {
      return res.status(400).json({ erro: "Estado inválido." });
    }

    if (Number.isNaN(novosEpisodios) || novosEpisodios < 0) {
      return res.status(400).json({ erro: "Número de episódios inválido." });
    }

    if (atual.total_episodios && novosEpisodios > atual.total_episodios) {
      novosEpisodios = atual.total_episodios;
    }

    if (atual.total_episodios && novosEpisodios === atual.total_episodios && req.body.estado === undefined) {
      novoEstado = "concluido";
    }

    if (novaNota !== null && (!Number.isInteger(novaNota) || novaNota < 1 || novaNota > 10)) {
      return res.status(400).json({ erro: "A nota pessoal deve estar entre 1 e 10." });
    }

    await pool.execute(
      `UPDATE jornada_utilizador
       SET estado = ?, episodios_vistos = ?, nota_pessoal = ?
       WHERE utilizador_id = ? AND anime_id = ?`,
      [novoEstado, novosEpisodios, novaNota, utilizadorId, animeId]
    );

    return res.json({
      mensagem: "Jornada atualizada com sucesso.",
      dados: {
        anime_id: animeId,
        estado: novoEstado,
        episodios_vistos: novosEpisodios,
        nota_pessoal: novaNota
      }
    });
  } catch (err) {
    console.error("Erro ao atualizar jornada:", err);
    return res.status(500).json({ erro: "Erro ao atualizar o progresso." });
  }
}

async function removerDaJornada(req, res) {
  const utilizadorId = obterUtilizadorId(req, res);
  if (!utilizadorId) return;

  try {
    const animeId = Number(req.params.animeId);
    if (!animeId) {
      return res.status(400).json({ erro: "ID do anime inválido." });
    }

    const [resultado] = await pool.execute(
      "DELETE FROM jornada_utilizador WHERE utilizador_id = ? AND anime_id = ?",
      [utilizadorId, animeId]
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({ erro: "Anime não encontrado na tua jornada." });
    }

    return res.json({ mensagem: "Anime removido da tua jornada." });
  } catch (err) {
    console.error("Erro ao remover da jornada:", err);
    return res.status(500).json({ erro: "Erro ao remover o anime." });
  }
}

module.exports = {
  listarJornada,
  guardarNaJornada,
  atualizarItemJornada,
  removerDaJornada
};
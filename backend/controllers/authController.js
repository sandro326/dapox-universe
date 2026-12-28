const bcrypt = require("bcrypt");
const pool = require("../db");

async function registarUtilizador(req, res) {
  const nomeEntrada = req.body.username ?? req.body.nome_usuario ?? req.body.nome;
  const emailEntrada = req.body.email;
  const senhaEntrada = req.body.password ?? req.body.senha;

  if (!nomeEntrada || !emailEntrada || !senhaEntrada) {
    return res.status(400).json({
      erro: "Os campos username, email e password são obrigatórios."
    });
  }

  const nomeUsuario = String(nomeEntrada).trim();
  const emailLimpo = String(emailEntrada).trim().toLowerCase();
  const senhaTexto = String(senhaEntrada);

  if (nomeUsuario.length < 3 || nomeUsuario.length > 60) {
    return res.status(400).json({
      erro: "O nome de utilizador deve ter entre 3 e 60 caracteres."
    });
  }

  if (senhaTexto.length < 6) {
    return res.status(400).json({
      erro: "A palavra-passe deve ter pelo menos 6 caracteres."
    });
  }

  try {
    const [existentes] = await pool.query(
      "SELECT id, email, username FROM utilizadores WHERE email = ? OR username = ? LIMIT 1",
      [emailLimpo, nomeUsuario]
    );

    if (existentes.length > 0) {
      const duplicadoEmail = existentes[0].email === emailLimpo;
      return res.status(409).json({
        erro: duplicadoEmail
          ? "Já existe uma conta registada com este email."
          : "Já existe uma conta registada com este nome de utilizador."
      });
    }

    const senhaHash = await bcrypt.hash(senhaTexto, 10);

    const [resultado] = await pool.query(
      "INSERT INTO utilizadores (username, email, password_hash) VALUES (?, ?, ?)",
      [nomeUsuario, emailLimpo, senhaHash]
    );

    req.session.utilizadorId = resultado.insertId;

    return res.status(201).json({
      mensagem: "Utilizador registado com sucesso.",
      utilizador: {
        id: resultado.insertId,
        username: nomeUsuario,
        email: emailLimpo
      }
    });
  } catch (error) {
    return res.status(500).json({
      erro: "Erro ao registar utilizador.",
      detalhe: error.message
    });
  }
}

async function loginUtilizador(req, res) {
  const identificadorEntrada =
    req.body.identificador ?? req.body.email ?? req.body.username ?? req.body.nome_usuario;
  const senhaEntrada = req.body.password ?? req.body.senha;

  if (!identificadorEntrada || !senhaEntrada) {
    return res.status(400).json({
      erro: "Os campos identificador (ou email) e password são obrigatórios."
    });
  }

  const identificadorLimpo = String(identificadorEntrada).trim();
  const identificadorEmail = identificadorLimpo.toLowerCase();
  const senhaTexto = String(senhaEntrada);

  try {
    const [utilizadores] = await pool.query(
      "SELECT id, username, email, password_hash FROM utilizadores WHERE email = ? OR username = ? LIMIT 1",
      [identificadorEmail, identificadorLimpo]
    );

    if (utilizadores.length === 0) {
      return res.status(401).json({
        erro: "Credenciais inválidas."
      });
    }

    const utilizador = utilizadores[0];
    const senhaValida = await bcrypt.compare(senhaTexto, utilizador.password_hash);

    if (!senhaValida) {
      return res.status(401).json({
        erro: "Credenciais inválidas."
      });
    }

    req.session.utilizadorId = utilizador.id;

    return res.status(200).json({
      mensagem: "Login efetuado com sucesso.",
      utilizador: {
        id: utilizador.id,
        username: utilizador.username,
        email: utilizador.email
      }
    });
  } catch (error) {
    return res.status(500).json({
      erro: "Erro ao efetuar login.",
      detalhe: error.message
    });
  }
}

async function obterUtilizadorAtual(req, res) {
  if (!req.session || !req.session.utilizadorId) {
    return res.status(401).json({
      autenticado: false,
      erro: "Nenhuma sessão ativa."
    });
  }

  try {
    const [utilizadores] = await pool.query(
      "SELECT id, username, email, criado_em FROM utilizadores WHERE id = ? LIMIT 1",
      [req.session.utilizadorId]
    );

    if (utilizadores.length === 0) {
      return res.status(401).json({
        autenticado: false,
        erro: "Utilizador não encontrado."
      });
    }

    return res.status(200).json({
      autenticado: true,
      utilizador: utilizadores[0]
    });
  } catch (error) {
    return res.status(500).json({
      erro: "Erro ao obter dados da sessão.",
      detalhe: error.message
    });
  }
}

function logoutUtilizador(req, res) {
  if (!req.session) {
    return res.status(200).json({ mensagem: "Sessão encerrada." });
  }

  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({
        erro: "Erro ao terminar sessão."
      });
    }
    res.clearCookie("connect.sid");
    return res.status(200).json({
      mensagem: "Sessão encerrada com sucesso."
    });
  });
}

module.exports = {
  registarUtilizador,
  loginUtilizador,
  obterUtilizadorAtual,
  logoutUtilizador
};
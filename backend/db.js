const mysql = require("mysql2/promise");
require("dotenv").config();

const connectionUrl =
  process.env.DATABASE_URL ||
  process.env.MYSQL_URL ||
  process.env.MYSQL_PUBLIC_URL;

const sslConfig =
  process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined;

const pool = connectionUrl
  ? mysql.createPool(connectionUrl)
  : mysql.createPool({
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || "root",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "dapox_universe",
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: "utf8mb4",
      ...(sslConfig ? { ssl: sslConfig } : {})
    });

(async () => {
  try {
    const connection = await pool.getConnection();
    await connection.ping();
    connection.release();
    console.log(
      "MySQL conectado à base de dados:",
      process.env.DB_NAME || "via URL"
    );
  } catch (err) {
    console.error("Erro ao ligar ao MySQL:", err.message);
  }
})();

module.exports = pool;
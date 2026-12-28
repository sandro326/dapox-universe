const express = require("express");
const path = require("path");
const session = require("express-session");
require("dotenv").config();

require("./backend/db");

const statusRoutes = require("./backend/routes/statusRoutes");
const authRoutes = require("./backend/routes/authRoutes");
const jornadaRoutes = require("./backend/routes/jornadaRoutes");

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === "production";

if (isProduction) {
  app.set("trust proxy", 1);
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  session({
    secret: process.env.SESSION_SECRET || "dapox_dev_secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      maxAge: 1000 * 60 * 60 * 24
    }
  })
);

app.use(express.static(path.join(__dirname, "public")));

app.use("/api", statusRoutes);
app.use("/api", authRoutes);
app.use("/api/jornada", jornadaRoutes);

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`DAPOX iniciado na porta ${PORT}`);
});
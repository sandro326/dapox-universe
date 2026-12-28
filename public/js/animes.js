/* =========================================================
   DAPOX — ANIME UNIVERSE
   Catálogo Clássicos + Pesquisa Global AniList + Sakuga VFX
========================================================= */

const animeList = document.getElementById("anime-list");
const searchInput = document.getElementById("anime-search-input");
const genreButtons = document.querySelectorAll(".genre-chip");
const directModeToggle = document.getElementById("direct-mode-toggle");
const openSearchBtn = document.getElementById("open-search-btn");
const toggleAllCatalogBtn = document.getElementById("toggle-all-catalog");
const layoutSelector = document.getElementById("layout-selector");

const journeyListEl = document.getElementById("journey-list");
const journeyTabs = document.querySelectorAll(".journey-tab");

const progressBar = document.getElementById("sakuga-progress-bar");

// Elementos de autenticação (ligados ao modal do index.html)
const openAuthBtn = document.getElementById("open-auth-btn");
const logoutBtn = document.getElementById("logout-btn");
const authUserBadge = document.getElementById("auth-user-badge");
const authModal = document.getElementById("auth-modal");
const closeAuthBtn = document.getElementById("close-auth-btn");
const tabLogin = document.getElementById("tab-login");
const tabRegister = document.getElementById("tab-register");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const authFeedback = document.getElementById("auth-feedback");

let catalogoBase = [];
let resultadosPesquisaRemota = [];
let generoAtual = "todos";
let termoPesquisa = "";
let mostrarTodosCatalogo = false;
let filtroEstadoJornada = "todos";

let pesquisaTimer = null;
let animacaoLoaderInterval = null;
let percentagemAtualLoader = 0;
let tokenPesquisaAtual = 0;

// Estado do player ativo
let animeAtivoPlayer = null;
let episodioAtivoPlayer = 1;

// Estado da sessão e da jornada carregada do MySQL via API
let utilizadorAtual = null;
let ultimoUsernameGuardado = localStorage.getItem("dapox_ultimo_username") || "";
let minhaJornada = [];

/* ---------------------------------------------------------
0. SELETOR DE LAYOUTS (PERSISTÊNCIA NO NAVEGADOR)
--------------------------------------------------------- */
function aplicarLayout(layout) {
    const layoutValido = ["neon", "claro", "compacto"].includes(layout) ? layout : "neon";
    document.body.setAttribute("data-layout", layoutValido);
    if (layoutSelector) {
        layoutSelector.value = layoutValido;
    }
    localStorage.setItem("dapox_layout", layoutValido);
}

const layoutGuardado = localStorage.getItem("dapox_layout") || "neon";
aplicarLayout(layoutGuardado);

if (layoutSelector) {
    layoutSelector.addEventListener("change", (e) => {
        aplicarLayout(e.target.value);
    });
}

/* ---------------------------------------------------------
1. AUTENTICAÇÃO E PERSISTÊNCIA NA API (/api/auth & /api/jornada)
--------------------------------------------------------- */
function atualizarEstadoAuthUI() {
    if (utilizadorAtual) {
        ultimoUsernameGuardado = utilizadorAtual.username;
        localStorage.setItem("dapox_ultimo_username", ultimoUsernameGuardado);

        if (authUserBadge) {
            authUserBadge.textContent = `@${utilizadorAtual.username}`;
            authUserBadge.title = "Sessão ativa";
            authUserBadge.classList.remove("is-saved");
            authUserBadge.hidden = false;
        }
        if (openAuthBtn) openAuthBtn.hidden = true;
        if (logoutBtn) logoutBtn.hidden = false;
    } else {
        if (authUserBadge) {
            if (ultimoUsernameGuardado) {
                authUserBadge.textContent = `@${ultimoUsernameGuardado}`;
                authUserBadge.title = "Clica para entrar rapidamente nesta conta";
                authUserBadge.classList.add("is-saved");
                authUserBadge.hidden = false;
            } else {
                authUserBadge.textContent = "";
                authUserBadge.hidden = true;
            }
        }
        if (openAuthBtn) openAuthBtn.hidden = false;
        if (logoutBtn) logoutBtn.hidden = true;
    }
}

function alternarAbaAuth(modo = "login") {
    const isLogin = modo === "login";
    if (tabLogin) tabLogin.classList.toggle("is-active", isLogin);
    if (tabRegister) tabRegister.classList.toggle("is-active", !isLogin);
    if (loginForm) loginForm.hidden = !isLogin;
    if (registerForm) registerForm.hidden = isLogin;
    if (authFeedback) authFeedback.textContent = "";
}

function abrirModalAuth(modo = "login", mensagemAviso = "", prefillUsername = "") {
    alternarAbaAuth(modo);
    if (authFeedback) authFeedback.textContent = mensagemAviso;
    if (authModal) {
        authModal.classList.add("is-open");
        authModal.setAttribute("aria-hidden", "false");
    }

    if (modo === "login") {
        const idInput = document.getElementById("login-identifier");
        const passInput = document.getElementById("login-password");
        const valorPreencher = prefillUsername || ultimoUsernameGuardado;
        if (idInput && valorPreencher) {
            idInput.value = valorPreencher;
            if (passInput) setTimeout(() => passInput.focus(), 50);
        } else if (idInput) {
            setTimeout(() => idInput.focus(), 50);
        }
    }
}

function fecharModalAuth() {
    if (authModal) {
        authModal.classList.remove("is-open");
        authModal.setAttribute("aria-hidden", "true");
    }
    if (authFeedback) authFeedback.textContent = "";
}

async function verificarSessaoAtual() {
    try {
        const res = await fetch("/api/auth/me", {
            credentials: "same-origin"
        });

        if (!res.ok) {
            utilizadorAtual = null;
            minhaJornada = [];
            atualizarEstadoAuthUI();
            renderizarJornada();
            renderizarCatalogo();
            return;
        }

        const data = await res.json();
        utilizadorAtual = data.utilizador || null;
        atualizarEstadoAuthUI();
        await carregarJornadaDaAPI();
    } catch (erro) {
        console.error("Erro ao verificar sessão:", erro);
        utilizadorAtual = null;
        minhaJornada = [];
        atualizarEstadoAuthUI();
        renderizarJornada();
    }
}

async function carregarJornadaDaAPI() {
    if (!utilizadorAtual) {
        minhaJornada = [];
        renderizarJornada();
        renderizarCatalogo();
        return;
    }

    try {
        const query =
            filtroEstadoJornada && filtroEstadoJornada !== "todos"
                ? `?estado=${encodeURIComponent(filtroEstadoJornada)}`
                : "";

        const res = await fetch(`/api/jornada${query}`, {
            credentials: "same-origin"
        });

        if (res.status === 401) {
            utilizadorAtual = null;
            minhaJornada = [];
            atualizarEstadoAuthUI();
            renderizarJornada();
            renderizarCatalogo();
            return;
        }

        if (!res.ok) {
            throw new Error(`Erro HTTP ${res.status}`);
        }

        const data = await res.json();
        minhaJornada = (data.itens || []).map((item) => ({
            id: item.anilist_id,
            animeId: item.anime_id,
            titulo: item.titulo,
            estado: item.estado,
            episodiosVistos: item.episodios_vistos,
            totalEpisodios: item.total_episodios || "?",
            nota: item.nota_pessoal ?? 8
        }));

        renderizarJornada();
        renderizarCatalogo();
    } catch (erro) {
        console.error("Erro ao carregar jornada da API:", erro);
    }
}

async function guardarAnimeNaAPI(anime, estado = "a_assistir", episodiosVistos = 0, notaPessoal = null) {
    if (!utilizadorAtual) {
        abrirModalAuth("login", "Inicia sessão ou cria uma conta para guardar na tua jornada.");
        return false;
    }

    const payload = {
        anime: {
            anilist_id: anime.id,
            titulo: anime.title.english || anime.title.romaji,
            capa_url: anime.coverImage?.large || null,
            total_episodios: typeof anime.episodes === "number" ? anime.episodes : null,
            nota_anilist: typeof anime.averageScore === "number" ? anime.averageScore : null
        },
        estado,
        episodios_vistos: episodiosVistos,
        nota_pessoal: notaPessoal
    };

    const res = await fetch("/api/jornada", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload)
    });

    if (res.status === 401) {
        utilizadorAtual = null;
        minhaJornada = [];
        atualizarEstadoAuthUI();
        renderizarJornada();
        abrirModalAuth("login", "A tua sessão expirou. Inicia sessão novamente.");
        return false;
    }

    if (!res.ok) {
        const erroData = await res.json().catch(() => ({}));
        console.error("Erro ao guardar na jornada:", erroData.erro || res.status);
        return false;
    }

    await carregarJornadaDaAPI();
    return true;
}

async function atualizarItemNaAPI(animeId, patchBody) {
    if (!utilizadorAtual) {
        abrirModalAuth("login", "Inicia sessão para atualizar a tua jornada.");
        return false;
    }
    if (!animeId) return false;

    const res = await fetch(`/api/jornada/${animeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(patchBody)
    });

    if (res.status === 401) {
        utilizadorAtual = null;
        minhaJornada = [];
        atualizarEstadoAuthUI();
        renderizarJornada();
        abrirModalAuth("login", "A tua sessão expirou. Inicia sessão novamente.");
        return false;
    }

    if (!res.ok) {
        const erroData = await res.json().catch(() => ({}));
        console.error("Erro ao atualizar item da jornada:", erroData.erro || res.status);
        return false;
    }

    await carregarJornadaDaAPI();
    return true;
}

async function removerItemNaAPI(animeId) {
    if (!utilizadorAtual) {
        abrirModalAuth("login", "Inicia sessão para gerir a tua jornada.");
        return false;
    }
    if (!animeId) return false;

    const res = await fetch(`/api/jornada/${animeId}`, {
        method: "DELETE",
        credentials: "same-origin"
    });

    if (res.status === 401) {
        utilizadorAtual = null;
        minhaJornada = [];
        atualizarEstadoAuthUI();
        renderizarJornada();
        abrirModalAuth("login", "A tua sessão expirou. Inicia sessão novamente.");
        return false;
    }

    if (!res.ok) {
        const erroData = await res.json().catch(() => ({}));
        console.error("Erro ao remover item da jornada:", erroData.erro || res.status);
        return false;
    }

    await carregarJornadaDaAPI();
    return true;
}

if (authUserBadge) {
    authUserBadge.addEventListener("click", () => {
        if (!utilizadorAtual && ultimoUsernameGuardado) {
            abrirModalAuth("login", "Introduz a tua palavra-passe para continuar.", ultimoUsernameGuardado);
        }
    });
}

if (openAuthBtn) {
    openAuthBtn.addEventListener("click", () => abrirModalAuth("login"));
}

if (closeAuthBtn) {
    closeAuthBtn.addEventListener("click", fecharModalAuth);
}

if (tabLogin) {
    tabLogin.addEventListener("click", () => alternarAbaAuth("login"));
}

if (tabRegister) {
    tabRegister.addEventListener("click", () => alternarAbaAuth("register"));
}

if (authModal) {
    authModal.addEventListener("click", (e) => {
        if (e.target === authModal) fecharModalAuth();
    });
}

if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const identificador = document.getElementById("login-identifier")?.value.trim();
        const password = document.getElementById("login-password")?.value;

        if (authFeedback) authFeedback.textContent = "A entrar...";

        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ identificador, password })
            });
            const data = await res.json();

            if (!res.ok) {
                if (authFeedback) authFeedback.textContent = data.erro || "Falha no login.";
                return;
            }

            utilizadorAtual = data.utilizador;
            atualizarEstadoAuthUI();
            fecharModalAuth();
            loginForm.reset();
            await carregarJornadaDaAPI();
        } catch (err) {
            console.error("Erro no login:", err);
            if (authFeedback) authFeedback.textContent = "Erro de ligação ao servidor.";
        }
    });
}

if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const username = document.getElementById("register-username")?.value.trim();
        const email = document.getElementById("register-email")?.value.trim();
        const password = document.getElementById("register-password")?.value;

        if (authFeedback) authFeedback.textContent = "A criar conta...";

        try {
            const res = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ username, email, password })
            });
            const data = await res.json();

            if (!res.ok) {
                if (authFeedback) authFeedback.textContent = data.erro || "Falha no registo.";
                return;
            }

            utilizadorAtual = data.utilizador;
            atualizarEstadoAuthUI();
            fecharModalAuth();
            registerForm.reset();
            await carregarJornadaDaAPI();
        } catch (err) {
            console.error("Erro no registo:", err);
            if (authFeedback) authFeedback.textContent = "Erro de ligação ao servidor.";
        }
    });
}

if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
        try {
            await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "same-origin"
            });
        } finally {
            utilizadorAtual = null;
            minhaJornada = [];
            atualizarEstadoAuthUI();
            renderizarJornada();
            renderizarCatalogo();
        }
    });
}

/* ---------------------------------------------------------
2. SAKUGA VFX: PROGRESSO E IMPACTO VISUAL DISCRETO
--------------------------------------------------------- */
function definirProgresso(percentagem) {
    if (!progressBar) return;
    progressBar.style.width = `${percentagem}%`;
    if (percentagem >= 100) {
        setTimeout(() => {
            progressBar.style.width = "0%";
        }, 400);
    }
}

document.addEventListener("click", (evento) => {
    const alvoImpacto = evento.target.closest('[data-sakuga="impact"]');
    if (!alvoImpacto) return;

    const burst = document.createElement("span");
    burst.className = "sakuga-burst";
    burst.style.left = `${evento.clientX}px`;
    burst.style.top = `${evento.clientY}px`;
    document.body.appendChild(burst);

    burst.addEventListener("animationend", () => burst.remove());
});

/* ---------------------------------------------------------
3. PLAYER DE VÍDEO OFICIAL (TRAILER) + 3 PLATAFORMAS EXTERNAS
--------------------------------------------------------- */
function criarModalPlayer() {
    if (document.getElementById("dapox-player-modal")) return;

    const modal = document.createElement("div");
    modal.id = "dapox-player-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(5, 5, 13, 0.88);
        backdrop-filter: blur(8px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 200;
    `;

    modal.innerHTML = `
        <div id="dapox-player-box" style="
            width: 100%;
            max-width: 860px;
            background: #121222;
            border: 1px solid rgba(136, 85, 255, 0.35);
            border-radius: 16px;
            overflow: hidden;
            box-shadow: 0 24px 70px rgba(0, 0, 0, 0.75);
        ">
            <div style="
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 14px 18px;
                background: #18182e;
                border-bottom: 1px solid rgba(255,255,255,0.08);
            ">
                <div>
                    <span style="font-size: 10px; letter-spacing: 2px; color: #a889ff; font-weight: 700;">DAPOX PLAYER • VÍDEO OFICIAL</span>
                    <h3 id="player-anime-title" style="font-size: 17px; margin-top: 2px;">Título do Anime</h3>
                </div>
                <button type="button" id="player-close-btn" data-sakuga="rebound" style="
                    background: rgba(255,255,255,0.08);
                    color: #fff;
                    border: 1px solid rgba(255,255,255,0.14);
                    border-radius: 8px;
                    padding: 7px 13px;
                    font-size: 12px;
                    font-weight: 700;
                    cursor: pointer;
                ">✕ Fechar</button>
            </div>

            <div style="padding: 16px 18px;">
                <div id="player-video-wrapper" style="
                    position: relative;
                    aspect-ratio: 16 / 9;
                    background: #070710;
                    border-radius: 12px;
                    overflow: hidden;
                    border: 1px solid rgba(255,255,255,0.08);
                ">
                    <iframe
                        id="player-youtube-iframe"
                        src=""
                        title="Vídeo oficial do anime"
                        style="width: 100%; height: 100%; border: 0; display: block;"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowfullscreen
                    ></iframe>

                    <div id="player-no-video" style="
                        display: none;
                        position: absolute;
                        inset: 0;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 12px;
                        padding: 20px;
                        text-align: center;
                        background: radial-gradient(circle at center, #1b1b34, #090914);
                    ">
                        <p style="font-size: 14px; color: #d5d5ea; max-width: 420px;">
                            Este título não possui trailer embutido disponível na API. Podes assistir diretamente numa das plataformas abaixo:
                        </p>
                        <a id="player-fallback-digital" href="#" target="_blank" rel="noopener noreferrer" data-sakuga="impact" style="
                            background: #8855ff;
                            color: #fff;
                            padding: 9px 16px;
                            border-radius: 8px;
                            font-size: 13px;
                            font-weight: 700;
                        ">Abrir no AnimesDigital →</a>
                    </div>
                </div>

                <div style="
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-top: 12px;
                    padding: 10px 12px;
                    border-radius: 10px;
                    background: #17172b;
                    border: 1px solid rgba(255,255,255,0.06);
                ">
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <label for="player-ep-select" style="font-size: 12px; color: #a5a5bb; font-weight: 600;">Episódio:</label>
                        <select id="player-ep-select" style="
                            background: #22223d;
                            color: #fff;
                            border: 1px solid rgba(255,255,255,0.14);
                            border-radius: 7px;
                            padding: 5px 10px;
                            font-size: 12px;
                        "></select>
                        <button type="button" id="player-mark-watched-btn" data-sakuga="rebound" style="
                            background: rgba(136, 85, 255, 0.2);
                            color: #dfd3ff;
                            border: 1px solid rgba(136, 85, 255, 0.45);
                            border-radius: 7px;
                            padding: 5px 11px;
                            font-size: 12px;
                            font-weight: 600;
                            cursor: pointer;
                        ">✓ Marcar Ep. visto na Jornada</button>
                    </div>

                    <span id="player-journey-feedback" style="font-size: 11px; color: #8be0a4; font-weight: 600;"></span>
                </div>

                <div style="
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-top: 10px;
                    padding: 10px 12px;
                    border-radius: 9px;
                    background: rgba(255, 255, 255, 0.03);
                    border: 1px dashed rgba(255, 255, 255, 0.12);
                ">
                    <span style="font-size: 12px; color: #c4c4d8;">
                        Assistir episódios completos em:
                    </span>

                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <a id="ext-link-animesdigital" href="https://animesdigital.org/index/" target="_blank" rel="noopener noreferrer" data-sakuga="impact" style="
                            padding: 6px 13px;
                            border-radius: 7px;
                            background: linear-gradient(135deg, #8855ff, #6b38f5);
                            border: 1px solid rgba(190, 160, 255, 0.75);
                            color: #ffffff;
                            font-size: 12px;
                            font-weight: 800;
                            box-shadow: 0 4px 14px rgba(136, 85, 255, 0.45);
                            text-decoration: none;
                        ">★ AnimesDigital (Recomendado) ↗</a>

                        <a id="ext-link-animesonline" href="https://animesonline.io/" target="_blank" rel="noopener noreferrer" data-sakuga="rebound" style="
                            padding: 5px 11px;
                            border-radius: 6px;
                            background: rgba(136, 85, 255, 0.16);
                            border: 1px solid rgba(136, 85, 255, 0.42);
                            color: #d7c4ff;
                            font-size: 11px;
                            font-weight: 700;
                            text-decoration: none;
                        ">AnimesOnline ↗</a>

                        <a id="ext-link-crunchyroll" href="https://www.crunchyroll.com/pt-br" target="_blank" rel="noopener noreferrer" data-sakuga="rebound" style="
                            padding: 5px 11px;
                            border-radius: 6px;
                            background: rgba(244, 117, 33, 0.16);
                            border: 1px solid rgba(244, 117, 33, 0.4);
                            color: #ffb07c;
                            font-size: 11px;
                            font-weight: 700;
                            text-decoration: none;
                        ">Crunchyroll (Pago) ↗</a>
                    </div>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
        if (e.target === modal) fecharPlayer();
    });

    document.getElementById("player-close-btn").addEventListener("click", fecharPlayer);

    document.getElementById("player-ep-select").addEventListener("change", (e) => {
        episodioAtivoPlayer = Number(e.target.value);
        const feedback = document.getElementById("player-journey-feedback");
        if (feedback) feedback.textContent = "";
    });

    document.getElementById("player-mark-watched-btn").addEventListener("click", async () => {
        if (!animeAtivoPlayer) return;
        const ok = await sincronizarEpisodioNaJornada(animeAtivoPlayer, episodioAtivoPlayer);
        const feedback = document.getElementById("player-journey-feedback");
        if (feedback && ok) {
            feedback.textContent = `Ep. ${episodioAtivoPlayer} registado na tua jornada!`;
        }
    });
}

async function sincronizarEpisodioNaJornada(anime, numeroEpisodio) {
    if (!utilizadorAtual) {
        abrirModalAuth("login", "Inicia sessão para registar episódios na tua jornada.");
        return false;
    }

    const existente = minhaJornada.find((x) => x.id === anime.id);
    const totalEps = typeof anime.episodes === "number" ? anime.episodes : null;

    if (!existente) {
        const novoEstado = totalEps && numeroEpisodio >= totalEps ? "concluido" : "a_assistir";
        return guardarAnimeNaAPI(anime, novoEstado, numeroEpisodio, 8);
    }

    const novoEp = Math.max(existente.episodiosVistos, numeroEpisodio);
    const patchBody = { episodios_vistos: novoEp };
    if (totalEps && novoEp >= totalEps) {
        patchBody.estado = "concluido";
    } else if (existente.estado === "na_lista") {
        patchBody.estado = "a_assistir";
    }

    return atualizarItemNaAPI(existente.animeId, patchBody);
}

function abrirPlayerAnime(anime) {
    criarModalPlayer();
    animeAtivoPlayer = anime;

    const tituloTexto = anime.title.english || anime.title.romaji;
    const tituloEncoded = encodeURIComponent(tituloTexto);
    const existente = minhaJornada.find((item) => item.id === anime.id);
    const epInicial = existente && existente.episodiosVistos > 0 ? existente.episodiosVistos : 1;
    const totalEps = anime.episodes || 24;

    episodioAtivoPlayer = Math.min(epInicial, totalEps);

    const modal = document.getElementById("dapox-player-modal");
    const tituloEl = document.getElementById("player-anime-title");
    const iframeEl = document.getElementById("player-youtube-iframe");
    const noVideoEl = document.getElementById("player-no-video");
    const fallbackDigitalEl = document.getElementById("player-fallback-digital");
    const epSelect = document.getElementById("player-ep-select");
    const feedback = document.getElementById("player-journey-feedback");

    const linkAnimesDigital = document.getElementById("ext-link-animesdigital");
    const linkAnimesOnline = document.getElementById("ext-link-animesonline");
    const linkCrunchy = document.getElementById("ext-link-crunchyroll");

    if (tituloEl) tituloEl.textContent = tituloTexto;
    if (feedback) feedback.textContent = "";

    const urlAnimesDigital = `https://animesdigital.org/index/`;
    const urlAnimesOnline = `https://animesonline.io/?s=${tituloEncoded}`;
    const urlCrunchy = `https://www.crunchyroll.com/pt-br/search?q=${tituloEncoded}`;

    if (linkAnimesDigital) linkAnimesDigital.href = urlAnimesDigital;
    if (linkAnimesOnline) linkAnimesOnline.href = urlAnimesOnline;
    if (linkCrunchy) linkCrunchy.href = urlCrunchy;
    if (fallbackDigitalEl) fallbackDigitalEl.href = urlAnimesDigital;

    if (anime.trailer && anime.trailer.site === "youtube" && anime.trailer.id) {
        if (iframeEl) {
            iframeEl.src = `https://www.youtube-nocookie.com/embed/${anime.trailer.id}?autoplay=1&rel=0`;
            iframeEl.style.display = "block";
        }
        if (noVideoEl) noVideoEl.style.display = "none";
    } else {
        if (iframeEl) {
            iframeEl.src = "";
            iframeEl.style.display = "none";
        }
        if (noVideoEl) noVideoEl.style.display = "flex";
    }

    if (epSelect) {
        epSelect.innerHTML = "";
        for (let i = 1; i <= totalEps; i += 1) {
            const opt = document.createElement("option");
            opt.value = String(i);
            opt.textContent = `Ep. ${i}`;
            epSelect.appendChild(opt);
        }
        epSelect.value = String(episodioAtivoPlayer);
    }

    if (modal) modal.style.display = "flex";
}

function fecharPlayer() {
    const modal = document.getElementById("dapox-player-modal");
    const iframeEl = document.getElementById("player-youtube-iframe");
    if (iframeEl) iframeEl.src = "";
    if (modal) modal.style.display = "none";
}

/* ---------------------------------------------------------
4. CATÁLOGO PRINCIPAL (CLÁSSICOS + POPULARES) + BUSCA GLOBAL
--------------------------------------------------------- */
async function consultarAniList(query, variables = {}) {
    const resposta = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        body: JSON.stringify({ query, variables })
    });

    if (!resposta.ok) {
        throw new Error(`Erro HTTP: ${resposta.status}`);
    }

    return resposta.json();
}

async function carregarAnimes() {
    const queryClassicosEPopulares = `
        query {
            dragonBall: Media(search: "Dragon Ball", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            soloLeveling: Media(search: "Solo Leveling", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            jujutsu: Media(search: "Jujutsu Kaisen", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            demonSlayer: Media(search: "Demon Slayer", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            onePiece: Media(search: "One Piece", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            naruto: Media(search: "Naruto", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            attackOnTitan: Media(search: "Attack on Titan", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
            deathNote: Media(search: "Death Note", type: ANIME, sort: POPULARITY_DESC) {
                id
                title { english romaji }
                coverImage { large }
                genres
                averageScore
                episodes
                trailer { id site }
            }
        }
    `;

    try {
        definirProgresso(35);
        animeList.innerHTML = `
            <div class="sakuga-loader-card">
                <div class="sakuga-meter-wrap" style="--pct: 45%;">
                    <div class="sakuga-meter-bubble">45%</div>
                    <div class="sakuga-meter-track">
                        <div class="sakuga-meter-fill"></div>
                        <div class="sakuga-meter-knob"></div>
                    </div>
                </div>
            </div>
        `;

        const resultado = await consultarAniList(queryClassicosEPopulares);
        definirProgresso(75);
        atualizarLoaderBarra(80);

        const listaBruta = Object.values(resultado?.data || {}).filter(Boolean);

        const mapaUnicos = new Map();
        listaBruta.forEach((anime) => {
            if (!mapaUnicos.has(anime.id)) {
                mapaUnicos.set(anime.id, anime);
            }
        });

        catalogoBase = Array.from(mapaUnicos.values());

        atualizarLoaderBarra(100);
        definirProgresso(100);
        setTimeout(() => renderizarCatalogo(), 120);
    } catch (erro) {
        console.error("Erro ao carregar catálogo:", erro);
        definirProgresso(100);
        animeList.innerHTML =
            "<p>Não foi possível carregar os animes. Verifica a ligação à internet e tenta novamente.</p>";
    }
}

async function buscarAnimeNaBaseCompleta(termo) {
    const queryBusca = `
        query ($search: String) {
            Page(page: 1, perPage: 12) {
                media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
                    id
                    title { english romaji }
                    coverImage { large }
                    genres
                    averageScore
                    episodes
                    trailer { id site }
                }
            }
        }
    `;

    const resultado = await consultarAniList(queryBusca, { search: termo });
    return resultado?.data?.Page?.media || [];
}

/* ---------------------------------------------------------
5. FILTROS & RENDERIZAÇÃO DO CATÁLOGO
--------------------------------------------------------- */
function normalizarTexto(texto) {
    return String(texto || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

function correspondeGenero(genres, filtro) {
    if (filtro === "todos") return true;
    const mapaGeneros = {
        acao: "action",
        fantasia: "fantasy",
        aventura: "adventure",
        drama: "drama"
    };
    const alvoIngles = mapaGeneros[filtro] || filtro;
    return genres.some((g) => normalizarTexto(g).includes(alvoIngles));
}

function renderizarCatalogo() {
    animeList.innerHTML = "";

    const temPesquisa = Boolean(termoPesquisa.trim());

    const origemDados = temPesquisa
        ? [...resultadosPesquisaRemota, ...catalogoBase].filter((anime, idx, arr) =>
            arr.findIndex((x) => x.id === anime.id) === idx
        )
        : catalogoBase;

    const filtrados = origemDados.filter((anime) => {
        const titulo = anime.title.english || anime.title.romaji || "";
        const batePesquisa = !temPesquisa || normalizarTexto(titulo).includes(normalizarTexto(termoPesquisa));
        const bateGenero = correspondeGenero(anime.genres || [], generoAtual);
        return batePesquisa && bateGenero;
    });

    const listaExibir = (mostrarTodosCatalogo || temPesquisa) ? filtrados : filtrados.slice(0, 8);

    if (listaExibir.length === 0) {
        animeList.innerHTML = "<p>Nenhum anime encontrado para este filtro.</p>";
        return;
    }

    const acessoRapidoAtivo = directModeToggle ? directModeToggle.checked : true;

    listaExibir.forEach((anime) => {
        const tituloTexto = anime.title.english || anime.title.romaji;
        const naJornada = minhaJornada.some((item) => item.id === anime.id);

        const card = document.createElement("article");
        card.className = "anime-card";

        const imagem = document.createElement("img");
        imagem.src = anime.coverImage.large;
        imagem.alt = `Capa de ${tituloTexto}`;
        imagem.loading = "lazy";
        imagem.style.cursor = "pointer";
        imagem.addEventListener("click", () => abrirPlayerAnime(anime));

        const informacao = document.createElement("div");
        informacao.className = "anime-info";

        const titulo = document.createElement("h3");
        titulo.textContent = tituloTexto;

        const genero = document.createElement("p");
        const epsTexto = anime.episodes ? ` • ${anime.episodes} eps` : "";
        genero.textContent = `${(anime.genres || []).slice(0, 2).join(" • ")}${epsTexto}`;

        const metaRow = document.createElement("div");
        metaRow.className = "anime-meta-row";

        const classificacao = document.createElement("span");
        classificacao.className = "anime-score";
        classificacao.textContent = anime.averageScore
            ? `★ ${(anime.averageScore / 10).toFixed(1)}/10`
            : "Sem nota";

        const acoesCard = document.createElement("div");
        acoesCard.style.display = "flex";
        acoesCard.style.gap = "6px";

        const btnJornada = document.createElement("button");
        btnJornada.type = "button";
        btnJornada.className = "anime-direct-btn";
        btnJornada.setAttribute("data-sakuga", "rebound");
        btnJornada.textContent = naJornada ? "✓ Na lista" : "+ Jornada";
        btnJornada.addEventListener("click", () => adicionarOuFocarJornada(anime));
        acoesCard.appendChild(btnJornada);

        if (acessoRapidoAtivo) {
            const btnAssistir = document.createElement("button");
            btnAssistir.type = "button";
            btnAssistir.className = "anime-direct-btn";
            btnAssistir.setAttribute("data-sakuga", "impact");
            btnAssistir.textContent = "▶ Assistir";
            btnAssistir.addEventListener("click", () => abrirPlayerAnime(anime));
            acoesCard.appendChild(btnAssistir);
        }

        metaRow.append(classificacao, acoesCard);
        informacao.append(titulo, genero, metaRow);
        card.append(imagem, informacao);
        animeList.appendChild(card);
    });
}

/* ---------------------------------------------------------
6. MINHA JORNADA (BACKEND MYSQL)
--------------------------------------------------------- */
async function adicionarOuFocarJornada(anime) {
    if (!utilizadorAtual) {
        abrirModalAuth("login", "Inicia sessão ou cria uma conta para adicionar animes à tua jornada.");
        return;
    }

    const existente = minhaJornada.find((item) => item.id === anime.id);
    if (!existente) {
        await guardarAnimeNaAPI(anime, "a_assistir", 0, null);
    }

    const secaoJornada = document.getElementById("jornada");
    if (secaoJornada) {
        secaoJornada.scrollIntoView({ behavior: "smooth" });
    }
}

function traduzirEstado(estado) {
    const mapa = {
        a_assistir: "A assistir",
        concluido: "Concluído",
        na_lista: "Na lista",
        pausado: "Pausado"
    };
    return mapa[estado] || estado;
}

function renderizarJornada() {
    if (!journeyListEl) return;
    journeyListEl.innerHTML = "";

    if (!utilizadorAtual) {
        journeyListEl.innerHTML = `
            <div class="journey-item" style="justify-content: center; color: var(--text-muted);">
                Inicia sessão para carregar e guardar a tua jornada na base de dados.
            </div>
        `;
        return;
    }

    const itensFiltrados = minhaJornada.filter((item) => {
        if (filtroEstadoJornada === "todos") return true;
        return item.estado === filtroEstadoJornada;
    });

    if (itensFiltrados.length === 0) {
        journeyListEl.innerHTML = `
            <div class="journey-item" style="justify-content: center; color: var(--text-muted);">
                Ainda não tens animes neste estado. Clica em "+ Jornada" num anime acima para começar!
            </div>
        `;
        return;
    }

    itensFiltrados.forEach((item) => {
        const linha = document.createElement("div");
        linha.className = "journey-item";

        const infoEsq = document.createElement("div");
        const titulo = document.createElement("div");
        titulo.className = "journey-item-title";
        titulo.textContent = item.titulo;

        const subInfo = document.createElement("div");
        subInfo.className = "journey-item-meta";
        subInfo.style.marginTop = "4px";
        subInfo.innerHTML = `
            <span class="journey-badge">${traduzirEstado(item.estado)}</span>
            <span>Episódios: <strong>${item.episodiosVistos}/${item.totalEpisodios}</strong></span>
            <span class="journey-rating">★ ${item.nota}/10</span>
        `;

        infoEsq.append(titulo, subInfo);

        const controlos = document.createElement("div");
        controlos.style.display = "flex";
        controlos.style.gap = "8px";
        controlos.style.flexWrap = "wrap";

        const selectEstado = document.createElement("select");
        selectEstado.className = "anime-direct-btn";
        selectEstado.innerHTML = `
            <option value="a_assistir" ${item.estado === "a_assistir" ? "selected" : ""}>A assistir</option>
            <option value="concluido" ${item.estado === "concluido" ? "selected" : ""}>Concluído</option>
            <option value="na_lista" ${item.estado === "na_lista" ? "selected" : ""}>Na lista</option>
            <option value="pausado" ${item.estado === "pausado" ? "selected" : ""}>Pausado</option>
        `;
        selectEstado.addEventListener("change", async (e) => {
            const novoEstado = e.target.value;
            const patchBody = { estado: novoEstado };
            if (novoEstado === "concluido" && typeof item.totalEpisodios === "number") {
                patchBody.episodios_vistos = item.totalEpisodios;
            }
            await atualizarItemNaAPI(item.animeId, patchBody);
        });

        const btnEp = document.createElement("button");
        btnEp.type = "button";
        btnEp.className = "anime-direct-btn";
        btnEp.setAttribute("data-sakuga", "rebound");
        btnEp.textContent = "+1 Ep";
        btnEp.addEventListener("click", async () => {
            const limite = typeof item.totalEpisodios === "number" ? item.totalEpisodios : 9999;
            if (item.episodiosVistos < limite) {
                await atualizarItemNaAPI(item.animeId, { incrementar_ep: true });
            }
        });

        const btnNota = document.createElement("button");
        btnNota.type = "button";
        btnNota.className = "anime-direct-btn";
        btnNota.setAttribute("data-sakuga", "rebound");
        btnNota.textContent = "Nota ★";
        btnNota.addEventListener("click", async () => {
            const proximaNota = item.nota >= 10 ? 1 : item.nota + 1;
            await atualizarItemNaAPI(item.animeId, { nota_pessoal: proximaNota });
        });

        const btnRemover = document.createElement("button");
        btnRemover.type = "button";
        btnRemover.className = "anime-direct-btn";
        btnRemover.textContent = "✕";
        btnRemover.title = "Remover da jornada";
        btnRemover.addEventListener("click", async () => {
            await removerItemNaAPI(item.animeId);
        });

        controlos.append(selectEstado, btnEp, btnNota, btnRemover);
        linha.append(infoEsq, controlos);
        journeyListEl.appendChild(linha);
    });
}

/* ---------------------------------------------------------
7. EVENTOS DA INTERFACE & PESQUISA COM ANIMAÇÃO DE ~2.5s
--------------------------------------------------------- */
function atualizarLoaderBarra(percentagem) {
    const wrap = animeList.querySelector(".sakuga-meter-wrap");
    const bubble = animeList.querySelector(".sakuga-meter-bubble");
    if (!wrap || !bubble) return;

    const pct = Math.max(0, Math.min(100, Math.round(percentagem)));
    wrap.style.setProperty("--pct", `${pct}%`);
    bubble.textContent = `${pct}%`;
}

function pararAnimacaoLoader() {
    if (animacaoLoaderInterval) {
        clearInterval(animacaoLoaderInterval);
        animacaoLoaderInterval = null;
    }
}

function iniciarAnimacaoCarregamentoDuracao(duracaoMs, aoConcluir) {
    pararAnimacaoLoader();
    percentagemAtualLoader = 15;
    definirProgresso(20);

    animeList.innerHTML = `
        <div class="sakuga-loader-card">
            <div class="sakuga-meter-wrap" style="--pct: 15%;">
                <div class="sakuga-meter-bubble">15%</div>
                <div class="sakuga-meter-track">
                    <div class="sakuga-meter-fill"></div>
                    <div class="sakuga-meter-knob"></div>
                </div>
            </div>
        </div>
    `;

    const inicio = Date.now();
    animacaoLoaderInterval = setInterval(() => {
        const decorrido = Date.now() - inicio;
        const progresso = Math.min(1, decorrido / duracaoMs);
        percentagemAtualLoader = Math.min(92, 15 + progresso * 77);
        atualizarLoaderBarra(percentagemAtualLoader);
        definirProgresso(20 + progresso * 65);

        if (progresso >= 1) {
            pararAnimacaoLoader();
            if (typeof aoConcluir === "function") aoConcluir();
        }
    }, 60);
}

function executarPesquisaGlobal(valor) {
    termoPesquisa = valor.trim();
    tokenPesquisaAtual += 1;
    const tokenLocal = tokenPesquisaAtual;

    if (pesquisaTimer) {
        clearTimeout(pesquisaTimer);
        pesquisaTimer = null;
    }

    if (!termoPesquisa) {
        pararAnimacaoLoader();
        resultadosPesquisaRemota = [];
        definirProgresso(100);
        renderizarCatalogo();
        return;
    }

    pesquisaTimer = setTimeout(async () => {
        let resultadosObtidos = [];
        let animacaoTerminada = false;

        const tentarFinalizar = () => {
            if (tokenLocal !== tokenPesquisaAtual || !animacaoTerminada) return;
            resultadosPesquisaRemota = resultadosObtidos;
            atualizarLoaderBarra(100);
            definirProgresso(100);
            setTimeout(() => {
                if (tokenLocal === tokenPesquisaAtual) {
                    renderizarCatalogo();
                }
            }, 100);
        };

        iniciarAnimacaoCarregamentoDuracao(2500, () => {
            animacaoTerminada = true;
            tentarFinalizar();
        });

        try {
            const encontrados = await buscarAnimeNaBaseCompleta(termoPesquisa);
            if (tokenLocal !== tokenPesquisaAtual) return;
            resultadosObtidos = encontrados;
        } catch (erro) {
            console.error("Erro na pesquisa AniList:", erro);
        }

        tentarFinalizar();
    }, 300);
}

if (searchInput) {
    searchInput.addEventListener("input", (e) => {
        executarPesquisaGlobal(e.target.value);
    });
}

if (openSearchBtn) {
    openSearchBtn.addEventListener("click", () => {
        const secaoExplorar = document.getElementById("explorar");
        if (secaoExplorar) {
            secaoExplorar.scrollIntoView({ behavior: "smooth" });
        }
        if (searchInput) {
            setTimeout(() => searchInput.focus(), 250);
        }
    });
}

if (toggleAllCatalogBtn) {
    toggleAllCatalogBtn.addEventListener("click", (e) => {
        e.preventDefault();
        mostrarTodosCatalogo = !mostrarTodosCatalogo;
        toggleAllCatalogBtn.textContent = mostrarTodosCatalogo
            ? "Ver menos ←"
            : "Ver catálogo →";
        renderizarCatalogo();
    });
}

genreButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        genreButtons.forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        generoAtual = btn.dataset.genre || "todos";
        renderizarCatalogo();
    });
});

if (directModeToggle) {
    directModeToggle.addEventListener("change", () => {
        renderizarCatalogo();
    });
}

journeyTabs.forEach((tab) => {
    tab.addEventListener("click", async () => {
        journeyTabs.forEach((t) => t.classList.remove("is-active"));
        tab.classList.add("is-active");
        filtroEstadoJornada = tab.dataset.status || "todos";
        if (utilizadorAtual) {
            await carregarJornadaDaAPI();
        } else {
            renderizarJornada();
        }
    });
});

verificarSessaoAtual();
carregarAnimes();
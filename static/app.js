/* ECOE APS · Simulador clínico ambulatorio
 * Frontend sin dependencias. La clave API y las transcripciones nunca se guardan
 * en el navegador: solo viven en la memoria del servidor local durante la sesión.
 */
(() => {
  "use strict";

  const STATUS_LABELS = {
    logrado: "Logrado",
    parcial: "Parcial",
    no_logrado: "No logrado",
  };

  const MODE_LABELS = {
    practice: "Modo práctica",
    exam: "Modo examen",
  };

  const CLIENT_ID_KEY = "ecoe_client_id";
  const USER_API_KEY = "ecoe_user_api";

  function getClientId() {
    let cid = localStorage.getItem(CLIENT_ID_KEY);
    if (!cid) {
      cid = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : `c_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(CLIENT_ID_KEY, cid);
    }
    return cid;
  }

  function getUserApiConfig() {
    try {
      const raw = localStorage.getItem(USER_API_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.api_key && parsed.base_url && parsed.model) return parsed;
    } catch (error) {
      /* configuración local inválida */
    }
    return null;
  }

  function setUserApiConfig(cfg) {
    if (!cfg) {
      localStorage.removeItem(USER_API_KEY);
      return;
    }
    localStorage.setItem(USER_API_KEY, JSON.stringify(cfg));
  }

  const PROVIDERS = [
    {
      id: "gemini", label: "Google Gemini (gratis · recomendado si se acaba tu cuota)",
      url: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash", key: "",
      help: "1) Entra a aistudio.google.com/apikey  2) Crea una clave gratis  3) Pégala abajo y guarda.",
    },
    {
      id: "nvidia", label: "NVIDIA NIM (nivel gratuito)",
      url: "https://integrate.api.nvidia.com/v1",
      model: "mistralai/mistral-large-4-1t-a52b", key: "",
      help: "Clave gratis en build.nvidia.com/settings. Pégala abajo y guarda.",
    },
    {
      id: "groq", label: "Groq (nivel gratuito)",
      url: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile", key: "",
      help: "Clave gratis en console.groq.com.",
    },
    {
      id: "openrouter", label: "OpenRouter (modelos «:free» gratuitos)",
      url: "https://openrouter.ai/api/v1",
      model: "meta-llama/llama-3.3-70b-instruct:free", key: "",
      help: "Clave en openrouter.ai/keys. Modelos con «:free» son gratuitos con cuota diaria.",
    },
    {
      id: "openai", label: "OpenAI",
      url: "https://api.openai.com/v1", model: "gpt-4o-mini", key: "",
      help: "Clave en platform.openai.com (requiere saldo activo).",
    },
    {
      id: "lmstudio", label: "LM Studio (local, sin internet)",
      url: "http://127.0.0.1:1234/v1", model: "", key: "local",
      help: "Con LM Studio abierto en el puerto 1234. Sin clave real; la app acepta «local».",
    },
    {
      id: "ollama", label: "Ollama (local, sin internet)",
      url: "http://127.0.0.1:11434/v1", model: "", key: "ollama",
      help: "Con Ollama corriendo en el puerto 11434. Sin clave real; la app acepta «ollama».",
    },
    {
      id: "custom", label: "Otro proveedor (URL manual)",
      url: "", model: "", key: "",
      help: "Pega la URL base del proveedor. La app agrega /chat/completions automáticamente.",
    },
  ];

  function normalizeUrl(value) {
    return (value || "").trim().replace(/\/+$/, "");
  }

  function providerByUrl(url) {
    const normalized = normalizeUrl(url);
    return PROVIDERS.find((p) => p.id !== "custom" && normalizeUrl(p.url) === normalized) || null;
  }

  function fillProviderSelect() {
    const select = el["config-provider"];
    if (!select) return;
    select.textContent = "";
    PROVIDERS.forEach((preset) => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      select.appendChild(option);
    });
  }

  function selectProvider(id, { overwriteModel = false } = {}) {
    const preset = PROVIDERS.find((p) => p.id === id) || PROVIDERS[PROVIDERS.length - 1];
    el["config-provider"].value = preset.id;
    el["config-provider-help"].textContent = preset.help;
    if (preset.id !== "custom") {
      el["config-base-url"].value = preset.url;
      if (overwriteModel) {
        el["config-model"].value = preset.model || "";
        el["config-api-key"].value = preset.key || "";
      } else if (preset.key) {
        el["config-api-key"].value = preset.key;
      }
    } else if (overwriteModel) {
      el["config-model"].value = "";
      el["config-api-key"].value = "";
    }
    fillModelOptions([]);
  }


  const state = {
    status: null,
    cases: [],
    filters: { query: "", topic: "" },
    pendingCase: null,
    session: null,
    evaluation: null,
    lastCase: null,
    voiceEnabled: false,
    audio: null,
    audioUrl: null,
    sending: false,
    timerId: null,
    timerExpired: false,
    recognition: null,
    recording: false,
    wantRecording: false,
    dictationBase: "",
    speechFinal: "",
    speechInterim: "",
  };

  const el = {};

  function cacheElements() {
    const ids = [
      "api-indicator", "api-indicator-text", "api-detail", "open-config", "brand-home",
      "random-case", "metric-cases", "metric-variants", "home-alert",
      "case-search", "topic-filter", "clear-filters", "cases-grid", "case-count-label",
      "history-content", "refresh-history",
      "view-home", "view-station", "view-finish", "view-results",
      "leave-station", "station-topic", "station-title", "station-mode",
      "timer-card", "timer-label", "timer-value", "timer-note",
      "briefing-context", "briefing-instructions", "briefing-tasks", "patient-details",
      "voice-toggle", "voice-status", "speech-notice", "chat-log",
      "station-status", "station-error", "message-form", "message-input",
      "mic-button", "mic-help", "send-message", "finish-station",
      "finish-back-home", "finish-case", "evaluation-error", "evaluation-form",
      "diagnosis-input", "management-input", "evaluate-button",
      "results-case", "results-content", "repeat-case", "results-home",
      "config-dialog", "close-config", "config-shared-banner", "config-shared-text", "use-shared-api",
      "config-form", "config-provider",
      "config-provider-help", "config-base-url",
      "config-model", "config-model-options", "list-models", "config-api-key",
      "config-error", "config-result", "test-config", "cancel-config", "save-config",
      "start-dialog", "close-start", "start-form", "start-title", "start-summary",
      "variant-select", "start-duration", "start-error", "cancel-start", "start-session",
    ];
    ids.forEach((id) => {
      el[id] = document.getElementById(id);
    });
  }

  /* ------------------------------------------------------------------ utils */

  function create(tag, options = {}) {
    const node = document.createElement(tag);
    if (options.className) node.className = options.className;
    if (options.text !== undefined) node.textContent = options.text;
    if (options.attrs) {
      Object.entries(options.attrs).forEach(([name, value]) => node.setAttribute(name, value));
    }
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function list(items) {
    const ul = create("ul");
    items.forEach((text) => ul.appendChild(create("li", { text })));
    return ul;
  }

  function ageLabel(age) {
    if (!age) return "Menor de 1 año";
    return age === 1 ? "1 año" : `${age} años`;
  }

  function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.round(totalSeconds));
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("es-CL", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
  }

  async function api(path, options = {}) {
    const headers = {
      "Content-Type": "application/json",
      "X-Client-Id": getClientId(),
      ...(options.headers || {}),
    };
    const userCfg = getUserApiConfig();
    if (userCfg) {
      headers["X-User-Api-Key"] = userCfg.api_key;
      headers["X-User-Base-Url"] = userCfg.base_url;
      headers["X-User-Model"] = userCfg.model;
    }
    const response = await fetch(path, {
      ...options,
      headers,
    });
    if (response.status === 204) return null;
    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (error) {
        payload = null;
      }
    }
    if (!response.ok) {
      throw new Error(errorMessage(payload, response.status, text));
    }
    return payload;
  }

  function errorMessage(payload, status, rawText) {
    if (payload && typeof payload.detail === "string") return payload.detail;
    if (payload && Array.isArray(payload.detail) && payload.detail.length) {
      return payload.detail.map((item) => item.msg || "Dato inválido").join(". ");
    }
    const snippet = rawText ? rawText.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) : "";
    if (snippet) return `La solicitud falló (HTTP ${status}): ${snippet}`;
    return `La solicitud falló (HTTP ${status}). Verifica que el servidor local siga abierto y recarga la página.`;
  }

  function showAlert(node, message) {
    node.textContent = message;
    node.hidden = !message;
  }

  function setStatus(node, message) {
    if (node) node.textContent = message || "";
  }

  /* ------------------------------------------------------------------ views */

  function showView(name) {
    ["home", "station", "finish", "results"].forEach((view) => {
      const section = el[`view-${view}`];
      if (section) section.hidden = view !== name;
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goHome() {
    stopTimer();
    stopAudio();
    stopDictation();
    state.session = null;
    state.evaluation = null;
    state.timerExpired = false;
    state.filters = { query: "", topic: "" };
    el["case-search"].value = "";
    el["topic-filter"].value = "";
    if (state.cases.length) renderCases();
    showView("home");
    loadHistory();
  }

  /* ----------------------------------------------------------------- status */

  function renderStatus(status) {
    state.status = status;
    const ready = Boolean(status.api_configured);
    const usingUser = Boolean(status.using_user_api);
    const remaining = status.shared_remaining_today ?? 0;
    const limit = status.daily_shared_limit ?? 5;

    el["api-indicator"].classList.toggle("is-ready", ready);
    el["api-indicator"].classList.toggle("is-error", !ready);

    if (!ready) {
      el["api-indicator-text"].textContent = "API sin configurar";
      el["api-detail"].textContent = "Configura una clave API (por ejemplo Google Gemini o NVIDIA gratuita) para conversar con el paciente.";
    } else if (usingUser) {
      el["api-indicator-text"].textContent = "Tu API propia";
      el["api-detail"].textContent = `Usando tu clave personal (${status.model}). Sin límite diario compartido.`;
    } else {
      el["api-indicator-text"].textContent = `API compartida (${remaining}/${limit} hoy)`;
      el["api-detail"].textContent = remaining > 0
        ? `API compartida activa (${status.model}). Te quedan ${remaining} de ${limit} casos hoy. Si se agotan, puedes ingresar tu propia clave.`
        : `Usaste tus ${limit} casos diarios de la API compartida. Pulsa «Configurar API» para ingresar tu propia clave gratuita.`;
    }

    el["metric-cases"].textContent = String(status.case_count);
    el["metric-variants"].textContent = String(status.variant_count);
    el["random-case"].disabled = !ready;

    if (!status.tts_available) {
      el["voice-toggle"].disabled = true;
      el["voice-toggle"].textContent = "Voz del paciente: no disponible";
    }
  }

  async function loadStatus() {
    try {
      const status = await api("/api/status");
      renderStatus(status);
      return status;
    } catch (error) {
      el["api-indicator"].classList.add("is-error");
      el["api-indicator-text"].textContent = "Servidor no disponible";
      el["api-detail"].textContent = error.message;
      return null;
    }
  }

  /* ------------------------------------------------------------------ cases */

  function renderTopics() {
    const topics = [...new Set(state.cases.map((item) => item.topic))].sort((a, b) => a.localeCompare(b, "es"));
    const select = el["topic-filter"];
    const current = state.filters.topic;
    clear(select);
    select.appendChild(create("option", { text: "Todos los temas", attrs: { value: "" } }));
    topics.forEach((topic) => {
      select.appendChild(create("option", { text: topic, attrs: { value: topic } }));
    });
    select.value = topics.includes(current) ? current : "";
    state.filters.topic = select.value;
  }

  function filteredCases() {
    const query = state.filters.query.trim().toLowerCase();
    return state.cases.filter((item) => {
      if (state.filters.topic && item.topic !== state.filters.topic) return false;
      if (!query) return true;
      const haystack = [
        item.title, item.topic, item.subtopic, item.setting, item.summary,
        item.difficulty, ...(item.tags || []),
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderCases() {
    const grid = el["cases-grid"];
    clear(grid);
    grid.removeAttribute("aria-busy");
    const cases = filteredCases();

    el["case-count-label"].textContent = cases.length === 1
      ? "1 caso coincide con el filtro"
      : `${cases.length} casos coinciden con el filtro`;

    if (!cases.length) {
      grid.appendChild(create("p", {
        className: "empty-state",
        text: "No hay casos que coincidan con los filtros seleccionados.",
      }));
      return;
    }

    cases.forEach((item) => grid.appendChild(caseCard(item)));
  }

  function caseCard(item) {
    const card = create("article", { className: "card case-card" });

    const badges = create("div", { className: "badge-row" });
    badges.appendChild(create("span", { className: "badge badge-topic", text: item.topic }));
    badges.appendChild(create("span", { className: "badge", text: item.difficulty }));
    badges.appendChild(create("span", {
      className: "badge",
      text: `${item.duration_minutes} min`,
    }));
    card.appendChild(badges);

    card.appendChild(create("h3", { text: item.title }));
    card.appendChild(create("p", { className: "case-summary", text: item.summary }));

    const meta = create("dl", { className: "case-meta" });
    appendPair(meta, "Subtema", item.subtopic);
    appendPair(meta, "Entorno", item.setting);
    appendPair(meta, "Variantes", `${item.variants.length} presentaciones`);
    appendPair(meta, "Modalidad", "Entrevista + cierre clínico");
    card.appendChild(meta);

    if (item.tags && item.tags.length) {
      const tags = create("ul", { className: "tag-list" });
      item.tags.forEach((tag) => tags.appendChild(create("li", { text: tag })));
      card.appendChild(tags);
    }

    const button = create("button", {
      className: "button button-primary",
      text: "Preparar estación",
      attrs: { type: "button" },
    });
    button.addEventListener("click", () => openStartDialog(item));
    card.appendChild(button);

    return card;
  }

  function appendPair(dl, term, description) {
    dl.appendChild(create("dt", { text: term }));
    dl.appendChild(create("dd", { text: description }));
  }

  async function loadCases() {
    try {
      state.cases = await api("/api/cases");
      renderTopics();
      renderCases();
      if (state.status) {
        el["random-case"].disabled = !(state.cases.length && state.status.api_configured);
      }
    } catch (error) {
      const grid = el["cases-grid"];
      clear(grid);
      grid.removeAttribute("aria-busy");
      grid.appendChild(create("p", { className: "empty-state", text: error.message }));
      showAlert(el["home-alert"], "No fue posible cargar el banco de casos.");
    }
  }

  /* ---------------------------------------------------------------- history */

  async function loadHistory() {
    const container = el["history-content"];
    try {
      const sessions = await api("/api/sessions");
      clear(container);
      if (!sessions.length) {
        container.appendChild(create("p", {
          className: "empty-state",
          text: "Todavía no has realizado estaciones en este equipo.",
        }));
        return;
      }
      sessions.forEach((session) => container.appendChild(historyItem(session)));
    } catch (error) {
      clear(container);
      container.appendChild(create("p", { className: "empty-state", text: error.message }));
    }
  }

  function historyItem(session) {
    const item = create("article", { className: "history-item" });
    const body = create("div");
    body.appendChild(create("h3", { text: session.title }));
    const details = [
      MODE_LABELS[session.mode] || session.mode,
      session.topic,
      formatDate(session.started_at),
      session.ended_at ? "Finalizada" : "Sin cerrar",
    ].filter(Boolean);
    body.appendChild(create("p", { text: details.join(" · ") }));
    item.appendChild(body);

    const score = create("p", {
      className: "history-score",
      text: session.score_percentage === null || session.score_percentage === undefined
        ? "Sin evaluación"
        : `${session.score_percentage}%`,
    });
    item.appendChild(score);

    if (session.ended_at && session.score_percentage !== null && session.score_percentage !== undefined) {
      const viewButton = create("button", {
        className: "button button-secondary button-compact",
        text: "Ver evaluación",
        attrs: { type: "button" },
      });
      viewButton.addEventListener("click", () => openHistorySession(session.id));
      item.appendChild(viewButton);
    }
    return item;
  }

  async function openHistorySession(sessionId) {
    showAlert(el["home-alert"], "");
    try {
      const data = await api(`/api/sessions/${sessionId}`);
      if (!data.feedback) {
        showAlert(el["home-alert"], "Esta estación no tiene una evaluación guardada.");
        return;
      }
      state.session = {
        id: data.id,
        case: data.case,
        variantId: data.variant_id,
        mode: data.mode,
        startedAt: new Date(data.started_at),
      };
      state.lastCase = state.cases.find((item) => item.id === data.case.id) || null;
      state.evaluation = data.feedback;
      renderResults(data.feedback);
      showView("results");
    } catch (error) {
      showAlert(el["home-alert"], error.message);
    }
  }

  /* ----------------------------------------------------------- config dialog */

  function openConfig() {
    showAlert(el["config-error"], "");
    setConfigResult("", "");
    fillProviderSelect();

    const userCfg = getUserApiConfig();
    const banner = el["config-shared-banner"];
    const useSharedBtn = el["use-shared-api"];
    if (state.status && state.status.shared_api_configured) {
      const remaining = state.status.shared_remaining_today ?? 0;
      const limit = state.status.daily_shared_limit ?? 5;
      banner.hidden = false;
      if (userCfg) {
        el["config-shared-text"].textContent = `Actualmente usas tu propia API (${userCfg.model}). También hay una API compartida (${remaining}/${limit} casos hoy).`;
        useSharedBtn.hidden = false;
      } else {
        el["config-shared-text"].textContent = `Estás usando la API compartida de NVIDIA (${remaining} de ${limit} casos disponibles hoy). Si se te acaba la cuota, pega tu propia clave aquí abajo.`;
        useSharedBtn.hidden = true;
      }
    } else {
      banner.hidden = true;
      useSharedBtn.hidden = true;
    }

    if (userCfg) {
      const preset = providerByUrl(userCfg.base_url);
      selectProvider(preset ? preset.id : "custom", { overwriteModel: false });
      el["config-base-url"].value = userCfg.base_url;
      el["config-model"].value = userCfg.model;
      el["config-api-key"].value = userCfg.api_key;
    } else {
      selectProvider("gemini", { overwriteModel: true });
      el["config-api-key"].value = "";
    }
    fillModelOptions([]);
    setConfigResult("", "");
    el["config-dialog"].showModal();
    el["config-api-key"].focus();
  }

  function setConfigResult(message, kind) {
    const node = el["config-result"];
    node.textContent = message || "";
    node.classList.toggle("is-ok", kind === "ok");
    node.classList.toggle("is-error", kind === "error");
  }

  function configPayload() {
    return {
      api_key: el["config-api-key"].value.trim(),
      base_url: el["config-base-url"].value.trim(),
      model: el["config-model"].value.trim(),
    };
  }

  async function testConfig() {
    showAlert(el["config-error"], "");
    setConfigResult("", "");
    const payload = configPayload();
    if (!payload.base_url || !payload.model || !payload.api_key) {
      setConfigResult("Completa la URL, el modelo y la clave antes de probar.", "error");
      return;
    }
    const button = el["test-config"];
    button.disabled = true;
    button.textContent = "Probando…";
    setConfigResult("Consultando al proveedor…", "");
    try {
      const result = await api("/api/config/test", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (result.ok) {
        setConfigResult(`Conexión correcta (${result.latency_ms} ms). ${result.message}`, "ok");
      } else {
        const status = result.status ? `HTTP ${result.status} · ` : "";
        setConfigResult(`Falló la conexión: ${status}${result.message}`, "error");
      }
    } catch (error) {
      setConfigResult(`Falló la conexión: ${error.message}`, "error");
    } finally {
      button.disabled = false;
      button.textContent = "Probar conexión";
    }
  }

  async function listModels() {
    showAlert(el["config-error"], "");
    setConfigResult("", "");
    const payload = configPayload();
    if (!payload.base_url || !payload.api_key) {
      setConfigResult("Completa la URL y la clave antes de consultar modelos.", "error");
      return;
    }
    const button = el["list-models"];
    button.disabled = true;
    button.textContent = "Consultando…";
    setConfigResult("Pidiendo la lista de modelos al proveedor…", "");
    try {
      const result = await api("/api/config/models", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!result.ok) {
        const status = result.status ? `HTTP ${result.status} · ` : "";
        setConfigResult(`No se pudo obtener la lista: ${status}${result.message}`, "error");
        return;
      }
      fillModelOptions(result.models);
      const hint = result.models.length > 1
        ? "Elige uno en la lista desplegable del campo Modelo."
        : "Se copió al campo Modelo.";
      if (result.models.length === 1) {
        el["config-model"].value = result.models[0];
      }
      setConfigResult(`${result.message} ${hint}`, "ok");
    } catch (error) {
      setConfigResult(`No se pudo obtener la lista: ${error.message}`, "error");
    } finally {
      button.disabled = false;
      button.textContent = "Ver modelos";
    }
  }

  function fillModelOptions(models) {
    const list = el["config-model-options"];
    list.textContent = "";
    (models || []).forEach((name) => {
      const option = document.createElement("option");
      option.value = name;
      list.appendChild(option);
    });
  }

  async function saveConfig(event) {
    event.preventDefault();
    showAlert(el["config-error"], "");
    const payload = configPayload();
    if (!payload.base_url || !payload.model || !payload.api_key) {
      showAlert(el["config-error"], "Completa la URL, el modelo y la clave API.");
      return;
    }
    const button = el["save-config"];
    button.disabled = true;
    button.textContent = "Guardando…";
    try {
      setUserApiConfig(payload);
      const status = await loadStatus();
      if (status) renderStatus(status);
      el["config-api-key"].value = "";
      el["config-dialog"].close();
      if (state.session) updateStationAvailability();
    } catch (error) {
      showAlert(el["config-error"], error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Guardar configuración";
    }
  }

  async function revertToSharedApi() {
    setUserApiConfig(null);
    const status = await loadStatus();
    if (status) renderStatus(status);
    el["config-dialog"].close();
    if (state.session) updateStationAvailability();
  }

  /* ------------------------------------------------------------ start dialog */

  function openStartDialog(caseItem) {
    if (!state.status || !state.status.api_configured) {
      showAlert(el["home-alert"], "Configura la API antes de iniciar una estación.");
      openConfig();
      return;
    }
    state.pendingCase = caseItem;
    showAlert(el["start-error"], "");
    el["start-title"].textContent = caseItem.title;
    el["start-summary"].textContent = caseItem.summary;

    const select = el["variant-select"];
    clear(select);
    select.appendChild(create("option", {
      text: "Variante aleatoria (recomendado)",
      attrs: { value: "" },
    }));
    caseItem.variants.forEach((variant) => {
      select.appendChild(create("option", { text: variant.label, attrs: { value: variant.id } }));
    });

    el["start-duration"].textContent = `${caseItem.duration_minutes} minutos`;
    document.querySelector('input[name="mode"][value="practice"]').checked = true;
    el["start-dialog"].showModal();
  }

  async function startSession(event) {
    event.preventDefault();
    if (!state.pendingCase) return;
    showAlert(el["start-error"], "");
    const button = el["start-session"];
    button.disabled = true;
    button.textContent = "Iniciando…";
    const variantId = el["variant-select"].value || null;
    const mode = document.querySelector('input[name="mode"]:checked').value;

    try {
      const payload = await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          case_id: state.pendingCase.id,
          variant_id: variantId,
          mode,
        }),
      });
      state.lastCase = state.pendingCase;
      beginStation(payload);
      el["start-dialog"].close();
      loadStatus();
    } catch (error) {
      showAlert(el["start-error"], error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Iniciar estación";
    }
  }

  /* ---------------------------------------------------------------- station */

  function beginStation(payload) {
    state.session = {
      id: payload.id,
      case: payload.case,
      variantId: payload.variant_id,
      mode: payload.mode,
      startedAt: new Date(payload.started_at),
      pausedMs: 0,
      pauseStartedAt: null,
      opening: payload.opening,
    };
    state.evaluation = null;
    state.timerExpired = false;
    state.voiceEnabled = false;

    el["station-topic"].textContent = payload.case.topic;
    el["station-title"].textContent = payload.case.title;
    el["station-mode"].textContent = MODE_LABELS[payload.mode] || payload.mode;

    el["briefing-context"].textContent = payload.case.public.context;
    el["briefing-instructions"].textContent = payload.case.public.candidate_instructions;
    const tasks = el["briefing-tasks"];
    clear(tasks);
    (payload.case.public.tasks || []).forEach((task) => tasks.appendChild(create("li", { text: task })));

    renderPatient(payload.case.patient);

    clear(el["chat-log"]);
    el["message-input"].value = "";
    el["diagnosis-input"].value = "";
    el["management-input"].value = "";
    showAlert(el["station-error"], "");
    setStatus(el["station-status"], "");
    el["timer-note"].textContent = "";

    el["voice-toggle"].setAttribute("aria-pressed", "false");
    el["voice-toggle"].textContent = "Voz del paciente: desactivada";
    setStatus(el["voice-status"], "La voz está desactivada.");

    el["message-input"].disabled = false;
    el["send-message"].disabled = false;
    el["finish-station"].disabled = false;
    el["mic-button"].disabled = false;

    addChatMessage("patient", payload.case.patient.interviewee, payload.opening.text);
    showView("station");
    startTimer();
    updateStationAvailability();
    el["message-input"].focus();
  }

  function renderPatient(patient) {
    const details = el["patient-details"];
    clear(details);
    appendPair(details, "Nombre", patient.name);
    appendPair(details, "Edad", ageLabel(patient.age));
    appendPair(details, "Género", patient.gender);
    appendPair(details, "Ocupación", patient.occupation);
    appendPair(details, "Entrevistado/a", patient.interviewee);
  }

  function addChatMessage(role, speaker, text) {
    const classes = ["chat-message"];
    if (role === "student") classes.push("is-candidate");
    if (role === "examiner") classes.push("is-examiner");
    const message = create("div", { className: classes.join(" ") });
    message.appendChild(create("p", { className: "chat-speaker", text: speaker }));
    message.appendChild(create("p", { text }));
    el["chat-log"].appendChild(message);
    el["chat-log"].scrollTop = el["chat-log"].scrollHeight;
    return message;
  }

  function addReplyMessages(patientSpeaker, replyText) {
    const examinerLines = [];
    const patientLines = [];
    String(replyText || "").split(/\r?\n/).forEach((line) => {
      const match = line.match(/^\s*\[examinador\]\s*:\s*(.*)$/i);
      if (match) {
        if (match[1].trim()) examinerLines.push(match[1].trim());
      } else if (line.trim()) {
        patientLines.push(line.trim());
      }
    });
    if (examinerLines.length) {
      addChatMessage("examiner", "Examinador (hallazgo)", examinerLines.join("\n"));
    }
    const patientSpeech = patientLines.join("\n");
    if (patientSpeech) {
      addChatMessage("patient", patientSpeaker, patientSpeech);
    } else if (!examinerLines.length && replyText) {
      addChatMessage("patient", patientSpeaker, replyText);
    }
    return patientSpeech;
  }

  function updateStationAvailability() {
    const ready = Boolean(state.status && state.status.api_configured);
    const blocked = state.timerExpired && state.session && state.session.mode === "exam";
    el["send-message"].disabled = !ready || blocked || state.sending;
    el["message-input"].disabled = !ready || blocked;
    el["mic-button"].disabled = !ready || blocked || !state.recognition;
    if (!ready) {
      setStatus(el["station-status"], "Configura la API para conversar con el paciente.");
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!state.session || state.sending) return;
    const text = el["message-input"].value.trim();
    if (!text) return;
    if (state.timerExpired && state.session.mode === "exam") {
      showAlert(el["station-error"], "El tiempo de la estación ha finalizado.");
      return;
    }

    showAlert(el["station-error"], "");
    state.sending = true;
    state.session.pauseStartedAt = Date.now();
    updateTimer();
    el["send-message"].disabled = true;
    el["message-input"].value = "";
    addChatMessage("student", "Tu intervención", text);
    setStatus(el["station-status"], "El paciente está respondiendo…");

    try {
      const payload = await api(`/api/sessions/${state.session.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      const patientSpeech = addReplyMessages(state.session.case.patient.interviewee, payload.reply);
      updateTimerFromServer(payload.elapsed_seconds);
      if (state.voiceEnabled && patientSpeech) speak(patientSpeech);
    } catch (error) {
      showAlert(el["station-error"], error.message);
      addChatMessage("patient", "Sistema", "No fue posible obtener la respuesta del paciente. Revisa la configuración de la API e inténtalo nuevamente.");
    } finally {
      if (state.session && state.session.pauseStartedAt) {
        state.session.pausedMs += Date.now() - state.session.pauseStartedAt;
        state.session.pauseStartedAt = null;
      }
      state.sending = false;
      setStatus(el["station-status"], "");
      updateTimer();
      updateStationAvailability();
      if (!el["message-input"].disabled) el["message-input"].focus();
    }
  }

  /* ------------------------------------------------------------------ timer */

  function startTimer() {
    stopTimer();
    updateTimer();
    state.timerId = window.setInterval(updateTimer, 1000);
  }

  function stopTimer() {
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function elapsedSeconds() {
    if (!state.session) return 0;
    const now = state.session.pauseStartedAt || Date.now();
    const diff = (now - state.session.startedAt.getTime() - (state.session.pausedMs || 0)) / 1000;
    return Math.max(0, Math.floor(diff));
  }

  function updateTimerFromServer(seconds) {
    if (!state.session || typeof seconds !== "number") return;
    const expected = elapsedSeconds();
    if (seconds > expected + 2) {
      const now = state.session.pauseStartedAt || Date.now();
      state.session.startedAt = new Date(now - (seconds * 1000) - (state.session.pausedMs || 0));
    }
    updateTimer();
  }

  function updateTimer() {
    if (!state.session) return;
    const total = state.session.case.duration_minutes * 60;
    const elapsed = elapsedSeconds();
    const remaining = total - elapsed;
    const card = el["timer-card"];
    const paused = Boolean(state.session.pauseStartedAt);

    card.classList.toggle("is-paused", paused);
    card.classList.toggle("is-overtime", remaining < 0);
    card.classList.toggle("is-expired", remaining <= 0);

    if (remaining >= 0) {
      el["timer-label"].textContent = paused ? "En pausa (IA)" : "Tiempo restante";
      el["timer-value"].textContent = formatClock(remaining);
    } else {
      el["timer-label"].textContent = paused ? "En pausa (IA)" : "Tiempo excedido";
      el["timer-value"].textContent = `-${formatClock(Math.abs(remaining))}`;
    }

    if (remaining <= 0 && !state.timerExpired) handleTimeUp();
  }

  function handleTimeUp() {
    if (!state.session) return;
    state.timerExpired = true;
    if (state.session.mode === "exam") {
      el["message-input"].disabled = true;
      el["send-message"].disabled = true;
      el["mic-button"].disabled = true;
      stopDictation();
      setStatus(el["station-status"], "Tiempo finalizado. Puedes terminar la estación y obtener la evaluación.");
      el["timer-note"].textContent = "Se agotó el tiempo de la estación en modo examen. El chat está bloqueado, pero aún puedes cerrar y evaluar el caso.";
    } else {
      el["timer-note"].textContent = "Se agotó el tiempo sugerido. En modo práctica puedes continuar la entrevista; el tiempo excedido seguirá visible.";
    }
  }

  /* -------------------------------------------------------------------- tts */

  function toggleVoice() {
    if (!state.status || !state.status.tts_available) return;
    state.voiceEnabled = !state.voiceEnabled;
    el["voice-toggle"].setAttribute("aria-pressed", String(state.voiceEnabled));
    el["voice-toggle"].textContent = state.voiceEnabled
      ? "Voz del paciente: activada"
      : "Voz del paciente: desactivada";
    setStatus(el["voice-status"], state.voiceEnabled
      ? "La voz del paciente está activada. Se reproducirá después de cada respuesta."
      : "La voz está desactivada.");
    if (!state.voiceEnabled) stopAudio();
  }

  async function speak(text) {
    if (!state.voiceEnabled || !state.session || !text) return;
    const payload = text.length > 1400 ? `${text.slice(0, 1400)}…` : text;
    setStatus(el["voice-status"], "Generando voz del paciente…");
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: payload,
          voice: state.session.case.patient.voice || "es-CL-CatalinaNeural",
        }),
      });
      if (!response.ok) {
        let detail = `No se pudo generar la voz (HTTP ${response.status}).`;
        try {
          const body = await response.json();
          if (body && typeof body.detail === "string") detail = body.detail;
        } catch (error) {
          /* respuesta sin JSON */
        }
        throw new Error(detail);
      }
      const blob = await response.blob();
      stopAudio();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      state.audio = audio;
      state.audioUrl = url;
      audio.addEventListener("ended", () => {
        URL.revokeObjectURL(url);
        if (state.audio === audio) {
          state.audio = null;
          state.audioUrl = null;
        }
        setStatus(el["voice-status"], "La voz del paciente está activada.");
      });
      await audio.play();
      setStatus(el["voice-status"], "Reproduciendo la voz del paciente…");
    } catch (error) {
      setStatus(el["voice-status"], `Voz del paciente: ${error.message}`);
    }
  }

  function stopAudio() {
    if (state.audio) {
      state.audio.pause();
      state.audio = null;
    }
    if (state.audioUrl) {
      URL.revokeObjectURL(state.audioUrl);
      state.audioUrl = null;
    }
  }

  /* -------------------------------------------------------------------- mic */

  function setupSpeechRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      el["mic-button"].hidden = true;
      el["mic-help"].textContent = "El reconocimiento de voz no está disponible en este navegador; escribe tu intervención.";
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "es-CL";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.addEventListener("start", () => {
      if (!state.wantRecording) {
        try {
          recognition.stop();
        } catch (error) {
          /* ya detenido */
        }
      }
    });

    recognition.addEventListener("result", (event) => {
      if (!state.wantRecording && !state.recording) return;
      let finalText = "";
      let interimText = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0].transcript;
        if (result.isFinal) finalText += transcript;
        else interimText += transcript;
      }
      if (finalText) state.speechFinal += finalText;
      state.speechInterim = interimText;
      const combined = `${state.dictationBase} ${state.speechFinal} ${state.speechInterim}`
        .replace(/\s+/g, " ")
        .trim();
      el["message-input"].value = combined;
    });

    recognition.addEventListener("error", (event) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      const messages = {
        "not-allowed": "El navegador bloqueó el micrófono. Revisa los permisos del sitio.",
        "service-not-allowed": "El servicio de dictado no está disponible en este navegador.",
        "audio-capture": "No se detectó un micrófono disponible.",
        network: "El dictado requiere conexión con el servicio de voz del navegador.",
      };
      showSpeechNotice(messages[event.error] || `Dictado no disponible: ${event.error}.`);
      stopDictation();
    });

    recognition.addEventListener("end", () => {
      state.recording = false;
      state.wantRecording = false;
      el["mic-button"].classList.remove("is-recording");
      el["mic-button"].setAttribute("aria-pressed", "false");
      el["mic-button"].textContent = "Mantener para hablar";
    });

    state.recognition = recognition;
  }

  function showSpeechNotice(message) {
    const notice = el["speech-notice"];
    notice.textContent = message;
    notice.hidden = !message;
  }

  function startDictation() {
    if (!state.recognition || state.wantRecording || state.recording || !state.session) return;
    if (state.timerExpired && state.session.mode === "exam") return;
    showSpeechNotice("");
    state.dictationBase = el["message-input"].value.trim();
    state.speechFinal = "";
    state.speechInterim = "";
    state.wantRecording = true;
    try {
      state.recognition.start();
      state.recording = true;
      el["mic-button"].classList.add("is-recording");
      el["mic-button"].setAttribute("aria-pressed", "true");
      el["mic-button"].textContent = "Escuchando… suelta para detener";
    } catch (error) {
      state.wantRecording = false;
      state.recording = false;
      showSpeechNotice("No fue posible iniciar el dictado. Inténtalo otra vez.");
    }
  }

  function stopDictation() {
    if (!state.recognition) return;
    state.wantRecording = false;
    state.recording = false;
    try {
      state.recognition.stop();
    } catch (error) {
      /* el reconocimiento ya estaba detenido */
    }
    el["mic-button"].classList.remove("is-recording");
    el["mic-button"].setAttribute("aria-pressed", "false");
    el["mic-button"].textContent = "Mantener para hablar";
  }

  /* ----------------------------------------------------------------- finish */

  function openFinish() {
    if (!state.session) return;
    stopTimer();
    stopAudio();
    stopDictation();
    showAlert(el["evaluation-error"], "");
    el["finish-case"].textContent = `${state.session.case.title} · ${state.session.case.patient.name}`;
    showView("finish");
    el["diagnosis-input"].focus();
    el["timer-card"].classList.remove("is-overtime", "is-expired");
  }

  async function submitEvaluation(event) {
    event.preventDefault();
    if (!state.session) return;
    const diagnosis = el["diagnosis-input"].value.trim();
    const management = el["management-input"].value.trim();
    if (!diagnosis || !management) {
      showAlert(el["evaluation-error"], "Completa el diagnóstico y el plan de manejo antes de evaluar.");
      return;
    }
    showAlert(el["evaluation-error"], "");
    const button = el["evaluate-button"];
    button.disabled = true;
    button.textContent = "Evaluando…";
    try {
      const feedback = await api(`/api/sessions/${state.session.id}/finish`, {
        method: "POST",
        body: JSON.stringify({ diagnosis, management }),
      });
      state.evaluation = feedback;
      renderResults(feedback);
      showView("results");
      loadHistory();
    } catch (error) {
      showAlert(el["evaluation-error"], error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Obtener evaluación";
    }
  }

  /* ---------------------------------------------------------------- results */

  function renderResults(feedback) {
    const container = el["results-content"];
    clear(container);
    if (state.session) {
      el["results-case"].textContent = `${state.session.case.title} · ${state.session.case.patient.name} · ${MODE_LABELS[state.session.mode] || ""}`;
    }

    container.appendChild(scoreSection(feedback));
    container.appendChild(feedbackPanels(feedback));
    container.appendChild(checklistSection(feedback));
    container.appendChild(clinicalReview(feedback));
    container.appendChild(modelAnswer(feedback));
    container.appendChild(sourcesSection(feedback));

    const disclaimer = create("p", {
      className: "result-disclaimer",
      text: feedback.disclaimer || "Puntuación orientativa; no equivale a una evaluación ECOE oficial.",
    });
    container.appendChild(disclaimer);
  }

  function scoreSection(feedback) {
    const score = feedback.score || {};
    const section = create("section", { className: "card result-section result-score" });
    const circle = create("div", { className: "score-circle" });
    circle.appendChild(create("strong", { text: `${score.percentage ?? 0}%` }));
    circle.appendChild(create("span", { text: "Puntaje orientativo" }));
    section.appendChild(circle);

    const copy = create("div", { className: "score-copy" });
    copy.appendChild(create("h2", { text: "Retroalimentación general" }));
    copy.appendChild(create("p", {
      className: "score-points",
      text: `${score.obtained ?? 0} de ${score.maximum ?? 0} puntos disponibles`,
    }));
    copy.appendChild(create("p", { text: feedback.overall_feedback || "" }));
    copy.appendChild(create("p", {
      className: "orientative-note",
      text: "Este resultado es educativo y orientativo: no reemplaza la evaluación de un docente ni una nota ECOE oficial.",
    }));
    section.appendChild(copy);
    return section;
  }

  function feedbackPanels(feedback) {
    const section = create("section", { className: "card result-section" });
    section.appendChild(create("h2", { text: "Fortalezas y oportunidades de mejora" }));
    const columns = create("div", { className: "feedback-columns" });

    columns.appendChild(panel("Fortalezas", feedback.strengths, "Aún no se registran fortalezas explícitas."));
    columns.appendChild(panel("Mejoras prioritarias", feedback.improvements, "Sin mejoras adicionales registradas."));

    const critical = panel("Omisiones críticas", feedback.critical_omissions, "No se detectaron omisiones críticas.");
    if (feedback.critical_omissions && feedback.critical_omissions.length) {
      critical.classList.add("is-critical");
    }
    columns.appendChild(critical);

    section.appendChild(columns);
    return section;
  }

  function panel(title, items, emptyText) {
    const box = create("div", { className: "feedback-panel" });
    box.appendChild(create("h2", { text: title }));
    if (items && items.length) {
      box.appendChild(list(items));
    } else {
      box.appendChild(create("p", { className: "muted", text: emptyText }));
    }
    return box;
  }

  function checklistSection(feedback) {
    const section = create("section", { className: "card result-section" });
    section.appendChild(create("h2", { text: "Lista de verificación clínica" }));

    const items = feedback.checklist || [];
    const groups = new Map();
    items.forEach((item) => {
      if (!groups.has(item.domain)) groups.set(item.domain, []);
      groups.get(item.domain).push(item);
    });

    groups.forEach((groupItems, domain) => {
      const group = create("div", { className: "checklist-group" });
      group.appendChild(create("h3", { text: domain }));
      const container = create("div", { className: "checklist-items" });
      groupItems.forEach((item) => container.appendChild(checklistItem(item)));
      group.appendChild(container);
      section.appendChild(group);
    });

    return section;
  }

  function checklistItem(item) {
    const article = create("article", { className: "checklist-item" });
    const header = create("div", { className: "checklist-item-header" });
    header.appendChild(create("h4", { text: item.item }));

    const badges = create("div", { className: "checklist-badges" });
    badges.appendChild(create("span", {
      className: `badge badge-${item.status}`,
      text: STATUS_LABELS[item.status] || item.status,
    }));
    if (item.critical) {
      badges.appendChild(create("span", { className: "badge badge-critical", text: "Crítico" }));
    }
    badges.appendChild(create("span", { className: "badge", text: `${item.points} pts` }));
    header.appendChild(badges);
    article.appendChild(header);

    const evidence = create("p");
    evidence.appendChild(create("strong", { text: "Evidencia: " }));
    evidence.appendChild(document.createTextNode(item.evidence || "No consta"));
    article.appendChild(evidence);

    const comment = create("p");
    comment.appendChild(create("strong", { text: "Retroalimentación: " }));
    comment.appendChild(document.createTextNode(item.feedback || ""));
    article.appendChild(comment);

    return article;
  }

  function clinicalReview(feedback) {
    const review = feedback.clinical_review || {};
    const section = create("section", { className: "card result-section" });
    section.appendChild(create("h2", { text: "Revisión clínica" }));
    const grid = create("div", { className: "clinical-review-grid" });

    [
      ["Diagnóstico", review.diagnosis],
      ["Manejo", review.management],
      ["Comunicación", review.communication],
    ].forEach(([title, text]) => {
      const block = create("div", { className: "review-block" });
      block.appendChild(create("h3", { text: title }));
      block.appendChild(create("p", { text: text || "Sin comentario." }));
      grid.appendChild(block);
    });

    section.appendChild(grid);
    return section;
  }

  function modelAnswer(feedback) {
    const model = feedback.model_answer || {};
    const details = create("details", { className: "card model-details" });
    details.appendChild(create("summary", { text: "Respuesta modelo y puntos de enseñanza" }));
    const content = create("div", { className: "model-details-content" });

    if (model.summary) content.appendChild(create("p", { text: model.summary }));

    const grid = create("div", { className: "model-answer-grid" });
    [
      ["Estudios", model.studies],
      ["Tratamiento", model.treatment],
      ["Educación", model.education],
      ["Seguimiento", model.follow_up],
      ["Derivación", model.referral],
      ["Puntos de enseñanza", feedback.teaching_points],
    ].forEach(([title, items]) => {
      if (!items || !items.length) return;
      const block = create("div");
      block.appendChild(create("h3", { text: title }));
      block.appendChild(list(items));
      grid.appendChild(block);
    });
    content.appendChild(grid);

    details.appendChild(content);
    return details;
  }

  function sourcesSection(feedback) {
    const section = create("section", { className: "card result-section" });
    section.appendChild(create("h2", { text: "Fuentes del caso" }));
    const sources = feedback.sources || [];
    if (!sources.length) {
      section.appendChild(create("p", { className: "muted", text: "Sin fuentes registradas." }));
      return section;
    }
    const ul = create("ul", { className: "sources-list" });
    sources.forEach((source) => {
      const li = create("li");
      li.appendChild(create("strong", { text: source.title }));
      li.appendChild(create("span", { className: "source-meta", text: `${source.file} · ${source.locator}` }));
      ul.appendChild(li);
    });
    section.appendChild(ul);
    return section;
  }

  /* ---------------------------------------------------------------- events */

  function bindEvents() {
    el["brand-home"].addEventListener("click", goHome);
    el["random-case"].addEventListener("click", () => {
      if (!state.cases.length) return;
      const pool = filteredCases();
      const source = pool.length ? pool : state.cases;
      const pick = source[Math.floor(Math.random() * source.length)];
      openStartDialog(pick);
    });

    el["case-search"].addEventListener("input", (event) => {
      state.filters.query = event.target.value;
      renderCases();
    });
    el["topic-filter"].addEventListener("change", (event) => {
      state.filters.topic = event.target.value;
      renderCases();
    });
    el["clear-filters"].addEventListener("click", () => {
      state.filters.query = "";
      state.filters.topic = "";
      el["case-search"].value = "";
      el["topic-filter"].value = "";
      renderCases();
    });
    el["refresh-history"].addEventListener("click", loadHistory);

    el["open-config"].addEventListener("click", openConfig);
    el["use-shared-api"].addEventListener("click", revertToSharedApi);
    el["close-config"].addEventListener("click", () => el["config-dialog"].close());
    el["cancel-config"].addEventListener("click", () => el["config-dialog"].close());
    el["config-form"].addEventListener("submit", saveConfig);
    el["test-config"].addEventListener("click", testConfig);
    el["list-models"].addEventListener("click", listModels);
    el["config-provider"].addEventListener("change", () => {
      selectProvider(el["config-provider"].value, { overwriteModel: true });
      setConfigResult("", "");
    });

    el["close-start"].addEventListener("click", () => el["start-dialog"].close());
    el["cancel-start"].addEventListener("click", () => el["start-dialog"].close());
    el["start-form"].addEventListener("submit", startSession);

    el["leave-station"].addEventListener("click", () => {
      if (window.confirm("¿Quieres volver al banco de casos? La estación quedará sin evaluación.")) {
        goHome();
      }
    });

    el["voice-toggle"].addEventListener("click", toggleVoice);
    el["message-form"].addEventListener("submit", sendMessage);
    el["finish-station"].addEventListener("click", openFinish);

    el["message-input"].addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        el["message-form"].requestSubmit();
      }
    });

    el["mic-button"].addEventListener("contextmenu", (event) => event.preventDefault());
    el["mic-button"].addEventListener("pointerdown", (event) => {
      event.preventDefault();
      el["mic-button"].setPointerCapture?.(event.pointerId);
      startDictation();
    });
    el["mic-button"].addEventListener("touchstart", (event) => {
      event.preventDefault();
      startDictation();
    }, { passive: false });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
      el["mic-button"].addEventListener(type, stopDictation);
    });
    ["pointerup", "pointercancel", "touchend", "touchcancel"].forEach((type) => {
      window.addEventListener(type, stopDictation);
    });
    window.addEventListener("blur", stopDictation);
    el["mic-button"].addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (state.recording) stopDictation();
        else startDictation();
      }
    });

    el["finish-back-home"].addEventListener("click", () => {
      if (window.confirm("¿Abandonar la estación sin evaluación?")) goHome();
    });
    el["evaluation-form"].addEventListener("submit", submitEvaluation);

    el["repeat-case"].addEventListener("click", () => {
      const caseItem = state.lastCase;
      goHome();
      if (caseItem) openStartDialog(caseItem);
    });
    el["results-home"].addEventListener("click", goHome);
  }

  async function init() {
    cacheElements();
    bindEvents();
    setupSpeechRecognition();
    await loadStatus();
    await loadCases();
    await loadHistory();
    el["case-search"].focus();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

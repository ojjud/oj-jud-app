(() => {
  "use strict";

  const SUPABASE_URL = "https://rtxeounfqqlakyksaprm.supabase.co";
  const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ0eGVvdW5mcXFsYWt5a3NhcHJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA0NTg1NzAsImV4cCI6MjEwNjAzNDU3MH0.WN1icUjxqlo1WaL9le3uKD3qzmHh_q3j9IIF2ExLklI";

  const STORAGE_KEYS = {
    session: "ojjud_pwa_session",
    syncKey: "ojjud_pwa_sync_e2ee_key",
    mandados: "ojjud_pwa_mandados",
    diligencias: "ojjud_pwa_diligencias",
    estagios: "ojjud_pwa_estagios",
    ctConfig: "ojjud_pwa_ct_cfg",
    calConfig: "ojjud_pwa_cal_cfg",
    tiposOptions: "ojjud_pwa_tipos_opt",
    tiposEditados: "ojjud_pwa_tipos_edit",
    sortBy: "ojjud_pwa_sort_by",
    includeCoords: "ojjud_pwa_include_coords",
    modelosCertidao: "ojjud_pwa_modelos_certidao_v1",
    certidoesApp: "ojjud_pwa_certidoes_app_v1",
    relatorioDiligencias: "ojjud_pwa_relatorio_dil_v1",
    historicoPje: "ojjud_pwa_historico_pje_v1",
    tentativasExcluidas: "ojjud_pwa_tentativas_excl_v1"
  };

  // =========================================================================
  // ESTADO & ARMAZENAMENTO LOCAL
  // =========================================================================

  function readJson(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      if (value === null || value === undefined) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch { }
  }

  const DEFAULT_CT_CFG = {
    ativo: true,
    naoIniciadoCor: "#64748b",
    fazendoCor: "#eab308",
    concluidoCor: "#16a34a"
  };

  const state = {
    session: readJson(STORAGE_KEYS.session, null),
    syncE2eeKey: String(localStorage.getItem(STORAGE_KEYS.syncKey) || "").trim(),
    mandados: (readJson(STORAGE_KEYS.mandados, {}) || {}).mandados || [],
    diligencias: (readJson(STORAGE_KEYS.diligencias, {}) || {}).diligencias || {},
    estagios: readJson(STORAGE_KEYS.estagios, {}) || {},
    ctConfig: { ...DEFAULT_CT_CFG, ...(readJson(STORAGE_KEYS.ctConfig, {}) || {}) },
    calConfig: readJson(STORAGE_KEYS.calConfig, {}) || {},
    tiposOptions: readJson(STORAGE_KEYS.tiposOptions, []) || [],
    tiposEditados: readJson(STORAGE_KEYS.tiposEditados, {}) || {},
    modelosCertidao: readJson(STORAGE_KEYS.modelosCertidao, []) || [],
    certidoesApp: readJson(STORAGE_KEYS.certidoesApp, {}) || {},
    relatorioDiligencias: readJson(STORAGE_KEYS.relatorioDiligencias, []) || [],
    tentativasExcluidas: readJson(STORAGE_KEYS.tentativasExcluidas, {}) || {},
    historicoAtividadesAtivo: !!(readJson(STORAGE_KEYS.historicoPje, {}) || {}).ativo,
    horariosPjePorDia: (readJson(STORAGE_KEYS.historicoPje, {}) || {}).porDia || {},
    atualizadoEm: (readJson(STORAGE_KEYS.mandados, {}) || {}).atualizadoEm || "",
    sortBy: localStorage.getItem(STORAGE_KEYS.sortBy) || "prazo",
    includeCoordinates: localStorage.getItem(STORAGE_KEYS.includeCoords) === "true",
    selectedMandado: null,
    activeTab: "pendentes",
    searchQuery: "",
    selectedBadgeFilters: [],
    isSyncing: false,
    detailState: {
      resultado: "",
      tentativaIdEditando: null,
      manualDateTimeEdited: false,
      latitude: null,
      longitude: null
    }
  };

  // =========================================================================
  // UTILITÁRIOS DE FORMATAÇÃO, CHAVES E ENDEREÇO
  // =========================================================================

  function normalizeText(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  }

  function getStableKey(mandado) {
    const id = String(mandado?.idMandado || "").trim();
    if (id) return id;
    return getProcessDestKey(mandado);
  }

  function getProcessDestKey(mandado) {
    const proc = String(mandado?.numeroProcesso || "").replace(/\D/g, "");
    const dest = String(mandado?.destinatario || "").trim().toLowerCase();
    return `${proc}|${dest}`;
  }

  function findDiligenciaForMandado(diligenciasMap, mandado) {
    if (!diligenciasMap || !mandado) return null;
    const sk = getStableKey(mandado);
    if (diligenciasMap[sk]) return diligenciasMap[sk];
    const id = String(mandado.idMandado || "").trim();
    if (id) {
      const byId = Object.values(diligenciasMap).find((d) => d && d.idMandado === id);
      if (byId) return byId;
    }
    const pd = getProcessDestKey(mandado);
    if (pd !== "|") {
      if (diligenciasMap[pd]) return diligenciasMap[pd];
      const procB = String(mandado.numeroProcesso || "").replace(/\D/g, "");
      const destB = String(mandado.destinatario || "").trim().toLowerCase();
      const byPd = Object.values(diligenciasMap).find((d) => {
        if (!d) return false;
        const procA = String(d.numeroProcesso || "").replace(/\D/g, "");
        const destA = String(d.destinatario || "").trim().toLowerCase();
        return procA && procA === procB && destA === destB;
      });
      if (byPd) return byPd;
    }
    return null;
  }

  function renderizarDocumentoComFantasia(el, item) {
    if (!el) return false;
    const docFmt = formatarDocumentoComRotulo(item?.documento);
    el.innerHTML = "";
    if (!docFmt) return false;

    if (docFmt.startsWith("CNPJ:")) {
      const btnDoc = document.createElement("button");
      btnDoc.type = "button";
      btnDoc.className = "mandado-cnpj-btn";
      btnDoc.title = "Consultar dados da empresa";
      btnDoc.textContent = docFmt;
      btnDoc.addEventListener("click", (ev) => {
        ev.stopPropagation();
        abrirModalConsultaCnpj(item?.documento, item?.destinatario);
      });
      el.appendChild(btnDoc);
    } else {
      const spanDoc = document.createElement("span");
      spanDoc.textContent = docFmt;
      el.appendChild(spanDoc);
    }

    const fantasia = String(item?.nomeFantasia || "").trim();
    const destUpper = String(item?.destinatario || "").toUpperCase();
    if (fantasia && !destUpper.includes(fantasia.toUpperCase())) {
      const spanFant = document.createElement("span");
      spanFant.className = "mandado-fantasia-pill";
      spanFant.textContent = `Fantasia: ${fantasia}`;
      el.appendChild(spanFant);
    }
    return true;
  }

  function formatarDocumentoComRotulo(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length <= 11) {
      const p = digits.padStart(11, "0");
      return `CPF: ${p.slice(0, 3)}.${p.slice(3, 6)}.${p.slice(6, 9)}-${p.slice(9, 11)}`;
    }
    const p = digits.padStart(14, "0").slice(-14);
    return `CNPJ: ${p.slice(0, 2)}.${p.slice(2, 5)}.${p.slice(5, 8)}/${p.slice(8, 12)}-${p.slice(12, 14)}`;
  }

  function cleanAddressForMaps(raw) {
    if (!raw || !String(raw).trim()) return "";
    let cepFmt = "";
    const mCep = String(raw).match(/\b(?:CEP\s*:?\s*)?(\d{2})[.\s]?(\d{3})[-.\s]?(\d{3})\b/i);
    if (mCep) {
      cepFmt = `${mCep[1]}${mCep[2]}-${mCep[3]}`;
    }

    let txt = String(raw)
      .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "")
      .replace(/\b(endere[çc]o\s+eletr[ôo]nico|e-?mail|contato|telefone|tel\.?|celular|fone)\s*[:;\-]?\s*/gi, "")
      .replace(/\(?\d{2}\)?\s*\d{4,5}[-\s]?\d{4}/g, "")
      .replace(/\b(n\/?p|na\s+pessoa\s+de|aos\s+cuidados(?:\s+de)?|a\/c|ref\.?)\b[^,;\n-]*/gi, "")
      .replace(/\([^)]*\)/g, "")
      .replace(/\b\d+\s*[º°oªa]?\s*(andar|pavimento|piso)\b/gi, "")
      .replace(/\b(andar|pavimento|piso|subsolo|mezanino)\b\s*[\w\dº°ª\-./]*/gi, "")
      .replace(/\b(edif[ií]cio|ed\.?|condom[ií]nio|cond\.?|pal[áa]cio|torre|centro\s+empresarial|shopping(?:\s+[^,;\n-]+)?)\b[^,;\n-]*/gi, "")
      .replace(/\b(apartamento|apto\.?|ap\.?|sala|cj\.?|conjunto|bloco|bl\.?|loja|galp[ãa]o|quadra|qd\.?|lote|lt\.?|casa)\b\s*[\w\d\-./]*/gi, "")
      .replace(/\b(s\/n|sn|sem\s+n[úu]mero)\b/gi, "")
      .replace(/\bCEP\s*:?\s*\d{2}[.\s]?\d{3}[-.\s]?\d{3}\b/gi, "")
      .replace(/,\s*0\s*(?=,|$|-)/g, "");

    txt = txt
      .replace(/[;]+/g, ",")
      .replace(/[,\s]*-[,\s-]*/g, " - ")
      .replace(/,\s*,+/g, ",")
      .replace(/\s{2,}/g, " ")
      .replace(/^[,\-\s]+|[,\-\s]+$/g, "");

    if (cepFmt && !txt.includes(cepFmt.replace("-", ""))) {
      txt = txt ? `${txt}, CEP ${cepFmt}` : `CEP ${cepFmt}`;
    }

    return txt || String(raw).trim();
  }

  function calcularPascoa(ano) {
    const a = ano % 19;
    const b = Math.floor(ano / 100);
    const c = ano % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31);
    const dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia);
  }

  function toYmd(dt) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function buildFeriadosAno(ano, calCfg) {
    const set = new Set([
      `${ano}-01-01`, `${ano}-04-21`, `${ano}-05-01`, `${ano}-09-07`,
      `${ano}-10-12`, `${ano}-11-02`, `${ano}-11-15`, `${ano}-11-20`, `${ano}-12-25`
    ]);
    const pascoa = calcularPascoa(ano);
    const addDias = (base, d) => {
      const x = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d);
      return toYmd(x);
    };
    set.add(addDias(pascoa, -48)); // Carnaval
    set.add(addDias(pascoa, -47)); // Carnaval
    set.add(addDias(pascoa, -2));  // Sexta-feira Santa
    set.add(addDias(pascoa, 60));  // Corpus Christi
    if (calCfg?.incluirJusticaTrabalho !== false) {
      set.add(`${ano}-08-11`);
      set.add(`${ano}-10-28`);
      set.add(`${ano}-12-08`);
    }
    const listaPers = Array.isArray(calCfg?.feriadosPersonalizados) ? calCfg.feriadosPersonalizados : [];
    for (const f of listaPers) {
      const ds = String(f?.data || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(ds)) {
        if (f.recorrente) set.add(`${ano}-${ds.slice(5)}`);
        else set.add(ds);
      }
    }
    return set;
  }

  function isDiaUtilApp(dt, calCfg, cacheFeriados) {
    const dow = dt.getDay();
    if (dow === 0 || dow === 6) return false;
    const m = dt.getMonth() + 1;
    const d = dt.getDate();
    if (calCfg?.recessoForenseAtivo !== false && ((m === 12 && d >= 20) || (m === 1 && d <= 20))) {
      return false;
    }
    const ano = dt.getFullYear();
    if (!cacheFeriados.has(ano)) cacheFeriados.set(ano, buildFeriadosAno(ano, calCfg));
    return !cacheFeriados.get(ano).has(toYmd(dt));
  }

  function calcularQuinquidioApp(rawAud, calCfg) {
    const s = String(rawAud || "").trim();
    if (!s) return null;
    let dataAud = null;
    const mBr = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (mBr) {
      dataAud = new Date(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
    } else if (mIso) {
      dataAud = new Date(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
    }
    if (!dataAud || isNaN(dataAud.getTime())) return null;

    const now = new Date();
    const hoje = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cacheFer = new Map();

    // 5 dias úteis anteriores à audiência
    const qtdDias = Number(calCfg?.diasQuinquidio) > 0 ? Number(calCfg.diasQuinquidio) : 5;
    const diasQ = [];
    let cur = new Date(dataAud.getFullYear(), dataAud.getMonth(), dataAud.getDate() - 1);
    let guard = 0;
    while (diasQ.length < qtdDias && guard < 120) {
      if (isDiaUtilApp(cur, calCfg, cacheFer)) {
        diasQ.push(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()));
      }
      cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() - 1);
      guard++;
    }
    const quintoDia = diasQ[diasQ.length - 1] || dataAud;
    const diaLimite = new Date(quintoDia.getFullYear(), quintoDia.getMonth(), quintoDia.getDate() - 1);

    const ddMmAa = `${String(dataAud.getDate()).padStart(2, "0")}/${String(dataAud.getMonth() + 1).padStart(2, "0")}/${String(dataAud.getFullYear()).slice(-2)}`;
    const hojeTime = hoje.getTime();
    const audTime = dataAud.getTime();
    const limTime = diaLimite.getTime();

    if (hojeTime > audTime) {
      return { status: "encerrada", label: `⚖️ ${ddMmAa} • Realizada`, sortDays: 100000 };
    }
    if (hojeTime === audTime) {
      return { status: "audiencia_hoje", label: `🚨 ⚖️ Hoje (${ddMmAa})`, sortDays: -2 };
    }
    if (hojeTime > limTime) {
      return { status: "no_quinquidio", label: `⚠️ ⚖️ ${ddMmAa} • Quinquídio`, sortDays: -1 };
    }
    if (hojeTime === limTime) {
      return { status: "hoje_limite", label: `⏰ ⚖️ ${ddMmAa} • Limite hoje`, sortDays: 0 };
    }

    const diasCorridos = Math.round((limTime - hojeTime) / 86400000);
    return {
      status: diasCorridos <= 5 ? "atencao" : "ok",
      label: `⚖️ ${ddMmAa} • ${diasCorridos}d`,
      sortDays: diasCorridos
    };
  }

  function formatCoordinatesDms(lat, lng) {
    const conv = (val, posDir, negDir) => {
      const dir = val >= 0 ? posDir : negDir;
      const absVal = Math.abs(val);
      let deg = Math.floor(absVal);
      const remMin = (absVal - deg) * 60;
      let min = Math.floor(remMin);
      let sec = (remMin - min) * 60;
      if (sec >= 59.95) {
        sec = 0;
        min += 1;
      }
      if (min >= 60) {
        min = 0;
        deg += 1;
      }
      return `${deg}°${String(min).padStart(2, "0")}'${sec.toFixed(1).padStart(4, "0")}"${dir}`;
    };
    return `${conv(lat, "N", "S")} ${conv(lng, "E", "W")}`;
  }

  function toLocalIsoOffset(dateStr, timeStr) {
    const d = dateStr || new Date().toISOString().slice(0, 10);
    const t = timeStr || "00:00";
    const dt = new Date(`${d}T${t}:00`);
    const offsetMin = -dt.getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const hh = String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, "0");
    const mm = String(Math.abs(offsetMin) % 60).padStart(2, "0");
    return `${d}T${t}:00${sign}${hh}:${mm}`;
  }

  function parseIsoToDateTimeParts(raw) {
    const m = String(raw || "").match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
    if (m) return { date: m[1], time: m[2] };
    const now = new Date();
    const y = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, "0");
    const da = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");
    return { date: `${y}-${mo}-${da}`, time: `${hh}:${mi}` };
  }

  function formatIsoToBr(raw) {
    const parts = parseIsoToDateTimeParts(raw);
    const [y, m, d] = parts.date.split("-");
    return `${d}/${m}/${y} às ${parts.time}`;
  }

  // =========================================================================
  // SUPABASE AUTH
  // =========================================================================

  async function supabaseSignIn(email, password) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email: email.trim(), password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.msg || data.message || "E-mail ou senha inválidos.");
    }
    const accessToken = data.access_token || "";
    const refreshToken = data.refresh_token || "";
    const userId = data.user?.id || "";
    const userEmail = data.user?.email || email.trim();
    const meta = data.user?.user_metadata || {};
    let nomeCompleto = (meta.nome_completo || meta.full_name || meta.name || "").trim();

    if (!nomeCompleto && userId && accessToken) {
      nomeCompleto = (await fetchSupabaseProfileName(userId, accessToken)) || "";
    }

    return {
      accessToken,
      refreshToken,
      userId,
      email: userEmail,
      nomeCompleto,
      expiresAtEpochSec: Math.floor(Date.now() / 1000) + (data.expires_in || 3600)
    };
  }

  async function fetchSupabaseProfileName(userId, accessToken) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/perfis?id=eq.${encodeURIComponent(userId)}&select=nome_completo`, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`
        }
      });
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows[0]?.nome_completo ? String(rows[0].nome_completo).trim() : null;
    } catch {
      return null;
    }
  }

  // =========================================================================
  // SUPABASE AUTO-REFRESH + COFRE E2EE (AES-256-GCM)
  // =========================================================================

  let _refreshPromise = null;

  async function ensureValidSupabaseSession() {
    if (!state.session || !state.session.accessToken) {
      const err = new Error("Sessão expirada. Faça login novamente.");
      err.code = "AUTH_REQUIRED";
      throw err;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if ((state.session.expiresAtEpochSec || 0) - nowSec >= 180) {
      return state.session;
    }
    if (!state.session.refreshToken) {
      const err = new Error("Sessão expirada. Faça login novamente.");
      err.code = "AUTH_REQUIRED";
      throw err;
    }
    if (_refreshPromise) return _refreshPromise;

    _refreshPromise = (async () => {
      try {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: {
            apikey: SUPABASE_ANON_KEY,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ refresh_token: state.session.refreshToken })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            state.session = null;
            writeJson(STORAGE_KEYS.session, null);
            const err = new Error("Sessão encerrada. Faça login novamente.");
            err.code = "AUTH_REQUIRED";
            throw err;
          }
          throw new Error(data.error_description || data.msg || "Falha ao renovar sessão.");
        }
        state.session = {
          accessToken: data.access_token || state.session.accessToken,
          refreshToken: data.refresh_token || state.session.refreshToken,
          userId: data.user?.id || state.session.userId,
          email: data.user?.email || state.session.email,
          nomeCompleto: state.session.nomeCompleto,
          expiresAtEpochSec: Math.floor(Date.now() / 1000) + (data.expires_in || 3600)
        };
        writeJson(STORAGE_KEYS.session, state.session);
        return state.session;
      } finally {
        _refreshPromise = null;
      }
    })();

    return _refreshPromise;
  }

  function bytesToBase64(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(String(b64 || "").trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function derivarChaveAes(passphrase, saltBytes, iteracoes = 120000) {
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(String(passphrase || "").trim()),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: iteracoes, hash: "SHA-256" },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function criptografarVaultPayload(obj, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const iteracoes = 120000;
    const key = await derivarChaveAes(passphrase, salt, iteracoes);
    const encoded = new TextEncoder().encode(JSON.stringify(obj));
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
    return {
      payload_enc: bytesToBase64(new Uint8Array(cipherBuf)),
      iv: bytesToBase64(iv),
      salt: bytesToBase64(salt),
      kdf_iter: iteracoes,
      versao: 1
    };
  }

  async function descriptografarVaultPayload(row, passphrase) {
    const salt = base64ToBytes(row.salt);
    const iv = base64ToBytes(row.iv);
    const cipherBytes = base64ToBytes(row.payload_enc);
    const iteracoes = Number(row.kdf_iter) || 120000;
    const key = await derivarChaveAes(passphrase, salt, iteracoes);
    try {
      const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipherBytes);
      return JSON.parse(new TextDecoder().decode(plainBuf));
    } catch {
      const err = new Error("Chave / PIN de sincronização incorreta. Toque em 🔐 e digite a mesma chave configurada na extensão.");
      err.code = "WRONG_E2EE_KEY";
      throw err;
    }
  }

  async function fetchVaultChannel(channel, passphrase) {
    const sess = await ensureValidSupabaseSession();
    const url = `${SUPABASE_URL}/rest/v1/app_sync_vault?user_id=eq.${encodeURIComponent(sess.userId)}&channel=eq.${encodeURIComponent(channel)}&select=payload_enc,iv,salt,kdf_iter,versao,updated_at,expires_at&limit=1`;
    const resp = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${sess.accessToken}`
      }
    });
    if (!resp.ok) {
      if (resp.status === 401) {
        const err = new Error("Sessão expirada. Faça login novamente.");
        err.code = "AUTH_REQUIRED";
        throw err;
      }
      throw new Error(`Falha ao consultar cofre (${resp.status}).`);
    }
    const rows = await resp.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const row = rows[0];
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return null;
    return await descriptografarVaultPayload(row, passphrase);
  }

  async function upsertVaultChannel(channel, obj, passphrase) {
    const sess = await ensureValidSupabaseSession();
    const enc = await criptografarVaultPayload(obj, passphrase);
    const agoraIso = new Date().toISOString();
    const expiraIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/app_sync_vault?on_conflict=user_id,channel`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${sess.accessToken}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify({
        user_id: sess.userId,
        channel,
        payload_enc: enc.payload_enc,
        iv: enc.iv,
        salt: enc.salt,
        kdf_iter: enc.kdf_iter,
        versao: enc.versao,
        updated_at: agoraIso,
        expires_at: expiraIso
      })
    });
    if (!resp.ok) {
      if (resp.status === 401) {
        const err = new Error("Sessão expirada. Faça login novamente.");
        err.code = "AUTH_REQUIRED";
        throw err;
      }
      throw new Error(`Falha ao gravar cofre criptografado (${resp.status}).`);
    }
  }

  function normalizarEstagio(val) {
    const s = String(val || "").trim().toLowerCase();
    if (s === "fazendo" || s === "concluido") return s;
    return "nao_iniciado";
  }

  function getEstagioMandado(item) {
    if (!item) return "nao_iniciado";
    const key = getStableKey(item);
    const procKey = getProcessDestKey(item);
    const localReg = (key && state.estagios[key]) || (procKey !== "|" && state.estagios[procKey]) || null;
    const itemTs = item.estagioAtualizadoEm ? Date.parse(item.estagioAtualizadoEm) : 0;
    const localTs = localReg?.atualizadoEm ? Date.parse(localReg.atualizadoEm) : 0;
    if (localReg && localTs >= itemTs) return normalizarEstagio(localReg.estagio);
    return normalizarEstagio(item.estagio);
  }

  async function setEstagioMandado(item, estagio, somenteSeNaoIniciado = false, skipUpload = false) {
    if (!item) return;
    const atual = getEstagioMandado(item);
    if (somenteSeNaoIniciado && atual !== "nao_iniciado") return;
    const novo = normalizarEstagio(estagio);
    const agoraIso = new Date().toISOString();
    const key = getStableKey(item) || getProcessDestKey(item);
    if (!key || key === "|") return;

    state.estagios[key] = {
      idMandado: String(item.idMandado || "").trim(),
      numeroProcesso: String(item.numeroProcesso || "").trim(),
      destinatario: String(item.destinatario || "").trim(),
      estagio: novo,
      atualizadoEm: agoraIso,
      pendenteEnvio: true
    };
    item.estagio = novo;
    item.estagioAtualizadoEm = agoraIso;
    writeJson(STORAGE_KEYS.estagios, state.estagios);
    writeJson(STORAGE_KEYS.mandados, { versao: 1, atualizadoEm: agoraIso, mandados: state.mandados });

    if (!skipUpload && state.session && state.syncE2eeKey) {
      try {
        const merged = await uploadDiligenciasMergedVault(state.syncE2eeKey, state.diligencias, agoraIso);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: agoraIso, diligencias: merged });
      } catch { }
    }
  }

  function normalizarTentativasRegistroPwa(reg) {
    if (!reg || typeof reg !== "object") return [];
    if (Array.isArray(reg.tentativas) && reg.tentativas.length > 0) {
      return reg.tentativas.filter((t) => t && t.id);
    }
    if (reg.dataHoraDiligencia || reg.resultado) {
      return [{
        id: `legacy_${reg.dataHoraDiligencia || reg.resultado || "1"}`,
        resultado: reg.resultado || "",
        naPessoaDe: reg.naPessoaDe || "",
        anotacoes: reg.anotacoes || "",
        endereco: reg.enderecoAtualizado || reg.enderecoOriginal || "",
        enderecoFoiAlterado: Boolean(reg.enderecoFoiAlterado),
        latitude: reg.latitude ?? null,
        longitude: reg.longitude ?? null,
        dataHoraDiligencia: reg.dataHoraDiligencia || "",
        atualizadoEm: reg.atualizadoEm || reg.dataHoraDiligencia || ""
      }];
    }
    return [];
  }

  function mesclarTentativasExcluidasPwa(remExcl, locExcl) {
    const out = { ...(remExcl && typeof remExcl === "object" ? remExcl : {}) };
    for (const [id, ts] of Object.entries(locExcl && typeof locExcl === "object" ? locExcl : {})) {
      if (!id || !ts) continue;
      const tLoc = Date.parse(ts) || 0;
      const tRem = out[id] ? (Date.parse(out[id]) || 0) : 0;
      if (tLoc >= tRem) out[id] = ts;
    }
    const entries = Object.entries(out)
      .sort((a, b) => (Date.parse(b[1]) || 0) - (Date.parse(a[1]) || 0))
      .slice(0, 300);
    return Object.fromEntries(entries);
  }

  function mesclarRegistroDiligenciaPwa(rem, loc, excluidasMap, clearPending = false) {
    const tentMap = new Map();
    const adicionar = (t, isLocal) => {
      if (!t || !t.id) return;
      const tTs = Date.parse(t.atualizadoEm || t.dataHoraDiligencia || 0) || 0;
      const delIso = excluidasMap?.[t.id];
      if (delIso) {
        const delTs = Date.parse(delIso) || 0;
        if (delTs >= tTs) return;
      }
      const prev = tentMap.get(t.id);
      if (!prev) {
        tentMap.set(t.id, { ...t });
        return;
      }
      const prevTs = Date.parse(prev.atualizadoEm || prev.dataHoraDiligencia || 0) || 0;
      if (tTs > prevTs || (tTs === prevTs && isLocal)) {
        tentMap.set(t.id, { ...t });
      }
    };

    for (const t of normalizarTentativasRegistroPwa(rem)) adicionar(t, false);
    for (const t of normalizarTentativasRegistroPwa(loc)) adicionar(t, true);

    const tentativas = Array.from(tentMap.values()).sort((a, b) =>
      String(a.dataHoraDiligencia || "").localeCompare(String(b.dataHoraDiligencia || ""))
    );
    if (tentativas.length === 0) return null;

    const maisRecente = tentativas[tentativas.length - 1];
    const tsRem = Date.parse(rem?.atualizadoEm || 0) || 0;
    const tsLoc = Date.parse(loc?.atualizadoEm || 0) || 0;
    const base = tsLoc >= tsRem ? (loc || rem || {}) : (rem || loc || {});
    return {
      ...base,
      idMandado: base.idMandado || rem?.idMandado || loc?.idMandado || "",
      numeroProcesso: base.numeroProcesso || rem?.numeroProcesso || loc?.numeroProcesso || "",
      destinatario: base.destinatario || rem?.destinatario || loc?.destinatario || "",
      resultado: maisRecente.resultado,
      naPessoaDe: maisRecente.naPessoaDe || "",
      anotacoes: maisRecente.anotacoes || "",
      enderecoOriginal: base.enderecoOriginal || rem?.enderecoOriginal || loc?.enderecoOriginal || "",
      enderecoAtualizado: maisRecente.endereco || base.enderecoAtualizado || "",
      enderecoFoiAlterado: Boolean(maisRecente.enderecoFoiAlterado),
      latitude: maisRecente.latitude ?? null,
      longitude: maisRecente.longitude ?? null,
      dataHoraDiligencia: maisRecente.dataHoraDiligencia,
      atualizadoEm: new Date(Math.max(tsRem, tsLoc, Date.parse(maisRecente.atualizadoEm || 0) || 0)).toISOString(),
      tentativas,
      pendenteEnvio: clearPending ? false : Boolean(loc?.pendenteEnvio)
    };
  }

  function mesclarMapasDiligenciasPwa(remMap, locMap, excluidasMap, keysToDelete = [], clearPending = false) {
    const merged = {};
    const keys = new Set([
      ...Object.keys(remMap && typeof remMap === "object" ? remMap : {}),
      ...Object.keys(locMap && typeof locMap === "object" ? locMap : {})
    ]);
    for (const k of keys) {
      if (keysToDelete.includes(k) && !remMap?.[k]) continue;
      const item = mesclarRegistroDiligenciaPwa(remMap?.[k], locMap?.[k], excluidasMap, clearPending);
      if (item) merged[k] = item;
    }
    return merged;
  }

  function mesclarMapaLwwPwa(remMap, locMap, clearPending = false) {
    const merged = {};
    const remObj = remMap && typeof remMap === "object" ? remMap : {};
    const locObj = locMap && typeof locMap === "object" ? locMap : {};
    for (const [k, v] of Object.entries(remObj)) {
      if (v) merged[k] = { ...v, pendenteEnvio: false };
    }
    for (const [k, v] of Object.entries(locObj)) {
      if (!v) continue;
      const rem = merged[k];
      const tsLoc = v.atualizadoEm ? Date.parse(v.atualizadoEm) : 0;
      const tsRem = rem?.atualizadoEm ? Date.parse(rem.atualizadoEm) : 0;
      if (!rem || tsLoc >= tsRem) {
        merged[k] = { ...v, pendenteEnvio: clearPending ? false : Boolean(v.pendenteEnvio) };
      }
    }
    return merged;
  }

  async function uploadDiligenciasMergedVault(passphrase, localDiligencias, atualizadoEmIso, keysToDelete = []) {
    let remoteMap = {};
    let remoteEstagios = {};
    let remoteTipos = {};
    let remoteCertidoes = {};
    let remoteExcluidas = {};
    try {
      const remotePayload = await fetchVaultChannel("app_to_ext", passphrase);
      remoteMap = remotePayload?.diligencias || {};
      remoteEstagios = remotePayload?.estagios || {};
      remoteTipos = remotePayload?.tiposEditados || {};
      remoteCertidoes = remotePayload?.certidoesApp || {};
      remoteExcluidas = remotePayload?.tentativasExcluidas || {};
    } catch (e) {
      if (e.code === "WRONG_E2EE_KEY" || e.code === "AUTH_REQUIRED") throw e;
      remoteMap = {};
      remoteEstagios = {};
      remoteTipos = {};
      remoteCertidoes = {};
      remoteExcluidas = {};
    }

    const mergedExcluidas = mesclarTentativasExcluidasPwa(remoteExcluidas, state.tentativasExcluidas);
    state.tentativasExcluidas = mergedExcluidas;
    writeJson(STORAGE_KEYS.tentativasExcluidas, state.tentativasExcluidas);

    const merged = mesclarMapasDiligenciasPwa(remoteMap, localDiligencias, mergedExcluidas, keysToDelete, true);

    const mergedEstagios = mesclarMapaLwwPwa(remoteEstagios, state.estagios, true);
    state.estagios = mergedEstagios;
    writeJson(STORAGE_KEYS.estagios, state.estagios);

    const mergedTipos = mesclarMapaLwwPwa(remoteTipos, state.tiposEditados, true);
    state.tiposEditados = mergedTipos;
    writeJson(STORAGE_KEYS.tiposEditados, state.tiposEditados);

    const mergedCertidoes = mesclarMapaLwwPwa(remoteCertidoes, state.certidoesApp, true);
    state.certidoesApp = mergedCertidoes;
    writeJson(STORAGE_KEYS.certidoesApp, state.certidoesApp);

    const payload = {
      versao: 1,
      atualizadoEm: atualizadoEmIso,
      diligencias: merged,
      estagios: mergedEstagios,
      tiposEditados: mergedTipos,
      certidoesApp: mergedCertidoes,
      tentativasExcluidas: mergedExcluidas
    };
    await upsertVaultChannel("app_to_ext", payload, passphrase);
    return merged;
  }

  async function salvarTipoMandadoApp(item, opcao) {
    if (!item || !opcao?.label) return;
    const agoraIso = new Date().toISOString();
    const key = getStableKey(item) || getProcessDestKey(item);
    if (!key || key === "|") return;
    const labelFinal = String(opcao.label).trim().toUpperCase();
    const corFinal = String(opcao.cor || "#64748b").trim();
    const corTextoFinal = String(opcao.corTexto || "#ffffff").trim();
    const tipoAtoFinal = String(opcao.tipoAto || "outro").trim();

    item.badgeLabel = labelFinal;
    item.badgeCor = corFinal;
    item.badgeCorTexto = corTextoFinal;
    item.badgeAtualizadoEm = agoraIso;

    state.tiposEditados[key] = {
      idMandado: String(item.idMandado || "").trim(),
      docId: String(item.docId || "").trim(),
      numeroProcesso: String(item.numeroProcesso || "").trim(),
      destinatario: String(item.destinatario || "").trim(),
      badgeLabel: labelFinal,
      badgeCor: corFinal,
      badgeCorTexto: corTextoFinal,
      tipoAto: tipoAtoFinal,
      atualizadoEm: agoraIso,
      pendenteEnvio: true
    };
    writeJson(STORAGE_KEYS.tiposEditados, state.tiposEditados);
    writeJson(STORAGE_KEYS.mandados, { versao: 1, atualizadoEm: agoraIso, mandados: state.mandados });

    if (state.session && state.syncE2eeKey) {
      try {
        const merged = await uploadDiligenciasMergedVault(state.syncE2eeKey, state.diligencias, agoraIso);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: agoraIso, diligencias: merged });
      } catch { }
    }
  }

  // =========================================================================
  // GPS + GEOCODIFICAÇÃO REVERSA (NOMINATIM)
  // =========================================================================

  function captureCurrentGps() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        return reject(new Error("Geolocalização não suportada neste navegador."));
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          let addressStr = "";
          try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=pt-BR`;
            const res = await fetch(url);
            if (res.ok) {
              const data = await res.json();
              const a = data.address || {};
              const rua = a.road || a.pedestrian || a.residential || "";
              const num = a.house_number || "";
              const bairro = a.suburb || a.neighbourhood || a.quarter || "";
              const cidade = a.city || a.town || a.village || a.municipality || "";
              const uf = (a["ISO3166-2-lvl4"] || "").replace("BR-", "");
              const cep = a.postcode || "";
              const partes = [];
              if (rua) partes.push(num ? `${rua}, ${num}` : rua);
              if (bairro) partes.push(bairro);
              if (cidade && uf) partes.push(`${cidade}/${uf}`);
              else if (cidade) partes.push(cidade);
              if (cep) partes.push(`CEP ${cep}`);
              addressStr = partes.join(" - ") || data.display_name || "";
            }
          } catch { }
          if (!addressStr) {
            addressStr = `Lat ${lat.toFixed(6)}, Lng ${lng.toFixed(6)}`;
          }
          resolve({ formattedAddress: addressStr, latitude: lat, longitude: lng });
        },
        (err) => {
          reject(new Error(err.code === 1 ? "Permissão de localização negada." : "Não foi possível obter o GPS."));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
      );
    });
  }

  // =========================================================================
  // NAVEGAÇÃO & RENDERIZAÇÃO
  // =========================================================================

  const views = {
    login: document.getElementById("viewLogin"),
    syncKey: document.getElementById("viewSyncKeySetup"),
    mandados: document.getElementById("viewMandados"),
    detail: document.getElementById("viewDetail")
  };

  function showToast(texto, duracaoMs = 2800) {
    const toastEl = document.getElementById("appToast");
    if (!toastEl) return;
    toastEl.textContent = String(texto || "");
    toastEl.classList.remove("hidden");
    clearTimeout(window._ojToastTimer);
    window._ojToastTimer = setTimeout(() => toastEl.classList.add("hidden"), duracaoMs);
  }

  function showView(name) {
    Object.entries(views).forEach(([k, el]) => {
      el.classList.toggle("hidden", k !== name);
    });
  }

  function renderApp() {
    if (!state.session) {
      showView("login");
      return;
    }
    if (!state.syncE2eeKey) {
      showView("syncKey");
      renderSyncKeySetupView();
      return;
    }
    if (state.selectedMandado) {
      showView("detail");
      renderDetailView();
      return;
    }
    showView("mandados");
    renderMandadosView();
  }

  function renderSyncKeySetupView() {
    document.getElementById("btnSyncKeyCancel").classList.toggle("hidden", !state.syncE2eeKey);
    document.getElementById("inputSyncE2eeKey").value = state.syncE2eeKey || "";
    document.getElementById("syncKeyError").classList.add("hidden");
  }

  let _pendingManualSync = false;

  async function syncWithSupabaseVault(isManual = false) {
    if (!state.session || !state.syncE2eeKey) return;
    if (state.isSyncing) {
      if (isManual) _pendingManualSync = true;
      return;
    }

    state.isSyncing = true;
    const progressEl = document.getElementById("syncProgress");
    const errEl = document.getElementById("txtMandadosError");
    const statusEl = document.getElementById("txtMandadosStatus");
    if (progressEl) progressEl.classList.remove("hidden");
    if (errEl) errEl.classList.add("hidden");

    try {
      const hasPendingDil = Object.values(state.diligencias).some((d) => d && d.pendenteEnvio);
      const hasPendingEst = Object.values(state.estagios || {}).some((e) => e && e.pendenteEnvio);
      const hasPendingTipos = Object.values(state.tiposEditados || {}).some((t) => t && t.pendenteEnvio);
      const hasPendingCert = Object.values(state.certidoesApp || {}).some((c) => c && c.pendenteEnvio);
      const nowIsoSync = toLocalIsoOffset(
        new Date().toISOString().slice(0, 10),
        new Date().toTimeString().slice(0, 5)
      );
      if (hasPendingDil || hasPendingEst || hasPendingTipos || hasPendingCert) {
        const merged = await uploadDiligenciasMergedVault(state.syncE2eeKey, state.diligencias, nowIsoSync);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIsoSync, diligencias: merged });
      } else {
        // Puxa alterações feitas por outros celulares/PWAs no canal compartilhado app_to_ext
        const remoteApp = await fetchVaultChannel("app_to_ext", state.syncE2eeKey).catch((e) => {
          if (e.code === "WRONG_E2EE_KEY" || e.code === "AUTH_REQUIRED") throw e;
          return null;
        });
        if (remoteApp && typeof remoteApp === "object") {
          state.tentativasExcluidas = mesclarTentativasExcluidasPwa(remoteApp.tentativasExcluidas, state.tentativasExcluidas);
          writeJson(STORAGE_KEYS.tentativasExcluidas, state.tentativasExcluidas);

          state.diligencias = mesclarMapasDiligenciasPwa(remoteApp.diligencias, state.diligencias, state.tentativasExcluidas, [], true);
          writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: remoteApp.atualizadoEm || nowIsoSync, diligencias: state.diligencias });

          state.estagios = mesclarMapaLwwPwa(remoteApp.estagios, state.estagios, true);
          writeJson(STORAGE_KEYS.estagios, state.estagios);

          state.tiposEditados = mesclarMapaLwwPwa(remoteApp.tiposEditados, state.tiposEditados, true);
          writeJson(STORAGE_KEYS.tiposEditados, state.tiposEditados);

          state.certidoesApp = mesclarMapaLwwPwa(remoteApp.certidoesApp, state.certidoesApp, true);
          writeJson(STORAGE_KEYS.certidoesApp, state.certidoesApp);
        }
      }

      const payload = await fetchVaultChannel("ext_to_app", state.syncE2eeKey);
      if (!payload) {
        throw new Error("Nenhum mandado sincronizado encontrado. Abra o painel do PJe na extensão e clique em 'Sincronizar Agora'.");
      }
      const lista = Array.isArray(payload?.mandados) ? payload.mandados : [];
      for (const m of lista) {
        const key = getStableKey(m);
        const loc = (key && state.estagios[key]) || null;
        const tsLoc = loc?.atualizadoEm ? Date.parse(loc.atualizadoEm) : 0;
        const tsExt = m.estagioAtualizadoEm ? Date.parse(m.estagioAtualizadoEm) : 0;
        if (tsExt > tsLoc && key) {
          state.estagios[key] = {
            idMandado: m.idMandado || "",
            numeroProcesso: m.numeroProcesso || "",
            destinatario: m.destinatario || "",
            estagio: normalizarEstagio(m.estagio),
            atualizadoEm: m.estagioAtualizadoEm,
            pendenteEnvio: false
          };
        } else if (loc) {
          m.estagio = normalizarEstagio(loc.estagio);
          m.estagioAtualizadoEm = loc.atualizadoEm;
        }
      }
      writeJson(STORAGE_KEYS.estagios, state.estagios);
      if (payload?.controleTrabalhoConfig && typeof payload.controleTrabalhoConfig === "object") {
        state.ctConfig = { ...DEFAULT_CT_CFG, ...payload.controleTrabalhoConfig };
        writeJson(STORAGE_KEYS.ctConfig, state.ctConfig);
      }
      if (payload?.calendarioForenseConfig && typeof payload.calendarioForenseConfig === "object") {
        state.calConfig = payload.calendarioForenseConfig;
        writeJson(STORAGE_KEYS.calConfig, state.calConfig);
      }
      if (Array.isArray(payload?.tiposMandadosOpcoes) && payload.tiposMandadosOpcoes.length > 0) {
        state.tiposOptions = payload.tiposMandadosOpcoes;
        writeJson(STORAGE_KEYS.tiposOptions, state.tiposOptions);
      }
      if (Array.isArray(payload?.modelosCertidao)) {
        state.modelosCertidao = payload.modelosCertidao;
        writeJson(STORAGE_KEYS.modelosCertidao, state.modelosCertidao);
      }
      if (Array.isArray(payload?.relatorioDiligenciasResumo)) {
        state.relatorioDiligencias = payload.relatorioDiligenciasResumo;
        writeJson(STORAGE_KEYS.relatorioDiligencias, state.relatorioDiligencias);
      }
      if (typeof payload?.historicoAtividadesAtivo === "boolean") {
        state.historicoAtividadesAtivo = payload.historicoAtividadesAtivo;
        state.horariosPjePorDia = (payload.horariosPjePorDia && typeof payload.horariosPjePorDia === "object")
          ? payload.horariosPjePorDia
          : {};
        writeJson(STORAGE_KEYS.historicoPje, {
          ativo: state.historicoAtividadesAtivo,
          porDia: state.horariosPjePorDia
        });
      }
      for (const m of lista) {
        const key = getStableKey(m);
        const locTipo = (key && state.tiposEditados[key]) || null;
        if (locTipo) {
          const tsLocT = locTipo.atualizadoEm ? Date.parse(locTipo.atualizadoEm) : 0;
          const tsExtT = m.badgeAtualizadoEm ? Date.parse(m.badgeAtualizadoEm) : 0;
          if (tsLocT >= tsExtT) {
            m.badgeLabel = locTipo.badgeLabel;
            m.badgeCor = locTipo.badgeCor;
            m.badgeCorTexto = locTipo.badgeCorTexto;
          }
        }
      }
      state.mandados = lista;
      const agoraSync = new Date();
      state.atualizadoEm = agoraSync.toISOString();
      writeJson(STORAGE_KEYS.mandados, { ...payload, atualizadoEm: state.atualizadoEm });
      if (statusEl) {
        statusEl.textContent = `${state.mandados.length} mandado(s) sincronizado(s)`;
      }
      renderMandadosView();
      if (isManual) showToast("Lista atualizada!");
    } catch (e) {
      if (errEl) {
        errEl.textContent = e.message || "Erro ao sincronizar os dados.";
        errEl.classList.remove("hidden");
      }
      if (e.code === "AUTH_REQUIRED") {
        renderApp();
      }
    } finally {
      state.isSyncing = false;
      if (progressEl) progressEl.classList.add("hidden");
      if (_pendingManualSync) {
        _pendingManualSync = false;
        syncWithSupabaseVault(true);
      }
    }
  }

  function renderMandadosView() {
    document.getElementById("txtMandadosFolder").textContent = formatarSubtituloSyncPwa(state.atualizadoEm);
    const statusEl = document.getElementById("txtMandadosStatus");
    if (!statusEl.textContent) {
      statusEl.textContent = `${state.mandados.length} mandado(s) sincronizado(s)`;
    }

    // Chips de filtro por badge
    const rowChips = document.getElementById("rowBadgeFilters");
    const badgesMap = new Map();
    for (const m of state.mandados) {
      const lbl = String(m.badgeLabel || "").trim();
      if (lbl && !badgesMap.has(lbl.toUpperCase())) {
        badgesMap.set(lbl.toUpperCase(), m);
      }
    }
    const badges = Array.from(badgesMap.values()).sort((a, b) => a.badgeLabel.localeCompare(b.badgeLabel, "pt-BR"));
    rowChips.innerHTML = "";
    if (badges.length > 0) {
      rowChips.classList.remove("hidden");
      const nenhumSelecionado = state.selectedBadgeFilters.length === 0;
      const btnAll = document.createElement("button");
      btnAll.type = "button";
      btnAll.className = `filter-chip ${nenhumSelecionado ? "active" : ""}`;
      if (nenhumSelecionado) {
        btnAll.style.background = "#1e40af";
        btnAll.style.color = "#fff";
      }
      btnAll.textContent = "Todos";
      btnAll.addEventListener("click", () => {
        state.selectedBadgeFilters = [];
        renderMandadosView();
      });
      rowChips.appendChild(btnAll);

      for (const b of badges) {
        const keyBadge = b.badgeLabel.trim().toUpperCase();
        const isSel = state.selectedBadgeFilters.includes(keyBadge);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `filter-chip ${isSel ? "active" : ""}`;
        chip.textContent = b.badgeLabel;
        if (isSel) {
          chip.style.background = b.badgeCor || "#1e40af";
          chip.style.color = b.badgeCorTexto || "#ffffff";
        }
        chip.addEventListener("click", () => {
          if (isSel) {
            state.selectedBadgeFilters = state.selectedBadgeFilters.filter((x) => x !== keyBadge);
          } else {
            state.selectedBadgeFilters = [...state.selectedBadgeFilters, keyBadge];
          }
          renderMandadosView();
        });
        rowChips.appendChild(chip);
      }
    } else {
      rowChips.classList.add("hidden");
    }

    const ctCfg = { ...DEFAULT_CT_CFG, ...(state.ctConfig || {}) };
    const totalPendentes = state.mandados.filter((m) => getEstagioMandado(m) !== "concluido").length;
    const totalConcluidos = state.mandados.filter((m) => getEstagioMandado(m) === "concluido").length;
    const tabPendBtn = document.getElementById("tabAppPendentes");
    const tabConcBtn = document.getElementById("tabAppConcluidos");
    if (tabPendBtn && tabConcBtn) {
      tabPendBtn.textContent = `Pendentes (${totalPendentes})`;
      tabConcBtn.textContent = `Concluídos (${totalConcluidos})`;
      tabPendBtn.classList.toggle("active", state.activeTab !== "concluidos");
      tabConcBtn.classList.toggle("active", state.activeTab === "concluidos");
    }

    // Lista filtrada
    const qNorm = normalizeText(state.searchQuery);
    const activeBadges = state.selectedBadgeFilters;
    const filtrados = state.mandados.filter((item) => {
      const est = getEstagioMandado(item);
      const matchTab = state.activeTab === "concluidos" ? est === "concluido" : est !== "concluido";
      if (!matchTab) return false;
      const matchBadge = activeBadges.length === 0 || activeBadges.includes(String(item.badgeLabel || "").trim().toUpperCase());
      const matchText = !qNorm ||
        normalizeText(item.destinatario).includes(qNorm) ||
        normalizeText(item.endereco).includes(qNorm) ||
        normalizeText(item.numeroProcesso).includes(qNorm) ||
        normalizeText(item.badgeLabel).includes(qNorm);
      return matchBadge && matchText;
    });

    const sortSelectEl = document.getElementById("selectSortMandados");
    if (sortSelectEl && sortSelectEl.value !== state.sortBy) {
      sortSelectEl.value = state.sortBy;
    }

    const getDiasParaCumprirScore = (item) => {
      if (item?.dataAudiencia) {
        const qInfo = calcularQuinquidioApp(item.dataAudiencia, state.calConfig);
        if (qInfo && typeof qInfo.sortDays === "number") return qInfo.sortDays;
      }
      return 1000000;
    };

    const parsePrazoMs = (item) => {
      const raw = String(item?.prazo || "").trim();
      if (!raw) return Number.MAX_SAFE_INTEGER;
      const mBr = raw.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      if (mBr) return new Date(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1])).getTime();
      const mIso = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (mIso) return new Date(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3])).getTime();
      return Number.MAX_SAFE_INTEGER;
    };

    filtrados.sort((a, b) => {
      if (state.sortBy === "prazo") {
        const sa = getDiasParaCumprirScore(a);
        const sb = getDiasParaCumprirScore(b);
        if (sa !== sb) return sa - sb;
        const pa = parsePrazoMs(a);
        const pb = parsePrazoMs(b);
        if (pa !== pb) return pa - pb;
      } else if (state.sortBy === "prazo_data") {
        const pa = parsePrazoMs(a);
        const pb = parsePrazoMs(b);
        if (pa !== pb) return pa - pb;
      } else if (state.sortBy === "endereco") {
        const ea = String(a.endereco || "\uffff").localeCompare(String(b.endereco || "\uffff"), "pt-BR");
        if (ea !== 0) return ea;
      } else if (state.sortBy === "processo") {
        const pa = String(a.numeroProcesso || "\uffff").localeCompare(String(b.numeroProcesso || "\uffff"), "pt-BR");
        if (pa !== 0) return pa;
      }
      return String(a.destinatario || "").localeCompare(String(b.destinatario || ""), "pt-BR");
    });

    const listEl = document.getElementById("listMandados");
    listEl.innerHTML = "";
    if (filtrados.length === 0) {
      listEl.innerHTML = `<p class="hint-text" style="text-align:center;margin-top:32px;">${state.mandados.length === 0
        ? "Nenhum mandado sincronizado ainda. Abra o painel do PJe no computador."
        : (state.activeTab === "concluidos" ? "Nenhum mandado concluído ainda. Arraste um card para concluir." : "Nenhum mandado pendente para o filtro atual.")
        }</p>`;
      return;
    }

    const STAGE_META = {
      nao_iniciado: { cor: ctCfg.naoIniciadoCor || "#64748b", titulo: "Não iniciado" },
      fazendo: { cor: ctCfg.fazendoCor || "#eab308", titulo: "Em andamento" },
      concluido: { cor: ctCfg.concluidoCor || "#16a34a", titulo: "Concluído" }
    };

    const mostrarToastMovido = (texto, alvoTab) => {
      const toastEl = document.getElementById("appToast");
      if (!toastEl) return;
      toastEl.innerHTML = `<span>${escapeHtml(texto)}</span><button type="button" class="app-toast-btn">Ver</button>`;
      toastEl.classList.remove("hidden");
      const btnVer = toastEl.querySelector(".app-toast-btn");
      if (btnVer) {
        btnVer.addEventListener("click", () => {
          toastEl.classList.add("hidden");
          state.activeTab = alvoTab;
          renderMandadosView();
        });
      }
      clearTimeout(window._ojToastTimer);
      window._ojToastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3200);

      const alvoBtn = document.getElementById(alvoTab === "concluidos" ? "tabAppConcluidos" : "tabAppPendentes");
      if (alvoBtn) {
        alvoBtn.classList.remove("tab-pulse");
        void alvoBtn.offsetWidth;
        alvoBtn.classList.add("tab-pulse");
      }
    };

    const criarSvgStageApp = (estagio, cor) => {
      let centro = "";
      if (estagio === "fazendo") {
        centro = `<polygon points="10.2,8.3 15.8,12 10.2,15.7" fill="none" stroke="${cor}" stroke-width="1.8" stroke-linejoin="round" />`;
      } else if (estagio === "concluido") {
        centro = `<path d="M8.6 12.2 L11 14.5 L15.6 9.6" fill="none" stroke="${cor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`;
      }
      return `<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.2" fill="none" stroke="${cor}" stroke-width="1.8" /><circle cx="12" cy="12" r="6.8" fill="none" stroke="${cor}" stroke-width="1.6" />${centro}</svg>`;
    };

    const blendHexWithWhite = (hex, ratio = 0.11) => {
      const clean = String(hex || "").replace("#", "").trim();
      if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#ffffff";
      const r = Math.round(255 * (1 - ratio) + parseInt(clean.slice(0, 2), 16) * ratio);
      const g = Math.round(255 * (1 - ratio) + parseInt(clean.slice(2, 4), 16) * ratio);
      const b = Math.round(255 * (1 - ratio) + parseInt(clean.slice(4, 6), 16) * ratio);
      return `rgb(${r}, ${g}, ${b})`;
    };

    for (const item of filtrados) {
      const reg = findDiligenciaForMandado(state.diligencias, item);
      const estagio = getEstagioMandado(item);
      const metaEst = STAGE_META[estagio];
      const isConcTab = state.activeTab === "concluidos";

      const slot = document.createElement("div");
      slot.className = `swipe-slot ${isConcTab ? "is-reopen" : ""}`;
      const bgLabel = isConcTab ? "↩ Reabrir" : "✓ Concluir";
      slot.innerHTML = `<div class="swipe-bg"><span>${bgLabel}</span><span>${bgLabel}</span></div>`;

      const card = document.createElement("div");
      card.className = `mandado-card ${estagio !== "nao_iniciado" ? `status-${estagio}` : ""}`;
      if (estagio !== "nao_iniciado") {
        card.style.borderLeft = `4px solid ${metaEst.cor}`;
        card.style.background = blendHexWithWhite(metaEst.cor, 0.12);
      }

      const main = document.createElement("div");
      main.className = "mandado-card-main";

      const topRow = document.createElement("div");
      topRow.className = "mandado-card-top";
      if (item.badgeLabel) {
        const pill = document.createElement("span");
        pill.className = "badge-pill";
        pill.textContent = item.badgeLabel;
        pill.style.backgroundColor = item.badgeCor || "#1e40af";
        pill.style.color = item.badgeCorTexto || "#ffffff";
        pill.title = "Toque para alterar o tipo do mandado";
        pill.addEventListener("click", (ev) => {
          ev.stopPropagation();
          abrirModalEditarBadge(item);
        });
        topRow.appendChild(pill);
      }
      if (item.dataAudiencia) {
        const qInfo = calcularQuinquidioApp(item.dataAudiencia, state.calConfig);
        if (qInfo) {
          const audPill = document.createElement("span");
          audPill.className = `aud-pill status-${qInfo.status}`;
          audPill.textContent = qInfo.label;
          topRow.appendChild(audPill);
        }
      }
      if (item.prazo) {
        const rawPrazo = String(item.prazo || "").trim();
        let prazoFmt = rawPrazo;
        const mBr = rawPrazo.match(/(\d{2})\/(\d{2})\/(\d{4})/);
        const mIso = rawPrazo.match(/(\d{4})-(\d{2})-(\d{2})/);
        if (mBr) {
          prazoFmt = `${mBr[1]}/${mBr[2]}/${mBr[3].slice(-2)}`;
        } else if (mIso) {
          prazoFmt = `${mIso[3]}/${mIso[2]}/${mIso[1].slice(-2)}`;
        }
        if (prazoFmt) {
          const prazoPill = document.createElement("span");
          prazoPill.className = "prazo-pill";
          prazoPill.textContent = prazoFmt;
          prazoPill.title = `Prazo limite: ${prazoFmt}`;
          topRow.appendChild(prazoPill);
        }
      }
      if (topRow.childNodes.length > 0) {
        card.appendChild(topRow);
      }

      const stagePill = document.createElement("span");
      stagePill.className = `stage-pill stage-${estagio}`;
      stagePill.innerHTML = criarSvgStageApp(estagio, metaEst.cor);
      stagePill.title = metaEst.titulo;
      stagePill.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const ordem = ["nao_iniciado", "fazendo", "concluido"];
        const prox = ordem[(ordem.indexOf(estagio) + 1) % ordem.length];
        if (!isConcTab && prox === "concluido") {
          stagePill.innerHTML = criarSvgStageApp("concluido", STAGE_META.concluido.cor);
          card.style.borderLeft = `4px solid ${STAGE_META.concluido.cor}`;
          card.style.background = blendHexWithWhite(STAGE_META.concluido.cor, 0.12);
          slot.classList.add("card-leaving");
          setEstagioMandado(item, prox);
          mostrarToastMovido('✓ Movido para "Concluídos"', "concluidos");
          setTimeout(() => renderMandadosView(), 340);
          return;
        }
        if (isConcTab && prox !== "concluido") {
          slot.classList.add("card-leaving");
          setEstagioMandado(item, prox);
          mostrarToastMovido('↩ Movido para "Pendentes"', "pendentes");
          setTimeout(() => renderMandadosView(), 340);
          return;
        }
        setEstagioMandado(item, prox);
        renderMandadosView();
      });
      card.appendChild(stagePill);

      const nome = document.createElement("div");
      nome.className = "mandado-nome";
      nome.textContent = item.destinatario || "Destinatário não informado";
      main.appendChild(nome);

      const docEl = document.createElement("div");
      docEl.className = "mandado-doc";
      if (renderizarDocumentoComFantasia(docEl, item)) {
        main.appendChild(docEl);
      }

      const termoParteCard = formatarRotuloTermoPartePwa(item.termoParte);
      if (termoParteCard) {
        const termoEl = document.createElement("div");
        termoEl.className = "mandado-termo-parte";
        termoEl.textContent = termoParteCard;
        main.appendChild(termoEl);
      }

      if (item.endereco) {
        const addrBtn = document.createElement("button");
        addrBtn.type = "button";
        addrBtn.className = "mandado-addr-btn";
        addrBtn.innerHTML = `<span>📍</span><span>${escapeHtml(item.endereco)}</span>`;
        addrBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openMapsDialog(item.endereco);
        });
        main.appendChild(addrBtn);
      }

      const procRow = document.createElement("div");
      procRow.className = "mandado-proc-row";

      const procEl = document.createElement("div");
      procEl.className = "mandado-proc";
      procEl.textContent = `Processo: ${item.numeroProcesso || "Não informado"}`;
      procRow.appendChild(procEl);

      const listaNotas = Array.isArray(item.notas) ? item.notas.filter(n => n && String(n.texto || "").trim()) : [];
      const notaTexto = String(item.nota || "").trim();
      if (listaNotas.length > 0 || notaTexto) {
        const notaBtn = document.createElement("button");
        notaBtn.type = "button";
        notaBtn.className = "mandado-nota-btn";
        notaBtn.title = "Ver notas do mandado";
        const qtdNotas = listaNotas.length;
        const rotuloNota = qtdNotas > 1 ? `Notas (${qtdNotas})` : "Nota";
        notaBtn.innerHTML = `<span>📝</span><span>${rotuloNota}</span>`;
        notaBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openNotaDialog(item);
        });
        procRow.appendChild(notaBtn);
      }

      const bodyRow = document.createElement("div");
      bodyRow.className = "mandado-card-body-row";
      bodyRow.appendChild(main);

      if (reg && (reg.resultado === "positiva" || reg.resultado === "negativa")) {
        const chip = document.createElement("span");
        chip.className = `status-chip ${reg.resultado}`;
        chip.textContent = reg.resultado === "positiva" ? "Positiva" : "Negativa";
        bodyRow.appendChild(chip);
      }

      card.appendChild(bodyRow);
      card.appendChild(procRow);

      if (state.activeTab === "concluidos") {
        const keyCert = getStableKey(item) || getProcessDestKey(item);
        const certObj = (keyCert && state.certidoesApp[keyCert]) || null;
        const temCertEditada = Boolean(certObj?.certidaoHtml && String(certObj.certidaoHtml).trim());
        const autoCertMarcado = Boolean(certObj?.certificarAutoPje);

        const conclRow = document.createElement("div");
        conclRow.className = "mandado-concluidos-actions";

        const eyeBtn = document.createElement("button");
        eyeBtn.type = "button";
        eyeBtn.className = `mandado-cert-eye-btn${temCertEditada ? " edited" : ""}`;
        eyeBtn.title = "Visualizar e editar certidão";
        eyeBtn.innerHTML = `<span>📄</span><span>${temCertEditada ? "Certidão Editada" : "Editar Certidão"}</span>`;
        eyeBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          abrirEditorCertidaoPwa(item);
        });
        conclRow.appendChild(eyeBtn);

        const chkLabel = document.createElement("label");
        chkLabel.className = "mandado-cert-auto-label";
        chkLabel.title = "Ao abrir este mandado no PJe, certificar automaticamente";
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = autoCertMarcado;
        chk.addEventListener("click", (ev) => ev.stopPropagation());
        chk.addEventListener("change", async (ev) => {
          ev.stopPropagation();
          await salvarPreferenciaCertidaoApp(item, { certificarAutoPje: chk.checked });
          showToast(chk.checked ? "Certificação automática no PJe ativada!" : "Certificação automática desativada.");
        });
        chkLabel.appendChild(chk);
        const chkTxt = document.createElement("span");
        chkTxt.textContent = "Certificar no PJe";
        chkLabel.appendChild(chkTxt);
        chkLabel.addEventListener("click", (ev) => ev.stopPropagation());
        conclRow.appendChild(chkLabel);

        card.appendChild(conclRow);
      }

      let startX = 0;
      let startY = 0;
      let deltaX = 0;
      let swiping = false;
      let moved = false;

      card.addEventListener("touchstart", (ev) => {
        if (ev.target.closest("button, .stage-pill")) return;
        startX = ev.touches[0].clientX;
        startY = ev.touches[0].clientY;
        deltaX = 0;
        swiping = false;
        moved = false;
      }, { passive: true });

      card.addEventListener("touchmove", (ev) => {
        if (!startX && !startY) return;
        const dx = ev.touches[0].clientX - startX;
        const dy = ev.touches[0].clientY - startY;
        if (!swiping) {
          if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            swiping = true;
            moved = true;
            card.classList.add("dragging");
            slot.classList.add("is-swiping");
            if (!isConcTab) {
              slot.style.background = ctCfg.concluidoCor || "#16a34a";
            }
          } else if (Math.abs(dy) > 14) {
            startX = 0;
            startY = 0;
            return;
          }
        }
        if (swiping) {
          deltaX = Math.max(-140, Math.min(140, dx));
          card.style.transform = `translateX(${deltaX}px)`;
        }
      }, { passive: true });

      card.addEventListener("touchend", () => {
        if (swiping) {
          card.classList.remove("dragging");
          slot.classList.remove("is-swiping");
          slot.style.background = "";
          if (Math.abs(deltaX) >= 75) {
            const prox = isConcTab ? "nao_iniciado" : "concluido";
            setEstagioMandado(item, prox);
            mostrarToastMovido(
              isConcTab ? '↩ Movido para "Pendentes"' : '✓ Movido para "Concluídos"',
              isConcTab ? "pendentes" : "concluidos"
            );
            renderMandadosView();
            return;
          }
          card.style.transform = "translateX(0)";
        }
        swiping = false;
        startX = 0;
        startY = 0;
      });

      card.addEventListener("click", () => {
        if (moved) {
          moved = false;
          return;
        }
        openMandadoDetail(item);
      });

      slot.appendChild(card);
      listEl.appendChild(slot);
    }
  }

  function syncLiveDetailClock() {
    if (!state.selectedMandado || state.detailState.tentativaIdEditando || state.detailState.manualDateTimeEdited) return;
    const parts = parseIsoToDateTimeParts("");
    const dateEl = document.getElementById("inputDetailDate");
    const timeEl = document.getElementById("inputDetailTime");
    if (dateEl && dateEl.value !== parts.date) dateEl.value = parts.date;
    if (timeEl && timeEl.value !== parts.time) timeEl.value = parts.time;
  }

  function openMandadoDetail(item) {
    state.selectedMandado = item;
    const reg = findDiligenciaForMandado(state.diligencias, item);
    state.detailState = {
      resultado: "",
      tentativaIdEditando: null,
      manualDateTimeEdited: false,
      latitude: reg?.latitude ?? null,
      longitude: reg?.longitude ?? null
    };
    document.getElementById("inputDetailEndereco").value = (reg?.enderecoAtualizado || item.endereco || "").trim();
    const nowParts = parseIsoToDateTimeParts("");
    document.getElementById("inputDetailDate").value = nowParts.date;
    document.getElementById("inputDetailTime").value = nowParts.time;
    document.getElementById("inputNaPessoaDe").value = "";
    document.getElementById("inputAnotacoes").value = "";
    document.getElementById("detailError").classList.add("hidden");
    document.getElementById("detailSuccess").classList.add("hidden");
    history.pushState({ view: "detail" }, "");
    renderApp();
  }

  function autoAjustarAlturaEnderecoDetail() {
    const el = document.getElementById("inputDetailEndereco");
    if (!el) return;
    el.style.height = "auto";
    el.style.overflowY = "hidden";
    el.style.height = `${Math.max(el.scrollHeight, 44)}px`;
  }

  function renderDetailView() {
    const item = state.selectedMandado;
    if (!item) return;

    const badgeSlot = document.getElementById("slotDetailBadge");
    badgeSlot.innerHTML = item.badgeLabel
      ? `<span class="badge-pill" style="background:${escapeHtml(item.badgeCor || "#1e40af")};color:${escapeHtml(item.badgeCorTexto || "#fff")};">${escapeHtml(item.badgeLabel)}</span>`
      : "";

    document.getElementById("txtDetailDestinatario").textContent = item.destinatario || "Não informado";
    const docEl = document.getElementById("txtDetailDocumento");
    const temDoc = renderizarDocumentoComFantasia(docEl, item);
    docEl.classList.toggle("hidden", !temDoc);

    const termoEl = document.getElementById("txtDetailTermoParte");
    if (termoEl) {
      const termoLbl = formatarRotuloTermoPartePwa(item.termoParte);
      termoEl.textContent = termoLbl;
      termoEl.classList.toggle("hidden", !termoLbl);
    }

    document.getElementById("txtDetailProcesso").textContent = item.numeroProcesso
      ? `Processo: ${item.numeroProcesso}`
      : "Processo: Não informado";

    const endAtual = document.getElementById("inputDetailEndereco").value.trim();
    autoAjustarAlturaEnderecoDetail();
    requestAnimationFrame(autoAjustarAlturaEnderecoDetail);
    syncLiveDetailClock();
    const endOrig = String(item.endereco || "").trim();
    document.getElementById("btnRestoreEndereco").classList.toggle("hidden", !endOrig || endAtual === endOrig);
    document.getElementById("btnDetailMaps").classList.toggle("hidden", !endAtual);
    document.getElementById("chkIncludeCoords").checked = state.includeCoordinates;

    const res = state.detailState.resultado;
    document.getElementById("btnResultPositiva").className = `btn-choice ${res === "positiva" ? "positiva" : ""}`;
    document.getElementById("btnResultNegativa").className = `btn-choice ${res === "negativa" ? "negativa" : ""}`;
    document.getElementById("wrapNaPessoaDe").classList.toggle("hidden", res !== "positiva");

    const editando = Boolean(state.detailState.tentativaIdEditando);
    document.getElementById("lblDiligenciaMode").textContent = editando ? "Editando diligência:" : "Diligência:";
    document.getElementById("btnSaveDiligencia").textContent = editando ? "Atualizar Diligência" : "Registrar Diligência";
    document.getElementById("btnNovaTentativa").classList.toggle("hidden", !editando);

    renderHistoricoTentativas(item);
  }

  function renderHistoricoTentativas(item) {
    const reg = findDiligenciaForMandado(state.diligencias, item);
    let tentativas = [];
    if (reg) {
      if (Array.isArray(reg.tentativas) && reg.tentativas.length > 0) {
        tentativas = reg.tentativas;
      } else if (reg.dataHoraDiligencia || reg.resultado) {
        tentativas = [{
          id: `legacy_${reg.dataHoraDiligencia}`,
          resultado: reg.resultado,
          naPessoaDe: reg.naPessoaDe,
          anotacoes: reg.anotacoes,
          endereco: reg.enderecoAtualizado || reg.enderecoOriginal,
          enderecoFoiAlterado: reg.enderecoFoiAlterado,
          latitude: reg.latitude,
          longitude: reg.longitude,
          dataHoraDiligencia: reg.dataHoraDiligencia
        }];
      }
    }

    const wrap = document.getElementById("wrapHistoricoDiligencias");
    const listEl = document.getElementById("listHistoricoDiligencias");
    wrap.classList.toggle("hidden", tentativas.length === 0);
    document.getElementById("txtHistoricoTitle").textContent = `Diligências registradas (${tentativas.length})`;
    listEl.innerHTML = "";

    for (const tent of [...tentativas].reverse()) {
      const card = document.createElement("div");
      card.className = `tentativa-card ${state.detailState.tentativaIdEditando === tent.id ? "selected" : ""}`;

      const left = document.createElement("div");
      left.style.flex = "1";
      const resClass = tent.resultado === "positiva" ? "positiva" : "negativa";
      const resText = tent.resultado === "positiva" ? "Positiva" : "Negativa";
      let html = `
        <div class="row-gap" style="margin-bottom:4px;">
          <span class="status-chip ${resClass}">${resText}</span>
          <strong style="font-size:13px;">${escapeHtml(formatIsoToBr(tent.dataHoraDiligencia))}</strong>
        </div>`;
      if (tent.naPessoaDe) {
        html += `<div style="font-size:12px;">Na pessoa de: ${escapeHtml(tent.naPessoaDe)}</div>`;
      }
      if (tent.anotacoes) {
        html += `<div style="font-size:12px;color:#475569;">Anotações: ${escapeHtml(tent.anotacoes)}</div>`;
      }
      left.innerHTML = html;

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.title = "Excluir diligência";
      btnDel.setAttribute("aria-label", "Excluir diligência");
      btnDel.style.cssText = "background:#fee2e2;color:#dc2626;border:1px solid #fca5a5;border-radius:8px;width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;";
      btnDel.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;
      btnDel.addEventListener("click", (ev) => {
        ev.stopPropagation();
        excluirTentativa(item, tent.id);
      });

      card.appendChild(left);
      card.appendChild(btnDel);
      card.addEventListener("click", () => {
        state.detailState.tentativaIdEditando = tent.id;
        state.detailState.resultado = tent.resultado || "";
        state.detailState.latitude = tent.latitude ?? null;
        state.detailState.longitude = tent.longitude ?? null;
        if (tent.endereco) document.getElementById("inputDetailEndereco").value = tent.endereco;
        const parts = parseIsoToDateTimeParts(tent.dataHoraDiligencia);
        document.getElementById("inputDetailDate").value = parts.date;
        document.getElementById("inputDetailTime").value = parts.time;
        document.getElementById("inputNaPessoaDe").value = tent.naPessoaDe || "";
        document.getElementById("inputAnotacoes").value = tent.anotacoes || "";
        document.getElementById("detailError").classList.add("hidden");
        renderDetailView();
      });
      listEl.appendChild(card);
    }
  }

  async function salvarDiligenciaAtual() {
    const item = state.selectedMandado;
    if (!item) return;
    const errEl = document.getElementById("detailError");
    const okEl = document.getElementById("detailSuccess");
    errEl.classList.add("hidden");
    okEl.classList.add("hidden");

    const res = state.detailState.resultado;
    if (res !== "positiva" && res !== "negativa") {
      errEl.textContent = "Selecione se a diligência foi Positiva ou Negativa.";
      errEl.classList.remove("hidden");
      return;
    }

    syncLiveDetailClock();
    const endOrig = String(item.endereco || "").trim();
    const endNovo = document.getElementById("inputDetailEndereco").value.trim();
    const foiAlterado = Boolean(endNovo && endNovo !== endOrig);
    const dataIso = toLocalIsoOffset(
      document.getElementById("inputDetailDate").value,
      document.getElementById("inputDetailTime").value
    );
    const naPessoaDe = res === "positiva" ? document.getElementById("inputNaPessoaDe").value.trim() : "";
    const anotacoes = document.getElementById("inputAnotacoes").value.trim();

    const anterior = findDiligenciaForMandado(state.diligencias, item);
    const chavesRemover = [];
    const pdKey = getProcessDestKey(item);
    const stableKey = getStableKey(item);
    if (pdKey !== "|" && pdKey !== stableKey && state.diligencias[pdKey]) {
      delete state.diligencias[pdKey];
      chavesRemover.push(pdKey);
    }

    let listaBase = [];
    if (anterior) {
      if (Array.isArray(anterior.tentativas) && anterior.tentativas.length > 0) {
        listaBase = [...anterior.tentativas];
      } else if (anterior.dataHoraDiligencia || anterior.resultado) {
        listaBase = [{
          id: `legacy_${anterior.dataHoraDiligencia}`,
          resultado: anterior.resultado,
          naPessoaDe: anterior.naPessoaDe,
          anotacoes: anterior.anotacoes || "",
          endereco: anterior.enderecoAtualizado || anterior.enderecoOriginal || "",
          enderecoFoiAlterado: Boolean(anterior.enderecoFoiAlterado),
          latitude: anterior.latitude ?? null,
          longitude: anterior.longitude ?? null,
          dataHoraDiligencia: anterior.dataHoraDiligencia
        }];
      }
    }

    const idTentativa = state.detailState.tentativaIdEditando || (crypto.randomUUID ? crypto.randomUUID() : `tent_${Date.now()}`);
    const agoraTentIso = new Date().toISOString();
    const novaTent = {
      id: idTentativa,
      resultado: res,
      naPessoaDe,
      anotacoes,
      endereco: endNovo,
      enderecoFoiAlterado: foiAlterado,
      latitude: state.detailState.latitude,
      longitude: state.detailState.longitude,
      dataHoraDiligencia: dataIso,
      atualizadoEm: agoraTentIso
    };

    const idx = listaBase.findIndex((t) => t.id === idTentativa);
    if (idx >= 0) listaBase[idx] = novaTent;
    else listaBase.push(novaTent);
    listaBase.sort((a, b) => String(a.dataHoraDiligencia).localeCompare(String(b.dataHoraDiligencia)));

    const maisRecente = listaBase[listaBase.length - 1] || novaTent;
    state.diligencias[stableKey] = {
      idMandado: item.idMandado || "",
      numeroProcesso: item.numeroProcesso || "",
      destinatario: item.destinatario || "",
      resultado: maisRecente.resultado,
      naPessoaDe: maisRecente.naPessoaDe,
      anotacoes: maisRecente.anotacoes,
      enderecoOriginal: endOrig,
      enderecoAtualizado: maisRecente.endereco || endNovo,
      enderecoFoiAlterado: maisRecente.enderecoFoiAlterado,
      latitude: maisRecente.latitude,
      longitude: maisRecente.longitude,
      dataHoraDiligencia: maisRecente.dataHoraDiligencia,
      atualizadoEm: agoraTentIso,
      tentativas: listaBase,
      pendenteEnvio: true
    };

    const nowIso = toLocalIsoOffset(new Date().toISOString().slice(0, 10), new Date().toTimeString().slice(0, 5));
    writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: state.diligencias });
    if (maisRecente.resultado === "positiva") {
      await setEstagioMandado(item, "concluido", false, true);
    } else {
      await setEstagioMandado(item, "fazendo", true, true);
    }

    const btnSave = document.getElementById("btnSaveDiligencia");
    btnSave.disabled = true;
    try {
      if (state.session && state.syncE2eeKey) {
        const merged = await uploadDiligenciasMergedVault(state.syncE2eeKey, state.diligencias, nowIso, chavesRemover);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: merged });
        okEl.textContent = "Diligência criptografada e sincronizada!";
      } else {
        okEl.textContent = "Salvo localmente. Configure a chave E2EE para sincronizar.";
      }
    } catch {
      okEl.textContent = "Salvo localmente. Será sincronizado quando houver internet.";
    } finally {
      btnSave.disabled = false;
      okEl.classList.remove("hidden");
    }

    // Limpa campos para possível nova tentativa mantendo na mesma tela
    state.detailState.tentativaIdEditando = null;
    state.detailState.manualDateTimeEdited = false;
    state.detailState.resultado = "";
    const partsNow = parseIsoToDateTimeParts("");
    document.getElementById("inputDetailDate").value = partsNow.date;
    document.getElementById("inputDetailTime").value = partsNow.time;
    document.getElementById("inputNaPessoaDe").value = "";
    document.getElementById("inputAnotacoes").value = "";
    renderDetailView();
  }

  async function excluirTentativa(item, tentativaId) {
    const anterior = findDiligenciaForMandado(state.diligencias, item);
    if (!anterior) return;
    const chaveExistente = Object.entries(state.diligencias).find(([, v]) => v === anterior)?.[0] || getStableKey(item);
    const stableKey = getStableKey(item);
    const filtradas = (anterior.tentativas || []).filter((t) => t.id !== tentativaId);
    const keysToDelete = [];
    const agoraDelIso = new Date().toISOString();
    state.tentativasExcluidas = mesclarTentativasExcluidasPwa(state.tentativasExcluidas, { [tentativaId]: agoraDelIso });
    writeJson(STORAGE_KEYS.tentativasExcluidas, state.tentativasExcluidas);

    if (filtradas.length === 0) {
      delete state.diligencias[chaveExistente];
      keysToDelete.push(chaveExistente);
    } else {
      const ultima = filtradas[filtradas.length - 1];
      if (chaveExistente !== stableKey) {
        delete state.diligencias[chaveExistente];
        keysToDelete.push(chaveExistente);
      }
      state.diligencias[stableKey] = {
        ...anterior,
        idMandado: item.idMandado || anterior.idMandado || "",
        resultado: ultima.resultado,
        naPessoaDe: ultima.naPessoaDe,
        anotacoes: ultima.anotacoes,
        enderecoAtualizado: ultima.endereco,
        enderecoFoiAlterado: ultima.enderecoFoiAlterado,
        latitude: ultima.latitude,
        longitude: ultima.longitude,
        dataHoraDiligencia: ultima.dataHoraDiligencia,
        tentativas: filtradas,
        pendenteEnvio: true
      };
    }

    if (state.detailState.tentativaIdEditando === tentativaId) {
      state.detailState.tentativaIdEditando = null;
    }

    const nowIso = toLocalIsoOffset(new Date().toISOString().slice(0, 10), new Date().toTimeString().slice(0, 5));
    writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: state.diligencias });
    renderDetailView();

    if (state.session && state.syncE2eeKey) {
      try {
        const merged = await uploadDiligenciasMergedVault(state.syncE2eeKey, state.diligencias, nowIso, keysToDelete);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: merged });
      } catch { }
    }
  }

  // =========================================================================
  // MODAL GOOGLE MAPS & PERFIL
  // =========================================================================

  let _mapsRawAddress = "";

  let _editingBadgeItem = null;

  const _cnpjCacheApp = new Map();

  async function consultarCnpjPublicoApp(cnpjLimpo) {
    if (_cnpjCacheApp.has(cnpjLimpo)) {
      return _cnpjCacheApp.get(cnpjLimpo);
    }
    const providers = [
      { nome: "BrasilAPI", url: `https://brasilapi.com.br/api/cnpj/v1/${cnpjLimpo}` },
      { nome: "MinhaReceita", url: `https://minhareceita.org/${cnpjLimpo}` }
    ];
    for (const prov of providers) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const resp = await fetch(prov.url, { method: "GET", signal: ctrl.signal });
        clearTimeout(timer);
        if (!resp.ok) continue;
        const dados = await resp.json();
        if (dados && (dados.razao_social || dados.nome_fantasia || dados.cnpj)) {
          const res = { ok: true, fonte: prov.nome, dados };
          _cnpjCacheApp.set(cnpjLimpo, res);
          return res;
        }
      } catch (_) { }
    }
    return { ok: false };
  }

  async function abrirModalConsultaCnpj(docRaw, nomeRef) {
    const digits = String(docRaw || "").replace(/\D/g, "");
    const cnpjLimpo = digits ? digits.padStart(14, "0").slice(-14) : "";
    const modal = document.getElementById("modalCnpj");
    const subEl = document.getElementById("txtCnpjModalSub");
    const bodyEl = document.getElementById("txtCnpjModalBody");
    if (!modal || !bodyEl || cnpjLimpo.length !== 14) return;

    const cnpjFmt = `${cnpjLimpo.slice(0, 2)}.${cnpjLimpo.slice(2, 5)}.${cnpjLimpo.slice(5, 8)}/${cnpjLimpo.slice(8, 12)}-${cnpjLimpo.slice(12, 14)}`;
    if (subEl) {
      subEl.textContent = [nomeRef ? String(nomeRef).trim() : "", `CNPJ: ${cnpjFmt}`].filter(Boolean).join(" • ");
    }
    bodyEl.innerHTML = `<div class="hint-small" style="padding:8px 0;">Consultando Receita Federal (BrasilAPI / MinhaReceita)...</div>`;
    modal.classList.remove("hidden");

    const res = await consultarCnpjPublicoApp(cnpjLimpo);
    if (!res.ok || !res.dados) {
      bodyEl.innerHTML = `<div class="msg-error" style="margin:0;">Não foi possível consultar este CNPJ no momento. Verifique sua conexão e tente novamente.</div>`;
      return;
    }

    const d = res.dados;
    const fmtFone = (f) => {
      const s = String(f || "").replace(/\D/g, "");
      if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
      if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
      return String(f || "").trim();
    };
    const enderecoRfb = [
      [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(" "),
      d.numero ? `nº ${d.numero}` : "",
      d.complemento,
      d.bairro,
      [d.municipio, d.uf].filter(Boolean).join("/"),
      d.cep ? `CEP ${String(d.cep).replace(/\D/g, "")}` : ""
    ].filter(Boolean).join(", ");
    const telefones = [fmtFone(d.ddd_telefone_1), fmtFone(d.ddd_telefone_2)].filter(Boolean).join(" / ");
    const qsaArr = Array.isArray(d.qsa) ? d.qsa.slice(0, 6) : [];
    const sociosTxt = qsaArr
      .map(s => [s.nome_socio || s.nome, s.qualificacao_socio || s.qualificacao].filter(Boolean).join(" — "))
      .filter(Boolean)
      .join("\n");

    const campos = [
      { label: "Razão Social", val: d.razao_social },
      { label: "Nome Fantasia", val: d.nome_fantasia },
      { label: "Situação Cadastral", val: [d.descricao_situacao_cadastral, d.data_situacao_cadastral].filter(Boolean).join(" • ") },
      { label: "Atividade Principal", val: d.cnae_fiscal_descricao },
      { label: "Endereço na RFB", val: enderecoRfb },
      { label: "Telefone(s)", val: telefones },
      { label: "E-mail", val: d.email },
      { label: "Quadro Societário", val: sociosTxt },
      { label: "Fonte", val: res.fonte }
    ].filter(c => c.val && String(c.val).trim());

    bodyEl.innerHTML = "";
    campos.forEach((c) => {
      const row = document.createElement("div");
      row.className = "cnpj-info-row";
      const lbl = document.createElement("div");
      lbl.className = "cnpj-info-label";
      lbl.textContent = c.label;
      const val = document.createElement("div");
      val.className = "cnpj-info-val";
      val.style.whiteSpace = "pre-wrap";
      val.textContent = String(c.val).trim();
      row.appendChild(lbl);
      row.appendChild(val);
      bodyEl.appendChild(row);
    });
  }

  const PRESETS_CERTIDAO_PWA = [
    {
      id: "modelo_preset_penhora_credito",
      nome: "Penhora de Crédito",
      atalho: true,
      texto: "<p>Certifico que, [DATA ÚLTIMA DILIGÊNCIA], compareci à [ENDEREÇO DO DESTINATÁRIO], onde procedi à penhora de eventuais créditos da executada, intimando a destinatária [DESTINATÁRIO], na pessoa de FUNCIONÁRIO, CARGO, o qual recebeu cópia do mandado, tomou ciência da determinação de realizar a penhora de créditos da executada indicada no mandado e apôs sua assinatura no respectivo recibo.</p><p>Diante do exposto, devolvo o presente mandado para os devidos fins.</p>"
    },
    {
      id: "modelo_preset_ninguem_casa",
      nome: "Ninguém em casa",
      atalho: true,
      texto: "<p>Certifico que, [TODAS DATAS DILIGÊNCIAS], compareci à [ENDEREÇO DO DESTINATÁRIO], onde, em ambas as ocasiões, encontrei a residência fechada e sem moradores no local.</p><p>Certifico, outrossim, que obtive o contato telefônico d[TERMO_PARTE]. Assim, no dia [DATA DE HOJE], [VERBO_ATO] a senhora [DESTINATÁRIO] por meio eletrônico (WhatsApp), pelo telefone nº _____. Na oportunidade, [TERMO_PARTE] tomou ciência do teor do mandado, recebeu a contrafé e confirmou o recebimento, conforme comprovante (print) anexo.</p><p>Diante do exposto, devolvo o presente mandado e submeto o ato à apreciação e à convalidação do Juízo.</p>"
    },
    {
      id: "modelo_preset_mudanca_audiencia",
      nome: "Mudança de data audiência",
      atalho: true,
      texto: "<p>Certifico que, nesta data ([DATA DE HOJE]), procedo à devolução do presente mandado sem cumprimento, em razão da alteração da data da audiência e da consequente expedição de novo mandado.</p>"
    },
    {
      id: "modelo_preset_pesquisa_negativa",
      nome: "Pesquisa Negativa",
      atalho: true,
      texto: "<p>Sendo assim, certifico que, em cumprimento ao mandado de pesquisa básica, utilizei as ferramentas tecnológicas à disposição desta Justiça Especializada e não localizei bens livres e desembaraçados registrados em nome do(a) executado(a) que pudessem garantir total ou parcialmente a execução.</p>"
    }
  ];

  let _editingCertItem = null;
  let _horasOcultasCertPwa = new Set();
  let _ultimoModeloCertPwa = null; // null = sistema, objeto = modelo usuário
  let _ultimaSelecaoCertPwa = null;

  async function salvarPreferenciaCertidaoApp(item, campos = {}) {
    if (!item) return;
    const key = getStableKey(item) || getProcessDestKey(item);
    if (!key || key === "|") return;
    const agoraIso = new Date().toISOString();
    const atual = state.certidoesApp[key] || {
      idMandado: String(item.idMandado || "").trim(),
      numeroProcesso: String(item.numeroProcesso || "").trim(),
      destinatario: String(item.destinatario || "").trim(),
      certidaoHtml: "",
      certificarAutoPje: false
    };
    state.certidoesApp[key] = {
      ...atual,
      ...campos,
      idMandado: String(item.idMandado || atual.idMandado || "").trim(),
      numeroProcesso: String(item.numeroProcesso || atual.numeroProcesso || "").trim(),
      destinatario: String(item.destinatario || atual.destinatario || "").trim(),
      atualizadoEm: agoraIso,
      pendenteEnvio: true
    };
    writeJson(STORAGE_KEYS.certidoesApp, state.certidoesApp);

    if (state.session && state.syncE2eeKey) {
      try {
        const merged = await uploadDiligenciasMergedVault(state.syncE2eeKey, state.diligencias, agoraIso);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: agoraIso, diligencias: merged });
      } catch { }
    }
  }

  function formatarDataBrPwa(isoOuBr) {
    const s = String(isoOuBr || "").trim();
    if (!s) {
      const hj = new Date();
      return `${String(hj.getDate()).padStart(2, "0")}/${String(hj.getMonth() + 1).padStart(2, "0")}/${hj.getFullYear()}`;
    }
    const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
    if (mIso) {
      return {
        data: `${mIso[3]}/${mIso[2]}/${mIso[1]}`,
        hora: mIso[4] ? `${mIso[4].replace(/^0/, "")}h${mIso[5]}` : ""
      };
    }
    return { data: s, hora: "" };
  }

  function obterVerboAtoPwa(badgeLabel) {
    const b = String(badgeLabel || "").toUpperCase();
    if (b.includes("CITA")) return "CITEI";
    if (b.includes("PENHORA")) return "PROCEDI À PENHORA";
    if (b.includes("NOTIF")) return "NOTIFIQUEI";
    return "INTIMEI";
  }

  function formatarEnderecoCertidaoPwa(raw) {
    let txt = String(raw || "").replace(/\s+/g, " ").replace(/\s+([,.:;])/g, "$1").trim();
    if (!txt) return "";

    // Normaliza separadores " - " usados na tabela para vírgula e formata CEP 00000-000
    txt = txt
      .replace(/\s+-\s+(?=(?:CEP\b|[A-ZÀ-Ú]{2,}))/gi, ", ")
      .replace(/,\s*(\d{1,5}[A-Za-z]?|S\s*\/?\s*N)\s*(?=,|$)/gi, ", nº $1")
      .replace(/\bCEP\s*:?\s*(\d{5})-?(\d{3})\b/gi, "CEP $1-$2");

    const preposicoes = new Set([
      "de", "da", "do", "das", "dos", "e", "em", "a", "o", "as", "os",
      "no", "na", "nos", "nas", "ao", "aos", "à", "às", "por", "para", "com"
    ]);
    const ufs = new Set([
      "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
      "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"
    ]);

    const capPalavra = (palavra, idx) => {
      if (!palavra) return "";
      const pLower = palavra.toLowerCase();
      if (pLower === "cep") return "CEP";
      if (/^n[º°\.]?$/i.test(palavra)) return "nº";
      if (pLower === "s/n" || pLower === "sn") return "S/N";
      if (pLower === "np") return "NP";
      if (pLower === "ap" || pLower === "apt" || pLower === "apto") return "Apto";
      if (pLower === "bl" || pLower === "blo" || pLower === "bloco") return "Bloco";
      if (palavra.includes("/")) {
        const partes = palavra.split("/");
        const c = partes[0] ? partes[0].split(" ").map((w, i) => capPalavra(w, i)).join(" ") : "";
        const uf = partes[1] ? partes[1].toUpperCase() : "";
        return `${c}/${uf}`;
      }
      const m = palavra.match(/^([^\w\u00C0-\u00FF]*)([\w\u00C0-\u00FF\-]+)([^\w\u00C0-\u00FF]*)$/i);
      if (!m) return palavra;
      const [, pre, nucleo, pos] = m;
      const nLower = nucleo.toLowerCase();
      const nUpper = nucleo.toUpperCase();
      let res = nucleo;
      if (ufs.has(nUpper) && (pos.includes(",") || idx > 0 && nucleo.length === 2 && !preposicoes.has(nLower))) {
        res = nUpper;
      } else if (/^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i.test(nucleo) && idx > 0) {
        res = nUpper;
      } else if (preposicoes.has(nLower) && idx > 0) {
        res = nLower;
      } else {
        res = nLower.charAt(0).toUpperCase() + nLower.slice(1);
      }
      return pre + res + pos;
    };

    return txt.split(" ").map((p, i) => capPalavra(p, i)).join(" ");
  }

  function destacarVariaveisPendentesCertidaoPwa(html) {
    return String(html || "").replace(
      /(<span\b[^>]*class="[^"]*cert-var-pendente[^"]*"[^>]*>[\s\S]*?<\/span>)|(\[[A-Z0-9À-Ú_\s\-]+\])/g,
      (match, jaSpan, token) => {
        if (jaSpan) return jaSpan;
        return `<span class="cert-var-pendente">${token}</span>`;
      }
    );
  }

  function processarVariaveisModeloPwa(rawTexto, item, reg) {
    let txt = String(rawTexto || "");
    const hoje = new Date();
    const hojeBr = `${String(hoje.getDate()).padStart(2, "0")}/${String(hoje.getMonth() + 1).padStart(2, "0")}/${hoje.getFullYear()}`;
    const tentativas = Array.isArray(reg?.tentativas) && reg.tentativas.length > 0
      ? reg.tentativas
      : (reg?.dataHoraDiligencia ? [reg] : []);
    const ult = tentativas[tentativas.length - 1] || reg || null;
    const parUlt = ult?.dataHoraDiligencia ? formatarDataBrPwa(ult.dataHoraDiligencia) : null;
    const ultOculta = parUlt && _horasOcultasCertPwa.has(tentativas.length - 1);
    const todasDatas = tentativas
      .map((t, idx) => {
        const p = formatarDataBrPwa(t?.dataHoraDiligencia);
        if (typeof p !== "object") return p;
        const oculta = _horasOcultasCertPwa.has(idx);
        return (p.hora && !oculta) ? `${p.data} (${p.hora})` : p.data;
      })
      .filter(Boolean)
      .join(", ");

    const dest = String(item?.destinatario || "").trim();
    const endRaw = String(ult?.endereco || reg?.enderecoAtualizado || item?.endereco || "").trim();
    const end = formatarEnderecoCertidaoPwa(endRaw);
    const proc = String(item?.numeroProcesso || "").trim();
    const naPessoa = String(reg?.naPessoaDe || ult?.naPessoaDe || "").trim();
    const verbo = obterVerboAtoPwa(item?.badgeLabel);
    const anotacoes = String(reg?.anotacoes || ult?.anotacoes || "").trim();

    const subs = [
      [/\[DATA DE HOJE\]/gi, hojeBr],
      [/\[DATA [ÚU]LTIMA DILIG[ÊE]NCIA\]/gi, parUlt ? `no dia ${parUlt.data}${(parUlt.hora && !ultOculta) ? `, às ${parUlt.hora}` : ""}` : "[DATA ÚLTIMA DILIGÊNCIA]"],
      [/\[TODAS DATAS DILIG[ÊE]NCIAS\]/gi, todasDatas || "[TODAS DATAS DILIGÊNCIAS]"],
      [/\[HORA\]/gi, (parUlt?.hora && !ultOculta) ? parUlt.hora : ""],
      [/\[ENDERE[ÇC]O DO DESTINAT[ÁA]RIO\]/gi, end || "[ENDEREÇO DO DESTINATÁRIO]"],
      [/\[ENDERE[ÇC]O\]/gi, end || "[ENDEREÇO]"],
      [/\[DESTINAT[ÁA]RIO\]/gi, dest || "[DESTINATÁRIO]"],
      [/\[PROCESSO\]/gi, proc || "[PROCESSO]"],
      [/\[NA PESSOA DE\]|\[NA_PESSOA_DE\]/gi, naPessoa || "responsável no local"],
      [/\[VERBO_ATO\]/gi, verbo],
      [/\[TERMO_PARTE\]|\[TERMO PARTE\]|\[PAPEL\]|\[POLO\]/gi, String(item?.termoParte || "").trim() || "[TERMO_PARTE]"],
      [/\[ANOTACOES\]|\[ANOTA[ÇC][ÕO]ES\]/gi, anotacoes || ""]
    ];
    for (const [rx, val] of subs) {
      txt = txt.replace(rx, val);
    }
    if (!/<p|<div|<br/i.test(txt)) {
      txt = txt.split(/\n{2,}/).map(p => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
    }
    return destacarVariaveisPendentesCertidaoPwa(txt);
  }

  function gerarCertidaoModeloSistemaPwa(item, reg) {
    const dest = escapeHtml(item?.destinatario || "Destinatário");
    const fant = String(item?.nomeFantasia || "").trim();
    const destComFant = (fant && !String(item?.destinatario || "").toUpperCase().includes(fant.toUpperCase()))
      ? `${dest} (${escapeHtml(fant)})`
      : dest;
    const tentativas = Array.isArray(reg?.tentativas) && reg.tentativas.length > 0
      ? reg.tentativas
      : (reg?.dataHoraDiligencia ? [reg] : [{ dataHoraDiligencia: "", resultado: reg?.resultado || "" }]);
    const ult = tentativas[tentativas.length - 1] || reg || null;
    const endFmt = formatarEnderecoCertidaoPwa(ult?.endereco || reg?.enderecoAtualizado || item?.endereco || "");
    const end = endFmt ? escapeHtml(endFmt) : `<span class="cert-var-pendente">[ENDEREÇO DO DESTINATÁRIO]</span>`;
    const hoje = new Date();
    const hojeBr = `${String(hoje.getDate()).padStart(2, "0")}/${String(hoje.getMonth() + 1).padStart(2, "0")}/${hoje.getFullYear()}`;

    const partesDatas = tentativas.map((t, idx) => {
      const p = t?.dataHoraDiligencia ? formatarDataBrPwa(t.dataHoraDiligencia) : { data: hojeBr, hora: "" };
      const oculta = _horasOcultasCertPwa.has(idx);
      return (p.hora && !oculta) ? `${p.data}, às ${p.hora}` : p.data;
    }).filter(Boolean);

    const ultimaDataStr = partesDatas[partesDatas.length - 1] || hojeBr;
    const ultimaDataHtml = `no dia <strong>${escapeHtml(ultimaDataStr)}</strong>`;

    let todasDatasHtml = "";
    if (partesDatas.length <= 1) {
      todasDatasHtml = `no dia <strong>${escapeHtml(partesDatas[0] || hojeBr)}</strong>`;
    } else if (partesDatas.length === 2) {
      todasDatasHtml = `nos dias <strong>${escapeHtml(partesDatas[0])} e ${escapeHtml(partesDatas[1])}</strong>`;
    } else {
      const ultD = partesDatas[partesDatas.length - 1];
      todasDatasHtml = `nos dias <strong>${escapeHtml(partesDatas.slice(0, -1).join(", "))} e ${escapeHtml(ultD)}</strong>`;
    }

    const bLabel = String(item?.badgeLabel || "").toUpperCase();
    let verbo = "NOTIFIQUEI";
    let tipoAtoMinusculo = "notificação";
    let tipoAto = "notificacao";
    if (bLabel.includes("CITA")) {
      verbo = "CITEI";
      tipoAtoMinusculo = "citação";
      tipoAto = "citacao";
    } else if (bLabel.includes("INTIM")) {
      verbo = "INTIMEI";
      tipoAtoMinusculo = "intimação";
      tipoAto = "intimacao";
    } else if (bLabel.includes("PENHORA")) {
      verbo = "PROCEDI À PENHORA";
      tipoAtoMinusculo = "penhora";
      tipoAto = "penhora";
    }

    const resultado = String(ult?.resultado || reg?.resultado || "").toLowerCase();

    // 1. Verifica se há modelo personalizado do usuário vinculado ao ato e situação (mesma regra da extensão)
    if (Array.isArray(state.modelosCertidao) && state.modelosCertidao.length > 0) {
      const sitAtual = resultado === "negativa" ? "negativa" : "positiva";
      const modVinc = state.modelosCertidao.find((m) => {
        const va = m?.vinculoAto;
        if (!va || va.modo === "whatsapp" || va.modo === "nenhum" || !va.ativo) return false;
        const sits = Array.isArray(va.situacoes) ? va.situacoes.map(s => String(s || "").toLowerCase()) : [];
        if (sits.length > 0 && !sits.includes(sitAtual)) return false;
        const atoMod = String(va.ato || "").toLowerCase();
        return atoMod && (atoMod === tipoAto || atoMod === "todos");
      });
      if (modVinc && modVinc.texto) {
        return processarVariaveisModeloPwa(modVinc.texto, item, reg);
      }
    }
    const termoParteVal = String(item?.termoParte || "").trim();
    const termoParteHtml = termoParteVal
      ? escapeHtml(termoParteVal)
      : `<span class="cert-var-pendente">[TERMO_PARTE]</span>`;
    const docDig = String(item?.documento || "").replace(/\D/g, "");
    const ehPj = docDig.length > 11 || /\b(LTDA|S\.?A\.?|EIRELI|ME|EPP|MEI|CIA|SOCIEDADE|CONDOMINIO|ASSOCIACAO)\b/i.test(String(item?.destinatario || ""));

    let blocoRelatorioHtml = "";
    if (tentativas.length > 1) {
      const linhasRel = tentativas.map((t, idx) => {
        const p = t?.dataHoraDiligencia ? formatarDataBrPwa(t.dataHoraDiligencia) : { data: hojeBr, hora: "" };
        const oculta = _horasOcultasCertPwa.has(idx);
        const dtStr = (p.hora && !oculta) ? `${p.data}, às ${p.hora}` : p.data;
        const resT = String(t?.resultado || resultado || "").toLowerCase();
        const resCap = resT === "positiva" ? "Positiva" : (resT === "negativa" ? "Negativa" : "Diligência");
        return `<p>${escapeHtml(dtStr)}: ${escapeHtml(resCap)}</p>`;
      }).join("");
      blocoRelatorioHtml = `<p><br></p><p><strong>Relatório de diligências:</strong></p>${linhasRel}`;
    }

    if (tipoAto === "penhora") {
      if (resultado === "negativa") {
        return `<p>Certifico que, ${ultimaDataHtml}, compareci à ${end}, onde não logrei êxito em encontrar ${ehPj ? "a executada" : "o(a) executado(a)"}. Em todas as diligências realizadas, encontrei o imóvel fechado, não havendo resposta aos chamamentos e não encontrando ninguém no local. Indagando aos vizinhos/moradores adjacentes, ninguém soube prestar informações seguras sobre o paradeiro ou rotina de horários do(a) executado(a).</p><p>Diante do exposto, <strong>deixei de realizar a penhora</strong> e devolvo o presente mandado à origem para os devidos fins.</p>${blocoRelatorioHtml}`;
      }
      const naPessoaPen = String(reg?.naPessoaDe || ult?.naPessoaDe || "").trim();
      const pessoaPenhora = naPessoaPen ? `<strong>${escapeHtml(naPessoaPen)}</strong>` : "[REPRESENTANTE, FUNÇÃO/GRAU DE PARENTESCO]";
      return `<p>Certifico que, ${ultimaDataHtml}, compareci à ${end}, onde procedi à PENHORA E AVALIAÇÃO do(s) bem(ns) descrito(s) e pormenorizado(s) no competente auto em anexo. Certifico, ainda, que dei ciência da penhora e avaliação ${ehPj ? "à executada" : "ao(à) executado(a)"} <strong>${destComFant}</strong>, na pessoa de ${pessoaPenhora}, o(a) qual foi devidamente advertido(a), aceitou o encargo de fiel depositário(a), recebeu a contrafé e assinou o auto respectivo.</p><p>Diante do exposto, recolho o presente mandado cumprido à origem para os devidos efeitos legais.</p>${blocoRelatorioHtml}`;
    }

    if (resultado === "negativa") {
      const motivoAusencia = ehPj
        ? "não mais exerce suas atividades no endereço supra"
        : "não mais reside no endereço supra";
      return `<p>Certifico que, ${todasDatasHtml}, compareci à ${end}, onde não encontrei ${termoParteHtml}. No local, fui informado de que <strong>${destComFant}</strong> ${motivoAusencia}.</p><p>Diante do exposto, <strong>deixei de realizar a ${tipoAtoMinusculo}</strong> e devolvo o presente mandado para os devidos fins.</p>${blocoRelatorioHtml}`;
    }

    const naPessoa = String(reg?.naPessoaDe || ult?.naPessoaDe || "").trim();
    const trechoPessoa = naPessoa
      ? `, na pessoa de <strong>${escapeHtml(naPessoa)}</strong>, que recebeu a contrafé, tomou ciência e assinou o respectivo recibo`
      : `, que recebeu a contrafé, tomou ciência e assinou o respectivo recibo`;
    return `<p>Certifico que, ${ultimaDataHtml}, compareci à ${end}, onde <strong>${verbo}</strong> ${termoParteHtml} <strong>${destComFant}</strong>${trechoPessoa}.</p><p>Diante do exposto, devolvo o presente mandado devidamente cumprido para os devidos fins.</p>${blocoRelatorioHtml}`;
  }

  function renderizarAtalhosModelosCertidaoPwa(filtro = "") {
    const grid = document.getElementById("gridCertidaoAtalhos");
    if (!grid) return;
    const base = Array.isArray(state.modelosCertidao) && state.modelosCertidao.length > 0
      ? state.modelosCertidao
      : PRESETS_CERTIDAO_PWA;
    const termo = String(filtro || "").trim().toLowerCase();
    const lista = termo
      ? base.filter(m => String(m.nome || "").toLowerCase().includes(termo))
      : base.filter(m => m.atalho !== false);
    const finalLista = lista.length > 0 ? lista : base.slice(0, 8);

    grid.innerHTML = "";
    finalLista.forEach((mod) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cert-modelo-chip";
      btn.title = mod.nome;
      btn.textContent = mod.nome;
      btn.addEventListener("mousedown", (ev) => ev.preventDefault());
      btn.addEventListener("click", () => {
        if (!_editingCertItem) return;
        const editor = document.getElementById("editorCertidaoPwa");
        const reg = findDiligenciaForMandado(state.diligencias, _editingCertItem);
        if (!editor) return;
        const html = processarVariaveisModeloPwa(mod.texto, _editingCertItem, reg);
        const sel = window.getSelection();
        if (_ultimaSelecaoCertPwa && editor.contains(_ultimaSelecaoCertPwa.commonAncestorContainer)) {
          try {
            sel.removeAllRanges();
            sel.addRange(_ultimaSelecaoCertPwa);
          } catch (_) { }
        }
        const cursorNoEditor = sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer);
        if (cursorNoEditor && editor.innerText.trim().length > 20) {
          editor.focus();
          document.execCommand("insertHTML", false, html);
        } else {
          _ultimoModeloCertPwa = mod;
          editor.innerHTML = html;
        }
        atualizarVisibilidadeAvisoVariaveisCertPwa();
        atualizarEstadoBotaoSalvarCertPwa();
      });
      grid.appendChild(btn);
    });
  }

  function formatarRotuloTermoPartePwa(raw) {
    let s = String(raw || "").trim();
    if (!s) return "";
    s = s.replace(/^(?:o\(a\)|o|a)\s+/i, "").trim();
    return s ? (s.charAt(0).toUpperCase() + s.slice(1)) : "";
  }

  function renderizarDatasDiligenciasModalCert(item, reg) {
    const row = document.getElementById("rowCertModalDatas");
    if (!row) return;
    const tentativas = Array.isArray(reg?.tentativas) && reg.tentativas.length > 0
      ? reg.tentativas
      : (reg?.dataHoraDiligencia ? [reg] : []);
    row.innerHTML = "";
    if (tentativas.length === 0) {
      row.classList.add("hidden");
      return;
    }
    row.classList.remove("hidden");
    tentativas.forEach((t, idx) => {
      const p = formatarDataBrPwa(t?.dataHoraDiligencia);
      if (!p || !p.data) return;
      const chip = document.createElement("span");
      chip.className = "cert-data-chip";
      const spData = document.createElement("span");
      spData.textContent = `💼 ${p.data}`;
      chip.appendChild(spData);

      if (p.hora) {
        const oculta = _horasOcultasCertPwa.has(idx);
        const btnHora = document.createElement("button");
        btnHora.type = "button";
        btnHora.className = `cert-hora-btn${oculta ? " oculta" : ""}`;
        btnHora.title = oculta ? "Clique para incluir a hora na certidão" : "Clique para remover a hora da certidão";
        btnHora.textContent = p.hora;
        btnHora.addEventListener("click", () => {
          if (_horasOcultasCertPwa.has(idx)) {
            _horasOcultasCertPwa.delete(idx);
          } else {
            _horasOcultasCertPwa.add(idx);
          }
          renderizarDatasDiligenciasModalCert(item, reg);
          const editor = document.getElementById("editorCertidaoPwa");
          if (editor) {
            if (_ultimoModeloCertPwa) {
              editor.innerHTML = processarVariaveisModeloPwa(_ultimoModeloCertPwa.texto, item, reg);
            } else {
              editor.innerHTML = gerarCertidaoModeloSistemaPwa(item, reg);
            }
            atualizarVisibilidadeAvisoVariaveisCertPwa();
            atualizarEstadoBotaoSalvarCertPwa();
          }
        });
        chip.appendChild(btnHora);
      }
      row.appendChild(chip);
    });
  }

  let _certInicialHtmlPwa = "";

  function atualizarEstadoBotaoSalvarCertPwa() {
    const editor = document.getElementById("editorCertidaoPwa");
    const btnSave = document.getElementById("btnSaveCertEditor");
    if (!editor || !btnSave) return;
    const atual = editor.innerHTML;
    const modificado = atual !== _certInicialHtmlPwa && atual.trim().length > 0;
    btnSave.disabled = !modificado;
  }

  function renderizarInfoExtraModalCert(item, reg) {
    const boxAnot = document.getElementById("boxCertAnotacoes");
    const boxEnd = document.getElementById("boxCertEnderecosDiv");
    const tentativas = Array.isArray(reg?.tentativas) && reg.tentativas.length > 0
      ? reg.tentativas
      : (reg ? [reg] : []);

    if (boxAnot) {
      const listaAnot = [];
      for (const t of tentativas) {
        const txt = String(t?.anotacoes || "").trim();
        if (!txt) continue;
        const p = formatarDataBrPwa(t?.dataHoraDiligencia);
        const dtLbl = p?.data ? `${p.data}${p.hora ? ` (${p.hora})` : ""}` : "";
        listaAnot.push({ dtLbl, txt });
      }
      if (listaAnot.length === 0) {
        boxAnot.classList.add("hidden");
        boxAnot.innerHTML = "";
      } else {
        const textoAgrupado = listaAnot.length === 1
          ? listaAnot[0].txt
          : listaAnot.map((a) => `${a.dtLbl ? `${a.dtLbl}: ` : ""}${a.txt}`).join("\n");
        boxAnot.innerHTML = `
          <div class="cert-info-extra-head">
            <span>📝 Anotações das diligências</span>
            <button type="button" id="btnCopyCertAnot" class="cert-info-copy-btn">📋 Copiar</button>
          </div>
          <div class="cert-info-extra-body">${escapeHtml(textoAgrupado)}</div>
        `;
        boxAnot.classList.remove("hidden");
        document.getElementById("btnCopyCertAnot")?.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(textoAgrupado);
            showToast("Anotações copiadas!");
          } catch { }
        });
      }
    }

    if (boxEnd) {
      const normEnd = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
      const ult = tentativas[tentativas.length - 1] || reg || null;
      const endUltFmt = formatarEnderecoCertidaoPwa(ult?.endereco || reg?.enderecoAtualizado || item?.endereco || "");
      const endUltNorm = normEnd(endUltFmt);
      const divergentes = [];
      if (tentativas.length > 1) {
        for (const t of tentativas.slice(0, -1)) {
          const rawE = String(t?.endereco || "").trim();
          if (!rawE) continue;
          const fmtE = formatarEnderecoCertidaoPwa(rawE) || rawE;
          if (normEnd(fmtE) !== endUltNorm) {
            const p = formatarDataBrPwa(t?.dataHoraDiligencia);
            const dtLbl = p?.data ? `${p.data}${p.hora ? ` ${p.hora}` : ""}` : "Anterior";
            divergentes.push({ dtLbl, end: fmtE });
          }
        }
      }
      if (divergentes.length === 0) {
        boxEnd.classList.add("hidden");
        boxEnd.innerHTML = "";
      } else {
        boxEnd.innerHTML = `
          <div class="cert-info-extra-head">
            <span>📍 Endereços de diligências anteriores</span>
          </div>
          <div>${divergentes.map((d, i) => `
            <div class="cert-end-div-item">
              <div class="cert-end-div-txt"><span class="cert-end-div-data">${escapeHtml(d.dtLbl)}:</span> ${escapeHtml(d.end)}</div>
              <button type="button" class="cert-info-copy-btn" data-copy-end-idx="${i}">📋 Copiar</button>
            </div>
          `).join("")}</div>
        `;
        boxEnd.classList.remove("hidden");
        boxEnd.querySelectorAll("[data-copy-end-idx]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const idx = Number(btn.getAttribute("data-copy-end-idx"));
            const alvo = divergentes[idx];
            if (!alvo) return;
            try {
              await navigator.clipboard.writeText(alvo.end);
              showToast("Endereço copiado!");
            } catch { }
          });
        });
      }
    }
  }

  function atualizarVisibilidadeAvisoVariaveisCertPwa() {
    const editor = document.getElementById("editorCertidaoPwa");
    const hint = document.getElementById("txtCertVarsHint");
    if (!editor || !hint) return;
    const temPendente = Boolean(editor.querySelector(".cert-var-pendente"));
    hint.classList.toggle("hidden", !temPendente);
  }

  function abrirEditorCertidaoPwa(item) {
    _editingCertItem = item;
    _horasOcultasCertPwa = new Set();
    _ultimoModeloCertPwa = null;
    _ultimaSelecaoCertPwa = null;
    const modal = document.getElementById("modalCertidaoEditor");
    const badgeCertSlot = document.getElementById("slotCertModalBadge");
    const destEl = document.getElementById("txtCertModalDest");
    const docCertEl = document.getElementById("txtCertModalDoc");
    const termoCertEl = document.getElementById("txtCertModalTermo");
    const procEl = document.getElementById("txtCertModalProc");
    const editor = document.getElementById("editorCertidaoPwa");
    if (!modal || !editor) return;

    if (badgeCertSlot) {
      badgeCertSlot.innerHTML = item?.badgeLabel
        ? `<span class="badge-pill" style="background:${escapeHtml(item.badgeCor || "#1e40af")};color:${escapeHtml(item.badgeCorTexto || "#fff")};">${escapeHtml(item.badgeLabel)}</span>`
        : "";
    }
    if (destEl) {
      destEl.textContent = String(item?.destinatario || "Destinatário").trim();
    }
    if (docCertEl) {
      const temDocCert = renderizarDocumentoComFantasia(docCertEl, item);
      docCertEl.classList.toggle("hidden", !temDocCert);
    }
    if (termoCertEl) {
      const termoEdit = formatarRotuloTermoPartePwa(item?.termoParte);
      termoCertEl.textContent = termoEdit;
      termoCertEl.classList.toggle("hidden", !termoEdit);
    }
    if (procEl) procEl.textContent = `Processo: ${item?.numeroProcesso || "Não informado"}`;

    const key = getStableKey(item) || getProcessDestKey(item);
    const certObj = (key && state.certidoesApp[key]) || null;
    const reg = findDiligenciaForMandado(state.diligencias, item);
    renderizarDatasDiligenciasModalCert(item, reg);
    const temSalva = Boolean(certObj?.certidaoHtml && String(certObj.certidaoHtml).trim());
    if (temSalva) {
      editor.innerHTML = certObj.certidaoHtml;
    } else {
      editor.innerHTML = gerarCertidaoModeloSistemaPwa(item, reg);
    }
    document.getElementById("btnDeleteCertEditor")?.classList.toggle("hidden", !temSalva);
    _certInicialHtmlPwa = editor.innerHTML;
    atualizarEstadoBotaoSalvarCertPwa();

    renderizarAtalhosModelosCertidaoPwa("");
    renderizarInfoExtraModalCert(item, reg);
    atualizarVisibilidadeAvisoVariaveisCertPwa();
    modal.classList.remove("hidden");
    try {
      if (!history.state || !history.state.ojModalCert) {
        history.pushState({ ojModalCert: true }, "");
      }
    } catch (_) { }
  }

  function vincularEventosEditorCertidaoPwa() {
    const modal = document.getElementById("modalCertidaoEditor");
    if (!modal) return;

    modal.querySelectorAll(".cert-tb-btn[data-cmd]").forEach((btn) => {
      btn.addEventListener("mousedown", (ev) => ev.preventDefault());
      btn.addEventListener("click", () => {
        const cmd = btn.getAttribute("data-cmd");
        const editor = document.getElementById("editorCertidaoPwa");
        if (!cmd || !editor) return;
        editor.focus();
        document.execCommand(cmd, false, null);
        atualizarEstadoBotaoSalvarCertPwa();
      });
    });

    const btnCase = document.getElementById("btnCertAlternarCase");
    btnCase?.addEventListener("mousedown", (ev) => ev.preventDefault());
    btnCase?.addEventListener("click", () => {
      const editor = document.getElementById("editorCertidaoPwa");
      if (!editor) return;
      editor.focus();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      let range = sel.getRangeAt(0);
      if (!editor.contains(range.commonAncestorContainer)) return;

      if (range.collapsed && range.startContainer.nodeType === Node.TEXT_NODE) {
        const txt = range.startContainer.nodeValue || "";
        let ini = range.startOffset;
        let fim = range.startOffset;
        while (ini > 0 && /[\w\u00C0-\u00FF]/.test(txt[ini - 1])) ini--;
        while (fim < txt.length && /[\w\u00C0-\u00FF]/.test(txt[fim])) fim++;
        if (fim > ini) {
          range = document.createRange();
          range.setStart(range.startContainer, ini);
          range.setEnd(range.startContainer, fim);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }

      const selecionado = sel.toString();
      if (!selecionado) return;
      const paraMaiusc = selecionado !== selecionado.toUpperCase();
      const novoTxt = paraMaiusc ? selecionado.toUpperCase() : selecionado.toLowerCase();
      document.execCommand("insertText", false, novoTxt);
      atualizarEstadoBotaoSalvarCertPwa();
    });

    const aplicarTitleCasePwa = (str) => {
      const preps = new Set(["de", "da", "do", "das", "dos", "e", "em", "a", "o", "as", "os", "no", "na", "nos", "nas", "ao", "aos", "à", "às", "por", "para", "com"]);
      let idx = 0;
      return String(str || "").replace(/[\w\u00C0-\u00FF]+/g, (pal) => {
        const low = pal.toLowerCase();
        const out = (idx > 0 && preps.has(low)) ? low : (low.charAt(0).toUpperCase() + low.slice(1));
        idx++;
        return out;
      });
    };

    const btnTitleCase = document.getElementById("btnCertTitleCase");
    btnTitleCase?.addEventListener("mousedown", (ev) => ev.preventDefault());
    btnTitleCase?.addEventListener("click", () => {
      const editor = document.getElementById("editorCertidaoPwa");
      if (!editor) return;
      editor.focus();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      let range = sel.getRangeAt(0);
      if (!editor.contains(range.commonAncestorContainer)) return;
      if (range.collapsed && range.startContainer.nodeType === Node.TEXT_NODE) {
        const txt = range.startContainer.nodeValue || "";
        let ini = range.startOffset;
        let fim = range.startOffset;
        while (ini > 0 && /[\w\u00C0-\u00FF]/.test(txt[ini - 1])) ini--;
        while (fim < txt.length && /[\w\u00C0-\u00FF]/.test(txt[fim])) fim++;
        if (fim > ini) {
          range = document.createRange();
          range.setStart(range.startContainer, ini);
          range.setEnd(range.startContainer, fim);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      if (range.collapsed || range.toString().length === 0) return;
      const startNode = range.startContainer;
      const startOff = range.startOffset;
      const endNode = range.endContainer;
      const endOff = range.endOffset;
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null, false);
      const nos = [];
      let no;
      while ((no = walker.nextNode())) {
        if (range.intersectsNode(no)) nos.push(no);
      }
      for (const n of nos) {
        const val = n.nodeValue || "";
        const ini = (n === startNode) ? startOff : 0;
        const fim = (n === endNode) ? endOff : val.length;
        if (fim > ini) {
          n.nodeValue = val.slice(0, ini) + aplicarTitleCasePwa(val.slice(ini, fim)) + val.slice(fim);
        }
      }
      try {
        const nr = document.createRange();
        nr.setStart(startNode, Math.min(startOff, (startNode.nodeValue || "").length));
        nr.setEnd(endNode, Math.min(endOff, (endNode.nodeValue || "").length));
        sel.removeAllRanges();
        sel.addRange(nr);
      } catch (_) { }
      atualizarEstadoBotaoSalvarCertPwa();
    });

    const editorCertEl = document.getElementById("editorCertidaoPwa");
    if (editorCertEl) {
      const salvarSelCertPwa = () => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && editorCertEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
          _ultimaSelecaoCertPwa = sel.getRangeAt(0).cloneRange();
        }
      };
      editorCertEl.addEventListener("mouseup", salvarSelCertPwa);
      editorCertEl.addEventListener("keyup", salvarSelCertPwa);
      editorCertEl.addEventListener("touchend", salvarSelCertPwa);
      editorCertEl.addEventListener("input", () => {
        salvarSelCertPwa();
        atualizarVisibilidadeAvisoVariaveisCertPwa();
        atualizarEstadoBotaoSalvarCertPwa();
      });
    }

    const fecharModalCertidaoLimpo = (fromPopstate = false) => {
      modal.classList.add("hidden");
      if (!fromPopstate && history.state && history.state.ojModalCert) {
        try { history.back(); } catch (_) { }
      }
    };

    window.addEventListener("popstate", () => {
      if (!modal.classList.contains("hidden")) {
        fecharModalCertidaoLimpo(true);
      }
    });

    document.getElementById("btnBackCertEditor")?.addEventListener("click", () => {
      fecharModalCertidaoLimpo(false);
    });
    document.getElementById("btnCloseCertEditor")?.addEventListener("click", () => {
      fecharModalCertidaoLimpo(false);
    });
    modal.addEventListener("click", (ev) => {
      if (ev.target.id === "modalCertidaoEditor") {
        fecharModalCertidaoLimpo(false);
      }
    });

    document.getElementById("btnDeleteCertEditor")?.addEventListener("click", async () => {
      if (!_editingCertItem) return;
      const itemAlvo = _editingCertItem;
      fecharModalCertidaoLimpo(false);
      await salvarPreferenciaCertidaoApp(itemAlvo, { certidaoHtml: "", certificarAutoPje: false });
      renderMandadosView();
      showToast("Certidão excluída!");
    });

    document.getElementById("btnSaveCertEditor")?.addEventListener("click", async () => {
      const btnSave = document.getElementById("btnSaveCertEditor");
      if (!_editingCertItem || btnSave?.disabled) return;
      const editor = document.getElementById("editorCertidaoPwa");
      const html = String(editor?.innerHTML || "").trim();
      fecharModalCertidaoLimpo(false);
      await salvarPreferenciaCertidaoApp(_editingCertItem, { certidaoHtml: html, certificarAutoPje: true });
      renderMandadosView();
      showToast('Certidão salva! "Certificar no PJe" foi marcado automaticamente.', 4200);
    });
  }

  function formatarSubtituloSyncPwa(isoStr) {
    if (!isoStr) return "Sincronização • 🔒 E2EE";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "Sincronização • 🔒 E2EE";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yy = String(d.getFullYear()).slice(-2);
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `↻ em ${dd}/${mm}/${yy}, às ${hh}:${min}:${ss}`;
  }

  let _calMesAtualPwa = new Date().getMonth();
  let _calAnoAtualPwa = new Date().getFullYear();
  let _calDiaSelecionadoPwa = "";

  function normalizarChaveDataCalPwa(dataStr) {
    const s = String(dataStr || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return "";
  }

  function obterMapaAtosCalendarioPwa() {
    const mapa = new Map();
    const vistos = new Set();
    const registrar = (isoDate, hora, resultado, destinatario, processo) => {
      if (!isoDate) return;
      const resNorm = String(resultado || "").trim() || "Diligência";
      const horaNorm = String(hora || "").trim();
      const destNorm = String(destinatario || "").trim();
      const procNorm = String(processo || "").trim();
      const dedupKey = `${isoDate}|${horaNorm}|${destNorm.toUpperCase()}|${procNorm}`;
      if (vistos.has(dedupKey)) return;
      vistos.add(dedupKey);
      if (!mapa.has(isoDate)) {
        mapa.set(isoDate, { atos: [], temPositiva: false });
      }
      const entry = mapa.get(isoDate);
      if (/positiv/i.test(resNorm)) entry.temPositiva = true;
      entry.atos.push({ hora: horaNorm, resultado: resNorm, destinatario: destNorm, processo: procNorm });
    };

    for (const item of (state.relatorioDiligencias || [])) {
      const iso = normalizarChaveDataCalPwa(item?.data);
      registrar(iso, item?.hora || item?.horario, item?.resultado, item?.destinatario, item?.processo);
    }

    const mandadosByKey = new Map();
    for (const m of (state.mandados || [])) {
      const k = getStableKey(m);
      if (k) mandadosByKey.set(k, m);
    }
    for (const [key, reg] of Object.entries(state.diligencias || {})) {
      const m = mandadosByKey.get(key) || {};
      const dest = reg?.destinatario || m?.destinatario || "";
      const proc = reg?.numeroProcesso || m?.numeroProcesso || "";
      const tentativas = Array.isArray(reg?.tentativas) ? reg.tentativas : [];
      for (const t of tentativas) {
        const iso = normalizarChaveDataCalPwa(t?.data);
        registrar(iso, t?.hora, t?.resultado, dest, proc);
      }
    }

    return mapa;
  }

  function renderizarDetalhesDiaCalendarioPwa(isoDate, mapa, feriados) {
    const box = document.getElementById("listaDiaCalendarioPwa");
    if (!box) return;
    if (!isoDate) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    const [y, m, d] = isoDate.split("-");
    const dataBr = `${d}/${m}/${y}`;
    const feriado = feriados[isoDate] || "";
    const info = mapa.get(isoDate);
    const horariosPjeDia = state.historicoAtividadesAtivo && Array.isArray(state.horariosPjePorDia?.[isoDate])
      ? state.horariosPjePorDia[isoDate]
      : [];

    let html = `<div class="cal-day-acts-title">${dataBr}${feriado ? ` • 🚩 ${escapeHtml(feriado)}` : ""}</div>`;
    if (info && info.atos.length > 0) {
      html += info.atos.map((a) => {
        const isPos = /positiv/i.test(a.resultado);
        const badgeCls = isPos ? "pos" : (/negativ/i.test(a.resultado) ? "neg" : "neu");
        return `<div class="cal-day-act-item">
          <div class="cal-day-act-top">
            <span class="cal-day-act-res ${badgeCls}">${escapeHtml(a.resultado)}</span>
            ${a.hora ? `<span class="cal-day-act-hora">${escapeHtml(a.hora)}</span>` : ""}
          </div>
          ${a.destinatario ? `<div class="cal-day-act-dest">${escapeHtml(a.destinatario)}</div>` : ""}
          ${a.processo ? `<div class="cal-day-act-proc">${escapeHtml(a.processo)}</div>` : ""}
        </div>`;
      }).join("");
    } else if (!feriado) {
      html += `<div class="cal-day-acts-empty">Nenhuma diligência registrada nesta data.</div>`;
    }

    if (state.historicoAtividadesAtivo) {
      html += `<div class="cal-pje-box">
        <div class="cal-pje-title">🕒 PJe / TRT no PC</div>
        ${horariosPjeDia.length > 0
          ? `<div class="cal-pje-chips">${horariosPjeDia.map((h) => `<span class="cal-pje-chip">${escapeHtml(h)}</span>`).join("")}</div>`
          : `<div class="cal-day-acts-empty">Sem registro de uso no PJe / TRT neste dia.</div>`}
      </div>`;
    }

    box.innerHTML = html;
    box.classList.remove("hidden");
  }

  function renderizarCalendarioPwa() {
    const grid = document.getElementById("gridCalendarioPwa");
    const titulo = document.getElementById("txtCalMesTitulo");
    if (!grid || !titulo) return;

    const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    titulo.textContent = `📅 ${meses[_calMesAtualPwa]} de ${_calAnoAtualPwa}`;

    const mapa = obterMapaAtosCalendarioPwa();
    const feriados = (state.calConfig && typeof state.calConfig.feriados === "object" && state.calConfig.feriados) || {};
    const hoje = new Date();
    const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;

    const primeiroDiaSemana = new Date(_calAnoAtualPwa, _calMesAtualPwa, 1).getDay();
    const diasNoMes = new Date(_calAnoAtualPwa, _calMesAtualPwa + 1, 0).getDate();
    const diasMesAnterior = new Date(_calAnoAtualPwa, _calMesAtualPwa, 0).getDate();

    const celulas = [];
    for (let i = primeiroDiaSemana - 1; i >= 0; i--) {
      celulas.push(`<div class="cal-day outro-mes"><span>${diasMesAnterior - i}</span></div>`);
    }

    for (let dia = 1; dia <= diasNoMes; dia++) {
      const iso = `${_calAnoAtualPwa}-${String(_calMesAtualPwa + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      const info = mapa.get(iso);
      const feriado = feriados[iso] || "";
      const classes = ["cal-day"];
      if (info && info.atos.length > 0) {
        classes.push(info.temPositiva ? "positiva" : "negativa");
      } else if (feriado) {
        classes.push("feriado");
      }
      if (iso === hojeIso) classes.push("hoje");
      if (iso === _calDiaSelecionadoPwa) classes.push("selecionado");

      let pill = "";
      if (info && info.atos.length > 0) {
        pill = `<span class="cal-day-pill">${info.atos.length} ${info.atos.length === 1 ? "ato" : "atos"}</span>`;
      } else if (feriado) {
        pill = `<span class="cal-day-pill fer">🚩 ${escapeHtml(feriado.slice(0, 6))}</span>`;
      }
      celulas.push(`<button type="button" class="${classes.join(" ")}" data-cal-date="${iso}"><span>${dia}</span>${pill}</button>`);
    }

    const totalCelulas = Math.ceil(celulas.length / 7) * 7;
    let proxDia = 1;
    while (celulas.length < totalCelulas) {
      celulas.push(`<div class="cal-day outro-mes"><span>${proxDia++}</span></div>`);
    }

    grid.innerHTML = celulas.join("");
    grid.querySelectorAll("[data-cal-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const iso = btn.getAttribute("data-cal-date") || "";
        _calDiaSelecionadoPwa = _calDiaSelecionadoPwa === iso ? "" : iso;
        renderizarCalendarioPwa();
      });
    });

    renderizarDetalhesDiaCalendarioPwa(_calDiaSelecionadoPwa, mapa, feriados);
  }

  function vincularEventosCalendarioPwa() {
    const modal = document.getElementById("modalCalendario");
    if (!modal) return;
    const abrirModalCalPwa = () => {
      const hoje = new Date();
      _calMesAtualPwa = hoje.getMonth();
      _calAnoAtualPwa = hoje.getFullYear();
      _calDiaSelecionadoPwa = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
      renderizarCalendarioPwa();
      modal.classList.remove("hidden");
    };
    document.getElementById("btnOpenCalendario")?.addEventListener("click", abrirModalCalPwa);
    document.getElementById("btnDetailOpenCalendario")?.addEventListener("click", abrirModalCalPwa);
    document.getElementById("btnCloseCalendario")?.addEventListener("click", () => {
      modal.classList.add("hidden");
    });
    modal.addEventListener("click", (ev) => {
      if (ev.target.id === "modalCalendario") {
        modal.classList.add("hidden");
      }
    });
    document.getElementById("btnCalPrev")?.addEventListener("click", () => {
      _calMesAtualPwa--;
      if (_calMesAtualPwa < 0) {
        _calMesAtualPwa = 11;
        _calAnoAtualPwa--;
      }
      _calDiaSelecionadoPwa = "";
      renderizarCalendarioPwa();
    });
    document.getElementById("btnCalNext")?.addEventListener("click", () => {
      _calMesAtualPwa++;
      if (_calMesAtualPwa > 11) {
        _calMesAtualPwa = 0;
        _calAnoAtualPwa++;
      }
      _calDiaSelecionadoPwa = "";
      renderizarCalendarioPwa();
    });
    document.getElementById("btnCalHoje")?.addEventListener("click", () => {
      const hoje = new Date();
      _calMesAtualPwa = hoje.getMonth();
      _calAnoAtualPwa = hoje.getFullYear();
      _calDiaSelecionadoPwa = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
      renderizarCalendarioPwa();
    });
  }

  function openNotaDialog(item) {
    const subEl = document.getElementById("txtNotaMandadoSub");
    const contentEl = document.getElementById("txtNotaMandadoConteudo");
    const modal = document.getElementById("modalNota");
    if (!modal || !contentEl) return;
    const dest = String(item?.destinatario || "").trim();
    const proc = String(item?.numeroProcesso || "").trim();
    if (subEl) {
      subEl.textContent = [dest, proc ? `Processo: ${proc}` : ""].filter(Boolean).join(" • ");
    }
    const listaNotas = Array.isArray(item?.notas)
      ? item.notas.filter(n => n && String(n.texto || "").trim())
      : [];
    if (listaNotas.length > 0) {
      contentEl.innerHTML = "";
      listaNotas.forEach((n) => {
        const cardNota = document.createElement("div");
        cardNota.className = "mandado-nota-item";
        const dtStr = formatarDataHoraNota(n.dataAnotacao);
        if (dtStr) {
          const metaEl = document.createElement("div");
          metaEl.className = "mandado-nota-item-meta";
          metaEl.textContent = dtStr;
          cardNota.appendChild(metaEl);
        }
        const txtEl = document.createElement("div");
        txtEl.className = "mandado-nota-item-texto";
        txtEl.textContent = String(n.texto || "").trim();
        cardNota.appendChild(txtEl);
        contentEl.appendChild(cardNota);
      });
    } else {
      contentEl.textContent = String(item?.nota || "").trim();
    }
    modal.classList.remove("hidden");
  }

  function formatarDataHoraNota(isoStr) {
    const s = String(isoStr || "").trim();
    if (!s) return "";
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}`;
    return s;
  }

  function abrirModalEditarBadge(item) {
    _editingBadgeItem = item;
    const modal = document.getElementById("modalEditBadge");
    const grid = document.getElementById("gridBadgeOptions");
    const txtSub = document.getElementById("txtEditBadgeMandado");
    const inpCustom = document.getElementById("inputCustomBadgeLabel");
    if (!modal || !grid) return;

    if (txtSub) txtSub.textContent = item.destinatario || item.numeroProcesso || "";
    if (inpCustom) inpCustom.value = "";

    const fallbackOps = [
      { label: "PESQUISA PATRIMONIAL", tipoAto: "pesquisa", cor: "#10b981", corTexto: "#ffffff" },
      { label: "CITAÇÃO", tipoAto: "citacao", cor: "#2563eb", corTexto: "#ffffff" },
      { label: "INTIMAÇÃO", tipoAto: "intimacao", cor: "#eab308", corTexto: "#1e293b" },
      { label: "NOTIFICAÇÃO", tipoAto: "notificacao", cor: "#f97316", corTexto: "#ffffff" },
      { label: "PENHORA", tipoAto: "penhora", cor: "#7c3aed", corTexto: "#ffffff" },
      { label: "OUTRO", tipoAto: "outro", cor: "#64748b", corTexto: "#ffffff" }
    ];
    const opcoes = Array.isArray(state.tiposOptions) && state.tiposOptions.length > 0 ? state.tiposOptions : fallbackOps;
    grid.innerHTML = "";
    for (const op of opcoes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "badge-opt-btn";
      btn.textContent = op.label;
      btn.style.background = op.cor || "#64748b";
      btn.style.color = op.corTexto || "#ffffff";
      btn.addEventListener("click", () => {
        modal.classList.add("hidden");
        salvarTipoMandadoApp(item, op);
        renderMandadosView();
      });
      grid.appendChild(btn);
    }
    modal.classList.remove("hidden");
  }

  function openMapsDialog(rawAddr) {
    _mapsRawAddress = String(rawAddr || "").trim();
    document.getElementById("inputMapsAddress").value = cleanAddressForMaps(_mapsRawAddress);
    document.getElementById("modalMaps").classList.remove("hidden");
  }

  function openExternalMaps(url) {
    window.open(url, "_blank", "noopener");
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // =========================================================================
  // EVENTOS INICIAIS
  // =========================================================================

  function bindEvents() {
    document.getElementById("formLogin").addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("inputLoginEmail").value;
      const password = document.getElementById("inputLoginPassword").value;
      const errEl = document.getElementById("loginError");
      const btn = document.getElementById("btnLoginSubmit");
      errEl.classList.add("hidden");
      btn.disabled = true;
      btn.textContent = "Entrando...";
      try {
        state.session = await supabaseSignIn(email, password);
        writeJson(STORAGE_KEYS.session, state.session);
        renderApp();
      } catch (err) {
        errEl.textContent = err.message || "Falha no login.";
        errEl.classList.remove("hidden");
      } finally {
        btn.disabled = false;
        btn.textContent = "Entrar";
      }
    });

    document.getElementById("btnToggleSyncKey").addEventListener("click", () => {
      const inp = document.getElementById("inputSyncE2eeKey");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    document.getElementById("formSyncKey").addEventListener("submit", async (e) => {
      e.preventDefault();
      const inp = document.getElementById("inputSyncE2eeKey");
      const errEl = document.getElementById("syncKeyError");
      const chave = String(inp.value || "").trim();
      errEl.classList.add("hidden");
      if (chave.length < 6) {
        errEl.textContent = "A Chave / PIN deve ter pelo menos 6 caracteres.";
        errEl.classList.remove("hidden");
        return;
      }
      state.syncE2eeKey = chave;
      localStorage.setItem(STORAGE_KEYS.syncKey, chave);
      renderApp();
      await syncWithSupabaseVault();
    });

    document.getElementById("btnSyncKeyCancel").addEventListener("click", () => {
      if (state.syncE2eeKey) {
        showView("mandados");
        renderMandadosView();
      }
    });

    document.getElementById("btnSyncMandados").addEventListener("click", () => syncWithSupabaseVault(true));
    document.getElementById("selectSortMandados").addEventListener("change", (e) => {
      state.sortBy = e.target.value || "nome";
      localStorage.setItem(STORAGE_KEYS.sortBy, state.sortBy);
      renderMandadosView();
    });
    document.getElementById("btnCancelEditBadge").addEventListener("click", () => {
      document.getElementById("modalEditBadge").classList.add("hidden");
    });
    document.getElementById("btnCloseNota").addEventListener("click", () => {
      document.getElementById("modalNota").classList.add("hidden");
    });
    document.getElementById("modalNota").addEventListener("click", (ev) => {
      if (ev.target.id === "modalNota") {
        document.getElementById("modalNota").classList.add("hidden");
      }
    });
    document.getElementById("btnCloseCnpj").addEventListener("click", () => {
      document.getElementById("modalCnpj").classList.add("hidden");
    });
    document.getElementById("modalCnpj").addEventListener("click", (ev) => {
      if (ev.target.id === "modalCnpj") {
        document.getElementById("modalCnpj").classList.add("hidden");
      }
    });
    vincularEventosEditorCertidaoPwa();
    vincularEventosCalendarioPwa();
    document.getElementById("btnSaveCustomBadge").addEventListener("click", () => {
      const lbl = String(document.getElementById("inputCustomBadgeLabel").value || "").trim().toUpperCase();
      if (!lbl || !_editingBadgeItem) return;
      document.getElementById("modalEditBadge").classList.add("hidden");
      salvarTipoMandadoApp(_editingBadgeItem, { label: lbl, tipoAto: "outro", cor: "#dc2626", corTexto: "#ffffff" });
      renderMandadosView();
    });
    document.getElementById("tabAppPendentes").addEventListener("click", () => {
      state.activeTab = "pendentes";
      renderMandadosView();
    });
    document.getElementById("tabAppConcluidos").addEventListener("click", () => {
      state.activeTab = "concluidos";
      renderMandadosView();
    });
    document.getElementById("btnChangeFolder").addEventListener("click", () => {
      document.getElementById("modalProfile")?.classList.add("hidden");
      showView("syncKey");
      renderSyncKeySetupView();
    });

    document.getElementById("btnOpenProfile").addEventListener("click", () => {
      document.getElementById("txtProfileName").textContent = state.session?.nomeCompleto || "Oficial de Justiça";
      document.getElementById("txtProfileEmail").textContent = state.session?.email || "—";
      document.getElementById("txtProfileFolder").textContent = "Sincronização: 🔒 E2EE (AES-256-GCM)";
      document.getElementById("modalProfile").classList.remove("hidden");
    });

    document.getElementById("btnCloseProfile").addEventListener("click", () => {
      document.getElementById("modalProfile").classList.add("hidden");
    });

    document.getElementById("btnLogout").addEventListener("click", () => {
      document.getElementById("modalProfile").classList.add("hidden");
      Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
      state.session = null;
      state.syncE2eeKey = "";
      state.mandados = [];
      state.diligencias = {};
      state.selectedMandado = null;
      renderApp();
    });

    const inputSearch = document.getElementById("inputSearchMandados");
    const btnClear = document.getElementById("btnClearSearch");
    inputSearch.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      btnClear.classList.toggle("hidden", !state.searchQuery);
      renderMandadosView();
    });
    btnClear.addEventListener("click", () => {
      state.searchQuery = "";
      inputSearch.value = "";
      btnClear.classList.add("hidden");
      renderMandadosView();
    });

    document.getElementById("btnDetailBack").addEventListener("click", () => {
      state.selectedMandado = null;
      renderApp();
    });

    window.addEventListener("popstate", () => {
      if (state.selectedMandado) {
        state.selectedMandado = null;
        renderApp();
      }
    });

    document.getElementById("inputDetailEndereco").addEventListener("input", () => {
      autoAjustarAlturaEnderecoDetail();
      const endOrig = String(state.selectedMandado?.endereco || "").trim();
      const endAtual = document.getElementById("inputDetailEndereco").value.trim();
      document.getElementById("btnRestoreEndereco").classList.toggle("hidden", !endOrig || endAtual === endOrig);
      document.getElementById("btnDetailMaps").classList.toggle("hidden", !endAtual);
    });

    document.getElementById("btnRestoreEndereco").addEventListener("click", () => {
      document.getElementById("inputDetailEndereco").value = state.selectedMandado?.endereco || "";
      state.detailState.latitude = null;
      state.detailState.longitude = null;
      renderDetailView();
    });

    document.getElementById("chkIncludeCoords").addEventListener("change", (e) => {
      state.includeCoordinates = Boolean(e.target.checked);
      localStorage.setItem(STORAGE_KEYS.includeCoords, state.includeCoordinates ? "true" : "false");
    });

    document.getElementById("btnCaptureGps").addEventListener("click", async () => {
      const btn = document.getElementById("btnCaptureGps");
      const errEl = document.getElementById("detailError");
      errEl.classList.add("hidden");
      btn.disabled = true;
      btn.textContent = "Capturando GPS...";
      try {
        const loc = await captureCurrentGps();
        state.detailState.latitude = loc.latitude;
        state.detailState.longitude = loc.longitude;
        let finalAddr = loc.formattedAddress;
        if (state.includeCoordinates) {
          finalAddr = `${finalAddr} (coordenadas ${formatCoordinatesDms(loc.latitude, loc.longitude)})`;
        }
        document.getElementById("inputDetailEndereco").value = finalAddr;
        renderDetailView();
      } catch (err) {
        errEl.textContent = err.message || "Erro ao capturar GPS.";
        errEl.classList.remove("hidden");
      } finally {
        btn.disabled = false;
        btn.textContent = "📍 Localização GPS";
      }
    });

    document.getElementById("btnDetailMaps").addEventListener("click", () => {
      openMapsDialog(document.getElementById("inputDetailEndereco").value);
    });

    document.getElementById("btnResultPositiva").addEventListener("click", () => {
      state.detailState.resultado = "positiva";
      document.getElementById("detailError").classList.add("hidden");
      renderDetailView();
    });

    document.getElementById("btnResultNegativa").addEventListener("click", () => {
      state.detailState.resultado = "negativa";
      document.getElementById("inputNaPessoaDe").value = "";
      document.getElementById("detailError").classList.add("hidden");
      renderDetailView();
    });

    document.getElementById("btnSaveDiligencia").addEventListener("click", salvarDiligenciaAtual);

    document.getElementById("btnNovaTentativa").addEventListener("click", () => {
      state.detailState.tentativaIdEditando = null;
      state.detailState.manualDateTimeEdited = false;
      state.detailState.resultado = "";
      const parts = parseIsoToDateTimeParts("");
      document.getElementById("inputDetailDate").value = parts.date;
      document.getElementById("inputDetailTime").value = parts.time;
      document.getElementById("inputNaPessoaDe").value = "";
      document.getElementById("inputAnotacoes").value = "";
      document.getElementById("detailError").classList.add("hidden");
      renderDetailView();
    });

    const marcarDataHoraManual = () => {
      state.detailState.manualDateTimeEdited = true;
    };
    document.getElementById("inputDetailDate").addEventListener("input", marcarDataHoraManual);
    document.getElementById("inputDetailTime").addEventListener("input", marcarDataHoraManual);
    document.getElementById("inputDetailDate").addEventListener("change", marcarDataHoraManual);
    document.getElementById("inputDetailTime").addEventListener("change", marcarDataHoraManual);

    setInterval(syncLiveDetailClock, 1000);
    let _lastVisibilitySyncAt = 0;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        syncLiveDetailClock();
        if (state.session && state.syncE2eeKey && !state.selectedMandado) {
          renderMandadosView();
          const agora = Date.now();
          if (!state.isSyncing && agora - _lastVisibilitySyncAt > 4000) {
            _lastVisibilitySyncAt = agora;
            syncWithSupabaseVault();
          }
        }
      }
    });

    // Modal Maps
    document.getElementById("btnMapsUseOriginal").addEventListener("click", () => {
      document.getElementById("inputMapsAddress").value = _mapsRawAddress;
    });
    document.getElementById("btnMapsCancel").addEventListener("click", () => {
      document.getElementById("modalMaps").classList.add("hidden");
    });
    document.getElementById("btnMapsOpenLocation").addEventListener("click", () => {
      const addr = document.getElementById("inputMapsAddress").value.trim();
      document.getElementById("modalMaps").classList.add("hidden");
      if (addr) openExternalMaps(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`);
    });
    document.getElementById("btnMapsTraceRoute").addEventListener("click", () => {
      const addr = document.getElementById("inputMapsAddress").value.trim();
      document.getElementById("modalMaps").classList.add("hidden");
      if (addr) openExternalMaps(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}`);
    });
  }

  // =========================================================================
  // INICIALIZAÇÃO
  // =========================================================================

  bindEvents();
  renderApp();

  if (state.session && state.syncE2eeKey) {
    syncWithSupabaseVault();
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => { });
  }
})();

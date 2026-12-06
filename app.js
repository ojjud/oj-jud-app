(() => {
  "use strict";

  const SUPABASE_URL = "https://rtxeounfqqlakyksaprm.supabase.co";
  const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ0eGVvdW5mcXFsYWt5a3NhcHJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA0NTg1NzAsImV4cCI6MjEwNjAzNDU3MH0.WN1icUjxqlo1WaL9le3uKD3qzmHh_q3j9IIF2ExLklI";

  // Client ID OAuth (Aplicativo da Web) do Google Cloud Console para o PWA.
  // Pode ser preenchido aqui no código ou configurado na tela de conexão do Drive.
  const DEFAULT_GOOGLE_WEB_CLIENT_ID = "801990574583-lu1qjrqhpguportqhei4l763slasctkj.apps.googleusercontent.com";
  const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
  const FILE_EXT_TO_APP = "sincroniza_ext_para_app.json";
  const FILE_APP_TO_EXT = "sincroniza_app_para_ext.json";

  const STORAGE_KEYS = {
    session: "ojjud_pwa_session",
    driveCfg: "ojjud_pwa_drive_cfg",
    mandados: "ojjud_pwa_mandados",
    diligencias: "ojjud_pwa_diligencias",
    includeCoords: "ojjud_pwa_include_coords",
    googleToken: "ojjud_pwa_google_token",
    googleClientId: "ojjud_pwa_google_client_id"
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
    } catch {}
  }

  const state = {
    session: readJson(STORAGE_KEYS.session, null),
    driveConfig: readJson(STORAGE_KEYS.driveCfg, null),
    mandados: (readJson(STORAGE_KEYS.mandados, {}) || {}).mandados || [],
    diligencias: (readJson(STORAGE_KEYS.diligencias, {}) || {}).diligencias || {},
    includeCoordinates: localStorage.getItem(STORAGE_KEYS.includeCoords) === "true",
    googleToken: readJson(STORAGE_KEYS.googleToken, null),
    googleClientId: localStorage.getItem(STORAGE_KEYS.googleClientId) || DEFAULT_GOOGLE_WEB_CLIENT_ID,
    selectedMandado: null,
    searchQuery: "",
    selectedBadgeFilter: null,
    folderStack: [{ id: "root", name: "Meu Drive" }],
    driveFolders: [],
    isSyncing: false,
    detailState: {
      resultado: "",
      tentativaIdEditando: null,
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
    let txt = String(raw)
      .replace(/\bTELEFONE\s*:?[^,;\n-]*/gi, "")
      .replace(/\bE-?mail\s*:?\s*\S+/gi, "")
      .replace(/\([^)]*\)/g, "")
      .replace(/\b\d+\s*[º°oªa]?\s*(andar|pavimento|piso)\b/gi, "")
      .replace(/\b(edif[ií]cio|ed\.?|condom[ií]nio|cond\.?|pal[áa]cio|torre|centro\s+empresarial)\b[^,;\n-]*/gi, "")
      .replace(/\b(apartamento|apto\.?|ap\.?|sala|cj\.?|conjunto|bloco|bl\.?|loja|galp[ãa]o|quadra|qd\.?|lote|lt\.?|casa)\b\s*[\w\d\-./]*/gi, "")
      .replace(/\b(s\/n|sn|sem\s+n[úu]mero)\b/gi, "")
      .replace(/\bCEP\s*:?\s*\d{2}[.\s]?\d{3}[-.\s]?\d{3}\b/gi, "");

    txt = txt
      .replace(/[,\s]*-[,\s-]*/g, " - ")
      .replace(/,\s*,+/g, ",")
      .replace(/\s{2,}/g, " ")
      .replace(/^[,\-\s]+|[,\-\s]+$/g, "");

    return txt || String(raw).trim();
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
  // GOOGLE DRIVE OAUTH2 (REDIRECT PARA ANDROID & SAFARI IOS) + API V3
  // =========================================================================

  function captureOAuthRedirectHash() {
    const hash = window.location.hash || "";
    if (!hash.includes("access_token=")) return;
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const token = params.get("access_token");
    const expiresIn = Number(params.get("expires_in") || "3600");
    if (token) {
      state.googleToken = {
        accessToken: token,
        expiresAtMs: Date.now() + Math.max(60, expiresIn - 60) * 1000
      };
      writeJson(STORAGE_KEYS.googleToken, state.googleToken);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  function hasValidGoogleToken() {
    return Boolean(state.googleToken?.accessToken && Date.now() < (state.googleToken.expiresAtMs || 0));
  }

  function startGoogleDriveOAuth(promptConsent = false) {
    const clientId = (document.getElementById("inputGoogleClientId")?.value || state.googleClientId || "").trim();
    if (!clientId) {
      const box = document.getElementById("boxClientIdConfig");
      if (box) box.classList.remove("hidden");
      throw new Error("Informe o Google OAuth Web Client ID para conectar ao Google Drive.");
    }
    state.googleClientId = clientId;
    localStorage.setItem(STORAGE_KEYS.googleClientId, clientId);

    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_type", "token");
    authUrl.searchParams.set("scope", DRIVE_SCOPE);
    authUrl.searchParams.set("include_granted_scopes", "true");
    if (promptConsent) authUrl.searchParams.set("prompt", "consent select_account");

    window.location.href = authUrl.toString();
  }

  async function driveFetch(url, options = {}) {
    if (!hasValidGoogleToken()) {
      const err = new Error("Sessão do Google Drive expirada. Conecte novamente.");
      err.code = "DRIVE_AUTH_REQUIRED";
      throw err;
    }
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", `Bearer ${state.googleToken.accessToken}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      state.googleToken = null;
      writeJson(STORAGE_KEYS.googleToken, null);
      const err = new Error("Permissão do Google Drive expirada. Toque para reconectar.");
      err.code = "DRIVE_AUTH_REQUIRED";
      throw err;
    }
    return res;
  }

  async function listDriveFolders(queryName = "", parentId = "root") {
    const baseQuery = "mimeType='application/vnd.google-apps.folder' and trashed=false";
    const q = queryName.trim()
      ? `${baseQuery} and name contains '${queryName.trim().replace(/'/g, "\\'")}'`
      : `${baseQuery} and '${parentId}' in parents`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&orderBy=name&pageSize=100`;

    const folders = [];
    if (!queryName.trim() && parentId === "root") {
      try {
        const qDet = encodeURIComponent(`name = '${FILE_EXT_TO_APP}' and trashed = false`);
        const rDet = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${qDet}&fields=files(id,parents)&pageSize=5`);
        if (rDet.ok) {
          const dDet = await rDet.json();
          const parentDetected = dDet.files?.[0]?.parents?.[0];
          if (parentDetected) {
            const rFol = await driveFetch(`https://www.googleapis.com/drive/v3/files/${parentDetected}?fields=id,name`);
            if (rFol.ok) {
              const fObj = await rFol.json();
              folders.push({ id: parentDetected, name: `${fObj.name || "Pasta OJ-JUD"} (detectada automaticamente)` });
            }
          }
        }
      } catch {}
    }

    const resp = await driveFetch(url);
    if (!resp.ok) throw new Error(`Erro ao listar pastas do Drive (${resp.status}).`);
    const data = await resp.json();
    for (const f of data.files || []) {
      if (f.id && f.name && !folders.some((x) => x.id === f.id)) {
        folders.push({ id: f.id, name: f.name });
      }
    }
    return folders;
  }

  async function findFileIdInFolder(folderId, fileName) {
    const q = `'${folderId}' in parents and name = '${fileName}' and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=5`;
    const resp = await driveFetch(url);
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.files?.[0]?.id || null;
  }

  async function downloadFileJson(fileId) {
    const resp = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
    if (!resp.ok) throw new Error(`Falha ao baixar arquivo do Drive (${resp.status}).`);
    return resp.json();
  }

  async function uploadDiligenciasMerged(folderId, localDiligencias, atualizadoEmIso, keysToDelete = []) {
    const existingId = await findFileIdInFolder(folderId, FILE_APP_TO_EXT);
    let remoteMap = {};
    if (existingId) {
      try {
        const remotePayload = await downloadFileJson(existingId);
        remoteMap = remotePayload?.diligencias || {};
      } catch {
        remoteMap = {};
      }
    }

    const merged = { ...remoteMap };
    for (const delKey of keysToDelete) {
      delete merged[delKey];
    }
    for (const [key, val] of Object.entries(localDiligencias)) {
      merged[key] = { ...val, pendenteEnvio: false };
    }

    const payload = {
      versao: 1,
      atualizadoEm: atualizadoEmIso,
      diligencias: merged
    };
    const jsonStr = JSON.stringify(payload, null, 2);

    if (existingId) {
      const resp = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: jsonStr
      });
      if (!resp.ok) throw new Error(`Falha ao atualizar arquivo no Drive (${resp.status}).`);
    } else {
      const boundary = "ojjud_pwa_boundary_" + Date.now();
      const metadata = JSON.stringify({
        name: FILE_APP_TO_EXT,
        mimeType: "application/json",
        parents: [folderId]
      });
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${jsonStr}\r\n--${boundary}--`;
      const resp = await driveFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body
      });
      if (!resp.ok) throw new Error(`Falha ao criar arquivo no Drive (${resp.status}).`);
    }

    return merged;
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
          } catch {}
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
    drive: document.getElementById("viewDriveSetup"),
    mandados: document.getElementById("viewMandados"),
    detail: document.getElementById("viewDetail")
  };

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
    if (!state.driveConfig || !hasValidGoogleToken()) {
      showView("drive");
      renderDriveSetupView();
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

  function renderDriveSetupView() {
    const connected = hasValidGoogleToken();
    document.getElementById("boxConnectGoogle").classList.toggle("hidden", connected);
    document.getElementById("boxDriveBrowser").classList.toggle("hidden", !connected);
    document.getElementById("btnDriveCancelSetup").classList.toggle("hidden", !state.driveConfig);
    document.getElementById("inputGoogleClientId").value = state.googleClientId || "";
    if (!state.googleClientId) {
      document.getElementById("boxClientIdConfig").classList.remove("hidden");
    }

    const current = state.folderStack[state.folderStack.length - 1];
    document.getElementById("txtDriveBreadcrumb").textContent = state.folderStack.map((f) => f.name).join(" / ");
    document.getElementById("btnDriveBackFolder").classList.toggle("hidden", state.folderStack.length <= 1);
    const btnUseCur = document.getElementById("btnUseCurrentFolder");
    const q = document.getElementById("inputSearchDriveFolder").value.trim();
    btnUseCur.classList.toggle("hidden", current.id === "root" || Boolean(q));
    btnUseCur.textContent = `✓ Usar esta pasta (${current.name})`;

    if (connected && state.driveFolders.length === 0) {
      loadFoldersUi(q, current.id);
    } else {
      renderDriveFolderList();
    }
  }

  async function loadFoldersUi(queryName = "", parentId = "root") {
    const loading = document.getElementById("driveLoading");
    const errEl = document.getElementById("driveError");
    loading.classList.remove("hidden");
    errEl.classList.add("hidden");
    try {
      state.driveFolders = await listDriveFolders(queryName, parentId);
      renderDriveFolderList();
    } catch (e) {
      errEl.textContent = e.message || "Erro ao listar pastas do Drive.";
      errEl.classList.remove("hidden");
      if (e.code === "DRIVE_AUTH_REQUIRED") {
        renderApp();
      }
    } finally {
      loading.classList.add("hidden");
    }
  }

  function renderDriveFolderList() {
    const listEl = document.getElementById("listDriveFolders");
    listEl.innerHTML = "";
    for (const folder of state.driveFolders) {
      const card = document.createElement("div");
      card.className = "folder-card";
      card.innerHTML = `<span class="folder-name">📁 ${escapeHtml(folder.name)}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-outline";
      btn.textContent = "Usar";
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectDriveFolder(folder);
      });
      card.appendChild(btn);
      card.addEventListener("click", () => {
        document.getElementById("inputSearchDriveFolder").value = "";
        state.folderStack.push(folder);
        state.driveFolders = [];
        renderDriveSetupView();
      });
      listEl.appendChild(card);
    }
  }

  function selectDriveFolder(folder) {
    state.driveConfig = { folderId: folder.id, folderName: folder.name };
    writeJson(STORAGE_KEYS.driveCfg, state.driveConfig);
    renderApp();
    syncWithDrive();
  }

  async function syncWithDrive() {
    const folderId = state.driveConfig?.folderId;
    if (!folderId || state.isSyncing) return;
    if (!hasValidGoogleToken()) {
      renderApp();
      return;
    }

    state.isSyncing = true;
    const progressEl = document.getElementById("syncProgress");
    const errEl = document.getElementById("txtMandadosError");
    const statusEl = document.getElementById("txtMandadosStatus");
    if (progressEl) progressEl.classList.remove("hidden");
    if (errEl) errEl.classList.add("hidden");

    try {
      const hasPending = Object.values(state.diligencias).some((d) => d && d.pendenteEnvio);
      if (hasPending) {
        const nowIso = toLocalIsoOffset(
          new Date().toISOString().slice(0, 10),
          new Date().toTimeString().slice(0, 5)
        );
        const merged = await uploadDiligenciasMerged(folderId, state.diligencias, nowIso);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: merged });
      }

      const fileId = await findFileIdInFolder(folderId, FILE_EXT_TO_APP);
      if (!fileId) {
        throw new Error(`Arquivo ${FILE_EXT_TO_APP} ainda não encontrado nesta pasta.`);
      }
      const payload = await downloadFileJson(fileId);
      state.mandados = Array.isArray(payload?.mandados) ? payload.mandados : [];
      writeJson(STORAGE_KEYS.mandados, payload);
      if (statusEl) statusEl.textContent = `${state.mandados.length} mandado(s) sincronizado(s).`;
      renderMandadosView();
    } catch (e) {
      if (errEl) {
        errEl.textContent = e.message || "Erro ao sincronizar com o Google Drive.";
        errEl.classList.remove("hidden");
      }
      if (e.code === "DRIVE_AUTH_REQUIRED") {
        renderApp();
      }
    } finally {
      state.isSyncing = false;
      if (progressEl) progressEl.classList.add("hidden");
    }
  }

  function renderMandadosView() {
    document.getElementById("txtMandadosFolder").textContent = `Drive: ${state.driveConfig?.folderName || "—"}`;
    const statusEl = document.getElementById("txtMandadosStatus");
    if (!statusEl.textContent) {
      statusEl.textContent = `${state.mandados.length} mandado(s) sincronizado(s).`;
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
      const btnAll = document.createElement("button");
      btnAll.type = "button";
      btnAll.className = `filter-chip ${state.selectedBadgeFilter === null ? "active" : ""}`;
      if (state.selectedBadgeFilter === null) {
        btnAll.style.background = "#1e40af";
        btnAll.style.color = "#fff";
      }
      btnAll.textContent = "Todos";
      btnAll.addEventListener("click", () => {
        state.selectedBadgeFilter = null;
        renderMandadosView();
      });
      rowChips.appendChild(btnAll);

      for (const b of badges) {
        const isSel = state.selectedBadgeFilter && state.selectedBadgeFilter.toUpperCase() === b.badgeLabel.toUpperCase();
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `filter-chip ${isSel ? "active" : ""}`;
        chip.textContent = b.badgeLabel;
        if (isSel) {
          chip.style.background = b.badgeCor || "#1e40af";
          chip.style.color = b.badgeCorTexto || "#ffffff";
        }
        chip.addEventListener("click", () => {
          state.selectedBadgeFilter = isSel ? null : b.badgeLabel;
          renderMandadosView();
        });
        rowChips.appendChild(chip);
      }
    } else {
      rowChips.classList.add("hidden");
    }

    // Lista filtrada
    const qNorm = normalizeText(state.searchQuery);
    const badgeNorm = state.selectedBadgeFilter ? state.selectedBadgeFilter.trim().toUpperCase() : null;
    const filtrados = state.mandados.filter((item) => {
      const matchBadge = !badgeNorm || String(item.badgeLabel || "").trim().toUpperCase() === badgeNorm;
      const matchText = !qNorm ||
        normalizeText(item.destinatario).includes(qNorm) ||
        normalizeText(item.endereco).includes(qNorm) ||
        normalizeText(item.numeroProcesso).includes(qNorm) ||
        normalizeText(item.badgeLabel).includes(qNorm);
      return matchBadge && matchText;
    });

    const listEl = document.getElementById("listMandados");
    listEl.innerHTML = "";
    if (filtrados.length === 0) {
      listEl.innerHTML = `<p class="hint-text" style="text-align:center;margin-top:32px;">${
        state.mandados.length === 0
          ? "Nenhum mandado sincronizado ainda. Abra o painel do PJe no computador."
          : "Nenhum mandado encontrado para o filtro atual."
      }</p>`;
      return;
    }

    for (const item of filtrados) {
      const reg = findDiligenciaForMandado(state.diligencias, item);
      const card = document.createElement("div");
      card.className = "mandado-card";

      const main = document.createElement("div");
      main.className = "mandado-card-main";

      if (item.badgeLabel) {
        const pill = document.createElement("span");
        pill.className = "badge-pill";
        pill.textContent = item.badgeLabel;
        pill.style.backgroundColor = item.badgeCor || "#1e40af";
        pill.style.color = item.badgeCorTexto || "#ffffff";
        main.appendChild(pill);
      }

      const nome = document.createElement("div");
      nome.className = "mandado-nome";
      nome.textContent = item.destinatario || "Destinatário não informado";
      main.appendChild(nome);

      const docFmt = formatarDocumentoComRotulo(item.documento);
      if (docFmt) {
        const docEl = document.createElement("div");
        docEl.className = "mandado-doc";
        docEl.textContent = docFmt;
        main.appendChild(docEl);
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

      const procEl = document.createElement("div");
      procEl.className = "mandado-proc";
      procEl.textContent = `Processo: ${item.numeroProcesso || "Não informado"}`;
      main.appendChild(procEl);

      card.appendChild(main);

      if (reg && (reg.resultado === "positiva" || reg.resultado === "negativa")) {
        const chip = document.createElement("span");
        chip.className = `status-chip ${reg.resultado}`;
        chip.textContent = reg.resultado === "positiva" ? "Positiva" : "Negativa";
        card.appendChild(chip);
      }

      card.addEventListener("click", () => openMandadoDetail(item));
      listEl.appendChild(card);
    }
  }

  function openMandadoDetail(item) {
    state.selectedMandado = item;
    const reg = findDiligenciaForMandado(state.diligencias, item);
    state.detailState = {
      resultado: "",
      tentativaIdEditando: null,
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

  function renderDetailView() {
    const item = state.selectedMandado;
    if (!item) return;

    document.getElementById("txtDetailProcesso").textContent = item.numeroProcesso || "Não informado";
    const badgeSlot = document.getElementById("slotDetailBadge");
    badgeSlot.innerHTML = item.badgeLabel
      ? `<span class="badge-pill" style="background:${escapeHtml(item.badgeCor || "#1e40af")};color:${escapeHtml(item.badgeCorTexto || "#fff")};">${escapeHtml(item.badgeLabel)}</span>`
      : "";

    document.getElementById("txtDetailDestinatario").textContent = item.destinatario || "Não informado";
    const docEl = document.getElementById("txtDetailDocumento");
    const docFmt = formatarDocumentoComRotulo(item.documento);
    docEl.textContent = docFmt;
    docEl.classList.toggle("hidden", !docFmt);

    const endAtual = document.getElementById("inputDetailEndereco").value.trim();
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
      btnDel.className = "icon-btn";
      btnDel.title = "Excluir diligência";
      btnDel.textContent = "🗑️";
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
    const novaTent = {
      id: idTentativa,
      resultado: res,
      naPessoaDe,
      anotacoes,
      endereco: endNovo,
      enderecoFoiAlterado: foiAlterado,
      latitude: state.detailState.latitude,
      longitude: state.detailState.longitude,
      dataHoraDiligencia: dataIso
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
      tentativas: listaBase,
      pendenteEnvio: true
    };

    const nowIso = toLocalIsoOffset(new Date().toISOString().slice(0, 10), new Date().toTimeString().slice(0, 5));
    writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: state.diligencias });

    const btnSave = document.getElementById("btnSaveDiligencia");
    btnSave.disabled = true;
    try {
      if (state.driveConfig?.folderId && hasValidGoogleToken()) {
        const merged = await uploadDiligenciasMerged(state.driveConfig.folderId, state.diligencias, nowIso, chavesRemover);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: merged });
        okEl.textContent = "Diligência registrada e salva no Google Drive!";
      } else {
        okEl.textContent = "Salvo localmente. Será enviado ao Drive quando conectar.";
      }
    } catch {
      okEl.textContent = "Salvo localmente. Será enviado ao Drive quando houver internet.";
    } finally {
      btnSave.disabled = false;
      okEl.classList.remove("hidden");
    }

    // Limpa campos para possível nova tentativa mantendo na mesma tela
    state.detailState.tentativaIdEditando = null;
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

    if (state.driveConfig?.folderId && hasValidGoogleToken()) {
      try {
        const merged = await uploadDiligenciasMerged(state.driveConfig.folderId, state.diligencias, nowIso, keysToDelete);
        state.diligencias = merged;
        writeJson(STORAGE_KEYS.diligencias, { versao: 1, atualizadoEm: nowIso, diligencias: merged });
      } catch {}
    }
  }

  // =========================================================================
  // MODAL GOOGLE MAPS & PERFIL
  // =========================================================================

  let _mapsRawAddress = "";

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

    document.getElementById("btnConnectGoogleDrive").addEventListener("click", () => {
      const errEl = document.getElementById("driveError");
      errEl.classList.add("hidden");
      try {
        startGoogleDriveOAuth(true);
      } catch (e) {
        errEl.textContent = e.message;
        errEl.classList.remove("hidden");
      }
    });

    document.getElementById("btnDriveBackFolder").addEventListener("click", () => {
      if (state.folderStack.length > 1) {
        state.folderStack.pop();
        state.driveFolders = [];
        document.getElementById("inputSearchDriveFolder").value = "";
        renderDriveSetupView();
      }
    });

    document.getElementById("btnDriveCancelSetup").addEventListener("click", () => {
      if (state.driveConfig && hasValidGoogleToken()) {
        showView("mandados");
        renderMandadosView();
      }
    });

    document.getElementById("btnUseCurrentFolder").addEventListener("click", () => {
      const cur = state.folderStack[state.folderStack.length - 1];
      if (cur && cur.id !== "root") selectDriveFolder(cur);
    });

    let driveSearchTimer = null;
    document.getElementById("inputSearchDriveFolder").addEventListener("input", (e) => {
      if (driveSearchTimer) clearTimeout(driveSearchTimer);
      const q = e.target.value;
      driveSearchTimer = setTimeout(() => {
        const cur = state.folderStack[state.folderStack.length - 1];
        loadFoldersUi(q, cur.id);
      }, 300);
    });

    document.getElementById("btnSyncMandados").addEventListener("click", syncWithDrive);
    document.getElementById("btnChangeFolder").addEventListener("click", () => {
      state.folderStack = [{ id: "root", name: "Meu Drive" }];
      state.driveFolders = [];
      showView("drive");
      renderDriveSetupView();
    });

    document.getElementById("btnOpenProfile").addEventListener("click", () => {
      document.getElementById("txtProfileName").textContent = state.session?.nomeCompleto || "Oficial de Justiça";
      document.getElementById("txtProfileEmail").textContent = state.session?.email || "—";
      document.getElementById("txtProfileFolder").textContent = `Pasta Drive: ${state.driveConfig?.folderName || "—"}`;
      document.getElementById("modalProfile").classList.remove("hidden");
    });

    document.getElementById("btnCloseProfile").addEventListener("click", () => {
      document.getElementById("modalProfile").classList.add("hidden");
    });

    document.getElementById("btnLogout").addEventListener("click", () => {
      document.getElementById("modalProfile").classList.add("hidden");
      Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
      state.session = null;
      state.driveConfig = null;
      state.mandados = [];
      state.diligencias = {};
      state.googleToken = null;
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
      state.detailState.resultado = "";
      const parts = parseIsoToDateTimeParts("");
      document.getElementById("inputDetailDate").value = parts.date;
      document.getElementById("inputDetailTime").value = parts.time;
      document.getElementById("inputNaPessoaDe").value = "";
      document.getElementById("inputAnotacoes").value = "";
      document.getElementById("detailError").classList.add("hidden");
      renderDetailView();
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

  captureOAuthRedirectHash();
  bindEvents();
  renderApp();

  if (state.session && state.driveConfig && hasValidGoogleToken()) {
    syncWithDrive();
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
})();

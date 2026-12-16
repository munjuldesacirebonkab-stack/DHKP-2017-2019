(function () {
  "use strict";

  const db = window.PBB_DATABASE;
  if (!db || !Array.isArray(db.records)) {
    document.body.innerHTML =
      '<div style="padding:32px;font-family:sans-serif"><h2>Database belum dimuat</h2><p>Pastikan file <code>data/pbb-data.js</code> berada di folder yang sama.</p></div>';
    return;
  }

  const STORAGE_KEY = "pbb_munjul_luas_overrides_v1";
  const MUTASI_STORAGE_KEY = "pbb_munjul_mutasi_v1";
  const GAS_URL_STORAGE_KEY = "pbb_munjul_gas_url_v1";

  function loadJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (Array.isArray(fallback)) return Array.isArray(parsed) ? parsed : fallback;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJsonStorage(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  function loadOverrides() {
    return loadJsonStorage(STORAGE_KEY, {});
  }

  function saveOverrides(map) {
    saveJsonStorage(STORAGE_KEY, map);
  }

  function loadMutasiList() {
    return loadJsonStorage(MUTASI_STORAGE_KEY, []);
  }

  function saveMutasiList(list) {
    saveJsonStorage(MUTASI_STORAGE_KEY, list);
  }

  function buildRecordSearchText(r) {
    return [
      r.nama,
      r.nop,
      r.nopFmt,
      r.blokUrut,
      `${r.blok} ${r.urut}`,
      r.kolektor,
      r.wilayah,
      r.luas !== null ? String(r.luas) : "",
      String(r.tahun),
      r.sheet,
      r.lunas
    ]
      .join(" ")
      .toLowerCase();
  }

  const overrides = loadOverrides();
  const byId = new Map();
  const byNop = new Map();
  const compareByNop = new Map();
  let allRecords = [];
  let compareRowsAll = [];

  function buildCompareRow(p) {
    const nama2017 = p.r2017 ? p.r2017.nama : "";
    const nama2019 = p.r2019 ? p.r2019.nama : "";
    const pajak2017 = p.r2017 ? p.r2017.ketetapan : null;
    const pajak2019 = p.r2019 ? p.r2019.ketetapan : null;
    const selisih = pajak2017 !== null && pajak2019 !== null ? pajak2019 - pajak2017 : null;
    const kol2017 = p.r2017 ? (p.r2017.kolektor || "-") : "-";
    const kol2019 = p.r2019 ? (p.r2019.kolektor || "-") : "-";

    let statusDiff = "BOTH";
    if (!p.r2017 && p.r2019) statusDiff = "ONLY_2019";
    else if (p.r2017 && !p.r2019) statusDiff = "ONLY_2017";

    const searchText = [
      p.nop,
      p.nopFmt,
      p.blokUrut,
      `${p.blok} ${p.urut}`,
      nama2017,
      nama2019,
      kol2017,
      kol2019
    ]
      .join(" ")
      .toLowerCase();

    return {
      ...p,
      nama2017,
      nama2019,
      pajak2017,
      pajak2019,
      selisih,
      kol2017,
      kol2019,
      statusDiff,
      pajakChanged: statusDiff === "BOTH" && pajak2017 !== pajak2019,
      namaChanged: statusDiff === "BOTH" && nama2017.trim().toUpperCase() !== nama2019.trim().toUpperCase(),
      searchText
    };
  }

  function hydrateBaseRecords(rawRecords, applyOverrides) {
    byId.clear();
    byNop.clear();
    compareByNop.clear();

    allRecords = (rawRecords || []).map((r) => {
      const blok = String(r.blok || "").padStart(3, "0");
      const urut = String(r.urut || "").padStart(4, "0");
      const blokUrut = `${blok}-${urut}`;
      const ov = applyOverrides ? overrides[r.id] : null;
      const baseLuas = r.luas === undefined ? null : r.luas;
      const baseWilayah = r.wilayah || "";
      const baseKol = r.kolektor || "";

      const hasLuasOv = Boolean(ov && baseLuas === null && (ov.luas !== undefined || ov.wilayah !== undefined));
      const hasKolOv = Boolean(ov && ov.kolektor !== undefined && ov.kolektor !== baseKol);
      const luasVal = hasLuasOv && ov.luas !== undefined ? ov.luas : baseLuas;
      const wilayahVal = hasLuasOv && ov.wilayah !== undefined ? ov.wilayah : baseWilayah;
      const kolektorVal = hasKolOv ? ov.kolektor : baseKol;
      const isLuasEdited = baseLuas === null && (luasVal !== baseLuas || wilayahVal !== baseWilayah);
      const isKolektorEdited = kolektorVal !== baseKol;

      const rec = {
        ...r,
        blok,
        urut,
        origLuas: baseLuas,
        origWilayah: baseWilayah,
        origKolektor: baseKol,
        luas: luasVal,
        wilayah: wilayahVal,
        kolektor: kolektorVal,
        isLuasEdited,
        isKolektorEdited,
        isEdited: isLuasEdited || isKolektorEdited,
        blokUrut,
        kolektorLabel: kolektorVal || "(Tanpa Kolektor)",
        searchText: "",
        nopLower: String(r.nop || "").toLowerCase()
      };
      rec.searchText = buildRecordSearchText(rec);
      byId.set(rec.id, rec);
      return rec;
    });

    for (const r of allRecords) {
      let pair = byNop.get(r.nop);
      if (!pair) {
        pair = { nop: r.nop, nopFmt: r.nopFmt, blok: r.blok, urut: r.urut, blokUrut: r.blokUrut, r2017: null, r2019: null };
        byNop.set(r.nop, pair);
      }
      if (r.tahun === 2017) pair.r2017 = r;
      else if (r.tahun === 2019) pair.r2019 = r;
    }

    compareRowsAll = Array.from(byNop.values()).map((p) => {
      const row = buildCompareRow(p);
      compareByNop.set(p.nop, row);
      return row;
    });
  }

  hydrateBaseRecords(db.records, true);

  function refreshCompareRow(nop) {
    const pair = byNop.get(nop);
    const target = compareByNop.get(nop);
    if (!pair || !target) return;
    Object.assign(target, buildCompareRow(pair));
  }

  const mutasiList = loadMutasiList();
  const mutasiBySourceId = new Map();
  const mutasiById = new Map();
  let mutasiResultRecords = [];
  let effectiveRecords = allRecords;

  function formatNopFlexible(raw) {
    const clean = String(raw || "").replace(/\D/g, "");
    if (clean.length === 18) {
      return `${clean.slice(0, 2)}.${clean.slice(2, 4)}.${clean.slice(4, 7)}.${clean.slice(7, 10)}.${clean.slice(10, 13)}-${clean.slice(13, 17)}.${clean.slice(17, 18)}`;
    }
    return String(raw || "").trim();
  }

  function buildMutasiSearchText(m) {
    const parts = [
      m.sourceNop,
      m.sourceNopFmt,
      `${m.sourceBlok}-${m.sourceUrut}`,
      m.sourceNama,
      m.kolektorAsal,
      m.jenis,
      m.tanggalMutasi,
      m.nomorBerkas,
      m.catatan,
      m.sisaInduk ? m.sisaInduk.nama : "",
      m.sisaInduk ? m.sisaInduk.kolektor : ""
    ];
    for (const p of m.penerima || []) {
      parts.push(p.nama, p.kolektor, p.nopBaru, p.keterangan);
    }
    return parts.filter(Boolean).join(" ").toLowerCase();
  }

  function rebuildMutasiIndexes() {
    mutasiBySourceId.clear();
    mutasiById.clear();
    mutasiResultRecords = [];

    for (const m of mutasiList) {
      m.searchText = buildMutasiSearchText(m);
      mutasiById.set(m.id, m);
      if (!mutasiBySourceId.has(m.sourceId)) mutasiBySourceId.set(m.sourceId, []);
      mutasiBySourceId.get(m.sourceId).push(m);

      (m.penerima || []).forEach((p, idx) => {
        const nopClean = String(p.nopBaru || "").replace(/\D/g, "");
        const nopVal = nopClean.length === 18 ? nopClean : m.sourceNop;
        const nopFmtVal = p.nopBaru ? formatNopFlexible(p.nopBaru) : m.sourceNopFmt;
        const blokUrut = `${m.sourceBlok}-${m.sourceUrut}`;
        const ketParts = [];
        if (p.keterangan) ketParts.push(p.keterangan);
        ketParts.push(`Asal: ${m.sourceNama}`);
        const rec = {
          id: `${m.id}-p-${idx}`,
          isMutasiResult: true,
          mutasiId: m.id,
          mutasiJenis: m.jenis,
          mutasiTanggal: m.tanggalMutasi,
          sourceId: m.sourceId,
          sourceNop: m.sourceNop,
          sourceNopFmt: m.sourceNopFmt,
          sourceNama: m.sourceNama,
          sheet: "MUTASI",
          tahun: m.sourceTahun,
          no: idx + 1,
          row: 0,
          nop: nopVal,
          nopFmt: nopFmtVal,
          blok: m.sourceBlok,
          urut: m.sourceUrut,
          blokUrut,
          nama: p.nama,
          ketetapan: typeof p.ketetapan === "number" ? p.ketetapan : 0,
          origLuas: p.luas ?? null,
          origWilayah: ketParts.join(" • "),
          origKolektor: p.kolektor || "",
          luas: p.luas ?? null,
          wilayah: ketParts.join(" • "),
          kolektor: p.kolektor || "",
          kolektorLabel: p.kolektor || "(Tanpa Kolektor)",
          isLuasEdited: false,
          isKolektorEdited: false,
          isEdited: false,
          lunas: "",
          nopLower: nopVal.toLowerCase(),
          searchText: ""
        };
        rec.searchText = buildRecordSearchText(rec) + " mutasi " + m.jenis.toLowerCase() + " " + m.sourceNop.toLowerCase();
        mutasiResultRecords.push(rec);
      });
    }

    effectiveRecords = allRecords.concat(mutasiResultRecords);
  }

  rebuildMutasiIndexes();

  // State UI
  const state = {
    mode: "records", // "records" | "compare" | "mutasi"
    query: "",
    tahun: "ALL",
    blok: "ALL",
    kolektor: "ALL",
    lunas: "ALL",
    diff: "ALL",
    mutasiJenis: "ALL",
    nominal: "ALL",
    luasFilter: "ALL",
    sortKey: "nop",
    sortDir: "asc",
    csortKey: "nop",
    csortDir: "asc",
    page: 1,
    pageSize: 50,
    filteredRecords: [],
    filteredCompare: [],
    filteredMutasi: []
  };

  // DOM refs
  const el = {
    searchInput: document.getElementById("searchInput"),
    btnClearSearch: document.getElementById("btnClearSearch"),
    btnResetFilters: document.getElementById("btnResetFilters"),
    filterTahun: document.getElementById("filterTahun"),
    filterBlok: document.getElementById("filterBlok"),
    filterKolektor: document.getElementById("filterKolektor"),
    filterLunas: document.getElementById("filterLunas"),
    filterDiff: document.getElementById("filterDiff"),
    filterMutasiJenis: document.getElementById("filterMutasiJenis"),
    filterNominal: document.getElementById("filterNominal"),
    filterLuas: document.getElementById("filterLuas"),
    wrapFilterLunas: document.getElementById("wrapFilterLunas"),
    wrapFilterDiff: document.getElementById("wrapFilterDiff"),
    wrapFilterMutasiJenis: document.getElementById("wrapFilterMutasiJenis"),
    wrapFilterLuas: document.getElementById("wrapFilterLuas"),

    kpiCountLabel: document.getElementById("kpiCountLabel"),
    kpiCount: document.getElementById("kpiCount"),
    kpiCountSub: document.getElementById("kpiCountSub"),
    kpiSumLabel: document.getElementById("kpiSumLabel"),
    kpiSum: document.getElementById("kpiSum"),
    kpiSumSub: document.getElementById("kpiSumSub"),
    kpiAvgLabel: document.getElementById("kpiAvgLabel"),
    kpiAvg: document.getElementById("kpiAvg"),
    kpiAvgSub: document.getElementById("kpiAvgSub"),
    kpiFourthLabel: document.getElementById("kpiFourthLabel"),
    kpiFourth: document.getElementById("kpiFourth"),
    kpiFourthSub: document.getElementById("kpiFourthSub"),

    tabRecords: document.getElementById("tabRecords"),
    tabCompare: document.getElementById("tabCompare"),
    tabMutasi: document.getElementById("tabMutasi"),
    badgeRecords: document.getElementById("badgeRecords"),
    badgeCompare: document.getElementById("badgeCompare"),
    badgeMutasi: document.getElementById("badgeMutasi"),
    btnBackupJson: document.getElementById("btnBackupJson"),
    btnRestoreJson: document.getElementById("btnRestoreJson"),
    restoreFileInput: document.getElementById("restoreFileInput"),
    mutasiMenuBar: document.getElementById("mutasiMenuBar"),
    mutasiDropdown: document.getElementById("mutasiDropdown"),
    btnMenuMutasi: document.getElementById("btnMenuMutasi"),
    mutasiDropdownMenu: document.getElementById("mutasiDropdownMenu"),
    pageSizeSelect: document.getElementById("pageSizeSelect"),
    recordsTableWrap: document.getElementById("recordsTableWrap"),
    compareTableWrap: document.getElementById("compareTableWrap"),
    mutasiTableWrap: document.getElementById("mutasiTableWrap"),
    recordsTbody: document.getElementById("recordsTbody"),
    compareTbody: document.getElementById("compareTbody"),
    mutasiTbody: document.getElementById("mutasiTbody"),
    emptyState: document.getElementById("emptyState"),
    paginationBar: document.getElementById("paginationBar"),
    paginationInfo: document.getElementById("paginationInfo"),
    pageIndicator: document.getElementById("pageIndicator"),
    btnFirstPage: document.getElementById("btnFirstPage"),
    btnPrevPage: document.getElementById("btnPrevPage"),
    btnNextPage: document.getElementById("btnNextPage"),
    btnLastPage: document.getElementById("btnLastPage"),

    printSummaryLine: document.getElementById("printSummaryLine"),
    sheetsStatusPill: document.getElementById("sheetsStatusPill"),
    btnSyncSheets: document.getElementById("btnSyncSheets"),
    btnSheetsConfig: document.getElementById("btnSheetsConfig"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    btnPrint: document.getElementById("btnPrint"),
    btnRekap: document.getElementById("btnRekap"),

    sheetsModal: document.getElementById("sheetsModal"),
    btnCloseSheets: document.getElementById("btnCloseSheets"),
    gasUrlInput: document.getElementById("gasUrlInput"),
    btnTestGas: document.getElementById("btnTestGas"),
    btnPullSheets: document.getElementById("btnPullSheets"),
    btnPushSheets: document.getElementById("btnPushSheets"),
    btnDisconnectGas: document.getElementById("btnDisconnectGas"),
    sheetsModalStatus: document.getElementById("sheetsModalStatus"),

    detailModal: document.getElementById("detailModal"),
    detailModalTitle: document.getElementById("detailModalTitle"),
    detailModalNop: document.getElementById("detailModalNop"),
    detailModalBody: document.getElementById("detailModalBody"),
    btnCopyDetailNop: document.getElementById("btnCopyDetailNop"),
    btnCloseDetail: document.getElementById("btnCloseDetail"),
    kolektorDatalist: document.getElementById("kolektorDatalist"),

    rekapModal: document.getElementById("rekapModal"),
    rekapModalBody: document.getElementById("rekapModalBody"),
    btnCloseRekap: document.getElementById("btnCloseRekap"),
    mutasiModal: document.getElementById("mutasiModal"),
    mutasiModalTitle: document.getElementById("mutasiModalTitle"),
    mutasiModalSub: document.getElementById("mutasiModalSub"),
    mutasiModalBody: document.getElementById("mutasiModalBody"),
    btnCloseMutasi: document.getElementById("btnCloseMutasi"),
    mutasiDetailModal: document.getElementById("mutasiDetailModal"),
    mutasiDetailTitle: document.getElementById("mutasiDetailTitle"),
    mutasiDetailSub: document.getElementById("mutasiDetailSub"),
    mutasiDetailBody: document.getElementById("mutasiDetailBody"),
    btnPrintMutasiDetail: document.getElementById("btnPrintMutasiDetail"),
    btnCloseMutasiDetail: document.getElementById("btnCloseMutasiDetail"),
    toast: document.getElementById("toast")
  };

  // Format helpers
  const numFmt = new Intl.NumberFormat("id-ID");
  function formatRp(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "-";
    return "Rp " + numFmt.format(Math.round(val));
  }

  function formatNum(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "-";
    return numFmt.format(val);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightText(text, tokens) {
    const raw = String(text ?? "");
    if (!tokens.length || !raw) return escapeHtml(raw);
    const escapedTokens = tokens
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .filter(Boolean);
    if (!escapedTokens.length) return escapeHtml(raw);
    const re = new RegExp(`(${escapedTokens.join("|")})`, "gi");
    let out = "";
    let lastIdx = 0;
    for (const m of raw.matchAll(re)) {
      const idx = m.index ?? 0;
      if (idx > lastIdx) out += escapeHtml(raw.slice(lastIdx, idx));
      out += `<mark class="hl">${escapeHtml(m[0])}</mark>`;
      lastIdx = idx + m[0].length;
    }
    if (lastIdx < raw.length) out += escapeHtml(raw.slice(lastIdx));
    return out;
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 2400);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} disalin: ${text}`);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast(`${label} disalin: ${text}`);
    }
  }

  function refreshKolektorOptions() {
    const prev = el.filterKolektor.value || "ALL";
    const kolektors = Array.from(new Set(effectiveRecords.map((r) => r.kolektor).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, "id")
    );

    el.filterKolektor.innerHTML = '<option value="ALL">Semua Kolektor</option>';
    el.kolektorDatalist.innerHTML = "";

    for (const k of kolektors) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = k;
      el.filterKolektor.appendChild(opt);

      const dOpt = document.createElement("option");
      dOpt.value = k;
      el.kolektorDatalist.appendChild(dOpt);
    }

    const emptyOpt = document.createElement("option");
    emptyOpt.value = "__EMPTY__";
    emptyOpt.textContent = "(Tanpa Kolektor)";
    el.filterKolektor.appendChild(emptyOpt);

    if (prev === "ALL" || prev === "__EMPTY__" || kolektors.includes(prev)) {
      el.filterKolektor.value = prev;
    } else {
      el.filterKolektor.value = "ALL";
      state.kolektor = "ALL";
    }
  }

  // Populate dropdowns
  function initDropdowns() {
    const bloks = Array.from(new Set(allRecords.map((r) => r.blok))).sort();
    for (const b of bloks) {
      const opt = document.createElement("option");
      opt.value = b;
      opt.textContent = `Blok ${b}`;
      el.filterBlok.appendChild(opt);
    }

    refreshKolektorOptions();
  }

  function parseNominalRange(val) {
    if (val === "ALL") return null;
    const [min, max] = val.split("-").map(Number);
    return { min, max };
  }

  function parseQuery(raw) {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) return { tokens: [], digitsOnly: "" };
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const stripped = trimmed.replace(/[.\-\s]/g, "");
    const digitsOnly = /^\d+$/.test(stripped) ? stripped : "";
    return { tokens, digitsOnly };
  }

  function applyFilters() {
    const q = parseQuery(state.query);
    const nomRange = parseNominalRange(state.nominal);

    // Filter daftar records
    const filteredRec = [];
    for (const r of effectiveRecords) {
      if (state.tahun === "MUTASI") {
        if (!r.isMutasiResult) continue;
      } else if (state.tahun !== "ALL") {
        if (r.isMutasiResult || String(r.tahun) !== state.tahun) continue;
      }
      if (state.blok !== "ALL" && r.blok !== state.blok) continue;
      if (state.kolektor !== "ALL") {
        if (state.kolektor === "__EMPTY__") {
          if (r.kolektor !== "") continue;
        } else if (r.kolektor !== state.kolektor) {
          continue;
        }
      }
      if (state.lunas === "LUNAS" && !r.lunas) continue;
      if (state.lunas === "BELUM" && r.lunas) continue;
      if (state.luasFilter === "EMPTY_LUAS" && r.luas !== null) continue;
      if (state.luasFilter === "HAS_LUAS" && r.luas === null) continue;
      if (state.luasFilter === "MANUAL_EDITED" && !r.isEdited) continue;
      if (state.luasFilter === "HAS_MUTASI" && !r.isMutasiResult && !mutasiBySourceId.has(r.id)) continue;
      if (nomRange && (r.ketetapan < nomRange.min || r.ketetapan > nomRange.max)) continue;

      if (q.tokens.length) {
        let match = true;
        if (q.digitsOnly && r.nopLower.includes(q.digitsOnly)) {
          match = true;
        } else {
          for (const t of q.tokens) {
            const tClean = t.replace(/[.\-]/g, "");
            if (!r.searchText.includes(t) && !(tClean.length >= 4 && /^\d+$/.test(tClean) && r.nopLower.includes(tClean))) {
              match = false;
              break;
            }
          }
        }
        if (!match) continue;
      }
      filteredRec.push(r);
    }

    // Sort records
    const dir = state.sortDir === "asc" ? 1 : -1;
    filteredRec.sort((a, b) => {
      const k = state.sortKey;
      let va = a[k];
      let vb = b[k];
      if (k === "luas") {
        va = va ?? -1;
        vb = vb ?? -1;
      }
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va ?? "").localeCompare(String(vb ?? ""), "id") * dir;
    });
    state.filteredRecords = filteredRec;

    // Filter compare rows
    const filteredCmp = [];
    for (const c of compareRowsAll) {
      if (state.blok !== "ALL" && c.blok !== state.blok) continue;
      if (state.kolektor !== "ALL") {
        const k17 = c.r2017 ? c.r2017.kolektor : null;
        const k19 = c.r2019 ? c.r2019.kolektor : null;
        if (state.kolektor === "__EMPTY__") {
          if (k17 !== "" && k19 !== "") continue;
        } else if (k17 !== state.kolektor && k19 !== state.kolektor) {
          continue;
        }
      }
      if (state.diff === "BOTH" && c.statusDiff !== "BOTH") continue;
      if (state.diff === "PAJAK_CHANGED" && !c.pajakChanged) continue;
      if (state.diff === "NAMA_CHANGED" && !c.namaChanged) continue;
      if (state.diff === "ONLY_2019" && c.statusDiff !== "ONLY_2019") continue;
      if (state.diff === "ONLY_2017" && c.statusDiff !== "ONLY_2017") continue;

      if (nomRange) {
        const refVal = c.pajak2019 ?? c.pajak2017 ?? 0;
        if (refVal < nomRange.min || refVal > nomRange.max) continue;
      }

      if (q.tokens.length) {
        let match = true;
        if (q.digitsOnly && c.nop.includes(q.digitsOnly)) {
          match = true;
        } else {
          for (const t of q.tokens) {
            const tClean = t.replace(/[.\-]/g, "");
            if (!c.searchText.includes(t) && !(tClean.length >= 4 && /^\d+$/.test(tClean) && c.nop.includes(tClean))) {
              match = false;
              break;
            }
          }
        }
        if (!match) continue;
      }
      filteredCmp.push(c);
    }

    const cdir = state.csortDir === "asc" ? 1 : -1;
    filteredCmp.sort((a, b) => {
      const k = state.csortKey;
      let va = a[k];
      let vb = b[k];
      if (k === "pajak2017" || k === "pajak2019" || k === "selisih") {
        va = va ?? -999999999;
        vb = vb ?? -999999999;
        return (va - vb) * cdir;
      }
      return String(va ?? "").localeCompare(String(vb ?? ""), "id") * cdir;
    });
    state.filteredCompare = filteredCmp;

    // Filter mutasi list
    const filteredMut = [];
    for (const m of mutasiList) {
      if (state.blok !== "ALL" && m.sourceBlok !== state.blok) continue;
      if (state.mutasiJenis !== "ALL" && m.jenis !== state.mutasiJenis) continue;
      if (state.kolektor !== "ALL") {
        const kols = [m.kolektorAsal, m.sisaInduk ? m.sisaInduk.kolektor : "", ...(m.penerima || []).map((p) => p.kolektor || "")];
        if (state.kolektor === "__EMPTY__") {
          if (!kols.some((x) => x === "")) continue;
        } else if (!kols.includes(state.kolektor)) {
          continue;
        }
      }
      if (nomRange && (m.ketetapanAsal < nomRange.min || m.ketetapanAsal > nomRange.max)) continue;

      if (q.tokens.length) {
        let match = true;
        if (q.digitsOnly && m.sourceNop.toLowerCase().includes(q.digitsOnly)) {
          match = true;
        } else {
          for (const t of q.tokens) {
            const tClean = t.replace(/[.\-]/g, "");
            if (!m.searchText.includes(t) && !(tClean.length >= 4 && /^\d+$/.test(tClean) && m.sourceNop.includes(tClean))) {
              match = false;
              break;
            }
          }
        }
        if (!match) continue;
      }
      filteredMut.push(m);
    }
    state.filteredMutasi = filteredMut;

    // Reset button visibility
    const hasFilter =
      state.query.trim() !== "" ||
      state.tahun !== "ALL" ||
      state.blok !== "ALL" ||
      state.kolektor !== "ALL" ||
      state.lunas !== "ALL" ||
      state.diff !== "ALL" ||
      state.mutasiJenis !== "ALL" ||
      state.nominal !== "ALL" ||
      state.luasFilter !== "ALL";
    el.btnResetFilters.classList.toggle("hidden", !hasFilter);
    el.btnClearSearch.classList.toggle("hidden", state.query === "");

    el.badgeRecords.textContent = formatNum(filteredRec.length);
    el.badgeCompare.textContent = formatNum(filteredCmp.length);
    el.badgeMutasi.textContent = formatNum(filteredMut.length);

    render();
  }

  function updateKPIs() {
    if (state.mode === "records") {
      const list = state.filteredRecords;
      let sumDhkp = 0;
      let sumMutasi = 0;
      let cnt17 = 0;
      let cnt19 = 0;
      let cntMut = 0;
      let lunasCnt = 0;
      let lunasSum = 0;
      for (const r of list) {
        if (r.isMutasiResult) {
          cntMut++;
          sumMutasi += r.ketetapan;
          continue;
        }
        sumDhkp += r.ketetapan;
        if (r.tahun === 2017) {
          cnt17++;
          if (r.lunas) {
            lunasCnt++;
            lunasSum += r.ketetapan;
          }
        } else {
          cnt19++;
        }
      }
      const sum = state.tahun === "MUTASI" ? sumMutasi : sumDhkp;
      const baseCount = state.tahun === "MUTASI" ? cntMut : cnt17 + cnt19;
      const avg = baseCount ? Math.round(sum / baseCount) : 0;

      el.kpiCountLabel.textContent = "Objek Pajak Ditemukan";
      el.kpiCount.textContent = formatNum(list.length);
      el.kpiCountSub.textContent =
        cntMut > 0
          ? `2017: ${formatNum(cnt17)} • 2019: ${formatNum(cnt19)} • Mutasi: ${formatNum(cntMut)}`
          : `2017: ${formatNum(cnt17)} • 2019: ${formatNum(cnt19)}`;

      el.kpiSumLabel.textContent = state.tahun === "MUTASI" ? "Total Ketetapan Mutasi" : "Total Ketetapan PBB";
      el.kpiSum.textContent = formatRp(sum);
      el.kpiSumSub.textContent =
        cntMut > 0 && state.tahun !== "MUTASI"
          ? "Dihitung dari DHKP asli (tanpa hitung ganda mutasi)"
          : list.length === allRecords.length
          ? "Seluruh database 2017 & 2019"
          : "Sesuai hasil filter aktif";

      el.kpiAvgLabel.textContent = "Rata-Rata Ketetapan";
      el.kpiAvg.textContent = formatRp(avg);
      el.kpiAvgSub.textContent = "Per objek pajak SPPT";

      el.kpiFourthLabel.textContent = "Lunas Tercatat (2017)";
      el.kpiFourth.textContent = formatNum(lunasCnt);
      el.kpiFourthSub.textContent = lunasCnt ? formatRp(lunasSum) : "Tidak ada tanggal lunas di filter ini";

      el.printSummaryLine.textContent = `Mode Daftar Data | Total: ${formatNum(list.length)} objek pajak | Ketetapan: ${formatRp(sum)}`;
    } else if (state.mode === "compare") {
      const list = state.filteredCompare;
      let sum17 = 0;
      let sum19 = 0;
      let both = 0;
      let changed = 0;
      for (const c of list) {
        if (c.pajak2017 !== null) sum17 += c.pajak2017;
        if (c.pajak2019 !== null) sum19 += c.pajak2019;
        if (c.statusDiff === "BOTH") both++;
        if (c.pajakChanged) changed++;
      }
      const delta = sum19 - sum17;

      el.kpiCountLabel.textContent = "NOP Unik Ditemukan";
      el.kpiCount.textContent = formatNum(list.length);
      el.kpiCountSub.textContent = `Ada di kedua tahun: ${formatNum(both)}`;

      el.kpiSumLabel.textContent = "Total Ketetapan 2017";
      el.kpiSum.textContent = formatRp(sum17);
      el.kpiSumSub.textContent = "Akumulasi NOP pada sheet 2017";

      el.kpiAvgLabel.textContent = "Total Ketetapan 2019";
      el.kpiAvg.textContent = formatRp(sum19);
      el.kpiAvgSub.textContent = "Akumulasi NOP pada sheet 2019";

      el.kpiFourthLabel.textContent = "Selisih 2017 -> 2019";
      el.kpiFourth.textContent = (delta > 0 ? "+" : "") + formatRp(delta);
      el.kpiFourthSub.textContent = `${formatNum(changed)} NOP berubah nominal`;

      el.printSummaryLine.textContent = `Mode Perbandingan NOP | Total: ${formatNum(list.length)} NOP | 2017: ${formatRp(sum17)} | 2019: ${formatRp(sum19)}`;
    } else {
      const list = state.filteredMutasi;
      let cntPart = 0;
      let cntFull = 0;
      let sumAsal = 0;
      let cntPenerima = 0;
      let sumLuasMutasi = 0;
      for (const m of list) {
        if (m.jenis === "SEBAGIAN") cntPart++;
        else cntFull++;
        sumAsal += m.ketetapanAsal || 0;
        for (const p of m.penerima || []) {
          cntPenerima++;
          if (typeof p.luas === "number") sumLuasMutasi += p.luas;
        }
      }

      el.kpiCountLabel.textContent = "Total Catatan Mutasi";
      el.kpiCount.textContent = formatNum(list.length);
      el.kpiCountSub.textContent = `Sebagian: ${formatNum(cntPart)} • Keseluruhan: ${formatNum(cntFull)}`;

      el.kpiSumLabel.textContent = "Total Ketetapan Induk";
      el.kpiSum.textContent = formatRp(sumAsal);
      el.kpiSumSub.textContent = "Nilai ketetapan objek sebelum mutasi";

      el.kpiAvgLabel.textContent = "Total Penerima Baru";
      el.kpiAvg.textContent = formatNum(cntPenerima);
      el.kpiAvgSub.textContent = "Jumlah pihak penerima / pecahan";

      el.kpiFourthLabel.textContent = "Total Luas Dialihkan";
      el.kpiFourth.textContent = `${formatNum(Math.round(sumLuasMutasi * 100) / 100)} m²`;
      el.kpiFourthSub.textContent = "Akumulasi luas dari catatan mutasi";

      el.printSummaryLine.textContent = `Mode Data Mutasi PBB | Total: ${formatNum(list.length)} mutasi (${cntPart} sebagian, ${cntFull} keseluruhan)`;
    }
  }

  function updateSortIndicators() {
    document.querySelectorAll("th.sortable").forEach((th) => {
      const ind = th.querySelector(".sort-ind");
      const key = th.dataset.sort;
      ind.textContent = key === state.sortKey ? (state.sortDir === "asc" ? "▲" : "▼") : "";
    });
    document.querySelectorAll("th.csortable").forEach((th) => {
      const ind = th.querySelector(".sort-ind");
      const key = th.dataset.csort;
      ind.textContent = key === state.csortKey ? (state.csortDir === "asc" ? "▲" : "▼") : "";
    });
  }

  function render() {
    updateKPIs();
    updateSortIndicators();

    const activeList =
      state.mode === "records"
        ? state.filteredRecords
        : state.mode === "compare"
        ? state.filteredCompare
        : state.filteredMutasi;
    const total = activeList.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * state.pageSize;
    const endIdx = Math.min(total, startIdx + state.pageSize);
    const pageItems = activeList.slice(startIdx, endIdx);
    const qTokens = parseQuery(state.query).tokens;

    el.emptyState.classList.toggle("hidden", total > 0);
    el.paginationBar.classList.toggle("hidden", total === 0);
    if (total === 0) {
      const emptyTitleEl = el.emptyState.querySelector(".empty-title");
      const emptySubEl = el.emptyState.querySelector(".empty-sub");
      if (state.mode === "mutasi" && mutasiList.length === 0) {
        if (emptyTitleEl) emptyTitleEl.textContent = "Belum ada catatan mutasi PBB";
        if (emptySubEl) {
          emptySubEl.textContent =
            'Klik menu "Mutasi" di atas lalu pilih "Mutasi Sebagian" atau "Mutasi Keseluruhan" untuk mengambil data dari PBB 2017 atau 2019.';
        }
      } else {
        if (emptyTitleEl) emptyTitleEl.textContent = "Tidak ada data yang cocok dengan pencarian Anda";
        if (emptySubEl) emptySubEl.textContent = "Coba kurangi filter, periksa ejaan nama, atau masukkan sebagian digit NOP / Blok.";
      }
    }

    if (state.mode === "records") {
      el.recordsTableWrap.classList.remove("hidden");
      el.compareTableWrap.classList.add("hidden");
      el.mutasiTableWrap.classList.add("hidden");

      if (!pageItems.length) {
        el.recordsTbody.innerHTML = "";
      } else {
        el.recordsTbody.innerHTML = pageItems
          .map((r) => {
            if (r.isMutasiResult) {
              const badgeLabel = r.mutasiJenis === "KESELURUHAN" ? "Mutasi Penuh" : "Pecahan";
              const yearPill = `<span class="pill pill-mutasi-result" title="Dari ${escapeHtml(r.sourceNopFmt)} (${r.tahun})">${badgeLabel}</span>`;
              const luasCell = r.luas !== null ? `${formatNum(r.luas)} m&sup2;` : "-";
              const ketCell = r.wilayah ? `<div class="luas-cell-wrap">${luasCell !== "-" ? `<span>${luasCell}</span>` : ""}<span class="pill pill-muted">${highlightText(r.wilayah, qTokens)}</span></div>` : luasCell;
              const kolCell = r.kolektor ? highlightText(r.kolektor, qTokens) : '<span class="pill pill-muted">Kosong</span>';
              const statusCell = `<span class="pill ${r.mutasiJenis === "KESELURUHAN" ? "pill-mutasi-full" : "pill-mutasi-part"}">Mutasi ${escapeHtml(r.mutasiTanggal || "")}</span>`;

              return `
                <tr data-mutasi-detail="${escapeHtml(r.mutasiId)}" data-nop="${escapeHtml(r.nop)}">
                  <td>${yearPill}</td>
                  <td class="nop-cell">${highlightText(r.nopFmt, qTokens)}</td>
                  <td class="num-cell">${highlightText(r.blokUrut, qTokens)}</td>
                  <td class="name-cell">${highlightText(r.nama, qTokens)}</td>
                  <td class="num-cell text-right"><strong>${r.ketetapan ? formatRp(r.ketetapan) : "-"}</strong></td>
                  <td class="num-cell text-right">${ketCell}</td>
                  <td>${kolCell}</td>
                  <td>${statusCell}</td>
                  <td class="no-print text-center">
                    <div class="row-actions">
                      <button type="button" class="btn btn-sm btn-mutasi-view" data-mutasi-id="${escapeHtml(r.mutasiId)}">Lihat Mutasi</button>
                      <button type="button" class="btn btn-sm btn-copy" data-nop="${escapeHtml(r.nop)}" title="Salin NOP">Salin</button>
                    </div>
                  </td>
                </tr>
              `;
            }

            const yearPill =
              r.tahun === 2017
                ? '<span class="pill pill-2017">2017</span>'
                : '<span class="pill pill-2019">2019</span>';

            let luasOrNote = "";
            const luasParts = [];
            if (r.luas !== null) {
              luasParts.push(`<span>${formatNum(r.luas)} m&sup2;</span>`);
            }
            if (r.wilayah) {
              luasParts.push(`<span class="pill pill-muted">${highlightText(r.wilayah, qTokens)}</span>`);
            }
            if (!luasParts.length) {
              luasParts.push('<span class="pill pill-muted">-</span>');
            }
            if (r.isLuasEdited) {
              luasParts.push('<span class="pill pill-manual" title="Diisi manual">Isian</span>');
            }
            if (r.origLuas === null) {
              const btnLabel = r.luas === null && !r.isLuasEdited ? "+ Isi" : "Ubah";
              luasParts.push(
                `<button type="button" class="btn-inline-fill no-print" data-id="${escapeHtml(r.id)}" data-nop="${escapeHtml(r.nop)}" data-focus="luas" title="Isi atau ubah luas / keterangan">${btnLabel}</button>`
              );
            }
            luasOrNote = `<div class="luas-cell-wrap">${luasParts.join("")}</div>`;

            const kolParts = [];
            if (r.kolektor) {
              kolParts.push(`<span>${highlightText(r.kolektor, qTokens)}</span>`);
            } else {
              kolParts.push('<span class="pill pill-muted">Kosong</span>');
            }
            if (r.isKolektorEdited) {
              kolParts.push('<span class="pill pill-manual" title="Kolektor diubah manual">Isian</span>');
            }
            kolParts.push(
              `<button type="button" class="btn-inline-fill no-print" data-id="${escapeHtml(r.id)}" data-nop="${escapeHtml(r.nop)}" data-focus="kolektor" title="Edit nama kolektor">${r.kolektor ? "Edit" : "+ Isi"}</button>`
            );
            const kolektorCell = `<div class="kolektor-cell-wrap">${kolParts.join("")}</div>`;

            const statusBadges = [];
            if (r.lunas) {
              statusBadges.push(`<span class="pill pill-lunas">Lunas ${escapeHtml(r.lunas)}</span>`);
            }
            const srcMutasi = mutasiBySourceId.get(r.id) || [];
            if (srcMutasi.length) {
              const fullMut = srcMutasi.find((m) => m.jenis === "KESELURUHAN");
              if (fullMut) {
                const targetName = (fullMut.penerima || []).map((p) => p.nama).join(", ");
                statusBadges.push(`<span class="pill pill-mutasi-full" title="Mutasi Penuh ke ${escapeHtml(targetName)}">Mutasi Penuh</span>`);
              } else {
                const totalPecahan = srcMutasi.reduce((acc, m) => acc + (m.penerima ? m.penerima.length : 0), 0);
                statusBadges.push(`<span class="pill pill-mutasi-part">Mutasi Sebagian (${totalPecahan})</span>`);
              }
            }
            const statusCell = statusBadges.length ? statusBadges.join(" ") : '<span class="pill pill-muted">-</span>';

            return `
              <tr data-id="${escapeHtml(r.id)}" data-nop="${escapeHtml(r.nop)}">
                <td>${yearPill}</td>
                <td class="nop-cell">${highlightText(r.nopFmt, qTokens)}</td>
                <td class="num-cell">${highlightText(r.blokUrut, qTokens)}</td>
                <td class="name-cell">${highlightText(r.nama, qTokens)}</td>
                <td class="num-cell text-right"><strong>${formatRp(r.ketetapan)}</strong></td>
                <td class="num-cell text-right">${luasOrNote}</td>
                <td>${kolektorCell}</td>
                <td>${statusCell}</td>
                <td class="no-print text-center">
                  <div class="row-actions">
                    <button type="button" class="btn btn-sm btn-mutasi" data-mutasi-src="${escapeHtml(r.id)}" title="Catat mutasi sebagian atau keseluruhan">Mutasi</button>
                    <button type="button" class="btn btn-sm btn-detail" data-id="${escapeHtml(r.id)}" data-nop="${escapeHtml(r.nop)}">Detail</button>
                    <button type="button" class="btn btn-sm btn-copy" data-nop="${escapeHtml(r.nop)}" title="Salin 18 digit NOP">Salin</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");
      }
    } else if (state.mode === "compare") {
      el.recordsTableWrap.classList.add("hidden");
      el.compareTableWrap.classList.remove("hidden");
      el.mutasiTableWrap.classList.add("hidden");

      if (!pageItems.length) {
        el.compareTbody.innerHTML = "";
      } else {
        el.compareTbody.innerHTML = pageItems
          .map((c) => {
            let selisihHtml = '<span class="pill pill-muted">-</span>';
            if (c.selisih !== null) {
              if (c.selisih > 0) {
                selisihHtml = `<span class="pill pill-up">+${formatRp(c.selisih)}</span>`;
              } else if (c.selisih < 0) {
                selisihHtml = `<span class="pill pill-down">${formatRp(c.selisih)}</span>`;
              } else {
                selisihHtml = '<span class="pill pill-muted">Tetap (0)</span>';
              }
            } else if (c.statusDiff === "ONLY_2019") {
              selisihHtml = '<span class="pill pill-2019">Baru 2019</span>';
            } else {
              selisihHtml = '<span class="pill pill-2017">Hanya 2017</span>';
            }

            return `
              <tr data-nop="${escapeHtml(c.nop)}">
                <td class="nop-cell">${highlightText(c.nopFmt, qTokens)}</td>
                <td class="num-cell">${highlightText(c.blokUrut, qTokens)}</td>
                <td class="name-cell">${c.nama2017 ? highlightText(c.nama2017, qTokens) : '<span class="pill pill-muted">Tidak ada</span>'}</td>
                <td class="name-cell">${c.nama2019 ? highlightText(c.nama2019, qTokens) : '<span class="pill pill-muted">Tidak ada</span>'}</td>
                <td class="num-cell text-right">${c.pajak2017 !== null ? formatRp(c.pajak2017) : "-"}</td>
                <td class="num-cell text-right">${c.pajak2019 !== null ? formatRp(c.pajak2019) : "-"}</td>
                <td class="num-cell text-right">${selisihHtml}</td>
                <td><span class="mono" style="font-size:12px">${escapeHtml(c.kol2017)} &rarr; ${escapeHtml(c.kol2019)}</span></td>
                <td class="no-print text-center">
                  <div class="row-actions">
                    <button type="button" class="btn btn-sm btn-detail" data-nop="${escapeHtml(c.nop)}">Detail</button>
                    <button type="button" class="btn btn-sm btn-copy" data-nop="${escapeHtml(c.nop)}">Salin</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");
      }
    } else {
      el.recordsTableWrap.classList.add("hidden");
      el.compareTableWrap.classList.add("hidden");
      el.mutasiTableWrap.classList.remove("hidden");

      if (!pageItems.length) {
        el.mutasiTbody.innerHTML = "";
      } else {
        el.mutasiTbody.innerHTML = pageItems
          .map((m) => {
            const jenisPill =
              m.jenis === "KESELURUHAN"
                ? '<span class="pill pill-mutasi-full">Keseluruhan</span>'
                : '<span class="pill pill-mutasi-part">Sebagian</span>';

            const penerimaSummary = (m.penerima || [])
              .map((p, idx) => {
                const lTxt = typeof p.luas === "number" ? ` (${formatNum(p.luas)} m&sup2;)` : "";
                const kTxt = typeof p.ketetapan === "number" ? ` • ${formatRp(p.ketetapan)}` : "";
                return `<div><strong>${idx + 1}. ${highlightText(p.nama, qTokens)}</strong>${lTxt}${kTxt}</div>`;
              })
              .join("");

            let luasSisaHtml = m.luasAsal !== null ? `${formatNum(m.luasAsal)} m&sup2;` : "-";
            if (m.jenis === "SEBAGIAN" && m.sisaInduk) {
              const sisaL = m.sisaInduk.luas !== null ? `${formatNum(m.sisaInduk.luas)} m&sup2;` : "-";
              luasSisaHtml += `<div style="font-size:11.5px;color:var(--text-muted)">Sisa induk: <strong>${sisaL}</strong></div>`;
            }

            return `
              <tr data-mutasi-detail="${escapeHtml(m.id)}">
                <td class="num-cell">${escapeHtml(m.tanggalMutasi || "-")}<div style="font-size:11px;color:var(--text-muted)">${escapeHtml(m.nomorBerkas || "")}</div></td>
                <td>${jenisPill}</td>
                <td class="nop-cell">${highlightText(m.sourceNopFmt, qTokens)}<div style="font-size:11px;color:var(--text-muted)">${escapeHtml(m.sourceSheet)}</div></td>
                <td class="name-cell">${highlightText(m.sourceNama, qTokens)}<div style="font-size:11px;color:var(--text-muted);font-weight:400">Kol: ${escapeHtml(m.kolektorAsal || "-")}</div></td>
                <td>${penerimaSummary}</td>
                <td class="num-cell text-right">${luasSisaHtml}</td>
                <td class="num-cell text-right"><strong>${formatRp(m.ketetapanAsal)}</strong></td>
                <td class="no-print text-center">
                  <div class="row-actions">
                    <button type="button" class="btn btn-sm btn-mutasi-view" data-mutasi-id="${escapeHtml(m.id)}">Detail / Cetak</button>
                    <button type="button" class="btn btn-sm btn-danger-sm btn-mutasi-del" data-mutasi-id="${escapeHtml(m.id)}">Hapus</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");
      }
    }

    el.paginationInfo.textContent =
      total > 0
        ? `Menampilkan ${formatNum(startIdx + 1)}–${formatNum(endIdx)} dari ${formatNum(total)} data`
        : "Menampilkan 0 data";
    el.pageIndicator.textContent = `Hal ${formatNum(state.page)} / ${formatNum(totalPages)}`;
    el.btnFirstPage.disabled = state.page <= 1;
    el.btnPrevPage.disabled = state.page <= 1;
    el.btnNextPage.disabled = state.page >= totalPages;
    el.btnLastPage.disabled = state.page >= totalPages;
  }

  function renderDetailCard(rec, labelYear, isSelected) {
    if (!rec) {
      return `
        <div class="detail-box">
          <div class="detail-box-head">
            <strong>Data ${labelYear}</strong>
            <span class="pill pill-muted">Tidak Tercatat</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--text-muted)">
            NOP ini tidak ditemukan pada sheet ${labelYear}.
          </p>
        </div>
      `;
    }
    const pillClass = rec.tahun === 2017 ? "pill-2017" : "pill-2019";
    const luasDisplay = rec.luas !== null ? `${formatNum(rec.luas)} m&sup2;` : "-";
    const luasFieldsHtml =
      rec.origLuas === null
        ? `
          <div class="edit-luas-fields">
            <div class="edit-field-group">
              <label>Luas (m&sup2;)</label>
              <input
                type="number"
                min="0"
                step="any"
                class="input-luas"
                placeholder="Contoh: 150"
                value="${rec.luas !== null ? rec.luas : ""}"
                aria-label="Luas meter persegi"
              />
            </div>
            <div class="edit-field-group">
              <label>Keterangan / Wilayah</label>
              <input
                type="text"
                class="input-ket"
                placeholder="Keterangan (opsional)"
                value="${escapeHtml(rec.wilayah)}"
                aria-label="Keterangan atau wilayah"
              />
            </div>
          </div>
        `
        : "";

    const editBoxHtml = `
      <div class="edit-luas-box" data-edit-id="${escapeHtml(rec.id)}">
        <div class="edit-luas-title">
          ${rec.origLuas === null ? "Edit Kolektor, Luas & Keterangan" : "Edit Nama Kolektor"}
        </div>
        <div class="edit-field-group">
          <label>Nama Kolektor</label>
          <input
            type="text"
            list="kolektorDatalist"
            class="input-kolektor"
            placeholder="Ketik atau pilih nama kolektor"
            value="${escapeHtml(rec.kolektor)}"
            aria-label="Nama kolektor"
          />
        </div>
        ${luasFieldsHtml}
        <div class="edit-luas-actions">
          <button type="button" class="btn btn-sm btn-save-luas" data-save-id="${escapeHtml(rec.id)}" data-nop="${escapeHtml(rec.nop)}">Simpan</button>
          ${
            rec.isEdited
              ? `<button type="button" class="btn btn-sm btn-ghost btn-reset-luas" data-reset-id="${escapeHtml(rec.id)}" data-nop="${escapeHtml(rec.nop)}">Reset Asli</button>`
              : ""
          }
        </div>
      </div>
    `;

    const recMutasi = mutasiBySourceId.get(rec.id) || [];
    const mutasiHistoryHtml = recMutasi.length
      ? `<div class="mutasi-list-card">
           <strong>Riwayat Mutasi (${recMutasi.length}):</strong>
           ${recMutasi
             .map((m) => {
               const lbl = m.jenis === "KESELURUHAN" ? "Mutasi Keseluruhan" : `Mutasi Sebagian (${(m.penerima || []).length} pecahan)`;
               const pNames = (m.penerima || []).map((p) => p.nama).join(", ");
               return `<div style="margin-top:4px;display:flex;justify-content:space-between;gap:8px;align-items:center">
                 <span>${escapeHtml(m.tanggalMutasi)} &bull; <strong>${lbl}</strong> &rarr; ${escapeHtml(pNames)}</span>
                 <button type="button" class="btn btn-sm btn-mutasi-view" data-mutasi-id="${escapeHtml(m.id)}">Lihat</button>
               </div>`;
             })
             .join("")}
         </div>`
      : "";

    return `
      <div class="detail-box ${isSelected ? "active-box" : ""}">
        <div class="detail-box-head">
          <strong>${escapeHtml(rec.sheet)} (Baris Excel #${rec.row})</strong>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="btn btn-sm btn-mutasi" data-mutasi-src="${escapeHtml(rec.id)}">Mutasi PBB</button>
            <span class="pill ${pillClass}">${rec.tahun}</span>
          </div>
        </div>
        <dl class="detail-dl">
          <dt>Nama WP</dt><dd>${escapeHtml(rec.nama)}</dd>
          <dt>Ketetapan PBB</dt><dd>${formatRp(rec.ketetapan)}</dd>
          <dt>Blok / Urut</dt><dd class="mono">${escapeHtml(rec.blok)} / ${escapeHtml(rec.urut)}</dd>
          <dt>Kolektor</dt><dd>${escapeHtml(rec.kolektor || "(Kosong)")}${rec.isKolektorEdited ? ' <span class="pill pill-manual">Isian</span>' : ""}</dd>
          ${rec.tahun === 2017
            ? `<dt>No. Urut Sheet</dt><dd>${rec.no}</dd>
               <dt>Luas Tanah</dt><dd>${luasDisplay}${rec.isLuasEdited ? ' <span class="pill pill-manual">Isian</span>' : ""}</dd>
               <dt>Keterangan</dt><dd>${escapeHtml(rec.wilayah || "-")}</dd>
               <dt>Lunas Dibayar</dt><dd>${rec.lunas ? `<span class="pill pill-lunas">${escapeHtml(rec.lunas)}</span>` : "-"}</dd>`
            : `<dt>Luas Tanah</dt><dd>${luasDisplay}${rec.isLuasEdited ? ' <span class="pill pill-manual">Isian</span>' : ""}</dd>
               <dt>Wilayah / Ket.</dt><dd>${escapeHtml(rec.wilayah || "-")}</dd>`
          }
        </dl>
        ${mutasiHistoryHtml}
        ${editBoxHtml}
      </div>
    `;
  }

  function openDetailModal(nop, selectedId, focusTarget) {
    const pair = byNop.get(nop);
    if (!pair) return;
    const primary = pair.r2019 || pair.r2017;
    el.detailModalTitle.textContent = primary ? primary.nama : "Detail Wajib Pajak";
    el.detailModalNop.textContent = `${pair.nopFmt}  |  NOP 18 Digit: ${pair.nop}`;
    el.btnCopyDetailNop.dataset.nop = pair.nop;

    let diffHtml = "";
    if (pair.r2017 && pair.r2019) {
      const d = pair.r2019.ketetapan - pair.r2017.ketetapan;
      const pct = pair.r2017.ketetapan > 0 ? ((d / pair.r2017.ketetapan) * 100).toFixed(1) : "0.0";
      const namaSama = pair.r2017.nama.trim().toUpperCase() === pair.r2019.nama.trim().toUpperCase();
      diffHtml = `
        <div class="diff-banner">
          <div>
            <strong>Perbandingan 2017 &rarr; 2019:</strong>
            ${d === 0 ? "Ketetapan PBB sama" : `Perubahan ketetapan <strong>${d > 0 ? "+" : ""}${formatRp(d)}</strong> (${d > 0 ? "+" : ""}${pct}%)`}
          </div>
          <div>
            Nama WP: ${namaSama ? '<span class="pill pill-muted">Sama</span>' : '<span class="pill pill-up">Berubah</span>'}
          </div>
        </div>
      `;
    }

    el.detailModalBody.innerHTML = `
      ${diffHtml}
      <div class="detail-grid">
        ${renderDetailCard(pair.r2017, "DHKP2017", selectedId && pair.r2017 && pair.r2017.id === selectedId)}
        ${renderDetailCard(pair.r2019, "DHKP2019", selectedId && pair.r2019 && pair.r2019.id === selectedId)}
      </div>
    `;
    el.detailModal.classList.remove("hidden");

    if (focusTarget && selectedId) {
      const selector = focusTarget === "kolektor" ? ".input-kolektor" : ".input-luas";
      const targetInput = el.detailModalBody.querySelector(`[data-edit-id="${CSS.escape(selectedId)}"] ${selector}`);
      if (targetInput) {
        targetInput.focus();
        targetInput.select();
      }
    }
  }

  function saveRecordEdit(id, nop) {
    const rec = byId.get(id);
    if (!rec) return;
    const box = el.detailModalBody.querySelector(`[data-edit-id="${CSS.escape(id)}"]`);
    if (!box) return;

    const kolInput = box.querySelector(".input-kolektor");
    const rawKol = kolInput ? kolInput.value.trim() : rec.kolektor;

    let parsedLuas = rec.origLuas;
    let rawKet = rec.origWilayah;
    if (rec.origLuas === null) {
      const luasInput = box.querySelector(".input-luas");
      const ketInput = box.querySelector(".input-ket");
      const rawLuas = luasInput ? luasInput.value.trim() : "";
      rawKet = ketInput ? ketInput.value.trim() : "";

      if (rawLuas !== "") {
        const n = Number(rawLuas);
        if (!Number.isFinite(n) || n < 0) {
          showToast("Nilai luas harus berupa angka 0 atau lebih");
          return;
        }
        parsedLuas = Math.round(n * 100) / 100;
      } else {
        parsedLuas = null;
      }
    }

    const isLuasEdited = rec.origLuas === null && (parsedLuas !== rec.origLuas || rawKet !== rec.origWilayah);
    const isKolektorEdited = rawKol !== rec.origKolektor;
    const isEdited = isLuasEdited || isKolektorEdited;

    if (!isEdited) {
      delete overrides[id];
      rec.luas = rec.origLuas;
      rec.wilayah = rec.origWilayah;
      rec.kolektor = rec.origKolektor;
    } else {
      overrides[id] = {
        luas: rec.origLuas === null ? parsedLuas : undefined,
        wilayah: rec.origLuas === null ? rawKet : undefined,
        kolektor: rawKol,
        updatedAt: new Date().toISOString()
      };
      rec.luas = parsedLuas;
      rec.wilayah = rawKet;
      rec.kolektor = rawKol;
    }

    rec.isLuasEdited = isLuasEdited;
    rec.isKolektorEdited = isKolektorEdited;
    rec.isEdited = isEdited;
    rec.kolektorLabel = rec.kolektor || "(Tanpa Kolektor)";
    rec.searchText = buildRecordSearchText(rec);

    saveOverrides(overrides);
    rebuildMutasiIndexes();
    refreshCompareRow(nop);
    refreshKolektorOptions();
    applyFilters();
    openDetailModal(nop, id, false);
    showToast(isEdited ? "Perubahan data berhasil disimpan" : "Data dikembalikan ke bawaan Excel");
    syncRecordToSheets(rec);
  }

  function resetRecordEdit(id, nop) {
    const rec = byId.get(id);
    if (!rec) return;
    delete overrides[id];
    rec.luas = rec.origLuas;
    rec.wilayah = rec.origWilayah;
    rec.kolektor = rec.origKolektor;
    rec.isLuasEdited = false;
    rec.isKolektorEdited = false;
    rec.isEdited = false;
    rec.kolektorLabel = rec.kolektor || "(Tanpa Kolektor)";
    rec.searchText = buildRecordSearchText(rec);

    saveOverrides(overrides);
    rebuildMutasiIndexes();
    refreshCompareRow(nop);
    refreshKolektorOptions();
    applyFilters();
    openDetailModal(nop, id, false);
    showToast("Data dikembalikan ke bawaan Excel");
    syncRecordToSheets(rec);
  }

  // ===== Fitur Mutasi PBB (Sebagian & Keseluruhan) =====
  let mutasiDraft = null;

  function createEmptyPenerima(defaultKolektor, defaultKetetapan) {
    return {
      nama: "",
      luas: "",
      ketetapan: defaultKetetapan !== null && defaultKetetapan !== undefined ? String(defaultKetetapan) : "",
      kolektor: defaultKolektor || "",
      nopBaru: "",
      keterangan: ""
    };
  }

  function applySourceToDraft(rec) {
    if (!mutasiDraft || !rec) return;
    mutasiDraft.sourceId = rec.id;
    mutasiDraft.pickerOpen = false;
    mutasiDraft.luasAsal = rec.luas !== null ? String(rec.luas) : "";
    mutasiDraft.sisaNama = rec.nama;
    mutasiDraft.sisaKetetapan = "";
    mutasiDraft.sisaKolektor = rec.kolektor || "";

    if (!mutasiDraft.fullPenerima || !mutasiDraft.fullPenerima.length) {
      mutasiDraft.fullPenerima = [createEmptyPenerima(rec.kolektor || "", rec.ketetapan)];
    } else if (mutasiDraft.fullPenerima.length === 1 && !mutasiDraft.fullPenerima[0].nama.trim()) {
      mutasiDraft.fullPenerima[0].luas = rec.luas !== null ? String(rec.luas) : "";
      mutasiDraft.fullPenerima[0].ketetapan = String(rec.ketetapan);
      mutasiDraft.fullPenerima[0].kolektor = rec.kolektor || "";
    }

    if (!mutasiDraft.partPenerima || !mutasiDraft.partPenerima.length) {
      mutasiDraft.partPenerima = [createEmptyPenerima(rec.kolektor || "", "")];
    } else {
      mutasiDraft.partPenerima.forEach((p) => {
        if (!p.kolektor) p.kolektor = rec.kolektor || "";
      });
    }
    el.mutasiModalSub.textContent = `${rec.nopFmt}  •  ${rec.sheet}  •  WP Asal: ${rec.nama}`;
  }

  function openMutasiModal(sourceId, presetJenis) {
    const rec = sourceId ? byId.get(sourceId) : null;
    const today = new Date().toISOString().slice(0, 10);
    const jenis = presetJenis === "KESELURUHAN" ? "KESELURUHAN" : "SEBAGIAN";

    mutasiDraft = {
      sourceId: rec ? rec.id : null,
      pickerOpen: !rec,
      pickerTahun: "ALL",
      pickerQuery: "",
      jenis,
      tanggalMutasi: today,
      nomorBerkas: "",
      catatan: "",
      luasAsal: rec && rec.luas !== null ? String(rec.luas) : "",
      fullPenerima: [createEmptyPenerima(rec ? rec.kolektor : "", rec ? rec.ketetapan : "")],
      partPenerima: [createEmptyPenerima(rec ? rec.kolektor : "", "")],
      sisaNama: rec ? rec.nama : "",
      sisaKetetapan: "",
      sisaKolektor: rec ? rec.kolektor || "" : ""
    };

    el.mutasiModalSub.textContent = rec
      ? `${rec.nopFmt}  •  ${rec.sheet}  •  WP Asal: ${rec.nama}`
      : "Pilih data utama dari PBB 2017 atau PBB 2019 terlebih dahulu";
    renderMutasiModal();
    el.mutasiModal.classList.remove("hidden");

    if (!rec) {
      const qInput = el.mutasiModalBody.querySelector("#mutSourceSearch");
      if (qInput) qInput.focus();
    }
  }

  function updateMutasiDraftFromDom() {
    if (!mutasiDraft) return;
    const body = el.mutasiModalBody;
    const srcSearch = body.querySelector("#mutSourceSearch");
    const srcTahun = body.querySelector("#mutSourceTahun");
    if (srcSearch) mutasiDraft.pickerQuery = srcSearch.value;
    if (srcTahun) mutasiDraft.pickerTahun = srcTahun.value;

    const tgl = body.querySelector("#mutasiTanggal");
    const berkas = body.querySelector("#mutasiBerkas");
    const catatan = body.querySelector("#mutasiCatatan");
    const luasAsalEl = body.querySelector("#mutasiLuasAsal");
    if (tgl) mutasiDraft.tanggalMutasi = tgl.value;
    if (berkas) mutasiDraft.nomorBerkas = berkas.value;
    if (catatan) mutasiDraft.catatan = catatan.value;
    if (luasAsalEl) mutasiDraft.luasAsal = luasAsalEl.value;

    if (mutasiDraft.jenis === "KESELURUHAN") {
      body.querySelectorAll(".mutasi-full-card").forEach((card, idx) => {
        const item = mutasiDraft.fullPenerima[idx];
        if (!item) return;
        item.nama = card.querySelector(".mf-nama").value;
        item.luas = card.querySelector(".mf-luas").value;
        item.ketetapan = card.querySelector(".mf-ketetapan").value;
        item.kolektor = card.querySelector(".mf-kolektor").value;
        item.nopBaru = card.querySelector(".mf-nopbaru").value;
        item.keterangan = card.querySelector(".mf-ket").value;
      });
    } else {
      body.querySelectorAll(".mutasi-part-card").forEach((card, idx) => {
        const item = mutasiDraft.partPenerima[idx];
        if (!item) return;
        item.nama = card.querySelector(".mp-nama").value;
        item.luas = card.querySelector(".mp-luas").value;
        item.ketetapan = card.querySelector(".mp-ketetapan").value;
        item.kolektor = card.querySelector(".mp-kolektor").value;
        item.nopBaru = card.querySelector(".mp-nopbaru").value;
        item.keterangan = card.querySelector(".mp-ket").value;
      });
      const sNama = body.querySelector("#mutSisaNama");
      const sKet = body.querySelector("#mutSisaKetetapan");
      const sKol = body.querySelector("#mutSisaKolektor");
      if (sNama) mutasiDraft.sisaNama = sNama.value;
      if (sKet) mutasiDraft.sisaKetetapan = sKet.value;
      if (sKol) mutasiDraft.sisaKolektor = sKol.value;
    }
  }

  function filterPickerRecords() {
    if (!mutasiDraft) return [];
    const q = parseQuery(mutasiDraft.pickerQuery || "");
    const yr = mutasiDraft.pickerTahun || "ALL";
    const matches = [];
    for (const r of allRecords) {
      if (yr !== "ALL" && String(r.tahun) !== yr) continue;
      if (q.tokens.length) {
        let ok = true;
        if (q.digitsOnly && r.nopLower.includes(q.digitsOnly)) {
          ok = true;
        } else {
          for (const t of q.tokens) {
            const tClean = t.replace(/[.\-]/g, "");
            if (!r.searchText.includes(t) && !(tClean.length >= 4 && /^\d+$/.test(tClean) && r.nopLower.includes(tClean))) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;
      }
      matches.push(r);
      if (matches.length >= 30) break;
    }
    return matches;
  }

  function renderSourcePickerRowsHtml() {
    const rows = filterPickerRecords();
    if (!rows.length) {
      return '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:16px">Tidak ada data PBB 2017/2019 yang cocok.</td></tr>';
    }
    return rows
      .map(
        (r) => `
          <tr>
            <td><span class="pill ${r.tahun === 2017 ? "pill-2017" : "pill-2019"}">${r.tahun}</span></td>
            <td class="nop-cell">${escapeHtml(r.nopFmt)}</td>
            <td class="num-cell">${escapeHtml(r.blokUrut)}</td>
            <td><strong>${escapeHtml(r.nama)}</strong></td>
            <td class="num-cell text-right">${formatRp(r.ketetapan)}</td>
            <td class="num-cell text-right">${r.luas !== null ? formatNum(r.luas) + " m&sup2;" : "-"}</td>
            <td class="text-center"><button type="button" class="btn btn-sm btn-mutasi btn-pick-source" data-pick-id="${escapeHtml(r.id)}">Pilih</button></td>
          </tr>
        `
      )
      .join("");
  }

  function computeSisaSummary() {
    const rec = byId.get(mutasiDraft.sourceId);
    if (!rec) return null;
    const luasAsalNum = mutasiDraft.luasAsal.trim() !== "" ? Number(mutasiDraft.luasAsal) : null;
    let totalLuasOut = 0;
    let totalPajakOut = 0;
    let hasPajakOut = false;

    for (const p of mutasiDraft.partPenerima) {
      const l = Number(p.luas);
      if (p.luas.trim() !== "" && Number.isFinite(l) && l > 0) totalLuasOut += l;
      const k = Number(p.ketetapan);
      if (p.ketetapan.trim() !== "" && Number.isFinite(k) && k >= 0) {
        totalPajakOut += k;
        hasPajakOut = true;
      }
    }

    const sisaLuas =
      luasAsalNum !== null && Number.isFinite(luasAsalNum)
        ? Math.round((luasAsalNum - totalLuasOut) * 100) / 100
        : null;
    const sisaPajakAuto = hasPajakOut ? Math.max(0, Math.round(rec.ketetapan - totalPajakOut)) : null;

    return {
      luasAsalNum: luasAsalNum !== null && Number.isFinite(luasAsalNum) ? luasAsalNum : null,
      totalLuasOut: Math.round(totalLuasOut * 100) / 100,
      sisaLuas,
      totalPajakOut: Math.round(totalPajakOut),
      hasPajakOut,
      sisaPajakAuto
    };
  }

  function refreshSisaSummaryBanner() {
    if (!mutasiDraft || mutasiDraft.jenis !== "SEBAGIAN") return;
    const statsEl = el.mutasiModalBody.querySelector("#mutasiSisaStats");
    const warnEl = el.mutasiModalBody.querySelector("#mutasiSisaWarn");
    const sKetInput = el.mutasiModalBody.querySelector("#mutSisaKetetapan");
    if (!statsEl || !warnEl) return;

    const s = computeSisaSummary();
    if (!s) return;
    statsEl.innerHTML = `
      <div>Luas Awal: <strong>${s.luasAsalNum !== null ? formatNum(s.luasAsalNum) + " m&sup2;" : "Belum diisi"}</strong></div>
      <div>Total Dialihkan: <strong>${formatNum(s.totalLuasOut)} m&sup2;</strong></div>
      <div>Sisa Luas Induk: <strong>${s.sisaLuas !== null ? formatNum(s.sisaLuas) + " m&sup2;" : "-"}</strong></div>
      ${s.hasPajakOut ? `<div>Total Ketetapan Pecahan: <strong>${formatRp(s.totalPajakOut)}</strong></div>` : ""}
    `;
    if (sKetInput && sKetInput.dataset.manual !== "1" && s.sisaPajakAuto !== null) {
      sKetInput.value = String(s.sisaPajakAuto);
      mutasiDraft.sisaKetetapan = sKetInput.value;
    }

    if (s.luasAsalNum !== null && s.totalLuasOut > s.luasAsalNum) {
      warnEl.textContent = "Perhatian: Total luas yang dialihkan melebihi luas awal objek induk!";
      warnEl.classList.remove("hidden");
    } else if (s.luasAsalNum !== null && s.totalLuasOut > 0 && s.sisaLuas === 0) {
      warnEl.textContent = "Sisa luas menjadi 0 m². Jika seluruh bidang pindah tangan, pertimbangkan memilih Mutasi Keseluruhan.";
      warnEl.classList.remove("hidden");
    } else {
      warnEl.classList.add("hidden");
    }
  }

  function renderMutasiModal() {
    const rec = mutasiDraft.sourceId ? byId.get(mutasiDraft.sourceId) : null;
    const isFull = mutasiDraft.jenis === "KESELURUHAN";

    const pickerHtml =
      !rec || mutasiDraft.pickerOpen
        ? `
          <div class="source-picker-box">
            <div class="mutasi-section-head">
              <h3>1. Ambil Data Utama dari Database PBB (2017 / 2019)</h3>
              ${rec ? `<button type="button" class="btn btn-sm btn-secondary" id="btnHidePicker">Tutup Pencarian</button>` : ""}
            </div>
            <div class="source-picker-controls">
              <select id="mutSourceTahun" aria-label="Pilih tahun sumber">
                <option value="ALL" ${mutasiDraft.pickerTahun === "ALL" ? "selected" : ""}>PBB 2017 &amp; 2019</option>
                <option value="2017" ${mutasiDraft.pickerTahun === "2017" ? "selected" : ""}>PBB 2017 saja</option>
                <option value="2019" ${mutasiDraft.pickerTahun === "2019" ? "selected" : ""}>PBB 2019 saja</option>
              </select>
              <input
                type="text"
                id="mutSourceSearch"
                placeholder="Cari Nama Pemilik Asal, NOP, atau Blok-Urut (mis. 002-0008)..."
                value="${escapeHtml(mutasiDraft.pickerQuery || "")}"
              />
            </div>
            <div class="source-picker-table-wrap">
              <table class="rekap-table">
                <thead>
                  <tr>
                    <th>Tahun</th>
                    <th>NOP</th>
                    <th>Blok/Urut</th>
                    <th>Nama Pemilik</th>
                    <th class="text-right">Ketetapan</th>
                    <th class="text-right">Luas</th>
                    <th class="text-center">Pilih</th>
                  </tr>
                </thead>
                <tbody id="mutSourcePickerTbody">${renderSourcePickerRowsHtml()}</tbody>
              </table>
            </div>
          </div>
        `
        : "";

    if (!rec) {
      el.mutasiModalBody.innerHTML = `
        <div>
          <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:6px">JENIS MUTASI YANG DIPILIH</div>
          <div class="mutasi-type-toggle">
            <button type="button" class="mutasi-type-card ${!isFull ? "active" : ""}" data-mutasi-type="SEBAGIAN">
              <strong>Mutasi Sebagian (Pecah SPPT)</strong>
              <span>Dari 1 pemilik menjadi 2 pemilik atau lebih (induk sisa + pecahan).</span>
            </button>
            <button type="button" class="mutasi-type-card ${isFull ? "active" : ""}" data-mutasi-type="KESELURUHAN">
              <strong>Mutasi Keseluruhan (Balik Nama Penuh)</strong>
              <span>Seluruh objek pajak (100%) dialihkan ke 1 atau 2+ pemilik baru.</span>
            </button>
          </div>
        </div>
        ${pickerHtml}
      `;
      return;
    }

    const pair = byNop.get(rec.nop);
    const altRec = pair ? (rec.tahun === 2017 ? pair.r2019 : pair.r2017) : null;
    const s = isFull ? null : computeSisaSummary();

    const fullCardsHtml = mutasiDraft.fullPenerima
      .map(
        (p, idx) => `
          <div class="mutasi-part-card mutasi-full-card" data-full-idx="${idx}">
            <div class="mutasi-part-head">
              <span>Pemilik Baru #${idx + 1} (Mutasi Keseluruhan)</span>
              ${
                mutasiDraft.fullPenerima.length > 1
                  ? `<button type="button" class="btn btn-sm btn-danger-sm btn-remove-full" data-full-idx="${idx}">Hapus</button>`
                  : ""
              }
            </div>
            <div class="mutasi-part-fields">
              <div class="form-group">
                <label>Nama Pemilik Baru *</label>
                <input type="text" class="mf-nama" placeholder="Nama lengkap penerima" value="${escapeHtml(p.nama)}" />
              </div>
              <div class="form-group">
                <label>Luas (m&sup2;)</label>
                <input type="number" min="0" step="any" class="mf-luas" placeholder="Opsional" value="${escapeHtml(p.luas)}" />
              </div>
              <div class="form-group">
                <label>Ketetapan (Rp)</label>
                <input type="number" min="0" step="1" class="mf-ketetapan" value="${escapeHtml(p.ketetapan)}" />
              </div>
              <div class="form-group">
                <label>Kolektor</label>
                <input type="text" class="mf-kolektor" list="kolektorDatalist" placeholder="Kolektor" value="${escapeHtml(p.kolektor)}" />
              </div>
              <div class="form-group">
                <label>NOP Baru / Ket.</label>
                <input type="text" class="mf-nopbaru" placeholder="Opsional" value="${escapeHtml(p.nopBaru)}" />
              </div>
            </div>
            <div class="form-group">
              <label>Keterangan</label>
              <input type="text" class="mf-ket" placeholder="Misal: Balik nama penuh / bagian ahli waris" value="${escapeHtml(p.keterangan)}" />
            </div>
          </div>
        `
      )
      .join("");

    const fullHtml = `
      <div class="mutasi-section-head">
        <h3>Daftar Pemilik Baru (Pengalihan 100% dari ${escapeHtml(rec.nama)})</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${
            mutasiDraft.fullPenerima.length > 1
              ? `<button type="button" class="btn btn-sm btn-secondary" id="btnProportionalFullTax">Hitung Ketetapan Proporsional</button>`
              : `<button type="button" class="btn btn-sm btn-secondary" id="btnSplitTwoFull">Jadikan 2 Pemilik Baru</button>`
          }
          <button type="button" class="btn btn-sm btn-mutasi" id="btnAddMutasiFull">+ Tambah Pemilik Baru</button>
        </div>
      </div>
      ${fullCardsHtml}
    `;

    const partCardsHtml = mutasiDraft.partPenerima
      .map(
        (p, idx) => `
          <div class="mutasi-part-card" data-part-idx="${idx}">
            <div class="mutasi-part-head">
              <span>Pemilik Baru / Pecahan #${idx + 1} (dari 1 menjadi ${mutasiDraft.partPenerima.length + 1} pemilik)</span>
              ${
                mutasiDraft.partPenerima.length > 1
                  ? `<button type="button" class="btn btn-sm btn-danger-sm btn-remove-part" data-part-idx="${idx}">Hapus</button>`
                  : ""
              }
            </div>
            <div class="mutasi-part-fields">
              <div class="form-group">
                <label>Nama Pemilik Baru *</label>
                <input type="text" class="mp-nama" placeholder="Nama penerima" value="${escapeHtml(p.nama)}" />
              </div>
              <div class="form-group">
                <label>Luas (m&sup2;) *</label>
                <input type="number" min="0" step="any" class="mp-luas" placeholder="Mis. 200" value="${escapeHtml(p.luas)}" />
              </div>
              <div class="form-group">
                <label>Ketetapan (Rp)</label>
                <input type="number" min="0" step="1" class="mp-ketetapan" placeholder="Opsional" value="${escapeHtml(p.ketetapan)}" />
              </div>
              <div class="form-group">
                <label>Kolektor</label>
                <input type="text" class="mp-kolektor" list="kolektorDatalist" placeholder="Kolektor" value="${escapeHtml(p.kolektor)}" />
              </div>
              <div class="form-group">
                <label>NOP Baru / Ket.</label>
                <input type="text" class="mp-nopbaru" placeholder="NOP baru (opsional)" value="${escapeHtml(p.nopBaru)}" />
              </div>
            </div>
            <div class="form-group">
              <label>Keterangan Pecahan</label>
              <input type="text" class="mp-ket" placeholder="Misal: Pecahan bagian utara / AJB" value="${escapeHtml(p.keterangan)}" />
            </div>
          </div>
        `
      )
      .join("");

    const partHtml = `
      <div class="mutasi-section-head">
        <h3>Penerima Pecahan Mutasi Sebagian (1 Pemilik &rarr; ${mutasiDraft.partPenerima.length + 1} Pemilik)</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-secondary" id="btnProportionalTax" title="Hitung ketetapan tiap pecahan sebanding dengan luasnya">Hitung Ketetapan Proporsional</button>
          <button type="button" class="btn btn-sm btn-mutasi" id="btnAddMutasiPart">+ Tambah Pemilik Pecahan</button>
        </div>
      </div>

      ${partCardsHtml}

      <div class="mutasi-sisa-box">
        <div class="mutasi-section-head">
          <h3>Pemilik Induk / Sisa Setelah Mutasi Sebagian</h3>
        </div>
        <div class="mutasi-sisa-stats" id="mutasiSisaStats"></div>
        <div class="mutasi-warn hidden" id="mutasiSisaWarn"></div>
        <div class="mutasi-form-grid">
          <div class="form-group">
            <label for="mutSisaNama">Nama Pemilik Induk (Sisa)</label>
            <input type="text" id="mutSisaNama" value="${escapeHtml(mutasiDraft.sisaNama)}" />
          </div>
          <div class="form-group">
            <label for="mutSisaKetetapan">Sisa Ketetapan Induk (Rp)</label>
            <input type="number" min="0" step="1" id="mutSisaKetetapan" placeholder="Otomatis / isi manual" value="${escapeHtml(mutasiDraft.sisaKetetapan)}" />
          </div>
          <div class="form-group">
            <label for="mutSisaKolektor">Kolektor Induk</label>
            <input type="text" id="mutSisaKolektor" list="kolektorDatalist" value="${escapeHtml(mutasiDraft.sisaKolektor)}" />
          </div>
        </div>
      </div>
    `;

    el.mutasiModalBody.innerHTML = `
      ${pickerHtml}

      <div class="mutasi-source-banner">
        <div>
          <div class="ms-label">NOP Induk (${escapeHtml(rec.sheet)})</div>
          <div class="ms-val mono">${escapeHtml(rec.nopFmt)}</div>
        </div>
        <div>
          <div class="ms-label">Pemilik Asal (${rec.tahun})</div>
          <div class="ms-val">${escapeHtml(rec.nama)}</div>
        </div>
        <div>
          <div class="ms-label">Ketetapan Awal</div>
          <div class="ms-val">${formatRp(rec.ketetapan)}</div>
        </div>
        <div>
          <div class="ms-label">Aksi Data Utama</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:3px">
            <button type="button" class="btn btn-sm btn-secondary" id="btnToggleSourcePicker">Ganti Data PBB</button>
            ${
              altRec
                ? `<button type="button" class="btn btn-sm btn-mutasi btn-pick-source" data-pick-id="${escapeHtml(altRec.id)}">Pakai ${altRec.tahun}</button>`
                : ""
            }
          </div>
        </div>
      </div>

      <div>
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:6px">PILIH JENIS MUTASI</div>
        <div class="mutasi-type-toggle">
          <button type="button" class="mutasi-type-card ${!isFull ? "active" : ""}" data-mutasi-type="SEBAGIAN">
            <strong>Mutasi Sebagian (Pecah SPPT)</strong>
            <span>1 pemilik asal dipecah menjadi 2 pemilik atau lebih (induk sisa + pecahan).</span>
          </button>
          <button type="button" class="mutasi-type-card ${isFull ? "active" : ""}" data-mutasi-type="KESELURUHAN">
            <strong>Mutasi Keseluruhan (Balik Nama Penuh)</strong>
            <span>Seluruh objek pajak (100%) dialihkan ke 1 atau 2+ pemilik baru.</span>
          </button>
        </div>
      </div>

      <div class="mutasi-form-grid">
        <div class="form-group">
          <label for="mutasiTanggal">Tanggal Mutasi</label>
          <input type="date" id="mutasiTanggal" value="${escapeHtml(mutasiDraft.tanggalMutasi)}" />
        </div>
        <div class="form-group">
          <label for="mutasiBerkas">No. Berkas / Dasar Mutasi</label>
          <input type="text" id="mutasiBerkas" placeholder="Mis. AJB / Hibah / Waris / SPOP" value="${escapeHtml(mutasiDraft.nomorBerkas)}" />
        </div>
        <div class="form-group">
          <label for="mutasiLuasAsal">Luas Awal Induk (m&sup2;)</label>
          <input type="number" min="0" step="any" id="mutasiLuasAsal" placeholder="Isi jika sebelumnya kosong" value="${escapeHtml(mutasiDraft.luasAsal)}" />
        </div>
      </div>

      <div class="form-group">
        <label for="mutasiCatatan">Catatan Mutasi (Opsional)</label>
        <input type="text" id="mutasiCatatan" placeholder="Keterangan tambahan mutasi" value="${escapeHtml(mutasiDraft.catatan)}" />
      </div>

      ${isFull ? fullHtml : partHtml}

      <div class="mutasi-footer-actions">
        <button type="button" class="btn btn-secondary" id="btnCancelMutasi">Batal</button>
        <button type="button" class="btn btn-save-luas" id="btnSaveMutasi">Simpan Mutasi</button>
      </div>
    `;

    if (!isFull && s) {
      refreshSisaSummaryBanner();
    }
  }

  function applyProportionalTax() {
    updateMutasiDraftFromDom();
    const rec = byId.get(mutasiDraft.sourceId);
    if (!rec) return;
    const luasAsal = Number(mutasiDraft.luasAsal);
    if (!Number.isFinite(luasAsal) || luasAsal <= 0) {
      showToast("Isi Luas Awal Induk (> 0) terlebih dahulu untuk menghitung proporsional");
      return;
    }

    if (mutasiDraft.jenis === "KESELURUHAN") {
      for (const p of mutasiDraft.fullPenerima) {
        const l = Number(p.luas);
        if (!Number.isFinite(l) || l <= 0) {
          p.ketetapan = "";
          continue;
        }
        p.ketetapan = String(Math.round((rec.ketetapan * l) / luasAsal));
      }
      renderMutasiModal();
      showToast("Ketetapan pemilik baru dihitung proporsional");
      return;
    }

    let allocatedTax = 0;
    for (const p of mutasiDraft.partPenerima) {
      const l = Number(p.luas);
      if (!Number.isFinite(l) || l <= 0) {
        p.ketetapan = "";
        continue;
      }
      const tax = Math.round((rec.ketetapan * l) / luasAsal);
      p.ketetapan = String(tax);
      allocatedTax += tax;
    }
    mutasiDraft.sisaKetetapan = String(Math.max(0, rec.ketetapan - allocatedTax));
    renderMutasiModal();
    showToast("Ketetapan pecahan dihitung proporsional");
  }

  function submitMutasi() {
    updateMutasiDraftFromDom();
    const rec = mutasiDraft.sourceId ? byId.get(mutasiDraft.sourceId) : null;
    if (!rec) {
      showToast("Pilih data utama PBB 2017 atau 2019 terlebih dahulu");
      return;
    }

    const luasAsalTrim = mutasiDraft.luasAsal.trim();
    let luasAsalNum = null;
    if (luasAsalTrim !== "") {
      const n = Number(luasAsalTrim);
      if (!Number.isFinite(n) || n < 0) {
        showToast("Luas awal harus berupa angka 0 atau lebih");
        return;
      }
      luasAsalNum = Math.round(n * 100) / 100;
    }

    let entry = null;

    if (mutasiDraft.jenis === "KESELURUHAN") {
      const fullClean = [];
      for (let i = 0; i < mutasiDraft.fullPenerima.length; i++) {
        const fp = mutasiDraft.fullPenerima[i];
        if (!fp.nama.trim()) {
          showToast(`Nama Pemilik Baru #${i + 1} wajib diisi`);
          return;
        }
        let l = null;
        if (fp.luas.trim() !== "") {
          l = Number(fp.luas);
          if (!Number.isFinite(l) || l < 0) {
            showToast(`Luas pada Pemilik Baru #${i + 1} tidak valid`);
            return;
          }
          l = Math.round(l * 100) / 100;
        } else if (mutasiDraft.fullPenerima.length === 1) {
          l = luasAsalNum;
        }

        let k = null;
        if (fp.ketetapan.trim() !== "") {
          k = Math.round(Number(fp.ketetapan));
          if (!Number.isFinite(k) || k < 0) {
            showToast(`Ketetapan pada Pemilik Baru #${i + 1} tidak valid`);
            return;
          }
        } else if (mutasiDraft.fullPenerima.length === 1) {
          k = rec.ketetapan;
        }

        fullClean.push({
          nama: fp.nama.trim(),
          luas: l,
          ketetapan: k,
          kolektor: fp.kolektor.trim(),
          nopBaru: fp.nopBaru.trim(),
          keterangan: fp.keterangan.trim()
        });
      }

      entry = {
        id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        tanggalMutasi: mutasiDraft.tanggalMutasi || new Date().toISOString().slice(0, 10),
        nomorBerkas: mutasiDraft.nomorBerkas.trim(),
        catatan: mutasiDraft.catatan.trim(),
        jenis: "KESELURUHAN",
        sourceId: rec.id,
        sourceTahun: rec.tahun,
        sourceSheet: rec.sheet,
        sourceNop: rec.nop,
        sourceNopFmt: rec.nopFmt,
        sourceBlok: rec.blok,
        sourceUrut: rec.urut,
        sourceNama: rec.nama,
        luasAsal: luasAsalNum,
        ketetapanAsal: rec.ketetapan,
        kolektorAsal: rec.kolektor,
        penerima: fullClean,
        sisaInduk: null
      };
    } else {
      const penerimaClean = [];
      let totalLuasOut = 0;
      let totalTaxOut = 0;
      let hasTaxOut = false;

      for (let i = 0; i < mutasiDraft.partPenerima.length; i++) {
        const p = mutasiDraft.partPenerima[i];
        if (!p.nama.trim()) {
          showToast(`Nama WP Baru pada Pecahan #${i + 1} wajib diisi`);
          return;
        }
        const l = Number(p.luas);
        if (p.luas.trim() === "" || !Number.isFinite(l) || l <= 0) {
          showToast(`Luas pada Pecahan #${i + 1} wajib diisi lebih dari 0`);
          return;
        }
        const lRounded = Math.round(l * 100) / 100;
        totalLuasOut += lRounded;

        let kVal = null;
        if (p.ketetapan.trim() !== "") {
          const kn = Math.round(Number(p.ketetapan));
          if (!Number.isFinite(kn) || kn < 0) {
            showToast(`Ketetapan pada Pecahan #${i + 1} tidak valid`);
            return;
          }
          kVal = kn;
          totalTaxOut += kn;
          hasTaxOut = true;
        }

        penerimaClean.push({
          nama: p.nama.trim(),
          luas: lRounded,
          ketetapan: kVal,
          kolektor: p.kolektor.trim(),
          nopBaru: p.nopBaru.trim(),
          keterangan: p.keterangan.trim()
        });
      }

      if (luasAsalNum !== null && totalLuasOut > luasAsalNum) {
        showToast("Total luas pecahan tidak boleh melebihi Luas Awal Induk");
        return;
      }

      const sisaLuas = luasAsalNum !== null ? Math.round((luasAsalNum - totalLuasOut) * 100) / 100 : null;
      let sisaTax = null;
      if (mutasiDraft.sisaKetetapan.trim() !== "") {
        const st = Math.round(Number(mutasiDraft.sisaKetetapan));
        if (Number.isFinite(st) && st >= 0) sisaTax = st;
      } else if (hasTaxOut) {
        sisaTax = Math.max(0, Math.round(rec.ketetapan - totalTaxOut));
      }

      entry = {
        id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        tanggalMutasi: mutasiDraft.tanggalMutasi || new Date().toISOString().slice(0, 10),
        nomorBerkas: mutasiDraft.nomorBerkas.trim(),
        catatan: mutasiDraft.catatan.trim(),
        jenis: "SEBAGIAN",
        sourceId: rec.id,
        sourceTahun: rec.tahun,
        sourceSheet: rec.sheet,
        sourceNop: rec.nop,
        sourceNopFmt: rec.nopFmt,
        sourceBlok: rec.blok,
        sourceUrut: rec.urut,
        sourceNama: rec.nama,
        luasAsal: luasAsalNum,
        ketetapanAsal: rec.ketetapan,
        kolektorAsal: rec.kolektor,
        penerima: penerimaClean,
        sisaInduk: {
          nama: mutasiDraft.sisaNama.trim() || rec.nama,
          luas: sisaLuas,
          ketetapan: sisaTax,
          kolektor: mutasiDraft.sisaKolektor.trim()
        }
      };
    }

    mutasiList.unshift(entry);
    saveMutasiList(mutasiList);
    rebuildMutasiIndexes();
    refreshKolektorOptions();
    applyFilters();

    el.mutasiModal.classList.add("hidden");
    if (!el.detailModal.classList.contains("hidden")) {
      openDetailModal(rec.nop, rec.id, false);
    }
    showToast(`Mutasi ${entry.jenis === "KESELURUHAN" ? "Keseluruhan" : "Sebagian"} berhasil disimpan`);
    syncAddMutasiToSheets(entry);
  }

  function openMutasiDetailModal(mutasiId) {
    const m = mutasiById.get(mutasiId);
    if (!m) return;

    const jenisLabel = m.jenis === "KESELURUHAN" ? "Mutasi Keseluruhan (Balik Nama Penuh)" : "Mutasi Sebagian (Pecah SPPT)";
    el.mutasiDetailTitle.textContent = jenisLabel;
    el.mutasiDetailSub.textContent = `${m.sourceNopFmt} • Tanggal ${m.tanggalMutasi}`;

    const penerimaRows = (m.penerima || [])
      .map((p, idx) => {
        return `
          <tr>
            <td>${idx + 1}</td>
            <td><strong>${escapeHtml(p.nama)}</strong>${p.keterangan ? `<div style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(p.keterangan)}</div>` : ""}</td>
            <td class="num-cell text-right">${typeof p.luas === "number" ? formatNum(p.luas) + " m&sup2;" : "-"}</td>
            <td class="num-cell text-right">${typeof p.ketetapan === "number" ? formatRp(p.ketetapan) : "-"}</td>
            <td>${escapeHtml(p.kolektor || "-")}</td>
            <td class="mono">${escapeHtml(p.nopBaru ? formatNopFlexible(p.nopBaru) : "(Menunggu / Ikut NOP Induk)")}</td>
          </tr>
        `;
      })
      .join("");

    const sisaHtml =
      m.jenis === "SEBAGIAN" && m.sisaInduk
        ? `
          <div class="detail-box active-box">
            <div class="detail-box-head">
              <strong>Sisa Objek Pajak Induk</strong>
              <span class="pill pill-mutasi-part">Induk Sisa</span>
            </div>
            <dl class="detail-dl">
              <dt>Nama WP Induk</dt><dd>${escapeHtml(m.sisaInduk.nama)}</dd>
              <dt>Sisa Luas</dt><dd>${m.sisaInduk.luas !== null ? formatNum(m.sisaInduk.luas) + " m&sup2;" : "-"}</dd>
              <dt>Sisa Ketetapan</dt><dd>${m.sisaInduk.ketetapan !== null ? formatRp(m.sisaInduk.ketetapan) : "-"}</dd>
              <dt>Kolektor Induk</dt><dd>${escapeHtml(m.sisaInduk.kolektor || "-")}</dd>
            </dl>
          </div>
        `
        : "";

    el.mutasiDetailBody.innerHTML = `
      <div class="mutasi-doc">
        <div class="mutasi-doc-header">
          <h3>Catatan Mutasi Objek Pajak PBB Desa Munjul</h3>
          <p>${jenisLabel} &bull; Tanggal Mutasi: <strong>${escapeHtml(m.tanggalMutasi)}</strong>${m.nomorBerkas ? ` &bull; No. Berkas/Dasar: <strong>${escapeHtml(m.nomorBerkas)}</strong>` : ""}</p>
        </div>

        <div class="detail-box">
          <div class="detail-box-head">
            <strong>Data Objek Pajak Asal (Induk)</strong>
            <span class="pill ${m.sourceTahun === 2017 ? "pill-2017" : "pill-2019"}">${escapeHtml(m.sourceSheet)}</span>
          </div>
          <dl class="detail-dl">
            <dt>NOP Asal</dt><dd class="mono">${escapeHtml(m.sourceNopFmt)} (${escapeHtml(m.sourceNop)})</dd>
            <dt>Nama WP Asal</dt><dd>${escapeHtml(m.sourceNama)}</dd>
            <dt>Blok / Urut</dt><dd class="mono">${escapeHtml(m.sourceBlok)} / ${escapeHtml(m.sourceUrut)}</dd>
            <dt>Luas Awal</dt><dd>${m.luasAsal !== null ? formatNum(m.luasAsal) + " m&sup2;" : "-"}</dd>
            <dt>Ketetapan Awal</dt><dd>${formatRp(m.ketetapanAsal)}</dd>
            <dt>Kolektor Asal</dt><dd>${escapeHtml(m.kolektorAsal || "-")}</dd>
            ${m.catatan ? `<dt>Catatan</dt><dd>${escapeHtml(m.catatan)}</dd>` : ""}
          </dl>
        </div>

        <div>
          <h3 style="margin:0 0 8px;font-size:14px">Pihak Penerima Mutasi</h3>
          <table class="rekap-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Nama Wajib Pajak Baru</th>
                <th class="text-right">Luas</th>
                <th class="text-right">Ketetapan</th>
                <th>Kolektor</th>
                <th>NOP Tujuan / Ket.</th>
              </tr>
            </thead>
            <tbody>${penerimaRows}</tbody>
          </table>
        </div>

        ${sisaHtml}

        <div class="mutasi-sign-grid">
          <div>
            <div>Pemohon / Wajib Pajak</div>
            <div class="mutasi-sign-space"></div>
            <div>( ...................................... )</div>
          </div>
          <div>
            <div>Desa Munjul, ${escapeHtml(m.tanggalMutasi)}<br/>Petugas / Kolektor PBB</div>
            <div class="mutasi-sign-space"></div>
            <div>( ...................................... )</div>
          </div>
        </div>
      </div>
    `;

    el.mutasiDetailModal.classList.remove("hidden");
  }

  function deleteMutasi(mutasiId) {
    const idx = mutasiList.findIndex((m) => m.id === mutasiId);
    if (idx === -1) return;
    const item = mutasiList[idx];
    if (!window.confirm(`Hapus catatan mutasi untuk ${item.sourceNama} (${item.sourceNopFmt})?`)) return;
    mutasiList.splice(idx, 1);
    saveMutasiList(mutasiList);
    rebuildMutasiIndexes();
    refreshKolektorOptions();
    applyFilters();
    showToast("Catatan mutasi dihapus");
    syncDeleteMutasiFromSheets(mutasiId);
  }

  // ===== Integrasi Google Apps Script (Spreadsheet Sync) =====
  let gasUrl = "";
  try {
    gasUrl = localStorage.getItem(GAS_URL_STORAGE_KEY) || "";
  } catch {
    gasUrl = "";
  }

  function setSheetsStatusPill(mode, text) {
    el.sheetsStatusPill.className = `sheets-pill ${mode}`;
    el.sheetsStatusPill.textContent = text;
    el.btnSyncSheets.classList.toggle("hidden", !gasUrl);
  }

  function setSheetsModalStatus(type, html) {
    el.sheetsModalStatus.className = `sheets-status-box ${type || ""}`;
    el.sheetsModalStatus.innerHTML = html;
  }

  function getNormalizedGasUrl() {
    const raw = (el.gasUrlInput.value || "").trim();
    if (!raw) return "";
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(raw)) {
      return raw;
    }
    return raw;
  }

  async function gasGet(url, action) {
    const sep = url.includes("?") ? "&" : "?";
    const resp = await fetch(`${url}${sep}action=${encodeURIComponent(action)}`, {
      method: "GET",
      redirect: "follow"
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data || !data.ok) throw new Error((data && data.error) || "Respons Apps Script tidak valid");
    return data;
  }

  async function gasPost(url, payload) {
    // Menggunakan text/plain agar browser tidak mengirim CORS OPTIONS preflight yang ditolak Apps Script
    const resp = await fetch(url, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data || !data.ok) throw new Error((data && data.error) || "Gagal menulis ke Spreadsheet");
    return data;
  }

  async function syncRecordToSheets(rec) {
    if (!gasUrl || !rec) return;
    setSheetsStatusPill("syncing", "Menyimpan...");
    try {
      await gasPost(gasUrl, {
        action: "updateRecord",
        id: rec.id,
        luas: rec.luas,
        wilayah: rec.wilayah,
        kolektor: rec.kolektor
      });
      setSheetsStatusPill("online", "Terhubung: Sheets");
    } catch (err) {
      setSheetsStatusPill("offline", "Gagal Sinkron");
      showToast("Gagal sinkron ke Google Sheets: " + err.message);
    }
  }

  async function syncAddMutasiToSheets(entry) {
    if (!gasUrl || !entry) return;
    setSheetsStatusPill("syncing", "Kirim Mutasi...");
    try {
      await gasPost(gasUrl, { action: "addMutasi", entry });
      setSheetsStatusPill("online", "Terhubung: Sheets");
      showToast("Mutasi tersimpan ke Google Sheets");
    } catch (err) {
      setSheetsStatusPill("offline", "Gagal Sinkron");
      showToast("Mutasi tersimpan lokal, gagal kirim ke Sheets: " + err.message);
    }
  }

  async function syncDeleteMutasiFromSheets(mutasiId) {
    if (!gasUrl || !mutasiId) return;
    setSheetsStatusPill("syncing", "Hapus di Sheets...");
    try {
      await gasPost(gasUrl, { action: "deleteMutasi", mutasiId });
      setSheetsStatusPill("online", "Terhubung: Sheets");
    } catch (err) {
      setSheetsStatusPill("offline", "Gagal Sinkron");
      showToast("Gagal hapus mutasi di Sheets: " + err.message);
    }
  }

  async function testGasConnection() {
    const url = getNormalizedGasUrl();
    if (!url) {
      setSheetsModalStatus("err", "Masukkan URL Web App Google Apps Script terlebih dahulu.");
      return;
    }
    setSheetsModalStatus("", "Menghubungi Google Apps Script...");
    setSheetsStatusPill("syncing", "Menghubungkan...");
    try {
      const res = await gasGet(url, "ping");
      gasUrl = url;
      try { localStorage.setItem(GAS_URL_STORAGE_KEY, gasUrl); } catch {}
      setSheetsStatusPill("online", "Terhubung: Sheets");
      setSheetsModalStatus(
        "ok",
        `Terhubung ke <strong>${escapeHtml(res.title || "Spreadsheet")}</strong> &bull; DHKP2017: <strong>${formatNum(res.counts.DHKP2017)}</strong> &bull; DHKP2019: <strong>${formatNum(res.counts.DHKP2019)}</strong> &bull; DATA_MUTASI: <strong>${formatNum(res.counts.DATA_MUTASI)}</strong> baris.`
      );
      showToast("Berhasil terhubung ke Google Sheets");
    } catch (err) {
      setSheetsStatusPill(gasUrl ? "online" : "offline", gasUrl ? "Terhubung: Sheets" : "Mode Lokal");
      setSheetsModalStatus(
        "err",
        `Gagal terhubung (${escapeHtml(err.message)}). Pastikan Web App di-deploy dengan akses <strong>Anyone</strong> dan URL berakhiran <code>/exec</code>.`
      );
    }
  }

  async function pullFromSheets(silent) {
    if (!gasUrl) return;
    setSheetsStatusPill("syncing", "Memuat Sheets...");
    if (!silent) setSheetsModalStatus("", "Mengunduh data dari Google Spreadsheet...");
    try {
      const res = await gasGet(gasUrl, "loadAll");
      hydrateBaseRecords(res.records || [], false);
      if (Array.isArray(res.mutasiList)) {
        mutasiList.length = 0;
        mutasiList.push(...res.mutasiList);
        saveMutasiList(mutasiList);
      }
      rebuildMutasiIndexes();
      refreshKolektorOptions();
      applyFilters();
      setSheetsStatusPill("online", "Terhubung: Sheets");
      if (!silent) {
        setSheetsModalStatus(
          "ok",
          `Data berhasil dimuat dari Spreadsheet: <strong>${formatNum(allRecords.length)}</strong> data PBB &amp; <strong>${formatNum(mutasiList.length)}</strong> catatan mutasi.`
        );
        showToast("Data terbaru dari Google Sheets dimuat");
      }
    } catch (err) {
      setSheetsStatusPill("offline", "Gagal Sinkron");
      if (!silent) setSheetsModalStatus("err", `Gagal memuat data: ${escapeHtml(err.message)}`);
      else showToast("Gagal sinkron otomatis dengan Google Sheets");
    }
  }

  async function pushToSheets() {
    if (!gasUrl) {
      setSheetsModalStatus("err", "Hubungkan URL Web App Apps Script terlebih dahulu.");
      return;
    }
    setSheetsStatusPill("syncing", "Mengunggah...");
    setSheetsModalStatus("", "Mengirim editan lokal &amp; data mutasi ke Google Spreadsheet...");
    try {
      const res = await gasPost(gasUrl, {
        action: "pushAllLocal",
        overrides,
        mutasiList
      });
      setSheetsStatusPill("online", "Terhubung: Sheets");
      const r = res.result || {};
      setSheetsModalStatus(
        "ok",
        `Berhasil dikirim ke Spreadsheet: <strong>${formatNum(r.updatedRecords || 0)}</strong> baris data diperbarui &amp; <strong>${formatNum(r.appendedMutasiRows || 0)}</strong> baris mutasi ditambahkan.`
      );
      showToast("Data lokal berhasil dikirim ke Google Sheets");
    } catch (err) {
      setSheetsStatusPill("offline", "Gagal Sinkron");
      setSheetsModalStatus("err", `Gagal mengirim ke Sheets: ${escapeHtml(err.message)}`);
    }
  }

  function disconnectGas() {
    gasUrl = "";
    try { localStorage.removeItem(GAS_URL_STORAGE_KEY); } catch {}
    el.gasUrlInput.value = "";
    setSheetsStatusPill("offline", "Mode Lokal");
    setSheetsModalStatus("", "Koneksi diputus. Aplikasi berjalan dalam Mode Lokal.");
    showToast("Koneksi Google Sheets diputus");
  }

  function openSheetsModal() {
    el.gasUrlInput.value = gasUrl;
    if (gasUrl) {
      setSheetsModalStatus("ok", "URL Apps Script tersimpan. Anda dapat menguji, memuat data dari Sheets, atau mengirim data lokal.");
    } else {
      setSheetsModalStatus("", "Belum terhubung. Tempel URL Web App Apps Script lalu klik <strong>Simpan &amp; Uji Koneksi</strong>.");
    }
    el.sheetsModal.classList.remove("hidden");
  }

  function backupDataJson() {
    const payload = {
      app: "DHKP_PBB_DESA_MUNJUL",
      version: 1,
      exportedAt: new Date().toISOString(),
      overrides,
      mutasiList
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cadangan_pbb_munjul_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Cadangan JSON berhasil diunduh");
  }

  function restoreDataJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (!parsed || typeof parsed !== "object") throw new Error("Format tidak valid");

        if (parsed.overrides && typeof parsed.overrides === "object") {
          Object.keys(overrides).forEach((k) => delete overrides[k]);
          Object.assign(overrides, parsed.overrides);
          saveOverrides(overrides);

          for (const rec of allRecords) {
            const ov = overrides[rec.id];
            const hasLuasOv = Boolean(ov && rec.origLuas === null && (ov.luas !== undefined || ov.wilayah !== undefined));
            const hasKolOv = Boolean(ov && ov.kolektor !== undefined && ov.kolektor !== rec.origKolektor);
            rec.luas = hasLuasOv && ov.luas !== undefined ? ov.luas : rec.origLuas;
            rec.wilayah = hasLuasOv && ov.wilayah !== undefined ? ov.wilayah : rec.origWilayah;
            rec.kolektor = hasKolOv ? ov.kolektor : rec.origKolektor;
            rec.isLuasEdited = rec.origLuas === null && (rec.luas !== rec.origLuas || rec.wilayah !== rec.origWilayah);
            rec.isKolektorEdited = rec.kolektor !== rec.origKolektor;
            rec.isEdited = rec.isLuasEdited || rec.isKolektorEdited;
            rec.kolektorLabel = rec.kolektor || "(Tanpa Kolektor)";
            rec.searchText = buildRecordSearchText(rec);
          }
          compareRowsAll.forEach((c) => refreshCompareRow(c.nop));
        }

        if (Array.isArray(parsed.mutasiList)) {
          mutasiList.length = 0;
          mutasiList.push(...parsed.mutasiList);
          saveMutasiList(mutasiList);
        }

        rebuildMutasiIndexes();
        refreshKolektorOptions();
        applyFilters();
        showToast("Cadangan data berhasil dipulihkan");
      } catch {
        showToast("File cadangan JSON tidak valid");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function buildRekapTable(records, groupField, title, filterType) {
    const map = new Map();
    for (const r of records) {
      const key = r[groupField] || "";
      let item = map.get(key);
      if (!item) {
        item = { key, count: 0, sum: 0, lunas: 0 };
        map.set(key, item);
      }
      item.count++;
      item.sum += r.ketetapan;
      if (r.lunas) item.lunas++;
    }
    const rows = Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key, "id"));
    let totalCount = 0;
    let totalSum = 0;
    rows.forEach((x) => {
      totalCount += x.count;
      totalSum += x.sum;
    });

    return `
      <div class="rekap-section">
        <h3>${title}</h3>
        <table class="rekap-table">
          <thead>
            <tr>
              <th>${groupField === "kolektor" ? "Nama Kolektor" : "Blok"}</th>
              <th class="text-right">Jumlah SPPT</th>
              <th class="text-right">Total Ketetapan</th>
              <th class="text-right">Tercatat Lunas</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((row) => {
                const label =
                  groupField === "kolektor"
                    ? row.key || "(Tanpa Kolektor)"
                    : `Blok ${row.key}`;
                const filterVal = row.key === "" ? "__EMPTY__" : row.key;
                return `
                  <tr class="clickable-row" data-filter-type="${filterType}" data-filter-val="${escapeHtml(filterVal)}">
                    <td><strong>${escapeHtml(label)}</strong></td>
                    <td class="text-right num-cell">${formatNum(row.count)}</td>
                    <td class="text-right num-cell">${formatRp(row.sum)}</td>
                    <td class="text-right num-cell">${formatNum(row.lunas)}</td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
          <tfoot>
            <tr style="background:#f5f8f6;font-weight:700">
              <td>Total</td>
              <td class="text-right num-cell">${formatNum(totalCount)}</td>
              <td class="text-right num-cell">${formatRp(totalSum)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function openRekapModal() {
    const r2017 = allRecords.filter((r) => r.tahun === 2017);
    const r2019 = allRecords.filter((r) => r.tahun === 2019);

    el.rekapModalBody.innerHTML = `
      ${buildRekapTable(r2017, "kolektor", "Rekapitulasi Kolektor — DHKP 2017 (4.212 SPPT)", "kolektor-2017")}
      ${buildRekapTable(r2019, "kolektor", "Rekapitulasi Kolektor — DHKP 2019 (4.682 SPPT)", "kolektor-2019")}
      ${buildRekapTable(allRecords, "blok", "Rekapitulasi per Blok — Gabungan 2017 & 2019", "blok-ALL")}
    `;
    el.rekapModal.classList.remove("hidden");
  }

  function exportCsv() {
    const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [];
    if (state.mode === "records") {
      lines.push(
        ["TAHUN", "SHEET", "NO_BARIS", "NOP_18", "NOP_FORMAT", "BLOK", "URUT", "NAMA_WP", "KETETAPAN_PBB", "LUAS", "WILAYAH_KET", "KOLEKTOR", "LUNAS_DIBAYAR"]
          .map(csvEscape)
          .join(",")
      );
      for (const r of state.filteredRecords) {
        lines.push(
          [
            r.tahun,
            r.sheet,
            r.row,
            `="${r.nop}"`,
            r.nopFmt,
            `="${r.blok}"`,
            `="${r.urut}"`,
            r.nama,
            r.ketetapan,
            r.luas ?? "",
            r.wilayah,
            r.kolektor,
            r.lunas
          ]
            .map(csvEscape)
            .join(",")
        );
      }
    } else if (state.mode === "compare") {
      lines.push(
        ["NOP_18", "NOP_FORMAT", "BLOK", "URUT", "NAMA_2017", "NAMA_2019", "PAJAK_2017", "PAJAK_2019", "SELISIH", "KOLEKTOR_2017", "KOLEKTOR_2019"]
          .map(csvEscape)
          .join(",")
      );
      for (const c of state.filteredCompare) {
        lines.push(
          [
            `="${c.nop}"`,
            c.nopFmt,
            `="${c.blok}"`,
            `="${c.urut}"`,
            c.nama2017,
            c.nama2019,
            c.pajak2017 ?? "",
            c.pajak2019 ?? "",
            c.selisih ?? "",
            c.kol2017,
            c.kol2019
          ]
            .map(csvEscape)
            .join(",")
        );
      }
    } else {
      lines.push(
        ["TANGGAL_MUTASI", "NO_BERKAS", "JENIS_MUTASI", "SHEET_ASAL", "NOP_INDUK", "NAMA_WP_ASAL", "LUAS_AWAL", "KETETAPAN_ASAL", "KOLEKTOR_ASAL", "NAMA_PENERIMA", "LUAS_PENERIMA", "KETETAPAN_PENERIMA", "KOLEKTOR_PENERIMA", "NOP_BARU", "SISA_LUAS_INDUK", "SISA_KETETAPAN_INDUK", "CATATAN"]
          .map(csvEscape)
          .join(",")
      );
      for (const m of state.filteredMutasi) {
        const sisaL = m.sisaInduk && m.sisaInduk.luas !== null ? m.sisaInduk.luas : "";
        const sisaK = m.sisaInduk && m.sisaInduk.ketetapan !== null ? m.sisaInduk.ketetapan : "";
        for (const p of m.penerima || []) {
          lines.push(
            [
              m.tanggalMutasi,
              m.nomorBerkas,
              m.jenis,
              m.sourceSheet,
              `="${m.sourceNop}"`,
              m.sourceNama,
              m.luasAsal ?? "",
              m.ketetapanAsal,
              m.kolektorAsal,
              p.nama,
              p.luas ?? "",
              p.ketetapan ?? "",
              p.kolektor,
              p.nopBaru ? `="${p.nopBaru}"` : "",
              sisaL,
              sisaK,
              m.catatan
            ]
              .map(csvEscape)
              .join(",")
          );
        }
      }
    }

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dhkp_munjul_${state.mode}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("File CSV berhasil diunduh");
  }

  function switchMode(mode) {
    state.mode = mode;
    state.page = 1;
    el.tabRecords.classList.toggle("active", mode === "records");
    el.tabRecords.setAttribute("aria-selected", String(mode === "records"));
    el.tabCompare.classList.toggle("active", mode === "compare");
    el.tabCompare.setAttribute("aria-selected", String(mode === "compare"));
    el.tabMutasi.classList.toggle("active", mode === "mutasi");
    el.tabMutasi.setAttribute("aria-selected", String(mode === "mutasi"));

    el.filterTahun.disabled = mode !== "records";
    el.wrapFilterLunas.classList.toggle("hidden", mode !== "records");
    el.wrapFilterLuas.classList.toggle("hidden", mode !== "records");
    el.wrapFilterDiff.classList.toggle("hidden", mode !== "compare");
    el.wrapFilterMutasiJenis.classList.toggle("hidden", mode !== "mutasi");
    el.mutasiMenuBar.classList.toggle("hidden", mode !== "mutasi");
    el.btnBackupJson.classList.toggle("hidden", mode !== "mutasi");
    el.btnRestoreJson.classList.toggle("hidden", mode !== "mutasi");
    el.mutasiDropdownMenu.classList.add("hidden");
    el.btnMenuMutasi.setAttribute("aria-expanded", "false");
    render();
  }

  // Event listeners
  let searchTimer = null;
  el.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = el.searchInput.value;
      state.page = 1;
      applyFilters();
    }, 90);
  });

  el.btnClearSearch.addEventListener("click", () => {
    el.searchInput.value = "";
    state.query = "";
    state.page = 1;
    applyFilters();
    el.searchInput.focus();
  });

  el.btnResetFilters.addEventListener("click", () => {
    el.searchInput.value = "";
    el.filterTahun.value = "ALL";
    el.filterBlok.value = "ALL";
    el.filterKolektor.value = "ALL";
    el.filterLunas.value = "ALL";
    el.filterDiff.value = "ALL";
    el.filterMutasiJenis.value = "ALL";
    el.filterNominal.value = "ALL";
    el.filterLuas.value = "ALL";
    state.query = "";
    state.tahun = "ALL";
    state.blok = "ALL";
    state.kolektor = "ALL";
    state.lunas = "ALL";
    state.diff = "ALL";
    state.mutasiJenis = "ALL";
    state.nominal = "ALL";
    state.luasFilter = "ALL";
    state.page = 1;
    applyFilters();
  });

  el.filterTahun.addEventListener("change", () => {
    state.tahun = el.filterTahun.value;
    state.page = 1;
    applyFilters();
  });
  el.filterBlok.addEventListener("change", () => {
    state.blok = el.filterBlok.value;
    state.page = 1;
    applyFilters();
  });
  el.filterKolektor.addEventListener("change", () => {
    state.kolektor = el.filterKolektor.value;
    state.page = 1;
    applyFilters();
  });
  el.filterLunas.addEventListener("change", () => {
    state.lunas = el.filterLunas.value;
    state.page = 1;
    applyFilters();
  });
  el.filterDiff.addEventListener("change", () => {
    state.diff = el.filterDiff.value;
    state.page = 1;
    applyFilters();
  });
  el.filterMutasiJenis.addEventListener("change", () => {
    state.mutasiJenis = el.filterMutasiJenis.value;
    state.page = 1;
    applyFilters();
  });
  el.filterNominal.addEventListener("change", () => {
    state.nominal = el.filterNominal.value;
    state.page = 1;
    applyFilters();
  });
  el.filterLuas.addEventListener("change", () => {
    state.luasFilter = el.filterLuas.value;
    state.page = 1;
    applyFilters();
  });

  el.pageSizeSelect.addEventListener("change", () => {
    state.pageSize = Number(el.pageSizeSelect.value);
    state.page = 1;
    render();
  });

  el.tabRecords.addEventListener("click", () => switchMode("records"));
  el.tabCompare.addEventListener("click", () => switchMode("compare"));
  el.tabMutasi.addEventListener("click", () => switchMode("mutasi"));

  el.btnBackupJson.addEventListener("click", backupDataJson);
  el.btnRestoreJson.addEventListener("click", () => el.restoreFileInput.click());
  el.restoreFileInput.addEventListener("change", () => {
    if (el.restoreFileInput.files && el.restoreFileInput.files[0]) {
      restoreDataJson(el.restoreFileInput.files[0]);
      el.restoreFileInput.value = "";
    }
  });

  // Menu "Mutasi" di tab Data Mutasi PBB
  el.btnMenuMutasi.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = el.mutasiDropdownMenu.classList.toggle("hidden");
    el.btnMenuMutasi.setAttribute("aria-expanded", String(!isHidden));
  });
  el.mutasiMenuBar.addEventListener("click", (e) => {
    const optBtn = e.target.closest("[data-open-mutasi]");
    if (!optBtn) return;
    el.mutasiDropdownMenu.classList.add("hidden");
    el.btnMenuMutasi.setAttribute("aria-expanded", "false");
    openMutasiModal(null, optBtn.dataset.openMutasi);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#mutasiDropdown")) {
      el.mutasiDropdownMenu.classList.add("hidden");
      el.btnMenuMutasi.setAttribute("aria-expanded", "false");
    }
  });

  document.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      else {
        state.sortKey = key;
        state.sortDir = key === "ketetapan" || key === "luas" ? "desc" : "asc";
      }
      state.page = 1;
      applyFilters();
    });
  });

  document.querySelectorAll("th.csortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.csort;
      if (state.csortKey === key) state.csortDir = state.csortDir === "asc" ? "desc" : "asc";
      else {
        state.csortKey = key;
        state.csortDir = key === "pajak2017" || key === "pajak2019" || key === "selisih" ? "desc" : "asc";
      }
      state.page = 1;
      applyFilters();
    });
  });

  // Table click delegation
  function handleTableClick(e) {
    const mutBtn = e.target.closest("[data-mutasi-src]");
    if (mutBtn) {
      e.stopPropagation();
      openMutasiModal(mutBtn.dataset.mutasiSrc);
      return;
    }
    const mutViewBtn = e.target.closest(".btn-mutasi-view");
    if (mutViewBtn) {
      e.stopPropagation();
      openMutasiDetailModal(mutViewBtn.dataset.mutasiId);
      return;
    }
    const mutDelBtn = e.target.closest(".btn-mutasi-del");
    if (mutDelBtn) {
      e.stopPropagation();
      deleteMutasi(mutDelBtn.dataset.mutasiId);
      return;
    }
    const fillBtn = e.target.closest(".btn-inline-fill");
    if (fillBtn) {
      e.stopPropagation();
      openDetailModal(fillBtn.dataset.nop, fillBtn.dataset.id, fillBtn.dataset.focus || "luas");
      return;
    }
    const copyBtn = e.target.closest(".btn-copy");
    if (copyBtn) {
      e.stopPropagation();
      copyText(copyBtn.dataset.nop, "NOP");
      return;
    }
    const detailBtn = e.target.closest(".btn-detail");
    if (detailBtn) {
      e.stopPropagation();
      openDetailModal(detailBtn.dataset.nop, detailBtn.dataset.id, false);
      return;
    }
    const tr = e.target.closest("tbody tr");
    if (tr && tr.dataset.mutasiDetail) {
      openMutasiDetailModal(tr.dataset.mutasiDetail);
      return;
    }
    if (tr && tr.dataset.nop) {
      openDetailModal(tr.dataset.nop, tr.dataset.id, false);
    }
  }

  el.recordsTbody.addEventListener("click", handleTableClick);
  el.compareTbody.addEventListener("click", handleTableClick);
  el.mutasiTbody.addEventListener("click", handleTableClick);

  function getActiveModeList() {
    if (state.mode === "records") return state.filteredRecords;
    if (state.mode === "compare") return state.filteredCompare;
    return state.filteredMutasi;
  }

  // Pagination buttons
  el.btnFirstPage.addEventListener("click", () => {
    state.page = 1;
    render();
  });
  el.btnPrevPage.addEventListener("click", () => {
    if (state.page > 1) {
      state.page--;
      render();
    }
  });
  el.btnNextPage.addEventListener("click", () => {
    const list = getActiveModeList();
    const totalPages = Math.max(1, Math.ceil(list.length / state.pageSize));
    if (state.page < totalPages) {
      state.page++;
      render();
    }
  });
  el.btnLastPage.addEventListener("click", () => {
    const list = getActiveModeList();
    state.page = Math.max(1, Math.ceil(list.length / state.pageSize));
    render();
  });

  // Modals & Actions
  el.btnCopyDetailNop.addEventListener("click", () => {
    if (el.btnCopyDetailNop.dataset.nop) copyText(el.btnCopyDetailNop.dataset.nop, "NOP");
  });
  el.btnCloseDetail.addEventListener("click", () => el.detailModal.classList.add("hidden"));
  el.detailModal.addEventListener("click", (e) => {
    if (e.target === el.detailModal) el.detailModal.classList.add("hidden");
  });
  el.detailModalBody.addEventListener("click", (e) => {
    const mutSrcBtn = e.target.closest("[data-mutasi-src]");
    if (mutSrcBtn) {
      openMutasiModal(mutSrcBtn.dataset.mutasiSrc);
      return;
    }
    const mutViewBtn = e.target.closest(".btn-mutasi-view");
    if (mutViewBtn) {
      openMutasiDetailModal(mutViewBtn.dataset.mutasiId);
      return;
    }
    const saveBtn = e.target.closest(".btn-save-luas");
    if (saveBtn) {
      saveRecordEdit(saveBtn.dataset.saveId, saveBtn.dataset.nop);
      return;
    }
    const resetBtn = e.target.closest(".btn-reset-luas");
    if (resetBtn) {
      resetRecordEdit(resetBtn.dataset.resetId, resetBtn.dataset.nop);
    }
  });

  // Mutasi modal listeners
  el.btnCloseMutasi.addEventListener("click", () => el.mutasiModal.classList.add("hidden"));
  el.mutasiModal.addEventListener("click", (e) => {
    if (e.target === el.mutasiModal) el.mutasiModal.classList.add("hidden");
  });
  el.mutasiModalBody.addEventListener("click", (e) => {
    const pickBtn = e.target.closest(".btn-pick-source");
    if (pickBtn && mutasiDraft) {
      updateMutasiDraftFromDom();
      const picked = byId.get(pickBtn.dataset.pickId);
      if (picked) {
        applySourceToDraft(picked);
        renderMutasiModal();
      }
      return;
    }
    if (e.target.closest("#btnToggleSourcePicker") && mutasiDraft) {
      updateMutasiDraftFromDom();
      mutasiDraft.pickerOpen = !mutasiDraft.pickerOpen;
      renderMutasiModal();
      if (mutasiDraft.pickerOpen) {
        const qInput = el.mutasiModalBody.querySelector("#mutSourceSearch");
        if (qInput) qInput.focus();
      }
      return;
    }
    if (e.target.closest("#btnHidePicker") && mutasiDraft) {
      updateMutasiDraftFromDom();
      mutasiDraft.pickerOpen = false;
      renderMutasiModal();
      return;
    }
    const typeCard = e.target.closest("[data-mutasi-type]");
    if (typeCard && mutasiDraft) {
      updateMutasiDraftFromDom();
      mutasiDraft.jenis = typeCard.dataset.mutasiType;
      renderMutasiModal();
      return;
    }
    if (e.target.closest("#btnAddMutasiPart") && mutasiDraft) {
      updateMutasiDraftFromDom();
      const rec = byId.get(mutasiDraft.sourceId);
      mutasiDraft.partPenerima.push(createEmptyPenerima(rec ? rec.kolektor : "", ""));
      renderMutasiModal();
      return;
    }
    const remBtn = e.target.closest(".btn-remove-part");
    if (remBtn && mutasiDraft) {
      updateMutasiDraftFromDom();
      const idx = Number(remBtn.dataset.partIdx);
      if (mutasiDraft.partPenerima.length > 1) {
        mutasiDraft.partPenerima.splice(idx, 1);
        renderMutasiModal();
      }
      return;
    }
    if (e.target.closest("#btnAddMutasiFull") && mutasiDraft) {
      updateMutasiDraftFromDom();
      const rec = byId.get(mutasiDraft.sourceId);
      mutasiDraft.fullPenerima.push(createEmptyPenerima(rec ? rec.kolektor : "", ""));
      renderMutasiModal();
      return;
    }
    if (e.target.closest("#btnSplitTwoFull") && mutasiDraft) {
      updateMutasiDraftFromDom();
      const rec = byId.get(mutasiDraft.sourceId);
      if (mutasiDraft.fullPenerima.length === 1) {
        mutasiDraft.fullPenerima[0].ketetapan = "";
        mutasiDraft.fullPenerima[0].luas = "";
        mutasiDraft.fullPenerima.push(createEmptyPenerima(rec ? rec.kolektor : "", ""));
      }
      renderMutasiModal();
      return;
    }
    const remFullBtn = e.target.closest(".btn-remove-full");
    if (remFullBtn && mutasiDraft) {
      updateMutasiDraftFromDom();
      const idx = Number(remFullBtn.dataset.fullIdx);
      if (mutasiDraft.fullPenerima.length > 1) {
        mutasiDraft.fullPenerima.splice(idx, 1);
        renderMutasiModal();
      }
      return;
    }
    if (e.target.closest("#btnProportionalTax") || e.target.closest("#btnProportionalFullTax")) {
      applyProportionalTax();
      return;
    }
    if (e.target.closest("#btnCancelMutasi")) {
      el.mutasiModal.classList.add("hidden");
      return;
    }
    if (e.target.closest("#btnSaveMutasi")) {
      submitMutasi();
    }
  });
  el.mutasiModalBody.addEventListener("input", (e) => {
    if (!mutasiDraft) return;
    if (e.target.id === "mutSourceSearch") {
      mutasiDraft.pickerQuery = e.target.value;
      const tbody = el.mutasiModalBody.querySelector("#mutSourcePickerTbody");
      if (tbody) tbody.innerHTML = renderSourcePickerRowsHtml();
      return;
    }
    if (mutasiDraft.jenis !== "SEBAGIAN") return;
    if (e.target.id === "mutSisaKetetapan") {
      e.target.dataset.manual = e.target.value.trim() === "" ? "0" : "1";
    }
    if (
      e.target.id === "mutasiLuasAsal" ||
      e.target.classList.contains("mp-luas") ||
      e.target.classList.contains("mp-ketetapan")
    ) {
      updateMutasiDraftFromDom();
      refreshSisaSummaryBanner();
    }
  });
  el.mutasiModalBody.addEventListener("change", (e) => {
    if (!mutasiDraft) return;
    if (e.target.id === "mutSourceTahun") {
      mutasiDraft.pickerTahun = e.target.value;
      const tbody = el.mutasiModalBody.querySelector("#mutSourcePickerTbody");
      if (tbody) tbody.innerHTML = renderSourcePickerRowsHtml();
    }
  });

  // Mutasi Detail / Print modal listeners
  el.btnCloseMutasiDetail.addEventListener("click", () => el.mutasiDetailModal.classList.add("hidden"));
  el.mutasiDetailModal.addEventListener("click", (e) => {
    if (e.target === el.mutasiDetailModal) el.mutasiDetailModal.classList.add("hidden");
  });
  el.btnPrintMutasiDetail.addEventListener("click", () => {
    document.body.classList.add("printing-mutasi-detail");
    window.print();
    setTimeout(() => document.body.classList.remove("printing-mutasi-detail"), 300);
  });
  window.addEventListener("afterprint", () => {
    document.body.classList.remove("printing-mutasi-detail");
  });
  el.detailModalBody.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const box = e.target.closest(".edit-luas-box");
    if (!box) return;
    e.preventDefault();
    const saveBtn = box.querySelector(".btn-save-luas");
    if (saveBtn) saveRecordEdit(saveBtn.dataset.saveId, saveBtn.dataset.nop);
  });

  el.btnRekap.addEventListener("click", openRekapModal);
  el.btnCloseRekap.addEventListener("click", () => el.rekapModal.classList.add("hidden"));
  el.rekapModal.addEventListener("click", (e) => {
    if (e.target === el.rekapModal) el.rekapModal.classList.add("hidden");
  });
  el.rekapModalBody.addEventListener("click", (e) => {
    const row = e.target.closest("tr.clickable-row");
    if (!row) return;
    const ftype = row.dataset.filterType;
    const fval = row.dataset.filterVal;
    if (ftype === "kolektor-2017" || ftype === "kolektor-2019") {
      const yr = ftype.endsWith("2017") ? "2017" : "2019";
      switchMode("records");
      el.filterTahun.value = yr;
      el.filterKolektor.value = fval;
      state.tahun = yr;
      state.kolektor = fval;
    } else if (ftype === "blok-ALL") {
      el.filterBlok.value = fval;
      state.blok = fval;
    }
    state.page = 1;
    el.rekapModal.classList.add("hidden");
    applyFilters();
  });

  el.btnExportCsv.addEventListener("click", exportCsv);
  el.btnPrint.addEventListener("click", () => window.print());

  // Google Sheets modal & sync listeners
  el.btnSheetsConfig.addEventListener("click", openSheetsModal);
  el.btnSyncSheets.addEventListener("click", () => pullFromSheets(false));
  el.btnCloseSheets.addEventListener("click", () => el.sheetsModal.classList.add("hidden"));
  el.sheetsModal.addEventListener("click", (e) => {
    if (e.target === el.sheetsModal) el.sheetsModal.classList.add("hidden");
  });
  el.btnTestGas.addEventListener("click", testGasConnection);
  el.btnPullSheets.addEventListener("click", () => pullFromSheets(false));
  el.btnPushSheets.addEventListener("click", pushToSheets);
  el.btnDisconnectGas.addEventListener("click", disconnectGas);

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      el.detailModal.classList.add("hidden");
      el.rekapModal.classList.add("hidden");
      el.mutasiModal.classList.add("hidden");
      el.mutasiDetailModal.classList.add("hidden");
      el.sheetsModal.classList.add("hidden");
      return;
    }
    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    if ((e.key === "/" || (e.ctrlKey && e.key.toLowerCase() === "k")) && activeTag !== "INPUT" && activeTag !== "SELECT") {
      e.preventDefault();
      el.searchInput.focus();
      el.searchInput.select();
    }
  });

  initDropdowns();
  applyFilters();
  if (gasUrl) {
    setSheetsStatusPill("online", "Terhubung: Sheets");
    pullFromSheets(true);
  } else {
    setSheetsStatusPill("offline", "Mode Lokal");
  }
})();

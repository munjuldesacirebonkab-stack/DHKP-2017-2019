(function () {
  "use strict";

  const db = window.PBB_DATABASE;
  if (!db || !Array.isArray(db.records)) {
    document.body.innerHTML =
      '<div style="padding:32px;font-family:sans-serif"><h2>Database belum dimuat</h2><p>Pastikan file <code>data/pbb-data.js</code> berada di folder yang sama.</p></div>';
    return;
  }

  const STORAGE_KEY = "pbb_munjul_luas_overrides_v1";

  function loadOverrides() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveOverrides(map) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Abaikan jika penyimpanan browser penuh/terbatas
    }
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

  const allRecords = db.records.map((r) => {
    const blokUrut = `${r.blok}-${r.urut}`;
    const ov = overrides[r.id];
    const hasLuasOv = Boolean(ov && r.luas === null && (ov.luas !== undefined || ov.wilayah !== undefined));
    const hasKolOv = Boolean(ov && ov.kolektor !== undefined && ov.kolektor !== r.kolektor);
    const luasVal = hasLuasOv && ov.luas !== undefined ? ov.luas : r.luas;
    const wilayahVal = hasLuasOv && ov.wilayah !== undefined ? ov.wilayah : r.wilayah;
    const kolektorVal = hasKolOv ? ov.kolektor : r.kolektor;
    const isLuasEdited = r.luas === null && (luasVal !== r.luas || wilayahVal !== r.wilayah);
    const isKolektorEdited = kolektorVal !== r.kolektor;

    const rec = {
      ...r,
      origLuas: r.luas,
      origWilayah: r.wilayah,
      origKolektor: r.kolektor,
      luas: luasVal,
      wilayah: wilayahVal,
      kolektor: kolektorVal,
      isLuasEdited,
      isKolektorEdited,
      isEdited: isLuasEdited || isKolektorEdited,
      blokUrut,
      kolektorLabel: kolektorVal || "(Tanpa Kolektor)",
      searchText: "",
      nopLower: r.nop.toLowerCase()
    };
    rec.searchText = buildRecordSearchText(rec);
    byId.set(rec.id, rec);
    return rec;
  });

  // Indeks per NOP untuk pencocokan cepat 2017 vs 2019
  const byNop = new Map();
  for (const r of allRecords) {
    let pair = byNop.get(r.nop);
    if (!pair) {
      pair = { nop: r.nop, nopFmt: r.nopFmt, blok: r.blok, urut: r.urut, blokUrut: r.blokUrut, r2017: null, r2019: null };
      byNop.set(r.nop, pair);
    }
    if (r.tahun === 2017) pair.r2017 = r;
    else if (r.tahun === 2019) pair.r2019 = r;
  }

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

  const compareByNop = new Map();
  const compareRowsAll = Array.from(byNop.values()).map((p) => {
    const row = buildCompareRow(p);
    compareByNop.set(p.nop, row);
    return row;
  });

  function refreshCompareRow(nop) {
    const pair = byNop.get(nop);
    const target = compareByNop.get(nop);
    if (!pair || !target) return;
    Object.assign(target, buildCompareRow(pair));
  }

  // State UI
  const state = {
    mode: "records", // "records" | "compare"
    query: "",
    tahun: "ALL",
    blok: "ALL",
    kolektor: "ALL",
    lunas: "ALL",
    diff: "ALL",
    nominal: "ALL",
    luasFilter: "ALL",
    sortKey: "nop",
    sortDir: "asc",
    csortKey: "nop",
    csortDir: "asc",
    page: 1,
    pageSize: 50,
    filteredRecords: [],
    filteredCompare: []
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
    filterNominal: document.getElementById("filterNominal"),
    filterLuas: document.getElementById("filterLuas"),
    wrapFilterLunas: document.getElementById("wrapFilterLunas"),
    wrapFilterDiff: document.getElementById("wrapFilterDiff"),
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
    badgeRecords: document.getElementById("badgeRecords"),
    badgeCompare: document.getElementById("badgeCompare"),
    pageSizeSelect: document.getElementById("pageSizeSelect"),
    recordsTableWrap: document.getElementById("recordsTableWrap"),
    compareTableWrap: document.getElementById("compareTableWrap"),
    recordsTbody: document.getElementById("recordsTbody"),
    compareTbody: document.getElementById("compareTbody"),
    emptyState: document.getElementById("emptyState"),
    paginationBar: document.getElementById("paginationBar"),
    paginationInfo: document.getElementById("paginationInfo"),
    pageIndicator: document.getElementById("pageIndicator"),
    btnFirstPage: document.getElementById("btnFirstPage"),
    btnPrevPage: document.getElementById("btnPrevPage"),
    btnNextPage: document.getElementById("btnNextPage"),
    btnLastPage: document.getElementById("btnLastPage"),

    printSummaryLine: document.getElementById("printSummaryLine"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    btnPrint: document.getElementById("btnPrint"),
    btnRekap: document.getElementById("btnRekap"),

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
    const kolektors = Array.from(new Set(allRecords.map((r) => r.kolektor).filter(Boolean))).sort((a, b) =>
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
    for (const r of allRecords) {
      if (state.tahun !== "ALL" && String(r.tahun) !== state.tahun) continue;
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

    // Reset button visibility
    const hasFilter =
      state.query.trim() !== "" ||
      state.tahun !== "ALL" ||
      state.blok !== "ALL" ||
      state.kolektor !== "ALL" ||
      state.lunas !== "ALL" ||
      state.diff !== "ALL" ||
      state.nominal !== "ALL" ||
      state.luasFilter !== "ALL";
    el.btnResetFilters.classList.toggle("hidden", !hasFilter);
    el.btnClearSearch.classList.toggle("hidden", state.query === "");

    el.badgeRecords.textContent = formatNum(filteredRec.length);
    el.badgeCompare.textContent = formatNum(filteredCmp.length);

    render();
  }

  function updateKPIs() {
    if (state.mode === "records") {
      const list = state.filteredRecords;
      let sum = 0;
      let cnt17 = 0;
      let cnt19 = 0;
      let lunasCnt = 0;
      let lunasSum = 0;
      for (const r of list) {
        sum += r.ketetapan;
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
      const avg = list.length ? Math.round(sum / list.length) : 0;

      el.kpiCountLabel.textContent = "Objek Pajak Ditemukan";
      el.kpiCount.textContent = formatNum(list.length);
      el.kpiCountSub.textContent = `2017: ${formatNum(cnt17)} • 2019: ${formatNum(cnt19)}`;

      el.kpiSumLabel.textContent = "Total Ketetapan PBB";
      el.kpiSum.textContent = formatRp(sum);
      el.kpiSumSub.textContent = list.length === allRecords.length ? "Seluruh database 2017 & 2019" : "Sesuai hasil filter aktif";

      el.kpiAvgLabel.textContent = "Rata-Rata Ketetapan";
      el.kpiAvg.textContent = formatRp(avg);
      el.kpiAvgSub.textContent = "Per objek pajak SPPT";

      el.kpiFourthLabel.textContent = "Lunas Tercatat (2017)";
      el.kpiFourth.textContent = formatNum(lunasCnt);
      el.kpiFourthSub.textContent = lunasCnt ? formatRp(lunasSum) : "Tidak ada tanggal lunas di filter ini";

      el.printSummaryLine.textContent = `Mode Daftar Data | Total: ${formatNum(list.length)} objek pajak | Ketetapan: ${formatRp(sum)}`;
    } else {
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

    const activeList = state.mode === "records" ? state.filteredRecords : state.filteredCompare;
    const total = activeList.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * state.pageSize;
    const endIdx = Math.min(total, startIdx + state.pageSize);
    const pageItems = activeList.slice(startIdx, endIdx);
    const qTokens = parseQuery(state.query).tokens;

    el.emptyState.classList.toggle("hidden", total > 0);
    el.paginationBar.classList.toggle("hidden", total === 0);

    if (state.mode === "records") {
      el.recordsTableWrap.classList.remove("hidden");
      el.compareTableWrap.classList.add("hidden");

      if (!pageItems.length) {
        el.recordsTbody.innerHTML = "";
      } else {
        el.recordsTbody.innerHTML = pageItems
          .map((r) => {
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

            let statusCell = '<span class="pill pill-muted">-</span>';
            if (r.lunas) {
              statusCell = `<span class="pill pill-lunas">Lunas ${escapeHtml(r.lunas)}</span>`;
            }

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
                    <button type="button" class="btn btn-sm btn-detail" data-id="${escapeHtml(r.id)}" data-nop="${escapeHtml(r.nop)}">Detail</button>
                    <button type="button" class="btn btn-sm btn-copy" data-nop="${escapeHtml(r.nop)}" title="Salin 18 digit NOP">Salin</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");
      }
    } else {
      el.recordsTableWrap.classList.add("hidden");
      el.compareTableWrap.classList.remove("hidden");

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

    return `
      <div class="detail-box ${isSelected ? "active-box" : ""}">
        <div class="detail-box-head">
          <strong>${escapeHtml(rec.sheet)} (Baris Excel #${rec.row})</strong>
          <span class="pill ${pillClass}">${rec.tahun}</span>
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
    refreshCompareRow(nop);
    refreshKolektorOptions();
    applyFilters();
    openDetailModal(nop, id, false);
    showToast(isEdited ? "Perubahan data berhasil disimpan" : "Data dikembalikan ke bawaan Excel");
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
    refreshCompareRow(nop);
    refreshKolektorOptions();
    applyFilters();
    openDetailModal(nop, id, false);
    showToast("Data dikembalikan ke bawaan Excel");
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
    } else {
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

    el.filterTahun.disabled = mode === "compare";
    el.wrapFilterLunas.classList.toggle("hidden", mode === "compare");
    el.wrapFilterLuas.classList.toggle("hidden", mode === "compare");
    el.wrapFilterDiff.classList.toggle("hidden", mode === "records");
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
    el.filterNominal.value = "ALL";
    el.filterLuas.value = "ALL";
    state.query = "";
    state.tahun = "ALL";
    state.blok = "ALL";
    state.kolektor = "ALL";
    state.lunas = "ALL";
    state.diff = "ALL";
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
    if (tr && tr.dataset.nop) {
      openDetailModal(tr.dataset.nop, tr.dataset.id, false);
    }
  }

  el.recordsTbody.addEventListener("click", handleTableClick);
  el.compareTbody.addEventListener("click", handleTableClick);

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
    const list = state.mode === "records" ? state.filteredRecords : state.filteredCompare;
    const totalPages = Math.max(1, Math.ceil(list.length / state.pageSize));
    if (state.page < totalPages) {
      state.page++;
      render();
    }
  });
  el.btnLastPage.addEventListener("click", () => {
    const list = state.mode === "records" ? state.filteredRecords : state.filteredCompare;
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

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      el.detailModal.classList.add("hidden");
      el.rekapModal.classList.add("hidden");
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
})();

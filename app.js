(() => {
  const CACHE_KEY = 'atgarei_sheet_cache_v2';
  const INSTALL_DISMISSED_KEY = 'atgarei_install_dismissed_session';
  const SECTION_ORDER = ['לוחות ומידע', 'טפסי תיקונים', 'הדרכות'];
  const DAILY_SECTION = 'שגרה יומיומית';
  const ROLES_SECTION = 'לפי תפקיד';
  const DESKTOP_BADGE = 'למחשב';

  const el = (id) => document.getElementById(id);
  let toastTimer = null;

  function isMobileOrTouch() {
    return (
      window.matchMedia('(max-width: 768px)').matches ||
      window.matchMedia('(hover: none) and (pointer: coarse)').matches
    );
  }

  function safeUrl(raw) {
    if (!raw) return '#';
    const u = String(raw).trim();
    if (u.startsWith('#') || u.startsWith('/') || u.startsWith('./')) return u;
    try {
      const parsed = new URL(u, location.href);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
    } catch {}
    return '#';
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function makeCopyHint() {
    const span = makeEl('span', 'copy-hint');
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML =
      '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35"><rect x="5" y="5" width="8.5" height="8.5"/><path d="M11 5V2.5H2.5V11H5"/></svg><span>העתקה</span>';
    return span;
  }

  function showToast(message) {
    const node = el('toast');
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.hidden = true;
    }, 2800);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    return new Promise((resolve) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
      resolve();
    });
  }

  function wireDesktopOnlyLink(anchor, url, badges) {
    const hasDesktopBadge = Array.isArray(badges) && badges.includes(DESKTOP_BADGE);
    if (!hasDesktopBadge) return false;

    anchor.classList.add('desktop-only');
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.addEventListener('click', (e) => {
      if (!isMobileOrTouch()) return;
      e.preventDefault();
      copyToClipboard(url).then(() => {
        showToast('הקישור הועתק ללוח — לפתיחה במחשב');
      });
    });
    return true;
  }

  // RFC 4180 CSV parser supporting quotes, escaped quotes, commas, newlines in quotes, and Hebrew UTF-8
  function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const src = text.replace(/^\uFEFF/, '');

    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r') {
        if (src[i + 1] === '\n') i++;
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  }

  function parseBadges(raw) {
    if (!raw) return [];
    return String(raw)
      .split(/[,·]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function splitDescAndNote(raw) {
    if (!raw) return { desc: '', note: '' };
    const str = String(raw).trim();
    const pipeIdx = str.indexOf('|');
    const nlIdx = str.indexOf('\n');
    let splitAt = -1;
    if (pipeIdx >= 0 && nlIdx >= 0) splitAt = Math.min(pipeIdx, nlIdx);
    else if (pipeIdx >= 0) splitAt = pipeIdx;
    else if (nlIdx >= 0) splitAt = nlIdx;

    if (splitAt < 0) return { desc: str, note: '' };
    return {
      desc: str.slice(0, splitAt).trim(),
      note: str.slice(splitAt + 1).trim(),
    };
  }

  function csvToItems(csvText) {
    const rows = parseCSV(csvText);
    if (rows.length < 2) return [];
    const header = rows[0].map((h) => h.trim());
    const idx = (names) => header.findIndex((h) => names.includes(h));

    const iVis = idx(['מוצג', 'visible']);
    const iSec = idx(['מדור', 'section']);
    const iTitle = idx(['כותרת', 'title']);
    const iUrl = idx(['קישור', 'url']);
    const iNote = idx(['הערה קצרה', 'הערה', 'note']);
    const iBadges = idx(['תגיות', 'badges']);

    const items = [];
    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const visRaw = iVis >= 0 ? (cells[iVis] || '').trim().toUpperCase() : '';
      if (visRaw !== 'TRUE') continue;
      const section = iSec >= 0 ? (cells[iSec] || '').trim() : '';
      const title = iTitle >= 0 ? (cells[iTitle] || '').trim() : '';
      const url = iUrl >= 0 ? (cells[iUrl] || '').trim() : '';
      const note = iNote >= 0 ? (cells[iNote] || '').trim() : '';
      const badges = iBadges >= 0 ? parseBadges(cells[iBadges] || '') : [];
      if (!section || !title) continue;
      items.push({ visible: true, section, title, url, note, badges });
    }
    return items;
  }

  function renderDaily(tools) {
    const list = el('daily');
    list.innerHTML = '';
    for (const tool of tools) {
      const li = document.createElement('li');
      const a = makeEl('a', 'tool');
      const url = safeUrl(tool.url);
      a.href = url;
      a.rel = 'noopener';
      const isDesktopOnly = wireDesktopOnlyLink(a, url, tool.badges);

      a.appendChild(makeEl('span', 'num', tool.num || ''));
      const tWrap = makeEl('div', 'tool-body');
      tWrap.appendChild(makeEl('div', 't', tool.title));
      if (tool.desc) tWrap.appendChild(makeEl('div', 'd', tool.desc));
      if (tool.note) tWrap.appendChild(makeEl('div', 'k', tool.note));
      a.appendChild(tWrap);
      a.appendChild(makeEl('span', 'arrow', '←'));
      if (isDesktopOnly) a.appendChild(makeCopyHint());

      li.appendChild(a);
      list.appendChild(li);
    }
  }

  function renderRoles(tools) {
    const wrap = el('roles');
    wrap.innerHTML = '';
    for (const tool of tools) {
      const a = makeEl('a', 'tool');
      const url = safeUrl(tool.url);
      a.href = url;
      a.rel = 'noopener';
      const isDesktopOnly = wireDesktopOnlyLink(a, url, tool.badges);

      const top = makeEl('div', 'role-top');
      top.appendChild(makeEl('span', 'num', tool.num || ''));
      if (Array.isArray(tool.badges) && tool.badges.length > 0) {
        top.appendChild(makeEl('span', 'role-tag', tool.badges.join(' · ')));
      }
      a.appendChild(top);

      const titleRow = makeEl('div', 'role-title-row');
      titleRow.appendChild(makeEl('div', 't', tool.title));
      titleRow.appendChild(makeEl('span', 'arrow', '←'));
      if (isDesktopOnly) titleRow.appendChild(makeCopyHint());
      a.appendChild(titleRow);

      if (tool.desc) a.appendChild(makeEl('div', 'd', tool.desc));
      if (tool.note) a.appendChild(makeEl('div', 'k', tool.note));

      wrap.appendChild(a);
    }
  }

  function renderDynamic(items) {
    const noticeEl = el('notice');
    const dynEl = el('dynamic');
    noticeEl.innerHTML = '';
    noticeEl.hidden = true;
    dynEl.innerHTML = '';

    const notices = [];
    const grouped = new Map();

    for (const item of items) {
      if (!item || !item.visible || !item.section || !item.title) continue;
      if (item.section === DAILY_SECTION || item.section === ROLES_SECTION) continue;
      if (item.section === 'הודעה זמנית') {
        notices.push(item);
      } else {
        if (!grouped.has(item.section)) grouped.set(item.section, []);
        grouped.get(item.section).push(item);
      }
    }

    if (notices.length > 0) {
      const n = notices[0];
      noticeEl.appendChild(makeEl('strong', '', 'הודעה זמנית'));
      if (n.url && n.url.trim() && n.url.trim() !== '#') {
        const link = makeEl('a', '', n.title);
        link.href = safeUrl(n.url);
        link.rel = 'noopener';
        noticeEl.appendChild(link);
      } else {
        noticeEl.appendChild(makeEl('span', '', n.title));
      }
      if (n.note) noticeEl.appendChild(makeEl('span', '', n.note));
      noticeEl.hidden = false;
    }

    const orderedSections = [
      ...SECTION_ORDER.filter((s) => grouped.has(s)),
      ...[...grouped.keys()].filter((s) => !SECTION_ORDER.includes(s))
    ];

    for (const secName of orderedSections) {
      const secItems = grouped.get(secName);
      if (!secItems || secItems.length === 0) continue;

      const sec = makeEl('section', 'dsec');
      sec.appendChild(makeEl('h2', '', secName));

      for (const it of secItems) {
        const a = makeEl('a', 'dlink');
        const url = safeUrl(it.url);
        a.href = url;
        a.rel = 'noopener';
        const isDesktopOnly = wireDesktopOnlyLink(a, url, it.badges);

        const body = makeEl('div', 'dlink-body');
        body.appendChild(makeEl('span', 'dt', it.title));
        if (it.note && it.note.trim()) {
          body.appendChild(makeEl('span', 'dn', it.note));
        }
        a.appendChild(body);

        const arrow = makeEl('span', 'darrow', '←');
        arrow.setAttribute('aria-hidden', 'true');
        a.appendChild(arrow);
        if (isDesktopOnly) a.appendChild(makeCopyHint());

        sec.appendChild(a);
      }

      dynEl.appendChild(sec);
    }
  }

  function applySheetItems(items, fallbackCoreTools) {
    const csvDailyRaw = items.filter((it) => it.visible && it.section === DAILY_SECTION);
    const csvRolesRaw = items.filter((it) => it.visible && it.section === ROLES_SECTION);

    if (csvDailyRaw.length > 0 || csvRolesRaw.length > 0) {
      let counter = 1;
      const toCoreTool = (it, group) => {
        const { desc, note } = splitDescAndNote(it.note);
        return {
          num: String(counter++).padStart(2, '0'),
          title: it.title,
          desc,
          note,
          url: it.url,
          group,
          badges: Array.isArray(it.badges) ? it.badges : [],
        };
      };
      renderDaily(csvDailyRaw.map((it) => toCoreTool(it, 'daily')));
      renderRoles(csvRolesRaw.map((it) => toCoreTool(it, 'roles')));
    } else if (Array.isArray(fallbackCoreTools)) {
      renderDaily(fallbackCoreTools.filter((t) => t.group === 'daily'));
      renderRoles(fallbackCoreTools.filter((t) => t.group === 'roles'));
    }

    renderDynamic(items);
  }

  function buildFreshCsvUrl(baseUrl) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}_t=${Date.now()}`;
  }

  function loadDynamic(sheetCfg, demoLinks, fallbackCoreTools) {
    const csvUrl = (sheetCfg?.csvUrl || '').trim();
    const useDemoData = Boolean(sheetCfg?.useDemoData);

    if (!csvUrl) {
      if (useDemoData && Array.isArray(demoLinks)) {
        applySheetItems(demoLinks, fallbackCoreTools);
      } else {
        applySheetItems([], fallbackCoreTools);
      }
      return;
    }

    // Stale-While-Revalidate: show cached items immediately if available
    let lastRawText = null;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.csvUrl === csvUrl && Array.isArray(parsed.items)) {
          lastRawText = typeof parsed.rawText === 'string' ? parsed.rawText : null;
          applySheetItems(parsed.items, fallbackCoreTools);
        }
      }
    } catch {}

    let lastFetchAt = 0;
    let inFlight = false;
    const REVALIDATE_THROTTLE_MS = 10000;

    const revalidate = (force = false) => {
      const now = Date.now();
      if (inFlight) return;
      if (!force && now - lastFetchAt < REVALIDATE_THROTTLE_MS) return;
      inFlight = true;
      lastFetchAt = now;

      fetch(buildFreshCsvUrl(csvUrl), { cache: 'no-store' })
        .then((res) => {
          if (!res.ok) throw new Error(`CSV HTTP ${res.status}`);
          return res.text();
        })
        .then((csvText) => {
          if (lastRawText !== null && csvText === lastRawText) return;
          lastRawText = csvText;
          const items = csvToItems(csvText);
          applySheetItems(items, fallbackCoreTools);
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ csvUrl, ts: Date.now(), rawText: csvText, items }));
          } catch {}
        })
        .catch(() => {
          // Keep cached/fallback view quietly without breaking page
        })
        .finally(() => {
          inFlight = false;
        });
    };

    // Always fetch live in the background on load
    revalidate(true);

    // Revalidate when returning to the portal (throttled to ~10s)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        revalidate(false);
      }
    });
  }

  // --- Minimal local QR Code SVG generator (Byte mode, ECC L, Versions 1..10) ---
  const QR = (() => {
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

    const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

    function polyMul(p, q) {
      const out = new Uint8Array(p.length + q.length - 1);
      for (let i = 0; i < p.length; i++) {
        for (let j = 0; j < q.length; j++) out[i + j] ^= gfMul(p[i], q[j]);
      }
      return out;
    }

    function rsGen(deg) {
      let p = new Uint8Array([1]);
      for (let i = 0; i < deg; i++) p = polyMul(p, new Uint8Array([1, EXP[i]]));
      return p;
    }

    function rsEncode(data, ecLen) {
      const gen = rsGen(ecLen);
      const buf = new Uint8Array(data.length + ecLen);
      buf.set(data, 0);
      for (let i = 0; i < data.length; i++) {
        const factor = buf[i];
        if (factor === 0) continue;
        for (let j = 0; j < gen.length; j++) buf[i + j] ^= gfMul(gen[j], factor);
      }
      return buf.slice(data.length);
    }

    const SPECS = [
      null,
      [1, 17, 19, 7, 1, 19, 0, 0, []],
      [2, 32, 34, 10, 1, 34, 0, 0, [6, 18]],
      [3, 53, 55, 15, 1, 55, 0, 0, [6, 22]],
      [4, 78, 80, 20, 1, 80, 0, 0, [6, 26]],
      [5, 106, 108, 26, 1, 108, 0, 0, [6, 30]],
      [6, 134, 136, 18, 2, 68, 0, 0, [6, 34]],
      [7, 154, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
      [8, 192, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
      [9, 230, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
      [10, 271, 274, 18, 2, 68, 2, 69, [6, 28, 50]]
    ];

    function bchFormat(data5) {
      let d = data5 << 10;
      const g = 0x537;
      for (let i = 14; i >= 10; i--) {
        if ((d >> i) & 1) d ^= g << (i - 10);
      }
      return ((data5 << 10) | d) ^ 0x5412;
    }

    function bchVersion(ver) {
      let d = ver << 12;
      const g = 0x1f25;
      for (let i = 17; i >= 12; i--) {
        if ((d >> i) & 1) d ^= g << (i - 12);
      }
      return (ver << 12) | d;
    }

    function makeMatrix(text) {
      const bytes = new TextEncoder().encode(text);
      const spec = SPECS.slice(1).find((s) => bytes.length <= s[1]);
      if (!spec) return null;
      const [ver, , totalDataCW, ecPerBlock, b1, d1, b2, d2, align] = spec;
      const size = ver * 4 + 17;

      const bits = [];
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
      };
      pushBits(0b0100, 4);
      pushBits(bytes.length, ver <= 9 ? 8 : 16);
      for (const b of bytes) pushBits(b, 8);
      const maxBits = totalDataCW * 8;
      for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
      while (bits.length % 8 !== 0) bits.push(0);
      const pads = [0xec, 0x11];
      let pIdx = 0;
      while (bits.length < maxBits) {
        pushBits(pads[pIdx % 2], 8);
        pIdx++;
      }

      const dataCW = new Uint8Array(totalDataCW);
      for (let i = 0; i < totalDataCW; i++) {
        let v = 0;
        for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
        dataCW[i] = v;
      }

      const dataBlocks = [];
      const ecBlocks = [];
      let off = 0;
      for (let i = 0; i < b1; i++) {
        const blk = dataCW.slice(off, off + d1);
        off += d1;
        dataBlocks.push(blk);
        ecBlocks.push(rsEncode(blk, ecPerBlock));
      }
      for (let i = 0; i < b2; i++) {
        const blk = dataCW.slice(off, off + d2);
        off += d2;
        dataBlocks.push(blk);
        ecBlocks.push(rsEncode(blk, ecPerBlock));
      }

      const codewords = [];
      const maxD = Math.max(d1, d2);
      for (let i = 0; i < maxD; i++) {
        for (const blk of dataBlocks) if (i < blk.length) codewords.push(blk[i]);
      }
      for (let i = 0; i < ecPerBlock; i++) {
        for (const blk of ecBlocks) codewords.push(blk[i]);
      }

      const mod = Array.from({ length: size }, () => new Uint8Array(size));
      const func = Array.from({ length: size }, () => new Uint8Array(size));
      const setF = (r, c, v) => {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        mod[r][c] = v ? 1 : 0;
        func[r][c] = 1;
      };

      const drawFinder = (r0, c0) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const rr = r0 + dr;
            const cc = c0 + dc;
            if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
            const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            const black =
              inOuter &&
              (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
            setF(rr, cc, black ? 1 : 0);
          }
        }
      };

      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      for (let i = 8; i < size - 8; i++) {
        setF(6, i, i % 2 === 0 ? 1 : 0);
        setF(i, 6, i % 2 === 0 ? 1 : 0);
      }

      for (const r of align) {
        for (const c of align) {
          if (func[r][c]) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const black = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
              setF(r + dr, c + dc, black ? 1 : 0);
            }
          }
        }
      }

      for (let i = 0; i < 9; i++) {
        if (!func[8][i]) setF(8, i, 0);
        if (!func[i][8]) setF(i, 8, 0);
      }
      for (let i = 0; i < 8; i++) {
        if (!func[8][size - 1 - i]) setF(8, size - 1 - i, 0);
        if (!func[size - 1 - i][8]) setF(size - 1 - i, 8, 0);
      }
      setF(size - 8, 8, 1);

      if (ver >= 7) {
        const vb = bchVersion(ver);
        for (let i = 0; i < 18; i++) {
          const bit = (vb >> i) & 1;
          const a = size - 11 + (i % 3);
          const b = Math.floor(i / 3);
          setF(a, b, bit);
          setF(b, a, bit);
        }
      }

      const allBits = [];
      for (const cw of codewords) {
        for (let b = 7; b >= 0; b--) allBits.push((cw >> b) & 1);
      }
      let bi = 0;
      let up = true;
      for (let c = size - 1; c > 0; c -= 2) {
        if (c === 6) c--;
        for (let i = 0; i < size; i++) {
          const r = up ? size - 1 - i : i;
          for (let k = 0; k < 2; k++) {
            const cc = c - k;
            if (func[r][cc]) continue;
            const rawBit = bi < allBits.length ? allBits[bi++] : 0;
            const masked = rawBit ^ ((r + cc) % 2 === 0 ? 1 : 0);
            mod[r][cc] = masked;
          }
        }
        up = !up;
      }

      const fb = bchFormat(0b01000);
      for (let i = 0; i <= 5; i++) setF(8, i, (fb >> i) & 1);
      setF(8, 7, (fb >> 6) & 1);
      setF(8, 8, (fb >> 7) & 1);
      setF(7, 8, (fb >> 8) & 1);
      for (let i = 9; i < 15; i++) setF(14 - i, 8, (fb >> i) & 1);

      for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, (fb >> i) & 1);
      for (let i = 8; i < 15; i++) setF(8, size - 15 + i, (fb >> i) & 1);

      return mod;
    }

    function toSVG(text) {
      const mat = makeMatrix(text);
      if (!mat) return '<p>הכתובת ארוכה מדי לקוד QR</p>';
      const n = mat.length;
      const q = 4;
      const dim = n + q * 2;
      let d = '';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (mat[r][c]) d += `M${c + q},${r + q}h1v1h-1z`;
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" role="img" aria-label="QR"><rect width="${dim}" height="${dim}" fill="#F2EBD9"/><path d="${d}" fill="#1E2E26"/></svg>`;
    }

    return { toSVG };
  })();

  function initQR() {
    const btn = el('qrBtn');
    const dialog = el('qrDialog');
    const svgWrap = el('qrSvg');
    const urlEl = el('qrUrl');
    if (!btn || !dialog) return;

    btn.addEventListener('click', () => {
      const current = location.href;
      svgWrap.innerHTML = QR.toSVG(current);
      urlEl.textContent = current;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });

    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
  }

  function initInstallBanner() {
    const banner = el('installBanner');
    const hintEl = el('installHint');
    const btn = el('installBtn');
    const closeBtn = el('installClose');
    if (!banner) return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    const isMobileEnv =
      window.matchMedia('(max-width: 768px)').matches ||
      window.matchMedia('(pointer: coarse)').matches;

    let dismissed = false;
    try { dismissed = sessionStorage.getItem(INSTALL_DISMISSED_KEY) === '1'; } catch {}

    if (isStandalone || dismissed || !isMobileEnv) return;

    const ua = navigator.userAgent || '';
    const isInApp = /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\//i.test(ua);
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);

    const showHint = (msg) => {
      hintEl.textContent = msg;
      hintEl.hidden = false;
      btn.hidden = true;
      banner.hidden = false;
    };

    closeBtn.addEventListener('click', () => {
      banner.hidden = true;
      try { sessionStorage.setItem(INSTALL_DISMISSED_KEY, '1'); } catch {}
    });

    if (isInApp) {
      showHint('להתקנה במסך הבית: פתחו דרך תפריט הדפדפן ב-Chrome או Safari');
      return;
    }

    if (isIOS && isSafari) {
      showHint('לחצו על שיתוף ← הוספה למסך הבית');
      return;
    }

    // Default Android / mobile fallback until beforeinstallprompt fires
    showHint('בתפריט ⋮ ← הוספה למסך הבית');

    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      try {
        if (sessionStorage.getItem(INSTALL_DISMISSED_KEY) === '1') return;
      } catch {}
      hintEl.hidden = true;
      btn.hidden = false;
      banner.hidden = false;
    });

    btn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch {}
      deferredPrompt = null;
      banner.hidden = true;
    });

    window.addEventListener('appinstalled', () => {
      banner.hidden = true;
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const okHost = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!okHost) return;

    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });

    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  function updateEditionDate() {
    const node = el('editionDate');
    if (!node) return;
    try {
      const now = new Date();
      const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(now);
      const date = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' }).format(now);
      node.textContent = `${weekday} · ${date}`;
    } catch {
      node.textContent = new Date().toLocaleDateString('he-IL');
    }
  }

  function initSplash() {
    const splash = el('app-splash');
    if (!splash) return;
    if (!document.documentElement.classList.contains('has-splash')) {
      splash.remove();
      return;
    }

    const MIN_SPLASH_MS = 850;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fadeMs = reduced ? 80 : 300;
    const start = typeof window.__splashStart === 'number' ? window.__splashStart : performance.now();
    const remaining = Math.max(0, MIN_SPLASH_MS - (performance.now() - start));

    setTimeout(() => {
      splash.classList.add('is-hiding');
      setTimeout(() => {
        splash.remove();
        document.documentElement.classList.remove('has-splash');
      }, fadeMs);
    }, remaining);
  }

  async function init() {
    initSplash();
    updateEditionDate();
    initQR();
    initInstallBanner();
    registerSW();

    try {
      const res = await fetch('./links.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`links.json HTTP ${res.status}`);
      const data = await res.json();

      if (data.portal) {
        if (data.portal.title) el('title').textContent = data.portal.title;
        if (data.portal.subtitle) el('subtitle').textContent = data.portal.subtitle;
        if (data.portal.colophon) el('colophon').textContent = data.portal.colophon;
      }

      const tools = Array.isArray(data.coreTools) ? data.coreTools : [];
      renderDaily(tools.filter((t) => t.group === 'daily'));
      renderRoles(tools.filter((t) => t.group === 'roles'));

      loadDynamic(data.dynamicSheet, data.demoDynamicLinks, tools);
    } catch (err) {
      console.error('Failed to initialize portal:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();

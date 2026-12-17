// Новогоднее оформление: падающий снег, гирлянды по краям экрана и еловые ветки.
//
// Включается само с 15 декабря по 14 января (до Старого Нового года) и само
// выключается. В «Мой путь» → «Настройки» его можно выключить или включить вручную.
// Всё рисуется поверх приложения и не мешает нажатиям. Если на телефоне включено
// «уменьшение движения», снег не падает, а гирлянды не мигают.
(function () {
  'use strict';

  // Период праздника: [месяц, день] включительно (месяцы с 1).
  const SEASON_START = [12, 15];
  const SEASON_END = [1, 14];
  const STORAGE_KEY = 'aa_holiday_v1'; // 'on' | 'off' | нет записи = по датам

  const TEXT = {
    ru: { title: 'Праздничное оформление', note: 'Снег и гирлянды на новогодние праздники' },
    kz: { title: 'Мерекелік безендіру', note: 'Жаңа жыл мерекесіне қар мен гирляндалар' },
    en: { title: 'Holiday decorations', note: 'Snow and garlands for the New Year holidays' }
  };

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function inSeason(now = new Date()) {
    const md = (now.getMonth() + 1) * 100 + now.getDate();
    const start = SEASON_START[0] * 100 + SEASON_START[1];
    const end = SEASON_END[0] * 100 + SEASON_END[1];
    return start <= end ? md >= start && md <= end : md >= start || md <= end;
  }

  function isEnabled() {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (error) {}
    if (saved === 'on') return true;
    if (saved === 'off') return false;
    return inSeason();
  }

  // ---------- Снег ----------
  // Снежинки — отдельные элементы с CSS-анимацией. Раньше снег рисовался на canvas,
  // и на части Android-телефонов на стыках холста оставались белые полосы.
  let snowField = null;

  function buildSnow() {
    snowField = document.createElement('div');
    snowField.className = 'holiday-snow';
    const area = window.innerWidth * window.innerHeight;
    const count = Math.round(Math.min(48, Math.max(24, area / 12000)));
    const rand = (min, max) => min + Math.random() * (max - min);
    for (let i = 0; i < count; i += 1) {
      const flake = document.createElement('span');
      flake.className = 'holiday-flake';
      const duration = rand(9, 18);
      flake.style.setProperty('--x', rand(0, 100).toFixed(2) + '%');
      flake.style.setProperty('--s', rand(2, 6).toFixed(1) + 'px');
      flake.style.setProperty('--o', rand(0.45, 0.95).toFixed(2));
      flake.style.setProperty('--d', duration.toFixed(1) + 's');
      flake.style.setProperty('--delay', (-rand(0, duration)).toFixed(1) + 's');
      flake.style.setProperty('--drift', rand(-40, 40).toFixed(0) + 'px');
      snowField.appendChild(flake);
    }
    return snowField;
  }

  function startSnow() {
    if (!layer || reduceMotion || document.hidden) return;
    layer.classList.remove('holiday-paused');
  }

  function stopSnow() {
    if (layer) layer.classList.add('holiday-paused');
  }

  // ---------- Гирлянды и ветки ----------
  const BULB_COLORS = ['#FF5A5F', '#F2BE2D', '#3DDC97', '#4FA3FF', '#FF8A3D'];

  function garlandSvg(length, horizontal) {
    // Провод волной и лампочки через равные промежутки.
    const step = 34, sag = 7, n = Math.max(2, Math.floor(length / step));
    let path = horizontal ? 'M0 4' : 'M4 0';
    const bulbs = [];
    for (let i = 0; i < n; i++) {
      const a = i * step, b = a + step, mid = a + step / 2;
      path += horizontal ? ` Q${mid} ${4 + sag * 2} ${b} 4` : ` Q${4 + sag * 2} ${mid} 4 ${b}`;
      const color = BULB_COLORS[i % BULB_COLORS.length];
      const cx = horizontal ? mid : 4 + sag, cy = horizontal ? 4 + sag : mid;
      const rot = horizontal ? 0 : -90;
      bulbs.push(`<g class="holiday-bulb" style="--bulb:${color};--delay:${(i % 7) * 0.37}s" transform="translate(${cx} ${cy}) rotate(${rot})"><rect x="-2.2" y="-1" width="4.4" height="3.2" rx="1" fill="#2E3B34"/><ellipse cx="0" cy="6.5" rx="3.6" ry="5.2" fill="${color}"/></g>`);
    }
    const w = horizontal ? length : 26, h = horizontal ? 26 : length;
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="#2E3B34" stroke-width="1.4"/>${bulbs.join('')}</svg>`;
  }

  const BRANCH_SVG = `<svg viewBox="0 0 120 70" aria-hidden="true" focusable="false">
    <path d="M2 6 C40 10 78 22 116 44" fill="none" stroke="#5B3A22" stroke-width="3" stroke-linecap="round"/>
    <g stroke="#1F6B45" stroke-width="2.2" stroke-linecap="round">
      ${Array.from({ length: 15 }, (_, i) => { const t = i / 14; const x = 6 + t * 106; const y = 6.5 + t * t * 37; return `<path d="M${x} ${y} l${-6 + t * 3} ${-9}"/><path d="M${x} ${y} l${8 - t * 2} ${9}"/>`; }).join('')}
    </g>
    <g stroke="#2E8B57" stroke-width="1.6" stroke-linecap="round">
      ${Array.from({ length: 14 }, (_, i) => { const t = (i + 0.5) / 14; const x = 6 + t * 106; const y = 6.5 + t * t * 37; return `<path d="M${x} ${y} l${-2} ${-11}"/><path d="M${x} ${y} l${2} ${11}"/>`; }).join('')}
    </g>
    <circle cx="44" cy="30" r="6" fill="#D93A3A"/><circle cx="42" cy="28" r="1.8" fill="#fff" opacity=".6"/>
    <circle cx="86" cy="40" r="5" fill="#F2BE2D"/><circle cx="84.5" cy="38.5" r="1.5" fill="#fff" opacity=".6"/>
  </svg>`;

  let layer = null;

  function buildDecorations() {
    layer = document.createElement('div');
    layer.className = 'holiday-layer';
    layer.setAttribute('aria-hidden', 'true');
    const top = document.createElement('div'); top.className = 'holiday-garland holiday-garland-top';
    const left = document.createElement('div'); left.className = 'holiday-garland holiday-garland-left';
    const right = document.createElement('div'); right.className = 'holiday-garland holiday-garland-right';
    const bl = document.createElement('div'); bl.className = 'holiday-branch holiday-branch-left'; bl.innerHTML = BRANCH_SVG;
    const br = document.createElement('div'); br.className = 'holiday-branch holiday-branch-right'; br.innerHTML = BRANCH_SVG;
    layer.append(buildSnow(), top, left, right, bl, br);
    document.body.appendChild(layer);
    layoutDecorations();
  }

  function layoutDecorations() {
    if (!layer) return;
    const header = document.querySelector('header');
    const nav = document.querySelector('.bottom-nav');
    const headerBottom = header ? Math.round(header.getBoundingClientRect().bottom) : 0;
    const navTop = nav ? Math.round(nav.getBoundingClientRect().top) : window.innerHeight;
    layer.style.setProperty('--holiday-top', headerBottom + 'px');
    layer.style.setProperty('--holiday-bottom', (window.innerHeight - navTop) + 'px');
    const sideLength = Math.max(100, navTop - headerBottom - 10);
    layer.querySelector('.holiday-garland-top').innerHTML = garlandSvg(window.innerWidth + 34, true);
    layer.querySelector('.holiday-garland-left').innerHTML = garlandSvg(sideLength, false);
    layer.querySelector('.holiday-garland-right').innerHTML = garlandSvg(sideLength, false);
  }

  function apply() {
    const on = isEnabled();
    document.body.classList.toggle('holiday-on', on);
    if (on && !layer) buildDecorations();
    if (layer) layer.hidden = !on;
    if (on) startSnow(); else stopSnow();
    const sw = document.getElementById('holiday-switch');
    if (sw) sw.checked = on;
  }

  function setLang(lang) {
    const t = TEXT[lang] || TEXT.ru;
    const title = document.getElementById('holiday-title');
    const note = document.getElementById('holiday-note');
    if (title) title.textContent = t.title;
    if (note) note.textContent = t.note;
  }

  function init() {
    let lang = 'ru';
    try { lang = localStorage.getItem('aa_lang') || 'ru'; } catch (error) {}
    setLang(lang);
    apply();
    const sw = document.getElementById('holiday-switch');
    if (sw) sw.addEventListener('change', () => {
      try { localStorage.setItem(STORAGE_KEY, sw.checked ? 'on' : 'off'); } catch (error) {}
      apply();
    });
    let resizeTimer = 0;
    window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layoutDecorations, 150); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopSnow(); else if (isEnabled()) startSnow(); });
    // Высота шапки меняется после загрузки (язык, крупный шрифт) — подстраиваем гирлянды.
    setTimeout(layoutDecorations, 600);
    setTimeout(layoutDecorations, 2500);
  }

  window.AAHoliday = { setLang, inSeason, isEnabled, relayout: layoutDecorations };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

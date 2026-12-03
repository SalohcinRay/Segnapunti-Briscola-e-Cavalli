/*
 * Gestione immagini carte e icone Barra dei giochi.
 * Cerca prima le immagini personalizzate dell'utente in ./img/<nome>.png
 * (con tentativo automatico .jpg e .jpeg); se il file non è ancora presente,
 * mostra automaticamente il disegno vettoriale SVG di riserva.
 */
(function () {
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
  }

  // Fallback automatico: .png -> .jpg -> .jpeg -> SVG di riserva
  window.__onCardImgError = function (imgEl) {
    const base = imgEl.getAttribute('data-base');
    const step = Number(imgEl.getAttribute('data-step') || '0');
    if (step === 0) {
      imgEl.setAttribute('data-step', '1');
      imgEl.src = base + '.jpg';
    } else if (step === 1) {
      imgEl.setAttribute('data-step', '2');
      imgEl.src = base + '.jpeg';
    } else {
      imgEl.style.display = 'none';
      const fallback = imgEl.nextElementSibling;
      if (fallback) fallback.style.display = 'block';
    }
  };

  function renderPictureWithFallback(basePathNoExt, altText, fallbackSvgHtml, imgClass) {
    return `<img src="${basePathNoExt}.png" data-base="${basePathNoExt}" data-step="0" alt="${escapeHtml(altText)}" class="${imgClass}" onerror="window.__onCardImgError(this)">` +
           `<div class="card-fallback-svg" style="display:none;width:100%;height:100%;">${fallbackSvgHtml}</div>`;
  }

  // --- SVG DI RISERVA (usati solo finché non carichi i tuoi PNG/JPEG in ./img/) ---
  function buildDiamondLatticePaths() {
    const xMin = 14, xMax = 86, yMin = 14, yMax = 161, step = 12;
    const segs = [];
    for (let c = xMin + yMin + step; c < xMax + yMax; c += step) {
      const pts = [];
      let y1 = c - xMin; if (y1 >= yMin && y1 <= yMax) pts.push([xMin, y1]);
      let y2 = c - xMax; if (y2 >= yMin && y2 <= yMax) pts.push([xMax, y2]);
      let x1 = c - yMin; if (x1 > xMin && x1 < xMax) pts.push([x1, yMin]);
      let x2 = c - yMax; if (x2 > xMin && x2 < xMax) pts.push([x2, yMax]);
      if (pts.length === 2) segs.push(`M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`);
    }
    for (let d = yMin - xMax + step; d < yMax - xMin; d += step) {
      const pts = [];
      let y1 = xMin + d; if (y1 >= yMin && y1 <= yMax) pts.push([xMin, y1]);
      let y2 = xMax + d; if (y2 >= yMin && y2 <= yMax) pts.push([xMax, y2]);
      let x1 = yMin - d; if (x1 > xMin && x1 < xMax) pts.push([x1, yMin]);
      let x2 = yMax - d; if (x2 > xMin && x2 < xMax) pts.push([x2, yMax]);
      if (pts.length === 2) segs.push(`M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`);
    }
    return segs.join(' ');
  }

  const LATTICE_PATH = buildDiamondLatticePaths();

  function fallbackBackSvg() {
    return `<svg viewBox="0 0 100 175" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="2" y="2" width="96" height="171" rx="6" fill="#faf5e8" stroke="#2b241d" stroke-width="2"/>
      <rect x="8" y="8" width="84" height="159" rx="3" fill="none" stroke="#8d2026" stroke-width="1.8"/>
      <rect x="12" y="12" width="76" height="151" rx="1.5" fill="none" stroke="#223a5e" stroke-width="1.2"/>
      <path d="${LATTICE_PATH}" stroke="#8d2026" stroke-width="0.95" opacity="0.78" fill="none"/>
    </svg>`;
  }

  function renderSuitEmblem(suit) {
    switch (suit) {
      case 'coppe':
        return `<path d="M-8,12 L8,12 L5,9 L2,9 L2,3 L8,-2 L9,-10 L-9,-10 L-8,-2 L-2,3 L-2,9 L-5,9 Z" fill="#d9a426" stroke="#241c14" stroke-width="1.3"/>`;
      case 'denari':
        return `<circle cx="0" cy="0" r="10.5" fill="#ecc032" stroke="#241c14" stroke-width="1.4"/><circle cx="0" cy="0" r="5" fill="#b8292f"/>`;
      case 'spade':
        return `<path d="M-2,8 Q-3,-10 0,-20 Q3,-10 2,8 Z" fill="#cfd8dc" stroke="#241c14" stroke-width="1.3"/>`;
      case 'bastoni':
        return `<path d="M-3.5,15 L-5,-16 Q0,-19 5,-16 L3.5,15 Z" fill="#8d5524" stroke="#241c14" stroke-width="1.3"/>`;
      default:
        return '';
    }
  }

  function fallbackCavalloSvg(suit) {
    const titles = { coppe: 'COPPE', denari: 'DENARI', spade: 'SPADE', bastoni: 'BASTONI' };
    const emblem = renderSuitEmblem(suit);
    return `<svg viewBox="0 0 100 175" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="2" y="2" width="96" height="171" rx="6" fill="#fbf6e8" stroke="#241c14" stroke-width="2"/>
      <rect x="6.5" y="6.5" width="87" height="162" fill="none" stroke="#241c14" stroke-width="1.3"/>
      <g transform="translate(22, 26) scale(0.8)">${emblem}</g>
      <path d="M24,102 Q24,86 40,86 L62,86 Q68,74 72,60 L81,64 L86,75 L75,77 Q74,90 68,100 L76,120 L63,108 L58,140 L51,112 L37,112 L36,140 L24,102 Z" fill="#c89f78" stroke="#241c14" stroke-width="1.4"/>
      <circle cx="50" cy="48" r="7" fill="#f2cfa6" stroke="#241c14" stroke-width="1.3"/>
      <rect x="42" y="56" width="15" height="30" fill="#264b77" stroke="#241c14" stroke-width="1.3"/>
      <text x="50" y="160" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="9.5" font-weight="700" fill="#1e1914">${titles[suit] || ''}</text>
    </svg>`;
  }

  function fallbackFanSvg() {
    const angles = [-42, -30, -18, -6, 6, 18, 30, 42];
    const accents = ['#b8292f', '#ecc032', '#264b77', '#2f6f3e', '#d9a426', '#b8292f', '#264b77', '#ecc032'];
    const cards = angles.map((ang, idx) => `<g transform="translate(75, 98) rotate(${ang})">
      <rect x="-17" y="-76" width="34" height="66" rx="3.2" fill="#fbf6e8" stroke="#241c14" stroke-width="1.6"/>
      <circle cx="-8" cy="-64" r="3.5" fill="${accents[idx]}" stroke="#241c14" stroke-width="0.9"/>
    </g>`).join('');
    return `<svg viewBox="0 0 150 106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${cards}</svg>`;
  }

  function fallbackGallopingHorseSvg() {
    return `<svg viewBox="0 0 150 106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path fill="#1c1c1c" d="M118,24 C113,18 105,19 99,24 C93,21 84,23 79,29 C74,27 68,30 65,35 L60,41 C49,40 37,42 29,48 C20,44 10,48 5,58 C12,55 19,56 24,60 C22,68 15,76 8,83 L13,86 C21,80 28,73 32,65 C35,72 34,81 28,89 L34,91 C41,83 43,73 42,64 C54,66 68,66 80,63 C85,71 93,78 103,82 L106,77 C98,73 92,67 89,60 C97,65 108,68 119,66 L119,60 C109,61 100,58 94,52 C99,45 103,37 105,31 L117,35 L122,30 Z"/>
    </svg>`;
  }

  /**
   * Dorso della carta (usa ./img/dorso.png + fascetta diagonale + eventuale colore chiamante/chiamato)
   * opts: { label, isMorto, highlight: 'none' | 'caller' | 'called' | 'both' }
   */
  function renderCardBackSVG(opts = {}) {
    const label = opts.label || '';
    const isMorto = Boolean(opts.isMorto);
    const highlight = opts.highlight || 'none';

    let hlClass = '';
    if (highlight === 'caller') hlClass = 'hl-caller';
    else if (highlight === 'called') hlClass = 'hl-called';
    else if (highlight === 'both') hlClass = 'hl-both';

    const ribbon = label
      ? `<div class="card-diagonal-ribbon${isMorto ? ' morto' : ''}">${escapeHtml(label)}</div>`
      : '';

    return `<div class="card-visual ${hlClass}">
      ${renderPictureWithFallback('./img/dorso', 'Dorso carta', fallbackBackSvg(), 'card-custom-img')}
      <div class="card-highlight-layer"></div>
      ${ribbon}
    </div>`;
  }

  /**
   * Carta Cavallo (usa ./img/cavallo_<seme>.png + eventuale numerino scelte in alto a destra)
   * suit: 'coppe' | 'denari' | 'spade' | 'bastoni'
   */
  function renderCavalloCardSVG(suit, opts = {}) {
    const count = Number(opts.countBadge) || 0;
    const badge = count > 0 ? `<span class="card-count-badge">${count}</span>` : '';
    return `<div class="card-visual">
      ${renderPictureWithFallback('./img/cavallo_' + suit, 'Cavallo di ' + suit, fallbackCavalloSvg(suit), 'card-custom-img')}
      ${badge}
    </div>`;
  }

  /**
   * Icona bottone "Briscola a 5" (usa ./img/ventaglio_briscola.png)
   */
  function renderBriscolaFanSVG() {
    return renderPictureWithFallback('./img/ventaglio_briscola', 'Briscola a 5', fallbackFanSvg(), 'tab-custom-img');
  }

  /**
   * Icona bottone "Cavalli" (usa ./img/cavallo_galoppo.png)
   */
  function renderGallopingHorseSVG() {
    return renderPictureWithFallback('./img/cavallo_galoppo', 'Cavalli', fallbackGallopingHorseSvg(), 'tab-custom-img');
  }

  window.CardsSVG = {
    renderCardBackSVG,
    renderCavalloCardSVG,
    renderBriscolaFanSVG,
    renderGallopingHorseSVG
  };
})();
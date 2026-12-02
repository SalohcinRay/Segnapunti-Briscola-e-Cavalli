/*
 * Carte piacentine vettoriali in SVG (senza ID duplicati nel DOM)
 * + icone per la Barra dei giochi.
 * Se vorrai sostituirle con scansioni/foto reali, basterà cambiare le funzioni qui sotto.
 */
(function () {
  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
  }

  // Genera il reticolo a rombi del dorso piacentino calcolando i segmenti nel riquadro [14..86]x[14..161]
  function buildDiamondLatticePaths() {
    const xMin = 14, xMax = 86, yMin = 14, yMax = 161;
    const step = 12;
    const segs = [];

    // Diagonali x + y = c
    for (let c = xMin + yMin + step; c < xMax + yMax; c += step) {
      const pts = [];
      let y1 = c - xMin;
      if (y1 >= yMin && y1 <= yMax) pts.push([xMin, y1]);
      let y2 = c - xMax;
      if (y2 >= yMin && y2 <= yMax) pts.push([xMax, y2]);
      let x1 = c - yMin;
      if (x1 > xMin && x1 < xMax) pts.push([x1, yMin]);
      let x2 = c - yMax;
      if (x2 > xMin && x2 < xMax) pts.push([x2, yMax]);
      if (pts.length === 2) {
        segs.push(`M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`);
      }
    }

    // Diagonali y - x = d
    for (let d = yMin - xMax + step; d < yMax - xMin; d += step) {
      const pts = [];
      let y1 = xMin + d;
      if (y1 >= yMin && y1 <= yMax) pts.push([xMin, y1]);
      let y2 = xMax + d;
      if (y2 >= yMin && y2 <= yMax) pts.push([xMax, y2]);
      let x1 = yMin - d;
      if (x1 > xMin && x1 < xMax) pts.push([x1, yMin]);
      let x2 = yMax - d;
      if (x2 > xMin && x2 < xMax) pts.push([x2, yMax]);
      if (pts.length === 2) {
        segs.push(`M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`);
      }
    }

    // Piccoli rombi centrali decorativi
    const dots = [];
    for (let y = yMin + 6; y <= yMax - 6; y += step) {
      for (let x = xMin + 6; x <= xMax - 6; x += step) {
        dots.push(`M${x},${y - 2.2}L${x + 2.2},${y}L${x},${y + 2.2}L${x - 2.2},${y}Z`);
      }
    }

    return {
      gridPath: segs.join(' '),
      dotsPath: dots.join(' ')
    };
  }

  const LATTICE = buildDiamondLatticePaths();

  /**
   * Dorso carta piacentina.
   * opts: { label, isMorto, highlight: 'none' | 'caller' | 'called' | 'both' }
   */
  function renderCardBackSVG(opts = {}) {
    const label = opts.label || '';
    const isMorto = Boolean(opts.isMorto);
    const highlight = opts.highlight || 'none';

    let cardFill = '#faf5e8';
    let outerStroke = '#2b241d';
    let outerStrokeW = '2';
    let latticeColor = '#8d2026';
    let frameInner = '#223a5e';

    if (highlight === 'caller') {
      cardFill = '#f7c6c6';
      outerStroke = '#b80000';
      outerStrokeW = '4';
    } else if (highlight === 'called') {
      cardFill = '#fff099';
      outerStroke = '#b58900';
      outerStrokeW = '4';
    } else if (highlight === 'both') {
      cardFill = '#ffe866';
      outerStroke = '#cc0000';
      outerStrokeW = '5';
    }

    const displayLabel = label.length > 12 ? label.slice(0, 11) + '…' : label;
    const textColor = isMorto ? '#c40000' : '#111111';

    const ribbonMarkup = label
      ? `<g transform="translate(50,87.5) rotate(-52)">
           <rect x="-64" y="-12" width="128" height="24" rx="3" fill="#fdfbf5" fill-opacity="0.94" stroke="#3a3228" stroke-width="1.2"/>
           <text x="0" y="5" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="12.5" font-weight="700" fill="${textColor}">${escapeXml(displayLabel)}</text>
         </g>`
      : '';

    return `<svg viewBox="0 0 100 175" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="2" y="2" width="96" height="171" rx="6" fill="${cardFill}" stroke="${outerStroke}" stroke-width="${outerStrokeW}"/>
      <rect x="8" y="8" width="84" height="159" rx="3" fill="none" stroke="${latticeColor}" stroke-width="1.8"/>
      <rect x="12" y="12" width="76" height="151" rx="1.5" fill="none" stroke="${frameInner}" stroke-width="1.2"/>
      <path d="${LATTICE.gridPath}" stroke="${latticeColor}" stroke-width="0.95" opacity="0.78" fill="none"/>
      <path d="${LATTICE.dotsPath}" fill="${frameInner}" opacity="0.72"/>
      <circle cx="14" cy="14" r="2.2" fill="${latticeColor}"/>
      <circle cx="86" cy="14" r="2.2" fill="${latticeColor}"/>
      <circle cx="14" cy="161" r="2.2" fill="${latticeColor}"/>
      <circle cx="86" cy="161" r="2.2" fill="${latticeColor}"/>
      ${ribbonMarkup}
    </svg>`;
  }

  // Simboli dei 4 semi piacentini (usati sia in mano al cavaliere sia nel richiamo in alto a sinistra)
  function renderSuitEmblem(suit) {
    switch (suit) {
      case 'coppe':
        return `<g>
          <path d="M-8,12 L8,12 L5,9 L2,9 L2,3 L8,-2 L9,-10 L-9,-10 L-8,-2 L-2,3 L-2,9 L-5,9 Z" fill="#d9a426" stroke="#241c14" stroke-width="1.3"/>
          <path d="M-9,-10 L0,-16 L9,-10 Z" fill="#c9302c" stroke="#241c14" stroke-width="1.2"/>
          <line x1="-7" y1="-5" x2="7" y2="-5" stroke="#8a5a10" stroke-width="1.1"/>
        </g>`;
      case 'denari':
        return `<g>
          <circle cx="0" cy="0" r="11" fill="#ecc032" stroke="#241c14" stroke-width="1.4"/>
          <circle cx="0" cy="0" r="7.2" fill="#f7dc6f" stroke="#9e2a2b" stroke-width="1.2"/>
          <path d="M0,-5.5 L1.5,-1.5 L5.5,0 L1.5,1.5 L0,5.5 L-1.5,1.5 L-5.5,0 L-1.5,-1.5 Z" fill="#b8292f"/>
          <circle cx="0" cy="0" r="1.8" fill="#ecc032"/>
        </g>`;
      case 'spade':
        return `<g transform="rotate(-14)">
          <path d="M-2,6 Q-3,-10 0,-22 Q3,-10 2,6 Z" fill="#cfd8dc" stroke="#241c14" stroke-width="1.3"/>
          <path d="M-8,6 Q0,3 8,6 Q0,9 -8,6 Z" fill="#d9a426" stroke="#241c14" stroke-width="1.2"/>
          <rect x="-1.8" y="6" width="3.6" height="7" fill="#7c2d12" stroke="#241c14" stroke-width="1.1"/>
          <circle cx="0" cy="14.5" r="2.5" fill="#d9a426" stroke="#241c14" stroke-width="1.1"/>
        </g>`;
      case 'bastoni':
        return `<g transform="rotate(14)">
          <path d="M-3.5,16 L-5,-17 Q0,-20 5,-17 L3.5,16 Q0,18 -3.5,16 Z" fill="#8d5524" stroke="#241c14" stroke-width="1.3"/>
          <ellipse cx="0" cy="-17" rx="4.6" ry="2.1" fill="#c68b59" stroke="#241c14" stroke-width="1"/>
          <path d="M4,-6 Q10,-9 8,-3 Q5,-3 4,-6 Z" fill="#3a7d32" stroke="#241c14" stroke-width="1"/>
          <path d="M-3.8,3 Q-9,0 -8,5 Q-5,5 -3.8,3 Z" fill="#3a7d32" stroke="#241c14" stroke-width="1"/>
        </g>`;
      default:
        return '';
    }
  }

  /**
   * Carta "Cavallo" piacentina per il seme indicato ('coppe' | 'denari' | 'spade' | 'bastoni').
   * opts: { countBadge: number }
   */
  function renderCavalloCardSVG(suit, opts = {}) {
    const palettes = {
      coppe:   { horse: '#ece8df', mane: '#8c857b', tunic: '#b8292f', cloak: '#264b77', saddle: '#d9a426', hat: '#264b77', title: 'COPPE' },
      denari:  { horse: '#a65e2e', mane: '#3d2210', tunic: '#264b77', cloak: '#b8292f', saddle: '#ecc032', hat: '#b8292f', title: 'DENARI' },
      spade:   { horse: '#cfd3d6', mane: '#4f565c', tunic: '#607d8b', cloak: '#b8292f', saddle: '#264b77', hat: '#8d2026', title: 'SPADE' },
      bastoni: { horse: '#8c4a27', mane: '#2b180d', tunic: '#2f6f3e', cloak: '#c97a2b', saddle: '#b8292f', hat: '#2f6f3e', title: 'BASTONI' }
    };
    const p = palettes[suit] || palettes.coppe;
    const emblem = renderSuitEmblem(suit);
    const badge = opts.countBadge && opts.countBadge > 0
      ? `<g transform="translate(80, 20)">
           <circle cx="0" cy="0" r="11" fill="#0a246a" stroke="#ffffff" stroke-width="1.8"/>
           <text x="0" y="4.2" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="12" font-weight="700" fill="#ffffff">${opts.countBadge}</text>
         </g>`
      : '';

    return `<svg viewBox="0 0 100 175" xmlns="http://www.w3.org/2000/svg" aria-label="Cavallo di ${p.title}">
      <!-- Carta avorio e cornice classica piacentina -->
      <rect x="2" y="2" width="96" height="171" rx="6" fill="#fbf6e8" stroke="#241c14" stroke-width="2"/>
      <rect x="6.5" y="6.5" width="87" height="162" fill="none" stroke="#241c14" stroke-width="1.3"/>

      <!-- Prato/terreno stilizzato in basso -->
      <path d="M7,144 Q32,137 54,143 T93,141 L93,168 L7,168 Z" fill="#d7c797"/>
      <path d="M7,149 Q40,144 93,150 L93,168 L7,168 Z" fill="#7a9a55" opacity="0.72"/>

      <!-- Richiamo seme in alto a sinistra -->
      <g transform="translate(20, 25) scale(0.78)">${emblem}</g>

      <!-- Mantello svolazzante del cavaliere -->
      <path d="M46,56 Q22,60 15,82 Q29,85 45,76 Z" fill="${p.cloak}" stroke="#241c14" stroke-width="1.3"/>

      <!-- Coda del cavallo -->
      <path d="M24,99 Q10,104 11,126 Q18,121 23,110 Z" fill="${p.mane}" stroke="#241c14" stroke-width="1.2"/>

      <!-- Corpo e zampe del cavallo (profilo verso destra) -->
      <path d="M24,98 Q24,84 40,84 L62,84 Q68,72 72,58 L81,62 L87,74 L81,79 L75,75 Q74,89 68,99
               L77,118 L85,114 L87,119 L76,125 L63,106
               L57,108 L61,142 L55,143 L50,111
               L37,111 L39,144 L33,144 L30,112
               L24,138 L18,137 L24,98 Z"
            fill="${p.horse}" stroke="#241c14" stroke-width="1.4" stroke-linejoin="round"/>

      <!-- Criniera e briglie -->
      <path d="M63,83 Q65,68 72,58 Q68,69 67,82 Z" fill="${p.mane}" stroke="#241c14" stroke-width="1"/>
      <line x1="82" y1="75" x2="58" y2="76" stroke="#5c3317" stroke-width="1.3"/>
      <circle cx="78" cy="67" r="1.4" fill="#241c14"/>

      <!-- Gualdrappa / sella decorata -->
      <path d="M37,84 L60,84 L57,103 L35,102 Z" fill="${p.saddle}" stroke="#241c14" stroke-width="1.3"/>

      <!-- Busto, gamba nello staffile e testa del cavaliere -->
      <path d="M42,54 L57,55 L56,84 L41,84 Z" fill="${p.tunic}" stroke="#241c14" stroke-width="1.3"/>
      <path d="M45,84 L53,84 L55,109 L48,110 Z" fill="#3b2f2f" stroke="#241c14" stroke-width="1.2"/>
      <path d="M48,109 L58,109 L59,113 L47,113 Z" fill="#241c14"/>
      <circle cx="50" cy="45" r="7.2" fill="#f2cfa6" stroke="#241c14" stroke-width="1.3"/>
      <!-- Cappello piumato -->
      <path d="M40,42 Q50,33 61,41 L41,43 Z" fill="${p.hat}" stroke="#241c14" stroke-width="1.3"/>
      <path d="M43,38 Q35,28 28,32 Q36,35 42,40 Z" fill="#ecc032" stroke="#241c14" stroke-width="1"/>

      <!-- Braccio proteso che regge il seme -->
      <path d="M53,58 L71,52 L72,58 L54,64 Z" fill="${p.tunic}" stroke="#241c14" stroke-width="1.2"/>
      <g transform="translate(76, 40) scale(0.95)">${emblem}</g>

      <!-- Etichetta seme discreta in basso -->
      <rect x="20" y="152" width="60" height="13" rx="2" fill="#fbf6e8" fill-opacity="0.9" stroke="#241c14" stroke-width="0.9"/>
      <text x="50" y="161.5" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="8.8" font-weight="700" fill="#1e1914">${p.title}</text>

      ${badge}
    </svg>`;
  }

  // Ventaglio di 8 carte piacentine per il bottone "Briscola a 5" nella Barra dei giochi
  function renderBriscolaFanSVG() {
    const angles = [-42, -30, -18, -6, 6, 18, 30, 42];
    const accents = ['#b8292f', '#ecc032', '#264b77', '#2f6f3e', '#d9a426', '#b8292f', '#264b77', '#ecc032'];
    const cards = angles.map((ang, idx) => {
      const c = accents[idx];
      const isFront = idx === 7;
      return `<g transform="translate(75, 98) rotate(${ang})">
        <rect x="-17" y="-76" width="34" height="66" rx="3.2" fill="#fbf6e8" stroke="#241c14" stroke-width="1.6"/>
        <rect x="-14" y="-73" width="28" height="60" fill="none" stroke="#55493d" stroke-width="0.8"/>
        <circle cx="-8" cy="-64" r="3.5" fill="${c}" stroke="#241c14" stroke-width="0.9"/>
        ${isFront
          ? `<circle cx="0" cy="-43" r="9.5" fill="#ecc032" stroke="#241c14" stroke-width="1.2"/>
             <circle cx="0" cy="-43" r="5" fill="#b8292f"/>`
          : `<path d="M-7,-52 L5,-52 L2,-34 L-6,-34 Z" fill="${c}" opacity="0.85"/>`}
      </g>`;
    }).join('');

    return `<svg viewBox="0 0 150 106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${cards}</svg>`;
  }

  // Silhouette scura di cavallo di profilo al galoppo per il bottone "Cavalli" nella Barra dei giochi
  function renderGallopingHorseSVG() {
    return `<svg viewBox="0 0 150 106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path fill="#1c1c1c" d="
        M 118,24
        C 113,18 105,19 99,24
        C 93,21 84,23 79,29
        C 74,27 68,30 65,35
        L 60,41
        C 49,40 37,42 29,48
        C 20,44 10,48 5,58
        C 12,55 19,56 24,60
        C 22,68 15,76 8,83
        L 13,86
        C 21,80 28,73 32,65
        C 35,72 34,81 28,89
        L 34,91
        C 41,83 43,73 42,64
        C 54,66 68,66 80,63
        C 85,71 93,78 103,82
        L 106,77
        C 98,73 92,67 89,60
        C 97,65 108,68 119,66
        L 119,60
        C 109,61 100,58 94,52
        C 99,45 103,37 105,31
        L 117,35
        L 122,30
        Z"/>
    </svg>`;
  }

  window.CardsSVG = {
    renderCardBackSVG,
    renderCavalloCardSVG,
    renderBriscolaFanSVG,
    renderGallopingHorseSVG
  };
})();
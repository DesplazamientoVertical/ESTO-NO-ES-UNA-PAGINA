'use strict';

(() => {
  const trigger = document.getElementById('sector-trigger');
  const dialog = document.getElementById('sector-dialog');
  if (typeof dialog.showModal !== 'function') return;

  const map = document.getElementById('sector-map');
  const levelPicker = document.getElementById('sector-level');
  const movesText = document.getElementById('sector-moves');
  const partsText = document.getElementById('sector-parts');
  const bestText = document.getElementById('sector-best');
  const status = document.getElementById('sector-status');
  const reset = document.getElementById('sector-reset');
  const next = document.getElementById('sector-next');
  const prize = document.getElementById('sector-prize');
  const pad = Array.from(dialog.querySelectorAll('[data-step]'));

  // S marks the start, F a fragment, E the exit and # a wall.
  const levels = [
    ['..F#..E', 'S#.#.#.', '...#.#F', '.###...', '...F.#.', '.#.###.', '.......'],
    ['#F....#', '...##.E', '.#F#...', '...##.#', '##.#..F', '...#.#.', 'S......'],
    ['S..#..F', '##.#.##', 'F..#...', '....##.', '..#....', '.###.#.', 'F..#..E']
  ].map(rows => rows.join(''));
  const size = 7;
  const directions = {
    up: {x: 0, y: -1, name: 'arriba'},
    left: {x: -1, y: 0, name: 'izquierda'},
    down: {x: 0, y: 1, name: 'abajo'},
    right: {x: 1, y: 0, name: 'derecha'}
  };
  const arrowKeys = {ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right'};
  const storageKey = 'no-pagina:sector-404';
  const records = getRecords();
  const tiles = Array.from({length: size * size}, (_, index) => {
    const tile = document.createElement('span');
    tile.dataset.index = index;
    tile.className = 'sector-tile';
    tile.setAttribute('aria-hidden', 'true');
    return tile;
  });
  map.replaceChildren(...tiles);

  let level, layout, position, turns, remaining, completed;

  function getRecords() {
    let stored;
    try { stored = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    const entries = Array.isArray(stored) ? stored : [];
    return levels.map((_, index) => (
      Number.isSafeInteger(entries[index]) && entries[index] > 0 ? entries[index] : null
    ));
  }

  function coordinates(index) {
    return {x: index % size, y: Math.floor(index / size)};
  }

  function adjacent(direction) {
    const current = coordinates(position);
    const x = current.x + direction.x;
    const y = current.y + direction.y;
    return x >= 0 && x < size && y >= 0 && y < size ? y * size + x : -1;
  }

  function canEnter(index) {
    return index >= 0 && layout[index] !== '#' && (layout[index] !== 'E' || remaining.size === 0);
  }

  function where() {
    const {x, y} = coordinates(position);
    const ways = Object.values(directions).filter(direction => canEnter(adjacent(direction)));
    const choices = ways.map(direction => direction.name).join(', ') || 'ninguno';
    return 'Fila ' + (y + 1) + ', columna ' + (x + 1) + '. Pasos libres: ' + choices + '.';
  }

  function render(message = '') {
    const neighbours = Object.values(directions).map(adjacent);
    tiles.forEach((tile, index) => {
      const wall = layout[index] === '#';
      const exit = layout[index] === 'E';
      const fragment = remaining.has(index);
      const player = index === position;
      tile.classList.toggle('is-wall', wall);
      tile.classList.toggle('is-exit', exit);
      tile.classList.toggle('is-open', exit && remaining.size === 0);
      tile.classList.toggle('is-piece', fragment);
      tile.classList.toggle('is-player', player);
      tile.classList.toggle('is-neighbor', !completed && !wall && neighbours.includes(index));
      tile.textContent = player ? '▣' : fragment ? '◆' : exit ? '⇥' : '';
    });
    movesText.textContent = turns;
    partsText.textContent = (3 - remaining.size) + '/3';
    bestText.textContent = records[level] ?? '—';
    map.setAttribute('aria-label', 'Plano del sector. ' + where() + ' Fragmentos: ' + partsText.textContent + '.');
    status.textContent = completed ? message : [message, where()].filter(Boolean).join(' ');
    pad.forEach(button => { button.disabled = completed; });
    const unfinished = records.includes(null);
    next.hidden = !completed || !unfinished;
    prize.hidden = unfinished;
  }

  function start(index) {
    level = index;
    layout = levels[level];
    levelPicker.value = index;
    position = layout.indexOf('S');
    turns = 0;
    remaining = new Set();
    completed = false;
    for (let tile = 0; tile < layout.length; tile++) {
      if (layout[tile] === 'F') remaining.add(tile);
    }
    render();
  }

  function step(direction) {
    if (completed) return;
    const destination = adjacent(directions[direction]);
    if (!canEnter(destination)) {
      render(layout[destination] === 'E' ? 'La salida sigue cerrada. Faltan fragmentos.' : 'Hay una pared de ese lado.');
      return;
    }
    position = destination;
    turns++;
    const collected = remaining.delete(position);
    if (layout[position] !== 'E') {
      render(collected ? (remaining.size ? 'Fragmento recuperado.' : 'Ya podés salir.') : '');
      return;
    }

    completed = true;
    if (records[level] === null || turns < records[level]) records[level] = turns;
    try { localStorage.setItem(storageKey, JSON.stringify(records)); } catch {}
    const unfinished = records.includes(null);
    render(unfinished ? 'Sector recuperado. Quedan copias por rescatar.' : 'Recuperaste las tres copias. El trofeo es tuyo.');
    (unfinished ? next : prize).focus();
  }

  trigger.addEventListener('click', () => {
    dialog.showModal();
    map.focus();
  });
  levelPicker.addEventListener('change', () => {
    start(Number(levelPicker.value));
    map.focus();
  });
  reset.addEventListener('click', () => { start(level); map.focus(); });
  next.addEventListener('click', () => { start(records.indexOf(null)); map.focus(); });
  pad.forEach(button => button.addEventListener('click', () => step(button.dataset.step)));
  dialog.addEventListener('keydown', event => {
    const direction = arrowKeys[event.key];
    if (!direction || event.target === levelPicker || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    step(direction);
  });
  map.addEventListener('click', event => {
    const tile = event.target.closest('[data-index]');
    if (!tile) return;
    const index = Number(tile.dataset.index);
    const direction = Object.keys(directions).find(key => adjacent(directions[key]) === index);
    if (direction) step(direction);
  });
  start(0);
  trigger.hidden = false;
})();

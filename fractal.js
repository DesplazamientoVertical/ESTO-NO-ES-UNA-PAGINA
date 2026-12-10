'use strict';

(() => {
  const canvas = document.getElementById('fractal');
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) return;

  const screen = canvas.parentElement;
  const select = document.getElementById('place');
  const zoom = document.getElementById('zoom');
  const closer = document.getElementById('zoom-in');
  const farther = document.getElementById('zoom-out');
  const save = document.getElementById('save-fractal');
  const hint = document.getElementById('scope-hint');
  const places = {
    espiral: {
      x: -.743643887, y: .131825904, span: .006,
      colors: [[28,18,27], [78,35,43], [172,64,45], [244,146,81], [252,223,161], [130,76,68], [28,18,27]]
    },
    satelite: {
      x: -1.7682, y: .0008, span: .045,
      colors: [[16,30,34], [24,63,64], [48,131,113], [140,205,163], [240,230,166], [64,99,95], [16,30,34]]
    },
    rayos: {
      x: -.10109636, y: .95628651, span: .032,
      colors: [[24,21,43], [56,45,95], [106,80,154], [198,133,192], [255,218,178], [116,91,133], [24,21,43]]
    }
  };
  const maxZoom = 256;
  let place = places[select.value];
  let cx = place.x;
  let cy = place.y;
  let magnification = 1;
  let frame = 0;

  function makePalette(stops) {
    return Array.from({length: 512}, (_, i) => {
      const pos = i / 512 * (stops.length - 1);
      const low = Math.floor(pos);
      return stops[low].map((v, channel) => Math.round(v + (stops[low + 1][channel] - v) * (pos - low)));
    });
  }
  const palettes = new Map(Object.values(places).map(p => [p, makePalette(p.colors)]));
  const interior = [18, 15, 20];

  function pixelColor(real, imag, limit, palette) {
    let x = 0, y = 0, x2 = 0, y2 = 0;
    for (let i = 1; i <= limit; i++) {
      y = 2 * x * y + imag;
      x = x2 - y2 + real;
      x2 = x * x;
      y2 = y * y;
      if (x2 + y2 > 16) {
        const smooth = i + 1 - Math.log2(Math.log(x2 + y2) / 2);
        const phase = Math.log2(Math.max(1, 1 + smooth)) * .91;
        return palette[Math.floor((phase % 1) * palette.length)];
      }
    }
    return interior;
  }

  function render() {
    cancelAnimationFrame(frame);
    zoom.value = magnification + '×';
    closer.disabled = magnification >= maxZoom;
    farther.disabled = magnification <= 1;
    save.disabled = true;
    canvas.setAttribute('aria-busy', 'true');
    const rect = screen.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const width = Math.min(1080, Math.max(1, Math.round(rect.width * Math.min(devicePixelRatio, 1.5))));
    const height = Math.max(1, Math.round(width * rect.height / rect.width));
    const step = place.span / magnification / width;
    const left = cx - (width - 1) * step / 2;
    const top = cy + (height - 1) * step / 2;
    const limit = 160 + 16 * Math.log2(magnification);
    const palette = palettes.get(place);
    const pixels = ctx.createImageData(width, height);
    let row = 0;

    function drawRows() {
      const until = performance.now() + 9;
      do {
        const imag = top - row * step;
        for (let col = 0, offset = row * width * 4; col < width; col++, offset += 4) {
          const rgb = pixelColor(left + col * step, imag, limit, palette);
          pixels.data[offset] = rgb[0];
          pixels.data[offset + 1] = rgb[1];
          pixels.data[offset + 2] = rgb[2];
          pixels.data[offset + 3] = 255;
        }
        row++;
      } while (row < height && performance.now() < until);
      if (row < height) {
        frame = requestAnimationFrame(drawRows);
        return;
      }
      canvas.width = width;
      canvas.height = height;
      ctx.putImageData(pixels, 0, 0);
      canvas.hidden = false;
      screen.querySelector('img').hidden = true;
      canvas.setAttribute('aria-busy', 'false');
      save.disabled = false;
    }
    frame = requestAnimationFrame(drawRows);
  }

  function reset() {
    place = places[select.value];
    cx = place.x;
    cy = place.y;
    magnification = 1;
    render();
  }

  function changeZoom(factor) {
    magnification = Math.min(maxZoom, Math.max(1, magnification * factor));
    render();
  }

  select.addEventListener('change', reset);
  document.getElementById('reset-fractal').addEventListener('click', reset);
  closer.addEventListener('click', () => changeZoom(2));
  farther.addEventListener('click', () => changeZoom(.5));
  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    const unit = place.span / magnification / rect.width;
    cx += (event.clientX - rect.left - rect.width / 2) * unit;
    cy -= (event.clientY - rect.top - rect.height / 2) * unit;
    changeZoom(2);
  });
  const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]};
  canvas.addEventListener('keydown', event => {
    const direction = directions[event.key];
    if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const distance = place.span / magnification / 6;
    cx += distance * direction[0];
    cy += distance * direction[1];
    render();
  });
  save.addEventListener('click', () => {
    const filename = 'dvertical-' + select.value + '-' + magnification + 'x.png';
    canvas.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, 'image/png');
  });

  function enable() {
    document.getElementById('scope-controls').hidden = false;
    hint.hidden = false;
    if ('ResizeObserver' in window) {
      new ResizeObserver(render).observe(screen);
    } else {
      window.addEventListener('resize', render);
      render();
    }
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        enable();
      }
    }, {rootMargin: '200px'});
    observer.observe(screen);
  } else {
    enable();
  }
})();

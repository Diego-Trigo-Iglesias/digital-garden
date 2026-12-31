// A tiny monochrome glyph atlas rendered to a canvas and uploaded as a texture.

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
const SYMBOLS = [
  '{', '}', '[', ']', '(', ')', '<', '>', '=', '+', '-', '*', '/', '#', '_',
  '.', ',', ':', ';', "'", '"', '|', '&', '$', '@', '%', '?', '!', '~', '^', '\\',
];

export function createGlyphAtlas({ size = 1024, grid = 16 } = {}) {
  const chars = [...LETTERS, ...SYMBOLS];
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Glyph pool used by the geometry builder. Letters repeat so that the rose
  // reads as fragments of text instead of uniform noise.
  const pool = [];
  chars.forEach((ch, i) => {
    if (/[a-zA-Z0-9]/.test(ch)) {
      pool.push(i, i);
      if (/[aeiouAEIOU]/.test(ch)) pool.push(i);
    } else {
      pool.push(i);
    }
  });

  function draw() {
    const cell = size / grid;
    ctx.clearRect(0, 0, size, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 ' + Math.floor(cell * 0.7) + 'px "JetBrains Mono", "Cascadia Mono", "SFMono-Regular", Consolas, monospace';

    chars.forEach((ch, i) => {
      const col = i % grid;
      const row = Math.floor(i / grid);
      const cx = col * cell + cell * 0.5;
      const cy = row * cell + cell * 0.53;
      ctx.fillText(ch, cx, cy);
    });
  }

  draw();

  return {
    canvas,
    chars,
    pool,
    size,
    grid,
    cols: grid,
    rows: grid,
    redraw: draw,
  };
}

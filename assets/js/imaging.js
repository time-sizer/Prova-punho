/* =========================================================================
   Tratamento de imagens no navegador:
   leitura de upload, redução, conversão para base64 e marca d'água.
   Nada aqui vai para servidor — tudo acontece no aparelho do usuário.
   ========================================================================= */

import { CONFIG } from './config.js';

/* ─────────────────────────── utilidades ─────────────────────────── */

/** Decodifica um File/Blob (ou uma URL) respeitando a orientação EXIF da foto. */
async function decode(source) {
  if (source instanceof Blob && 'createImageBitmap' in window) {
    try {
      return await createImageBitmap(source, { imageOrientation: 'from-image' });
    } catch { /* alguns navegadores antigos ignoram a opção — cai no fallback */ }
  }
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    img.src = source instanceof Blob ? URL.createObjectURL(source) : source;
  });
}

/** Blob → base64 puro (sem o prefixo `data:...;base64,`). */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1]);
    fr.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
    fr.readAsDataURL(blob);
  });
}

const canvasToBlob = (canvas, mime, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar a imagem.'))),
      mime,
      quality,
    ),
  );

/* ─────────────────────────── uploads ─────────────────────────── */

/**
 * Valida, corrige a orientação e reduz um arquivo enviado pelo usuário.
 * @returns {Promise<{ base64:string, mimeType:string, previewUrl:string, name:string }>}
 */
export async function prepareUpload(file) {
  if (!file.type.startsWith('image/')) {
    throw new Error('Envie um arquivo de imagem (PNG, JPG ou WebP).');
  }
  if (file.size > CONFIG.MAX_UPLOAD_BYTES) {
    const mb = (CONFIG.MAX_UPLOAD_BYTES / 1024 / 1024).toFixed(0);
    throw new Error(`Imagem muito pesada. O limite é ${mb} MB.`);
  }

  const bitmap = await decode(file);
  const max = CONFIG.MAX_UPLOAD_EDGE;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));

  const canvas = document.createElement('canvas');
  canvas.width  = Math.round(bitmap.width  * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const mimeType = 'image/jpeg';
  const blob = await canvasToBlob(canvas, mimeType, 0.9);

  return {
    base64: await blobToBase64(blob),
    mimeType,
    previewUrl: URL.createObjectURL(blob),
    name: file.name,
  };
}

/** Busca um arquivo do próprio site e devolve em base64 (fotos de referência). */
export async function fetchAsBase64(url) {
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`Não foi possível carregar a imagem de referência (${res.status}).`);
  const blob = await res.blob();
  return { base64: await blobToBase64(blob), mimeType: blob.type || 'image/jpeg' };
}

/* ─────────────────────────── marca d'água ─────────────────────────── */

const logoCache = new Map();

async function loadLogo(url) {
  if (!logoCache.has(url)) logoCache.set(url, decode(url));
  return logoCache.get(url);
}

/**
 * Compõe a imagem gerada com o logo da empresa e devolve um Blob pronto
 * para baixar ou compartilhar.
 *
 * @param {string} base64    imagem devolvida pelo Gemini
 * @param {string} mimeType  tipo da imagem devolvida
 * @param {string} logoUrl   logo da empresa selecionada ('' = sem marca)
 * @returns {Promise<{ blob:Blob, url:string }>}
 */
export async function composeWithWatermark(base64, mimeType, logoUrl) {
  const source = await decode(await (await fetch(`data:${mimeType};base64,${base64}`)).blob());

  const canvas = document.createElement('canvas');
  canvas.width  = source.width;
  canvas.height = source.height;

  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0);
  source.close?.();

  const wm = CONFIG.WATERMARK;
  if (wm.ENABLED && logoUrl) {
    try {
      await stampLogo(ctx, canvas, await loadLogo(logoUrl), wm);
    } catch {
      /* sem o logo a imagem ainda é útil — segue sem a marca */
    }
  }

  const blob = await canvasToBlob(canvas, CONFIG.EXPORT.MIME, CONFIG.EXPORT.QUALITY);
  return { blob, url: URL.createObjectURL(blob) };
}

function stampLogo(ctx, canvas, logo, wm) {
  const size   = Math.round(canvas.width * wm.SIZE);
  const margin = Math.round(canvas.width * wm.MARGIN);

  const x = wm.POSITION.endsWith('right')  ? canvas.width  - size - margin : margin;
  const y = wm.POSITION.startsWith('bottom') ? canvas.height - size - margin : margin;

  ctx.save();
  ctx.globalAlpha = wm.OPACITY;

  // sombra suave para o logo não sumir sobre áreas claras
  ctx.shadowColor   = 'rgba(0, 0, 0, .55)';
  ctx.shadowBlur    = size * 0.16;
  ctx.shadowOffsetY = size * 0.04;

  if (wm.ROUND !== false) {
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();          // fundo branco: o recorte fica limpo com logo transparente
    ctx.shadowColor = 'transparent';
    ctx.clip();
  }

  // preserva a proporção do logo dentro do quadrado reservado
  const ratio = logo.width / logo.height;
  const w = ratio >= 1 ? size : size * ratio;
  const h = ratio >= 1 ? size / ratio : size;
  ctx.drawImage(logo, x + (size - w) / 2, y + (size - h) / 2, w, h);

  ctx.restore();
}

/* ─────────────────────────── modo de teste ─────────────────────────── */

/**
 * Desenha uma imagem de exemplo para testar layout, loader, download e
 * compartilhamento antes de a chave do Gemini existir (CONFIG.MODE = 'mock').
 */
export async function mockImage(specs) {
  const W = 1024, H = 768;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b2a3d');
  bg.addColorStop(1, '#04121e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // punho esquemático
  ctx.fillStyle = '#c98f6a';
  ctx.beginPath();
  ctx.roundRect(W * 0.18, H * 0.33, W * 0.64, H * 0.34, H * 0.17);
  ctx.fill();

  // relógio na proporção informada
  const wristPx = W * 0.64;
  const ratio = specs.diameter ? specs.diameter / (specs.wristCm * 10 * 0.364) : 0.62;
  const r = (wristPx * 0.52) * Math.min(ratio, 1.1) / 2 + wristPx * 0.14;

  ctx.fillStyle = '#12161a';
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8c9299';
  ctx.lineWidth = r * 0.09;
  ctx.stroke();

  ctx.strokeStyle = '#f2a33c';
  ctx.lineWidth = Math.max(2, r * 0.05);
  ctx.beginPath();
  ctx.moveTo(W / 2, H / 2);
  ctx.lineTo(W / 2, H / 2 - r * 0.6);
  ctx.moveTo(W / 2, H / 2);
  ctx.lineTo(W / 2 + r * 0.42, H / 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(238, 246, 250, .8)';
  ctx.font = '500 22px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('IMAGEM DE TESTE — sem chave do Gemini', W / 2, H - 46);

  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
  return { base64: await blobToBase64(blob), mimeType: 'image/jpeg' };
}

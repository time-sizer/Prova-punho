/* =========================================================================
   Camada de conversa com o Gemini.

   Três caminhos, escolhidos por CONFIG.MODE:
     direct → navegador → Google        (chave exposta; uso interno)
     proxy  → navegador → seu backend   (chave protegida; produção)
     mock   → nada sai do navegador     (teste de layout)

   E dois formatos de API do Google, escolhidos por CONFIG.API_STYLE:
     interactions    → POST /v1beta/interactions
     generateContent → POST /v1/models/<modelo>:generateContent
   ========================================================================= */

import { CONFIG } from './config.js';
import { mockImage } from './imaging.js';

const HOST = 'https://generativelanguage.googleapis.com';

/* ═══════════════════════════ o prompt ═══════════════════════════ */

/**
 * Monta a instrução enviada ao modelo. O ponto central é a escala:
 * o modelo recebe as proporções já calculadas em porcentagem da largura
 * do punho, que é o que ele consegue medir olhando a foto.
 */
export function buildPrompt({ watch, wristCm, fit, hasWristPhoto, hasWatchPhoto }) {
  const pct = (n) => `${Math.round(n * 100)}%`;
  const L = [];

  L.push(
    'Photorealistic product visualisation for a watch retailer. This is a TRUE-SCALE fitting tool, not an advertisement.',
    '',
    'TASK: place the wristwatch described below onto the wrist shown in the reference photograph, rendered at its real physical size.',
    '',
    'REFERENCE PHOTOGRAPH (first image): the customer\'s bare wrist and forearm.',
    hasWristPhoto
      ? '- This is the actual customer photo. Keep the skin tone, hair, veins, lighting, white balance, background, camera angle and framing EXACTLY as they are.'
      : '- This is a stock reference wrist matching the stated circumference. Keep its skin, lighting, background, angle and framing EXACTLY as they are.',
    '- Do not restyle, retouch, slim, smooth or recolour the arm. Do not change the background. Do not add a second hand or arm.',
  );

  if (hasWatchPhoto) {
    L.push(
      '',
      'WATCH PHOTOGRAPH (second image): the exact watch to place on the wrist.',
      '- Reproduce this specific watch faithfully: case shape and finish, bezel, dial colour and texture, indices, hands, date window, crown and bracelet/strap.',
      '- Do not invent a different model and do not alter its branding.',
    );
  }

  L.push('', 'WATCH:', `- Model: ${watch.name}`, `- Reference: ${watch.ref}`);
  if (watch.diameter) L.push(`- Case diameter: ${watch.diameter} mm`);
  if (watch.lugToLug) L.push(`- Lug to lug: ${watch.lugToLug} mm`);
  if (watch.height)   L.push(`- Case thickness: ${watch.height} mm`);
  if (watch.lugWidth) L.push(`- Strap/bracelet width at the lugs: ${watch.lugWidth} mm`);

  L.push(
    '',
    'SCALE — THE MOST IMPORTANT REQUIREMENT:',
    `- Wrist circumference: ${wristCm} cm (${(wristCm * 10).toFixed(0)} mm).`,
    `- Across the top of that wrist, the visible width is about ${fit.wristWidth.toFixed(0)} mm. Use this visible width as your ruler.`,
  );

  if (fit.coverage != null) {
    L.push(
      `- The case is ${watch.diameter} mm, so the dial must span about ${pct(fit.coverage)} of the visible wrist width in the image.`,
    );
  }
  if (fit.spread != null) {
    L.push(
      `- Lug to lug is ${watch.lugToLug} mm, about ${pct(fit.spread)} of the visible wrist width — ${
        fit.spread > 1
          ? 'the lug tips must visibly extend past the edges of the wrist.'
          : 'the lug tips must stay within the edges of the wrist.'
      }`,
    );
  }

  L.push(
    '- Measure against the wrist, not against the frame. Do not enlarge the watch for visual impact and do not shrink it to look flattering. An honest, unflattering size is correct; an exaggerated one is a failure.',
    '',
    'PLACEMENT AND REALISM:',
    '- Sit the case just behind the wrist bone, centred on top of the wrist, following the natural curve and perspective of the arm.',
    '- The strap must wrap around the wrist and disappear behind it, with a believable amount of slack and slight compression of the skin.',
    '- Match the photograph\'s lighting direction, colour temperature, exposure, depth of field and grain. Add contact shadow under the case and strap, plus reflections consistent with the scene.',
    '',
    'OUTPUT:',
    '- One single photorealistic image. Same scene, same arm, same background, now wearing the watch.',
    '- No text, no captions, no labels, no measurements, no logos, no watermark, no frame, no collage, no before/after split.',
  );

  return L.join('\n');
}

/* ═══════════════════════════ chamada ═══════════════════════════ */

/**
 * Gera a imagem.
 * @param {string} prompt
 * @param {Array<{base64:string, mimeType:string}>} images  1ª = punho, 2ª = relógio
 * @param {object} [mockSpecs]  usado apenas em CONFIG.MODE === 'mock'
 * @returns {Promise<{ base64:string, mimeType:string }>}
 */
export async function generateImage(prompt, images, mockSpecs) {
  if (CONFIG.MODE === 'mock') {
    await new Promise((r) => setTimeout(r, 2600));   // simula a espera real
    return mockImage(mockSpecs ?? {});
  }

  if (CONFIG.MODE === 'proxy') {
    if (!CONFIG.PROXY_URL) throw new ConfigError('PROXY_URL não foi preenchido em assets/js/config.js.');
    return request(CONFIG.PROXY_URL, { 'Content-Type': 'application/json' },
      { prompt, images, aspectRatio: CONFIG.ASPECT_RATIO, imageSize: CONFIG.IMAGE_SIZE });
  }

  if (!CONFIG.API_KEY) {
    throw new ConfigError('A chave do Gemini ainda não foi adicionada. Preencha API_KEY em assets/js/config.js.');
  }

  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': CONFIG.API_KEY };

  return CONFIG.API_STYLE === 'generateContent'
    ? request(`${HOST}/v1/models/${CONFIG.MODEL}:generateContent`, headers, legacyBody(prompt, images))
    : request(`${HOST}/v1beta/interactions`,                       headers, interactionsBody(prompt, images));
}

/* corpo no formato novo (Interactions) */
const interactionsBody = (prompt, images) => ({
  model: CONFIG.MODEL,
  input: [
    { type: 'text', text: prompt },
    ...images.map((i) => ({ type: 'image', mime_type: i.mimeType, data: i.base64 })),
  ],
  response_format: {
    type: 'image',
    mime_type: 'image/jpeg',
    aspect_ratio: CONFIG.ASPECT_RATIO,
    image_size: CONFIG.IMAGE_SIZE,
  },
});

/* corpo no formato legado (generateContent) */
const legacyBody = (prompt, images) => ({
  contents: [{
    parts: [
      { text: prompt },
      ...images.map((i) => ({ inline_data: { mime_type: i.mimeType, data: i.base64 } })),
    ],
  }],
  generationConfig: {
    responseModalities: ['TEXT', 'IMAGE'],
    responseFormat: { image: { aspectRatio: CONFIG.ASPECT_RATIO, imageSize: CONFIG.IMAGE_SIZE } },
  },
});

async function request(url, headers, body) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), CONFIG.TIMEOUT_MS);

  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ac.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('A geração demorou demais e foi cancelada. Tente de novo.');
    }
    throw new Error('Falha de conexão com o serviço de imagem. Verifique a internet e tente de novo.');
  } finally {
    clearTimeout(timer);
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new Error(describeHttpError(res.status, payload));

  const image = extractImage(payload);
  if (!image) throw new Error(describeEmptyResult(payload));
  return image;
}

/* ═══════════════════════════ leitura da resposta ═══════════════════════════ */

/** Aceita os três formatos possíveis (interactions, generateContent e proxy). */
function extractImage(payload) {
  if (!payload || typeof payload !== 'object') return null;

  // proxy simples: { image, mimeType }
  if (typeof payload.image === 'string') {
    return { base64: strip(payload.image), mimeType: payload.mimeType || 'image/jpeg' };
  }

  // interactions: { output_image: { data, mime_type } }
  const out = payload.output_image ?? payload.outputImage;
  if (out?.data) return { base64: strip(out.data), mimeType: out.mime_type || out.mimeType || 'image/jpeg' };

  // generateContent: candidates[0].content.parts[].inline_data.data
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = part.inline_data ?? part.inlineData;
    if (inline?.data) return { base64: strip(inline.data), mimeType: inline.mime_type || inline.mimeType || 'image/jpeg' };
  }

  return null;
}

const strip = (s) => (s.includes(',') && s.startsWith('data:') ? s.split(',')[1] : s);

/* ═══════════════════════════ erros legíveis ═══════════════════════════ */

export class ConfigError extends Error {}

function describeHttpError(status, payload) {
  const detail = payload?.error?.message || payload?.message || '';

  /* O Google reclama de chave em inglês; vale traduzir. */
  if (status === 401 || (status === 403 && /api[ _-]?key/i.test(detail))) {
    return 'Chave do Gemini inválida, sem permissão ou sem faturamento ativo.';
  }

  if (status === 429) {
    /* O Gemini devolve 429 tanto para "espere um pouco" quanto para
       "esta chave é do plano gratuito, cujo limite para imagem é zero".
       O segundo caso nunca passa esperando — precisa de faturamento. */
    if (/free[_ -]?tier|billing|limit: ?0/i.test(detail)) {
      return 'Esta chave está no plano gratuito, que não permite gerar imagens. '
           + 'Ative o faturamento no projeto dono da chave, em aistudio.google.com/apikey.';
    }
    return 'Limite de uso atingido no momento. Aguarde alguns instantes e tente de novo.';
  }

  /* Fora esses casos, no modo proxy a mensagem vem do nosso próprio Worker —
     já em português e mais precisa que qualquer palpite pelo código HTTP
     (ex.: "Origem não autorizada", "segredo não configurado"). */
  if (CONFIG.MODE === 'proxy' && detail) return detail;

  if (status === 400) return `O serviço recusou o pedido. ${detail || 'Confira o modelo e o formato da API em config.js.'}`;
  if (status === 403) return 'Chave do Gemini inválida, sem permissão ou sem faturamento ativo.';
  if (status === 404) return `Modelo "${CONFIG.MODEL}" não encontrado nesta rota. Ajuste MODEL ou API_STYLE em config.js.`;
  if (status === 429) return 'Limite de uso atingido no momento. Aguarde alguns instantes e tente de novo.';
  if (status >= 500) return 'O serviço de imagem está instável agora. Tente de novo em instantes.';
  return detail || `Erro inesperado do serviço (HTTP ${status}).`;
}

function describeEmptyResult(payload) {
  const reason =
    payload?.candidates?.[0]?.finishReason ||
    payload?.promptFeedback?.blockReason ||
    payload?.status;

  if (reason && /safety|block|prohibit/i.test(String(reason))) {
    return 'A imagem foi bloqueada pelos filtros de conteúdo. Tente outra foto do punho.';
  }
  return 'O serviço respondeu sem imagem. Tente de novo — se persistir, revise o modelo em config.js.';
}

/* =========================================================================
   Baixar e compartilhar a imagem gerada.

   O caminho bom é o Web Share API com arquivo: abre a folha nativa do
   aparelho, já com WhatsApp, Instagram, e-mail etc. Quando ele não existe
   (desktop, navegadores antigos), caímos para download + link do WhatsApp.
   ========================================================================= */

/** Nome de arquivo seguro em qualquer sistema. */
export function fileNameFor(watchName, ref) {
  const slug = (s) =>
    (s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')   // tira acentos
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 40);

  const parts = ['prova-de-punho', slug(watchName), slug(ref)].filter(Boolean);
  return `${parts.join('-')}.jpg`;
}

/** Salva o arquivo no aparelho. */
export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const fileFrom = (blob, filename) =>
  new File([blob], filename, { type: blob.type || 'image/jpeg', lastModified: Date.now() });

const canShareFile = (file) =>
  Boolean(navigator.canShare?.({ files: [file] })) && typeof navigator.share === 'function';

/**
 * Folha de compartilhamento nativa, com a imagem anexada.
 * @returns {Promise<'shared'|'cancelled'|'unsupported'>}
 */
export async function shareNative({ blob, filename, text, title }) {
  const file = fileFrom(blob, filename);
  if (!canShareFile(file)) return 'unsupported';

  try {
    await navigator.share({ files: [file], text, title });
    return 'shared';
  } catch (err) {
    if (err?.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

/**
 * Envio direto para o WhatsApp.
 *
 * O WhatsApp não aceita imagem por link — só texto. Então: se a folha
 * nativa existir, ela é usada (o usuário escolhe o WhatsApp e a imagem vai
 * junto). Se não existir, baixamos o arquivo e abrimos a conversa com o
 * texto pronto, para o usuário anexar a imagem recém-baixada.
 *
 * @returns {Promise<'shared'|'cancelled'|'fallback'>}
 */
export async function shareWhatsApp({ blob, filename, text }) {
  const result = await shareNative({ blob, filename, text, title: 'Prova de Punho' });
  if (result === 'shared' || result === 'cancelled') return result;

  download(blob, filename);
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  return 'fallback';
}

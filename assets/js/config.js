/* =========================================================================
   CONFIGURAÇÃO — este é o ÚNICO arquivo que precisa ser editado
   para colocar o site no ar com a chave paga do Gemini.
   =========================================================================

   ┌───────────────────────────────────────────────────────────────────────┐
   │  LEIA ANTES DE PUBLICAR                                               │
   │                                                                        │
   │  O GitHub Pages serve apenas arquivos estáticos. Qualquer chave        │
   │  escrita aqui fica VISÍVEL para quem abrir o código-fonte da página.   │
   │                                                                        │
   │  → Para testar / uso interno: use MODE "direct" e cole a chave.        │
   │  → Para produção aberta ao público: use MODE "proxy" e mantenha a      │
   │    chave num backend (Cloudflare Worker, Vercel Function, etc.).       │
   │    Assim a chave nunca chega ao navegador. Veja o README.              │
   └───────────────────────────────────────────────────────────────────────┘ */

export const CONFIG = {

  /* ═══════════════════════════════════════════════════════════════════════
     1) MODO DE CONEXÃO
     ─────────────────────────────────────────────────────────────────────
     "direct" → o navegador fala direto com o Google (precisa de API_KEY)
     "proxy"  → o navegador fala com o seu backend (precisa de PROXY_URL)
     "mock"   → não chama nada; devolve uma imagem falsa (para testar o
                layout, o loader, o download e o compartilhamento)
     ═══════════════════════════════════════════════════════════════════════ */
  MODE: 'proxy',

  /* ═══════════════════════════════════════════════════════════════════════
     2) A CHAVE

     ESTE PROJETO ESTÁ EM MODO PROXY: a chave do Gemini vive como segredo
     dentro do Cloudflare Worker e NÃO deve ser escrita aqui. Deixe vazio.

     (API_KEY só é usado quando MODE === 'direct'.)
     ═══════════════════════════════════════════════════════════════════════ */
  API_KEY: '',

  /* Endereço do Worker que guarda a chave.
     Código do Worker: worker/gemini-proxy.js
     Ele recebe { prompt, images[] } e devolve { image, mimeType }. */
  PROXY_URL: 'https://prova-de-punho.time-sizer.workers.dev',

  /* ═══════════════════════════════════════════════════════════════════════
     3) MODELO E FORMATO DA IMAGEM
     ═══════════════════════════════════════════════════════════════════════ */

  /* Modelo de geração de imagem ("Nano Banana").

     ATENÇÃO: em MODE 'proxy' quem decide o modelo é o Worker, não esta linha.
     Para trocar o modelo, edite MODELO em worker/gemini-proxy.js e faça Deploy.
     Este valor só vale em MODE 'direct'.

     Preço por imagem (plano pago — não há cota gratuita para imagem):
       gemini-3.1-flash-image  0.5K $0,045 · 1K $0,067 · 2K $0,101
       gemini-2.5-flash-image  $0,039  (mais barato, qualidade menor) */
  MODEL: 'gemini-3.1-flash-image',

  /* Formato da API do Google:
     "interactions"    → endpoint novo  (POST /v1beta/interactions)
     "generateContent" → endpoint legado (POST /v1/models/<model>:generateContent)
     Se um der erro de modelo/rota, troque para o outro. */
  API_STYLE: 'interactions',

  /* Proporção e resolução da imagem gerada. */
  ASPECT_RATIO: '4:3',   // '1:1' | '4:3' | '3:4' | '16:9' | '9:16'
  IMAGE_SIZE:   '1K',    // '1K' (rápido) | '2K' (mais nítido, mais lento)

  /* ═══════════════════════════════════════════════════════════════════════
     4) LIMITES E TEMPOS
     ═══════════════════════════════════════════════════════════════════════ */

  /* Tempo máximo de espera pela geração, em milissegundos. */
  TIMEOUT_MS: 90_000,

  /* Uploads: tamanho máximo aceito e maior lado após a redução automática.
     A redução acontece no navegador antes do envio — deixa a requisição
     leve e a geração mais rápida. */
  MAX_UPLOAD_BYTES: 12 * 1024 * 1024,   // 12 MB
  MAX_UPLOAD_EDGE:  1400,               // px

  /* ═══════════════════════════════════════════════════════════════════════
     5) MARCA D'ÁGUA (aplicada no navegador, sobre a imagem gerada)
     ═══════════════════════════════════════════════════════════════════════ */
  WATERMARK: {
    ENABLED:  true,
    POSITION: 'top-left',  // 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
    SIZE:     0.13,        // fração da largura da imagem
    MARGIN:   0.035,       // fração da largura da imagem
    OPACITY:  0.92,
    ROUND:    true,        // recorta o logo em círculo, como no layout
  },

  /* ═══════════════════════════════════════════════════════════════════════
     6) EXPORTAÇÃO E COMPARTILHAMENTO
     ═══════════════════════════════════════════════════════════════════════ */
  EXPORT: {
    MIME:    'image/jpeg',
    QUALITY: 0.92,
  },

  /* Texto que acompanha o compartilhamento. {watch}, {ref} e {wrist}
     são trocados pelos dados preenchidos no formulário. */
  SHARE_TEXT: 'Prova de punho — {watch} ({ref}) em um punho de {wrist} cm. Estimativa visual em escala real.',
};

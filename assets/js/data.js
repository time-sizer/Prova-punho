/* =========================================================================
   Dados do catálogo: empresas, medidas de punho e terminais de pulseira.
   Editar aqui é suficiente para ligar as empresas 2 e 3 no futuro.
   ========================================================================= */

/* ───────────────────────────── empresas ─────────────────────────────
   Para ativar uma empresa nova:
     1. coloque o logo em  assets/images/logos/
     2. preencha `name` e `logo`
     3. troque `enabled` para true
   O logo é usado no topo do site E como marca d'água da imagem gerada,
   então prefira PNG quadrado, com fundo transparente ou já recortado.  */
export const COMPANIES = [
  {
    id: 'watches-in-sampa',
    name: 'Watches in Sampa',
    logo: 'assets/images/logos/watches-in-sampa.png',
    enabled: true,
  },
  {
    id: 'empresa-2',
    name: 'Empresa 2',
    logo: '',
    enabled: false,
  },
  {
    id: 'empresa-3',
    name: 'Empresa 3',
    logo: '',
    enabled: false,
  },
];

/* ──────────────────── fotos de punho de referência ────────────────────
   Fonte única da verdade: cada medida aqui precisa ter o arquivo
   correspondente em assets/images/wrists/ (ex.: 16.5 → 16.5.jpg).

   O select do formulário é montado a partir desta lista, então acrescentar
   uma foto nova é só: salvar o arquivo e incluir o número aqui. */
export const WRIST_PHOTOS = [16, 16.5, 17, 17.5, 18, 18.5, 19, 19.5, 20, 20.5, 21];

/* A medida escolhida sempre existe na lista, mas o `reduce` mantém a busca
   pela mais próxima como rede de segurança caso alguém remova uma foto. */
export const wristPhotoFor = (cm) =>
  `assets/images/wrists/${WRIST_PHOTOS.reduce((best, n) =>
    Math.abs(n - cm) < Math.abs(best - cm) ? n : best)}.jpg`;

/* ─────────────────── medidas oferecidas no select ─────────────────── */
const describe = (cm) =>
  cm <= 15     ? 'pequeno'
  : cm <= 17.5 ? 'médio'
  : cm <= 19.5 ? 'grande'
  : 'extra grande';

/* [{ value: 16, label: '16 cm — médio' }, …] */
export const WRIST_SIZES = WRIST_PHOTOS.map((cm) => ({
  value: cm,
  label: `${String(cm).replace('.', ',')} cm — ${describe(cm)}`,
}));

export const DEFAULT_WRIST = 16;

/* ─────────────────── terminal da pulseira (lug width) ─────────────────── */
export const LUG_WIDTHS = [16, 18, 19, 20, 21, 22, 24, 26];

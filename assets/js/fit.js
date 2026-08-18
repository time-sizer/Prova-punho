/* =========================================================================
   Geometria da prova de punho.

   O punho não é redondo: é uma elipse achatada, mais larga que espessa.
   Adotando a razão largura:espessura de 1,35:1 e resolvendo o perímetro
   da elipse pela aproximação de Ramanujan, chega-se a

        largura ≈ 0,364 × circunferência

   ou seja, um punho de 160 mm de volta tem ~58 mm de largura visto de cima.
   É essa largura — e não a circunferência — que serve de régua para o modelo,
   porque é a única medida que ele consegue enxergar na foto.
   ========================================================================= */

const WIDTH_FROM_CIRCUMFERENCE = 0.364;

/** Largura aparente do punho (mm) a partir da circunferência em cm. */
export const wristWidthMm = (cm) => cm * 10 * WIDTH_FROM_CIRCUMFERENCE;

/**
 * Proporções entre relógio e punho, usadas para montar o prompt.
 * @param {{ wristCm:number, diameter?:number, lugToLug?:number, height?:number }} specs
 */
export function computeFit({ wristCm, diameter, lugToLug, height }) {
  const width = wristWidthMm(wristCm);

  return {
    wristWidth: width,
    coverage: diameter ? diameter / width : null,   // mostrador vs punho
    spread:   lugToLug ? lugToLug / width : null,   // alças vs punho
    height:   height ?? null,
  };
}

/** Número no padrão brasileiro: vírgula no lugar do ponto. */
export const br = (n) => String(n).replace('.', ',');

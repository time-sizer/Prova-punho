/* =========================================================================
   Prova de Punho — orquestração da interface.
   ========================================================================= */

import { CONFIG } from './config.js';
import { COMPANIES, WRIST_SIZES, LUG_WIDTHS, DEFAULT_WRIST, wristPhotoFor } from './data.js';
import { computeFit, br } from './fit.js';
import { buildPrompt, generateImage, ConfigError } from './gemini.js';
import { prepareUpload, fetchAsBase64, composeWithWatermark } from './imaging.js';
import { fileNameFor, download, shareNative, shareWhatsApp } from './share.js';

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const STORE_KEY = 'prova-de-punho:empresa';

/* ─────────────────────────── estado ─────────────────────────── */
const state = {
  company: null,
  uploads: { wrist: null, watch: null },   // { base64, mimeType, previewUrl, name }
  result:  null,                           // { blob, url, filename, specs }
  busy:    false,
};

/* ══════════════════════════ inicialização ══════════════════════════ */

function init() {
  fillSelect($('#wrist-size'), WRIST_SIZES.map((s) => ({ value: s.value, label: s.label })), DEFAULT_WRIST);

  // terminal da pulseira é opcional: começa vazio e só entra no prompt se escolhido.
  // O rótulo vazio é curto de propósito — em telas de 360 px este select divide
  // a linha com "Altura" e um texto longo aparecia cortado no meio.
  fillSelect($('#watch-lugwidth'), LUG_WIDTHS.map((n) => ({ value: n, label: `${n} mm` })), null, 'Opcional');

  renderCompanies();
  $$('[data-acc-toggle]').forEach(wireAccordion);
  $$('[data-drop]').forEach(wireDrop);
  wireGate();
  wireForm();
  wireResultActions();
}

function fillSelect(select, options, selected, placeholder) {
  if (placeholder) {
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = placeholder;
    empty.selected = selected == null;
    select.append(empty);
  }

  select.append(
    ...options.map(({ value, label }) => {
      const o = document.createElement('option');
      o.value = String(value);
      o.textContent = label;
      if (value === selected) o.selected = true;
      return o;
    }),
  );
}

/* ══════════════════════════ acordeão ══════════════════════════ */

function wireAccordion(head) {
  head.addEventListener('click', () => {
    const acc = head.closest('[data-acc]');
    const open = acc.classList.toggle('is-open');
    head.setAttribute('aria-expanded', String(open));
  });
}

const openAccordion = (paneId) => {
  const head = $(`[aria-controls="${paneId}"]`);
  const acc = head?.closest('[data-acc]');
  if (acc && !acc.classList.contains('is-open')) head.click();
};

/* ══════════════════════════ etapa 1 — empresa ══════════════════════════ */

function renderCompanies() {
  const saved = localStorage.getItem(STORE_KEY);
  const list = $('#company-list');

  list.append(...COMPANIES.map((company, i) => {
    const label = document.createElement('label');
    label.className = `opt${company.enabled ? '' : ' is-disabled'}`;

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'company';
    input.value = company.id;
    input.disabled = !company.enabled;
    input.checked = company.enabled && (saved ? saved === company.id : false);
    label.append(input);

    const box = document.createElement('span');
    box.className = 'opt__box';
    label.append(box);

    if (company.logo) {
      const img = document.createElement('img');
      img.className = 'opt__logo';
      img.src = company.logo;
      img.alt = '';
      img.width = 44; img.height = 44;
      img.loading = i === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      label.append(img);
    }

    const name = document.createElement('span');
    name.className = 'opt__name';
    name.textContent = company.name;
    label.append(name);

    if (!company.enabled) {
      const tag = document.createElement('span');
      tag.className = 'opt__tag';
      tag.textContent = 'Em breve';
      label.append(tag);
    }

    input.addEventListener('change', () => hide($('#company-err')));
    return label;
  }));
}

function wireGate() {
  $('#company-confirm').addEventListener('click', () => {
    const picked = $('input[name="company"]:checked');
    if (!picked) {
      show($('#company-err'));
      return;
    }
    applyCompany(COMPANIES.find((c) => c.id === picked.value));
    closeGate();
  });

  $('#btn-swap').addEventListener('click', openGate);
}

function applyCompany(company) {
  state.company = company;
  localStorage.setItem(STORE_KEY, company.id);

  const logo = $('#brand-logo');
  if (company.logo) {
    logo.src = company.logo;
    logo.alt = company.name;
    logo.hidden = false;
  } else {
    logo.hidden = true;
  }
  document.title = `Prova de Punho — ${company.name}`;
}

function closeGate() {
  const gate = $('#gate');
  const app = $('#app');

  app.hidden = false;
  gate.classList.add('is-closing');
  document.body.style.overflow = '';

  let settled = false;
  const done = () => {
    if (settled) return;      // animationend e o temporizador podem chegar juntos
    settled = true;
    gate.hidden = true;
    gate.classList.remove('is-closing');
    $('#watch-name').focus({ preventScroll: true });
  };
  gate.addEventListener('animationend', done, { once: true });
  setTimeout(done, 400);   // rede de segurança se a animação não disparar
}

function openGate() {
  const gate = $('#gate');
  gate.hidden = false;
  gate.classList.remove('is-closing');
  document.body.style.overflow = 'hidden';
  $('#company-confirm').focus({ preventScroll: true });
}

/* ══════════════════════════ uploads ══════════════════════════ */

function wireDrop(drop) {
  const kind    = drop.dataset.drop;
  const input   = $('.drop__input', drop);
  const preview = $('.drop__preview', drop);
  const img     = $('img', preview);
  const nameEl  = $('.drop__name', preview);

  const clear = () => {
    const held = state.uploads[kind];
    if (held?.previewUrl) URL.revokeObjectURL(held.previewUrl);
    state.uploads[kind] = null;
    input.value = '';
    img.removeAttribute('src');
    drop.classList.remove('has-file');
    preview.hidden = true;
  };

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;

    drop.classList.add('is-dragging');   // dá um retorno visual durante o processamento
    try {
      const prepared = await prepareUpload(file);
      const previous = state.uploads[kind];
      if (previous?.previewUrl) URL.revokeObjectURL(previous.previewUrl);

      state.uploads[kind] = prepared;
      img.src = prepared.previewUrl;
      nameEl.textContent = prepared.name;
      preview.hidden = false;
      drop.classList.add('has-file');
    } catch (err) {
      clear();
      toast(err.message, 'err');
    } finally {
      drop.classList.remove('is-dragging');
    }
  });

  $('.drop__clear', drop).addEventListener('click', clear);

  // arrastar e soltar
  ['dragenter', 'dragover'].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-dragging'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    drop.addEventListener(ev, () => drop.classList.remove('is-dragging')));
}

/* ══════════════════════════ leitura de proporção ══════════════════════════ */

function readForm() {
  const num = (id) => {
    const v = parseFloat($(id).value);
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  return {
    wristCm:  parseFloat($('#wrist-size').value),
    name:     $('#watch-name').value.trim(),
    ref:      $('#watch-ref').value.trim(),
    diameter: num('#watch-diameter'),
    lugToLug: num('#watch-l2l'),
    height:   num('#watch-height'),
    lugWidth: parseFloat($('#watch-lugwidth').value) || null,
  };
}

/* ══════════════════════════ formulário ══════════════════════════ */

function wireForm() {
  const form = $('#form');

  ['#watch-name', '#watch-ref'].forEach((sel) =>
    $(sel).addEventListener('input', (e) => {
      if (e.target.value.trim()) markValid(e.target);
    }));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate()) return;
    generate();
  });

  $('#btn-retry').addEventListener('click', generate);
}

function validate() {
  const checks = [
    ['#watch-name',  '#watch-name-err',  (el) => el.value.trim() !== '', '#pane-watch'],
    ['#watch-ref',   '#watch-ref-err',   (el) => el.value.trim() !== '', '#pane-watch'],
    ['#wrist-size',  '#wrist-size-err',  (el) => el.value !== '',        '#pane-wrist'],
  ];

  let firstBad = null;
  for (const [field, error, ok, pane] of checks) {
    const el = $(field);
    if (ok(el)) {
      markValid(el);
      hide($(error));
    } else {
      el.setAttribute('aria-invalid', 'true');
      show($(error));
      if (!firstBad) firstBad = { el, pane: pane.slice(1) };
    }
  }

  if (firstBad) {
    openAccordion(firstBad.pane);
    firstBad.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => firstBad.el.focus({ preventScroll: true }), 300);
    return false;
  }
  return true;
}

const markValid = (el) => el.removeAttribute('aria-invalid');
const show = (el) => { el.hidden = false; };
const hide = (el) => { el.hidden = true; };

/* ══════════════════════════ geração ══════════════════════════ */

const STEPS = [
  'Lendo as medidas do punho…',
  'Calculando a escala real…',
  'Posicionando o relógio no punho…',
  'Ajustando luz, sombras e reflexos…',
  'Finalizando os detalhes…',
];

async function generate() {
  if (state.busy) return;
  state.busy = true;

  const specs = readForm();
  const fit = computeFit(specs);

  setPanel('loading');
  const stopLoader = runLoader();
  $('#btn-generate').disabled = true;
  $('#result').setAttribute('aria-busy', 'true');
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  try {
    /* 1 — imagem do punho: a enviada pelo usuário ou a de referência */
    const wristImage = state.uploads.wrist
      ? { base64: state.uploads.wrist.base64, mimeType: state.uploads.wrist.mimeType }
      : await fetchAsBase64(wristPhotoFor(specs.wristCm));

    const images = [wristImage];
    if (state.uploads.watch) {
      images.push({ base64: state.uploads.watch.base64, mimeType: state.uploads.watch.mimeType });
    }

    /* 2 — prompt com a escala já calculada */
    const prompt = buildPrompt({
      watch: specs,
      wristCm: specs.wristCm,
      fit,
      hasWristPhoto: Boolean(state.uploads.wrist),
      hasWatchPhoto: Boolean(state.uploads.watch),
    });

    /* 3 — geração */
    const generated = await generateImage(prompt, images, specs);

    /* 4 — marca d'água da empresa */
    stopLoader('Aplicando a marca d\'água…', 96);
    const { blob, url } = await composeWithWatermark(
      generated.base64,
      generated.mimeType,
      state.company?.logo || '',
    );

    state.result = { blob, url, filename: fileNameFor(specs.name, specs.ref), specs };
    showDone(specs, fit);
  } catch (err) {
    console.error(err);
    showError(err);
  } finally {
    stopLoader();
    state.busy = false;
    $('#btn-generate').disabled = false;
    $('#result').setAttribute('aria-busy', 'false');
  }
}

/** Avança as mensagens e a barra enquanto o modelo trabalha. */
function runLoader() {
  const status = $('#loader-status');
  const bar = $('#loader-bar-fill');
  const started = Date.now();
  const expected = 24_000;   // estimativa; a barra desacelera antes do fim

  status.textContent = STEPS[0];
  bar.style.width = '4%';

  const timer = setInterval(() => {
    const elapsed = Date.now() - started;
    const progress = 1 - Math.exp(-elapsed / (expected / 2.2));   // assintótica: nunca chega a 100
    bar.style.width = `${Math.min(93, progress * 93).toFixed(1)}%`;
    status.textContent = STEPS[Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length))];
  }, 700);

  return (finalText, finalPct) => {
    clearInterval(timer);
    if (finalText) status.textContent = finalText;
    if (finalPct)  bar.style.width = `${finalPct}%`;
  };
}

/* ══════════════════════════ painéis de resultado ══════════════════════════ */

const PANELS = {
  empty:   '#result-empty',
  loading: '#result-loading',
  error:   '#result-error',
  done:    '#result-done',
};

function setPanel(which) {
  for (const [key, sel] of Object.entries(PANELS)) $(sel).hidden = key !== which;
}

function showDone(specs, fit) {
  const img = $('#result-img');
  const previous = img.src;
  img.src = state.result.url;
  if (previous.startsWith('blob:')) URL.revokeObjectURL(previous);

  const bits = [`${specs.name} · ${specs.ref}`, `punho de ${br(specs.wristCm)} cm`];
  if (specs.diameter) bits.push(`${br(specs.diameter)} mm de diâmetro`);
  $('#result-caption').textContent = `${bits.join(' — ')}. Estimativa visual; proporções aproximadas.`;

  setPanel('done');
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function showError(err) {
  $('#error-text').textContent =
    err instanceof ConfigError
      ? err.message
      : err.message || 'Algo deu errado ao gerar a imagem.';
  setPanel('error');
}

/* ══════════════════════════ baixar / compartilhar ══════════════════════════ */

function wireResultActions() {
  $('#btn-download').addEventListener('click', () => {
    if (!state.result) return;
    download(state.result.blob, state.result.filename);
    toast('Imagem salva no aparelho.');
  });

  $('#btn-share').addEventListener('click', async () => {
    if (!state.result) return;
    const outcome = await shareNative({
      blob: state.result.blob,
      filename: state.result.filename,
      text: shareText(state.result.specs),
      title: 'Prova de Punho',
    });
    if (outcome === 'unsupported') {
      download(state.result.blob, state.result.filename);
      toast('Seu navegador não abre o menu de compartilhamento — a imagem foi baixada.');
    }
  });

  $('#btn-whatsapp').addEventListener('click', async () => {
    if (!state.result) return;
    const outcome = await shareWhatsApp({
      blob: state.result.blob,
      filename: state.result.filename,
      text: shareText(state.result.specs),
    });
    if (outcome === 'fallback') {
      toast('Imagem baixada. Anexe-a na conversa que abrimos no WhatsApp.');
    }
  });
}

const shareText = (specs) =>
  CONFIG.SHARE_TEXT
    .replace('{watch}', specs.name)
    .replace('{ref}', specs.ref)
    .replace('{wrist}', br(specs.wristCm));

/* ══════════════════════════ toast ══════════════════════════ */

let toastTimer;
function toast(message, tone = 'ok') {
  const el = $('#toast');
  el.textContent = message;
  el.dataset.tone = tone;
  el.classList.add('is-on');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 4200);
}

/* ══════════════════════════ arranque ══════════════════════════ */

document.body.style.overflow = 'hidden';   // trava a rolagem atrás do modal inicial
init();

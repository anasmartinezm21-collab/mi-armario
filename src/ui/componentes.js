// Piezas visuales reutilizables. Todo el texto del usuario pasa por esc().

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CONTORNO = '#CDBFB4';

// Siluetas de prendas superiores según el tipo.
const FORMAS_SUPERIOR = {
  saco: 'M32 6L8 16l-4 52h14l2-30v40h60V38l2 30h14l-4-52L68 6c-4 6-10 9-18 9s-14-3-18-9z',
  blusa: 'M33 6L8 18l9 18 10-5v41h46V31l10 5 9-18L67 6c-4 7-10 10-17 10S37 13 33 6z',
  camiseta: 'M30 4L4 18l10 20 12-6v42h48V32l12 6 10-20L70 4c-4 8-12 12-20 12S34 12 30 4z',
  esqueleto: 'M34 4h8c1 8 4 12 8 12s7-4 8-12h8l2 18c-2 4-4 8-4 14v38H36V36c0-6-2-10-4-14z',
  body: 'M32 4L12 14l6 14 10-4v30l10 20h24l10-20V24l10 4 6-14L68 4c-4 7-10 10-18 10S36 11 32 4z',
  chaleco: 'M34 4l-14 8 2 20v42h56V32l2-20-14-8-16 30z',
};

export function formaSuperior(tipo) {
  return FORMAS_SUPERIOR[tipo] || FORMAS_SUPERIOR.blusa;
}

export function siluetaSuperior(prenda, tam = 40) {
  if (prenda?.foto) return `<img class="foto" src="${esc(prenda.foto)}" alt="" style="width:${tam}px;height:${tam}px">`;
  const color = esc(prenda?.color || '#E7DDD4');
  const forma = formaSuperior(prenda?.tipo);
  const detalle = prenda?.color2 ? `<rect x="36" y="46" width="28" height="6" rx="3" fill="${esc(prenda.color2)}"/>` : '';
  return `<svg class="silueta" width="${tam}" height="${tam * 0.8}" viewBox="0 0 100 80" aria-hidden="true"><path d="${forma}" fill="${color}" stroke="${CONTORNO}" stroke-width="1.5"/>${detalle}</svg>`;
}

export function siluetaInferior(prenda, tam = 40, esOtro = false) {
  if (prenda?.foto) return `<img class="foto" src="${esc(prenda.foto)}" alt="" style="width:${tam * 0.6}px;height:${tam}px">`;
  const color = esc(prenda?.color || (esOtro ? '#E9DDF0' : '#E7DDD4'));
  const falda = prenda?.tipo === 'falda' || (esOtro && !prenda);
  const forma = falda ? 'M16 6h28l12 70H4z' : 'M12 4h36l4 92H34l-4-60-4 60H8z';
  const alto = falda ? 80 : 100;
  return `<svg class="silueta" width="${tam * 0.6}" height="${tam}" viewBox="0 0 60 ${alto}" aria-hidden="true"><path d="${forma}" fill="${color}" stroke="${CONTORNO}" stroke-width="1.5"/>${esOtro && !prenda ? '<text x="30" y="50" text-anchor="middle" font-size="14" fill="#7A665D">?</text>' : ''}</svg>`;
}

export function miniOutfit(inferior, superior, esOtro, tam = 26) {
  return `<span class="mini">${siluetaSuperior(superior, tam)}${siluetaInferior(inferior, tam * 1.1, esOtro)}</span>`;
}

const ETIQUETAS = {
  planificado: ['Planificado', 'e-plan'],
  pendiente: ['Por confirmar', 'e-pend'],
  utilizado: ['Utilizado', 'e-ok'],
  cancelado: ['Cancelado', 'e-off'],
  aprobada: ['Aprobada', 'e-ok'],
  descartada: ['Descartada', 'e-off'],
  reservado: ['Reservado', 'e-res'],
};

export function etiqueta(estado, texto) {
  const [t, c] = ETIQUETAS[estado] || [estado, 'e-plan'];
  return `<span class="etq ${c}">${esc(texto || t)}</span>`;
}

export function vacio(titulo, texto, accion = '') {
  return `<div class="vacio"><p class="vacio-t">${esc(titulo)}</p><p>${esc(texto)}</p>${accion}</div>`;
}

export function barra(proporcion, intensa) {
  const p = Math.max(0, Math.min(1, proporcion));
  return `<div class="barra"><div style="width:${Math.round(p * 100)}%;background:${intensa ? 'var(--rosa-fuerte)' : 'var(--rosa-suave)'}"></div></div>`;
}

export function opcionesSelect(lista, seleccionado, { vacioTexto } = {}) {
  const v = vacioTexto ? `<option value="">${esc(vacioTexto)}</option>` : '';
  return v + lista.map((x) => `<option value="${esc(x.id)}" ${x.id === seleccionado ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('');
}

export const TIPOS_SUPERIOR = ['saco', 'blusa', 'camiseta', 'esqueleto', 'body', 'chaleco', 'otro'];
export const TIPOS_INFERIOR = ['pantalón', 'falda', 'short', 'otro'];

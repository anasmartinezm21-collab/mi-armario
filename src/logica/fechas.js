// Utilidades de fechas. Las fechas se manejan como texto 'AAAA-MM-DD' (sin hora ni zona).

const MS_DIA = 86400000;

export function aFecha(texto) {
  const [a, m, d] = texto.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

export function aTexto(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function sumarDias(texto, n) {
  return aTexto(aFecha(texto) + n * MS_DIA);
}

export function diferenciaDias(desde, hasta) {
  return Math.round((aFecha(hasta) - aFecha(desde)) / MS_DIA);
}

// 1 = lunes … 7 = domingo
export function diaSemana(texto) {
  const d = new Date(aFecha(texto)).getUTCDay();
  return d === 0 ? 7 : d;
}

export const NOMBRES_DIA = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const NOMBRES_DIA_CORTO = ['', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function fechaLarga(texto) {
  const [, m, d] = texto.split('-').map(Number);
  return `${NOMBRES_DIA[diaSemana(texto)]} ${d} de ${MESES[m - 1]}`;
}

export function fechaCorta(texto) {
  const [, m, d] = texto.split('-').map(Number);
  return `${d} ${MESES[m - 1].slice(0, 3)}`;
}

// Fecha de hoy en el dispositivo (hora local).
export function hoyLocal(ahora = new Date()) {
  const a = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, '0');
  const d = String(ahora.getDate()).padStart(2, '0');
  return `${a}-${m}-${d}`;
}

// Días hábiles (lunes a viernes) de un ciclo de dos semanas desde una fecha de inicio.
export function diasDelCiclo(inicio, semanas = 2) {
  const dias = [];
  let f = inicio;
  // Si el inicio no es lunes, se empieza igual en esa fecha y se cuentan 10 días hábiles.
  while (dias.length < semanas * 5) {
    if (diaSemana(f) <= 5) dias.push(f);
    f = sumarDias(f, 1);
  }
  return dias;
}

export function textoSemanas(dias) {
  if (dias === null || dias === undefined) return 'nunca este semestre';
  if (dias < 7) return dias === 0 ? 'hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
  const s = Math.floor(dias / 7);
  return s === 1 ? 'hace 1 semana' : `hace ${s} semanas`;
}

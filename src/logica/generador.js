// Generador "Generar mis outfits". Algoritmo determinista, sin IA:
// nunca inventa una combinación ni repite una combinación usada en el semestre.
import { diaSemana, diferenciaDias, NOMBRES_DIA } from './fechas.js';
import { clave, combinacionesOcupadas, historialDia, estadoRonda, ultimoUsoSuperiores } from './controles.js';

// Asignación óptima (método húngaro). costo: n filas × m columnas, n <= m. Devuelve columna por fila.
export function asignar(costo) {
  const n = costo.length;
  if (n === 0) return [];
  const m = costo[0].length;
  const INF = 1e15;
  const u = new Array(n + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const camino = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(INF);
    const usado = new Array(m + 1).fill(false);
    do {
      usado[j0] = true;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (usado[j]) continue;
        const cur = costo[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          camino[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (usado[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = camino[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const res = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}

const NUNCA = 100000;

/**
 * @param {object} p
 * @param {string[]} p.dias          fechas reales de asistencia del ciclo
 * @param {object[]} p.opciones      las 10 opciones de pantalón
 * @param {object[]} p.prendas
 * @param {object[]} p.combinaciones
 * @param {object[]} p.outfits       todos los outfits guardados
 * @param {string}   p.semestreId
 * @param {string}   [p.cicloId]     si se regenera un ciclo, sus outfits no utilizados se ignoran
 * @param {object}   p.config        { excluidos: [], usarOtro: boolean, permitirRepetir: boolean }
 * @param {object[]} p.reservas      [{ fecha, opcionId, inferiorId, superiorId, motivo }]
 * @param {object}   p.ronda         ronda abierta de prendas superiores
 * @param {string}   p.hoy
 */
export function generarCiclo(p) {
  const { dias, opciones, prendas, combinaciones, outfits, semestreId, cicloId = null, reservas = [], ronda, hoy } = p;
  const config = { excluidos: [], usarOtro: true, permitirRepetir: false, ...(p.config || {}) };
  const avisos = [];
  const porId = new Map(prendas.map((x) => [x.id, x]));
  const opPorId = new Map(opciones.map((x) => [x.id, x]));
  const ocupadas = combinacionesOcupadas(outfits, semestreId, { ignorarCicloId: cicloId });
  const enCiclo = new Set(); // combinaciones elegidas en esta propuesta
  const superioresEnCiclo = new Set();
  const resultado = new Map(dias.map((f) => [f, null]));

  // 1. Reservas primero.
  const opcionesReservadas = new Set();
  for (const r of reservas) {
    if (!resultado.has(r.fecha)) {
      avisos.push(`La reserva del ${r.fecha} no cae en un día de asistencia del ciclo y no se colocó.`);
      continue;
    }
    if (r.inferiorId && r.superiorId) {
      const k = clave(r.inferiorId, r.superiorId);
      if (ocupadas.has(k) || enCiclo.has(k)) {
        avisos.push(`La reserva del ${r.fecha} usa una combinación ya utilizada o planificada este semestre. Elige otra.`);
        continue;
      }
      enCiclo.add(k);
    }
    if (r.superiorId) superioresEnCiclo.add(r.superiorId);
    opcionesReservadas.add(r.opcionId);
    resultado.set(r.fecha, {
      fecha: r.fecha,
      opcionId: r.opcionId,
      inferiorId: r.inferiorId || null,
      superiorId: r.superiorId || null,
      reservado: true,
      motivo: r.motivo || 'Reservado',
    });
  }

  // 2. Pantalones disponibles para el ciclo.
  const libres = dias.filter((f) => resultado.get(f) === null);
  let pool = opciones
    .filter((op) => op.activa && !config.excluidos.includes(op.id))
    .filter((op) => (op.esOtro ? config.usarOtro : true))
    .filter((op) => config.permitirRepetir || !opcionesReservadas.has(op.id));

  // Puntaje por pantalón y día: días sin usarse ese día de la semana, dentro del semestre.
  const hist = new Map();
  for (const d of [1, 2, 3, 4, 5]) {
    const h = historialDia(outfits, semestreId, opciones, d, hoy);
    hist.set(d, new Map(h.filas.map((f) => [f.opcion.id, f])));
  }
  const puntaje = (op, fecha) => {
    const f = hist.get(diaSemana(fecha))?.get(op.id);
    if (!f || !f.ultimaFecha) return NUNCA;
    return Math.max(0, diferenciaDias(f.ultimaFecha, fecha));
  };
  const reciente = (op) => Math.max(...libres.map((f) => puntaje(op, f)), 0);

  // Si sobran pantalones, quedan fuera primero "otro" y luego los usados más recientemente.
  if (pool.length > libres.length) {
    pool.sort((a, b) => {
      if (a.esOtro !== b.esOtro) return a.esOtro ? 1 : -1;
      return reciente(b) - reciente(a) || a.orden - b.orden;
    });
    const fuera = pool.slice(libres.length);
    pool = pool.slice(0, libres.length);
    avisos.push(`Hay ${libres.length} días libres, así que quedan fuera de este ciclo: ${fuera.map((o) => o.nombre).join(', ')}.`);
  }

  // Si faltan pantalones y se permite repetir, se añaden repeticiones de los mejor puntuados.
  let filas = [...pool];
  if (filas.length < libres.length && config.permitirRepetir && pool.length) {
    const extra = [...pool].sort((a, b) => reciente(b) - reciente(a));
    let i = 0;
    while (filas.length < libres.length) filas.push(extra[i++ % extra.length]);
    avisos.push('Algunos pantalones se repiten en el ciclo porque lo autorizaste.');
  }

  // 3. Reparto óptimo de pantalones entre días.
  const costo = filas.map((op) => libres.map((f) => -Math.min(puntaje(op, f), NUNCA)));
  const asignacion = asignar(costo);
  const diaDe = new Map();
  filas.forEach((op, i) => {
    const fecha = libres[asignacion[i]];
    diaDe.set(fecha, op);
  });

  // 4. Prendas superiores.
  const estadoR = estadoRonda(outfits, ronda, prendas);
  const pendientesRonda = new Set(estadoR.pendientes.map((x) => x.id));
  const ultimo = ultimoUsoSuperiores(outfits);
  const candidatos = (inferiorId) =>
    combinaciones
      .filter((c) => c.inferiorId === inferiorId && c.estado === 'aprobada')
      .filter((c) => porId.get(c.superiorId)?.activa)
      .filter((c) => !ocupadas.has(clave(c.inferiorId, c.superiorId)));
  const valor = (supId, fecha) => {
    const u = ultimo.get(supId);
    const dias = u ? Math.min(diferenciaDias(u, fecha), 365) : 400;
    return (pendientesRonda.has(supId) ? 1000 : 0) + dias;
  };

  // Días con pantalón asignado, del más restringido al menos restringido.
  const pendientesDia = libres
    .filter((f) => diaDe.has(f))
    .map((f) => {
      const op = diaDe.get(f);
      const variantes = op.esOtro
        ? prendas.filter((x) => x.varianteOtro && x.activa).map((x) => x.id)
        : [op.prendaId];
      return { fecha: f, op, variantes };
    })
    .sort((a, b) => {
      const na = a.variantes.reduce((s, v) => s + candidatos(v).length, 0);
      const nb = b.variantes.reduce((s, v) => s + candidatos(v).length, 0);
      return na - nb || (a.fecha < b.fecha ? -1 : 1);
    });

  for (const { fecha, op, variantes } of pendientesDia) {
    const h = hist.get(diaSemana(fecha))?.get(op.id);
    const porQue = h && h.ultimaFecha
      ? `${op.nombre}: ${Math.floor(diferenciaDias(h.ultimaFecha, fecha) / 7)} semanas sin usarse un ${NOMBRES_DIA[diaSemana(fecha)]}.`
      : `${op.nombre}: no se ha usado un ${NOMBRES_DIA[diaSemana(fecha)]} este semestre.`;

    let opciones_ = [];
    for (const v of variantes) for (const c of candidatos(v)) opciones_.push(c);
    opciones_ = opciones_.filter((c) => !enCiclo.has(clave(c.inferiorId, c.superiorId)));
    const sinRepetirPrenda = opciones_.filter((c) => !superioresEnCiclo.has(c.superiorId));
    const lista = sinRepetirPrenda.length ? sinRepetirPrenda : opciones_;
    lista.sort((a, b) => valor(b.superiorId, fecha) - valor(a.superiorId, fecha) || (porId.get(a.superiorId).nombre < porId.get(b.superiorId).nombre ? -1 : 1));
    const elegida = lista[0];

    if (elegida) {
      enCiclo.add(clave(elegida.inferiorId, elegida.superiorId));
      superioresEnCiclo.add(elegida.superiorId);
      const extra = [];
      if (pendientesRonda.has(elegida.superiorId)) extra.push(`${porId.get(elegida.superiorId).nombre} está pendiente en la ronda de superiores.`);
      if (!sinRepetirPrenda.length) extra.push('Esta prenda superior ya aparece otro día del ciclo: no había otra opción aprobada.');
      resultado.set(fecha, {
        fecha,
        opcionId: op.id,
        inferiorId: elegida.inferiorId,
        superiorId: elegida.superiorId,
        reservado: false,
        motivo: [porQue, ...extra].join(' '),
      });
    } else {
      const problema = op.esOtro && !variantes.length
        ? 'Para "otro" no hay variantes registradas, así que no hay combinaciones controladas. Elige tú la prenda al vestirte o registra una variante.'
        : `No quedan combinaciones aprobadas y sin usar para ${op.nombre} este semestre.`;
      resultado.set(fecha, {
        fecha,
        opcionId: op.id,
        inferiorId: op.esOtro ? null : op.prendaId,
        superiorId: null,
        reservado: false,
        motivo: porQue,
        problema,
        soluciones: op.esOtro && !variantes.length
          ? ['Elegir la prenda superior a mano', 'Registrar la falda o pantalón como variante de "otro"']
          : ['Revisar las combinaciones pendientes de este pantalón', 'Aprobar una combinación nueva', 'Usar "otro" ese día', 'Elegir el outfit a mano'],
      });
    }
  }

  // Días sin pantalón disponible.
  for (const f of libres) {
    if (resultado.get(f) === null) {
      resultado.set(f, {
        fecha: f,
        opcionId: null,
        inferiorId: null,
        superiorId: null,
        reservado: false,
        motivo: '',
        problema: 'No quedan pantalones sin repetir para este día.',
        soluciones: ['Incluir "otro" en el ciclo', 'Quitar una exclusión', 'Permitir repetir un pantalón', 'Elegir el outfit a mano'],
      });
    }
  }

  const propuesta = dias.map((f) => resultado.get(f));
  return { dias: propuesta, avisos, completos: propuesta.filter((d) => d.superiorId).length };
}

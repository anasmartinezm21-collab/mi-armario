// Generador "Generar mis outfits". Algoritmo determinista, sin IA:
// nunca inventa una combinación ni repite una combinación usada en el semestre.
import { diaSemana, diferenciaDias, NOMBRES_DIA } from './fechas.js';
import { clave, combinacionesOcupadas, historialDia, estadoRonda, ultimoUsoSuperiores } from './controles.js';
import {
  BLANCO, VERDE, REGLAS, TODAS, gruposDelDia, mascaras, reglasSeguidas, rompeSemana, semanaDe, revisarSecuencia, outfitAnterior,
} from './reglas.js';

const NULO = 1e10; // costo de dejar un día sin pantalón
const PENAL_OTRO = 1e7; // si sobran pantalones, "otro" queda fuera primero
const PENAL_REPETIR = 1e6; // cada repetición autorizada de un pantalón
const MAX_FILAS = 16;

/**
 * Reparte pantalones entre los días respetando las reglas de distribución.
 * Búsqueda exacta con memoria: entre los repartos válidos elige el de menor costo
 * (menos días vacíos y, después, más tiempo sin usarse cada pantalón ese día).
 * @param {object} q
 * @param {string[]} q.fechas      todos los días de asistencia en orden
 * @param {Map<string, number>} q.fijos   fecha → grupos de los días reservados
 * @param {{grupos:number, id:string}[]} q.filas  pantalones disponibles (pueden repetirse si se autorizó)
 * @param {(fila:number, fecha:string) => number} q.costo
 * @param {number} q.gruposAnterior  grupos del último día del ciclo anterior consecutivo
 * @param {number[]} q.reglas
 * @param {boolean} [q.repetir]  permite volver a usar un pantalón, con costo extra
 */
export function repartir({ fechas, fijos, filas, costo, gruposAnterior = 0, reglas = TODAS, repetir = false }) {
  const n = fechas.length;
  const m = filas.length;
  const { seguidos } = mascaras(reglas);
  const nuevaSemana = fechas.map((f, i) => i === 0 || semanaDe(f) !== semanaDe(fechas[i - 1]));
  const fijoSemana = new Map();
  for (const f of fechas) if (fijos.has(f)) fijoSemana.set(semanaDe(f), (fijoSemana.get(semanaDe(f)) || 0) | fijos.get(f));
  const c = filas.map((_, j) => fechas.map((f) => (fijos.has(f) ? 0 : costo(j, f))));
  const memo = new Map();

  const rec = (i, mask, prev, sem) => {
    if (i === n) return 0;
    if (nuevaSemana[i] && i > 0) sem = 0;
    const k = ((i * 2 ** m + mask) * 16 + prev) * 16 + sem;
    if (memo.has(k)) return memo.get(k).v;
    const f = fechas[i];
    let mejor;
    if (fijos.has(f)) {
      const g = fijos.get(f);
      mejor = { v: rec(i + 1, mask, g, sem | (g & (BLANCO | VERDE))), j: 'fijo' };
    } else {
      mejor = { v: NULO + rec(i + 1, mask, 0, sem), j: -1 };
      const siguiente = i + 1 < n && fijos.has(fechas[i + 1]) ? fijos.get(fechas[i + 1]) : 0;
      const enSemana = sem | (fijoSemana.get(semanaDe(f)) || 0);
      for (let j = 0; j < m; j++) {
        const yaUsado = Boolean(mask & (1 << j));
        if (yaUsado && !repetir) continue;
        const g = filas[j].grupos;
        if (g & prev & seguidos || g & siguiente & seguidos) continue;
        if (rompeSemana(g, enSemana, reglas)) continue;
        const v = c[j][i] + (yaUsado ? PENAL_REPETIR : 0) + rec(i + 1, mask | (1 << j), g, sem | (g & (BLANCO | VERDE)));
        if (v < mejor.v) mejor = { v, j };
      }
    }
    memo.set(k, mejor);
    return mejor.v;
  };

  const total = rec(0, 0, gruposAnterior, 0);
  // Reconstrucción.
  const eleccion = new Map();
  let mask = 0;
  let prev = gruposAnterior;
  let sem = 0;
  for (let i = 0; i < n; i++) {
    if (nuevaSemana[i] && i > 0) sem = 0;
    const { j } = memo.get(((i * 2 ** m + mask) * 16 + prev) * 16 + sem);
    const f = fechas[i];
    if (j === 'fijo') {
      prev = fijos.get(f);
    } else if (j === -1) {
      eleccion.set(f, -1);
      prev = 0;
    } else {
      eleccion.set(f, j);
      mask |= 1 << j;
      prev = filas[j].grupos;
    }
    sem |= prev & (BLANCO | VERDE);
  }
  const nulos = [...eleccion.values()].filter((j) => j === -1).length;
  return { eleccion, nulos, total };
}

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
  const poolCompleto = opciones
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

  // Grupos (jean, negro, blanco, verde) de cada día ya decidido.
  const gruposDe = (opcionId, inferiorId) => gruposDelDia(opPorId.get(opcionId), inferiorId ? porId.get(inferiorId) : null);
  const nombreDe = (opcionId, inferiorId) => {
    const op = opPorId.get(opcionId);
    return op?.esOtro && inferiorId && porId.get(inferiorId) ? porId.get(inferiorId).nombre : op?.nombre || '';
  };
  const orden = [...dias].sort();
  const fijos = new Map();
  for (const f of dias) {
    const r = resultado.get(f);
    if (r) fijos.set(f, gruposDe(r.opcionId, r.inferiorId));
  }
  // Último día del ciclo anterior, si este ciclo empieza justo después.
  const ant = outfitAnterior({ inicio: p.inicio || orden[0], ciclos: p.ciclos || [], outfits, semestreId, cicloId });
  const anterior = ant ? { fecha: ant.fecha, grupos: gruposDe(ant.opcionId, ant.inferiorId), nombre: nombreDe(ant.opcionId, ant.inferiorId) } : null;

  // Si sobran pantalones, quedan fuera primero "otro" y luego los usados más recientemente.
  let pool = poolCompleto;
  if (pool.length > libres.length) {
    pool = [...pool].sort((a, b) => {
      if (a.esOtro !== b.esOtro) return a.esOtro ? 1 : -1;
      return reciente(b) - reciente(a) || a.orden - b.orden;
    }).slice(0, libres.length);
  }

  // Si faltan pantalones y se permite repetir, un pantalón ya usado se puede volver a elegir
  // con un costo extra: se repite lo mínimo y el reparto decide cuál repetir.
  const buscar = (lista, reglas, penalizarOtro) => {
    const filas = lista.slice(0, MAX_FILAS);
    const repetir = config.permitirRepetir && filas.length > 0 && filas.length < libres.length;
    const r = repartir({
      fechas: orden,
      fijos,
      filas: filas.map((op) => ({ id: op.id, grupos: gruposDe(op.id, op.prendaId) })),
      costo: (j, f) => -Math.min(puntaje(filas[j], f), NUNCA) + (penalizarOtro && filas[j].esOtro ? PENAL_OTRO : 0),
      gruposAnterior: anterior ? anterior.grupos : 0,
      reglas,
      repetir,
    });
    return { ...r, filas, lista, forzados: repetir ? 0 : Math.max(0, libres.length - filas.length) };
  };

  // 3. Reparto de pantalones entre días, respetando las reglas de distribución.
  let rep = buscar(pool, TODAS, false);
  if (rep.nulos > rep.forzados && pool !== poolCompleto) {
    // Con el recorte habitual no alcanza: se prueba con todos los pantalones disponibles.
    const otra = buscar(poolCompleto, TODAS, true);
    if (otra.nulos < rep.nulos) rep = otra;
  }
  const diaDe = new Map();
  for (const [f, j] of rep.eleccion) if (j >= 0) diaDe.set(f, rep.filas[j]);
  const usadosIds = new Set([...diaDe.values()].map((o) => o.id));

  if (poolCompleto.length > libres.length) {
    const fuera = poolCompleto.filter((o) => !usadosIds.has(o.id));
    if (fuera.length) avisos.push(`Hay ${libres.length} días libres, así que quedan fuera de este ciclo: ${fuera.map((o) => o.nombre).join(', ')}.`);
  }
  if (diaDe.size > usadosIds.size) avisos.push('Algunos pantalones se repiten en el ciclo porque lo autorizaste.');

  // Si las reglas dejan días vacíos, se averigua cuál regla lo impide.
  const bloqueadosPorRegla = rep.nulos > rep.forzados;
  if (bloqueadosPorRegla) {
    const culpables = TODAS.filter((r) => buscar(rep.lista, TODAS.filter((x) => x !== r), false).nulos < rep.nulos);
    const texto = culpables.length
      ? culpables.map((r) => REGLAS[r]).join('; ')
      : `la combinación de varias reglas (${TODAS.map((r) => REGLAS[r].split(':')[0]).join(', ')})`;
    avisos.push(`No hay una distribución que cumpla todas las reglas obligatorias. Lo impide: ${texto}. Los días que no se pueden cubrir sin romperla quedan sin pantalón para que decidas tú.`);
  }

  // Grupos finales por día (los de "otro" se completan al elegir su variante).
  const gruposFinal = new Map(fijos);
  for (const [f, op] of diaDe) gruposFinal.set(f, gruposDe(op.id, op.prendaId));
  const vecinos = (fecha) => {
    const i = orden.indexOf(fecha);
    const prev = i > 0 ? gruposFinal.get(orden[i - 1]) || 0 : anterior ? anterior.grupos : 0;
    const sig = i + 1 < orden.length ? gruposFinal.get(orden[i + 1]) || 0 : 0;
    let semana = 0;
    for (const f of orden) if (f !== fecha && semanaDe(f) === semanaDe(fecha)) semana |= gruposFinal.get(f) || 0;
    return { prev, sig, semana };
  };
  const reglasRotas = (g, fecha) => {
    const v = vecinos(fecha);
    const rotas = new Set([...reglasSeguidas(g, v.prev), ...reglasSeguidas(g, v.sig)]);
    if (rompeSemana(g, v.semana)) rotas.add(5);
    return [...rotas].sort();
  };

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
    // Variantes de "otro" (falda, pantalón distinto): también cumplen las reglas según su nombre.
    const rotasOtro = new Set();
    if (op.esOtro) {
      opciones_ = opciones_.filter((c) => {
        const rotas = reglasRotas(gruposDe(op.id, c.inferiorId), fecha);
        rotas.forEach((r) => rotasOtro.add(r));
        return !rotas.length;
      });
    }
    const sinRepetirPrenda = opciones_.filter((c) => !superioresEnCiclo.has(c.superiorId));
    const lista = sinRepetirPrenda.length ? sinRepetirPrenda : opciones_;
    lista.sort((a, b) => valor(b.superiorId, fecha) - valor(a.superiorId, fecha) || (porId.get(a.superiorId).nombre < porId.get(b.superiorId).nombre ? -1 : 1));
    const elegida = lista[0];

    if (elegida) {
      if (op.esOtro) gruposFinal.set(fecha, gruposDe(op.id, elegida.inferiorId));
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
        : op.esOtro && rotasOtro.size
          ? `Las variantes de "otro" con combinaciones disponibles romperían una regla este día (${[...rotasOtro].map((r) => REGLAS[r]).join('; ')}). Puedes usar "otro" sin especificar o elegir a mano.`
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
      if (bloqueadosPorRegla) {
        const vistos = new Set();
        const motivos = [];
        for (const op of rep.filas) {
          if (usadosIds.has(op.id) || vistos.has(op.id)) continue;
          vistos.add(op.id);
          const rotas = reglasRotas(gruposDe(op.id, op.prendaId), f);
          motivos.push(rotas.length ? `${op.nombre} rompería la ${rotas.map((r) => REGLAS[r].split(':')[0].toLowerCase()).join(' y la ')}` : `${op.nombre} haría imposible cubrir otro día`);
        }
        const d = resultado.get(f);
        d.problema = motivos.length
          ? `Ningún pantalón libre cumple las reglas este día: ${motivos.join('; ')}.`
          : 'Ningún pantalón libre cumple las reglas este día.';
        d.soluciones = ['Incluir "otro" en el ciclo', 'Quitar una exclusión', 'Mover o quitar una reserva', 'Elegir el pantalón a mano (verás qué regla rompes)'];
      }
    }
  }

  const propuesta = dias.map((f) => resultado.get(f));

  // Revisión final: el generador nunca rompe una regla por su cuenta, pero una reserva o el ciclo
  // anterior sí pueden hacerlo. Se informa en lugar de ignorarlo.
  const infracciones = revisarSecuencia(
    propuesta.map((d) => ({ fecha: d.fecha, grupos: d.opcionId ? gruposDe(d.opcionId, d.inferiorId) : 0, nombre: nombreDe(d.opcionId, d.inferiorId) })),
    anterior
  );
  for (const inf of infracciones) {
    avisos.push(`Tus reservas o el ciclo anterior no permiten cumplir esta regla. ${inf.texto}`);
    for (const d of propuesta) if (inf.fechas.includes(d.fecha)) (d.advertencias ||= []).push(inf.texto);
  }

  return { dias: propuesta, avisos, completos: propuesta.filter((d) => d.superiorId).length, anterior };
}

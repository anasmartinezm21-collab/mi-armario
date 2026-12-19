// Los cuatro controles de uso. Todos se calculan a partir de los outfits guardados:
// nada se guarda por separado, así no hay listas que actualizar a mano.
import { diaSemana, diferenciaDias } from './fechas.js';

export const clave = (inferiorId, superiorId) => `${inferiorId}|${superiorId}`;

const activo = (o) => o.estado !== 'cancelado';
const utilizado = (o) => o.estado === 'utilizado';

export function usadosDelSemestre(outfits, semestreId) {
  return outfits.filter((o) => o.semestreId === semestreId && utilizado(o));
}

// Control 3: combinaciones utilizadas en el semestre (regla estricta).
export function combinacionesUsadas(outfits, semestreId) {
  const s = new Set();
  for (const o of usadosDelSemestre(outfits, semestreId)) {
    if (o.inferiorId && o.superiorId) s.add(clave(o.inferiorId, o.superiorId));
  }
  return s;
}

// Combinaciones que no se pueden volver a proponer: usadas, o ya planificadas en otro día del semestre.
export function combinacionesOcupadas(outfits, semestreId, { ignorarCicloId = null } = {}) {
  const s = new Set();
  for (const o of outfits) {
    if (o.semestreId !== semestreId || !activo(o)) continue;
    if (ignorarCicloId && o.cicloId === ignorarCicloId && !utilizado(o)) continue;
    if (o.inferiorId && o.superiorId) s.add(clave(o.inferiorId, o.superiorId));
  }
  return s;
}

// Comprueba si un outfit se puede marcar como utilizado sin romper la regla fundamental.
export function validarUso(outfit, outfits) {
  if (!outfit.inferiorId || !outfit.superiorId) return { ok: true };
  const repetido = outfits.find(
    (o) =>
      o.id !== outfit.id &&
      o.semestreId === outfit.semestreId &&
      utilizado(o) &&
      o.inferiorId === outfit.inferiorId &&
      o.superiorId === outfit.superiorId
  );
  if (repetido) {
    return { ok: false, motivo: 'Esta combinación ya se utilizó este semestre', fecha: repetido.fecha };
  }
  return { ok: true };
}

// Control 1: rotación del ciclo.
export function rotacionCiclo(outfits, cicloId, opciones) {
  const delCiclo = outfits.filter((o) => o.cicloId === cicloId && activo(o));
  return opciones
    .filter((op) => op.activa)
    .map((op) => {
      const suyos = delCiclo.filter((o) => o.opcionId === op.id);
      return {
        opcion: op,
        utilizado: suyos.some(utilizado),
        planificado: suyos.some((o) => !utilizado(o)),
        veces: suyos.length,
      };
    });
}

// Control 2: historial por día de la semana, solo dentro del semestre.
export function historialDia(outfits, semestreId, opciones, dia, hoy) {
  const activas = opciones.filter((op) => op.activa);
  const usos = usadosDelSemestre(outfits, semestreId)
    .filter((o) => diaSemana(o.fecha) === dia)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));

  // Ronda del día: como las listas originales, se marca cada pantalón usado ese día
  // y cuando están todos se empieza otra ronda.
  let enRonda = new Set();
  let rondas = 0;
  for (const u of usos) {
    enRonda.add(u.opcionId);
    if (activas.every((op) => enRonda.has(op.id))) {
      enRonda = new Set();
      rondas += 1;
    }
  }

  const filas = activas.map((op) => {
    const suyos = usos.filter((u) => u.opcionId === op.id);
    const ultima = suyos.length ? suyos[suyos.length - 1].fecha : null;
    return {
      opcion: op,
      ultimaFecha: ultima,
      diasSinUso: ultima ? diferenciaDias(ultima, hoy) : null,
      veces: suyos.length,
      usadoEnRonda: enRonda.has(op.id),
    };
  });
  // Primero los que nunca se usaron ese día; luego los que llevan más tiempo.
  filas.sort((a, b) => {
    if (a.ultimaFecha === b.ultimaFecha) return a.opcion.orden - b.opcion.orden;
    if (!a.ultimaFecha) return -1;
    if (!b.ultimaFecha) return 1;
    return a.ultimaFecha < b.ultimaFecha ? -1 : 1;
  });
  return { filas, rondasCompletas: rondas, pendientesRonda: filas.filter((f) => !f.usadoEnRonda).length };
}

// Control 4: ronda de prendas superiores (prioridad, independiente de los semestres).
export function estadoRonda(outfits, ronda, prendas) {
  const activas = prendas.filter((p) => p.parte === 'superior' && p.activa);
  const usadas = new Set();
  if (ronda) {
    for (const o of outfits) {
      if (utilizado(o) && o.superiorId && o.usadoEn >= ronda.inicio) usadas.add(o.superiorId);
    }
  }
  const pendientes = activas.filter((p) => !usadas.has(p.id));
  return {
    usadas: activas.filter((p) => usadas.has(p.id)),
    pendientes,
    completa: activas.length > 0 && pendientes.length === 0,
  };
}

// Última vez que se usó cada prenda superior (cualquier semestre), para priorizar.
export function ultimoUsoSuperiores(outfits) {
  const m = new Map();
  for (const o of outfits) {
    if (!utilizado(o) || !o.superiorId) continue;
    const prev = m.get(o.superiorId);
    if (!prev || o.fecha > prev) m.set(o.superiorId, o.fecha);
  }
  return m;
}

// Resumen del catálogo de un pantalón (o de una variante de "otro") en el semestre.
export function resumenCombinaciones(inferiorId, combinaciones, outfits, semestreId, prendas) {
  const activa = new Map(prendas.map((p) => [p.id, p.activa]));
  const suyas = combinaciones.filter((c) => c.inferiorId === inferiorId && activa.get(c.superiorId) !== false);
  const usadas = combinacionesUsadas(outfits, semestreId);
  const aprobadas = suyas.filter((c) => c.estado === 'aprobada');
  const usadasLista = aprobadas.filter((c) => usadas.has(clave(c.inferiorId, c.superiorId)));
  // Una combinación usada que no estaba aprobada también cuenta como usada.
  const usadasFuera = suyas.filter((c) => c.estado !== 'aprobada' && usadas.has(clave(c.inferiorId, c.superiorId)));
  return {
    aprobadas,
    usadas: [...usadasLista, ...usadasFuera],
    disponibles: aprobadas.filter((c) => !usadas.has(clave(c.inferiorId, c.superiorId))),
    pendientes: suyas.filter((c) => c.estado === 'pendiente'),
    descartadas: suyas.filter((c) => c.estado === 'descartada'),
  };
}

// Outfits planificados cuya fecha ya pasó: se muestran como pendientes de confirmar.
export function outfitsPorConfirmar(outfits, hoy) {
  return outfits.filter((o) => (o.estado === 'planificado' || o.estado === 'pendiente') && o.fecha < hoy);
}

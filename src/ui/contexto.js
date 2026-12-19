// Datos derivados que usan todas las pantallas.
import { historialDia, rotacionCiclo, estadoRonda, resumenCombinaciones, combinacionesUsadas, clave } from '../logica/controles.js';

export function crearContexto(datos, hoy, ui) {
  const prenda = new Map(datos.prendas.map((p) => [p.id, p]));
  const opcion = new Map(datos.opciones.map((o) => [o.id, o]));
  const opciones = [...datos.opciones].sort((a, b) => a.orden - b.orden);
  const semestre = datos.semestres.find((s) => s.activo) || null;
  const ronda = datos.rondas.find((r) => !r.fin) || null;
  const superiores = datos.prendas.filter((p) => p.parte === 'superior').sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const variantesOtro = datos.prendas.filter((p) => p.varianteOtro).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const outfitsSem = semestre ? datos.outfits.filter((o) => o.semestreId === semestre.id) : [];
  const usadasSem = semestre ? combinacionesUsadas(datos.outfits, semestre.id) : new Set();
  const ciclos = semestre ? datos.ciclos.filter((c) => c.semestreId === semestre.id).sort((a, b) => (a.inicio < b.inicio ? 1 : -1)) : [];
  const cicloActual = ciclos.find((c) => {
    const dias = outfitsSem.filter((o) => o.cicloId === c.id);
    return dias.some((o) => o.fecha >= hoy) || dias.some((o) => o.estado === 'planificado' || o.estado === 'pendiente');
  }) || ciclos[0] || null;

  const ctx = {
    datos, hoy, ui, prenda, opcion, opciones, semestre, ronda, superiores, variantesOtro, outfitsSem, usadasSem, ciclos, cicloActual,
    nombreSup: (id) => prenda.get(id)?.nombre || '—',
    inferiorDe: (o) => (o.inferiorId ? prenda.get(o.inferiorId) : null),
    esOtro: (o) => Boolean(opcion.get(o.opcionId)?.esOtro),
    nombrePantalon: (o) => {
      const op = opcion.get(o.opcionId);
      if (!op) return '—';
      if (op.esOtro && o.inferiorId) return `otro · ${prenda.get(o.inferiorId)?.nombre || ''}`;
      return op.nombre;
    },
    combinacionUsada: (inf, sup) => usadasSem.has(clave(inf, sup)),
    ronda_: () => estadoRonda(datos.outfits, ronda, datos.prendas),
    historialDia: (d) => (semestre ? historialDia(datos.outfits, semestre.id, datos.opciones, d, hoy) : { filas: [], rondasCompletas: 0, pendientesRonda: 0 }),
    rotacion: () => (cicloActual ? rotacionCiclo(datos.outfits, cicloActual.id, opciones) : []),
    resumen: (inferiorId) => resumenCombinaciones(inferiorId, datos.combinaciones, datos.outfits, semestre?.id, datos.prendas),
  };
  return ctx;
}

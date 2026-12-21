import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasDelCiclo, diaSemana, sumarDias } from '../src/logica/fechas.js';
import {
  combinacionesUsadas, validarUso, rotacionCiclo, historialDia, estadoRonda, resumenCombinaciones, clave,
} from '../src/logica/controles.js';
import { generarCiclo, asignar } from '../src/logica/generador.js';

const PANTALONES = ['jean mami', 'café', 'otro', 'blanco', 'negro ancho', 'jean ancho', 'jean flare', 'negro flare', 'negro campana', 'verde cargo'];

function armario({ superiores = 20, aprobarTodo = true } = {}) {
  const prendas = [];
  const opciones = [];
  PANTALONES.forEach((n, i) => {
    if (n === 'otro') {
      opciones.push({ id: 'op-otro', nombre: n, orden: i + 1, esOtro: true, prendaId: null, activa: true });
    } else {
      const id = `inf-${i}`;
      prendas.push({ id, nombre: n, parte: 'inferior', activa: true, varianteOtro: false });
      opciones.push({ id: `op-${i}`, nombre: n, orden: i + 1, esOtro: false, prendaId: id, activa: true });
    }
  });
  for (let s = 0; s < superiores; s++) prendas.push({ id: `sup-${s}`, nombre: `prenda ${String(s).padStart(2, '0')}`, parte: 'superior', activa: true });
  const combinaciones = [];
  if (aprobarTodo) {
    for (const op of opciones.filter((o) => !o.esOtro)) {
      for (let s = 0; s < superiores; s++) combinaciones.push({ id: `c-${op.id}-${s}`, inferiorId: op.prendaId, superiorId: `sup-${s}`, estado: 'aprobada' });
    }
  }
  return { prendas, opciones, combinaciones };
}

const SEM = 'sem-1';
const RONDA = { id: 'r1', inicio: '2027-01-01T00:00:00.000Z', fin: null };

function usar(outfits, propuesta, cicloId) {
  for (const d of propuesta.dias) {
    if (!d.opcionId) continue;
    outfits.push({ id: `o-${outfits.length}`, semestreId: SEM, cicloId, fecha: d.fecha, opcionId: d.opcionId, inferiorId: d.inferiorId, superiorId: d.superiorId, estado: 'utilizado', usadoEn: `${d.fecha}T12:00:00.000Z` });
  }
}

test('el ciclo tiene 10 días hábiles', () => {
  const dias = diasDelCiclo('2027-01-11');
  assert.equal(dias.length, 10);
  assert.ok(dias.every((d) => diaSemana(d) <= 5));
  assert.equal(dias[5], '2027-01-18');
});

test('método húngaro encuentra la asignación óptima', () => {
  const r = asignar([[4, 1, 3], [2, 0, 5], [3, 2, 2]]);
  const total = r.reduce((s, j, i) => s + [[4, 1, 3], [2, 0, 5], [3, 2, 2]][i][j], 0);
  assert.equal(total, 5);
});

test('generador: 10 días, 10 pantalones sin repetir, solo combinaciones aprobadas', () => {
  const a = armario();
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits: [], semestreId: SEM, config: { usarOtro: true }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  const ops = r.dias.map((d) => d.opcionId);
  assert.equal(new Set(ops).size, 10);
  const aprobadas = new Set(a.combinaciones.map((c) => clave(c.inferiorId, c.superiorId)));
  for (const d of r.dias) {
    if (d.superiorId) assert.ok(aprobadas.has(clave(d.inferiorId, d.superiorId)), 'combinación inventada');
  }
  // "otro" sin variantes no recibe prenda: se informa en lugar de inventar.
  const otro = r.dias.find((d) => d.opcionId === 'op-otro');
  assert.equal(otro.superiorId, null);
  assert.match(otro.problema, /otro/);
  // No repite prenda superior en el ciclo si hay alternativas.
  const sups = r.dias.filter((d) => d.superiorId).map((d) => d.superiorId);
  assert.equal(new Set(sups).size, sups.length);
});

test('generador: nunca repite una combinación usada en el semestre', () => {
  const a = armario({ superiores: 3 });
  const outfits = [];
  let inicio = '2027-01-11';
  for (let ciclo = 0; ciclo < 4; ciclo++) {
    const r = generarCiclo({ ...a, dias: diasDelCiclo(inicio), outfits, semestreId: SEM, cicloId: `c${ciclo}`, config: { usarOtro: false }, reservas: [], ronda: RONDA, hoy: inicio });
    usar(outfits, r, `c${ciclo}`);
    inicio = sumarDias(inicio, 14);
  }
  const vistos = new Set();
  for (const o of outfits.filter((o) => o.superiorId)) {
    const k = clave(o.inferiorId, o.superiorId);
    assert.ok(!vistos.has(k), `combinación repetida: ${k}`);
    vistos.add(k);
  }
  // 9 pantalones × 3 prendas = 27 combinaciones; el cuarto ciclo ya no tiene ninguna libre.
  assert.equal(vistos.size, 27);
  const ultimo = generarCiclo({ ...a, dias: diasDelCiclo(inicio), outfits, semestreId: SEM, config: { usarOtro: false }, reservas: [], ronda: RONDA, hoy: inicio });
  assert.equal(ultimo.completos, 0);
  assert.ok(ultimo.dias.every((d) => d.problema && d.soluciones.length));
});

test('semestre nuevo: las combinaciones vuelven a estar disponibles', () => {
  const a = armario({ superiores: 1 });
  const outfits = [];
  const r1 = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits, semestreId: SEM, config: { usarOtro: false }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  usar(outfits, r1, 'c1');
  assert.equal(combinacionesUsadas(outfits, SEM).size, 9);
  const r2 = generarCiclo({ ...a, dias: diasDelCiclo('2027-07-12'), outfits, semestreId: 'sem-2', config: { usarOtro: false }, reservas: [], ronda: RONDA, hoy: '2027-07-11' });
  assert.equal(r2.completos, 9);
  assert.equal(combinacionesUsadas(outfits, 'sem-2').size, 0);
});

test('validarUso rechaza repetir una combinación en el mismo semestre', () => {
  const o1 = { id: '1', semestreId: SEM, fecha: '2027-01-11', inferiorId: 'inf-3', superiorId: 'sup-1', estado: 'utilizado' };
  const o2 = { id: '2', semestreId: SEM, fecha: '2027-02-11', inferiorId: 'inf-3', superiorId: 'sup-1', estado: 'planificado' };
  assert.equal(validarUso(o2, [o1, o2]).ok, false);
  assert.equal(validarUso({ ...o2, semestreId: 'sem-2' }, [o1]).ok, true);
  assert.equal(validarUso(o2, [{ ...o1, estado: 'cancelado' }, o2]).ok, true);
});

test('reservas, festivos y exclusiones se respetan', () => {
  const a = armario();
  const dias = diasDelCiclo('2027-01-11').filter((d) => d !== '2027-01-11'); // lunes festivo
  const reserva = { fecha: '2027-01-15', opcionId: 'op-3', inferiorId: 'inf-3', superiorId: 'sup-7', motivo: 'Evento' };
  const r = generarCiclo({ ...a, dias, outfits: [], semestreId: SEM, config: { usarOtro: false, excluidos: ['op-9'] }, reservas: [reserva], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.dias.length, 9);
  const vie = r.dias.find((d) => d.fecha === '2027-01-15');
  assert.equal(vie.superiorId, 'sup-7');
  assert.equal(vie.reservado, true);
  assert.ok(!r.dias.some((d) => d.opcionId === 'op-9'), 'usó un pantalón excluido');
  assert.ok(!r.dias.some((d) => d.opcionId === 'op-otro'), 'usó otro sin permiso');
  assert.equal(r.dias.filter((d) => d.opcionId === 'op-3').length, 1, 'repitió el pantalón reservado');
  assert.ok(!r.dias.some((d) => d.superiorId === 'sup-7' && !d.reservado), 'repitió la prenda reservada');
});

test('reserva con una combinación ya usada se rechaza con aviso', () => {
  const a = armario();
  const outfits = [{ id: 'x', semestreId: SEM, fecha: '2027-01-04', opcionId: 'op-3', inferiorId: 'inf-3', superiorId: 'sup-7', estado: 'utilizado', usadoEn: '2027-01-04T12:00:00Z' }];
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits, semestreId: SEM, config: {}, reservas: [{ fecha: '2027-01-15', opcionId: 'op-3', inferiorId: 'inf-3', superiorId: 'sup-7' }], ronda: RONDA, hoy: '2027-01-10' });
  assert.ok(r.avisos.some((x) => /ya utilizada/.test(x)));
  assert.ok(!r.dias.some((d) => d.inferiorId === 'inf-3' && d.superiorId === 'sup-7'));
});

test('con menos días que pantalones, "otro" queda fuera primero', () => {
  const a = armario();
  const dias = diasDelCiclo('2027-01-11').slice(0, 9);
  const r = generarCiclo({ ...a, dias, outfits: [], semestreId: SEM, config: { usarOtro: true }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.ok(!r.dias.some((d) => d.opcionId === 'op-otro'));
  assert.ok(r.avisos.some((x) => /quedan fuera/.test(x)));
});

test('con más días que pantalones y sin permiso de repetir, se informa', () => {
  const a = armario();
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits: [], semestreId: SEM, config: { usarOtro: false, excluidos: ['op-0'] }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  const vacios = r.dias.filter((d) => !d.opcionId);
  assert.equal(vacios.length, 2);
  assert.match(vacios[0].problema, /pantalones/);
});

test('prioriza el pantalón que lleva más tiempo sin usarse ese día', () => {
  const a = armario();
  // Todos menos "verde cargo" (op-9) se usaron un lunes reciente.
  const outfits = a.opciones.filter((o) => o.id !== 'op-9').map((o, i) => ({
    id: `u${i}`, semestreId: SEM, fecha: '2027-01-04', opcionId: o.id, inferiorId: o.prendaId, superiorId: null, estado: 'utilizado', usadoEn: '2027-01-04T12:00:00Z',
  }));
  const r = generarCiclo({ ...a, dias: ['2027-01-11'], outfits, semestreId: SEM, config: { usarOtro: true }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.dias[0].opcionId, 'op-9');
});

test('prioriza prendas pendientes en la ronda de superiores', () => {
  const a = armario({ superiores: 5 });
  const outfits = [0, 1, 2, 3].map((s) => ({ id: `u${s}`, semestreId: 'viejo', fecha: '2026-12-01', opcionId: 'op-0', inferiorId: 'inf-0', superiorId: `sup-${s}`, estado: 'utilizado', usadoEn: '2027-01-02T00:00:00Z' }));
  const r = generarCiclo({ ...a, dias: ['2027-01-11'], outfits, semestreId: SEM, config: { usarOtro: false }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.dias[0].superiorId, 'sup-4');
});

test('la ronda de superiores se completa y no bloquea', () => {
  const a = armario({ superiores: 2 });
  const outfits = [0, 1].map((s) => ({ id: `u${s}`, semestreId: SEM, fecha: '2027-01-11', superiorId: `sup-${s}`, estado: 'utilizado', usadoEn: '2027-01-11T12:00:00Z' }));
  assert.equal(estadoRonda(outfits, RONDA, a.prendas).completa, true);
  assert.equal(estadoRonda(outfits, { inicio: '2027-01-12T00:00:00Z' }, a.prendas).pendientes.length, 2);
});

test('historial por día: empieza de cero en cada semestre y lleva su ronda', () => {
  const a = armario();
  const o = (id, sem, fecha, op) => ({ id, semestreId: sem, fecha, opcionId: op, estado: 'utilizado', usadoEn: `${fecha}T12:00:00Z` });
  const outfits = [o('1', 'viejo', '2026-11-27', 'op-0'), o('2', SEM, '2027-01-15', 'op-3'), o('3', SEM, '2027-01-22', 'op-4')];
  const h = historialDia(outfits, SEM, a.opciones, 5, '2027-01-25');
  const fila = (id) => h.filas.find((f) => f.opcion.id === id);
  assert.equal(fila('op-0').ultimaFecha, null, 'el semestre anterior no debe influir');
  assert.equal(fila('op-3').ultimaFecha, '2027-01-15');
  assert.equal(fila('op-3').usadoEnRonda, true);
  assert.equal(h.pendientesRonda, 8);
  assert.equal(h.filas[h.filas.length - 1].opcion.id, 'op-4');
});

test('rotación del ciclo y resumen de combinaciones', () => {
  const a = armario({ superiores: 3 });
  const outfits = [{ id: '1', semestreId: SEM, cicloId: 'c1', fecha: '2027-01-11', opcionId: 'op-3', inferiorId: 'inf-3', superiorId: 'sup-0', estado: 'utilizado', usadoEn: 'x' }];
  const rot = rotacionCiclo(outfits, 'c1', a.opciones);
  assert.equal(rot.find((r) => r.opcion.id === 'op-3').utilizado, true);
  assert.equal(rot.filter((r) => r.utilizado).length, 1);
  const res = resumenCombinaciones('inf-3', a.combinaciones, outfits, SEM, a.prendas);
  assert.equal(res.aprobadas.length, 3);
  assert.equal(res.usadas.length, 1);
  assert.equal(res.disponibles.length, 2);
});

test('combinaciones descartadas o pendientes nunca se proponen', () => {
  const a = armario({ superiores: 2 });
  for (const c of a.combinaciones) if (c.superiorId === 'sup-0') c.estado = 'descartada';
  for (const c of a.combinaciones) if (c.superiorId === 'sup-1') c.estado = 'pendiente';
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits: [], semestreId: SEM, config: { usarOtro: false }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.completos, 0);
});

test('"otro" con variante registrada usa sus combinaciones aprobadas', () => {
  const a = armario({ superiores: 2, aprobarTodo: false });
  a.prendas.push({ id: 'falda', nombre: 'falda negra', parte: 'inferior', activa: true, varianteOtro: true });
  a.combinaciones.push({ id: 'cf', inferiorId: 'falda', superiorId: 'sup-1', estado: 'aprobada' });
  const r = generarCiclo({ ...a, dias: ['2027-01-11'], outfits: [], semestreId: SEM, config: { usarOtro: true, excluidos: a.opciones.filter((o) => !o.esOtro).map((o) => o.id) }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.dias[0].opcionId, 'op-otro');
  assert.equal(r.dias[0].inferiorId, 'falda');
  assert.equal(r.dias[0].superiorId, 'sup-1');
});

// ---------- Reglas de distribución de pantalones ----------
import { gruposDeNombre, gruposDelDia, revisarSecuencia, advertenciasPropuesta, JEAN, NEGRO, BLANCO, VERDE } from '../src/logica/reglas.js';

function secuencia(a, r) {
  const op = new Map(a.opciones.map((o) => [o.id, o]));
  const pr = new Map(a.prendas.map((x) => [x.id, x]));
  return r.dias.map((d) => ({ fecha: d.fecha, grupos: d.opcionId ? gruposDelDia(op.get(d.opcionId), pr.get(d.inferiorId)) : 0, nombre: op.get(d.opcionId)?.nombre || '' }));
}

test('reglas: grupos deducidos del nombre, solo en prendas inferiores', () => {
  assert.equal(gruposDeNombre('Jean mami'), JEAN);
  assert.equal(gruposDeNombre('jean flare'), JEAN);
  assert.equal(gruposDeNombre('Negro campana'), NEGRO);
  assert.equal(gruposDeNombre('Blanco'), BLANCO);
  assert.equal(gruposDeNombre('Verde cargo'), VERDE);
  assert.equal(gruposDeNombre('Café'), 0);
  const otro = { id: 'op-otro', nombre: 'otro', esOtro: true };
  assert.equal(gruposDelDia(otro, { nombre: 'falda negra', parte: 'inferior' }), NEGRO);
  assert.equal(gruposDelDia(otro, { nombre: 'blusa negra', parte: 'superior' }), 0);
  assert.equal(gruposDelDia(otro, null), 0);
});

test('reglas: ciclos completos seguidos nunca rompen ninguna regla', () => {
  const a = armario({ superiores: 40 });
  const outfits = [];
  let inicio = '2027-01-11';
  for (let c = 0; c < 4; c++) {
    const r = generarCiclo({ ...a, dias: diasDelCiclo(inicio), outfits, semestreId: SEM, cicloId: `c${c}`, config: { usarOtro: c % 2 === 0 }, reservas: [], ronda: RONDA, hoy: inicio });
    assert.deepEqual(revisarSecuencia(secuencia(a, r)), [], `ciclo ${c}`);
    assert.ok(!r.avisos.some((x) => /reglas obligatorias/.test(x)));
    usar(outfits, r, `c${c}`);
    inicio = sumarDias(inicio, 14);
  }
});

test('reglas: con festivo, el viernes y el martes cuentan como días seguidos', () => {
  const a = armario();
  // 2027-01-18 (lunes) es festivo. Solo jeans, café y negro ancho: 5 pantalones para 4 días alrededor del festivo.
  const quedan = ['op-0', 'op-1', 'op-5', 'op-4'];
  const r = generarCiclo({ ...a, dias: ['2027-01-15', '2027-01-19', '2027-01-20', '2027-01-21'], outfits: [], semestreId: SEM, config: { usarOtro: false, excluidos: a.opciones.filter((o) => !quedan.includes(o.id)).map((o) => o.id) }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.dias.filter((d) => d.opcionId).length, 4);
  assert.deepEqual(revisarSecuencia(secuencia(a, r)), []);
});

test('reglas: blanco y verde quedan en semanas distintas', () => {
  const a = armario();
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits: [], semestreId: SEM, config: { usarOtro: true }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  const blanco = r.dias.find((d) => d.opcionId === 'op-3').fecha;
  const verde = r.dias.find((d) => d.opcionId === 'op-9').fecha;
  assert.notEqual(blanco < '2027-01-18', verde < '2027-01-18');
});

test('reglas: si las reservas rompen una regla, se informa cuál y en qué días', () => {
  const a = armario();
  const reservas = [
    { fecha: '2027-01-12', opcionId: 'op-3', inferiorId: 'inf-3', superiorId: 'sup-1' },
    { fecha: '2027-01-14', opcionId: 'op-9', inferiorId: 'inf-9', superiorId: 'sup-2' },
  ];
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11'), outfits: [], semestreId: SEM, config: { usarOtro: true }, reservas, ronda: RONDA, hoy: '2027-01-10' });
  assert.ok(r.avisos.some((x) => /Regla 5/.test(x)));
  assert.ok(r.dias.find((d) => d.fecha === '2027-01-12').advertencias.some((x) => /Regla 5/.test(x)));
  // Fuera de lo reservado, el generador no rompe ninguna regla.
  assert.ok(revisarSecuencia(secuencia(a, r)).every((i) => i.regla === 5));
});

test('reglas: si no hay distribución posible, dice qué regla lo impide y no la rompe', () => {
  const a = armario();
  const quedan = ['op-0', 'op-5', 'op-6', 'op-4']; // tres jeans y un negro para cuatro días seguidos
  const r = generarCiclo({ ...a, dias: ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'], outfits: [], semestreId: SEM, config: { usarOtro: false, excluidos: a.opciones.filter((o) => !quedan.includes(o.id)).map((o) => o.id) }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.ok(r.avisos.some((x) => /reglas obligatorias.*Regla 1/.test(x)));
  assert.deepEqual(revisarSecuencia(secuencia(a, r)), []);
  const vacio = r.dias.find((d) => !d.opcionId);
  assert.ok(vacio && /regla 1/.test(vacio.problema));
});

test('reglas: ciclos consecutivos respetan el último día del ciclo anterior', () => {
  const a = armario();
  const quedan = ['op-4', 'op-1']; // negro ancho y café
  const excluidos = a.opciones.filter((o) => !quedan.includes(o.id)).map((o) => o.id);
  // Café se usó el lunes pasado; negro ancho nunca: sin la regla, se elegiría negro ancho.
  const outfits = [
    { id: 'x1', semestreId: SEM, cicloId: 'c1', fecha: '2027-01-18', opcionId: 'op-1', inferiorId: 'inf-1', superiorId: 'sup-0', estado: 'utilizado', usadoEn: '2027-01-18T12:00:00Z' },
    { id: 'x2', semestreId: SEM, cicloId: 'c1', fecha: '2027-01-22', opcionId: 'op-7', inferiorId: 'inf-7', superiorId: 'sup-1', estado: 'planificado' },
  ];
  const ciclos = [{ id: 'c1', semestreId: SEM, inicio: '2027-01-11' }];
  const base = { ...a, dias: ['2027-01-25'], outfits, semestreId: SEM, config: { usarOtro: false, excluidos }, reservas: [], ronda: RONDA, hoy: '2027-01-24', ciclos };
  const seguido = generarCiclo({ ...base, inicio: '2027-01-25' });
  assert.equal(seguido.dias[0].opcionId, 'op-1');
  assert.equal(seguido.anterior.fecha, '2027-01-22');
  // Un ciclo que no empieza justo después no hereda la restricción.
  const separado = generarCiclo({ ...base, dias: ['2027-02-01'], inicio: '2027-02-01' });
  assert.equal(separado.dias[0].opcionId, 'op-4');
  assert.equal(separado.anterior, null);
});

test('reglas: las variantes de "otro" cumplen las reglas según su nombre', () => {
  const a = armario();
  a.prendas.push({ id: 'falda-n', nombre: 'falda negra', parte: 'inferior', activa: true, varianteOtro: true });
  a.prendas.push({ id: 'falda-c', nombre: 'falda café', parte: 'inferior', activa: true, varianteOtro: true });
  a.combinaciones.push({ id: 'cf1', inferiorId: 'falda-n', superiorId: 'sup-0', estado: 'aprobada' });
  a.combinaciones.push({ id: 'cf2', inferiorId: 'falda-c', superiorId: 'sup-19', estado: 'aprobada' });
  const excluidos = a.opciones.filter((o) => !['op-4', 'op-otro'].includes(o.id)).map((o) => o.id);
  const r = generarCiclo({ ...a, dias: ['2027-01-11', '2027-01-12'], outfits: [], semestreId: SEM, config: { usarOtro: true, excluidos }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  const otroDia = r.dias.find((d) => d.opcionId === 'op-otro');
  assert.equal(otroDia.inferiorId, 'falda-c');
  // Sin la falda café, la negra rompería la regla 2: se explica en lugar de proponerla.
  a.prendas.find((x) => x.id === 'falda-c').activa = false;
  const r2 = generarCiclo({ ...a, dias: ['2027-01-11', '2027-01-12'], outfits: [], semestreId: SEM, config: { usarOtro: true, excluidos }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  const d2 = r2.dias.find((d) => d.opcionId === 'op-otro');
  assert.equal(d2.superiorId, null);
  assert.ok(/Regla 2/.test(d2.problema));
});

test('reglas: un cambio a mano que rompe una regla genera advertencia, sin bloquear', () => {
  const a = armario();
  const op = new Map(a.opciones.map((o) => [o.id, o]));
  const pr = new Map(a.prendas.map((x) => [x.id, x]));
  const dias = [
    { fecha: '2027-01-11', opcionId: 'op-0', inferiorId: 'inf-0' },
    { fecha: '2027-01-12', opcionId: 'op-5', inferiorId: 'inf-5' },
    { fecha: '2027-01-13', opcionId: 'op-1', inferiorId: 'inf-1' },
  ];
  const adv = advertenciasPropuesta(dias, op, pr);
  assert.ok(adv.get('2027-01-11').some((x) => /Regla 1/.test(x)));
  assert.ok(adv.get('2027-01-12').some((x) => /Regla 1/.test(x)));
  assert.equal(adv.get('2027-01-13'), undefined);
});

test('reglas: al permitir repetir, el reparto elige qué repetir sin romper reglas', () => {
  const a = armario({ superiores: 40 });
  const quedan = ['op-0', 'op-5', 'op-6', 'op-1']; // tres jeans y café para ocho días
  const r = generarCiclo({ ...a, dias: diasDelCiclo('2027-01-11').slice(0, 8), outfits: [], semestreId: SEM, config: { usarOtro: false, permitirRepetir: true, excluidos: a.opciones.filter((o) => !quedan.includes(o.id)).map((o) => o.id) }, reservas: [], ronda: RONDA, hoy: '2027-01-10' });
  assert.equal(r.dias.filter((d) => d.opcionId).length, 8);
  assert.deepEqual(revisarSecuencia(secuencia(a, r)), []);
  assert.ok(r.avisos.some((x) => /se repiten/.test(x)));
});

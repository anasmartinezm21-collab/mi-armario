import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { abrir, leerTodo } from '../src/datos/db.js';
import * as R from '../src/datos/repositorio.js';

let n = 0;
async function nueva() {
  const db = await abrir(new IDBFactory(), `t${n++}`);
  await R.importarCargaInicial(db, {
    app: 'armario-universitario', tipo: 'carga-inicial',
    prendas: [
      { nombre: 'blanco', parte: 'inferior' }, { nombre: 'café', parte: 'inferior' },
      { nombre: 'saco azul oscuro', parte: 'superior' }, { nombre: 'blusa verde sm', parte: 'superior' },
    ],
    opciones: [{ nombre: 'café', orden: 1, prenda: 'café' }, { nombre: 'otro', orden: 2, esOtro: true }, { nombre: 'blanco', orden: 3, prenda: 'blanco' }],
    combinaciones: [{ inferior: 'blanco', superior: 'saco azul oscuro' }, { inferior: 'blanco', superior: 'blusa verde sm' }],
  });
  const sem = await R.crearSemestre(db, { nombre: '2027-1', inicio: '2027-01-11', fin: '2027-06-30' });
  await R.asegurarRonda(db);
  const t = await leerTodo(db);
  const id = (parte, nombre) => t.prendas.find((p) => p.parte === parte && p.nombre === nombre).id;
  const op = (nombre) => t.opciones.find((o) => o.nombre === nombre).id;
  return { db, sem, id, op, t };
}

test('carga inicial: prendas exactas, combinaciones pendientes, sin usos', async () => {
  const { t } = await nueva();
  assert.equal(t.prendas.length, 4);
  assert.ok(t.prendas.some((p) => p.nombre === 'blusa verde sm'));
  assert.equal(t.combinaciones.length, 2);
  assert.ok(t.combinaciones.every((c) => c.estado === 'pendiente' && c.origen === 'importada'));
  assert.equal(t.outfits.length, 0);
});

test('la carga inicial no duplica si se importa dos veces', async () => {
  const { db } = await nueva();
  const r = await R.importarCargaInicial(db, { app: 'armario-universitario', tipo: 'carga-inicial', prendas: [{ nombre: 'blanco', parte: 'inferior' }], opciones: [], combinaciones: [] });
  assert.equal(r.prendas, 0);
});

test('regla fundamental: no se puede usar la misma combinación dos veces en el semestre', async () => {
  const { db, sem, id, op } = await nueva();
  const base = { semestreId: sem, opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro'), estado: 'utilizado' };
  await R.guardarOutfit(db, { ...base, fecha: '2027-01-11' });
  await assert.rejects(R.guardarOutfit(db, { ...base, fecha: '2027-01-12' }), /ya se utilizó/);
  const t = await leerTodo(db);
  assert.equal(t.outfits.length, 1, 'no debe quedar nada guardado a medias');
  // Al usarla, la combinación queda registrada como usada; sigue siendo la misma del catálogo.
  assert.equal(t.combinaciones.length, 2);
});

test('el índice único de la base de datos rechaza el duplicado aunque la app no lo compruebe', async () => {
  const { db, sem, id, op } = await nueva();
  const { transaccion } = await import('../src/datos/db.js');
  const o = (i, fecha) => ({ id: `x${i}`, semestreId: sem, fecha, opcionId: op('blanco'), inferiorId: id('inferior', 'blanco'), superiorId: id('superior', 'saco azul oscuro'), estado: 'utilizado', usadoEn: 'x' });
  await transaccion(db, ['outfits'], 'readwrite', (t) => t.add('outfits', o(1, '2027-01-11')));
  await assert.rejects(transaccion(db, ['outfits'], 'readwrite', (t) => t.add('outfits', o(2, '2027-01-12'))), /rompe una regla/);
});

test('cancelar un uso libera la combinación y los controles se recalculan', async () => {
  const { db, sem, id, op } = await nueva();
  const base = { semestreId: sem, opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro') };
  const o1 = await R.guardarOutfit(db, { ...base, fecha: '2027-01-11', estado: 'utilizado' });
  await R.guardarOutfit(db, { id: o1, estado: 'cancelado' });
  await R.guardarOutfit(db, { ...base, fecha: '2027-01-12', estado: 'utilizado' });
  const t = await leerTodo(db);
  assert.equal(t.outfits.filter((o) => o.estado === 'utilizado').length, 1);
});

test('un solo outfit activo por fecha', async () => {
  const { db, sem, id, op } = await nueva();
  await R.guardarOutfit(db, { semestreId: sem, opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro'), fecha: '2027-01-11', estado: 'planificado' });
  await assert.rejects(R.guardarOutfit(db, { semestreId: sem, opcionId: op('café'), superiorId: id('superior', 'blusa verde sm'), fecha: '2027-01-11', estado: 'planificado' }), /Ya hay un outfit/);
});

test('semestre nuevo permite volver a usar la combinación', async () => {
  const { db, sem, id, op } = await nueva();
  const base = { opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro'), estado: 'utilizado' };
  await R.guardarOutfit(db, { ...base, semestreId: sem, fecha: '2027-01-11' });
  const sem2 = await R.crearSemestre(db, { nombre: '2027-2', inicio: '2027-07-12', fin: '2027-12-10' });
  await R.guardarOutfit(db, { ...base, semestreId: sem2, fecha: '2027-07-12' });
  const t = await leerTodo(db);
  assert.equal(t.semestres.filter((s) => s.activo).length, 1);
  assert.equal(t.copias.length >= 2, true, 'debe haber copias automáticas');
});

test('fecha fuera del semestre se rechaza', async () => {
  const { db, sem, id, op } = await nueva();
  await assert.rejects(R.guardarOutfit(db, { semestreId: sem, opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro'), fecha: '2026-12-01', estado: 'utilizado' }), /fuera del semestre/);
});

test('una prenda con historial no se puede eliminar, solo archivar', async () => {
  const { db, sem, id, op } = await nueva();
  const sup = id('superior', 'saco azul oscuro');
  await R.guardarOutfit(db, { semestreId: sem, opcionId: op('blanco'), superiorId: sup, fecha: '2027-01-11', estado: 'utilizado' });
  await assert.rejects(R.eliminarPrenda(db, sup), /archívala/);
  await R.editarPrenda(db, sup, { activa: false });
  const t = await leerTodo(db);
  assert.equal(t.prendas.find((p) => p.id === sup).activa, false);
});

test('nombres duplicados se rechazan', async () => {
  const { db } = await nueva();
  await assert.rejects(R.agregarPrenda(db, { nombre: 'saco azul oscuro', parte: 'superior' }), /Ya existe/);
});

test('exportar e importar conserva todo; un archivo con duplicados no cambia nada', async () => {
  const { db, sem, id, op } = await nueva();
  await R.guardarOutfit(db, { semestreId: sem, opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro'), fecha: '2027-01-11', estado: 'utilizado' });
  const archivo = await R.exportar(db);
  const otra = await abrir(new IDBFactory(), 'destino');
  await R.importar(otra, JSON.parse(JSON.stringify(archivo)));
  const t = await leerTodo(otra);
  assert.equal(t.outfits.length, 1);
  assert.equal(t.prendas.length, 4);
  const malo = JSON.parse(JSON.stringify(archivo));
  malo.datos.outfits.push({ ...malo.datos.outfits[0], id: 'duplicado', fecha: '2027-01-12' });
  await assert.rejects(R.importar(otra, malo), /rompe una regla/);
  const t2 = await leerTodo(otra);
  assert.equal(t2.outfits.length, 1, 'la importación fallida no debe borrar nada');
});

test('la ronda de superiores se reinicia sola al completarse', async () => {
  const { db, sem, id, op } = await nueva();
  await R.guardarOutfit(db, { semestreId: sem, opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro'), fecha: '2027-01-11', estado: 'utilizado' });
  let t = await leerTodo(db);
  assert.equal(t.rondas.length, 1);
  await R.guardarOutfit(db, { semestreId: sem, opcionId: op('café'), superiorId: id('superior', 'blusa verde sm'), fecha: '2027-01-12', estado: 'utilizado' });
  t = await leerTodo(db);
  assert.equal(t.rondas.length, 2);
  assert.equal(t.rondas.filter((r) => !r.fin).length, 1);
});

test('aceptar una propuesta crea outfits planificados y deshacer conserva lo utilizado', async () => {
  const { db, sem, id, op } = await nueva();
  const cicloId = await R.aceptarPropuesta(db, { semestreId: sem, nombre: 'Ciclo 1', inicio: '2027-01-11', dias: [
    { fecha: '2027-01-11', opcionId: op('blanco'), superiorId: id('superior', 'saco azul oscuro') },
    { fecha: '2027-01-12', opcionId: op('café'), superiorId: null },
  ] });
  let t = await leerTodo(db);
  const lunes = t.outfits.find((o) => o.fecha === '2027-01-11');
  assert.equal(lunes.estado, 'planificado');
  await R.guardarOutfit(db, { id: lunes.id, estado: 'utilizado' });
  await R.deshacerCiclo(db, cicloId);
  t = await leerTodo(db);
  assert.equal(t.outfits.length, 1);
  assert.equal(t.outfits[0].estado, 'utilizado');
});

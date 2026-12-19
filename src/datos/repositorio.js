// Operaciones sobre los datos. Cada operación es una transacción completa:
// o se guarda todo, o no se guarda nada.
import { ALMACENES, transaccion, leerTodo, nuevoId, ErrorArmario } from './db.js';
import { estadoRonda } from '../logica/controles.js';
import { fechaLarga } from '../logica/fechas.js';

const ahora = () => new Date().toISOString();
const ESTADOS_COMB = ['aprobada', 'descartada', 'pendiente'];
const ESTADOS_OUTFIT = ['planificado', 'pendiente', 'utilizado', 'cancelado'];
export const VERSION_FORMATO = 1;
const MAX_COPIAS = 12;

function limpiarNombre(n) {
  const t = String(n ?? '').trim();
  if (!t) throw new ErrorArmario('El nombre no puede estar vacío.');
  return t;
}

// ---------- Prendas ----------

export async function agregarPrenda(db, datos) {
  const p = {
    id: nuevoId(),
    nombre: limpiarNombre(datos.nombre),
    parte: datos.parte === 'inferior' ? 'inferior' : 'superior',
    tipo: datos.tipo || '',
    color: datos.color || '#D8CEC4',
    color2: datos.color2 || null,
    etiquetas: datos.etiquetas || [],
    notas: datos.notas || '',
    foto: datos.foto || null,
    varianteOtro: Boolean(datos.varianteOtro) && datos.parte === 'inferior',
    activa: true,
    creadaEn: ahora(),
  };
  await transaccion(db, ['prendas'], 'readwrite', async (t) => {
    if (await t.byIndex('prendas', 'nombreClave', `${p.parte}|${p.nombre}`)) {
      throw new ErrorArmario(`Ya existe una prenda llamada "${p.nombre}".`);
    }
    await t.add('prendas', p);
  });
  return p.id;
}

export async function editarPrenda(db, id, cambios) {
  await transaccion(db, ['prendas'], 'readwrite', async (t) => {
    const p = await t.get('prendas', id);
    if (!p) throw new ErrorArmario('La prenda no existe.');
    const nueva = { ...p, ...cambios, id, parte: p.parte };
    if ('nombre' in cambios) nueva.nombre = limpiarNombre(cambios.nombre);
    const otra = await t.byIndex('prendas', 'nombreClave', `${nueva.parte}|${nueva.nombre}`);
    if (otra && otra.id !== id) throw new ErrorArmario(`Ya existe una prenda llamada "${nueva.nombre}".`);
    await t.put('prendas', nueva);
  });
}

export async function eliminarPrenda(db, id) {
  const todo = await leerTodo(db);
  if (todo.outfits.some((o) => o.superiorId === id || o.inferiorId === id)) {
    throw new ErrorArmario('Esta prenda ya aparece en tu historial o en un plan. Para no perder datos, archívala en lugar de eliminarla.');
  }
  if (todo.opciones.some((o) => o.prendaId === id)) {
    throw new ErrorArmario('Esta prenda es uno de tus pantalones fijos. Archívalo desde Pantalones en lugar de eliminarlo.');
  }
  await guardarCopia(db, 'Antes de eliminar una prenda');
  await transaccion(db, ['prendas', 'combinaciones', 'outfits'], 'readwrite', async (t) => {
    const outfits = await t.all('outfits');
    if (outfits.some((o) => o.superiorId === id || o.inferiorId === id)) throw new ErrorArmario('La prenda tiene historial.');
    for (const c of await t.all('combinaciones')) {
      if (c.inferiorId === id || c.superiorId === id) await t.del('combinaciones', c.id);
    }
    await t.del('prendas', id);
  });
}

// ---------- Pantalones ----------

export async function agregarPantalon(db, { nombre, color, tipo }) {
  const prendaId = await agregarPrenda(db, { nombre, parte: 'inferior', color, tipo: tipo || 'pantalón' });
  await transaccion(db, ['opciones'], 'readwrite', async (t) => {
    const ops = await t.all('opciones');
    await t.add('opciones', { id: nuevoId(), nombre: limpiarNombre(nombre), orden: ops.length + 1, esOtro: false, prendaId, activa: true });
  });
}

export async function asegurarOtro(db) {
  await transaccion(db, ['opciones'], 'readwrite', async (t) => {
    const ops = await t.all('opciones');
    if (!ops.some((o) => o.esOtro)) {
      await t.add('opciones', { id: nuevoId(), nombre: 'otro', orden: ops.length + 1, esOtro: true, prendaId: null, activa: true });
    }
  });
}

export async function editarOpcion(db, id, cambios) {
  await transaccion(db, ['opciones', 'prendas'], 'readwrite', async (t) => {
    const op = await t.get('opciones', id);
    if (!op) throw new ErrorArmario('El pantalón no existe.');
    const nuevo = { ...op, ...cambios, id, esOtro: op.esOtro, prendaId: op.prendaId };
    if ('nombre' in cambios) nuevo.nombre = limpiarNombre(cambios.nombre);
    await t.put('opciones', nuevo);
    if (op.prendaId) {
      const p = await t.get('prendas', op.prendaId);
      const cambiosPrenda = {};
      if ('nombre' in cambios) cambiosPrenda.nombre = nuevo.nombre;
      if ('activa' in cambios) cambiosPrenda.activa = cambios.activa;
      if ('color' in cambios) cambiosPrenda.color = cambios.color;
      await t.put('prendas', { ...p, ...cambiosPrenda });
    }
  });
}

// ---------- Combinaciones ----------

export async function agregarCombinaciones(db, inferiorId, superiorIds, { estado = 'pendiente', origen = 'manual' } = {}) {
  if (!ESTADOS_COMB.includes(estado)) throw new ErrorArmario('Estado no válido.');
  return transaccion(db, ['combinaciones', 'prendas'], 'readwrite', async (t) => {
    const inf = await t.get('prendas', inferiorId);
    if (!inf || inf.parte !== 'inferior') throw new ErrorArmario('El pantalón no existe.');
    let nuevas = 0;
    let existentes = 0;
    for (const item of superiorIds) {
      const supId = typeof item === 'string' ? item : item.id;
      const notas = typeof item === 'string' ? '' : item.notas || '';
      const sup = await t.get('prendas', supId);
      if (!sup || sup.parte !== 'superior') throw new ErrorArmario('Una de las prendas superiores no existe.');
      if (await t.byIndex('combinaciones', 'par', `${inferiorId}|${supId}`)) {
        existentes += 1;
        continue;
      }
      await t.add('combinaciones', {
        id: nuevoId(), inferiorId, superiorId: supId, estado, origen, notas,
        decididaEn: estado === 'pendiente' ? null : ahora(), creadaEn: ahora(),
      });
      nuevas += 1;
    }
    return { nuevas, existentes };
  });
}

export async function cambiarEstadoCombinacion(db, id, estado) {
  if (!ESTADOS_COMB.includes(estado)) throw new ErrorArmario('Estado no válido.');
  await transaccion(db, ['combinaciones'], 'readwrite', async (t) => {
    const c = await t.get('combinaciones', id);
    if (!c) throw new ErrorArmario('La combinación no existe.');
    await t.put('combinaciones', { ...c, estado, decididaEn: estado === 'pendiente' ? null : ahora() });
  });
}

export async function eliminarCombinacion(db, id) {
  await transaccion(db, ['combinaciones'], 'readwrite', (t) => t.del('combinaciones', id));
}

// ---------- Semestres ----------

export async function crearSemestre(db, { nombre, inicio, fin }) {
  if (!inicio) throw new ErrorArmario('Indica la fecha de inicio del semestre.');
  if (fin && fin < inicio) throw new ErrorArmario('La fecha de fin es anterior a la de inicio.');
  const todo = await leerTodo(db);
  if (todo.semestres.length) await guardarCopia(db, `Antes de empezar el semestre ${nombre}`);
  const id = nuevoId();
  await transaccion(db, ['semestres'], 'readwrite', async (t) => {
    if (await t.byIndex('semestres', 'nombre', limpiarNombre(nombre))) throw new ErrorArmario('Ya existe un semestre con ese nombre.');
    for (const s of await t.all('semestres')) if (s.activo) await t.put('semestres', { ...s, activo: false });
    await t.add('semestres', { id, nombre: limpiarNombre(nombre), inicio, fin: fin || null, activo: true, creadoEn: ahora() });
  });
  return id;
}

export async function editarSemestre(db, id, cambios) {
  await transaccion(db, ['semestres', 'outfits'], 'readwrite', async (t) => {
    const s = await t.get('semestres', id);
    const nuevo = { ...s, ...cambios, id };
    if (nuevo.fin && nuevo.fin < nuevo.inicio) throw new ErrorArmario('La fecha de fin es anterior a la de inicio.');
    const fuera = (await t.all('outfits')).filter((o) => o.semestreId === id && (o.fecha < nuevo.inicio || (nuevo.fin && o.fecha > nuevo.fin)));
    if (fuera.length) throw new ErrorArmario('Hay outfits de este semestre fuera de esas fechas.');
    await t.put('semestres', nuevo);
  });
}

export async function activarSemestre(db, id) {
  await transaccion(db, ['semestres'], 'readwrite', async (t) => {
    for (const s of await t.all('semestres')) await t.put('semestres', { ...s, activo: s.id === id });
  });
}

// ---------- Ciclos y outfits ----------

function enSemestre(sem, fecha) {
  return sem && fecha >= sem.inicio && (!sem.fin || fecha <= sem.fin);
}

export async function aceptarPropuesta(db, { semestreId, nombre, inicio, config, reservas, dias }) {
  const cicloId = nuevoId();
  await transaccion(db, ['ciclos', 'outfits', 'semestres', 'opciones'], 'readwrite', async (t) => {
    const sem = await t.get('semestres', semestreId);
    if (!sem) throw new ErrorArmario('No hay un semestre activo.');
    const opciones = new Map((await t.all('opciones')).map((o) => [o.id, o]));
    await t.add('ciclos', { id: cicloId, semestreId, nombre, inicio, config: config || {}, reservas: reservas || [], estado: 'aceptado', creadoEn: ahora() });
    for (const d of dias) {
      if (!d.opcionId) continue;
      if (!enSemestre(sem, d.fecha)) throw new ErrorArmario(`El ${d.fecha} está fuera del semestre ${sem.nombre}.`);
      const op = opciones.get(d.opcionId);
      const inferiorId = op.esOtro ? d.inferiorId || null : op.prendaId;
      const existente = await t.byIndex('outfits', 'fechaActiva', d.fecha);
      if (existente) throw new ErrorArmario(`Ya tienes un outfit el ${fechaLarga(d.fecha)}. Cancélalo antes de aceptar este ciclo.`);
      await t.add('outfits', {
        id: nuevoId(), semestreId, cicloId, fecha: d.fecha, opcionId: d.opcionId, inferiorId,
        superiorId: d.superiorId || null, estado: 'planificado', reservado: Boolean(d.reservado),
        motivo: d.motivo || '', usadoEn: null, creadoEn: ahora(),
      });
    }
  });
  return cicloId;
}

// Borra los días no utilizados de un ciclo (para volver a generarlo). Lo utilizado se conserva.
export async function deshacerCiclo(db, cicloId) {
  await guardarCopia(db, 'Antes de borrar un ciclo');
  await transaccion(db, ['ciclos', 'outfits'], 'readwrite', async (t) => {
    const outfits = (await t.all('outfits')).filter((o) => o.cicloId === cicloId);
    for (const o of outfits) if (o.estado !== 'utilizado') await t.del('outfits', o.id);
    const c = await t.get('ciclos', cicloId);
    if (outfits.some((o) => o.estado === 'utilizado')) await t.put('ciclos', { ...c, estado: 'cerrado' });
    else await t.del('ciclos', cicloId);
  });
}

// Registra o cambia un outfit. Si queda como utilizado, la regla de combinación única se comprueba dos veces.
export async function guardarOutfit(db, datos) {
  if (!ESTADOS_OUTFIT.includes(datos.estado)) throw new ErrorArmario('Estado no válido.');
  const resultado = await transaccion(db, ['outfits', 'semestres', 'opciones', 'prendas', 'combinaciones'], 'readwrite', async (t) => {
    const previo = datos.id ? await t.get('outfits', datos.id) : null;
    const o = { ...(previo || { id: nuevoId(), creadoEn: ahora(), reservado: false, motivo: '', cicloId: null }), ...datos };
    const sem = await t.get('semestres', o.semestreId);
    if (!enSemestre(sem, o.fecha)) throw new ErrorArmario('La fecha está fuera del semestre.');
    const op = await t.get('opciones', o.opcionId);
    if (!op) throw new ErrorArmario('Elige un pantalón.');
    if (!op.esOtro) o.inferiorId = op.prendaId;
    else if (o.inferiorId) {
      const v = await t.get('prendas', o.inferiorId);
      if (!v || !v.varianteOtro) throw new ErrorArmario('La variante de "otro" no existe.');
    }
    if (o.superiorId) {
      const s = await t.get('prendas', o.superiorId);
      if (!s || s.parte !== 'superior') throw new ErrorArmario('La prenda superior no existe.');
    }
    if (o.estado === 'utilizado') {
      if (!o.superiorId) throw new ErrorArmario('Indica qué prenda superior usaste.');
      if (o.inferiorId) {
        const usado = await t.byIndex('outfits', 'usoClave', `${o.semestreId}|${o.inferiorId}|${o.superiorId}`);
        if (usado && usado.id !== o.id) {
          throw new ErrorArmario(`Esta combinación ya se utilizó el ${fechaLarga(usado.fecha)}. No se puede repetir en el mismo semestre.`);
        }
      }
      o.usadoEn = previo?.estado === 'utilizado' && previo.usadoEn ? previo.usadoEn : ahora();
      if (o.inferiorId && !(await t.byIndex('combinaciones', 'par', `${o.inferiorId}|${o.superiorId}`))) {
        await t.add('combinaciones', { id: nuevoId(), inferiorId: o.inferiorId, superiorId: o.superiorId, estado: 'aprobada', origen: 'uso', notas: '', decididaEn: ahora(), creadaEn: ahora() });
      }
    } else {
      o.usadoEn = null;
    }
    if (o.estado !== 'cancelado') {
      const mismoDia = await t.byIndex('outfits', 'fechaActiva', o.fecha);
      if (mismoDia && mismoDia.id !== o.id) throw new ErrorArmario(`Ya hay un outfit el ${fechaLarga(o.fecha)}. Cancélalo o edítalo.`);
    }
    await t.put('outfits', o);
    return o.id;
  });
  if (datos.estado === 'utilizado') await revisarRonda(db);
  return resultado;
}

// Planificados cuya fecha ya pasó pasan a "pendiente" de confirmar.
export async function actualizarPendientes(db, hoy) {
  return transaccion(db, ['outfits'], 'readwrite', async (t) => {
    let n = 0;
    for (const o of await t.all('outfits')) {
      if (o.estado === 'planificado' && o.fecha < hoy) {
        await t.put('outfits', { ...o, estado: 'pendiente' });
        n += 1;
      }
    }
    return n;
  });
}

// ---------- Ronda de prendas superiores ----------

export async function asegurarRonda(db) {
  await transaccion(db, ['rondas'], 'readwrite', async (t) => {
    const rondas = await t.all('rondas');
    if (!rondas.some((r) => !r.fin)) await t.add('rondas', { id: nuevoId(), inicio: ahora(), fin: null, motivo: 'inicio' });
  });
}

export async function reiniciarRonda(db, motivo = 'manual') {
  await transaccion(db, ['rondas'], 'readwrite', async (t) => {
    const momento = ahora();
    // La ronda nueva empieza un milisegundo después, para que ningún uso cuente en las dos.
    const inicio = new Date(Date.parse(momento) + 1).toISOString();
    for (const r of await t.all('rondas')) if (!r.fin) await t.put('rondas', { ...r, fin: momento });
    await t.add('rondas', { id: nuevoId(), inicio, fin: null, motivo });
  });
}

export async function revisarRonda(db) {
  const todo = await leerTodo(db);
  const abierta = todo.rondas.find((r) => !r.fin);
  if (!abierta) return asegurarRonda(db);
  if (estadoRonda(todo.outfits, abierta, todo.prendas).completa) await reiniciarRonda(db, 'completa');
}

// ---------- Ajustes ----------

export async function leerAjuste(db, clave, defecto = null) {
  const r = await transaccion(db, ['ajustes'], 'readonly', (t) => t.get('ajustes', clave));
  return r ? r.valor : defecto;
}
export async function guardarAjuste(db, clave, valor) {
  await transaccion(db, ['ajustes'], 'readwrite', (t) => t.put('ajustes', { clave, valor }));
}

// ---------- Copias, exportación e importación ----------

const SIN_COPIAS = ALMACENES.filter((a) => a !== 'copias');

export async function exportar(db) {
  const todo = await leerTodo(db);
  const datos = {};
  for (const a of SIN_COPIAS) datos[a] = todo[a].map(limpiarDerivados);
  return { app: 'armario-universitario', formato: VERSION_FORMATO, exportadoEn: ahora(), datos };
}

function limpiarDerivados(r) {
  const c = { ...r };
  delete c.usoClave;
  delete c.fechaActiva;
  delete c.par;
  delete c.nombreClave;
  return c;
}

export async function guardarCopia(db, motivo) {
  const copia = await exportar(db);
  await transaccion(db, ['copias'], 'readwrite', async (t) => {
    await t.add('copias', { id: nuevoId(), creadaEn: copia.exportadoEn, motivo, datos: copia });
    const todas = (await t.all('copias')).sort((a, b) => (a.creadaEn < b.creadaEn ? -1 : 1));
    for (const c of todas.slice(0, Math.max(0, todas.length - MAX_COPIAS))) await t.del('copias', c.id);
  });
}

export function validarArchivo(archivo) {
  if (!archivo || archivo.app !== 'armario-universitario' || !archivo.datos) {
    throw new ErrorArmario('El archivo no es una copia del armario.');
  }
  if (archivo.formato > VERSION_FORMATO) throw new ErrorArmario('La copia es de una versión más nueva de la app.');
  for (const a of SIN_COPIAS) {
    if (archivo.datos[a] && !Array.isArray(archivo.datos[a])) throw new ErrorArmario(`La sección ${a} del archivo no es válida.`);
  }
}

// Reemplaza todos los datos por los del archivo. Antes guarda una copia; si algo falla, no cambia nada.
export async function importar(db, archivo) {
  validarArchivo(archivo);
  await guardarCopia(db, 'Antes de importar un archivo');
  await transaccion(db, SIN_COPIAS, 'readwrite', async (t) => {
    for (const a of SIN_COPIAS) await t.clear(a);
    for (const a of SIN_COPIAS) for (const r of archivo.datos[a] || []) await t.add(a, r);
  });
}

export async function restaurarCopia(db, id) {
  const copia = await transaccion(db, ['copias'], 'readonly', (t) => t.get('copias', id));
  if (!copia) throw new ErrorArmario('La copia no existe.');
  await importar(db, copia.datos);
}

// Carga inicial: agrega prendas, pantalones y combinaciones que falten, sin tocar lo que ya existe.
export async function importarCargaInicial(db, carga) {
  if (!carga || carga.app !== 'armario-universitario' || carga.tipo !== 'carga-inicial') {
    throw new ErrorArmario('El archivo no es una carga inicial del armario.');
  }
  await guardarCopia(db, 'Antes de la carga inicial');
  return transaccion(db, ['prendas', 'opciones', 'combinaciones'], 'readwrite', async (t) => {
    const cuenta = { prendas: 0, pantalones: 0, combinaciones: 0 };
    const idPorNombre = new Map((await t.all('prendas')).map((p) => [`${p.parte}|${p.nombre}`, p.id]));
    for (const p of carga.prendas || []) {
      const k = `${p.parte}|${p.nombre}`;
      if (idPorNombre.has(k)) continue;
      const id = nuevoId();
      await t.add('prendas', {
        id, nombre: limpiarNombre(p.nombre), parte: p.parte, tipo: p.tipo || '', color: p.color || '#D8CEC4',
        color2: null, etiquetas: [], notas: '', foto: null, varianteOtro: false, activa: true, creadaEn: ahora(),
      });
      idPorNombre.set(k, id);
      cuenta.prendas += 1;
    }
    const opciones = await t.all('opciones');
    for (const o of carga.opciones || []) {
      if (opciones.some((x) => x.nombre === o.nombre || (o.esOtro && x.esOtro))) continue;
      const prendaId = o.esOtro ? null : idPorNombre.get(`inferior|${o.prenda}`);
      if (!o.esOtro && !prendaId) throw new ErrorArmario(`Falta la prenda del pantalón ${o.nombre}.`);
      await t.add('opciones', { id: nuevoId(), nombre: o.nombre, orden: o.orden, esOtro: Boolean(o.esOtro), prendaId, activa: true });
      cuenta.pantalones += 1;
    }
    for (const c of carga.combinaciones || []) {
      const inf = idPorNombre.get(`inferior|${c.inferior}`);
      const sup = idPorNombre.get(`superior|${c.superior}`);
      if (!inf || !sup) throw new ErrorArmario(`La combinación ${c.inferior} + ${c.superior} usa una prenda que no existe.`);
      if (await t.byIndex('combinaciones', 'par', `${inf}|${sup}`)) continue;
      await t.add('combinaciones', { id: nuevoId(), inferiorId: inf, superiorId: sup, estado: 'pendiente', origen: 'importada', notas: '', decididaEn: null, creadaEn: ahora() });
      cuenta.combinaciones += 1;
    }
    return cuenta;
  });
}

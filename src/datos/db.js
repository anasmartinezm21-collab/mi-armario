// Almacenamiento local con IndexedDB.
// Las reglas críticas se exigen también aquí con índices únicos:
//  - outfits.usoClave   = semestre|inferior|superior, solo cuando el outfit está utilizado
//  - outfits.fechaActiva = fecha, salvo que el outfit esté cancelado
//  - combinaciones.par  = inferior|superior
//  - prendas.nombreClave = parte|nombre
// IndexedDB no indexa registros sin valor en esa propiedad, así que los índices
// se comportan como índices únicos parciales.

export const NOMBRE_BD = 'armario-universitario';
export const VERSION_BD = 1;
export const ALMACENES = ['prendas', 'opciones', 'combinaciones', 'semestres', 'ciclos', 'outfits', 'rondas', 'copias', 'ajustes'];

export function abrir(idb = globalThis.indexedDB, nombre = NOMBRE_BD) {
  return new Promise((resolve, reject) => {
    const req = idb.open(nombre, VERSION_BD);
    req.onupgradeneeded = () => {
      const db = req.result;
      const prendas = db.createObjectStore('prendas', { keyPath: 'id' });
      prendas.createIndex('nombreClave', 'nombreClave', { unique: true });
      const opciones = db.createObjectStore('opciones', { keyPath: 'id' });
      opciones.createIndex('nombre', 'nombre', { unique: true });
      const comb = db.createObjectStore('combinaciones', { keyPath: 'id' });
      comb.createIndex('par', 'par', { unique: true });
      const sem = db.createObjectStore('semestres', { keyPath: 'id' });
      sem.createIndex('nombre', 'nombre', { unique: true });
      db.createObjectStore('ciclos', { keyPath: 'id' });
      const outfits = db.createObjectStore('outfits', { keyPath: 'id' });
      outfits.createIndex('usoClave', 'usoClave', { unique: true });
      outfits.createIndex('fechaActiva', 'fechaActiva', { unique: true });
      outfits.createIndex('semestreId', 'semestreId');
      db.createObjectStore('rondas', { keyPath: 'id' });
      db.createObjectStore('copias', { keyPath: 'id' });
      db.createObjectStore('ajustes', { keyPath: 'clave' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const nuevoId = () =>
  globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

// Campos derivados que alimentan los índices únicos.
export function prepararOutfit(o) {
  const r = { ...o };
  delete r.usoClave;
  delete r.fechaActiva;
  if (r.estado === 'utilizado' && r.inferiorId && r.superiorId) r.usoClave = `${r.semestreId}|${r.inferiorId}|${r.superiorId}`;
  if (r.estado !== 'cancelado') r.fechaActiva = r.fecha;
  return r;
}
export const prepararCombinacion = (c) => ({ ...c, par: `${c.inferiorId}|${c.superiorId}` });
export const prepararPrenda = (p) => ({ ...p, nombreClave: `${p.parte}|${p.nombre}` });

export function preparar(almacen, valor) {
  if (almacen === 'outfits') return prepararOutfit(valor);
  if (almacen === 'combinaciones') return prepararCombinacion(valor);
  if (almacen === 'prendas') return prepararPrenda(valor);
  return valor;
}

const promesa = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// Ejecuta fn dentro de una transacción; si algo falla, no se guarda nada.
export function transaccion(db, almacenes, modo, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(almacenes, modo);
    const st = Object.fromEntries(almacenes.map((a) => [a, tx.objectStore(a)]));
    const api = {
      get: (a, k) => promesa(st[a].get(k)),
      all: (a) => promesa(st[a].getAll()),
      put: (a, v) => promesa(st[a].put(preparar(a, v))),
      add: (a, v) => promesa(st[a].add(preparar(a, v))),
      del: (a, k) => promesa(st[a].delete(k)),
      clear: (a) => promesa(st[a].clear()),
      byIndex: (a, i, k) => promesa(st[a].index(i).get(k)),
    };
    let resultado;
    let errorPropio = null;
    Promise.resolve()
      .then(() => fn(api))
      .then((r) => {
        resultado = r;
      })
      .catch((e) => {
        errorPropio = e;
        try {
          tx.abort();
        } catch {
          /* ya abortada */
        }
      });
    tx.oncomplete = () => resolve(resultado);
    tx.onabort = () => reject(traducirError(errorPropio || tx.error));
    tx.onerror = (ev) => {
      ev.preventDefault?.();
    };
  });
}

export class ErrorArmario extends Error {}

export function traducirError(e) {
  if (e && e.name === 'ConstraintError') {
    return new ErrorArmario('No se guardó: el cambio rompe una regla (combinación repetida, nombre duplicado o dos outfits en la misma fecha).');
  }
  return e instanceof Error ? e : new ErrorArmario(String(e?.message || e || 'Error desconocido'));
}

export async function leerTodo(db) {
  return transaccion(db, ALMACENES, 'readonly', async (t) => {
    const r = {};
    for (const a of ALMACENES) r[a] = await t.all(a);
    return r;
  });
}

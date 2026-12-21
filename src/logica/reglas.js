// Reglas de distribución de pantalones dentro de un ciclo.
// Los grupos (jean, negro, blanco, verde) se deducen del nombre de la prenda inferior:
// no se guarda nada nuevo, así los datos existentes siguen sirviendo tal cual.
import { diasDelCiclo, sumarDias, diaSemana } from './fechas.js';

export const JEAN = 1;
export const NEGRO = 2;
export const BLANCO = 4;
export const VERDE = 8;

const PALABRAS = [
  [JEAN, ['jean', 'jeans']],
  [NEGRO, ['negro', 'negra', 'negros', 'negras']],
  [BLANCO, ['blanco', 'blanca', 'blancos', 'blancas']],
  [VERDE, ['verde', 'verdes']],
];

const GRUPO_NOMBRE = { [JEAN]: 'jeans', [NEGRO]: 'pantalones negros', [BLANCO]: 'pantalones blancos', [VERDE]: 'pantalones verdes' };

export const REGLAS = {
  1: 'Regla 1: no dos jeans en días consecutivos',
  2: 'Regla 2: no dos pantalones negros en días consecutivos',
  3: 'Regla 3: no dos pantalones blancos en días consecutivos',
  4: 'Regla 4: no dos pantalones verdes en días consecutivos',
  5: 'Regla 5: el blanco y el verde no van en la misma semana',
};
const REGLA_DE_GRUPO = { [JEAN]: 1, [NEGRO]: 2, [BLANCO]: 3, [VERDE]: 4 };
export const TODAS = [1, 2, 3, 4, 5];

const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Grupos de un nombre, como máscara de bits.
export function gruposDeNombre(nombre) {
  const palabras = normalizar(nombre).split(/[^a-z0-9]+/);
  let g = 0;
  for (const [bit, lista] of PALABRAS) if (palabras.some((p) => lista.includes(p))) g |= bit;
  return g;
}

/**
 * Grupos de un día. Solo cuentan las prendas inferiores: el pantalón fijo, o la variante
 * de "otro" (por ejemplo una falda negra). "Otro" sin especificar no tiene grupo.
 */
export function gruposDelDia(opcion, inferior) {
  if (!opcion) return 0;
  if (opcion.esOtro) return inferior && inferior.parte === 'inferior' ? gruposDeNombre(inferior.nombre) : 0;
  return gruposDeNombre(inferior && inferior.parte === 'inferior' ? inferior.nombre : opcion.nombre);
}

export const semanaDe = (fecha) => sumarDias(fecha, 1 - diaSemana(fecha)); // lunes de esa semana

// Reglas activas como máscaras: grupos que no pueden ir seguidos, y si aplica la regla 5.
export function mascaras(reglas = TODAS) {
  let seguidos = 0;
  for (const [bit, r] of Object.entries(REGLA_DE_GRUPO)) if (reglas.includes(r)) seguidos |= Number(bit);
  return { seguidos, semana: reglas.includes(5) };
}

// Reglas que rompe poner `g` junto a `vecino`.
export function reglasSeguidas(g, vecino, reglas = TODAS) {
  const comun = g & vecino & mascaras(reglas).seguidos;
  return Object.entries(REGLA_DE_GRUPO).filter(([bit]) => comun & Number(bit)).map(([, r]) => r);
}

// ¿Poner `g` en una semana que ya tiene `gruposSemana` rompe la regla 5?
export function rompeSemana(g, gruposSemana, reglas = TODAS) {
  if (!reglas.includes(5)) return false;
  return Boolean((g & BLANCO && gruposSemana & VERDE) || (g & VERDE && gruposSemana & BLANCO));
}

/**
 * Revisa una secuencia de días ya decidida.
 * @param {{fecha:string, grupos:number, nombre?:string}[]} dias  días de asistencia en orden
 * @param {{fecha:string, grupos:number, nombre?:string}|null} anterior  último día del ciclo anterior consecutivo
 * @returns {{regla:number, fechas:string[], texto:string}[]}
 */
export function revisarSecuencia(dias, anterior = null) {
  const orden = [...dias].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const res = [];
  const cadena = anterior ? [anterior, ...orden] : orden;
  for (let i = 1; i < cadena.length; i++) {
    const a = cadena[i - 1];
    const b = cadena[i];
    for (const r of reglasSeguidas(a.grupos, b.grupos)) {
      const bit = Number(Object.keys(REGLA_DE_GRUPO).find((k) => REGLA_DE_GRUPO[k] === r));
      res.push({ regla: r, fechas: [a.fecha, b.fecha], texto: `${REGLAS[r]}. ${a.nombre || a.fecha} y ${b.nombre || b.fecha} son ${GRUPO_NOMBRE[bit]} en días seguidos.` });
    }
  }
  const semanas = new Map();
  for (const d of orden) {
    const k = semanaDe(d.fecha);
    if (!semanas.has(k)) semanas.set(k, []);
    semanas.get(k).push(d);
  }
  for (const lista of semanas.values()) {
    const blancos = lista.filter((d) => d.grupos & BLANCO);
    const verdes = lista.filter((d) => d.grupos & VERDE);
    if (blancos.length && verdes.length) {
      res.push({
        regla: 5,
        fechas: [...blancos, ...verdes].map((d) => d.fecha),
        texto: `${REGLAS[5]}. ${blancos.map((d) => d.nombre || d.fecha).join(', ')} y ${verdes.map((d) => d.nombre || d.fecha).join(', ')} están en la misma semana.`,
      });
    }
  }
  return res;
}

/**
 * Último día del ciclo anterior, solo si el ciclo nuevo empieza justo después (ciclos consecutivos).
 * Devuelve el outfit planificado o utilizado de ese día, o null.
 */
export function outfitAnterior({ inicio, ciclos = [], outfits = [], semestreId, cicloId = null }) {
  if (!inicio) return null;
  for (const c of ciclos) {
    if (c.id === cicloId || c.semestreId !== semestreId || !c.inicio || c.inicio >= inicio) continue;
    const ultimo = diasDelCiclo(c.inicio).at(-1);
    let siguiente = sumarDias(ultimo, 1);
    while (diaSemana(siguiente) > 5) siguiente = sumarDias(siguiente, 1);
    if (siguiente !== inicio) continue;
    const suyos = outfits
      .filter((o) => o.cicloId === c.id && o.estado !== 'cancelado' && o.opcionId && o.fecha < inicio)
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    if (suyos.length) return suyos[0];
  }
  return null;
}

/**
 * Advertencias por día de una propuesta (por ejemplo, después de cambiar un pantalón a mano).
 * No bloquea nada: solo dice qué regla se incumple.
 * @returns {Map<string, string[]>} fecha → textos
 */
export function advertenciasPropuesta(dias, opcionPorId, prendaPorId, anterior = null) {
  // Un día sin pantalón separa a sus vecinos: no se puede saber qué llevarás.
  const lista = dias
    .map((d) => {
      const op = opcionPorId.get(d.opcionId);
      const inf = d.inferiorId ? prendaPorId.get(d.inferiorId) : null;
      return { fecha: d.fecha, grupos: gruposDelDia(op, inf), nombre: op?.esOtro && inf ? inf.nombre : op?.nombre || '' };
    });
  const res = new Map();
  for (const inf of revisarSecuencia(lista, anterior)) {
    for (const f of inf.fechas) {
      if (!res.has(f)) res.set(f, []);
      res.get(f).push(inf.texto);
    }
  }
  return res;
}

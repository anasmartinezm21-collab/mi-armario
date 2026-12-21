import { abrir, leerTodo, ErrorArmario } from '../datos/db.js';
import * as R from '../datos/repositorio.js';
import { generarCiclo } from '../logica/generador.js';
import { advertenciasPropuesta } from '../logica/reglas.js';
import { clave } from '../logica/controles.js';
import { hoyLocal, diasDelCiclo, sumarDias, diaSemana, fechaLarga, fechaCorta } from '../logica/fechas.js';
import { crearContexto } from './contexto.js';
import { esc, opcionesSelect, siluetaSuperior, siluetaInferior, TIPOS_SUPERIOR, TIPOS_INFERIOR } from './componentes.js';
import { vistaHoy, capital } from './vistas/hoy.js';
import { vistaPlan, superioresPosibles } from './vistas/plan.js';
import { vistaArmario } from './vistas/armario.js';
import { vistaCombinar } from './vistas/combinar.js';
import { vistaMas } from './vistas/mas.js';

const S = {
  db: null,
  datos: null,
  ui: { plan: { modo: 'resumen' }, armario: {}, combinar: {}, mas: {} },
};

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const principal = () => $('#principal');
const hoja = () => $('#hoja');

// ---------- Arranque ----------

export async function iniciar() {
  try {
    S.db = await abrir();
  } catch (e) {
    principal().innerHTML = `<div class="vacio"><p class="vacio-t">No se pudo abrir el almacenamiento</p><p>${esc(e.message)}. Revisa que el navegador no esté en modo privado.</p></div>`;
    return;
  }
  await R.asegurarRonda(S.db);
  await R.actualizarPendientes(S.db, hoyLocal());
  S.ui.ultimaExportacion = await R.leerAjuste(S.db, 'ultimaExportacion');
  if (navigator.storage?.persist) {
    try {
      S.ui.persistente = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    } catch {
      S.ui.persistente = null;
    }
  }
  document.addEventListener('click', alHacerClic);
  document.addEventListener('change', alCambiar);
  document.addEventListener('input', alEscribir);
  document.addEventListener('submit', alEnviar);
  window.addEventListener('hashchange', () => render());
  await recargar();
}

async function recargar() {
  S.datos = await leerTodo(S.db);
  render();
}

function ruta() {
  const h = location.hash.replace(/^#\/?/, '') || 'hoy';
  const [seccion, sub] = h.split('/');
  return { seccion, sub };
}

let enfoque = null;
function render() {
  const { seccion, sub } = ruta();
  const ctx = crearContexto(S.datos, hoyLocal(), S.ui);
  S.ctx = ctx;
  let html;
  if (!ctx.semestre) html = vistaBienvenida(ctx);
  else if (seccion === 'plan') html = vistaPlan(ctx);
  else if (seccion === 'armario') html = vistaArmario(ctx, sub || 'pantalones');
  else if (seccion === 'combinar') html = vistaCombinar(ctx, sub || 'revisar');
  else if (seccion === 'mas') html = vistaMas(ctx, sub || 'historial');
  else html = vistaHoy(ctx);
  principal().innerHTML = html;
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('activa', a.dataset.seccion === (ctx.semestre ? seccion : '')));
  document.body.classList.toggle('sin-nav', !ctx.semestre);
  if (enfoque) {
    const el = principal().querySelector(`[data-cambio="${enfoque.cambio}"]`);
    if (el) {
      el.focus();
      if (enfoque.pos != null && el.setSelectionRange) el.setSelectionRange(enfoque.pos, enfoque.pos);
    }
    enfoque = null;
  }
}

function vistaBienvenida(ctx) {
  const tienePrendas = ctx.datos.prendas.length > 0;
  return `
  <header class="cab"><p class="sobre">Bienvenida</p><h1>Tu armario universitario</h1></header>
  <p class="nota">Todo se guarda en este dispositivo y funciona sin conexión. Nada se envía a internet.</p>
  <section class="seccion">
    <h2>1. Tu inventario ${tienePrendas ? '· listo' : ''}</h2>
    ${tienePrendas
      ? `<p class="nota">${ctx.datos.prendas.filter((p) => p.parte === 'superior').length} prendas superiores y ${ctx.datos.opciones.length} opciones de pantalón cargadas.</p>`
      : `<p class="nota">Importa tu archivo de carga inicial o empieza con el armario vacío.</p>
         <div class="fila-btn"><label class="btn archivo">Importar carga inicial<input type="file" accept="application/json,.json" data-cambio="importarCarga"></label>
         <label class="btn sec archivo">Restaurar una copia<input type="file" accept="application/json,.json" data-cambio="importarArchivo"></label>
         <button class="btn sec" data-a="empezarVacio">Empezar vacío</button></div>`}
  </section>
  <section class="seccion">
    <h2>2. Tu semestre</h2>
    ${formSemestre({})}
  </section>`;
}

function formSemestre(s) {
  const a = new Date().getFullYear();
  return `<form class="formulario" data-f="semestre">
    ${s.id ? `<input type="hidden" name="id" value="${esc(s.id)}">` : ''}
    <label>Nombre <input name="nombre" required value="${esc(s.nombre || `${a}-${new Date().getMonth() < 6 ? 1 : 2}`)}"></label>
    <label>Inicio <input type="date" name="inicio" required value="${esc(s.inicio || hoyLocal())}"></label>
    <label>Fin (opcional) <input type="date" name="fin" value="${esc(s.fin || '')}"></label>
    <button class="btn" type="submit">${s.id ? 'Guardar' : 'Empezar el semestre'}</button>
  </form>`;
}

// ---------- Mensajes ----------

let temporizador;
function avisar(texto, tipo = 'ok') {
  const t = $('#aviso');
  t.textContent = texto;
  t.className = `toast ${tipo} visible`;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => t.classList.remove('visible'), tipo === 'error' ? 6000 : 3000);
}

async function seguro(fn, exito) {
  try {
    const r = await fn();
    await recargar();
    if (exito) avisar(typeof exito === 'function' ? exito(r) : exito);
    return r;
  } catch (e) {
    console.error(e);
    avisar(e instanceof ErrorArmario ? e.message : `Algo falló: ${e.message}`, 'error');
    await recargar();
    return undefined;
  }
}

function abrirHoja(html) {
  const h = hoja();
  h.innerHTML = `<div class="hoja-cont">${html}</div>`;
  if (!h.open) h.showModal();
  const primero = h.querySelector('input:not([type=hidden]),select,textarea,button');
  primero?.focus();
}
function cerrarHoja() {
  if (hoja().open) hoja().close();
}

function confirmar(titulo, texto, boton = 'Confirmar') {
  return new Promise((resolve) => {
    abrirHoja(`<h2>${esc(titulo)}</h2><p class="nota">${esc(texto)}</p><div class="fila-btn"><button class="btn sec" data-a="hojaNo">Cancelar</button><button class="btn" data-a="hojaSi">${esc(boton)}</button></div>`);
    S.respuestaHoja = (v) => {
      S.respuestaHoja = null;
      cerrarHoja();
      resolve(v);
    };
  });
}

// ---------- Clics ----------

const acciones = {
  hojaSi: () => S.respuestaHoja?.(true),
  hojaNo: () => S.respuestaHoja?.(false),
  cerrarHoja: () => cerrarHoja(),

  empezarVacio: () => seguro(() => R.asegurarOtro(S.db), 'Listo. Agrega tus prendas cuando quieras.'),

  usar: async ({ id }) => {
    const o = S.datos.outfits.find((x) => x.id === id);
    if (!o.superiorId) return editarOutfit(o, 'utilizado');
    await seguro(() => R.guardarOutfit(S.db, { id, estado: 'utilizado' }), 'Registrado. Tus historiales se actualizaron.');
  },
  editarOutfit: ({ id }) => editarOutfit(S.datos.outfits.find((x) => x.id === id)),
  registrarManual: ({ fecha }) => editarOutfit({ fecha, estado: 'utilizado', semestreId: S.ctx.semestre.id }),

  // Plan
  nuevoCiclo: () => {
    const ultimo = S.ctx.outfitsSem.filter((o) => o.estado !== 'cancelado').map((o) => o.fecha).sort().pop();
    let inicio = ultimo && ultimo >= S.ctx.hoy ? sumarDias(ultimo, 1) : S.ctx.hoy;
    while (diaSemana(inicio) !== 1) inicio = sumarDias(inicio, 1);
    if (inicio < S.ctx.semestre.inicio) inicio = S.ctx.semestre.inicio;
    S.ui.plan = { modo: 'nuevo', borrador: nuevoBorrador(inicio) };
    render();
  },
  cancelarBorrador: () => {
    S.ui.plan = { modo: 'resumen' };
    render();
  },
  volverBorrador: () => {
    S.ui.plan.modo = 'nuevo';
    render();
  },
  quitarReserva: ({ i }) => {
    S.ui.plan.borrador.reservas.splice(Number(i), 1);
    render();
  },
  agregarReserva: () => hojaReserva({}),
  generar: () => generar(),
  aceptarPropuesta: async () => {
    const { borrador, propuesta } = S.ui.plan;
    const sinPrenda = propuesta.dias.filter((d) => d.opcionId && !d.superiorId).length;
    if (sinPrenda && !(await confirmar('Hay días sin prenda superior', `${sinPrenda} días quedarán con el pantalón asignado y la prenda por elegir. Podrás completarlos después.`, 'Aceptar igual'))) return;
    const n = S.ctx.ciclos.length + 1;
    const ok = await seguro(() => R.aceptarPropuesta(S.db, {
      semestreId: S.ctx.semestre.id, nombre: `Ciclo ${n}`, inicio: borrador.inicio,
      config: { excluidos: borrador.excluidos, permitirRepetir: borrador.permitirRepetir, dias: borrador.dias },
      reservas: borrador.reservas, dias: propuesta.dias,
    }), 'Ciclo guardado. Lo verás en Hoy y en tu plan.');
    if (ok) {
      S.ui.plan = { modo: 'resumen' };
      render();
    }
  },
  deshacerCiclo: async ({ id }) => {
    if (!(await confirmar('¿Quitar los días no usados?', 'Se borran los días planificados de este ciclo que no marcaste como utilizados. Lo utilizado se conserva. Se guarda una copia antes.', 'Quitar'))) return;
    await seguro(() => R.deshacerCiclo(S.db, id), 'Listo. Puedes crear un ciclo nuevo.');
  },

  // Armario
  filtroComb: ({ v }) => {
    S.ui.armario.filtroComb = v;
    render();
  },
  elegirDia: ({ v }) => {
    S.ui.armario.dia = Number(v);
    render();
  },
  nuevaPrenda: () => hojaPrenda({ parte: 'superior' }),
  editarPrenda: ({ id }) => hojaPrenda(S.ctx.prenda.get(id)),
  nuevaVariante: () => hojaPrenda({ parte: 'inferior', varianteOtro: true, tipo: 'falda' }),
  nuevoPantalon: () => hojaPantalon({}),
  editarPantalon: ({ id }) => hojaPantalon(S.ctx.opcion.get(id)),
  eliminarPrenda: async ({ id }) => {
    const p = S.ctx.prenda.get(id);
    if (!(await confirmar(`¿Eliminar "${p.nombre}"?`, 'Se borra la prenda y sus combinaciones. Se guarda una copia antes. Si ya la usaste, no se puede eliminar: archívala.', 'Eliminar'))) return;
    await seguro(() => R.eliminarPrenda(S.db, id), 'Prenda eliminada.');
  },
  reiniciarRonda: async () => {
    if (!(await confirmar('¿Reiniciar la ronda?', 'Todas las prendas superiores vuelven a contar como pendientes en la ronda. El historial no se borra.', 'Reiniciar'))) return;
    await seguro(() => R.reiniciarRonda(S.db, 'manual'), 'Ronda reiniciada.');
  },
  agregarALista: ({ inf }) => hojaAgregarLista(inf),
  nuevaCombinacion: () => hojaAgregarLista(null),
  estadoComb: ({ id, v }) => seguro(() => R.cambiarEstadoCombinacion(S.db, id, v), v === 'aprobada' ? 'Aprobada: ya puede usarse en el planificador.' : v === 'descartada' ? 'Descartada: no volverá a sugerirse.' : 'Vuelve a quedar por revisar.'),
  saltarComb: ({ id }) => {
    S.ui.combinar.saltadas = [...(S.ui.combinar.saltadas || []), id];
    render();
  },
  copiarPrompt: async () => {
    const texto = textoParaClaude();
    try {
      await navigator.clipboard.writeText(texto);
      avisar('Texto copiado. Pégalo en Claude.');
    } catch {
      abrirHoja(`<h2>Copia este texto</h2><textarea rows="12" readonly>${esc(texto)}</textarea><div class="fila-btn"><button class="btn" data-a="cerrarHoja">Listo</button></div>`);
    }
  },

  // Más
  exportar: () => exportarJSON(),
  exportarCSV: () => exportarHistorialCSV(),
  exportarInventarioCSV: () => exportarInventarioCSV(),
  descargarCopia: ({ id }) => {
    const c = S.datos.copias.find((x) => x.id === id);
    descargar(`armario-copia-${c.creadaEn.slice(0, 10)}.json`, JSON.stringify(c.datos, null, 2), 'application/json');
  },
  restaurarCopia: async ({ id }) => {
    if (!(await confirmar('¿Restaurar esta copia?', 'Tus datos actuales se reemplazan por los de la copia. Antes se guarda otra copia de lo actual.', 'Restaurar'))) return;
    await seguro(() => R.restaurarCopia(S.db, id), 'Copia restaurada.');
  },
  nuevoSemestre: () => abrirHoja(`<h2>Empezar un semestre nuevo</h2><p class="nota">Tu inventario y tu catálogo se conservan. Las combinaciones usadas y el historial por día empiezan de cero. Se guarda una copia antes.</p>${formSemestre({ nombre: '' })}<button class="btn sec" data-a="cerrarHoja">Cancelar</button>`),
  editarSemestre: ({ id }) => abrirHoja(`<h2>Editar semestre</h2>${formSemestre(S.datos.semestres.find((s) => s.id === id))}<button class="btn sec" data-a="cerrarHoja">Cancelar</button>`),
  activarSemestre: async ({ id }) => {
    if (!(await confirmar('¿Activar este semestre?', 'Las reglas y el plan pasarán a usar este semestre. No se borra nada.', 'Activar'))) return;
    await seguro(() => R.activarSemestre(S.db, id), 'Semestre activado.');
  },
};

async function alHacerClic(ev) {
  const el = ev.target.closest('[data-a]');
  if (!el) return;
  const fn = acciones[el.dataset.a];
  if (!fn) return;
  ev.preventDefault();
  await fn({ ...el.dataset }, el);
}

// ---------- Cambios en controles ----------

const cambios = {
  borradorDia: (el) => {
    S.ui.plan.borrador.dias[Number(el.dataset.i)].incluido = el.checked;
    render();
  },
  borradorExcluir: (el) => {
    const b = S.ui.plan.borrador;
    b.excluidos = el.checked ? b.excluidos.filter((x) => x !== el.dataset.id) : [...b.excluidos, el.dataset.id];
    render();
  },
  borradorRepetir: (el) => {
    S.ui.plan.borrador.permitirRepetir = el.checked;
  },
  propPantalon: (el) => {
    const d = S.ui.plan.propuesta.dias[Number(el.dataset.i)];
    const op = S.ctx.opcion.get(el.value);
    d.opcionId = el.value || null;
    d.inferiorId = op ? (op.esOtro ? null : op.prendaId) : null;
    d.superiorId = null;
    d.problema = null;
    d.motivo = 'Cambiado por ti.';
    revisarReglasPropuesta();
    render();
  },
  propVariante: (el) => {
    const d = S.ui.plan.propuesta.dias[Number(el.dataset.i)];
    d.inferiorId = el.value || null;
    d.superiorId = null;
    revisarReglasPropuesta();
    render();
  },
  propSuperior: (el) => {
    const d = S.ui.plan.propuesta.dias[Number(el.dataset.i)];
    d.superiorId = el.value || null;
    if (d.superiorId) d.problema = null;
    render();
  },
  filtroRevisar: (el) => {
    S.ui.combinar.inferior = el.value;
    render();
  },
  catInferior: (el) => {
    S.ui.combinar.cat = { ...catFiltro(), inferior: el.value };
    render();
  },
  catEstado: (el) => {
    S.ui.combinar.cat = { ...catFiltro(), estado: el.value };
    render();
  },
  ideasInferior: (el) => {
    S.ui.combinar.ideasInferior = el.value;
  },
  ideasModo: (el) => {
    S.ui.combinar.ideasModo = el.value;
  },
  filtroPrendaTipo: (el) => {
    S.ui.armario.prendas = { ...prendasFiltro(), tipo: el.value };
    render();
  },
  filtroPrendaEstado: (el) => {
    S.ui.armario.prendas = { ...prendasFiltro(), estado: el.value };
    render();
  },
  masSemestre: (el) => {
    S.ui.mas.semestre = el.value;
    render();
  },
  masEstado: (el) => {
    S.ui.mas.estado = el.value;
    render();
  },
  importarArchivo: async (el) => {
    const archivo = await leerArchivoJSON(el);
    if (!archivo) return;
    if (S.datos.prendas.length && !(await confirmar('¿Reemplazar todos tus datos?', 'La copia importada reemplaza todo lo que hay en este dispositivo. Antes se guarda una copia interna de lo actual.', 'Importar'))) return;
    await seguro(() => R.importar(S.db, archivo), 'Copia importada.');
  },
  importarCarga: async (el) => {
    const archivo = await leerArchivoJSON(el);
    if (!archivo) return;
    await seguro(async () => {
      const r = await R.importarCargaInicial(S.db, archivo);
      await R.asegurarOtro(S.db);
      return r;
    }, (r) => `Carga inicial lista: ${r.prendas} prendas (incluidos los pantalones), ${r.pantalones} opciones de pantalón y ${r.combinaciones} combinaciones por revisar.`);
  },
  hojaOutfitPantalon: () => refrescarHojaOutfit(),
  hojaListaBuscar: (el) => filtrarHojaLista(el.value),
  hojaListaInferior: () => refrescarHojaLista(),
  hojaReservaPantalon: () => refrescarHojaReserva(),
  fotoPrenda: (el) => cargarFoto(el),
};

const textos = {
  buscarPrenda: (el) => {
    S.ui.armario.prendas = { ...prendasFiltro(), q: el.value };
  },
  catBuscar: (el) => {
    S.ui.combinar.cat = { ...catFiltro(), q: el.value };
  },
};

function catFiltro() {
  return S.ui.combinar.cat || { inferior: '', estado: 'aprobada', q: '' };
}
function prendasFiltro() {
  return S.ui.armario.prendas || { q: '', tipo: '', estado: 'activas' };
}

async function alCambiar(ev) {
  const el = ev.target.closest('[data-cambio]');
  if (!el || !cambios[el.dataset.cambio]) return;
  await cambios[el.dataset.cambio](el);
}

let esperaTexto;
function alEscribir(ev) {
  const el = ev.target.closest('[data-cambio]');
  if (!el) return;
  if (textos[el.dataset.cambio]) {
    textos[el.dataset.cambio](el);
    clearTimeout(esperaTexto);
    esperaTexto = setTimeout(() => {
      enfoque = { cambio: el.dataset.cambio, pos: el.selectionStart };
      render();
    }, 200);
  } else if (el.dataset.cambio === 'hojaListaBuscar') {
    filtrarHojaLista(el.value);
  }
}

// ---------- Formularios ----------

const formularios = {
  semestre: async (f) => {
    const datos = { nombre: f.get('nombre'), inicio: f.get('inicio'), fin: f.get('fin') || null };
    const id = f.get('id');
    const ok = await seguro(() => (id ? R.editarSemestre(S.db, id, datos) : R.crearSemestre(S.db, datos)), id ? 'Semestre guardado.' : 'Semestre listo. ¡A planificar!');
    if (ok !== undefined || id) cerrarHoja();
  },
  borradorInicio: (f) => {
    const inicio = f.get('inicio');
    S.ui.plan.borrador = { ...S.ui.plan.borrador, ...nuevoBorrador(inicio, S.ui.plan.borrador) };
    render();
  },
  outfit: async (f) => {
    const datos = {
      id: f.get('id') || undefined,
      semestreId: S.ctx.semestre.id,
      fecha: f.get('fecha'),
      opcionId: f.get('opcionId'),
      inferiorId: f.get('inferiorId') || null,
      superiorId: f.get('superiorId') || null,
      estado: f.get('estado'),
      motivo: f.get('motivo') || '',
    };
    if (datos.id) {
      const previo = S.datos.outfits.find((o) => o.id === datos.id);
      datos.semestreId = previo.semestreId;
    }
    const r = await seguro(() => R.guardarOutfit(S.db, datos), datos.estado === 'utilizado' ? 'Registrado. Tus historiales se actualizaron.' : 'Guardado.');
    if (r) cerrarHoja();
  },
  prenda: async (f) => {
    const id = f.get('id');
    const datos = {
      nombre: f.get('nombre'),
      tipo: f.get('tipo'),
      color: f.get('color'),
      color2: f.get('usarColor2') ? f.get('color2') : null,
      notas: f.get('notas') || '',
      activa: f.get('activa') === 'on',
    };
    const foto = hoja().querySelector('[name=foto]')?.dataset.valor;
    if (foto !== undefined) datos.foto = foto || null;
    let ok;
    if (id) ok = await seguro(() => R.editarPrenda(S.db, id, datos).then(() => true), 'Prenda guardada.');
    else ok = await seguro(() => R.agregarPrenda(S.db, { ...datos, parte: f.get('parte'), varianteOtro: f.get('varianteOtro') === 'true' }), 'Prenda agregada.');
    if (ok) cerrarHoja();
  },
  pantalon: async (f) => {
    const id = f.get('id');
    const datos = { nombre: f.get('nombre'), color: f.get('color'), activa: f.get('activa') === 'on' };
    const ok = id
      ? await seguro(() => R.editarOpcion(S.db, id, datos).then(() => true), 'Pantalón guardado.')
      : await seguro(() => R.agregarPantalon(S.db, datos).then(() => true), 'Pantalón agregado.');
    if (ok) cerrarHoja();
  },
  agregarLista: async (f) => {
    const inf = f.get('inferiorId');
    const ids = f.getAll('sup');
    if (!inf || !ids.length) return avisar('Elige el pantalón y al menos una prenda.', 'error');
    const estado = f.get('estado');
    const r = await seguro(() => R.agregarCombinaciones(S.db, inf, ids, { estado, origen: 'manual' }), (x) => `${x.nuevas} combinaciones agregadas${x.existentes ? `, ${x.existentes} ya existían` : ''}.`);
    if (r) cerrarHoja();
  },
  reserva: (f) => {
    const r = { fecha: f.get('fecha'), opcionId: f.get('opcionId'), inferiorId: f.get('inferiorId') || null, superiorId: f.get('superiorId') || null, motivo: f.get('motivo') || '' };
    const op = S.ctx.opcion.get(r.opcionId);
    if (!op.esOtro) r.inferiorId = op.prendaId;
    const b = S.ui.plan.borrador;
    if (b.reservas.some((x) => x.fecha === r.fecha)) return avisar('Ya hay una reserva ese día.', 'error');
    b.reservas.push(r);
    cerrarHoja();
    render();
  },
  importarIdeas: async (f) => importarIdeas(f.get('respuesta')),
  filtroPrendas: () => {},
  nada: () => {},
};

async function alEnviar(ev) {
  const form = ev.target.closest('form[data-f]');
  if (!form) return;
  ev.preventDefault();
  await formularios[form.dataset.f]?.(new FormData(form), form);
}

// ---------- Plan: borrador y generación ----------

function nuevoBorrador(inicio, previo) {
  return {
    inicio,
    dias: diasDelCiclo(inicio).map((fecha) => ({ fecha, incluido: true })),
    excluidos: previo?.excluidos || [],
    permitirRepetir: previo?.permitirRepetir || false,
    reservas: previo?.reservas?.filter((r) => r.fecha >= inicio) || [],
  };
}

function generar() {
  const b = S.ui.plan.borrador;
  const ctx = S.ctx;
  const dias = b.dias.filter((d) => d.incluido).map((d) => d.fecha);
  const fuera = dias.filter((d) => d < ctx.semestre.inicio || (ctx.semestre.fin && d > ctx.semestre.fin));
  if (fuera.length) return avisar('Hay días fuera de las fechas del semestre. Ajusta el inicio del ciclo o las fechas del semestre.', 'error');
  const ocupados = new Set(ctx.datos.outfits.filter((o) => o.estado !== 'cancelado').map((o) => o.fecha));
  const conflicto = dias.filter((d) => ocupados.has(d));
  if (conflicto.length) return avisar(`Ya tienes outfits el ${conflicto.map(fechaCorta).join(', ')}. Elige otro inicio o quita los días no usados del ciclo anterior.`, 'error');
  const otro = ctx.opciones.find((o) => o.esOtro);
  const r = generarCiclo({
    dias,
    opciones: ctx.datos.opciones,
    prendas: ctx.datos.prendas,
    combinaciones: ctx.datos.combinaciones,
    outfits: ctx.datos.outfits,
    semestreId: ctx.semestre.id,
    config: { excluidos: b.excluidos, usarOtro: otro ? !b.excluidos.includes(otro.id) : false, permitirRepetir: b.permitirRepetir },
    reservas: b.reservas,
    ronda: ctx.ronda,
    hoy: ctx.hoy,
    inicio: b.inicio,
    ciclos: ctx.ciclos,
  });
  S.ui.plan.propuesta = r;
  S.ui.plan.modo = 'propuesta';
  render();
  window.scrollTo(0, 0);
}

// Reglas de distribución: al cambiar un pantalón a mano se avisa qué regla se rompe, sin bloquear.
function revisarReglasPropuesta() {
  const p = S.ui.plan.propuesta;
  const adv = advertenciasPropuesta(p.dias, S.ctx.opcion, S.ctx.prenda, p.anterior || null);
  for (const d of p.dias) d.advertencias = adv.get(d.fecha) || [];
}

function hojaReserva() {
  const b = S.ui.plan.borrador;
  const dias = b.dias.filter((d) => d.incluido && !b.reservas.some((r) => r.fecha === d.fecha));
  abrirHoja(`<h2>Reservar un outfit</h2>
  <form class="formulario" data-f="reserva" id="formReserva">
    <label>Fecha <select name="fecha">${dias.map((d) => `<option value="${d.fecha}">${esc(capital(fechaLarga(d.fecha)))}</option>`).join('')}</select></label>
    <label>Pantalón <select name="opcionId" data-cambio="hojaReservaPantalon">${opcionesSelect(S.ctx.opciones.filter((o) => o.activa), S.ctx.opciones[0]?.id)}</select></label>
    <div id="reservaDinamico"></div>
    <label>Motivo (opcional) <input name="motivo" placeholder="Por ejemplo: presentación"></label>
    <div class="fila-btn"><button type="button" class="btn sec" data-a="cerrarHoja">Cancelar</button><button class="btn" type="submit">Reservar</button></div>
  </form>`);
  refrescarHojaReserva();
}

function refrescarHojaReserva() {
  const form = $('#formReserva');
  const op = S.ctx.opcion.get(form.opcionId.value);
  const cont = $('#reservaDinamico');
  const varianteSel = form.inferiorId?.value || '';
  const infId = op.esOtro ? varianteSel || null : op.prendaId;
  const ocupadas = new Set([...S.ctx.usadasSem, ...S.ctx.datos.outfits.filter((o) => o.semestreId === S.ctx.semestre.id && o.estado !== 'cancelado' && o.inferiorId && o.superiorId).map((o) => clave(o.inferiorId, o.superiorId))]);
  const posibles = infId
    ? S.ctx.datos.combinaciones.filter((c) => c.inferiorId === infId && c.estado === 'aprobada' && !ocupadas.has(clave(c.inferiorId, c.superiorId))).map((c) => S.ctx.prenda.get(c.superiorId)).filter((p) => p?.activa)
    : S.ctx.superiores.filter((p) => p.activa);
  cont.innerHTML = `
    ${op.esOtro ? `<label>Variante de "otro" <select name="inferiorId" data-cambio="hojaReservaPantalon">${opcionesSelect(S.ctx.variantesOtro.filter((v) => v.activa), varianteSel, { vacioTexto: 'Sin especificar' })}</select></label>` : ''}
    <label>Prenda superior <select name="superiorId">${opcionesSelect(posibles.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), '', { vacioTexto: posibles.length ? 'Elegir' : 'No hay combinaciones aprobadas disponibles' })}</select></label>
    <p class="nota">Solo aparecen combinaciones aprobadas y sin usar este semestre${op.esOtro && !infId ? ' (con "otro" sin especificar, cualquier prenda)' : ''}.</p>`;
}

// ---------- Hoja: outfit ----------

function editarOutfit(o, estadoForzado) {
  S.hojaOutfit = { ...o, estado: estadoForzado || o.estado };
  const nuevo = !o.id;
  abrirHoja(`<h2>${nuevo ? 'Registrar un outfit' : esc(capital(fechaLarga(o.fecha)))}</h2>
  <form class="formulario" data-f="outfit" id="formOutfit">
    ${o.id ? `<input type="hidden" name="id" value="${esc(o.id)}"><input type="hidden" name="fecha" value="${esc(o.fecha)}">` : `<label>Fecha <input type="date" name="fecha" required value="${esc(o.fecha)}" min="${esc(S.ctx.semestre.inicio)}" ${S.ctx.semestre.fin ? `max="${esc(S.ctx.semestre.fin)}"` : ''}></label>`}
    <label>Pantalón <select name="opcionId" data-cambio="hojaOutfitPantalon" required>${opcionesSelect(S.ctx.opciones.filter((x) => x.activa || x.id === o.opcionId), o.opcionId, { vacioTexto: 'Elegir' })}</select></label>
    <div id="outfitDinamico"></div>
    <fieldset class="estados"><legend>Estado</legend>
      ${['planificado', 'pendiente', 'utilizado', 'cancelado'].map((e) => `<label><input type="radio" name="estado" value="${e}" ${S.hojaOutfit.estado === e ? 'checked' : ''}> ${{ planificado: 'Planificado', pendiente: 'Pendiente', utilizado: 'Utilizado', cancelado: 'Cancelado' }[e]}</label>`).join('')}
    </fieldset>
    <label>Nota (opcional) <input name="motivo" value="${esc(o.motivo || '')}"></label>
    <div class="fila-btn"><button type="button" class="btn sec" data-a="cerrarHoja">Cancelar</button><button class="btn" type="submit">Guardar</button></div>
  </form>`);
  refrescarHojaOutfit();
}

function refrescarHojaOutfit() {
  const form = $('#formOutfit');
  if (!form) return;
  const op = S.ctx.opcion.get(form.opcionId.value);
  const cont = $('#outfitDinamico');
  const o = S.hojaOutfit;
  const varianteSel = form.inferiorId ? form.inferiorId.value : (op?.esOtro ? o.inferiorId || '' : '');
  const supSel = form.superiorId ? form.superiorId.value : o.superiorId || '';
  if (!op) {
    cont.innerHTML = '';
    return;
  }
  const infId = op.esOtro ? varianteSel || null : op.prendaId;
  const semId = o.semestreId || S.ctx.semestre.id;
  const usadas = new Map(S.datos.outfits.filter((x) => x.semestreId === semId && x.estado === 'utilizado' && x.id !== o.id && x.inferiorId === infId).map((x) => [x.superiorId, x.fecha]));
  const estados = new Map(S.datos.combinaciones.filter((c) => c.inferiorId === infId).map((c) => [c.superiorId, c.estado]));
  const lista = S.ctx.superiores.filter((p) => p.activa || p.id === supSel);
  const grupo = (titulo, items) => (items.length ? `<optgroup label="${esc(titulo)}">${items.map((p) => {
    const usada = infId && usadas.get(p.id);
    return `<option value="${p.id}" ${p.id === supSel ? 'selected' : ''} ${usada ? 'disabled' : ''}>${esc(p.nombre)}${usada ? ` (usada el ${fechaCorta(usada)})` : ''}</option>`;
  }).join('')}</optgroup>` : '');
  const aprobadas = lista.filter((p) => estados.get(p.id) === 'aprobada');
  const resto = lista.filter((p) => estados.get(p.id) !== 'aprobada' && estados.get(p.id) !== 'descartada');
  const descartadas = lista.filter((p) => estados.get(p.id) === 'descartada');
  cont.innerHTML = `
    ${op.esOtro ? `<label>Variante de "otro" <select name="inferiorId" data-cambio="hojaOutfitPantalon">${opcionesSelect(S.ctx.variantesOtro.filter((v) => v.activa || v.id === varianteSel), varianteSel, { vacioTexto: 'Sin especificar (no se controla)' })}</select></label>` : ''}
    <label>Prenda superior <select name="superiorId"><option value="">Por elegir</option>
      ${infId ? grupo('Aprobadas para este pantalón', aprobadas) + grupo('Otras prendas (se aprobará al usarla)', resto) + grupo('Descartadas', descartadas) : grupo('Prendas', lista)}
    </select></label>
    <div class="vista-previa">${siluetaSuperior(S.ctx.prenda.get(supSel), 60)}${siluetaInferior(infId ? S.ctx.prenda.get(infId) : null, 64, op.esOtro)}</div>
    <p class="nota">Las combinaciones ya usadas este semestre aparecen bloqueadas.</p>`;
  cont.querySelector('[name=superiorId]').addEventListener('change', (e) => {
    S.hojaOutfit.superiorId = e.target.value;
    cont.querySelector('.vista-previa').innerHTML = `${siluetaSuperior(S.ctx.prenda.get(e.target.value), 60)}${siluetaInferior(infId ? S.ctx.prenda.get(infId) : null, 64, op.esOtro)}`;
  });
}

// ---------- Hoja: prenda y pantalón ----------

const COLORES = ['#1F1F1F', '#FFFFFF', '#F3EBDD', '#D9C3A5', '#7B5640', '#9A9A9A', '#2F3E5C', '#5C7FA8', '#A9C3DE', '#3E5A3A', '#7FA37A', '#5E6B3F', '#E9B9C1', '#C04A4A', '#6E2639', '#7D5A94', '#E8C547', '#E9967A'];

function hojaPrenda(p) {
  const nuevo = !p.id;
  const tipos = p.parte === 'inferior' ? TIPOS_INFERIOR : TIPOS_SUPERIOR;
  abrirHoja(`<h2>${nuevo ? (p.varianteOtro ? 'Nueva variante de "otro"' : 'Nueva prenda') : 'Editar prenda'}</h2>
  <form class="formulario" data-f="prenda">
    ${p.id ? `<input type="hidden" name="id" value="${esc(p.id)}">` : `<input type="hidden" name="parte" value="${esc(p.parte)}"><input type="hidden" name="varianteOtro" value="${p.varianteOtro ? 'true' : 'false'}">`}
    <label>Nombre (tal como lo usas) <input name="nombre" required value="${esc(p.nombre || '')}" autocomplete="off"></label>
    <label>Tipo <select name="tipo">${tipos.map((t) => `<option ${p.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Color principal <input type="color" name="color" value="${esc(p.color || '#D8CEC4')}" list="paleta"></label>
    <datalist id="paleta">${COLORES.map((c) => `<option value="${c}">`).join('')}</datalist>
    <label class="interruptor"><input type="checkbox" name="usarColor2" ${p.color2 ? 'checked' : ''}> Tiene un segundo color</label>
    <label>Segundo color <input type="color" name="color2" value="${esc(p.color2 || '#FFFFFF')}" list="paleta"></label>
    <label>Foto propia (opcional) <input type="file" accept="image/*" name="foto" data-cambio="fotoPrenda"></label>
    ${p.foto ? `<div class="vista-previa"><img src="${esc(p.foto)}" alt="Foto actual" class="foto" style="width:80px;height:80px"><button type="button" class="enlace" data-a="quitarFoto">Quitar foto</button></div>` : ''}
    <label>Notas <textarea name="notas" rows="2">${esc(p.notas || '')}</textarea></label>
    <label class="interruptor"><input type="checkbox" name="activa" ${p.activa === false ? '' : 'checked'}> Activa (desmárcala para archivarla)</label>
    <div class="fila-btn">
      ${p.id ? `<button type="button" class="btn sec peligro" data-a="eliminarPrenda" data-id="${esc(p.id)}">Eliminar</button>` : ''}
      <button type="button" class="btn sec" data-a="cerrarHoja">Cancelar</button><button class="btn" type="submit">Guardar</button>
    </div>
  </form>`);
}

acciones.quitarFoto = (_, el) => {
  const input = hoja().querySelector('[name=foto]');
  input.dataset.valor = '';
  el.parentElement.remove();
};

async function cargarFoto(input) {
  const archivo = input.files?.[0];
  if (!archivo) return;
  const url = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const lado = 360;
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala);
      c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.8));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(archivo);
  }).catch(() => null);
  if (!url) return avisar('No se pudo leer la imagen.', 'error');
  input.dataset.valor = url;
  avisar('Foto lista. Guarda la prenda para conservarla.');
}

function hojaPantalon(op) {
  const inf = op.prendaId ? S.ctx.prenda.get(op.prendaId) : null;
  abrirHoja(`<h2>${op.id ? 'Editar pantalón' : 'Nuevo pantalón fijo'}</h2>
  <form class="formulario" data-f="pantalon">
    ${op.id ? `<input type="hidden" name="id" value="${esc(op.id)}">` : ''}
    <label>Nombre <input name="nombre" required value="${esc(op.nombre || '')}"></label>
    <label>Color <input type="color" name="color" value="${esc(inf?.color || '#5C7FA8')}"></label>
    <label class="interruptor"><input type="checkbox" name="activa" ${op.activa === false ? '' : 'checked'}> Activo</label>
    <div class="fila-btn"><button type="button" class="btn sec" data-a="cerrarHoja">Cancelar</button><button class="btn" type="submit">Guardar</button></div>
  </form>`);
}

// ---------- Hoja: agregar prendas a la lista de un pantalón ----------

function hojaAgregarLista(inferiorId) {
  const inferiores = [
    ...S.ctx.opciones.filter((o) => !o.esOtro && o.prendaId).map((o) => ({ id: o.prendaId, nombre: o.nombre })),
    ...S.ctx.variantesOtro.map((v) => ({ id: v.id, nombre: `otro · ${v.nombre}` })),
  ];
  abrirHoja(`<h2>Agregar prendas a una lista</h2>
  <form class="formulario" data-f="agregarLista" id="formLista">
    <label>Pantalón <select name="inferiorId" data-cambio="hojaListaInferior" required>${opcionesSelect(inferiores, inferiorId || '', { vacioTexto: 'Elegir' })}</select></label>
    <fieldset class="estados"><legend>Entran como</legend>
      <label><input type="radio" name="estado" value="pendiente" checked> Por revisar</label>
      <label><input type="radio" name="estado" value="aprobada"> Aprobadas</label>
    </fieldset>
    <input type="search" placeholder="Buscar prenda" aria-label="Buscar prenda" data-cambio="hojaListaBuscar">
    <div class="lista-check" id="listaCheck"></div>
    <div class="fila-btn"><button type="button" class="btn sec" data-a="marcarTodas">Marcar visibles</button><button type="button" class="btn sec" data-a="cerrarHoja">Cancelar</button><button class="btn" type="submit">Agregar</button></div>
  </form>`);
  refrescarHojaLista();
}

function refrescarHojaLista() {
  const form = $('#formLista');
  const inf = form.inferiorId.value;
  const existentes = new Set(S.datos.combinaciones.filter((c) => c.inferiorId === inf).map((c) => c.superiorId));
  const lista = S.ctx.superiores.filter((p) => p.activa && !existentes.has(p.id));
  $('#listaCheck').innerHTML = inf
    ? lista.length
      ? lista.map((p) => `<label class="check-prenda" data-nombre="${esc(p.nombre.toLowerCase())}"><input type="checkbox" name="sup" value="${p.id}">${siluetaSuperior(p, 26)}<span>${esc(p.nombre)}</span></label>`).join('')
      : '<p class="nota">Todas tus prendas activas ya están en la lista de este pantalón.</p>'
    : '<p class="nota">Elige primero el pantalón.</p>';
}

function filtrarHojaLista(q) {
  const t = q.trim().toLowerCase();
  hoja().querySelectorAll('.check-prenda').forEach((el) => {
    el.hidden = t && !el.dataset.nombre.includes(t);
  });
}

acciones.marcarTodas = () => {
  hoja().querySelectorAll('.check-prenda:not([hidden]) input').forEach((i) => {
    i.checked = true;
  });
};

// ---------- Ideas con Claude (manual, sin API) ----------

function textoParaClaude() {
  const ctx = S.ctx;
  const filtro = ctx.ui.combinar?.ideasInferior || '';
  const modo = ctx.ui.combinar?.ideasModo === 'nuevas' ? 'nuevas' : 'afines';
  const inferiores = [
    ...ctx.opciones.filter((o) => !o.esOtro && o.prendaId && o.activa).map((o) => ({ id: o.prendaId, nombre: o.nombre })),
    ...ctx.variantesOtro.filter((v) => v.activa).map((v) => ({ id: v.id, nombre: v.nombre })),
  ].filter((x) => !filtro || x.id === filtro);
  const sup = ctx.superiores.filter((p) => p.activa);
  const linea = (p) => `- ${p.nombre}${p.tipo ? ` (${p.tipo}` : ' ('}color ${p.color}${p.notas ? `, ${p.notas}` : ''})`;
  const lista = (estado, infId) => ctx.datos.combinaciones.filter((c) => c.inferiorId === infId && c.estado === estado).map((c) => ctx.nombreSup(c.superiorId));
  return `Eres mi asesora de moda. Quiero ideas de combinaciones de mi propio armario universitario.

REGLAS IMPORTANTES
- Usa solo prendas de las listas de abajo, con el nombre EXACTO, sin traducir, corregir ni completar abreviaturas.
- No propongas combinaciones que ya aparecen como aprobadas, descartadas o por revisar.
- ${modo === 'nuevas' ? 'Quiero ideas NUEVAS, fuera de lo que suelo aprobar: mezclas de color, textura o estilo que no he probado, pero que funcionen.' : 'Quiero ideas AFINES a mi estilo: parecidas a las combinaciones que ya aprobé.'}
- Da entre 5 y 10 ideas.
- Responde al final con una lista JSON, exactamente con este formato:
[{"pantalon": "nombre exacto", "superior": "nombre exacto", "motivo": "una frase"}]

PANTALONES
${inferiores.map((i) => {
    const p = ctx.prenda.get(i.id);
    return `- ${i.nombre} (color ${p?.color || ''})
  Aprobadas: ${lista('aprobada', i.id).join(', ') || 'ninguna'}
  Descartadas (no me gustan): ${lista('descartada', i.id).join(', ') || 'ninguna'}
  Por revisar: ${lista('pendiente', i.id).join(', ') || 'ninguna'}`;
  }).join('\n')}

PRENDAS SUPERIORES
${sup.map(linea).join('\n')}
`;
}

async function importarIdeas(texto) {
  const ctx = S.ctx;
  const ini = (texto || '').indexOf('[');
  const fin = (texto || '').lastIndexOf(']');
  let ideas;
  try {
    ideas = JSON.parse(texto.slice(ini, fin + 1));
    if (!Array.isArray(ideas)) throw new Error();
  } catch {
    return avisar('No encontré la lista JSON en la respuesta. Pide a Claude que la incluya con el formato indicado.', 'error');
  }
  const norm = (s) => String(s || '').trim();
  const porNombreInf = new Map();
  for (const o of ctx.opciones) if (!o.esOtro && o.prendaId) porNombreInf.set(norm(o.nombre), o.prendaId);
  for (const v of ctx.variantesOtro) {
    porNombreInf.set(norm(v.nombre), v.id);
    porNombreInf.set(`otro · ${norm(v.nombre)}`, v.id);
  }
  const porNombreSup = new Map(ctx.superiores.filter((p) => p.activa).map((p) => [norm(p.nombre), p.id]));
  const existentes = new Set(ctx.datos.combinaciones.map((c) => clave(c.inferiorId, c.superiorId)));
  const porInferior = new Map();
  const rechazadas = [];
  let repetidas = 0;
  for (const idea of ideas) {
    const inf = porNombreInf.get(norm(idea.pantalon));
    const sup = porNombreSup.get(norm(idea.superior));
    if (!inf || !sup) {
      rechazadas.push(`${idea.pantalon} + ${idea.superior}`);
      continue;
    }
    if (existentes.has(clave(inf, sup))) {
      repetidas += 1;
      continue;
    }
    existentes.add(clave(inf, sup));
    if (!porInferior.has(inf)) porInferior.set(inf, []);
    porInferior.get(inf).push({ id: sup, notas: norm(idea.motivo).slice(0, 300) });
  }
  let nuevas = 0;
  try {
    for (const [inf, items] of porInferior) nuevas += (await R.agregarCombinaciones(S.db, inf, items, { estado: 'pendiente', origen: 'ia' })).nuevas;
  } catch (e) {
    return avisar(e.message, 'error');
  }
  S.ui.combinar.resultadoIdeas = `${nuevas} ideas nuevas quedaron por revisar.${repetidas ? ` ${repetidas} ya existían (aprobadas, descartadas o pendientes) y se ignoraron.` : ''}${rechazadas.length ? ` Se rechazaron ${rechazadas.length} porque usan nombres que no están en tu armario: ${rechazadas.slice(0, 5).join('; ')}.` : ''}`;
  await recargar();
  if (nuevas) avisar('Ideas agregadas. Revísalas en la pestaña Revisar.');
}

// ---------- Exportar ----------

function descargar(nombre, contenido, tipo) {
  const blob = new Blob([contenido], { type: tipo });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

async function exportarJSON() {
  const archivo = await R.exportar(S.db);
  descargar(`armario-${hoyLocal()}.json`, JSON.stringify(archivo, null, 2), 'application/json');
  await R.guardarAjuste(S.db, 'ultimaExportacion', archivo.exportadoEn);
  S.ui.ultimaExportacion = archivo.exportadoEn;
  render();
  avisar('Copia descargada. Guárdala fuera de este dispositivo.');
}

const celda = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function exportarHistorialCSV() {
  const ctx = S.ctx;
  const sem = new Map(ctx.datos.semestres.map((s) => [s.id, s.nombre]));
  const filas = [['fecha', 'dia', 'semestre', 'pantalon', 'prenda_inferior', 'prenda_superior', 'estado', 'reservado', 'nota']];
  for (const o of [...ctx.datos.outfits].sort((a, b) => (a.fecha < b.fecha ? -1 : 1))) {
    filas.push([o.fecha, fechaLarga(o.fecha).split(' ')[0], sem.get(o.semestreId), ctx.opcion.get(o.opcionId)?.nombre, o.inferiorId ? ctx.prenda.get(o.inferiorId)?.nombre : '', o.superiorId ? ctx.nombreSup(o.superiorId) : '', o.estado, o.reservado ? 'sí' : 'no', o.motivo]);
  }
  descargar(`armario-historial-${hoyLocal()}.csv`, '\ufeff' + filas.map((f) => f.map(celda).join(',')).join('\n'), 'text/csv');
}

function exportarInventarioCSV() {
  const filas = [['nombre', 'parte', 'tipo', 'color', 'activa', 'variante_de_otro', 'notas']];
  for (const p of S.ctx.datos.prendas) filas.push([p.nombre, p.parte, p.tipo, p.color, p.activa ? 'sí' : 'no', p.varianteOtro ? 'sí' : 'no', p.notas]);
  descargar(`armario-inventario-${hoyLocal()}.csv`, '\ufeff' + filas.map((f) => f.map(celda).join(',')).join('\n'), 'text/csv');
}

async function leerArchivoJSON(input) {
  const f = input.files?.[0];
  input.value = '';
  if (!f) return null;
  try {
    return JSON.parse(await f.text());
  } catch {
    avisar('El archivo no es un JSON válido.', 'error');
    return null;
  }
}

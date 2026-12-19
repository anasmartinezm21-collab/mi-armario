import { esc, siluetaSuperior, siluetaInferior, etiqueta, vacio, barra, TIPOS_SUPERIOR } from '../componentes.js';
import { NOMBRES_DIA, NOMBRES_DIA_CORTO, textoSemanas, fechaCorta } from '../../logica/fechas.js';
import { clave } from '../../logica/controles.js';
import { capital } from './hoy.js';

export function vistaArmario(ctx, sub) {
  const pestanas = `
  <nav class="pestanas" aria-label="Secciones del armario">
    <a href="#/armario/pantalones" class="${sub === 'pantalones' ? 'activa' : ''}">Pantalones</a>
    <a href="#/armario/dias" class="${sub === 'dias' ? 'activa' : ''}">Días</a>
    <a href="#/armario/prendas" class="${sub === 'prendas' ? 'activa' : ''}">Prendas</a>
  </nav>`;
  if (sub === 'dias') return pestanas + vistaDias(ctx);
  if (sub === 'prendas') return pestanas + vistaPrendas(ctx);
  if (sub && sub.startsWith('pantalon:')) return vistaPantalon(ctx, sub.slice(9));
  return pestanas + vistaPantalones(ctx);
}

function vistaPantalones(ctx) {
  const rot = new Map(ctx.rotacion().map((r) => [r.opcion.id, r]));
  const ultimos = [1, 2, 3, 4, 5].map((d) => new Map(ctx.historialDia(d).filas.map((f) => [f.opcion.id, f])));
  return `
  <header class="cab"><p class="sobre">${esc(ctx.semestre.nombre)}</p><h1>Pantalones</h1></header>
  <div class="rejilla">
    ${ctx.opciones.map((op) => {
      const inf = op.prendaId ? ctx.prenda.get(op.prendaId) : null;
      const r = op.esOtro ? null : ctx.resumen(op.prendaId);
      const variantes = op.esOtro ? ctx.variantesOtro : [];
      const rt = rot.get(op.id);
      return `
      <a class="tarjeta-pant ${op.activa ? '' : 'archivada'}" href="#/armario/pantalon:${op.id}">
        <div class="tp-img">${siluetaInferior(inf, 74, op.esOtro)}</div>
        <div class="tp-txt">
          <h3>${esc(op.nombre)}</h3>
          ${!op.activa ? etiqueta('cancelado', 'Archivado') : rt ? etiqueta(rt.utilizado ? 'utilizado' : rt.planificado ? 'planificado' : 'aprobada', rt.utilizado ? 'Usado en el ciclo' : rt.planificado ? 'En el ciclo' : 'Libre en el ciclo') : ''}
          ${r ? `<p class="cifras"><span><b>${r.disponibles.length}</b> disponibles</span><span><b>${r.usadas.length}</b> usadas</span><span><b>${r.pendientes.length}</b> por revisar</span></p>` : `<p class="cifras"><span><b>${variantes.length}</b> variantes registradas</span></p>`}
          <p class="dias-mini">${[1, 2, 3, 4, 5].map((d, i) => {
            const f = ultimos[i].get(op.id);
            return `<span title="${NOMBRES_DIA[d]}: ${f?.ultimaFecha ? textoSemanas(f.diasSinUso) : 'sin usar este semestre'}" class="${f?.ultimaFecha ? 'usado' : ''}">${NOMBRES_DIA_CORTO[d].charAt(0).toUpperCase()}</span>`;
          }).join('')}</p>
        </div>
      </a>`;
    }).join('')}
  </div>
  <div class="fila-btn"><button class="btn sec" data-a="nuevoPantalon">Agregar pantalón</button></div>`;
}

function vistaPantalon(ctx, opId) {
  const op = ctx.opcion.get(opId);
  if (!op) return vacio('No encontrado', 'Ese pantalón no existe.');
  const filtro = ctx.ui.armario?.filtroComb || 'disponibles';
  if (op.esOtro) return vistaOtro(ctx, op);
  const inf = ctx.prenda.get(op.prendaId);
  const r = ctx.resumen(op.prendaId);
  const lista = r[filtro] || [];
  const nombres = { disponibles: 'Disponibles', usadas: 'Usadas', pendientes: 'Por revisar', descartadas: 'Descartadas', aprobadas: 'Todas las aprobadas' };
  const usadoEl = new Map(ctx.outfitsSem.filter((o) => o.estado === 'utilizado' && o.inferiorId === op.prendaId).map((o) => [o.superiorId, o.fecha]));
  return `
  <a class="volver" href="#/armario/pantalones">← Pantalones</a>
  <header class="cab cab-img">
    <div class="tp-img grande">${siluetaInferior(inf, 96)}</div>
    <div><p class="sobre">${op.activa ? 'Pantalón fijo' : 'Archivado'}</p><h1>${esc(op.nombre)}</h1>
      <button class="enlace" data-a="editarPantalon" data-id="${op.id}">Editar pantalón</button></div>
  </header>
  <div class="cifras-grandes">
    <div><b>${r.aprobadas.length}</b><span>aprobadas</span></div>
    <div><b>${r.usadas.length}</b><span>usadas este semestre</span></div>
    <div class="ok"><b>${r.disponibles.length}</b><span>disponibles</span></div>
  </div>
  <div class="chips filtros">
    ${Object.keys(nombres).map((k) => `<button class="chip ${filtro === k ? 'chip-activo' : ''}" data-a="filtroComb" data-v="${k}">${nombres[k]} (${r[k].length})</button>`).join('')}
  </div>
  <div class="lista">
    ${lista.length ? lista.map((c) => {
      const s = ctx.prenda.get(c.superiorId);
      const fecha = usadoEl.get(c.superiorId);
      return `<div class="fila">
        <span class="mini">${siluetaSuperior(s, 30)}</span>
        <div class="fila-txt"><b>${esc(s.nombre)}</b><span>${fecha ? `Usada el ${esc(fechaCorta(fecha))}` : c.origen === 'importada' ? 'De tu lista original' : c.origen === 'ia' ? 'Idea de Claude' : c.origen === 'uso' ? 'Registrada al usarla' : 'Creada por ti'}</span></div>
        <div class="fila-acc">${accionesCombinacion(c, fecha)}</div>
      </div>`;
    }).join('') : vacio('Nada por aquí', filtro === 'pendientes' ? 'No hay combinaciones por revisar para este pantalón.' : 'Agrega prendas a la lista de este pantalón.')}
  </div>
  <div class="fila-btn"><button class="btn sec" data-a="agregarALista" data-inf="${op.prendaId}">Agregar prendas a la lista</button></div>`;
}

export function accionesCombinacion(c, usada) {
  const b = (estado, texto) => `<button class="btn mini-btn ${estado === 'aprobada' ? '' : 'sec'}" data-a="estadoComb" data-id="${c.id}" data-v="${estado}">${texto}</button>`;
  if (c.estado === 'pendiente') return b('aprobada', 'Aprobar') + b('descartada', 'Descartar');
  if (c.estado === 'aprobada') return (usada ? etiqueta('utilizado', 'Usada') : '') + b('descartada', 'Descartar');
  return b('aprobada', 'Aprobar') + b('pendiente', 'Revisar');
}

function vistaOtro(ctx, op) {
  return `
  <a class="volver" href="#/armario/pantalones">← Pantalones</a>
  <header class="cab cab-img"><div class="tp-img grande">${siluetaInferior(null, 96, true)}</div>
    <div><p class="sobre">Opción especial</p><h1>${esc(op.nombre)}</h1></div></header>
  <p class="nota">"otro" puede ser una falda o cualquier pantalón distinto. Si registras una variante, sus combinaciones se controlan en el semestre. Si no especificas la prenda, no se controla nada.</p>
  <section class="seccion">
    <h2>Variantes registradas</h2>
    ${ctx.variantesOtro.length ? ctx.variantesOtro.map((v) => {
      const r = ctx.resumen(v.id);
      return `<div class="fila">${siluetaInferior(v, 34)}<div class="fila-txt"><b>${esc(v.nombre)}</b><span>${r.disponibles.length} disponibles · ${r.usadas.length} usadas · ${r.pendientes.length} por revisar</span></div>
      <div class="fila-acc"><button class="btn mini-btn sec" data-a="agregarALista" data-inf="${v.id}">Agregar prendas</button><button class="btn mini-btn sec" data-a="editarPrenda" data-id="${v.id}">Editar</button></div></div>`;
    }).join('') : vacio('Sin variantes', 'Agrega una cuando quieras controlar las combinaciones de una falda o pantalón concreto.')}
    <button class="btn sec" data-a="nuevaVariante">Agregar variante de "otro"</button>
  </section>`;
}

function vistaDias(ctx) {
  const d = ctx.ui.armario?.dia || 1;
  const h = ctx.historialDia(d);
  const max = Math.max(1, ...h.filas.map((f) => (f.diasSinUso ?? 0)));
  return `
  <header class="cab"><p class="sobre">Rotación por día · ${esc(ctx.semestre.nombre)}</p><h1>${capital(NOMBRES_DIA[d])}</h1></header>
  <div class="selector-dia" role="group" aria-label="Día de la semana">
    ${[1, 2, 3, 4, 5].map((x) => `<button class="${x === d ? 'activo' : ''}" data-a="elegirDia" data-v="${x}" aria-pressed="${x === d}">${capital(NOMBRES_DIA_CORTO[x])}</button>`).join('')}
  </div>
  <p class="nota">Ordenados por tiempo sin usarse un ${NOMBRES_DIA[d]} este semestre. Ronda del ${NOMBRES_DIA[d]}: ${h.pendientesRonda} pendientes, ${h.filas.length - h.pendientesRonda} usados${h.rondasCompletas ? ` · ${h.rondasCompletas} rondas completas` : ''}.</p>
  <div class="lista">
    ${h.filas.map((f) => `
      <div class="fila fila-col ${f.usadoEnRonda ? 'atenuada' : ''}">
        <div class="fila-linea"><b>${esc(f.opcion.nombre)}</b><span>${f.ultimaFecha ? `${f.usadoEnRonda ? 'usado ' : ''}${textoSemanas(f.diasSinUso)} · ${esc(fechaCorta(f.ultimaFecha))}` : 'sin usar este semestre'}</span></div>
        ${barra(f.ultimaFecha ? (f.diasSinUso ?? 0) / max : 1, !f.ultimaFecha || (f.diasSinUso ?? 0) >= 35)}
      </div>`).join('')}
  </div>
  <p class="nota">El historial de cada día empieza de cero en cada semestre. Los semestres anteriores se consultan en Más.</p>`;
}

function vistaPrendas(ctx) {
  const f = ctx.ui.armario?.prendas || { q: '', tipo: '', estado: 'activas' };
  const ronda = ctx.ronda_();
  const pendRonda = new Set(ronda.pendientes.map((p) => p.id));
  const usadasSem = new Set(ctx.outfitsSem.filter((o) => o.estado === 'utilizado').map((o) => o.superiorId));
  const q = f.q.trim().toLowerCase();
  const lista = ctx.superiores.filter((p) => {
    if (f.estado === 'activas' && !p.activa) return false;
    if (f.estado === 'archivadas' && p.activa) return false;
    if (f.estado === 'ronda' && (!p.activa || !pendRonda.has(p.id))) return false;
    if (f.estado === 'sinusar' && (!p.activa || usadasSem.has(p.id))) return false;
    if (f.tipo && p.tipo !== f.tipo) return false;
    if (q && !p.nombre.toLowerCase().includes(q)) return false;
    return true;
  });
  const total = ronda.usadas.length + ronda.pendientes.length;
  return `
  <header class="cab"><p class="sobre">${ctx.superiores.filter((p) => p.activa).length} prendas superiores activas</p><h1>Prendas</h1></header>
  <section class="ronda">
    <div class="fila-linea"><b>Ronda de prendas superiores</b><span>${ronda.usadas.length} de ${total} usadas</span></div>
    ${barra(total ? ronda.usadas.length / total : 0, true)}
    <p class="nota">Es una prioridad, no una regla: el generador prefiere las prendas que faltan. Se reinicia sola al completarse.</p>
    <button class="enlace" data-a="reiniciarRonda">Reiniciar la ronda ahora</button>
  </section>
  <form class="filtros-form" data-f="filtroPrendas" role="search">
    <input type="search" name="q" value="${esc(f.q)}" placeholder="Buscar por nombre" aria-label="Buscar prenda" data-cambio="buscarPrenda">
    <select name="tipo" aria-label="Tipo" data-cambio="filtroPrendaTipo"><option value="">Todos los tipos</option>${TIPOS_SUPERIOR.map((t) => `<option ${f.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <select name="estado" aria-label="Estado" data-cambio="filtroPrendaEstado">
      ${[['activas', 'Activas'], ['ronda', 'Pendientes en la ronda'], ['sinusar', 'Sin usar este semestre'], ['archivadas', 'Archivadas'], ['todas', 'Todas']].map(([v, t]) => `<option value="${v}" ${f.estado === v ? 'selected' : ''}>${t}</option>`).join('')}
    </select>
  </form>
  <p class="nota">${lista.length} prendas</p>
  <div class="rejilla-prendas">
    ${lista.map((p) => `
      <button class="prenda ${p.activa ? '' : 'archivada'}" data-a="editarPrenda" data-id="${p.id}">
        <span class="prenda-img">${siluetaSuperior(p, 58)}</span>
        <b>${esc(p.nombre)}</b>
        <small>${esc(p.tipo || 'sin tipo')}${pendRonda.has(p.id) ? ' · falta en la ronda' : ''}</small>
      </button>`).join('')}
  </div>
  <div class="fila-btn"><button class="btn" data-a="nuevaPrenda">Agregar prenda</button></div>`;
}

export function combinacionUsadaEn(ctx, c) {
  return ctx.usadasSem.has(clave(c.inferiorId, c.superiorId));
}

import { esc, miniOutfit, etiqueta, vacio, opcionesSelect } from '../componentes.js';
import { fechaCorta, NOMBRES_DIA_CORTO, diaSemana, fechaLarga } from '../../logica/fechas.js';
import { clave, combinacionesOcupadas } from '../../logica/controles.js';
import { capital } from './hoy.js';

export function vistaPlan(ctx) {
  const modo = ctx.ui.plan?.modo || 'resumen';
  if (modo === 'nuevo') return vistaNuevo(ctx);
  if (modo === 'propuesta') return vistaPropuesta(ctx);
  return vistaResumen(ctx);
}

function vistaResumen(ctx) {
  const c = ctx.cicloActual;
  const cab = `
  <header class="cab">
    <p class="sobre">${esc(ctx.semestre.nombre)}${c ? ` · ${esc(c.nombre)}` : ''}</p>
    <h1>Mi plan</h1>
  </header>
  <div class="fila-btn"><button class="btn" data-a="nuevoCiclo">Nuevo ciclo de dos semanas</button></div>`;
  if (!c) return cab + vacio('Todavía no tienes un ciclo', 'Crea uno: eliges los días de clase, las excepciones y luego pulsas "Generar mis outfits".');
  const dias = ctx.outfitsSem.filter((o) => o.cicloId === c.id).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const rot = ctx.rotacion();
  const otros = ctx.ciclos.filter((x) => x.id !== c.id);
  return `${cab}
  <section class="seccion">
    <h2>${esc(c.nombre)} · desde el ${esc(fechaCorta(c.inicio))}</h2>
    <div class="calendario">
      ${dias.map((o) => celdaDia(ctx, o)).join('')}
    </div>
  </section>
  <section class="seccion">
    <h2>Rotación del ciclo</h2>
    <p class="nota">Pantalones que ya usaste o tienes planificados en este ciclo.</p>
    <div class="chips">
      ${rot.map((r) => `<span class="chip ${r.utilizado ? 'chip-ok' : r.planificado ? 'chip-plan' : 'chip-libre'}">${esc(r.opcion.nombre)}${r.utilizado ? ' · usado' : r.planificado ? ' · planificado' : ' · libre'}${r.veces > 1 ? ` ×${r.veces}` : ''}</span>`).join('')}
    </div>
  </section>
  <section class="seccion">
    <div class="fila-btn">
      <button class="btn sec" data-a="deshacerCiclo" data-id="${c.id}">Quitar los días no usados de este ciclo</button>
    </div>
  </section>
  ${otros.length ? `<section class="seccion"><h2>Ciclos anteriores del semestre</h2>${otros.map((x) => {
    const ds = ctx.outfitsSem.filter((o) => o.cicloId === x.id);
    return `<div class="fila"><div class="fila-txt"><b>${esc(x.nombre)}</b><span>Desde el ${esc(fechaCorta(x.inicio))} · ${ds.filter((o) => o.estado === 'utilizado').length} de ${ds.length} utilizados</span></div></div>`;
  }).join('')}</section>` : ''}`;
}

function celdaDia(ctx, o) {
  const pasado = o.fecha < ctx.hoy;
  return `<button style="--col:${diaSemana(o.fecha)}" class="dia ${o.fecha === ctx.hoy ? 'dia-hoy' : ''} ${o.estado === 'cancelado' ? 'dia-off' : ''}" data-a="editarOutfit" data-id="${o.id}">
    <span class="dia-f"><small>${NOMBRES_DIA_CORTO[diaSemana(o.fecha)]}</small><b>${Number(o.fecha.slice(8))}</b></span>
    ${miniOutfit(ctx.inferiorDe(o), ctx.prenda.get(o.superiorId), ctx.esOtro(o), 22)}
    <span class="dia-t"><b>${esc(ctx.nombrePantalon(o))}</b><span>${esc(o.superiorId ? ctx.nombreSup(o.superiorId) : 'por elegir')}</span></span>
    ${o.reservado && o.estado !== 'utilizado' ? etiqueta('reservado') : etiqueta(pasado && o.estado === 'planificado' ? 'pendiente' : o.estado)}
  </button>`;
}

function vistaNuevo(ctx) {
  const b = ctx.ui.plan.borrador;
  const fijos = ctx.opciones.filter((o) => o.activa);
  const incluidos = b.dias.filter((d) => d.incluido);
  return `
  <header class="cab">
    <p class="sobre">${esc(ctx.semestre.nombre)} · nuevo ciclo</p>
    <h1>Antes de generar</h1>
  </header>
  <form class="formulario" data-f="borradorInicio">
    <label>Primer día del ciclo <input type="date" name="inicio" value="${esc(b.inicio)}" required></label>
    <button class="btn sec" type="submit">Cambiar fecha</button>
  </form>
  <section class="seccion">
    <h2>Días de clase (${incluidos.length})</h2>
    <p class="nota">Desmarca los festivos o días sin universidad.</p>
    <div class="dias-sel">
      ${b.dias.map((d, i) => `<label class="dia-check ${d.incluido ? '' : 'off'}"><input type="checkbox" data-cambio="borradorDia" data-i="${i}" ${d.incluido ? 'checked' : ''}><small>${NOMBRES_DIA_CORTO[diaSemana(d.fecha)]}</small><b>${Number(d.fecha.slice(8))}</b></label>`).join('')}
    </div>
  </section>
  <section class="seccion">
    <h2>Pantalones del ciclo</h2>
    <p class="nota">Desmarca los que quieras excluir esta vez.</p>
    <div class="chips">
      ${fijos.map((o) => `<label class="chip chip-check"><input type="checkbox" data-cambio="borradorExcluir" data-id="${o.id}" ${b.excluidos.includes(o.id) ? '' : 'checked'}>${esc(o.nombre)}</label>`).join('')}
    </div>
    <label class="interruptor"><input type="checkbox" data-cambio="borradorRepetir" ${b.permitirRepetir ? 'checked' : ''}> Permitir repetir pantalones si faltan</label>
  </section>
  <section class="seccion">
    <h2>Reservas</h2>
    <p class="nota">Fija un outfit en una fecha, por ejemplo para un evento.</p>
    ${b.reservas.map((r, i) => `<div class="fila"><div class="fila-txt"><b>${esc(capital(fechaLarga(r.fecha)))}</b><span>${esc(ctx.opcion.get(r.opcionId)?.nombre)} + ${esc(r.superiorId ? ctx.nombreSup(r.superiorId) : 'sin prenda')}${r.motivo ? ` · ${esc(r.motivo)}` : ''}</span></div><button class="btn mini-btn sec" data-a="quitarReserva" data-i="${i}">Quitar</button></div>`).join('')}
    <button class="btn sec" data-a="agregarReserva">Agregar reserva</button>
  </section>
  <div class="fila-btn pie-form">
    <button class="btn sec" data-a="cancelarBorrador">Cancelar</button>
    <button class="btn grande" data-a="generar">Generar mis outfits</button>
  </div>`;
}

function vistaPropuesta(ctx) {
  const p = ctx.ui.plan.propuesta;
  const completos = p.dias.filter((d) => d.superiorId).length;
  return `
  <header class="cab">
    <p class="sobre">Propuesta · ${completos} de ${p.dias.length} días completos</p>
    <h1>Revisa tu propuesta</h1>
  </header>
  ${p.avisos.map((a) => `<div class="aviso"><span>${esc(a)}</span></div>`).join('')}
  <div class="propuesta">
    ${p.dias.map((d, i) => filaPropuesta(ctx, d, i)).join('')}
  </div>
  <div class="fila-btn pie-form">
    <button class="btn sec" data-a="volverBorrador">Cambiar condiciones</button>
    <button class="btn sec" data-a="generar">Volver a generar</button>
    <button class="btn grande" data-a="aceptarPropuesta">Aceptar propuesta</button>
  </div>`;
}

function filaPropuesta(ctx, d, i) {
  const op = ctx.opcion.get(d.opcionId);
  const inf = d.inferiorId ? ctx.prenda.get(d.inferiorId) : null;
  const sup = d.superiorId ? ctx.prenda.get(d.superiorId) : null;
  const opciones = d.opcionId ? superioresPosibles(ctx, d, i) : [];
  return `
  <div class="prop ${d.problema ? 'prop-problema' : ''}">
    <div class="prop-cab">
      <span class="dia-f"><small>${NOMBRES_DIA_CORTO[diaSemana(d.fecha)]}</small><b>${Number(d.fecha.slice(8))}</b></span>
      ${miniOutfit(inf, sup, op?.esOtro, 26)}
      <div class="prop-sel">
        <select aria-label="Pantalón del ${esc(d.fecha)}" data-cambio="propPantalon" data-i="${i}">${opcionesSelect(ctx.opciones.filter((o) => o.activa), d.opcionId, { vacioTexto: 'Sin pantalón' })}</select>
        ${op?.esOtro ? `<select aria-label="Variante de otro" data-cambio="propVariante" data-i="${i}">${opcionesSelect(ctx.variantesOtro.filter((v) => v.activa), d.inferiorId, { vacioTexto: 'otro sin especificar' })}</select>` : ''}
        ${d.opcionId ? `<select aria-label="Prenda superior del ${esc(d.fecha)}" data-cambio="propSuperior" data-i="${i}">${opcionesSelect(opciones, d.superiorId, { vacioTexto: 'Elegir prenda superior' })}</select>` : ''}
      </div>
      ${d.reservado ? etiqueta('reservado') : ''}
    </div>
    ${d.motivo ? `<p class="nota">${esc(d.motivo)}</p>` : ''}
    ${d.problema ? `<p class="problema">${esc(d.problema)}</p><ul class="soluciones">${d.soluciones.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
  </div>`;
}

// Prendas superiores que se pueden elegir para un día de la propuesta, sin romper reglas.
export function superioresPosibles(ctx, d, i) {
  const op = ctx.opcion.get(d.opcionId);
  const ocupadas = combinacionesOcupadas(ctx.datos.outfits, ctx.semestre.id);
  const enPropuesta = new Set(ctx.ui.plan.propuesta.dias.filter((x, j) => j !== i && x.inferiorId && x.superiorId).map((x) => clave(x.inferiorId, x.superiorId)));
  if (op?.esOtro && !d.inferiorId) {
    return ctx.superiores.filter((s) => s.activa);
  }
  const infId = op?.esOtro ? d.inferiorId : op?.prendaId;
  return ctx.datos.combinaciones
    .filter((c) => c.inferiorId === infId && c.estado === 'aprobada')
    .filter((c) => !ocupadas.has(clave(c.inferiorId, c.superiorId)) && !enPropuesta.has(clave(c.inferiorId, c.superiorId)))
    .map((c) => ctx.prenda.get(c.superiorId))
    .filter((s) => s && s.activa)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

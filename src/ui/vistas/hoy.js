import { esc, siluetaSuperior, siluetaInferior, miniOutfit, etiqueta, vacio } from '../componentes.js';
import { fechaLarga, fechaCorta, diferenciaDias, diaSemana } from '../../logica/fechas.js';

export function vistaHoy(ctx) {
  const { hoy, outfitsSem, semestre } = ctx;
  if (!semestre) return '';
  const activos = outfitsSem.filter((o) => o.estado !== 'cancelado');
  const deHoy = activos.find((o) => o.fecha === hoy);
  const porConfirmar = activos.filter((o) => o.fecha < hoy && (o.estado === 'planificado' || o.estado === 'pendiente')).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const proximos = activos.filter((o) => o.fecha > hoy && o.estado !== 'utilizado').sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).slice(0, 3);
  const cicloDia = deHoy && deHoy.cicloId ? posicionEnCiclo(ctx, deHoy) : '';

  let principal;
  if (deHoy) {
    principal = tarjetaOutfit(ctx, deHoy, cicloDia);
  } else if (diaSemana(hoy) > 5) {
    principal = vacio('Hoy es fin de semana', 'No hay universidad. Puedes revisar tu plan o tus combinaciones pendientes.', '<a class="btn" href="#/plan">Ver mi plan</a>');
  } else {
    principal = vacio('No hay un outfit planificado para hoy', 'Puedes generar un ciclo o registrar lo que te pusiste.', `<div class="fila-btn"><a class="btn" href="#/plan">Ir al plan</a><button class="btn sec" data-a="registrarManual" data-fecha="${hoy}">Registrar lo que usé</button></div>`);
  }

  return `
  <header class="cab">
    <p class="sobre">${esc(semestre.nombre)}${cicloDia ? ` · ${esc(cicloDia)}` : ''}</p>
    <h1>${esc(capital(fechaLarga(hoy)))}</h1>
  </header>
  ${recordatorioCopia(ctx)}
  ${principal}
  ${porConfirmar.length ? `
  <section class="seccion">
    <h2>Por confirmar</h2>
    <p class="nota">Estos días ya pasaron. Marca si usaste el outfit para que tus historiales queden al día.</p>
    ${porConfirmar.map((o) => `
      <div class="fila">
        ${miniOutfit(ctx.inferiorDe(o), ctx.prenda.get(o.superiorId), ctx.esOtro(o))}
        <div class="fila-txt"><b>${esc(fechaCorta(o.fecha))} · ${esc(ctx.nombrePantalon(o))}</b><span>${esc(o.superiorId ? ctx.nombreSup(o.superiorId) : 'sin prenda superior')}</span></div>
        <div class="fila-acc">
          <button class="btn mini-btn" data-a="usar" data-id="${o.id}">Usado</button>
          <button class="btn mini-btn sec" data-a="editarOutfit" data-id="${o.id}">Cambiar</button>
        </div>
      </div>`).join('')}
  </section>` : ''}
  ${proximos.length ? `
  <section class="seccion">
    <h2>Próximos días</h2>
    ${proximos.map((o) => `
      <button class="fila fila-boton" data-a="editarOutfit" data-id="${o.id}">
        ${miniOutfit(ctx.inferiorDe(o), ctx.prenda.get(o.superiorId), ctx.esOtro(o))}
        <div class="fila-txt"><b>${esc(capital(fechaLarga(o.fecha)))}</b><span>${esc(ctx.nombrePantalon(o))} + ${esc(o.superiorId ? ctx.nombreSup(o.superiorId) : 'por elegir')}</span></div>
        ${o.reservado ? etiqueta('reservado') : ''}
      </button>`).join('')}
  </section>` : ''}`;
}

function tarjetaOutfit(ctx, o, cicloDia) {
  const sup = ctx.prenda.get(o.superiorId);
  const inf = ctx.inferiorDe(o);
  const usado = o.estado === 'utilizado';
  return `
  <article class="tarjeta-outfit">
    <div class="lienzo">
      ${siluetaSuperior(sup, 150)}
      ${siluetaInferior(inf, 160, ctx.esOtro(o))}
    </div>
    <dl class="pares">
      <div><dt>Pantalón</dt><dd>${esc(ctx.nombrePantalon(o))}</dd></div>
      <div><dt>Superior</dt><dd>${esc(sup ? sup.nombre : 'por elegir')}</dd></div>
    </dl>
    ${o.motivo ? `<p class="motivo">${esc(o.motivo)}</p>` : ''}
    <div class="fila-btn">
      ${usado
        ? `${etiqueta('utilizado', 'Registrado como utilizado')}<button class="btn sec" data-a="editarOutfit" data-id="${o.id}">Corregir</button>`
        : `<button class="btn sec" data-a="editarOutfit" data-id="${o.id}">Cambiar</button><button class="btn" data-a="usar" data-id="${o.id}">Marcar como utilizado</button>`}
    </div>
  </article>`;
}

function posicionEnCiclo(ctx, o) {
  const dias = ctx.outfitsSem.filter((x) => x.cicloId === o.cicloId && x.estado !== 'cancelado').map((x) => x.fecha).sort();
  const i = dias.indexOf(o.fecha);
  return i >= 0 ? `día ${i + 1} de ${dias.length} del ciclo` : '';
}

function recordatorioCopia(ctx) {
  const ultima = ctx.ui.ultimaExportacion;
  const dias = ultima ? diferenciaDias(ultima.slice(0, 10), ctx.hoy) : null;
  if (ctx.datos.outfits.length === 0 && ctx.datos.combinaciones.every((c) => c.estado === 'pendiente')) return '';
  if (dias !== null && dias < 7) return '';
  return `<div class="aviso"><span>${dias === null ? 'Todavía no has guardado una copia fuera de este dispositivo.' : `Tu última copia tiene ${dias} días.`}</span><button class="btn mini-btn" data-a="exportar">Descargar copia</button></div>`;
}

export const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);

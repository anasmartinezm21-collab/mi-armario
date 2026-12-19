import { esc, miniOutfit, etiqueta, vacio, opcionesSelect } from '../componentes.js';
import { fechaCorta, NOMBRES_DIA_CORTO, diaSemana } from '../../logica/fechas.js';

export function vistaMas(ctx, sub) {
  const pestanas = `
  <nav class="pestanas" aria-label="Más opciones">
    <a href="#/mas/historial" class="${sub === 'historial' ? 'activa' : ''}">Historial</a>
    <a href="#/mas/semestres" class="${sub === 'semestres' ? 'activa' : ''}">Semestres</a>
    <a href="#/mas/copias" class="${sub === 'copias' ? 'activa' : ''}">Copias</a>
  </nav>`;
  if (sub === 'semestres') return pestanas + vistaSemestres(ctx);
  if (sub === 'copias') return pestanas + vistaCopias(ctx);
  return pestanas + vistaHistorial(ctx);
}

function vistaHistorial(ctx) {
  const semId = ctx.ui.mas?.semestre || ctx.semestre?.id;
  const estado = ctx.ui.mas?.estado || 'utilizado';
  const sem = ctx.datos.semestres.find((s) => s.id === semId);
  const lista = ctx.datos.outfits
    .filter((o) => o.semestreId === semId && (!estado || o.estado === estado))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  return `
  <header class="cab"><p class="sobre">${esc(sem?.nombre || '')}</p><h1>Historial</h1></header>
  <div class="filtros-form">
    <select aria-label="Semestre" data-cambio="masSemestre">${opcionesSelect([...ctx.datos.semestres].sort((a, b) => (a.inicio < b.inicio ? 1 : -1)), semId)}</select>
    <select aria-label="Estado" data-cambio="masEstado">
      ${[['utilizado', 'Utilizados'], ['planificado', 'Planificados'], ['pendiente', 'Por confirmar'], ['cancelado', 'Cancelados'], ['', 'Todos']].map(([v, t]) => `<option value="${v}" ${estado === v ? 'selected' : ''}>${t}</option>`).join('')}
    </select>
  </div>
  <p class="nota">${lista.length} outfits</p>
  <div class="lista">
    ${lista.length ? lista.map((o) => `
      <button class="fila fila-boton" data-a="editarOutfit" data-id="${o.id}">
        <span class="dia-f"><small>${NOMBRES_DIA_CORTO[diaSemana(o.fecha)]}</small><b>${esc(fechaCorta(o.fecha))}</b></span>
        ${miniOutfit(ctx.inferiorDe(o), ctx.prenda.get(o.superiorId), ctx.esOtro(o))}
        <div class="fila-txt"><b>${esc(ctx.nombrePantalon(o))}</b><span>${esc(o.superiorId ? ctx.nombreSup(o.superiorId) : 'sin prenda superior')}</span></div>
        ${etiqueta(o.estado)}
      </button>`).join('') : vacio('Sin registros', 'Aquí aparecerán los outfits de este semestre.')}
  </div>
  ${ctx.semestre && semId === ctx.semestre.id ? `<div class="fila-btn"><button class="btn sec" data-a="registrarManual" data-fecha="${ctx.hoy}">Registrar un outfit</button><button class="btn sec" data-a="exportarCSV">Descargar historial en CSV</button></div>` : ''}`;
}

function vistaSemestres(ctx) {
  const lista = [...ctx.datos.semestres].sort((a, b) => (a.inicio < b.inicio ? 1 : -1));
  return `
  <header class="cab"><p class="sobre">Cada semestre empieza con un historial nuevo</p><h1>Semestres</h1></header>
  <p class="nota">Tu inventario y tu catálogo de combinaciones se conservan. Las combinaciones usadas y el historial por día vuelven a empezar de cero.</p>
  <div class="lista">
    ${lista.map((s) => {
      const usados = ctx.datos.outfits.filter((o) => o.semestreId === s.id && o.estado === 'utilizado').length;
      return `<div class="fila"><div class="fila-txt"><b>${esc(s.nombre)}</b><span>${esc(fechaCorta(s.inicio))}${s.fin ? ` al ${esc(fechaCorta(s.fin))}` : ''} · ${usados} outfits utilizados</span></div>
      <div class="fila-acc">${s.activo ? etiqueta('utilizado', 'Activo') : `<button class="btn mini-btn sec" data-a="activarSemestre" data-id="${s.id}">Activar</button>`}<button class="btn mini-btn sec" data-a="editarSemestre" data-id="${s.id}">Editar</button></div></div>`;
    }).join('')}
  </div>
  <div class="fila-btn"><button class="btn" data-a="nuevoSemestre">Empezar un semestre nuevo</button></div>`;
}

function vistaCopias(ctx) {
  const copias = [...ctx.datos.copias].sort((a, b) => (a.creadaEn < b.creadaEn ? 1 : -1));
  const persist = ctx.ui.persistente;
  return `
  <header class="cab"><p class="sobre">Tus datos viven solo en este dispositivo</p><h1>Copias de seguridad</h1></header>
  <section class="seccion">
    <h2>Guardar fuera del dispositivo</h2>
    <p class="nota">Descarga una copia y guárdala en Drive, en tu correo o en tu computador. ${ctx.ui.ultimaExportacion ? `Última copia: ${esc(fechaCorta(ctx.ui.ultimaExportacion.slice(0, 10)))}.` : 'Todavía no has descargado ninguna.'}</p>
    <div class="fila-btn">
      <button class="btn" data-a="exportar">Descargar copia completa (JSON)</button>
      <button class="btn sec" data-a="exportarCSV">Historial en CSV</button>
      <button class="btn sec" data-a="exportarInventarioCSV">Inventario en CSV</button>
    </div>
  </section>
  <section class="seccion">
    <h2>Restaurar o pasar a otro dispositivo</h2>
    <p class="nota">Importar una copia reemplaza todos los datos actuales. Antes se guarda una copia interna, por si necesitas volver atrás.</p>
    <label class="btn sec archivo">Importar copia (JSON)<input type="file" accept="application/json,.json" data-cambio="importarArchivo"></label>
    <label class="btn sec archivo">Importar carga inicial<input type="file" accept="application/json,.json" data-cambio="importarCarga"></label>
  </section>
  <section class="seccion">
    <h2>Copias automáticas en este dispositivo</h2>
    <p class="nota">Se guardan antes de importar, cambiar de semestre o eliminar algo. Se conservan las últimas 12. Si se borran los datos del navegador, también se pierden.</p>
    <div class="lista">
      ${copias.length ? copias.map((c) => `<div class="fila"><div class="fila-txt"><b>${esc(c.motivo)}</b><span>${esc(new Date(c.creadaEn).toLocaleString('es-CO'))}</span></div><div class="fila-acc"><button class="btn mini-btn sec" data-a="descargarCopia" data-id="${c.id}">Descargar</button><button class="btn mini-btn sec" data-a="restaurarCopia" data-id="${c.id}">Restaurar</button></div></div>`).join('') : vacio('Sin copias todavía', 'Aparecerán aquí automáticamente.')}
    </div>
  </section>
  <section class="seccion">
    <h2>Almacenamiento</h2>
    <p class="nota">${persist === true ? 'El navegador marcó tus datos como persistentes.' : persist === false ? 'El navegador todavía no garantiza que tus datos sean persistentes. Instalar la app en la pantalla de inicio ayuda.' : 'Este navegador no informa si los datos son persistentes.'}</p>
    <p class="nota">Para instalarla en iPhone: abre esta página en Safari, toca Compartir y luego "Agregar a inicio". En Android: menú del navegador y "Instalar aplicación".</p>
  </section>`;
}

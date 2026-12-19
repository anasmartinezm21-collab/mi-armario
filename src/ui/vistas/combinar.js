import { esc, siluetaSuperior, siluetaInferior, etiqueta, vacio, opcionesSelect } from '../componentes.js';
import { accionesCombinacion } from './armario.js';
import { clave } from '../../logica/controles.js';

export function vistaCombinar(ctx, sub) {
  const pestanas = `
  <nav class="pestanas" aria-label="Secciones de combinaciones">
    <a href="#/combinar/revisar" class="${sub === 'revisar' ? 'activa' : ''}">Revisar</a>
    <a href="#/combinar/catalogo" class="${sub === 'catalogo' ? 'activa' : ''}">Catálogo</a>
    <a href="#/combinar/ideas" class="${sub === 'ideas' ? 'activa' : ''}">Ideas con Claude</a>
  </nav>`;
  if (sub === 'catalogo') return pestanas + vistaCatalogo(ctx);
  if (sub === 'ideas') return pestanas + vistaIdeas(ctx);
  return pestanas + vistaRevisar(ctx);
}

function inferioresConLista(ctx) {
  const fijos = ctx.opciones.filter((o) => !o.esOtro && o.prendaId).map((o) => ({ id: o.prendaId, nombre: o.nombre }));
  const variantes = ctx.variantesOtro.map((v) => ({ id: v.id, nombre: `otro · ${v.nombre}` }));
  return [...fijos, ...variantes];
}

function vistaRevisar(ctx) {
  const filtro = ctx.ui.combinar?.inferior || '';
  const saltadas = new Set(ctx.ui.combinar?.saltadas || []);
  const pendientes = ctx.datos.combinaciones
    .filter((c) => c.estado === 'pendiente' && (!filtro || c.inferiorId === filtro))
    .filter((c) => ctx.prenda.get(c.superiorId)?.activa !== false)
    .sort((a, b) => (a.creadaEn < b.creadaEn ? -1 : 1));
  const cola = [...pendientes.filter((c) => !saltadas.has(c.id)), ...pendientes.filter((c) => saltadas.has(c.id))];
  const c = cola[0];
  const cab = `
  <header class="cab"><p class="sobre">${pendientes.length} por revisar</p><h1>¿Te gusta esta?</h1></header>
  <label class="campo-linea">Pantalón <select data-cambio="filtroRevisar">${opcionesSelect(inferioresConLista(ctx), filtro, { vacioTexto: 'Todos' })}</select></label>`;
  if (!c) return cab + vacio('No hay combinaciones por revisar', 'Puedes agregar prendas a la lista de un pantalón o pedir ideas a Claude.', '<a class="btn sec" href="#/combinar/ideas">Ideas con Claude</a>');
  const sup = ctx.prenda.get(c.superiorId);
  const inf = ctx.prenda.get(c.inferiorId);
  const nombreInf = ctx.opciones.find((o) => o.prendaId === c.inferiorId)?.nombre || `otro · ${inf?.nombre}`;
  return `${cab}
  <article class="tarjeta-outfit">
    <div class="lienzo">${siluetaSuperior(sup, 140)}${siluetaInferior(inf, 150, false)}</div>
    <p class="origen">${c.origen === 'ia' ? 'Idea de Claude' : c.origen === 'importada' ? 'De tu lista original' : 'Creada por ti'}</p>
    <h2 class="titulo-comb">${esc(nombreInf)} + ${esc(sup.nombre)}</h2>
    ${c.notas ? `<p class="motivo">${esc(c.notas)}</p>` : ''}
  </article>
  <div class="tres-btn">
    <button class="btn sec grande" data-a="estadoComb" data-id="${c.id}" data-v="descartada">Descartar</button>
    <button class="btn sec grande" data-a="saltarComb" data-id="${c.id}">Después</button>
    <button class="btn grande" data-a="estadoComb" data-id="${c.id}" data-v="aprobada">Aprobar</button>
  </div>`;
}

function vistaCatalogo(ctx) {
  const f = ctx.ui.combinar?.cat || { inferior: '', estado: 'aprobada', q: '' };
  const q = f.q.trim().toLowerCase();
  const lista = ctx.datos.combinaciones
    .filter((c) => (!f.inferior || c.inferiorId === f.inferior))
    .filter((c) => {
      if (f.estado === 'usadas') return ctx.usadasSem.has(clave(c.inferiorId, c.superiorId));
      if (f.estado === 'disponibles') return c.estado === 'aprobada' && !ctx.usadasSem.has(clave(c.inferiorId, c.superiorId));
      return !f.estado || c.estado === f.estado;
    })
    .filter((c) => !q || ctx.prenda.get(c.superiorId)?.nombre.toLowerCase().includes(q))
    .sort((a, b) => (ctx.prenda.get(a.inferiorId)?.nombre || '').localeCompare(ctx.prenda.get(b.inferiorId)?.nombre || '', 'es') || ctx.prenda.get(a.superiorId).nombre.localeCompare(ctx.prenda.get(b.superiorId).nombre, 'es'));
  const nombreInf = (id) => ctx.opciones.find((o) => o.prendaId === id)?.nombre || `otro · ${ctx.prenda.get(id)?.nombre}`;
  return `
  <header class="cab"><p class="sobre">${ctx.datos.combinaciones.filter((c) => c.estado === 'aprobada').length} aprobadas en total</p><h1>Catálogo</h1></header>
  <form class="filtros-form" role="search" data-f="nada">
    <select aria-label="Pantalón" data-cambio="catInferior">${opcionesSelect(inferioresConLista(ctx), f.inferior, { vacioTexto: 'Todos los pantalones' })}</select>
    <select aria-label="Estado" data-cambio="catEstado">
      ${[['aprobada', 'Posibles (aprobadas)'], ['disponibles', 'Disponibles este semestre'], ['usadas', 'Usadas este semestre'], ['pendiente', 'Pendientes de revisar'], ['descartada', 'Descartadas'], ['', 'Todas']].map(([v, t]) => `<option value="${v}" ${f.estado === v ? 'selected' : ''}>${t}</option>`).join('')}
    </select>
    <input type="search" value="${esc(f.q)}" placeholder="Buscar prenda" aria-label="Buscar prenda" data-cambio="catBuscar">
  </form>
  <p class="nota">${lista.length} combinaciones</p>
  <div class="lista">
    ${lista.slice(0, 300).map((c) => {
      const usada = ctx.usadasSem.has(clave(c.inferiorId, c.superiorId));
      return `<div class="fila">
        <span class="mini">${siluetaSuperior(ctx.prenda.get(c.superiorId), 26)}${siluetaInferior(ctx.prenda.get(c.inferiorId), 28)}</span>
        <div class="fila-txt"><b>${esc(nombreInf(c.inferiorId))} + ${esc(ctx.nombreSup(c.superiorId))}</b><span>${etiqueta(c.estado)}${usada ? ' ' + etiqueta('utilizado', 'Usada este semestre') : ''}</span></div>
        <div class="fila-acc">${accionesCombinacion(c, usada)}</div>
      </div>`;
    }).join('')}
    ${lista.length > 300 ? '<p class="nota">Se muestran las primeras 300. Usa los filtros para acotar.</p>' : ''}
  </div>
  <div class="fila-btn"><button class="btn" data-a="nuevaCombinacion">Crear combinación</button></div>`;
}

function vistaIdeas(ctx) {
  const ultimo = ctx.ui.combinar?.resultadoIdeas;
  return `
  <header class="cab"><p class="sobre">Sin costo y sin conexión a ninguna API</p><h1>Ideas con Claude</h1></header>
  <ol class="pasos">
    <li><b>Elige qué pedir.</b>
      <div class="filtros-form">
        <select aria-label="Pantalón" data-cambio="ideasInferior">${opcionesSelect(inferioresConLista(ctx), ctx.ui.combinar?.ideasInferior || '', { vacioTexto: 'Todos los pantalones' })}</select>
        <select aria-label="Tipo de ideas" data-cambio="ideasModo">
          <option value="afines" ${ctx.ui.combinar?.ideasModo !== 'nuevas' ? 'selected' : ''}>Afines a mi estilo</option>
          <option value="nuevas" ${ctx.ui.combinar?.ideasModo === 'nuevas' ? 'selected' : ''}>Ideas nuevas, fuera de lo habitual</option>
        </select>
      </div>
    </li>
    <li><b>Copia el texto</b> y pégalo en una conversación con Claude.
      <div class="fila-btn"><button class="btn" data-a="copiarPrompt">Copiar texto para Claude</button></div></li>
    <li><b>Pega aquí la respuesta completa de Claude.</b> Solo se aceptan prendas que existen en tu armario, y nunca combinaciones descartadas o repetidas.
      <form data-f="importarIdeas" class="formulario">
        <textarea name="respuesta" rows="6" placeholder='Pega aquí la respuesta. Debe incluir una lista JSON como [{"pantalon": "...", "superior": "...", "motivo": "..."}]' aria-label="Respuesta de Claude"></textarea>
        <button class="btn" type="submit">Agregar como pendientes</button>
      </form></li>
  </ol>
  ${ultimo ? `<div class="aviso"><span>${esc(ultimo)}</span></div>` : ''}`;
}

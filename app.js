const saveHistoryButton = document.getElementById("save-history");
const backHomeButton = document.getElementById("back-home");
const clearHistoryButton = document.getElementById("clear-history");
const cancelButton = document.getElementById("cancel-business");

const totalNegocios = document.getElementById("total-negocios");
const totalSemanal = document.getElementById("total-semanal");
const totalCobrado = document.getElementById("total-cobrado");
const totalPendiente = document.getElementById("total-pendiente");
const gananciaMensual = document.getElementById("ganancia-mensual");
const mesGanancia = document.getElementById("mes-ganancia");

const addButton = document.getElementById("add-business");
const modal = document.getElementById("business-modal");
const saveButton = document.getElementById("save-business");
const paymentsSection = document.querySelector(".payments");
const imageInput = document.getElementById("business-image");
const clearCacheButton = document.getElementById("clear-cache");
const appMessage = document.getElementById("app-message");
const markAllPaidButton = document.getElementById("mark-all-paid");
const markAllPendingButton = document.getElementById("mark-all-pending");

let tarjetaEditando = null;

/* ===================== OCULTAR / MOSTRAR CIFRAS ===================== */
const toggleFiguresButton = document.getElementById("toggle-figures");

function aplicarVisibilidadCifras(ocultar) {
  document.body.classList.toggle("hide-figures", ocultar);
  if (toggleFiguresButton) {
    toggleFiguresButton.innerHTML = '<svg class="eye-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle><path class="eye-slash" d="M4 4 20 20"></path></svg>';
    toggleFiguresButton.setAttribute("aria-label", ocultar ? "Mostrar cifras" : "Ocultar cifras");
    toggleFiguresButton.setAttribute("aria-pressed", String(ocultar));
    toggleFiguresButton.title = ocultar ? "Mostrar cifras" : "Ocultar cifras";
  }
}

if (toggleFiguresButton) {
  aplicarVisibilidadCifras(localStorage.getItem("estacionOcultarCifras") === "true");
  toggleFiguresButton.addEventListener("click", () => {
    const ocultar = !document.body.classList.contains("hide-figures");
    localStorage.setItem("estacionOcultarCifras", String(ocultar));
    aplicarVisibilidadCifras(ocultar);
  });
}


/* Logos en IndexedDB. Cobros e historial permanecen en localStorage.
   Las referencias tienen formato idb-logo:<identificador>; los respaldos
   siguen exportando imágenes completas para conservar compatibilidad. */
const LOGOS_DB = "estacion-logos-v1";
const LOGO_PREFIX = "idb-logo:";
function abrirAlmacenLogos() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("IndexedDB no disponible"));
    const req = indexedDB.open(LOGOS_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("logos")) req.result.createObjectStore("logos");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("No se pudo abrir IndexedDB"));
  });
}
async function ejecutarLogo(tipo, clave, contenido) {
  const db = await abrirAlmacenLogos();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("logos", tipo === "get" ? "readonly" : "readwrite");
    const store = tx.objectStore("logos");
    const req = tipo === "get" ? store.get(clave) : store.put(contenido, clave);
    let resultado;
    req.onsuccess = () => { resultado = req.result; };
    tx.oncomplete = () => { db.close(); resolve(resultado); };
    tx.onerror = () => { const e = tx.error; db.close(); reject(e || new Error("Error al guardar logo")); };
    tx.onabort = () => { const e = tx.error; db.close(); reject(e || new Error("Guardado cancelado")); };
  });
}
function esReferenciaLogo(src) { return typeof src === "string" && src.startsWith(LOGO_PREFIX); }
async function guardarLogo(src) {
  if (!src || esReferenciaLogo(src) || !src.startsWith("data:image/")) return src || "";
  const clave = LOGO_PREFIX + (globalThis.crypto?.randomUUID?.() || Date.now()+"-"+Math.random().toString(36).slice(2));
  await ejecutarLogo("put", clave, src);
  return clave;
}
async function resolverLogo(src) {
  return esReferenciaLogo(src) ? (await ejecutarLogo("get", src) || "") : (src || "");
}
function mostrarLogo(img, src) {
  if (!img) return;
  img.dataset.logoRef = src || "";
  if (!esReferenciaLogo(src)) { img.src = src || "https://via.placeholder.com/50"; return; }
  img.removeAttribute("src");
  resolverLogo(src).then(valor => {
    if (img.dataset.logoRef === src) img.src = valor || "https://via.placeholder.com/50";
  }).catch(error => {
    console.error("No se pudo cargar logo:", error);
    if (img.dataset.logoRef === src) img.alt = "Logo no disponible";
  });
}
async function convertirLogosDatos(datos) {
  const conversiones = new Map();
  const convertir = async item => {
    if (!item || typeof item.imagen !== "string" || !item.imagen.startsWith("data:image/")) return;
    if (!conversiones.has(item.imagen)) conversiones.set(item.imagen, await guardarLogo(item.imagen));
    item.imagen = conversiones.get(item.imagen);
  };
  for (const n of datos.negocios || []) await convertir(n);
  for (const semana of datos.historial || []) for (const n of semana.negocios || []) await convertir(n);
}
async function exportarImagenes(datos) {
  const cache = new Map();
  const restaurar = async n => {
    if (!n || !esReferenciaLogo(n.imagen)) return;
    if (!cache.has(n.imagen)) {
      const original = await resolverLogo(n.imagen);
      if (!original) throw new Error("Falta un logo en el almacenamiento");
      cache.set(n.imagen, original);
    }
    n.imagen = cache.get(n.imagen);
  };
  for (const n of datos.negocios || []) await restaurar(n);
  for (const semana of datos.historial || []) for (const n of semana.negocios || []) await restaurar(n);
}
async function migrarLogosExistentes() {
  const negocios = JSON.parse(localStorage.getItem("negocios") || "[]");
  const historial = JSON.parse(localStorage.getItem("historial") || "[]");
  if (!Array.isArray(negocios) || !Array.isArray(historial)) return;
  const hayImagenesViejas = [...negocios, ...historial.flatMap(s => s.negocios || [])]
    .some(n => n && typeof n.imagen === "string" && n.imagen.startsWith("data:image/"));
  if (!hayImagenesViejas) return;
  await convertirLogosDatos({negocios, historial});
  // Solo sustituimos los registros después de que todas las imágenes
  // se hayan escrito con éxito en IndexedDB.
  const prevNegocios = localStorage.getItem("negocios");
  const prevHistorial = localStorage.getItem("historial");
  try {
    localStorage.setItem("negocios", JSON.stringify(negocios));
    localStorage.setItem("historial", JSON.stringify(historial));
  } catch (error) {
    if (prevNegocios === null) localStorage.removeItem("negocios");
    else localStorage.setItem("negocios", prevNegocios);
    if (prevHistorial === null) localStorage.removeItem("historial");
    else localStorage.setItem("historial", prevHistorial);
    throw error;
  }
}

/* ===================== GUARDAR ===================== */
function guardarEstados() {
  const datos = [];

  document.querySelectorAll(".payment-card").forEach((card) => {
    datos.push({
      nombre: card.querySelector("h4").textContent,
      monto: card.dataset.monto,
      pausado: card.dataset.pausado === "true",
      dia: card.querySelector("p").textContent.split("•")[0].trim(),
      estado: card.querySelector(".status").textContent,
      imagen: card.querySelector("img").dataset.logoRef || card.querySelector("img").src
    });
  });

  localStorage.setItem("negocios", JSON.stringify(datos));
}

/* ===================== CREAR TARJETA ===================== */
function crearTarjeta(nombre, monto, dia, estado, imagen, pausado = false) {
  const card = document.createElement("div");
  card.classList.add("payment-card");
  card.dataset.monto = monto;

  card.innerHTML = `
    <button type="button" class="business-drag-handle" aria-label="Mover negocio" title="Mantén presionado para mover">☰</button>
    <img src="${imagen || "https://via.placeholder.com/50"}">
    <div class="info">
      <h4>${nombre}</h4>
      <p>${dia} • $${monto}</p>
    </div>
    <div class="actions">
      <span class="status ${estado === "Cobrado" ? "paid" : "pending"}">${estado}</span>
      <button class="edit-btn">✎</button>
      <button class="delete-btn">✕</button>
    </div>
  `;

  paymentsSection.appendChild(card);
  mostrarLogo(card.querySelector("img"), imagen);
  activarEstado(card.querySelector(".status"));
  configurarPausa(card, pausado === true);
}

/* ===================== ESTADO ===================== */
function activarEstado(estado) {
  estado.addEventListener("click", () => {
    if (estado.closest(".payment-card")?.dataset.pausado === "true") return;
    estado.classList.toggle("paid");
    estado.classList.toggle("pending");
    estado.textContent = estado.classList.contains("paid") ? "Cobrado" : "Pendiente";

    guardarEstados();
    actualizarTotales();
  });
}

/* ===================== PAUSAR / REACTIVAR NEGOCIOS ===================== */
let verPausados = false;
const iconoPausa = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>';
const iconoReactivar = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 12 7-12 7z"/></svg>';
const iconoActivo = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
const selectorNegocios = document.createElement("div");
selectorNegocios.className = "business-view-switch";
selectorNegocios.setAttribute("role", "group");
selectorNegocios.setAttribute("aria-label", "Mostrar negocios");
selectorNegocios.innerHTML = '<button type="button" data-view="active" aria-pressed="true">' + iconoActivo + '<span>Activos</span><span class="business-view-count">0</span></button><button type="button" data-view="paused" aria-pressed="false">' + iconoPausa + '<span>Pausados</span><span class="business-view-count">0</span></button>';
const controlActivos = selectorNegocios.querySelector('[data-view="active"]');
const controlPausados = selectorNegocios.querySelector('[data-view="paused"]');
document.getElementById("search-business").insertAdjacentElement("afterend", selectorNegocios);
const avisoNegocios = document.createElement("div");
avisoNegocios.className = "business-empty-state";
avisoNegocios.hidden = true;
selectorNegocios.insertAdjacentElement("afterend", avisoNegocios);
function esPausado(card) { return card.dataset.pausado === "true"; }
function configurarPausa(card, pausado) {
  card.dataset.pausado = String(pausado);
  let boton = card.querySelector(".pause-business-btn");
  if (!boton) {
    boton = document.createElement("button");
    boton.type = "button";
    boton.className = "pause-business-btn";

    card.querySelector(".info").appendChild(boton);
    boton.addEventListener("click", () => {
      const anterior = esPausado(card);
      configurarPausa(card, !anterior);
      try { guardarEstados(); }
      catch (error) {
        configurarPausa(card, anterior);
        appMessage.textContent = "No se pudo guardar el cambio de pausa.";
        return;
      }
      actualizarTotales();
      appMessage.textContent = anterior ? "Negocio reactivado." : "Negocio pausado. Se conserva su historial y se ajusta la estimación mensual.";
    });
  }
  boton.innerHTML = (pausado ? iconoReactivar : iconoPausa) + '<span>' + (pausado ? "Reactivar" : "Pausar") + '</span>';
  boton.title = pausado ? "Reactivar negocio" : "Pausar negocio";
  boton.setAttribute("aria-label", (pausado ? "Reactivar " : "Pausar y ocultar ") + card.querySelector("h4").textContent);
  const estado = card.querySelector(".status");
  estado.setAttribute("aria-disabled", String(pausado));
  estado.style.opacity = pausado ? ".65" : "";
  estado.style.cursor = pausado ? "default" : "";
  card.classList.toggle("business-is-paused", pausado);
}
function aplicarFiltrosNegocios() {
  const cards = [...paymentsSection.querySelectorAll(".payment-card")];
  const filtro = document.querySelector(".filter-btn[data-filter].active")?.dataset.filter || "all";
  const texto = document.getElementById("search-business").value.trim().toLowerCase();
  for (const card of cards) {
    const coincide = card.querySelector("h4").textContent.toLowerCase().includes(texto);
    const estado = card.querySelector(".status");
    card.style.display = (coincide && (verPausados ? esPausado(card) : !esPausado(card) && (filtro === "all" || estado.classList.contains(filtro)))) ? "flex" : "none";
  }
  const cantidadPausados = cards.filter(esPausado).length;
  controlActivos.querySelector(".business-view-count").textContent = cards.length - cantidadPausados;
  controlPausados.querySelector(".business-view-count").textContent = cantidadPausados;
  controlActivos.setAttribute("aria-pressed", String(!verPausados));
  controlPausados.setAttribute("aria-pressed", String(verPausados));
  paymentsSection.classList.toggle("show-paused-businesses", verPausados);
  avisoNegocios.hidden = cards.some(card => card.style.display !== "none");
  avisoNegocios.textContent = texto ? "No encontramos negocios con ese nombre." : verPausados ? "No tienes negocios pausados. Aquí aparecerán cuando los pauses." : "No hay negocios que mostrar.";
}
controlActivos.addEventListener("click", () => {
  verPausados = false;
  aplicarFiltrosNegocios();
});
controlPausados.addEventListener("click", () => {
  verPausados = true;
  aplicarFiltrosNegocios();
});
/* ===================== CAMBIAR ESTADO DE TODOS ===================== */
function cambiarEstadoDeTodos(nuevoEstado) {
  const accion = nuevoEstado === "Cobrado" ? "cobrado" : "pendiente";
  const activos = [...paymentsSection.querySelectorAll(".payment-card")].filter(card => !esPausado(card));
  const cantidad = activos.length;

  if (cantidad === 0) {
    appMessage.textContent = "No hay negocios para actualizar.";
    return;
  }

  if (!confirm(`¿Marcar los ${cantidad} negocios activos como ${accion}? Los pausados conservarán su estado.`)) return;

  activos.forEach((card) => {
    const estado = card.querySelector(".status");
    estado.classList.toggle("paid", nuevoEstado === "Cobrado");
    estado.classList.toggle("pending", nuevoEstado === "Pendiente");
    estado.textContent = nuevoEstado;
  });

  guardarEstados();
  actualizarTotales();
  appMessage.textContent = `Listo: ${cantidad} negocios marcados como ${accion}.`;
}

markAllPaidButton?.addEventListener("click", () => cambiarEstadoDeTodos("Cobrado"));
markAllPendingButton?.addEventListener("click", () => cambiarEstadoDeTodos("Pendiente"));

/* ===================== GANANCIA MENSUAL ===================== */
function fechaDesdeTexto(valor) {
  if (!valor) return null;
  const texto = String(valor).trim();
  let m = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  m = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12);
  return null;
}

function obtenerInicioSemana(fecha) {
  const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 12);
  const dia = inicio.getDay();
  inicio.setDate(inicio.getDate() + (dia === 0 ? -6 : 1 - dia));
  return inicio;
}

function claveDeSemana(semana) {
  if (semana && /^\d{4}-\d{2}-\d{2}$/.test(String(semana.periodo || ""))) return semana.periodo;
  const fecha = fechaDesdeTexto(semana && semana.fecha);
  if (!fecha) return "";
  const inicio = obtenerInicioSemana(fecha);
  return inicio.getFullYear() + "-" + String(inicio.getMonth() + 1).padStart(2, "0") + "-" + String(inicio.getDate()).padStart(2, "0");
}

function montoDeNegocios(negocios) {
  if (!Array.isArray(negocios)) return 0;
  return negocios.reduce((total, negocio) => {
    const monto = Number(String(negocio && negocio.monto || "0").replace(/[$,\s]/g, ""));
    return total + (Number.isFinite(monto) ? monto : 0);
  }, 0);
}

function sincronizarSemanaActual() {
  let historial = [];
  let negociosActuales = [];
  try {
    const guardado = JSON.parse(localStorage.getItem("historial") || "[]");
    historial = Array.isArray(guardado) ? guardado : [];
    const actuales = JSON.parse(localStorage.getItem("negocios") || "[]");
    negociosActuales = Array.isArray(actuales) ? actuales : [];
  } catch (error) {
    console.error("No se pudo leer el historial:", error);
    return [];
  }

  const ahora = new Date();
  const inicio = obtenerInicioSemana(ahora);
  const periodo = inicio.getFullYear() + "-" + String(inicio.getMonth() + 1).padStart(2, "0") + "-" + String(inicio.getDate()).padStart(2, "0");
  const indice = historial.findIndex((semana) => semana && Array.isArray(semana.negocios) && claveDeSemana(semana) === periodo);

  // La semana actual siempre refleja los negocios actuales; las semanas anteriores no se modifican.
  if (negociosActuales.length > 0 || indice >= 0) {
    const anterior = indice >= 0 ? historial[indice] : null;
    const registro = {
      ...(anterior || {}),
      fecha: (anterior && anterior.fecha) || ahora.toLocaleDateString("es-MX"),
      periodo,
      negocios: negociosActuales
    };
    if (indice >= 0) historial[indice] = registro;
    else historial.push(registro);
    try { localStorage.setItem("historial", JSON.stringify(historial)); }
    catch (error) { console.error("No se pudo guardar la semana actual:", error); }
  }
  return historial;
}

function actualizarGananciaMensual() {
  // Estimación mensual: cobro semanal actual multiplicado por 4.
  const semanalActual = Number(
    String(totalSemanal && totalSemanal.textContent || "0").replace(/[$,\s]/g, "")
  ) || 0;
  const totalMensual = semanalActual * 4;

  if (gananciaMensual) {
    gananciaMensual.textContent = totalMensual.toLocaleString("es-MX", {
      style: "currency",
      currency: "MXN",
      maximumFractionDigits: 2
    });
  }
  if (mesGanancia) {
    mesGanancia.textContent = "Estimación mensual · negocios activos";
  }
}

/* ===================== TOTALES ===================== */
function actualizarTotales() {
  let negocios = 0, semanal = 0, cobrado = 0, pendiente = 0;

  document.querySelectorAll(".payment-card").forEach((card) => {
    const monto = Number(card.dataset.monto);
    const estado = card.querySelector(".status");

    // Conservar dinero ya cobrado, incluso si se pausa el negocio.
    if (estado.classList.contains("paid")) cobrado += monto;
    if (esPausado(card)) return;
    negocios++;
    semanal += monto;
    if (!estado.classList.contains("paid")) pendiente += monto;
  });

  totalNegocios.textContent = negocios;
  totalSemanal.textContent = `$${semanal}`;
  totalCobrado.textContent = `$${cobrado}`;
  totalPendiente.textContent = `${pendiente}`;
  actualizarGananciaMensual();
  aplicarFiltrosNegocios();
}

/* ===================== CARGAR ===================== */
function cargarEstados() {
  const guardados = JSON.parse(localStorage.getItem("negocios"));

  if (!guardados) { actualizarTotales(); return; }

  document.querySelectorAll(".payment-card").forEach(card => card.remove());

  guardados.forEach(item => {
    crearTarjeta(item.nombre, item.monto, item.dia, item.estado, item.imagen, item.pausado);
  });

  actualizarTotales();
}

/* ===================== LIMPIAR FORM ===================== */
function limpiarFormulario() {
  document.getElementById("business-name").value = "";
  document.getElementById("business-amount").value = "";
  document.getElementById("business-day").value = "";
  imageInput.value = "";
}

/* ===================== IMAGEN ===================== */
function optimizarImagen(src) {
  return new Promise((resolve, reject) => {
    if (!src) return resolve("");
    const image = new Image();
    image.onload = () => {
      const maxSize = 640;
      const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.72));
    };
    image.onerror = reject;
    image.src = src;
  });
}

function obtenerImagen() {
  return new Promise((resolve, reject) => {
  const file = imageInput.files[0];

  if (!file) {
      resolve(tarjetaEditando ? (tarjetaEditando.querySelector("img").dataset.logoRef || tarjetaEditando.querySelector("img").src) : "");
      return;
  }

  const reader = new FileReader();
    reader.onload = () => optimizarImagen(reader.result).then(resolve, reject);
    reader.onerror = reject;
  reader.readAsDataURL(file);
  });
}

/* ===================== AGREGAR ===================== */
addButton.addEventListener("click", () => {
  tarjetaEditando = null;
  limpiarFormulario();
  modal.style.display = "flex";
});

/* ===================== GUARDAR ===================== */
saveButton.addEventListener("click", async () => {
  const name = document.getElementById("business-name").value;
  const amount = document.getElementById("business-amount").value;
  const day = document.getElementById("business-day").value;

  if (!name || !amount || !day) return;

  saveButton.disabled = true;
  appMessage.textContent = "Guardando…";
  try {
    const img = await obtenerImagen();
    const referenciaImagen = await guardarLogo(img);
    if (tarjetaEditando) {
      tarjetaEditando.querySelector("h4").textContent = name;
      tarjetaEditando.querySelector("p").textContent = `${day} • $${amount}`;
      tarjetaEditando.dataset.monto = amount;
      mostrarLogo(tarjetaEditando.querySelector("img"), referenciaImagen);
      configurarPausa(tarjetaEditando, esPausado(tarjetaEditando));
    } else {
      crearTarjeta(name, amount, day, "Pendiente", referenciaImagen);
    }

    guardarEstados();
    actualizarTotales();
    modal.style.display = "none";
    limpiarFormulario();
    appMessage.textContent = "Cambios guardados.";
  } catch (error) {
    console.error("No se pudo guardar el negocio:", error);
    appMessage.textContent = "No se pudo guardar. Borra imágenes antiguas o libera espacio del navegador.";
  } finally {
    saveButton.disabled = false;
  }
});

clearCacheButton.addEventListener("click", async () => {
  if (!confirm("¿Borrar los archivos temporales de esta app? Tus negocios y tu historial se conservarán.")) return;
  try {
    if ("caches" in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((name) => caches.delete(name)));
    }
    appMessage.textContent = "Caché de la app borrado. Tus negocios e historial siguen guardados.";
  } catch (error) {
    console.error("No se pudo borrar el caché:", error);
    appMessage.textContent = "El navegador no permitió borrar el caché.";
  }
});

/* ===================== CANCELAR ===================== */
cancelButton.addEventListener("click", () => {
  modal.style.display = "none";
  tarjetaEditando = null;
  limpiarFormulario();
});

/* ===================== EVENTOS ===================== */
document.addEventListener("click", (e) => {

  if (e.target.classList.contains("delete-btn")) {
    e.target.closest(".payment-card").remove();
    guardarEstados();
    actualizarTotales();
  }

  if (e.target.classList.contains("edit-btn")) {
    tarjetaEditando = e.target.closest(".payment-card");

    const texto = tarjetaEditando.querySelector("p").textContent;

    document.getElementById("business-name").value = tarjetaEditando.querySelector("h4").textContent;
    document.getElementById("business-amount").value = tarjetaEditando.dataset.monto;
    document.getElementById("business-day").value = texto.split("•")[0].trim();

    modal.style.display = "flex";
  }

  if (e.target.matches(".filter-btn[data-filter]")) {
    verPausados = false;
    document.querySelectorAll(".filter-btn[data-filter]").forEach(btn => btn.classList.remove("active"));
    e.target.classList.add("active");
    aplicarFiltrosNegocios();
  }
});
/* ===================== BUSCADOR ===================== */
document.getElementById("search-business").addEventListener("input", aplicarFiltrosNegocios);

/* ===================== HISTORIAL ===================== */
const pesosHistorial = n => Number(n || 0).toLocaleString("es-MX", {style:"currency",currency:"MXN"});
function dibujarHistorialSemanal(historial) {
  const contenedor = document.getElementById("history-list");
  contenedor.replaceChildren();
  if (!historial.length) {
    contenedor.innerHTML = '<p class="empty-history">No hay semanas guardadas en el historial.</p>';
    return;
  }
  const actuales = [...historial].sort((a,b) => String(claveDeSemana(b) || b.fecha || "").localeCompare(String(claveDeSemana(a) || a.fecha || "")));
  actuales.forEach((semana, indice) => {
    const negocios = semana.negocios || [];
    const cobrado = negocios.filter(n => n.estado === "Cobrado");
    const pendiente = negocios.filter(n => n.estado !== "Cobrado" && n.pausado !== true);
    const pausados = negocios.filter(n => n.estado !== "Cobrado" && n.pausado === true);
    const sumar = items => items.reduce((total,n) => total + (Number(String(n.monto ?? 0).replace(/[$,\\s]/g,"")) || 0),0);
    const inicioClave = claveDeSemana(semana);
    let titulo = semana.fecha || "Semana guardada";
    if (inicioClave) {
      const inicio = new Date(inicioClave + "T12:00:00");
      const fin = new Date(inicio);
      fin.setDate(fin.getDate()+6);
      const formato = d => d.toLocaleDateString("es-MX",{day:"numeric",month:"short"});
      titulo = "Semana del " + formato(inicio) + " al " + formato(fin);
    }
    const panel = document.createElement("details");
    panel.className = "historial-semana";
    if(indice === 0) panel.open = true;
    const resumen = document.createElement("summary");
    const encabezado = document.createElement("div");
    encabezado.className = "historial-titulo";
    const nombre = document.createElement("strong"); nombre.textContent = titulo;
    const cantidad = document.createElement("small"); cantidad.textContent = negocios.length + " negocios registrados";
    encabezado.append(nombre,cantidad);
    // La fechaCorte se guarda al realizar el corte; no cambia al consultar el historial.
    if (semana.fechaCorte) {
      const instante = new Date(semana.fechaCorte);
      if (!Number.isNaN(instante.getTime())) {
        const hora = document.createElement("small");
        hora.textContent = "Corte realizado: " + instante.toLocaleTimeString("es-MX", {
          hour: "numeric", minute: "2-digit", hour12: true
        }).replace(/a\\.\\s?m\\./gi,"a. m.").replace(/p\\.\\s?m\\./gi,"p. m.");
        encabezado.append(hora);
      }
    }
    const flecha = document.createElement("span"); flecha.className="historial-flecha";flecha.textContent="⌄";
    resumen.append(encabezado,flecha);
    const contenido = document.createElement("div"); contenido.className="historial-contenido";
    const totales = document.createElement("div"); totales.className="historial-totales";
    for(const [texto,monto,clase] of [["Cobrado",sumar(cobrado),"cobrado"],["Pendiente",sumar(pendiente),"pendiente"]]){
      const box=document.createElement("div");box.className="historial-total "+clase;
      const etiqueta=document.createElement("small");etiqueta.textContent=texto;
      const cifra=document.createElement("strong");cifra.textContent=pesosHistorial(monto);
      box.append(etiqueta,cifra);totales.append(box);
    }
    contenido.append(totales);
    // Ordenados por estado, sin modificar los registros originales.
    for(const grupo of [cobrado,pendiente,pausados]){
      grupo.forEach(negocio=>{
        const fila=document.createElement("div");fila.className="historial-negocio";
        const datos=document.createElement("div");datos.className="historial-negocio-datos";
        const nombre=document.createElement("strong");nombre.textContent=negocio.nombre || "Negocio";
        const detalle=document.createElement("small");detalle.textContent=(negocio.dia || "")+" · "+pesosHistorial(Number(String(negocio.monto ?? 0).replace(/[$,\\s]/g,"")) || 0);
        datos.append(nombre,detalle);
        const estado=document.createElement("span");
        const pagado=negocio.estado==="Cobrado";
        estado.className="historial-estado "+(pagado?"cobrado":"pendiente");
        estado.textContent=pagado?(negocio.pausado === true ? "✓ Cobrado · Pausado" : "✓ Cobrado"):(negocio.pausado === true ? "⏸ Pausado" : "◷ Pendiente");
        fila.append(datos,estado);contenido.append(fila);
      });
    }
    panel.append(resumen,contenido);contenedor.append(panel);
  });
}
/* Consultar el historial no guarda ni modifica semanas anteriores. */
function mostrarHistorialGuardado() {
  try {
    const guardado = JSON.parse(localStorage.getItem("historial") || "[]");
    dibujarHistorialSemanal(Array.isArray(guardado) ? guardado.filter(s => s && Array.isArray(s.negocios)) : []);
  } catch (error) {
    console.error("No se pudo leer el historial", error);
    document.getElementById("history-list").innerHTML = '<p class="empty-history">No se pudo leer el historial guardado.</p>';
  }
}
saveHistoryButton.addEventListener("click", mostrarHistorialGuardado);

document.getElementById("realizar-corte").addEventListener("click", () => {
  try {
    const negocios = [...document.querySelectorAll(".payment-card")].map(card => ({
      nombre: card.querySelector("h4").textContent,
      monto: card.dataset.monto,
      pausado: card.dataset.pausado === "true",
      dia: card.querySelector("p").textContent.split("•")[0].trim(),
      estado: card.querySelector(".status").textContent,
      imagen: card.querySelector("img").dataset.logoRef || card.querySelector("img").src
    }));
    if (!negocios.length) {
      appMessage.textContent = "No hay negocios para realizar el corte.";
      return;
    }
    const ahora = new Date();
    let inicio = obtenerInicioSemana(ahora);
    // Durante las primeras 6 horas del lunes se permite cerrar el domingo anterior.
    if (ahora.getDay() === 1 && ahora.getHours() < 6) {
      const semanaAnterior = new Date(inicio);
      semanaAnterior.setDate(semanaAnterior.getDate() - 7);
      const rango = (d) => d.toLocaleDateString("es-MX", {day:"numeric",month:"short"});
      const finAnterior = new Date(inicio);
      finAnterior.setDate(finAnterior.getDate() - 1);
      const pregunta = "Es madrugada del lunes.\n\nAceptar: cerrar la semana anterior ("+
        rango(semanaAnterior)+" al "+rango(finAnterior)+").\nCancelar: elegir la semana actual.";
      if (confirm(pregunta)) {
        inicio = semanaAnterior;
      } else {
        // Si cancela, mostrar segunda confirmación para evitar cortes accidentales.
        if (!confirm("¿Quieres realizar el corte de la semana nueva? Pulsa Cancelar para salir sin guardar.")) return;
      }
    }
    const periodo = inicio.getFullYear()+"-"+String(inicio.getMonth()+1).padStart(2,"0")+"-"+String(inicio.getDate()).padStart(2,"0");
    const historial = JSON.parse(localStorage.getItem("historial") || "[]");
    if (!Array.isArray(historial)) throw Error("Historial inválido");
    const indice = historial.findIndex(s => s && claveDeSemana(s) === periodo);
    if (indice !== -1 && !confirm("Ya realizaste un corte de esta semana. ¿Quieres reemplazarlo por el estado actual de los cobros?")) return;
    if (indice === -1 && !confirm("¿Realizar el corte de esta semana? Se guardarán los negocios cobrados y pendientes tal como están ahora.")) return;
    const corte = {fecha: ahora.toLocaleDateString("es-MX"), periodo, fechaCorte: ahora.toISOString(), negocios};
    if (indice >= 0) historial[indice] = corte;
    else historial.push(corte);
    localStorage.setItem("historial", JSON.stringify(historial));
    mostrarHistorialGuardado();
    appMessage.textContent = "Corte realizado y guardado correctamente.";
  } catch (error) {
    console.error("Error al realizar corte:", error);
    appMessage.textContent = "No se pudo guardar el corte. Comprueba el espacio disponible.";
  }
});

clearHistoryButton.addEventListener("click", () => {
  if (!confirm("¿Borrar todo el historial semanal? Los negocios actuales se conservarán.")) return;

  localStorage.removeItem("historial");
  document.getElementById("history-list").innerHTML = '<p class="empty-history">No hay semanas guardadas en el historial.</p>';
  appMessage.textContent = "Historial borrado. Tus negocios actuales se conservaron.";
});

/* ===================== VOLVER ===================== */
backHomeButton.addEventListener("click", () => {
  document.getElementById("history-view").style.display = "none";
  document.querySelector(".payments").style.display = "block";
});

/* Confirmación visible del estado de almacenamiento de logos. */
async function confirmarAlmacenamientoLogos() {
  const indicador = document.getElementById("logo-storage-status");
  if (!indicador) return;
  try {
    const negocios = JSON.parse(localStorage.getItem("negocios") || "[]");
    const historial = JSON.parse(localStorage.getItem("historial") || "[]");
    const registros = [...negocios, ...historial.flatMap(s => Array.isArray(s.negocios) ? s.negocios : [])];
    const logos = [...new Set(registros.map(n => n?.imagen).filter(x => typeof x === "string" && x.startsWith("data:image/") || esReferenciaLogo(x)))];
    if (logos.some(x => !esReferenciaLogo(x))) throw new Error("Hay logos pendientes de migración");
    for (const ref of logos) {
      if (!(await resolverLogo(ref))) throw new Error("Un logo no se pudo recuperar");
    }
    // Una escritura y lectura real confirma que IndexedDB funciona aun si no hay logos.
    const prueba = "idb-logo:prueba-almacenamiento";
    await ejecutarLogo("put", prueba, "ok");
    if ((await ejecutarLogo("get", prueba)) !== "ok") throw new Error("La prueba de lectura falló");
    indicador.textContent = "✓ Almacenamiento actualizado";
    indicador.style.color = "#22c55e";
  } catch (error) {
    console.error("No se pudo confirmar almacenamiento:", error);
    indicador.textContent = "Almacenamiento pendiente de verificar";
    indicador.style.color = "#eab308";
  }
}

/* ===================== INIT ===================== */
migrarLogosExistentes().catch(error => {
  console.error("No se pudieron migrar los logos:", error);
  appMessage.textContent = "No se pudieron migrar algunos logos. Tus datos originales se conservaron.";
}).finally(async () => {
  await confirmarAlmacenamientoLogos();
  try { cargarEstados(); } catch (error) { console.error("No se pudieron cargar los negocios:", error); appMessage.textContent = "No se pudieron cargar los datos guardados."; }
});
actualizarGananciaMensual();
/* ===================== NAVEGACIÓN PRINCIPAL ===================== */
const vistasEstacion = {
  inicio: document.getElementById("nav-inicio"),
  cobros: document.getElementById("nav-cobros"),
  negocios: document.getElementById("nav-negocios"),
  historial: saveHistoryButton
};
function abrirVistaEstacion(vista) {
  const historial = document.getElementById("history-view");
  const resumen = document.querySelector(".summary");
  const titulo = paymentsSection.querySelector(".section-title h3");
  const esHistorial = vista === "historial";
  historial.style.display = esHistorial ? "block" : "none";
  paymentsSection.style.display = (vista === "inicio" || vista === "negocios") ? "block" : "none";
  resumen.style.display = (vista === "inicio" || vista === "cobros") ? "" : "none";
  document.body.classList.toggle("vista-negocios", vista === "negocios");
  if (titulo) titulo.textContent = vista === "negocios" ? "Negocios registrados" : "Cobros de esta semana";
  if (vista === "negocios") {
    const buscador = document.getElementById("search-business");
    if (buscador) { buscador.value = ""; buscador.dispatchEvent(new Event("input", {bubbles:true})); }
    const todos = document.querySelector('.filter-btn[data-filter="all"]');
    if (todos) todos.click();
  }
  Object.entries(vistasEstacion).forEach(([nombre, boton]) => {
    if (!boton) return;
    if (nombre === vista) boton.setAttribute("aria-current", "page");
    else boton.removeAttribute("aria-current");
  });
  if (!esHistorial) window.scrollTo({top:0,behavior:"auto"});
}
["inicio", "cobros", "negocios"].forEach(vista => {
  vistasEstacion[vista]?.addEventListener("click", () => abrirVistaEstacion(vista));
});
saveHistoryButton.addEventListener("click", () => abrirVistaEstacion("historial"));
backHomeButton.addEventListener("click", () => abrirVistaEstacion("inicio"));

/* ===================== RESPALDO Y TRASLADO DE DATOS ===================== */
const exportDataButton = document.getElementById("export-data");
const importDataButton = document.getElementById("import-data");
const importFileInput = document.getElementById("import-file");
exportDataButton?.addEventListener("click", async () => {
  try {
    const backup = {
      app: "Estación",
      version: 1,
      exportedAt: new Date().toISOString(),
      negocios: JSON.parse(localStorage.getItem("negocios") || "[]"),
      historial: JSON.parse(localStorage.getItem("historial") || "[]")
    };
    if (!Array.isArray(backup.negocios) || !Array.isArray(backup.historial)) {
      throw new Error("Los datos guardados no tienen un formato válido.");
    }
    await exportarImagenes(backup);
    const fecha = new Date().toISOString().slice(0, 10);
    const archivo = new File([JSON.stringify(backup)], `respaldo-estacion-${fecha}.json`, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      await navigator.share({ files: [archivo], title: "Respaldo de Estación" });
      appMessage.textContent = "Respaldo listo. Guárdalo en Archivos para importarlo en la otra app.";
    } else {
      const url = URL.createObjectURL(archivo);
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = archivo.name;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      appMessage.textContent = "Respaldo descargado. Búscalo en Archivos para importarlo en la otra app.";
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      console.error("No se pudo exportar el respaldo:", error);
      appMessage.textContent = "No se pudo crear el respaldo. Inténtalo otra vez.";
    }
  }
});
importDataButton?.addEventListener("click", () => importFileInput.click());
importFileInput?.addEventListener("change", async () => {
  const archivo = importFileInput.files[0];
  if (!archivo) return;
  try {
    const respaldo = JSON.parse(await archivo.text());
    const esNegocio = (item) => item && typeof item.nombre === "string" &&
      (typeof item.monto === "string" || typeof item.monto === "number") &&
      typeof item.dia === "string" && typeof item.estado === "string" && typeof item.imagen === "string";
    const esSemana = (semana) => semana && typeof semana.fecha === "string" &&
      Array.isArray(semana.negocios) && semana.negocios.every(esNegocio);
    if (!respaldo || !Array.isArray(respaldo.negocios) || !Array.isArray(respaldo.historial) ||
        !respaldo.negocios.every(esNegocio) || !respaldo.historial.every(esSemana)) {
      throw new Error("El archivo no es un respaldo válido de Estación.");
    }
    const negociosActuales = JSON.parse(localStorage.getItem("negocios") || "[]");
    const historialActual = JSON.parse(localStorage.getItem("historial") || "[]");
    if ((negociosActuales.length || historialActual.length) &&
        !confirm("Esta app ya tiene datos. ¿Quieres reemplazarlos con el respaldo seleccionado?")) return;
    // Copia nueva: se preserva el archivo original del usuario.
    await convertirLogosDatos(respaldo);
    const anteriorNegocios = localStorage.getItem("negocios");
    const anteriorHistorial = localStorage.getItem("historial");
    try {
      localStorage.setItem("negocios", JSON.stringify(respaldo.negocios));
      localStorage.setItem("historial", JSON.stringify(respaldo.historial));
    } catch (error) {
      try {
        anteriorNegocios === null ? localStorage.removeItem("negocios") : localStorage.setItem("negocios", anteriorNegocios);
        anteriorHistorial === null ? localStorage.removeItem("historial") : localStorage.setItem("historial", anteriorHistorial);
      } catch (rollbackError) {
        console.error("No se pudieron restaurar los datos anteriores:", rollbackError);
      }
      throw error;
    }
    document.querySelectorAll(".payment-card").forEach((card) => card.remove());
    try { cargarEstados(); } catch (error) { console.error("No se pudieron cargar los negocios:", error); appMessage.textContent = "No se pudieron cargar los datos guardados."; }
    appMessage.textContent = `Respaldo importado: ${respaldo.negocios.length} negocios y ${respaldo.historial.length} semanas.`;
  } catch (error) {
    console.error("No se pudo importar el respaldo:", error);
    appMessage.textContent = "No se pudo importar ese archivo. Verifica que sea un respaldo de Estación.";
  } finally {
    importFileInput.value = "";
  }
});


/* ORDENAR NEGOCIOS CON MOVIMIENTO FLOTANTE Y DESPLAZAMIENTO SUAVE */
let businessDrag=null;
function businessDragEnabled(){
 const search=document.getElementById('search-business');
 const active=document.querySelector('.filter-btn[data-filter].active');
 return !verPausados&&(!search||!search.value.trim())&&(!active||active.dataset.filter==='all');
}
function addBusinessDragHandle(card){
 if(card.querySelector('.business-drag-handle'))return;
 const btn=document.createElement('button');
 btn.type='button';btn.className='business-drag-handle';btn.setAttribute('aria-label','Mover negocio');
 btn.title='Mantén presionado para mover';btn.textContent='☰';
 card.insertBefore(btn,card.firstChild);
}
function dragBusinessStart(event){
 const handle=event.target.closest('.business-drag-handle');
 if(!handle||businessDrag||!businessDragEnabled()||event.button!==0)return;
 const row=handle.closest('.payment-card');if(!row)return;
 event.preventDefault();handle.blur();
 try{handle.setPointerCapture(event.pointerId)}catch(_){}
 if(window.getSelection)window.getSelection().removeAllRanges();
 const rect=row.getBoundingClientRect();
 const ghost=row.cloneNode(true);ghost.classList.add('business-floating-ghost');
 Object.assign(ghost.style,{width:rect.width+'px',height:rect.height+'px',left:rect.left+'px',top:'0px',transform:'translate3d(0,'+rect.top+'px,0) scale(1.015)'});
 document.body.appendChild(ghost);row.classList.add('business-drag-placeholder');
 businessDrag={pointerId:event.pointerId,handle,row,ghost,offsetY:event.clientY-rect.top,x:event.clientX,y:event.clientY,dirty:true,original:[...paymentsSection.querySelectorAll('.payment-card')],raf:0};
 window.addEventListener('pointermove',dragBusinessMove,{passive:false});
 window.addEventListener('pointerup',dragBusinessFinish);
 window.addEventListener('pointercancel',dragBusinessFinish);
 window.addEventListener('blur',dragBusinessCancel);
 businessDrag.raf=requestAnimationFrame(dragBusinessFrame);
}
function dragBusinessMove(e){
 const d=businessDrag;if(!d||e.pointerId!==d.pointerId)return;
 e.preventDefault();d.x=e.clientX;d.y=e.clientY;d.dirty=true;
}
function dragBusinessShift(d){
 const hit=document.elementFromPoint(d.x,d.y)?.closest('.payment-card');
 if(!hit||hit===d.row||hit.parentElement!==paymentsSection)return;
 const rect=hit.getBoundingClientRect(),before=d.y<rect.top+rect.height/2;
 if(before&&d.row.nextElementSibling===hit)return;
 if(!before&&hit.nextElementSibling===d.row)return;
 const cards=[...paymentsSection.querySelectorAll('.payment-card')];
 const y=new Map(cards.map(el=>[el,el.getBoundingClientRect().top]));
 paymentsSection.insertBefore(d.row,before?hit:hit.nextSibling);
 for(const el of cards){
  if(el===d.row||el.style.display==="none")continue;
  const dy=y.get(el)-el.getBoundingClientRect().top;
  if(Math.abs(dy)>1){
   el.getAnimations().forEach(anim=>anim.cancel());
   el.animate([{transform:'translate3d(0,'+dy+'px,0)'},{transform:'translate3d(0,0,0)'}],{duration:175,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
 }
}
function dragBusinessFrame(){
 const d=businessDrag;if(!d)return;
 d.ghost.style.transform='translate3d(0,'+(d.y-d.offsetY)+'px,0) scale(1.015)';
 if(d.dirty){d.dirty=false;dragBusinessShift(d)}
 if(d.y<85&&window.scrollY>0){window.scrollBy(0,-9);d.dirty=true}
 else if(d.y>innerHeight-95&&scrollY+innerHeight<document.documentElement.scrollHeight){window.scrollBy(0,9);d.dirty=true}
 d.raf=requestAnimationFrame(dragBusinessFrame);
}
function dragBusinessCancel(){if(businessDrag)dragBusinessFinish({pointerId:businessDrag.pointerId,type:'pointercancel',preventDefault(){}})}
function dragBusinessFinish(e){
 const d=businessDrag;if(!d||e.pointerId!==d.pointerId)return;
 e.preventDefault?.();cancelAnimationFrame(d.raf);
 window.removeEventListener('pointermove',dragBusinessMove);
 window.removeEventListener('pointerup',dragBusinessFinish);
 window.removeEventListener('pointercancel',dragBusinessFinish);
 window.removeEventListener('blur',dragBusinessCancel);
 businessDrag=null;
 try{if(d.handle.hasPointerCapture(d.pointerId))d.handle.releasePointerCapture(d.pointerId)}catch(_){}
 d.handle.blur();if(window.getSelection)window.getSelection().removeAllRanges();
 d.ghost.remove();d.row.classList.remove('business-drag-placeholder');
 paymentsSection.querySelectorAll('.payment-card').forEach(el=>el.getAnimations().forEach(anim=>anim.cancel()));
 if(e.type==='pointercancel'){
  d.original.forEach(card=>paymentsSection.appendChild(card));
  return;
 }
 const now=[...paymentsSection.querySelectorAll('.payment-card')];
 if(now.some((el,i)=>el!==d.original[i])){
  guardarEstados();
  appMessage.textContent='Nuevo orden de negocios guardado.';
 }
}
paymentsSection.addEventListener('pointerdown',dragBusinessStart);
paymentsSection.querySelectorAll('.payment-card').forEach(card => {
  addBusinessDragHandle(card);
  configurarPausa(card, false);
  activarEstado(card.querySelector(".status"));
});
if (gananciaMensual?.parentElement?.querySelector("span")) gananciaMensual.parentElement.querySelector("span").textContent = "Ganancia mensual estimada";
if (totalNegocios?.parentElement?.querySelector("span")) totalNegocios.parentElement.querySelector("span").textContent = "Negocios activos";
if (totalSemanal?.parentElement?.querySelector("span")) totalSemanal.parentElement.querySelector("span").textContent = "Cobro semanal activo";
if (totalCobrado?.parentElement) totalCobrado.parentElement.title = "Incluye cobros ya registrados de negocios pausados.";
aplicarFiltrosNegocios();

const RUTA_DATOS = "data/productos.json";
const TODAS = "Todas";
const EXT_VALIDAS = /\.(jpe?g|png|webp|avif)$/i;
const NUM_FANTASMAS = 8;
const SIZES = "(max-width: 600px) calc(100vw - 2rem), (max-width: 900px) 45vw, 280px";

const contControles = document.querySelector("#controles");
const contFiltros = document.querySelector("#filtros");
const buscador = document.querySelector("#buscador");
const selOrden = document.querySelector("#orden");
const chkDisponibles = document.querySelector("#solo-disponibles");
const grilla = document.querySelector("#grilla");
const estado = document.querySelector("#estado");
const aviso = document.querySelector("#aviso");
const plantilla = document.querySelector("#tpl-producto");
const dialogo = document.querySelector("#detalle");
const soles = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });

let productos = [];
let categoriaActiva = TODAS;
let tarjetaAbierta = null;

function motivosInvalido(producto, idsVistos) {
  const motivos = [];
  if (typeof producto !== "object" || producto === null || Array.isArray(producto)) {
    return ["no es un objeto"];
  }
  if (typeof producto.id !== "number" || !Number.isFinite(producto.id)) {
    motivos.push("id no numérico");
  } else if (idsVistos.has(producto.id)) {
    motivos.push("id repetido");
  }
  if (typeof producto.precio !== "number" || !Number.isFinite(producto.precio) || producto.precio <= 0) {
    motivos.push("precio no válido");
  }
  if (!Number.isInteger(producto.stock) || producto.stock < 0) {
    motivos.push("stock no válido");
  }
  if (typeof producto.categoria !== "string" || producto.categoria.trim() === "") {
    motivos.push("categoría vacía");
  }
  if (typeof producto.imagen !== "string" || !EXT_VALIDAS.test(producto.imagen)) {
    motivos.push("imagen sin extensión válida");
  }
  return motivos;
}

function validarProductos(lista) {
  const idsVistos = new Set();
  const validos = [];
  const descartados = [];
  lista.forEach((producto, indice) => {
    const motivos = motivosInvalido(producto, idsVistos);
    if (motivos.length === 0) {
      idsVistos.add(producto.id);
      validos.push(producto);
    } else {
      descartados.push({ posicion: indice, id: producto?.id ?? "—", motivos: motivos.join(", ") });
    }
  });
  return { validos, descartados };
}

function mostrarAviso(descartados) {
  aviso.replaceChildren();
  if (descartados.length === 0) {
    aviso.hidden = true;
    return;
  }
  console.warn(`Se descartaron ${descartados.length} producto(s) inválido(s):`);
  console.table(descartados);
  aviso.textContent = `Se descartaron ${descartados.length} producto(s) con datos inválidos (ver consola).`;
  aviso.hidden = false;
}

async function cargarProductos() {
  const respuesta = await fetch(RUTA_DATOS, { cache: "no-store" });
  if (!respuesta.ok) {
    const error = new Error(`HTTP ${respuesta.status}`);
    error.tipo = "http";
    error.status = respuesta.status;
    throw error;
  }
  let datos;
  try {
    datos = await respuesta.json();
  } catch (causa) {
    const error = new Error("JSON inválido", { cause: causa });
    error.tipo = "json";
    throw error;
  }
  if (!Array.isArray(datos)) {
    const error = new Error("El JSON debe contener un arreglo");
    error.tipo = "formato";
    throw error;
  }
  return datos;
}

function mensajeError(error) {
  if (error.tipo === "http" && error.status === 404) {
    return "No se encontró el archivo de productos (error 404). Revise la ruta del JSON.";
  }
  if (error.tipo === "http") {
    return `El servidor respondió con un error (${error.status}). Intente nuevamente.`;
  }
  if (error.tipo === "json" || error.tipo === "formato") {
    return "El archivo de productos tiene un formato incorrecto. Avise al administrador.";
  }
  return "No se pudo cargar el catálogo. Verifique su conexión o use Live Server.";
}

function leerControles() {
  return {
    texto: buscador.value.trim().toLowerCase(),
    orden: selOrden.value,
    soloDisponibles: chkDisponibles.checked
  };
}

function coincide(producto, controles) {
  return producto.nombre.toLowerCase().includes(controles.texto) &&
    (!controles.soloDisponibles || producto.stock > 0);
}

function ordenar(lista, criterio) {
  const copia = [...lista];
  if (criterio === "precio-asc") {
    copia.sort((a, b) => a.precio - b.precio);
  } else if (criterio === "precio-desc") {
    copia.sort((a, b) => b.precio - a.precio);
  } else if (criterio === "nombre") {
    copia.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }
  return copia;
}

function obtenerVisibles() {
  const controles = leerControles();
  const filtrados = productos.filter((producto) =>
    (categoriaActiva === TODAS || producto.categoria === categoriaActiva) && coincide(producto, controles)
  );
  return ordenar(filtrados, controles.orden);
}

function obtenerCategorias(lista) {
  return [TODAS, ...new Set(lista.map((producto) => producto.categoria))];
}

function actualizarContadores() {
  const controles = leerControles();
  contFiltros.querySelectorAll(".filtro").forEach((boton) => {
    const categoria = boton.dataset.categoria;
    const total = productos.filter((producto) =>
      (categoria === TODAS || producto.categoria === categoria) && coincide(producto, controles)
    ).length;
    boton.textContent = `${categoria} (${total})`;
  });
}

function marcarBotonActivo() {
  contFiltros.querySelectorAll(".filtro").forEach((boton) => {
    boton.setAttribute("aria-pressed", String(boton.dataset.categoria === categoriaActiva));
  });
}

function renderizarFiltros(categorias) {
  const fragmento = document.createDocumentFragment();
  categorias.forEach((categoria) => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "filtro";
    boton.dataset.categoria = categoria;
    boton.setAttribute("aria-pressed", String(categoria === categoriaActiva));
    fragmento.append(boton);
  });
  contFiltros.replaceChildren(fragmento);
  actualizarContadores();
}

function categoriaDesdeHash(categorias) {
  const crudo = location.hash.slice(1);
  if (crudo === "") return TODAS;
  try {
    const categoria = decodeURIComponent(crudo);
    return categorias.includes(categoria) ? categoria : TODAS;
  } catch {
    return TODAS;
  }
}

function actualizarHash() {
  const nuevaUrl = categoriaActiva === TODAS
    ? `${location.pathname}${location.search}`
    : `#${encodeURIComponent(categoriaActiva)}`;
  history.replaceState(null, "", nuevaUrl);
}

function variante(ruta, ancho) {
  return ruta.replace(/\.(\w+)$/, `-${ancho}.$1`);
}

function crearTarjeta(producto) {
  const nodo = plantilla.content.cloneNode(true);
  const tarjeta = nodo.querySelector(".tarjeta");
  const imagen = nodo.querySelector("img");
  const etiqueta = nodo.querySelector(".etiqueta");

  tarjeta.dataset.id = String(producto.id);
  tarjeta.tabIndex = 0;
  tarjeta.setAttribute("role", "button");
  tarjeta.setAttribute("aria-label", `${producto.nombre}, ${soles.format(producto.precio)}. Ver detalle`);

  imagen.addEventListener("load", () => tarjeta.classList.add("foto-cargada"));
  imagen.onerror = () => {
    imagen.onerror = null;
    imagen.removeAttribute("srcset");
    imagen.src = "img/sin-imagen.jpg";
  };
  imagen.alt = producto.nombre;
  imagen.sizes = SIZES;
  imagen.srcset = `${variante(producto.imagen, 300)} 300w, ${variante(producto.imagen, 600)} 600w, ${producto.imagen} 900w`;
  imagen.src = producto.imagen;
  if (imagen.complete && imagen.naturalWidth > 0) tarjeta.classList.add("foto-cargada");

  nodo.querySelector(".tarjeta__categoria").textContent = producto.categoria;
  nodo.querySelector(".tarjeta__nombre").textContent = producto.nombre;
  nodo.querySelector(".tarjeta__descripcion").textContent = producto.descripcion;
  nodo.querySelector(".tarjeta__precio").textContent = soles.format(producto.precio);
  nodo.querySelector(".tarjeta__porciones").textContent = producto.porciones > 1
    ? `${producto.porciones} porciones`
    : "1 unidad";

  if (producto.stock === 0) {
    etiqueta.textContent = "Agotado";
    etiqueta.classList.add("etiqueta--agotado");
    etiqueta.hidden = false;
    tarjeta.classList.add("tarjeta--agotado");
  } else if (producto.destacado) {
    etiqueta.textContent = "Favorito";
    etiqueta.hidden = false;
  }
  return nodo;
}

function textoEstado(cantidad) {
  const controles = leerControles();
  const partes = [`Mostrando ${cantidad} ${cantidad === 1 ? "producto" : "productos"}`];
  partes.push(categoriaActiva === TODAS ? "en total" : `en «${categoriaActiva}»`);
  if (controles.texto) partes.push(`con «${buscador.value.trim()}» en el nombre`);
  if (controles.soloDisponibles) partes.push("(solo disponibles)");
  return `${partes.join(" ")}.`;
}

function renderizarCatalogo() {
  const lista = obtenerVisibles();
  if (lista.length === 0) {
    grilla.replaceChildren();
    estado.textContent = "No hay productos que coincidan con su búsqueda.";
    return;
  }
  const fragmento = document.createDocumentFragment();
  lista.forEach((producto) => fragmento.append(crearTarjeta(producto)));
  grilla.replaceChildren(fragmento);
  estado.textContent = textoEstado(lista.length);
}

function refrescar() {
  renderizarCatalogo();
  actualizarContadores();
}

function mostrarFantasmas(cantidad = NUM_FANTASMAS) {
  const fragmento = document.createDocumentFragment();
  for (let indice = 0; indice < cantidad; indice += 1) {
    const tarjeta = document.createElement("li");
    tarjeta.className = "tarjeta tarjeta--fantasma";
    tarjeta.setAttribute("aria-hidden", "true");

    const foto = document.createElement("div");
    foto.className = "tarjeta__foto";
    const cuerpo = document.createElement("div");
    cuerpo.className = "tarjeta__cuerpo";
    const lineaCorta = document.createElement("span");
    lineaCorta.className = "fantasma__linea fantasma__linea--corta";
    const lineaMedia = document.createElement("span");
    lineaMedia.className = "fantasma__linea";
    const lineaLarga = document.createElement("span");
    lineaLarga.className = "fantasma__linea";
    cuerpo.append(lineaCorta, lineaMedia, lineaLarga);
    tarjeta.append(foto, cuerpo);
    fragmento.append(tarjeta);
  }
  grilla.replaceChildren(fragmento);
}

function limpiarError() {
  estado.classList.remove("estado--error");
  estado.replaceChildren();
}

function mostrarError(error) {
  console.error(error);
  grilla.replaceChildren();
  estado.classList.add("estado--error");
  estado.textContent = `${mensajeError(error)} `;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "estado__reintentar";
  boton.textContent = "Reintentar";
  estado.append(boton);
  boton.focus();
}

function abrirDetalle(tarjeta) {
  const producto = productos.find((item) => item.id === Number(tarjeta.dataset.id));
  if (!producto) return;
  tarjetaAbierta = tarjeta;

  const imagen = document.querySelector("#detalle-img");
  imagen.onerror = () => {
    imagen.onerror = null;
    imagen.src = "img/sin-imagen.jpg";
  };
  imagen.src = producto.imagen;
  imagen.alt = producto.nombre;
  document.querySelector("#detalle-categoria").textContent = producto.categoria;
  document.querySelector("#detalle-titulo").textContent = producto.nombre;
  document.querySelector("#detalle-descripcion").textContent = producto.descripcion;
  document.querySelector("#detalle-precio").textContent = soles.format(producto.precio);
  document.querySelector("#detalle-stock").textContent = producto.stock === 0
    ? "Agotado"
    : `Stock: ${producto.stock} ${producto.stock === 1 ? "unidad" : "unidades"}`;
  dialogo.showModal();
}

contControles.addEventListener("click", (evento) => {
  const boton = evento.target.closest(".filtro");
  if (!boton || boton.dataset.categoria === categoriaActiva) return;
  categoriaActiva = boton.dataset.categoria;
  marcarBotonActivo();
  actualizarHash();
  refrescar();
});

contControles.addEventListener("input", (evento) => {
  if (evento.target.matches("#buscador")) refrescar();
});

contControles.addEventListener("change", (evento) => {
  if (evento.target.matches("#orden, #solo-disponibles")) refrescar();
});

grilla.addEventListener("click", (evento) => {
  const tarjeta = evento.target.closest(".tarjeta[data-id]");
  if (tarjeta) abrirDetalle(tarjeta);
});

grilla.addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter" && evento.key !== " ") return;
  const tarjeta = evento.target.closest(".tarjeta[data-id]");
  if (tarjeta && evento.target === tarjeta) {
    evento.preventDefault();
    abrirDetalle(tarjeta);
  }
});

estado.addEventListener("click", (evento) => {
  if (evento.target.closest(".estado__reintentar")) iniciar();
});

dialogo.addEventListener("click", (evento) => {
  if (evento.target.closest("[data-cerrar]") || evento.target === dialogo) dialogo.close();
});

dialogo.addEventListener("close", () => {
  if (tarjetaAbierta?.isConnected) tarjetaAbierta.focus();
  tarjetaAbierta = null;
});

window.addEventListener("hashchange", () => {
  if (productos.length === 0) return;
  categoriaActiva = categoriaDesdeHash(obtenerCategorias(productos));
  marcarBotonActivo();
  refrescar();
});

async function iniciar() {
  limpiarError();
  grilla.setAttribute("aria-busy", "true");
  estado.textContent = "Cargando productos…";
  mostrarFantasmas();
  try {
    const datos = await cargarProductos();
    const resultado = validarProductos(datos);
    mostrarAviso(resultado.descartados);
    productos = resultado.validos;
    const categorias = obtenerCategorias(productos);
    categoriaActiva = categoriaDesdeHash(categorias);
    renderizarFiltros(categorias);
    marcarBotonActivo();
    refrescar();
  } catch (error) {
    mostrarError(error);
  } finally {
    grilla.setAttribute("aria-busy", "false");
  }
}

iniciar();

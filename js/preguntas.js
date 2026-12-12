// Pulso · las preguntas. Cada respuesta guarda los valores por el id de la pregunta,
// así que una pregunta nunca se borra: se desactiva (para no perder lo ya respondido).
//
// tipo:    escala (0 a 100 con un deslizador) · una (una opción) · varias (varias opciones) · numero · texto
// momento: siempre (en cada aviso) · manana (solo en el primer aviso del día) · cierre (en el aviso de cierre del día)

export const PREGUNTAS_INICIALES = () => [
  { id: "animo", tipo: "escala", texto: "¿Cómo te sientes ahora mismo?", min: "Muy mal", max: "Muy bien", momento: "siempre", activa: true },
  { id: "energia", tipo: "escala", texto: "¿Cuánta energía tienes?", min: "Agotado", max: "Con mucha energía", momento: "siempre", activa: true },
  { id: "estres", tipo: "escala", texto: "¿Qué tan tenso o estresado estás?", min: "Nada", max: "Muchísimo", momento: "siempre", activa: true },
  { id: "concentracion", tipo: "escala", texto: "¿Qué tan concentrado estabas en lo que hacías?", min: "Nada", max: "Totalmente", momento: "siempre", activa: true },
  { id: "disfrute", tipo: "escala", texto: "¿Cuánto estabas disfrutando lo que hacías?", min: "Nada", max: "Muchísimo", momento: "siempre", activa: true },
  {
    id: "actividad", tipo: "una", texto: "¿Qué hacías justo antes del aviso?", momento: "siempre", activa: true,
    opciones: ["Clase", "Estudiar o leer para la U", "Trabajo u OPAL", "Leer por gusto", "Entrenar", "Comer", "Redes o celular", "Videos o series", "Jugar", "Hablar con alguien", "Transporte", "Tareas de la casa", "Descansar", "Otra cosa"],
  },
  { id: "con", tipo: "varias", texto: "¿Con quién estás?", momento: "siempre", activa: true, opciones: ["Solo", "Familia", "Pareja", "Amigos", "Compañeros de la U", "Gente de OPAL o del trabajo", "Desconocidos", "En línea"] },
  { id: "lugar", tipo: "una", texto: "¿Dónde estás?", momento: "siempre", activa: true, opciones: ["Casa", "Universidad", "Transporte", "Gym", "Afuera", "Otro lugar"] },
  { id: "celular", tipo: "una", texto: "En los últimos 15 minutos, ¿estuviste en el celular sin un propósito claro?", momento: "siempre", activa: true, opciones: ["Sí", "No"] },
  { id: "suenoHoras", tipo: "numero", texto: "¿Cuántas horas dormiste anoche?", momento: "manana", activa: true, minN: 0, maxN: 16, paso: 0.5, unidad: "h" },
  { id: "suenoCalidad", tipo: "escala", texto: "¿Qué tan bien dormiste?", min: "Muy mal", max: "Muy bien", momento: "manana", activa: true },
  { id: "dia", tipo: "escala", texto: "En general, ¿cómo estuvo tu día?", min: "Muy mal", max: "Muy bien", momento: "cierre", activa: true },
  { id: "avance", tipo: "escala", texto: "¿Cuánto avanzaste en lo que querías hacer hoy?", min: "Nada", max: "Todo", momento: "cierre", activa: true },
  { id: "nota", tipo: "texto", texto: "¿Algo que quieras anotar? (opcional)", momento: "siempre", activa: true, opcional: true },
];

export const TIPOS = { escala: "Escala de 0 a 100", una: "Una opción", varias: "Varias opciones", numero: "Número", texto: "Texto libre" };
export const MOMENTOS = { siempre: "En cada aviso", manana: "Solo en el primero del día", cierre: "En el cierre del día" };

// Las preguntas que van en un aviso.
export function preguntasPara(preguntas, aviso) {
  const vivas = preguntas.filter((p) => p.activa !== false);
  if (aviso?.tipo === "cierre") return vivas.filter((p) => p.momento === "cierre" || p.id === "nota");
  const primera = aviso?.n === 1;
  return vivas.filter((p) => p.momento === "siempre" || (p.momento === "manana" && primera));
}

// Preguntas guardadas + las nuevas que traiga una versión nueva de la app (por id).
export function mezclarPreguntas(guardadas) {
  const lista = Array.isArray(guardadas) && guardadas.length ? guardadas.map((p) => ({ ...p })) : PREGUNTAS_INICIALES();
  return lista.filter((p) => p && p.id && p.texto && TIPOS[p.tipo]);
}

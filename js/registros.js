// Cómo se parten los datos de Pulso en registros para sincronizar (módulo común).
//   ajustes/general     horario, cantidad de avisos, ntfy, estilo      → los escribe la app
//   preguntas/<id>      cada pregunta (con su orden)                    → los escribe la app
//   respuestas/<id>     cada respuesta (id = id del aviso)              → los escribe la app
//   dias/<fecha>        el horario de avisos de ese día, ya fijado      → lo escribe el revisor
//   envios/<id>         cada aviso que mandó a ntfy                     → los escribe el revisor
//   revisor/ultimo      el último «Programar ahora» atendido            → lo escribe el revisor
// Al estar separados, la app y el revisor nunca se pisan.

export function aRegistros(d) {
  return [
    { col: "ajustes", id: "general", ...d.ajustes },
    ...(d.preguntas || []).map((p, i) => ({ col: "preguntas", ...p, orden: i })),
    ...(d.respuestas || []).map((r) => ({ col: "respuestas", ...r })),
    ...Object.entries(d.dias || {}).map(([id, x]) => ({ col: "dias", id, ...x })),
    ...Object.entries(d.envios || {}).map(([id, x]) => ({ col: "envios", id, ...x })),
    ...(d.revisor ? [{ col: "revisor", id: "ultimo", ...d.revisor }] : []),
  ];
}

const sin = (r) => {
  const { col, id, updatedAt, dev, deleted, orden, ...resto } = r;
  return resto;
};

export function desdeRegistros(regs) {
  const vivos = regs.filter((r) => !r.deleted);
  const aj = vivos.find((r) => r.col === "ajustes" && r.id === "general");
  const preguntas = vivos.filter((r) => r.col === "preguntas").sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)).map((r) => ({ id: r.id, ...sin(r) }));
  const respuestas = vivos.filter((r) => r.col === "respuestas").map((r) => ({ id: r.id, ...sin(r) })).sort((a, b) => (a.enviada || 0) - (b.enviada || 0));
  const dias = {};
  for (const r of vivos.filter((x) => x.col === "dias")) dias[r.id] = sin(r);
  const envios = {};
  for (const r of vivos.filter((x) => x.col === "envios")) envios[r.id] = sin(r);
  const rev = vivos.find((r) => r.col === "revisor" && r.id === "ultimo");
  return { ajustes: aj ? sin(aj) : {}, preguntas, respuestas, dias, envios, revisor: rev ? sin(rev) : null };
}

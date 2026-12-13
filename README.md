# Pulso

Muestreo de experiencias para ti solo. Pulso te manda al celular, por ntfy, de 4 a 6 avisos al día a horas al azar dentro de tu horario despierto. En cada uno respondes en menos de un minuto cómo te sientes, cuánta energía tienes, qué hacías, con quién y dónde estabas. Después cruza tus respuestas con lo que ya registras en tus otras apps (Gym, Semestre, Finanzas, Paideia y Notas) y estima modelos multinivel sobre ti mismo.

Abrir la app: https://airktcher27.github.io/pulso-app/

## Cómo funciona

- **Horario al azar por bloques.** Tu día despierto (configurable por día de la semana) se parte en tantos bloques como avisos quieras, y en cada bloque cae un aviso a un minuto al azar, con una separación mínima entre avisos. Es el muestreo estratificado que usan ESMira y la mayoría de los estudios de experiencias. El azar sale de una semilla tuya, así que el plan del día es el mismo en todos tus dispositivos.
- **Nunca te escribe dormido.** Fuera de tu horario no hay avisos. Puedes apagar días, pausar hasta una fecha o apagar todo.
- **El revisor.** Un GitHub Action (`.github/workflows/programar.yml`) corre dos veces por hora, lee tus datos cifrados, fija el plan del día y deja en ntfy los avisos de las próximas 2 h y media con entrega programada. ntfy los guarda y te los entrega al minuto exacto, aunque GitHub se atrase.
- **Ventana para responder.** Cada aviso queda abierto 30 minutos (configurable). Si respondes tarde, la respuesta queda marcada.
- **Preguntas.** Ánimo, energía, estrés, concentración y disfrute (deslizadores de 0 a 100), actividad, compañía, lugar y uso del celular sin propósito. En el primer aviso del día, cuánto y qué tan bien dormiste. Opcional: un cierre del día media hora antes de tu hora de dormir. Puedes editar, reordenar, desactivar y agregar preguntas. Las preguntas no se borran, para no perder lo ya respondido.
- **Análisis.** Cumplimiento por semana, medias por hora, día de la semana, actividad, compañía y lugar, tendencia día a día, cruces con tus apps y un modelo multinivel con intercepto aleatorio por día (REML, lo mismo que `lmer(y ~ x + (1 | dia))`), con las variables de momento partidas en su parte dentro del día y entre días. El CSV trae una fila por respuesta y sirve para los scripts de `analisis/` (R con lme4 y Python con statsmodels).

## Tus datos

Las respuestas viven en este dispositivo (IndexedDB) y se sincronizan cifradas (AES-GCM, la contraseña nunca sale de tus dispositivos) en el repo privado `pulso-datos`, igual que tus otras apps. Los cruces leen las otras apps en el mismo navegador: solo funcionan donde las tengas abiertas y sincronizadas. El registro de cada ronda del revisor es público en GitHub, pero solo dice cuántos avisos programó.

## Para ponerla a andar

1. **Haz público `pulso-app`** (Settings → General → Danger Zone → Change visibility). Así GitHub Pages y las Actions son gratis. Tus datos siguen en `pulso-datos`, que es privado.
2. **Activa Pages**: Settings → Pages → Deploy from a branch → `main` / `(root)`.
3. **Crea un token fine-grained** (GitHub → Settings → Developer settings → Fine-grained tokens) con acceso solo a `pulso-datos` y `pulso-app`, y estos permisos: *Contents: Read and write* y *Actions: Read and write*.
4. **Abre la app**, toca Conectar, escribe tu usuario, `pulso-datos` y el token, y crea una contraseña de cifrado solo para Pulso.
5. **En Ajustes → Avisos al celular**, toca «Generar mi tema» y suscríbete a ese tema en la app de ntfy del celular. Toca «Mandarme un aviso de prueba».
6. **Crea dos secretos** en `pulso-app` (Settings → Secrets and variables → Actions): `PULSO_TOKEN` (el mismo token) y `PULSO_CLAVE` (tu contraseña de Pulso).
7. En Ajustes, toca **Programar ahora**. Desde ahí el revisor corre solo.
8. Si quieres, crea la etiqueta: `git tag v0.1.0 && git push origin v0.1.0`.

## Apariencia

Además de Sereno, Daylight, Panel, Gatitos y Tinta, Pulso tiene el estilo **Sobrio** (12 tonos, en claro, oscuro y negro) y la opción **Movimiento** (Según el sistema, Completo, Suave o Apagado) en Ajustes. Vienen de la base común `diseno-apps`: el estilo, el tono y el movimiento que elijas se comparten con tus otras apps en el mismo navegador.

## Desarrollo

Sin dependencias ni compilación. Pruebas: `node --test pruebas/*.test.mjs`. La carpeta `js/comun/` es el módulo de sincronización compartido con tus otras apps: no se cambia aquí sin cambiarlo en todas.

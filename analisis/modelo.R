# Pulso · modelos multinivel con el CSV que exporta la app (Análisis → Descargar CSV).
# Momentos (nivel 1) anidados en días (nivel 2). Necesita: install.packages(c("lme4", "lmerTest"))
library(lme4)
library(lmerTest)

d <- read.csv("pulso.csv", stringsAsFactors = FALSE)   # cambia el nombre por el de tu archivo
d <- subset(d, tipo == "aviso")                         # solo los avisos al azar (sin registros propios)

# Separar una variable de momento en su parte dentro del día y entre días.
partir <- function(x, dia) {
  m <- ave(x, dia, FUN = function(v) mean(v, na.rm = TRUE))
  list(dentro = x - m, entre = m - mean(tapply(x, dia, mean, na.rm = TRUE), na.rm = TRUE))
}
e <- partir(d$energia, d$fecha); d$energia_dentro <- e$dentro; d$energia_entre <- e$entre
d$celular01 <- ifelse(d$celular == "Sí", 1, ifelse(d$celular == "No", 0, NA))
d$hora_c <- d$hora - 14
d$finde <- as.integer(d$dia_semana %in% c(0, 6))

# 1) Cuánto de tu ánimo varía entre días (ICC)
m0 <- lmer(animo ~ 1 + (1 | fecha), data = d, REML = TRUE)
vc <- as.data.frame(VarCorr(m0)); cat("ICC:", round(vc$vcov[1] / sum(vc$vcov), 3), "\n")

# 2) Modelo con predictores de momento y de día
m1 <- lmer(animo ~ energia_dentro + energia_entre + celular01 + hora_c + finde + (1 | fecha), data = d, REML = TRUE)
summary(m1)

# 3) Pendiente aleatoria: ¿el efecto de la energía cambia de un día a otro?
m2 <- lmer(animo ~ energia_dentro + energia_entre + (1 + energia_dentro | fecha), data = d, REML = TRUE)
anova(m1, m2, refit = FALSE)

# 4) Con tus apps (columnas que vienen vacías si esa app no estaba en el dispositivo):
# m3 <- lmer(animo ~ energia_dentro + entreno + suenoHoras + tareas_hechas + (1 | fecha), data = d)
# Para errores autocorrelacionados dentro del día (AR1): nlme::lme(..., correlation = corAR1(form = ~ 1 | fecha))

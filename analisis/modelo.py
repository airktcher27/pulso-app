"""Pulso · modelo multinivel con el CSV que exporta la app (Análisis → Descargar CSV).

Momentos (nivel 1) dentro de días (nivel 2), intercepto aleatorio por día, REML.
Necesita: pip install pandas statsmodels
"""
import sys

import pandas as pd
import statsmodels.formula.api as smf

archivo = sys.argv[1] if len(sys.argv) > 1 else "pulso.csv"
d = pd.read_csv(archivo)
d = d[d["tipo"] == "aviso"].copy()  # solo los avisos al azar

# Partir la energía en su parte dentro del día y entre días
media_dia = d.groupby("fecha")["energia"].transform("mean")
d["energia_dentro"] = d["energia"] - media_dia
d["energia_entre"] = media_dia - d.groupby("fecha")["energia"].mean().mean()
d["celular01"] = d["celular"].map({"Sí": 1, "No": 0})
d["hora_c"] = d["hora"] - 14
d["finde"] = d["dia_semana"].isin([0, 6]).astype(int)

cols = ["animo", "energia_dentro", "energia_entre", "celular01", "hora_c", "finde", "fecha"]
m = smf.mixedlm("animo ~ energia_dentro + energia_entre + celular01 + hora_c + finde",
                d.dropna(subset=cols), groups="fecha").fit(reml=True)
print(m.summary())
tau2 = float(m.cov_re.iloc[0, 0])
print("ICC (con predictores):", round(tau2 / (tau2 + m.scale), 3))

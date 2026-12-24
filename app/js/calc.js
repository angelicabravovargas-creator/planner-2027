// Planner 2027 · cálculos puros de fitness y universidad (probados automáticamente).

// Ejercicios escritos «nombre; series; repeticiones; kg», uno por línea.
export function parseExercises(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, sets, reps, kgv] = l.split(/[;|]/).map((x) => x.trim());
    const n = (v) => (v === undefined || v === '' || Number.isNaN(Number(String(v).replace(',', '.'))) ? null : Number(String(v).replace(',', '.')));
    return { name, sets: n(sets), reps: n(reps), kg: n(kgv) };
  }).filter((e) => e.name);
}

// Promedio ponderado y nota necesaria en lo pendiente (escala chilena 1,0–7,0).
export function courseGrades(evals, pass = 4) {
  const graded = evals.filter((e) => e.grade != null && e.grade !== '');
  const pending = evals.filter((e) => e.grade == null || e.grade === '');
  const wG = graded.reduce((s, e) => s + (Number(e.weight) || 0), 0);
  const wP = pending.reduce((s, e) => s + (Number(e.weight) || 0), 0);
  let avg = null;
  if (graded.length) avg = wG > 0 ? graded.reduce((s, e) => s + Number(e.grade) * (Number(e.weight) || 0), 0) / wG : graded.reduce((s, e) => s + Number(e.grade), 0) / graded.length;
  let needed = null;
  if (wP > 0 && wG + wP > 0) needed = (pass * (wG + wP) - graded.reduce((s, e) => s + Number(e.grade) * (Number(e.weight) || 0), 0)) / wP;
  return { avg, needed, graded: graded.length, pending: pending.length, weightTotal: wG + wP };
}

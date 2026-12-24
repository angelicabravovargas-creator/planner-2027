// Planner 2027 · lógica financiera (sin dependencias del navegador, probada automáticamente).
// Reglas: una transferencia entre cuentas propias, un pago de tarjeta o un aporte a ahorro
// NO son ingresos ni gastos; solo mueven dinero de un lugar a otro.

export const TXN_KINDS = {
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  transferencia: 'Transferencia entre mis cuentas',
  pago_tarjeta: 'Pago de tarjeta de crédito',
  ahorro: 'Aporte a una meta de ahorro',
  retiro: 'Retiro desde una meta de ahorro',
};

export const ACCOUNT_KINDS = {
  corriente: 'Cuenta corriente', vista: 'Cuenta vista / RUT', ahorro: 'Cuenta de ahorro', efectivo: 'Efectivo',
  tarjeta: 'Tarjeta de crédito', inversion: 'Inversión', otra: 'Otra',
};

export const DEFAULT_CATEGORIES = {
  gasto: ['Supermercado', 'Alimentación fuera', 'Transporte', 'Vivienda', 'Cuentas básicas', 'Salud', 'Suplementos', 'Deporte', 'Educación',
    'Cuidado personal', 'Ropa', 'Hogar', 'Entretenimiento', 'Suscripciones', 'Regalos', 'Viajes', 'Mascotas', 'Emprendimientos', 'Deudas e intereses', 'Otros'],
  ingreso: ['Sueldo', 'Bonos', 'Emprendimientos', 'Ventas', 'Reembolsos', 'Intereses', 'Otros ingresos'],
};

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const inRange = (t, from, to) => t.date && t.date >= from && t.date <= to;

// Resumen de un período. txns: transacciones vigentes (sin borrar).
export function periodSummary(txns, from, to) {
  let ingresos = 0, gastos = 0, aportes = 0, retiros = 0, hormiga = 0, hormigaN = 0;
  const porCategoria = {};
  const ingresosPorCategoria = {};
  let count = 0;
  for (const t of txns) {
    if (!inRange(t, from, to)) continue;
    count++;
    const a = Math.abs(n(t.amount));
    if (t.kind === 'gasto') {
      gastos += a;
      const c = t.category || 'Otros';
      porCategoria[c] = (porCategoria[c] || 0) + a;
      if (a > 0 && a < 5000) { hormiga += a; hormigaN++; }
    } else if (t.kind === 'ingreso') {
      ingresos += a;
      const c = t.category || 'Otros ingresos';
      ingresosPorCategoria[c] = (ingresosPorCategoria[c] || 0) + a;
    } else if (t.kind === 'ahorro') aportes += a;
    else if (t.kind === 'retiro') retiros += a;
  }
  const ahorroNeto = aportes - retiros;
  return {
    count, ingresos, gastos, balance: ingresos - gastos, aportes, retiros, ahorroNeto,
    tasaAhorro: ingresos > 0 ? (ahorroNeto / ingresos) * 100 : null,
    porCategoria, ingresosPorCategoria, hormiga, hormigaN,
  };
}

// Movimiento de una transacción sobre una cuenta (positivo = entra dinero o baja la deuda).
export function accountDelta(t, accountId, savingAccount = {}) {
  const a = Math.abs(n(t.amount));
  let d = 0;
  switch (t.kind) {
    case 'gasto': if (t.accountId === accountId) d -= a; break;
    case 'ingreso': if (t.accountId === accountId) d += a; break;
    case 'transferencia':
    case 'pago_tarjeta':
      if (t.accountId === accountId) d -= a;
      if (t.toAccountId === accountId) d += a;
      break;
    case 'ahorro':
      if (t.accountId === accountId) d -= a;
      if (savingAccount[t.savingId] && savingAccount[t.savingId] === accountId) d += a;
      break;
    case 'retiro':
      if (savingAccount[t.savingId] && savingAccount[t.savingId] === accountId) d -= a;
      if (t.accountId === accountId) d += a;
      break;
    default: break;
  }
  return d;
}

export function accountBalance(acc, txns, savings = [], upTo = '9999-12-31') {
  const savingAccount = Object.fromEntries(savings.map((s) => [s.id, s.accountId || null]));
  let bal = n(acc.initial);
  for (const t of txns) {
    if (!t.date || t.date > upTo) continue;
    if (acc.initialDate && t.date < acc.initialDate) continue; // el saldo inicial ya incluye lo anterior
    bal += accountDelta(t, acc.id, savingAccount);
  }
  return bal;
}

export function savingBalance(s, txns, upTo = '9999-12-31') {
  let v = n(s.initial);
  for (const t of txns) {
    if (t.savingId !== s.id || !t.date || t.date > upTo) continue;
    if (t.kind === 'ahorro') v += Math.abs(n(t.amount));
    else if (t.kind === 'retiro') v -= Math.abs(n(t.amount));
  }
  return v;
}

// Patrimonio = saldos de cuentas (las tarjetas restan) + ahorros que no están dentro de una cuenta.
export function netWorth(accounts, savings, txns, upTo = '9999-12-31') {
  const cuentas = accounts.reduce((s, a) => s + accountBalance(a, txns, savings, upTo), 0);
  const sobres = savings.filter((s) => !s.accountId).reduce((s, x) => s + savingBalance(x, txns, upTo), 0);
  const deudas = accounts.filter((a) => a.kind === 'tarjeta').reduce((s, a) => s + Math.min(0, accountBalance(a, txns, savings, upTo)), 0);
  return { cuentas, sobres, deudas, total: cuentas + sobres };
}

// Presupuesto vs real por categoría.
export function budgetComparison(budget = {}, porCategoria = {}) {
  const cats = new Set([...Object.keys(budget).filter((k) => n(budget[k]) > 0), ...Object.keys(porCategoria)]);
  return [...cats].map((c) => {
    const plan = n(budget[c]);
    const real = porCategoria[c] || 0;
    return { category: c, plan, real, diff: plan - real, pct: plan > 0 ? (real / plan) * 100 : null };
  }).sort((a, b) => b.real - a.real || b.plan - a.plan);
}

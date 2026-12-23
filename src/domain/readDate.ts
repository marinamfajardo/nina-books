/**
 * Datas de leitura sem dia: o app guarda uma data AAAA-MM-DD (para ordenar e
 * contar nas estatísticas) e marca o quanto dela é conhecido.
 * 'mes' = só mês e ano · 'ano' = só o ano · 'nao' = não lembro.
 */
export type Approx = 'ano' | 'mes' | 'nao';
export interface MonthYear { year?: number; month?: number }

export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const pad = (n: number) => String(n).padStart(2, '0');

/** Converte o que a pessoa escolheu em data guardada. `end`: usa o fim do período (conclusão). */
export function toStored(v: MonthYear, today: string, end: boolean, fallback = today): { date: string; approx: Approx } {
  const y = v.year && v.year >= 1900 && v.year <= 2100 ? v.year : undefined;
  if (!y) return { date: fallback, approx: 'nao' };
  let date: string;
  if (v.month) date = `${y}-${pad(v.month)}-${end ? pad(new Date(y, v.month, 0).getDate()) : '01'}`;
  else date = end ? `${y}-12-31` : `${y}-01-01`;
  if (date > today) date = today;
  return { date, approx: v.month ? 'mes' : 'ano' };
}

/** O contrário: o que mostrar nos campos Ano/Mês. Datas exatas antigas viram mês e ano. */
export function fromStored(date?: string, approx?: Approx): MonthYear {
  if (!date || approx === 'nao') return {};
  const year = Number(date.slice(0, 4));
  return approx === 'ano' ? { year } : { year, month: Number(date.slice(5, 7)) };
}

/** Texto: "março de 2023", "2023" ou "Não lembro". Datas exatas aparecem como mês e ano. */
export function readDateLabel(date?: string, approx?: Approx) {
  if (!date || approx === 'nao') return 'Não lembro';
  if (approx === 'ano') return date.slice(0, 4);
  return `${MONTHS[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
}

/** Data de conclusão que vale para estatísticas por ano/mês (sem as de "não lembro"). */
export const knownFinish = (r: { finishedAt?: string; approx?: Approx }) => (r.approx === 'nao' ? undefined : r.finishedAt);

/** Como era o início antes de existir `startApprox`: leitura antiga começava no mesmo dia em que terminava. */
export function startApproxOf(r: { startedAt: string; finishedAt?: string; approx?: Approx; startApprox?: Approx }): Approx | undefined {
  if (r.startApprox) return r.startApprox;
  if ((r.approx === 'ano' || r.approx === 'mes') && r.startedAt === r.finishedAt) return 'nao';
  return undefined;
}

import { MONTHS, type MonthYear } from '../domain/readDate';

/** Ano + mês, sem dia. Ano em branco = "Não lembro". */
export function MonthYearPicker({ label, value, onChange }: { label: string; value: MonthYear; onChange: (v: MonthYear) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="grid2">
        <input inputMode="numeric" placeholder="Ano (não lembro)" aria-label={`${label}: ano`} value={value.year ?? ''}
          onChange={(e) => {
            const year = Number(e.target.value.replace(/\D/g, '').slice(0, 4)) || undefined;
            onChange({ year, month: year ? value.month : undefined });
          }} />
        <select aria-label={`${label}: mês`} value={value.month ?? ''} disabled={!value.year} onChange={(e) => onChange({ ...value, month: Number(e.target.value) || undefined })}>
          <option value="">{value.year ? 'Mês: não lembro' : '—'}</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>
    </div>
  );
}

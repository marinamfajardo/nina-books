import { useState } from 'react';
import { db, type Reading } from '../db';
import { fromStored, startApproxOf, toStored } from '../domain/readDate';
import { today } from '../domain/stats';
import { MonthYearPicker } from './MonthYearPicker';
import { Modal, useToast } from './ui';

/** Muda o início e a conclusão de uma leitura (só mês e ano). */
export function ReadingDatesModal({ reading, onClose }: { reading: Reading; onClose: () => void }) {
  const toast = useToast();
  const [start, setStart] = useState(() => fromStored(reading.startedAt, startApproxOf(reading)));
  const [end, setEnd] = useState(() => fromStored(reading.finishedAt, reading.approx));
  const ended = reading.outcome !== 'andamento';

  const save = async () => {
    const now = today();
    const f = ended ? toStored(end, now, true, reading.finishedAt ?? now) : undefined;
    const s = toStored(start, now, false, f?.date ?? reading.startedAt);
    await db.readings.update(reading.id, {
      startedAt: f && s.date > f.date ? f.date : s.date,
      startApprox: s.approx,
      ...(f ? { finishedAt: f.date, approx: f.approx } : {}),
    });
    toast('Datas atualizadas 📅');
    onClose();
  };

  return (
    <Modal title="📅 Datas da leitura" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <MonthYearPicker label="Comecei em" value={start} onChange={setStart} />
        {ended && <MonthYearPicker label={reading.outcome === 'abandonada' ? 'Parei em' : 'Terminei em'} value={end} onChange={setEnd} />}
        <p className="small muted" style={{ margin: 0 }}>Só mês e ano, sem dia. Deixe o ano em branco se não lembrar.</p>
        <button type="submit" className="block">Salvar datas</button>
      </form>
    </Modal>
  );
}

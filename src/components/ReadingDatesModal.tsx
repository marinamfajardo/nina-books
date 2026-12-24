import { useState } from 'react';
import type { Reading } from '../db';
import { setReadingDates } from '../data/saveDraft';
import { fromStored, startApproxOf } from '../domain/readDate';
import { MonthYearPicker } from './MonthYearPicker';
import { Modal, useToast } from './ui';

/** Muda o início e a conclusão de uma leitura (só mês e ano). */
export function ReadingDatesModal({ reading, onClose }: { reading: Reading; onClose: () => void }) {
  const toast = useToast();
  const [start, setStart] = useState(() => fromStored(reading.startedAt, startApproxOf(reading)));
  const [end, setEnd] = useState(() => fromStored(reading.finishedAt, reading.approx));
  const ended = reading.outcome !== 'andamento';

  const save = async () => {
    await setReadingDates(reading.id, start, ended ? end : undefined);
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

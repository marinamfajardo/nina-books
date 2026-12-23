import { MonthYearPicker } from './MonthYearPicker';
import { toStored, type MonthYear } from '../domain/readDate';
import { today } from '../domain/stats';
import { useState } from 'react';
import { db, type Status } from '../db';
import { changeStatus, deleteBook, updateBook } from '../data/actions';
import { useList } from '../data/hooks';
import { STATUS_LABEL, STATUSES } from '../domain/constants';
import { Modal, useToast } from './ui';

type Action = 'local' | 'status' | 'genero' | 'tag' | 'saga' | null;

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];

/** Barra que aparece quando há livros selecionados na estante: muda vários de uma vez. */
export function BulkBar({ ids, total, onAll, onDone }: { ids: string[]; total: number; onAll: () => void; onDone: () => void }) {
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<Status>('lido');
  const [when, setWhen] = useState<MonthYear>({});
  const locations = useList('location');
  const genres = useList('genre');
  const tags = useList('tag');
  const n = ids.length;
  const livros = (k: number) => `${k} ${k === 1 ? 'livro' : 'livros'}`;

  const each = async (fn: (id: string) => Promise<unknown>) => {
    for (const id of ids) await fn(id);
  };
  const finish = (msg: string) => {
    toast(msg);
    setAction(null);
    setMenu(false);
    setValue('');
    onDone();
  };

  const apply = async () => {
    const v = value.trim();
    if (action === 'local') {
      await each((id) => updateBook(id, { location: v || undefined }));
      finish(v ? `📍 ${livros(n)} em “${v}”` : `📍 Local apagado de ${livros(n)}`);
    } else if (action === 'status') {
      const w = toStored(when, today(), true);
      await each((id) => changeStatus(id, status, w.date, status === 'lido' || status === 'desisti' ? w.approx : undefined));
      finish(`${livros(n)} em “${STATUS_LABEL[status]}”`);
    } else if (action === 'genero' && v) {
      await each(async (id) => { const b = await db.books.get(id); if (b) await updateBook(id, { genres: uniq([...b.genres, v]) }); });
      finish(`Gênero “${v}” colocado em ${livros(n)}`);
    } else if (action === 'tag' && v) {
      const t = v.replace(/^#/, '');
      await each(async (id) => { const b = await db.books.get(id); if (b) await updateBook(id, { tags: uniq([...b.tags, t]) }); });
      finish(`#${t} colocada em ${livros(n)}`);
    } else if (action === 'saga') {
      await each((id) => updateBook(id, { series: v || undefined, ...(v ? {} : { seriesNumber: undefined }) }));
      finish(v ? `📚 ${livros(n)} na saga “${v}”` : `Saga tirada de ${livros(n)}`);
    }
  };

  const favorite = async (on: boolean) => {
    await each((id) => updateBook(id, { favorite: on }));
    finish(on ? `♥ ${livros(n)} nos favoritos` : `${livros(n)} fora dos favoritos`);
  };

  const remove = async () => {
    if (!confirm(`Apagar ${livros(n)} e tudo deles (anotações, fotos, sessões)? Isso não pode ser desfeito.`)) return;
    await each((id) => deleteBook(id));
    finish(`🗑️ ${livros(n)} apagados`);
  };

  const options = action === 'local' ? locations : action === 'genero' ? genres : action === 'tag' ? tags : [];
  const titles: Record<Exclude<Action, null>, string> = {
    local: '📍 Mudar localização', status: '📖 Mudar status', genero: '🏷️ Adicionar gênero', tag: '# Adicionar tag', saga: '📚 Colocar em uma saga',
  };

  return (
    <>
      <div className="bulk-bar">
        <span className="small"><b>{n}</b> {n === 1 ? 'selecionado' : 'selecionados'}</span>
        <button className="ghost small" onClick={onAll}>{n === total ? 'Nenhum' : 'Todos'}</button>
        <button className="small" disabled={!n} onClick={() => setMenu(true)}>O que fazer?</button>
      </div>

      {menu && !action && (
        <Modal title={`Com ${livros(n)}…`} onClose={() => setMenu(false)}>
          <div className="stack">
            <button className="secondary block" onClick={() => setAction('local')}>📍 Mudar localização</button>
            <button className="secondary block" onClick={() => setAction('status')}>📖 Mudar status</button>
            <button className="secondary block" onClick={() => setAction('genero')}>🏷️ Adicionar gênero</button>
            <button className="secondary block" onClick={() => setAction('tag')}># Adicionar tag</button>
            <button className="secondary block" onClick={() => setAction('saga')}>📚 Colocar em uma saga</button>
            <div className="row">
              <button className="secondary grow" onClick={() => favorite(true)}>♥ Favoritar</button>
              <button className="secondary grow" onClick={() => favorite(false)}>Desfavoritar</button>
            </div>
            <button className="danger block" onClick={remove}>🗑️ Apagar {livros(n)}</button>
          </div>
        </Modal>
      )}

      {action && (
        <Modal title={titles[action]} onClose={() => { setAction(null); setValue(''); }}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void apply(); }}>
            {action === 'status' ? (
              <label className="field"><span>Novo status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                  {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
              </label>
            ) : (
              <>
                <label className="field">
                  <span>{action === 'local' ? 'Onde eles estão?' : action === 'saga' ? 'Nome da saga / coleção' : action === 'genero' ? 'Gênero' : 'Tag'}</span>
                  <input autoFocus value={value} onChange={(e) => setValue(e.target.value)}
                    placeholder={action === 'local' ? 'Ex.: Estante da sala' : action === 'saga' ? 'Ex.: Harry Potter' : ''} />
                </label>
                {options.length > 0 && (
                  <div className="chips">
                    {options.map((o) => (
                      <button type="button" key={o} className={`chip${value === o ? ' on' : ''}`} onClick={() => setValue(o)}>{action === 'tag' ? `#${o}` : o}</button>
                    ))}
                  </div>
                )}
                {(action === 'local' || action === 'saga') && <p className="small muted">Deixe em branco para apagar {action === 'local' ? 'a localização' : 'a saga'} desses livros.</p>}
              </>
            )}
            {action === 'status' && (status === 'lido' || status === 'desisti') && (
              <>
                <MonthYearPicker label={status === 'lido' ? 'Quando terminou?' : 'Quando parou?'} value={when} onChange={setWhen} />
                <p className="small muted">Deixe o ano em branco se não lembrar. Dá para mudar depois em cada livro, na aba Leitura.</p>
              </>
            )}
            <button type="submit" className="block" disabled={(action === 'genero' || action === 'tag') && !value.trim()}>Aplicar em {livros(n)}</button>
          </form>
        </Modal>
      )}
    </>
  );
}

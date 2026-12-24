import { geoNaturalEarth1, geoPath } from 'd3-geo';
import type { Feature, GeoJsonProperties, Geometry } from 'geojson';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import type { Book } from '../db';
import { booksByCountry, countryFromNumeric, countryName, countryNumeric } from '../domain/countries';
import { STATUS_LABEL } from '../domain/constants';
import { Cover } from './ui';

const W = 960;
const H = 500;

/**
 * Mapa-múndi pelos países onde os livros foram escritos.
 * `mode`: 'lidos' pinta só os livros lidos; 'todos' pinta todos os cadastrados.
 * Tocando em qualquer país, aparecem todos os livros escritos lá.
 */
export function WorldMap({ books, mode = 'lidos' }: { books: Book[]; mode?: 'lidos' | 'todos' }) {
  const [shapes, setShapes] = useState<Feature<Geometry, GeoJsonProperties>[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    // o desenho do mapa só é carregado quando a tela abre
    void import('world-atlas/countries-110m.json').then((m) => {
      const topo = (m.default ?? m) as unknown as Topology;
      const fc = feature(topo, topo.objects.countries) as unknown as { features: Feature<Geometry, GeoJsonProperties>[] };
      setShapes(fc.features.filter((f) => String(f.id) !== '010')); // sem a Antártida
    });
  }, []);

  const byCountry = useMemo(() => booksByCountry(books, mode === 'lidos'), [books, mode]);
  const byNumeric = useMemo(() => new Map([...byCountry].map(([code, list]) => [countryNumeric(code), { code, list }])), [byCountry]);
  const max = Math.max(1, ...[...byCountry.values()].map((l) => l.length));
  const path = useMemo(() => {
    if (!shapes) return null;
    const projection = geoNaturalEarth1().fitSize([W, H], { type: 'FeatureCollection', features: shapes });
    return geoPath(projection);
  }, [shapes]);

  const ranking = [...byCountry].sort((a, b) => b[1].length - a[1].length);
  const sel = selected ? byCountry.get(selected) ?? [] : undefined;
  const withoutCountry = books.filter((b) => (mode === 'todos' || b.status === 'lido' || b.status === 'relendo') && !b.country).length;

  return (
    <div className="card">
      <div className="row between">
        <h3 style={{ margin: 0 }}>{mode === 'lidos' ? '🌍 Países dos livros que li' : '🗺️ Países dos livros que tenho'}</h3>
        <span className="small muted">{byCountry.size} país(es)</span>
      </div>
      <div className="world-map">
        {path && shapes ? (
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={mode === 'lidos' ? 'Mapa-múndi dos livros lidos' : 'Mapa-múndi dos livros que tenho'}>
            {shapes.map((f, i) => {
              const hit = byNumeric.get(String(f.id));
              const code = hit?.code ?? countryFromNumeric(String(f.id));
              const level = hit ? Math.min(4, Math.ceil((hit.list.length / max) * 4)) : 0;
              return (
                <path
                  key={`${String(f.id)}-${i}`}
                  d={path(f) ?? undefined}
                  className={`country l${level}${code && code === selected ? ' sel' : ''}`}
                  onClick={() => code && setSelected(code === selected ? null : code)}
                >
                  <title>{code ? countryName(code) : String(f.properties?.name ?? '')}{hit ? `: ${hit.list.length} livro(s)` : ''}</title>
                </path>
              );
            })}
          </svg>
        ) : <p className="small muted">Carregando o mapa…</p>}
      </div>

      {sel && selected && (
        <div className="mt map-country">
          <div className="row between">
            <b>{countryName(selected)}</b>
            <span className="small muted">{sel.length ? `${sel.length} livro(s) ${mode === 'lidos' ? 'lido(s)' : ''}` : ''}</span>
          </div>
          {sel.length ? (
            <div className="strip">
              {sel.map((b) => (
                <Link key={b.id} to={`/livro/${b.id}`} className="strip-item">
                  <Cover book={b} />
                  <div className="small ellipsis" style={{ fontWeight: 700, marginTop: 4 }}>{b.title}</div>
                  <div className="small muted">{STATUS_LABEL[b.status]}</div>
                </Link>
              ))}
            </div>
          ) : <p className="small muted">{mode === 'lidos' ? 'Você ainda não leu livros escritos aqui.' : 'Você ainda não tem livros escritos aqui.'}</p>}
        </div>
      )}

      {ranking.length > 0 ? (
        <div className="chips mt">
          {ranking.map(([code, list]) => (
            <button key={code} className={`chip${code === selected ? ' on' : ''}`} onClick={() => setSelected(code === selected ? null : code)}>
              {countryName(code)} · {list.length}
            </button>
          ))}
        </div>
      ) : (
        <p className="small muted mt">Informe o país onde cada livro foi escrito (em Editar) para pintar o mapa. Toque em qualquer país para ver os livros de lá.</p>
      )}
      {withoutCountry > 0 && ranking.length > 0 && <p className="small muted">{withoutCountry} livro(s) {mode === 'lidos' ? 'lido(s) ' : ''}ainda sem país.</p>}
    </div>
  );
}

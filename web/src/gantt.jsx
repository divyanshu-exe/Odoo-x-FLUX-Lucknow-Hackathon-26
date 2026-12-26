import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './gantt.css';

// Gantt chart: one row per resource (instructor, vehicle, learner...) on a
// shared time axis. Built to stay cheap with many rows and bars:
// - Each row is memoised. Selecting a bar re-renders only the row that holds
//   it, and the live "now" line re-renders only itself.
// - Grid lines, chart-wide shading (night) and the "now" line are drawn once
//   for the whole chart, not once per row.
// - Bars are placed in % of the time window, so zooming only changes a CSS
//   width and needs no JavaScript layout work.
//
// Props
//   from, to       visible window, epoch ms
//   ticks          [{ at, label?, major? }] vertical grid lines, labelled on the axis
//   rows           [{ id, label, sub?, labelTitle?, aside?, load?, loadTitle?, group?, bars?, shades?, markers? }]
//                    bar:    { id, from, to, className?, text?, title?, passive?, data? }
//                    shade:  { from, to, className?, title? }   background band in one row
//                    marker: { id, at, className?, title? }     a single moment
//                    group:  true makes the row a section heading
//                    load:   0..1, drawn as a small meter under the row label
//   shades         [{ from, to, className? }] background bands across all rows
//   showNow        live "now" line (and scroll to it when zoomed in)
//   selectedId     id of the highlighted bar
//   onBarClick     (bar, row) => void; bars without `passive` become buttons
//   labelWidth     px of the sticky label column
//   minTrackWidth  px, minimum width of the time area (the zoom level)
//   label          accessible name of the chart
//   className      extra class on the chart, for page-specific styling
//   empty          shown when there are no rows
export default function Gantt({
  from, to, ticks = [], rows, shades = [], showNow = false, selectedId = null, onBarClick,
  labelWidth = 200, minTrackWidth = 720, label, className = '', empty = null,
}) {
  const win = useMemo(() => ({ from, to, span: Math.max(1, to - from) }), [from, to]);
  const scroller = useRef(null);

  // When zoomed in on a window that contains "now", start scrolled to it.
  useLayoutEffect(() => {
    const el = scroller.current;
    const now = Date.now();
    if (!showNow || !el || now < from || now > to) return;
    const labelPx = el.querySelector('.gantt-corner')?.offsetWidth ?? labelWidth; // narrower on phones
    const track = el.scrollWidth - labelPx;
    el.scrollLeft = Math.max(0, labelPx + ((now - from) / (to - from)) * track - el.clientWidth / 2);
  }, [showNow, from, to, labelWidth, minTrackWidth]);

  return (
    <div className={`gantt ${className}`.trim()} ref={scroller} role="figure" aria-label={label} style={{ '--gantt-label': `${labelWidth}px` }}>
      <div className="gantt-inner" style={{ minWidth: labelWidth + minTrackWidth }}>
        <div className="gantt-head">
          <div className="gantt-corner" />
          <div className="gantt-axis" aria-hidden="true">
            {ticks.map((t) => {
              if (!t.label) return null;
              const x = pct(t.at, win);
              const edge = x < 2 ? ' is-start' : x > 98 ? ' is-end' : '';
              return <span key={t.at} className={`gantt-tick-label${edge}`} style={{ left: `${x}%` }}>{t.label}</span>;
            })}
          </div>
        </div>
        <div className="gantt-body">
          <div className="gantt-layer" aria-hidden="true">
            {shades.map((s) => <div key={`${s.from}-${s.to}`} className={`gantt-shade ${s.className ?? ''}`} style={place(s.from, s.to, win)} />)}
            {ticks.map((t) => <div key={t.at} className={`gantt-line${t.major ? ' major' : ''}`} style={{ left: `${pct(t.at, win)}%` }} />)}
          </div>
          {rows.length
            ? rows.map((row) =>
                row.group ? (
                  <GroupRow key={row.id} row={row} />
                ) : (
                  <Row key={row.id} row={row} win={win} selectedId={hasBar(row, selectedId) ? selectedId : null} onBarClick={onBarClick} />
                )
              )
            : empty}
          {showNow && <NowLine win={win} />}
        </div>
      </div>
    </div>
  );
}

// Position in % of the window, clamped to the chart.
const pct = (t, win) => Math.min(100, Math.max(0, ((t - win.from) / win.span) * 100));

function place(start, end, win) {
  const left = pct(start, win);
  return { left: `${left}%`, width: `${Math.max(0, pct(end, win) - left)}%` };
}

const visible = (b, win) => b.to > win.from && b.from < win.to;
const hasBar = (row, id) => id != null && Boolean(row.bars?.some((b) => b.id === id));

const Row = memo(function Row({ row, win, selectedId, onBarClick }) {
  return (
    <div className="gantt-row">
      <div className="gantt-label">
        <div className="gantt-label-text" title={row.labelTitle ?? (row.sub ? `${row.label}\n${row.sub}` : undefined)}>
          <strong>{row.label}</strong>
          {row.sub && <small>{row.sub}</small>}
        </div>
        {row.aside && <div className="gantt-aside">{row.aside}</div>}
        {row.load != null && (
          <span className="gantt-load" title={row.loadTitle}>
            <i style={{ width: `${Math.round(Math.min(1, row.load) * 100)}%` }} />
          </span>
        )}
      </div>
      <div className="gantt-track">
        {row.shades?.map((s) => (
          <div key={`${s.from}-${s.to}`} className={`gantt-shade ${s.className ?? ''}`} style={place(s.from, s.to, win)} title={s.title} />
        ))}
        {row.bars?.map((b) => {
          if (!visible(b, win)) return null;
          const className = `gantt-bar ${b.className ?? ''}${b.id === selectedId ? ' is-selected' : ''}`;
          const text = b.text ? <span className="gantt-bar-text">{b.text}</span> : null;
          return onBarClick && !b.passive ? (
            <button key={b.id} type="button" className={className} style={place(b.from, b.to, win)} title={b.title} aria-label={b.title}
              aria-pressed={b.id === selectedId} onClick={() => onBarClick(b, row)}>
              {text}
            </button>
          ) : (
            <div key={b.id} className={className} style={place(b.from, b.to, win)} title={b.title}>{text}</div>
          );
        })}
        {row.markers?.map((m) =>
          m.at >= win.from && m.at <= win.to ? (
            <span key={m.id} className={`gantt-marker ${m.className ?? ''}`} style={{ left: `${pct(m.at, win)}%` }} title={m.title} role="img" aria-label={m.title} />
          ) : null
        )}
      </div>
    </div>
  );
});

const GroupRow = memo(function GroupRow({ row }) {
  return (
    <div className="gantt-row gantt-group">
      <div className="gantt-label">
        <span>{row.label}</span>
        {row.sub && <small>{row.sub}</small>}
      </div>
      <div className="gantt-track" />
    </div>
  );
});

// Owns its own clock, so the tick every 30 seconds re-renders this one line
// and nothing else. Stops ticking once the window is over.
function NowLine({ win }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (Date.now() > win.to) return undefined;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [win.to]);
  if (now < win.from || now > win.to) return null;
  return (
    <div className="gantt-layer gantt-layer-top" aria-hidden="true">
      <div className="gantt-now" style={{ left: `${pct(now, win)}%` }} />
    </div>
  );
}

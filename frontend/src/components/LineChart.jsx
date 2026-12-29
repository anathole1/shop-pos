import { useEffect, useRef, useState } from 'react';

// A small line chart: one y-axis, hairline grid, 2px lines with a light wash underneath,
// a legend, and a crosshair + tooltip on hover. A null value means "no data yet" (the line stops).

const HEIGHT = 250;
const M = { top: 12, right: 14, bottom: 28, left: 46 };

function niceMax(max) {
  if (!(max > 0)) return 4;
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough);
  return step * 4;
}

const tick = (v) => (v >= 10000 ? `${+(v / 1000).toFixed(1)}K` : v.toLocaleString('en-US'));

export default function LineChart({ labels, series, format, tickEvery = 1, caption }) {
  const wrap = useRef(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(wrap.current);
    return () => observer.disconnect();
  }, []);

  const innerW = width - M.left - M.right;
  const innerH = HEIGHT - M.top - M.bottom;
  const top = niceMax(Math.max(0, ...series.flatMap((s) => s.values.filter((v) => v != null))));
  const x = (i) => M.left + (labels.length > 1 ? (i / (labels.length - 1)) * innerW : innerW / 2);
  const y = (v) => M.top + innerH - (v / top) * innerH;
  const baseline = M.top + innerH;

  function onMove(e) {
    const box = wrap.current.getBoundingClientRect();
    const ratio = (e.clientX - box.left - M.left) / innerW;
    setHover(Math.max(0, Math.min(labels.length - 1, Math.round(ratio * (labels.length - 1)))));
  }

  return (
    <div className="chart">
      <div className="chart-legend">
        {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
      </div>
      <div className="chart-plot" ref={wrap} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={caption}>
          {[0, 1, 2, 3, 4].map((i) => {
            const value = (top / 4) * i;
            return (
              <g key={i}>
                <line x1={M.left} x2={width - M.right} y1={y(value)} y2={y(value)} stroke={i === 0 ? '#c2c2c2' : '#e7e7e7'} strokeWidth="1" />
                <text x={M.left - 8} y={y(value) + 4} textAnchor="end" className="chart-tick">{tick(value)}</text>
              </g>
            );
          })}
          {labels.map((label, i) => (i % tickEvery === 0 ? <text key={i} x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="chart-tick">{label}</text> : null))}

          {series.map((s) => {
            const points = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
            if (!points.length) return null;
            const line = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
            const last = points[points.length - 1];
            return (
              <g key={s.name}>
                <path d={`${line} L${last[0].toFixed(1)},${baseline} L${points[0][0].toFixed(1)},${baseline} Z`} fill={s.color} opacity="0.1" />
                <path d={line} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                <circle cx={last[0]} cy={last[1]} r="4" fill={s.color} stroke="#fff" strokeWidth="2" />
              </g>
            );
          })}

          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={baseline} stroke="#9aa3ae" strokeWidth="1" />
              {series.map((s) => (s.values[hover] == null ? null : <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r="5" fill={s.color} stroke="#fff" strokeWidth="2" />))}
            </g>
          )}
        </svg>
        {hover != null && (
          <div className="chart-tip" style={x(hover) > width / 2 ? { right: width - x(hover) + 12 } : { left: x(hover) + 12 }}>
            <strong>{labels[hover]}</strong>
            {series.map((s) => (
              <div key={s.name}><i style={{ background: s.color }} />{s.name}<b>{s.values[hover] == null ? '-' : format(s.values[hover])}</b></div>
            ))}
          </div>
        )}
      </div>
      {/* The same numbers as a table, for screen readers */}
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead><tr><th />{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
        <tbody>
          {labels.map((label, i) => (
            <tr key={i}><th>{label}</th>{series.map((s) => <td key={s.name}>{s.values[i] == null ? '' : format(s.values[i])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

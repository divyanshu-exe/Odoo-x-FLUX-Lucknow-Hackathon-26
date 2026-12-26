import { useEffect, useRef } from 'react';

// Finger or mouse signature on a canvas. Gives back a PNG data URL (or null when cleared).
export default function SignaturePad({ onChange }) {
  const canvas = useRef(null);
  const ctx = useRef(null);
  const box = useRef(null); // canvas position, read once per stroke
  const last = useRef(null); // previous point of the stroke being drawn; null when the pen is up
  const hasInk = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const context = c.getContext('2d');
    context.scale(ratio, ratio);
    context.lineWidth = 2.2;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#111827';
    ctx.current = context;
  }, []);

  const point = (e) => ({ x: e.clientX - box.current.left, y: e.clientY - box.current.top });
  const start = (e) => {
    canvas.current.setPointerCapture(e.pointerId);
    box.current = canvas.current.getBoundingClientRect();
    last.current = point(e);
  };
  // Draws only the newest segment. Stroking the whole path again on every move
  // makes a long signature cost O(n²) and lag on slower phones.
  const move = (e) => {
    if (!last.current) return;
    const p = point(e);
    const c = ctx.current;
    c.beginPath();
    c.moveTo(last.current.x, last.current.y);
    c.lineTo(p.x, p.y);
    c.stroke();
    last.current = p;
    hasInk.current = true;
  };
  const end = () => {
    if (!last.current) return;
    last.current = null;
    if (hasInk.current) onChange(canvas.current.toDataURL('image/png'));
  };
  const clear = () => {
    const c = canvas.current;
    ctx.current.clearRect(0, 0, c.width, c.height);
    hasInk.current = false;
    onChange(null);
  };

  return (
    <div className="signature">
      <canvas
        ref={canvas}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
        style={{ width: '100%', height: 160, border: '1px dashed #9ca3af', borderRadius: 8, touchAction: 'none', background: '#fff' }}
      />
      <button type="button" className="btn btn-ghost btn-small" onClick={clear}>Clear signature</button>
    </div>
  );
}

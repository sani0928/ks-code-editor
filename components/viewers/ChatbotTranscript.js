'use client';

import { useEffect, useRef } from 'react';

const trailLifetime = 520;
const maxTrailPoints = 72;
const palettes = {
  blue: { tail: [132, 99, 224], head: [42, 175, 224] },
  green: { tail: [31, 144, 125], head: [70, 213, 110] },
};

function strengthAt(time, now) {
  return Math.max(0, 1 - Math.max(0, now - time) / trailLifetime);
}

function colorAtStrength(strength, { tail, head }) {
  const channels = tail.map((channel, index) => Math.round(channel + (head[index] - channel) * strength));
  return `rgba(${channels.join(', ')}, ${.38 * strength ** 2})`;
}

function drawTrail(context, points, now, palette) {
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1];
    const to = points[index];
    if (to.startsTrail) continue;

    const strength = strengthAt(to.time, now);
    if (!strength) continue;
    const color = context.createLinearGradient(from.x, from.y, to.x, to.y);
    color.addColorStop(0, colorAtStrength(strengthAt(from.time, now), palette));
    color.addColorStop(1, colorAtStrength(strength, palette));
    context.strokeStyle = color;
    context.lineWidth = 5 + 19 * strength;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  }
}

export default function ChatbotTranscript({ children, trailColor = 'blue' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const surface = canvas.parentElement;
    const context = canvas.getContext('2d');
    if (!context) return;
    const palette = palettes[trailColor];
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const points = [];
    let previous = null;
    let frame = null;
    let scale = 1;

    function erase() {
      context.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
    }

    function clearTrail() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      points.length = 0;
      previous = null;
      erase();
    }

    function resize() {
      const nextScale = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(surface.clientWidth * nextScale));
      const height = Math.max(1, Math.round(surface.clientHeight * nextScale));
      if (canvas.width === width && canvas.height === height && scale === nextScale) return;
      clearTrail();
      scale = nextScale;
      canvas.width = width;
      canvas.height = height;
      context.setTransform(scale, 0, 0, scale, 0, 0);
    }

    function render(now) {
      frame = null;
      erase();
      const firstVisible = points.findIndex(point => now - point.time < trailLifetime);
      if (firstVisible === -1) {
        points.length = 0;
        return;
      }
      if (firstVisible > 1) points.splice(0, firstVisible - 1);
      drawTrail(context, points, now, palette);
      frame = requestAnimationFrame(render);
    }

    function track({ pointerType, clientX, clientY }) {
      if (reducedMotion.matches || (pointerType !== 'mouse' && pointerType !== 'pen')) return;
      const { left, top } = surface.getBoundingClientRect();
      const point = { x: clientX - left, y: clientY - top, time: performance.now() };
      if (!previous) {
        previous = point;
        return;
      }
      if (Math.hypot(point.x - previous.x, point.y - previous.y) < 4) return;
      if (points.at(-1) !== previous || point.time - previous.time > 120) {
        points.push({ ...previous, time: point.time, startsTrail: true });
      }
      points.push(point);
      if (points.length > maxTrailPoints) points.splice(0, points.length - maxTrailPoints);
      previous = point;
      if (frame === null) frame = requestAnimationFrame(render);
    }

    function endStroke() {
      previous = null;
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    reducedMotion.addEventListener('change', clearTrail);
    surface.addEventListener('pointerenter', track);
    surface.addEventListener('pointermove', track, { passive: true });
    surface.addEventListener('pointerleave', endStroke);
    surface.addEventListener('pointercancel', endStroke);
    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener('change', clearTrail);
      surface.removeEventListener('pointerenter', track);
      surface.removeEventListener('pointermove', track);
      surface.removeEventListener('pointerleave', endStroke);
      surface.removeEventListener('pointercancel', endStroke);
      clearTrail();
    };
  }, [trailColor]);

  return (
    <div className="chat-transcript">
      <canvas ref={canvasRef} className="chat-pointer-trail" aria-hidden="true" />
      {children}
    </div>
  );
}

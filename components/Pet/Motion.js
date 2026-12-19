'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { frameCount, frameMs, sleepAfter, travel } from '../../lib/petAnimation';
import { reaction } from '../../lib/editorPet';
import Sprite from './Sprite';

function useClock(enabled, tick, level, promotion, paused = false) {
  const step = useEffectEvent(tick);
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let timer;
    function reset() {
      clearInterval(timer);
      if (document.hidden || paused) return;
      if (!enabled || reduced.matches) {
        // Keep queued messages readable even when animation is disabled.
        function nextMessage() {
          if (step(false)) timer = setTimeout(nextMessage, 2500);
        }
        nextMessage();
        return;
      }
      timer = setInterval(() => step(true), frameMs);
    }
    const start = requestAnimationFrame(reset);
    reduced.addEventListener('change', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(start);
      reduced.removeEventListener('change', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [enabled, level, promotion, paused]);
}

export function Preview({ skin, rank, action, motion }) {
  const [frame, setFrame] = useState(0);
  useClock(motion, active => setFrame(n => active ? (n + 1) % frameCount(action) : 0));
  return <Sprite skin={skin} rank={rank} mood={action} frame={frame}/>;
}

// Keep the high-frequency work local to the sprite, independent of Monaco renders.
export function WalkerSprite({ buttonRef, positionRef, drag, settings, rank, running, results, target, paused, level, promotion, promotionRef, onCelebrate }) {
  const [picture, draw] = useState({ mood: 'idle', frame: 0 });
  const last = useRef({ target, running, level });
  const actor = useRef({
    awake: 0, limit: 0, direction: -1, mood: 'idle', frame: 0,
    trip: { action: 'idle', ticks: 24 }, queue: [], typing: 0,
  });
  const outcome = useEffectEvent(() => reaction(results));
  useEffect(() => {
    const a = actor.current;
    const prev = last.current;
    last.current = { target, running, level };
    const same = target.filename === prev.target.filename && target.problemId === prev.target.problemId;
    if (running || !same) {
      a.result = null;
      a.typing = 0;
    } else if (prev.running) {
      const mood = outcome();
      a.result = mood === 'idle' ? null : { mood, ticks: 16 };
    } else if (target.revision !== prev.target.revision) {
      a.typing = 8;
      a.result = null;
    }
    if (prev.level != null && level > prev.level) a.queue.push({ mood: 'level', value: level });
  }, [target, running, level]);

  useEffect(() => {
    if (promotion && promotion > promotionRef.current) {
      promotionRef.current = promotion;
      actor.current.queue.push({ mood: 'promote', value: promotion });
    }
  }, [promotion, promotionRef]);

  useEffect(() => {
    const a = actor.current;
    const el = buttonRef.current;
    const rail = el.parentElement;
    function place() {
      a.limit = Math.max(0, rail.clientWidth - el.offsetWidth);
      positionRef.current = Math.min(positionRef.current ?? a.limit * .8, a.limit);
      rail.style.setProperty('--pet-x', positionRef.current + 'px');
    }
    function wake(event) {
      if (event.type === 'pointermove' && event.pointerType === 'mouse') return;
      a.awake = performance.now();
    }
    a.awake = performance.now();
    const events = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'input', 'visibilitychange'];
    for (const type of events) document.addEventListener(type, wake, { passive: true });
    const observer = new ResizeObserver(place);
    observer.observe(rail);
    place();
    return () => {
      observer.disconnect();
      for (const type of events) document.removeEventListener(type, wake);
    };
  }, [buttonRef, positionRef]);

  useClock(settings.motion, active => {
    const a = actor.current;
    const el = buttonRef.current;
    let mood = 'idle';
    if (!active) {
      if (a.queue.length) onCelebrate(a.queue.shift());
      a.celebration = null;
      a.result = null;
      a.typing = 0;
    } else if (drag.current?.moved) mood = 'drag';
    else if (running) mood = 'running';
    else if (a.result) {
      mood = a.result.mood;
      if (--a.result.ticks <= 0) a.result = null;
    } else if (a.typing > 0) {
      mood = 'typing';
      a.typing--;
    } else if (a.celebration || a.queue.length) {
      if (!a.celebration) {
        const event = a.queue.shift();
        onCelebrate(event);
        a.celebration = { mood: event.mood, ticks: frameCount(event.mood) };
      }
      mood = a.celebration.mood;
      if (--a.celebration.ticks <= 0) a.celebration = null;
    } else if (performance.now() - a.awake >= sleepAfter) mood = 'rest';
    else if (!drag.current && !el.matches(':hover, :focus-visible')) {
      if (a.trip.ticks <= 0) {
        a.trip = travel(a.trip.action);
        if (a.trip.turn) a.direction *= -1;
      }
      a.trip.ticks--;
      mood = a.trip.action;
      if (mood === 'walk' || mood === 'dash') {
        if (positionRef.current <= 0) a.direction = 1;
        if (positionRef.current >= a.limit) a.direction = -1;
        const speed = mood === 'dash' ? 6 : 2;
        positionRef.current = Math.max(0, Math.min(a.limit, positionRef.current + a.direction * speed));
        el.parentElement.style.setProperty('--pet-x', positionRef.current + 'px');
        el.parentElement.style.setProperty('--face', a.direction);
      }
    }
    a.frame = active && a.mood === mood ? (a.frame + 1) % frameCount(mood) : 0;
    a.mood = mood;
    draw({ mood, frame: a.frame });
    return !active && a.queue.length > 0;
  }, level, promotion, paused);
  return <Sprite skin={settings.skin} rank={rank} {...picture}/>;
}

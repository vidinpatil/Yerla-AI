import React from 'react';

export function useRubberBand(ref: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const content = el.querySelector('.rubber-band-content') as HTMLElement;
    if (!content) return;

    // Apple's exact UIScrollView rubber band formula
    // b = (1 - 1/((x * 0.55 / d) + 1)) * d
    const appleRubberBand = (x: number, d: number): number => {
      const c = 0.55;
      return (1.0 - (1.0 / ((Math.abs(x) * c / d) + 1.0))) * d * Math.sign(x);
    };

    // State
    let displacement = 0;
    let rafId = 0;
    let snapRafId = 0;
    let lastWheelTime = 0;
    let isTouching = false;
    let touchLastY = 0;
    let touchStartY = 0;
    let isTouchDragging = false;
    let isMouseDragging = false;
    let mouseDragLastY = 0;
    let mouseDragStartY = 0;
    let isMouseDraggingActive = false;
    let wheelVelocity = 0;
    let lastWheelInput: 'mouse' | 'trackpad' = 'mouse';

    // Constants - tuned for local PC to feel like iOS
    const SNAP_DURATION_MS  = 220;   // Base snap-back for mouse wheel
    const TRACKPAD_SNAP_DURATION_MS = 42; // Extra-snappy rebound for trackpad overscroll
    const MAX_RAW           = 460;   // Slightly tighter stretch
    const SNAP_THRESHOLD_MS = 20;    // Faster snap detection
    const TRACKPAD_SNAP_THRESHOLD_MS = 2;

    // Normalize wheel delta so mouse wheel and trackpad feel identical.
    const normalizeWheelDelta = (e: WheelEvent): number => {
      let raw = e.deltaY;
      if (e.deltaMode === 1) raw *= 24;
      if (e.deltaMode === 2) raw *= 800;

      const abs = Math.abs(raw);
      // Power curve normalization: dampens large mouse steps, keeps trackpad fluid
      return Math.pow(abs, 0.78) * Math.sign(raw) * 0.72;
    };

    const isTrackpadWheel = (e: WheelEvent): boolean => {
      if (e.deltaMode !== 0) return false;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      const dominantDelta = Math.max(absX, absY);
      const hasFractionalDelta =
        Math.abs(e.deltaX % 1) > 0.001 ||
        Math.abs(e.deltaY % 1) > 0.001;

      return hasFractionalDelta || dominantDelta < 18;
    };

    // Snap-back: iOS quintic spring
    const snapBack = (durationMs = SNAP_DURATION_MS) => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(snapRafId);
      if (Math.abs(displacement) < 0.1) {
        displacement = 0;
        content.style.transform = '';
        return;
      }
      const startDisp = displacement;
      const startTime = performance.now();
      const frame = (now: number) => {
        const t = Math.min((now - startTime) / durationMs, 1);
        const spring = 1 - Math.pow(1 - t, 4); // Quartic for slightly snappier start
        displacement = startDisp * (1 - spring);
        if (t >= 1 || Math.abs(displacement) < 0.05) {
          displacement = 0;
          content.style.transform = '';
          return;
        }
        const visual = appleRubberBand(displacement, el.clientHeight);
        content.style.transform = `translateY(${visual}px) translateZ(0)`;
        snapRafId = requestAnimationFrame(frame);
      };
      snapRafId = requestAnimationFrame(frame);
    };

    // Apply displacement and update visual
    const applyDisplacement = (delta: number) => {
      const resistance = 1 - (Math.abs(displacement) / MAX_RAW) * 0.72;
      const clamped = Math.max(-MAX_RAW, Math.min(MAX_RAW, displacement + delta * Math.max(0.1, resistance)));
      displacement = clamped;
      const visual = appleRubberBand(displacement, el.clientHeight);
      content.style.transform = displacement === 0 ? '' : `translateY(${visual}px) translateZ(0)`;
    };

    // Poll-based snap: checks every frame if wheel stopped or velocity dropped
    const pollSnap = (now: number) => {
      const snapThreshold = lastWheelInput === 'trackpad' ? TRACKPAD_SNAP_THRESHOLD_MS : SNAP_THRESHOLD_MS;
      const snapDuration = lastWheelInput === 'trackpad' ? TRACKPAD_SNAP_DURATION_MS : SNAP_DURATION_MS;
      const timeSinceLast = now - lastWheelTime;
      if (timeSinceLast > snapThreshold || (timeSinceLast > 10 && Math.abs(wheelVelocity) < 0.2)) {
        snapBack(snapDuration);
      } else if (displacement !== 0) {
        rafId = requestAnimationFrame(pollSnap);
      }
    };

    // Wheel handler
    const onWheel = (e: WheelEvent) => {
      const atTop    = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      const norm     = normalizeWheelDelta(e);
      const inputType = isTrackpadWheel(e) ? 'trackpad' : 'mouse';
      const previousWheelVelocity = wheelVelocity;
      lastWheelInput = inputType;
      const goingUp  = norm < 0;
      const goingDown = norm > 0;

      wheelVelocity = norm;
      lastWheelTime = performance.now();

      if ((atTop && goingUp) || (atBottom && goingDown)) {
        if (
          inputType === 'trackpad' &&
          displacement !== 0 &&
          Math.sign(previousWheelVelocity || norm) === Math.sign(norm) &&
          (
            Math.abs(norm) < 4.3 ||
            (
              Math.abs(previousWheelVelocity) > 0 &&
              Math.abs(norm) <= Math.abs(previousWheelVelocity) * 1.02
            )
          )
        ) {
          wheelVelocity = 0;
          lastWheelTime = performance.now() - (TRACKPAD_SNAP_THRESHOLD_MS + 6);
          cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(pollSnap);
          return;
        }

        cancelAnimationFrame(snapRafId);
        applyDisplacement(-norm);
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(pollSnap);
      } else if (displacement !== 0) {
        snapBack(lastWheelInput === 'trackpad' ? TRACKPAD_SNAP_DURATION_MS : SNAP_DURATION_MS);
      }
    };

    // Mouse drag - click and pull at edges
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      isMouseDragging = true;
      mouseDragLastY = e.clientY;
      mouseDragStartY = e.clientY;
      isMouseDraggingActive = false;
      cancelAnimationFrame(snapRafId);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isMouseDragging) return;
      const dy = e.clientY - mouseDragLastY;
      mouseDragLastY = e.clientY;

      if (!isMouseDraggingActive && Math.abs(e.clientY - mouseDragStartY) > 5) {
        isMouseDraggingActive = true;
      }

      if (!isMouseDraggingActive) return;

      const atTop    = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) {
        applyDisplacement(dy * 1.35);
      } else if (displacement !== 0) {
        snapBack();
      } else {
        el.scrollTop -= dy;
      }
    };

    const onMouseUp = () => {
      if (!isMouseDragging) return;
      isMouseDragging = false;
      if (displacement !== 0) snapBack();
    };

    // Touch - 1:1 with finger
    const onTouchStart = (e: TouchEvent) => {
      touchLastY = e.touches[0].clientY;
      touchStartY = e.touches[0].clientY;
      isTouching = true;
      isTouchDragging = false;
      cancelAnimationFrame(snapRafId);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isTouching) return;
      const touchY = e.touches[0].clientY;
      const dy = touchY - touchLastY;
      touchLastY = touchY;

      if (!isTouchDragging && Math.abs(touchY - touchStartY) > 5) {
        isTouchDragging = true;
      }

      const atTop    = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) {
        applyDisplacement(dy * 1.35);
      } else if (displacement !== 0) {
        snapBack();
      }
    };

    const onTouchEnd = () => {
      isTouching = false;
      if (displacement !== 0) snapBack();
    };

    el.addEventListener('wheel',      onWheel,      { passive: true });
    el.addEventListener('mousedown',  onMouseDown);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove',  onTouchMove,  { passive: true });
    el.addEventListener('touchend',   onTouchEnd);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup',   onMouseUp);

    return () => {
      el.removeEventListener('wheel',      onWheel);
      el.removeEventListener('mousedown',  onMouseDown);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove',  onTouchMove);
      el.removeEventListener('touchend',   onTouchEnd);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup',   onMouseUp);
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(snapRafId);
    };
  }, [ref]);
}

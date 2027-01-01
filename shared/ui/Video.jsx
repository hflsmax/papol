import React, { useLayoutEffect, useRef } from 'react';
import { letGo } from '../videoLetGo.js';

// A <video>, let go of when it leaves the page (videoLetGo.js).
export function Video(props) {
  const held = useRef(null);
  useLayoutEffect(() => {
    const video = held.current;
    // Asked after the page has been changed: one still on it was not
    // taken off (React's second run of an effect in development).
    return () => queueMicrotask(() => { if (!video.isConnected) letGo(video); });
  }, []);
  return <video ref={held} {...props} />;
}

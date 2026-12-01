import { useEffect, useState } from 'react';
import { formatPhilippinesDateTime } from '../utils/philippinesDateTime';

export default function usePhilippinesClock() {
  const [displayTime, setDisplayTime] = useState(() => formatPhilippinesDateTime());

  useEffect(() => {
    const tick = () => setDisplayTime(formatPhilippinesDateTime(new Date()));
    tick();
    const tickInterval = window.setInterval(tick, 1000);
    return () => window.clearInterval(tickInterval);
  }, []);

  return displayTime;
}

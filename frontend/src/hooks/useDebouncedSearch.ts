import { useEffect, useState } from 'react';

export function useDebouncedSearch(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), 350);
    return () => window.clearTimeout(timer);
  }, [value]);
  return debounced.trim();
}

// SPDX-License-Identifier: MIT
import React, { useEffect, useState } from 'react';
import { SunMoon } from 'lucide-react';

const key = 'cobalt-studio-theme';
const normalize = value => value === 'dark' || value === 'light' ? value : 'system';

export function ThemePicker() {
  const [theme, setTheme] = useState(() => normalize(document.documentElement.dataset.theme));
  function apply(value) {
    document.documentElement.dataset.theme = value;
    setTheme(value);
  }
  useEffect(() => {
    function sync(event) {
      if (event.storageArea === window.localStorage && (event.key === key || event.key === null)) {
        apply(normalize(event.newValue));
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function choose(event) {
    const value = event.target.value;
    apply(value);
    try {
      if (value === 'system') localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* The choice still applies for this session. */ }
  }
  return <label className="theme-picker" title="Editor theme">
    <SunMoon size={16} aria-hidden="true" />
    <select aria-label="Editor theme" value={theme} onChange={choose}>
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  </label>;
}

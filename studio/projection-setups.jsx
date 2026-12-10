// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { InspectorSection } from './inspector-section.jsx';
import { SelectMenu } from './select-menu.jsx';
import { useConfirmation } from './confirmation-dialog.jsx';
import { projectionDefaults, projectionPoseKeys } from './projection-surfaces.mjs';

import './projection-setups.css';

const key = 'cobalt-studio.projection-setups.v1';
const fields = [...projectionPoseKeys, 'surface', 'desktopFrame', 'castShadow', 'receiveShadow', 'cornerPin'];
function placement(source) {
  return Object.fromEntries(fields.map((field) => [field, source[field] ?? projectionDefaults[field]]));
}

export function ProjectionSetups({ surface, change, disabled }) {
  const [setups, setSetups] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(saved) ? saved.filter((item) => typeof item?.name === 'string' && item.placement) : [];
    } catch {
      return [];
    }
  });
  const [selected, select] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [confirm, dialog] = useConfirmation();

  function store(items) {
    try {
      localStorage.setItem(key, JSON.stringify(items));
      setSetups(items);
      setError('');
      return true;
    } catch {
      setError('Studio could not save setups in this browser.');
      return false;
    }
  }

  async function save(event) {
    event.preventDefault();
    const label = name.trim();
    if (!label || disabled) return;
    if (
      setups.some((item) => item.name === label) &&
      !(await confirm({
        title: 'Replace setup?',
        message: 'Save the current placement over “' + label + '”?',
        confirmLabel: 'Replace',
        icon: Save,
      }))
    )
      return;
    if (store([...setups.filter((item) => item.name !== label), { name: label, placement: placement(surface) }])) {
      select(label);
      setName('');
    }
  }

  return (
    <InspectorSection title="Surface setups" initialOpen={false}>
      {setups.length > 0 && (
        <div className="projection-setup-row">
          <SelectMenu
            label="Apply surface setup"
            value={selected}
            placeholder="Apply saved placement"
            disabled={disabled}
            options={setups.map((item) => ({ value: item.name, label: item.name }))}
            onChange={(label) => {
              change(placement(setups.find((item) => item.name === label).placement));
              select(label);
            }}
          />
          <button
            type="button"
            className="icon-button"
            disabled={disabled || !selected}
            aria-label="Delete saved setup"
            onClick={async () => {
              if (
                (await confirm({
                  title: 'Delete setup?',
                  message: 'Remove “' + selected + '” from this browser?',
                  confirmLabel: 'Delete',
                  icon: Trash2,
                })) &&
                store(setups.filter((item) => item.name !== selected))
              )
                select('');
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
      <form className="projection-setup-row" onSubmit={save}>
        <input
          aria-label="Surface setup name"
          placeholder="Setup name"
          maxLength={120}
          value={name}
          disabled={disabled}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="button" disabled={disabled || !name.trim()}>
          <Save size={14} />
          Save
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {dialog}
    </InspectorSection>
  );
}

// SPDX-License-Identifier: MIT
import React, { useId } from 'react';

export function PanelTabs({ label, className, tabs, selected, select }) {
  const id = useId();
  function navigate(event, index) {
    const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(tabs[next].name);
    event.currentTarget.parentElement.children[next].focus();
  }
  return <div className={'tabbed-panel ' + className}>
    <div role="tablist" aria-label={label} className="panel-title script-tabs">
      {tabs.map(({ name, icon: Icon, count, ref }, index) => <button key={name} ref={ref} type="button" role="tab"
        id={id + name} aria-controls={id + name + '-panel'} aria-selected={selected === name}
        tabIndex={selected === name ? 0 : -1} onClick={() => select(name)} onKeyDown={event => navigate(event, index)}>
        <Icon size={14} aria-hidden="true" />{name}
        {count !== undefined && <span className="tab-count mono" aria-hidden="true">{count}</span>}
      </button>)}
    </div>
    {tabs.map(({ name, panel }) => <div key={name} role="tabpanel" id={id + name + '-panel'}
      aria-labelledby={id + name} hidden={selected !== name}>{panel}</div>)}
  </div>;
}

import { useProblemContext } from '../../state/problemStore.js';
import { SectionHeading } from './bits.jsx';
import { TOOL_PANELS } from './tools/registry.js';

// The Tools area: whatever helps with this kind of Problem (see tools/registry.js).
export function ToolsPanel() {
  const { kind } = useProblemContext();
  const entry = TOOL_PANELS[kind];
  if (!entry) return null;
  const { Component, title } = entry;
  return (
    <section aria-labelledby="tools-heading" className="min-w-0">
      <SectionHeading id="tools-heading">Tools</SectionHeading>
      <p className="mb-3 text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{title}</p>
      <Component />
    </section>
  );
}

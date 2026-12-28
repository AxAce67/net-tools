'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { TOOL_ICONS } from '../icons';
import { Tabs } from '../ui';
import { TOOLS, toolsFor, type Tool } from './tools';

/** The same target in every tool that can look it up, in a fixed order so a tab never moves. */
export default function ToolTabs({ query, current, t, locale }: { query: string; current?: Tool; t: Dictionary['lookup']; locale: Locale }) {
  const fitting = toolsFor(query);
  const tools = TOOLS.filter((tool) => tool === current || fitting.includes(tool));
  if (tools.length < 2) return null;
  return (
    <Tabs
      label={t.sameTarget}
      items={tools.map((tool) => ({ key: tool, label: t.tools[tool].name, icon: TOOL_ICONS[tool], href: `/${locale}/lookup/${tool}?q=${encodeURIComponent(query)}`, current: tool === current }))}
    />
  );
}

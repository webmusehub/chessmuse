'use client';

import { createContext, useContext, useId, useState, type ReactNode } from 'react';

interface TabsContextValue {
  readonly activeTab: string;
  readonly setActiveTab: (id: string) => void;
  readonly baseId: string;
}

const TabsContext = createContext<TabsContextValue | null>(null);

export function Tabs({
  defaultValue,
  value,
  onValueChange,
  children,
}: {
  readonly defaultValue: string;
  readonly value?: string;
  readonly onValueChange?: (next: string) => void;
  readonly children: ReactNode;
}) {
  const [internal, setInternal] = useState(defaultValue);
  const baseId = useId();
  const activeTab = value ?? internal;

  const setActiveTab = (next: string) => {
    setInternal(next);
    onValueChange?.(next);
  };

  return (
    <TabsContext.Provider value={{ activeTab, setActiveTab, baseId }}>
      <div>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex flex-wrap gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1"
    >
      {children}
    </div>
  );
}

export function TabsTrigger({
  value,
  children,
}: {
  readonly value: string;
  readonly children: ReactNode;
}) {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('TabsTrigger must be used inside Tabs');
  const selected = ctx.activeTab === value;

  return (
    <button
      type="button"
      role="tab"
      id={`${ctx.baseId}-tab-${value}`}
      aria-selected={selected}
      aria-controls={`${ctx.baseId}-panel-${value}`}
      onClick={() => ctx.setActiveTab(value)}
      className={`min-h-[36px] rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors ${
        selected
          ? 'bg-[var(--action)] text-[var(--on-action)]'
          : 'text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text)]'
      }`}
    >
      {children}
    </button>
  );
}

export function TabsContent({
  value,
  children,
}: {
  readonly value: string;
  readonly children: ReactNode;
}) {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('TabsContent must be used inside Tabs');
  if (ctx.activeTab !== value) return null;

  return (
    <div
      role="tabpanel"
      id={`${ctx.baseId}-panel-${value}`}
      aria-labelledby={`${ctx.baseId}-tab-${value}`}
      className="mt-4"
    >
      {children}
    </div>
  );
}

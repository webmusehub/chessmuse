'use client';

import { BOARD_THEMES, usePreferences, type BoardThemeId, type ThemeMode } from '@/lib/preferences';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

export default function SettingsPage() {
  const { preferences, updatePreference, resetPreferences } = usePreferences();
  const { pushToast } = useToast();

  return (
    <AppShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Settings</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Preferences are saved locally in your browser.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Appearance &amp; Board Theme</CardTitle>
            <CardDescription>
              Customize interface theme and free chessboard square palettes.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <Select
              label="Interface Theme"
              value={preferences.theme}
              onChange={(e) => updatePreference('theme', e.target.value as ThemeMode)}
              options={[
                { value: 'dark', label: 'Dark Graphite (Default)' },
                { value: 'light', label: 'Light' },
              ]}
            />

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-[var(--text)]">Chessboard Theme</span>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Object.values(BOARD_THEMES).map((theme) => {
                  const selected = preferences.boardTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => updatePreference('boardTheme', theme.id as BoardThemeId)}
                      aria-pressed={selected}
                      className={`flex flex-col items-center gap-2 rounded-[var(--radius-md)] border p-3 text-sm font-medium transition-colors ${
                        selected
                          ? 'border-[var(--primary)] bg-[var(--surface-raised)] text-[var(--text)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--text-muted)] hover:border-[var(--primary)]/50'
                      }`}
                    >
                      <span className="grid h-8 w-8 grid-cols-2 overflow-hidden rounded-[4px] border border-[var(--border)]">
                        <span style={{ backgroundColor: theme.light }} />
                        <span style={{ backgroundColor: theme.dark }} />
                        <span style={{ backgroundColor: theme.dark }} />
                        <span style={{ backgroundColor: theme.light }} />
                      </span>
                      <span>{theme.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Select
              label="Default Board Orientation"
              value={preferences.defaultOrientation}
              onChange={(e) =>
                updatePreference('defaultOrientation', e.target.value as 'white' | 'black')
              }
              options={[
                { value: 'white', label: 'White at bottom' },
                { value: 'black', label: 'Black at bottom' },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Gameplay &amp; Accessibility</CardTitle>
            <CardDescription>
              Control audio feedback, legal move indicators, coordinates, and motion.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {[
              {
                key: 'soundEnabled' as const,
                label: 'Sound effects',
                desc: 'Play subtle synthesized move, capture, and check tones.',
              },
              {
                key: 'showLegalMoves' as const,
                label: 'Legal move indicators',
                desc: 'Highlight legal destination squares when a piece is selected.',
              },
              {
                key: 'showCoordinates' as const,
                label: 'Rank & file coordinates',
                desc: 'Display algebraic coordinates (a–h, 1–8) along board edges.',
              },
              {
                key: 'animationsEnabled' as const,
                label: 'Piece animations',
                desc: 'Disable for reduced motion preference.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3.5"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--text)]">{item.label}</p>
                  <p className="text-xs text-[var(--text-muted)]">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={preferences[item.key]}
                  onChange={(e) => updatePreference(item.key, e.target.checked)}
                  className="h-5 w-5 accent-[var(--action)]"
                />
              </label>
            ))}

            <div className="pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  resetPreferences();
                  pushToast('Preferences reset to defaults.', 'info');
                }}
              >
                Reset to defaults
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

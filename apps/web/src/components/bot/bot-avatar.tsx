import type { BotCharacter } from '@/features/bot/bots';

const GLYPH_PATHS: Record<BotCharacter['glyph'], string> = {
  pawn: 'M16 7a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 16 7Zm-4.5 13.5 1.8-5.5h5.4l1.8 5.5h-9ZM9.5 24v-2h13v2h-13Z',
  rook: 'M10 7h2.5v2h2V7h3v2h2V7H22v4l-1.5 1.5V20h1.5v3.5H10V20h1.5v-7.5L10 11V7Z',
  knight:
    'M11 23.5v-2.2l1.8-4.5-2.6-1.3.8-4.2 3.4-3.8 1.6 1.2 2.8-.7 2.2 2.8-2.3 2.5 1.6 4.4-1.3 3.6H11Z',
  bishop:
    'M16 6.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Zm-3.8 13.8 1.3-7.5 2.5-2 2.5 2 1.3 7.5h-7.6ZM10 23.5v-2h12v2H10Z',
  queen:
    'M8.5 10.5a1.5 1.5 0 1 1 3 0l2.2 4 2.3-5.2a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3l2.3 5.2 2.2-4a1.5 1.5 0 1 1 3 0l-2 9.5h-11l-2-9.5ZM10 23.5v-2h12v2H10Z',
  king: 'M15 5.5h2v2h2v2h-2v1.8c2.6.6 4.5 2.8 4.5 5.7l-1.5 3.5h-8l-1.5-3.5c0-2.9 1.9-5.1 4.5-5.7V9.5h-2v-2h2v-2ZM10 23.5v-2h12v2H10Z',
};

export function BotAvatar({
  bot,
  size = 44,
}: {
  readonly bot: BotCharacter;
  readonly size?: number;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ width: size, height: size, borderColor: bot.accentColor }}
      className="flex shrink-0 items-center justify-center rounded-full border-2 bg-[var(--surface-raised)]"
    >
      <svg
        width={Math.round(size * 0.65)}
        height={Math.round(size * 0.65)}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d={GLYPH_PATHS[bot.glyph]} fill={bot.accentColor} />
      </svg>
    </div>
  );
}

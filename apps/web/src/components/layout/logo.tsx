export function ChessMuseLogo({ size = 28 }: { readonly size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill="#6D28D9" />
        <path
          d="M9 24H23V21.5H9V24ZM10.5 19.5H21.5L20 13.5L22.5 11.5L19.5 7.5L16.5 9L14.5 6.5L11 10.5L12.5 12.5L10.5 19.5Z"
          fill="#F4F6FC"
        />
        <path
          d="M13 15.5L16 12.5L19 15.5"
          stroke="#A78BFA"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-lg font-bold tracking-tight text-[var(--text)]">
        Chess<span className="text-[var(--primary)]">Muse</span>
      </span>
    </span>
  );
}

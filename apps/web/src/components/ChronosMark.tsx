interface ChronosMarkProps {
  className?: string;
}

export function ChronosMark({ className = 'h-5 w-5' }: ChronosMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="12"
        cy="12"
        r="9.25"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M12 4.75V6.25M19.25 12H17.75M12 19.25V17.75M4.75 12H6.25"
        stroke="var(--text-muted)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M12 12V7.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M12 12L15.75 14"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="1.25" fill="var(--accent)" />
    </svg>
  );
}

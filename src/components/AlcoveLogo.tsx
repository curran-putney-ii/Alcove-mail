interface AlcoveLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-7 h-7 rounded-[8px]', icon: 16, text: 'text-[17px]' },
  md: { box: 'w-9 h-9 rounded-[10px]', icon: 20, text: 'text-[19px]' },
  lg: { box: 'w-14 h-14 rounded-[16px]', icon: 30, text: 'text-[28px]' },
} as const;

export function AlcoveLogo({ size = 'md', showWordmark = false, className = '' }: AlcoveLogoProps) {
  const cfg = SIZE_MAP[size];

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`${cfg.box} shrink-0 flex items-center justify-center bg-[#111318] dark:bg-[#2C2C2E] border border-transparent dark:border-[#48484A] text-white`}
        aria-hidden="true"
      >
        <svg
          width={cfg.icon}
          height={cfg.icon}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 3.75L4.75 20.25H7.65L9.35 16.1H14.65L16.35 20.25H19.25L12 3.75ZM10.32 13.65L12 9.45L13.68 13.65H10.32Z"
            fill="currentColor"
          />
          <rect x="9.8" y="13.5" width="4.4" height="0.8" fill="currentColor" opacity="0.25" />
        </svg>
      </div>
      {showWordmark && (
        <span
          className={`${cfg.text} font-semibold text-ink tracking-headline whitespace-nowrap leading-none`}
        >
          Alcove
        </span>
      )}
    </div>
  );
}

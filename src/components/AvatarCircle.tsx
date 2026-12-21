import { useTheme } from '../context/ThemeContext';
import { getAvatarColor, getInitials } from '../lib/alcoveUtils';

interface AvatarCircleProps {
  name?: string;
  email: string;
  colorIndex?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-[12px]',
  md: 'w-10 h-10 text-[13px]',
  lg: 'w-14 h-14 text-[18px]',
} as const;

export function AvatarCircle({
  name,
  email,
  colorIndex,
  size = 'md',
  className = '',
}: AvatarCircleProps) {
  const { isDark } = useTheme();
  const bg = getAvatarColor(colorIndex, email, isDark);
  const initials = getInitials(name, email);

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full shrink-0 flex items-center justify-center font-semibold text-white tracking-tight select-none ${className}`}
      style={{ backgroundColor: bg }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

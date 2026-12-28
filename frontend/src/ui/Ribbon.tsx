/** The app's one mark: a ribbon bookmark (the icon, the active tab, the place you stopped). */
export function Ribbon({ className = "", color = "currentColor" }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 12 18" aria-hidden className={className}>
      <path d="M0 0h12v18l-6-4.5L0 18z" fill={color} />
    </svg>
  );
}

// The sneaker mark used on the sign-in screen and in the sidebar.
export default function Logo({ size = 40 }) {
  return (
    <svg viewBox="0 0 64 44" width={size} height={(size * 44) / 64} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 30c0-6 2-13 6-18l6 4c3 2 7 1 9-2l4-6 12 12c3 3 7 4 11 5 4 1 6 3 6 6v3H5z" />
      <path d="M5 38h54M27 13l5 5M32 9l5 5M12 22c5 2 11 2 16-1" />
    </svg>
  );
}

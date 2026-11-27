interface BoutiquoLogoProps {
  className?: string
}

/**
 * Brand emblem for Boutiquo: rounded deep-indigo tile, sleek boutique hanger,
 * subtle garment fold line, and warm gold accent dot.
 */
export function BoutiquoLogo({ className = 'h-10 w-10' }: BoutiquoLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="boutiquo-bg" x1="8" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f472b6" />
          <stop offset="55%" stopColor="#db2777" />
          <stop offset="100%" stopColor="#9d174d" />
        </linearGradient>
      </defs>

      <rect width="64" height="64" rx="16" fill="url(#boutiquo-bg)" />

      <path
        d="M16 3H48C55.18 3 61 8.82 61 16V18C48 11 16 11 3 18V16C3 8.82 8.82 3 16 3Z"
        fill="#FFFFFF"
        fillOpacity="0.14"
      />

      <path
        d="M27.5 18.5C27.5 15.74 29.74 13.5 32.5 13.5C35.26 13.5 37.2 15.4 37.2 17.8C37.2 20.1 35.1 21.4 32 23.2V26.2"
        stroke="#FFFFFF"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M32 26.2L14 39.2C12.3 40.4 13.15 43.2 15.25 43.2H48.75C50.85 43.2 51.7 40.4 50 39.2L32 26.2Z"
        stroke="#FFFFFF"
        strokeWidth="3.4"
        strokeLinejoin="round"
      />

      <path
        d="M24 43.2V50H40V43.2"
        stroke="#FFFFFF"
        strokeOpacity="0.72"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <circle cx="49" cy="14" r="3.5" fill="#FDE68A" stroke="#9d174d" strokeWidth="1.8" />
    </svg>
  )
}

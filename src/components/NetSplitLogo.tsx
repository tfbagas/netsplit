interface NetSplitLogoProps {
  className?: string
  strokeWidth?: number
}

/**
 * Exact NetSplit split-wave geometric emblem exported from FigCraft node 5112.
 */
export function NetSplitLogo({ className = 'h-8 w-8', strokeWidth = 2.2 }: NetSplitLogoProps) {
  return (
    <svg
      viewBox="0 0 49.6 49.6"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g transform="translate(8.8 8.8)">
        <path
          d="M3.867 22.588C-1.289 16.188 -1.289 6.4 3.867 0M28.133 0C33.289 6.4 33.289 16.188 28.133 22.588M9.63 15.812C7.659 13.365 7.659 9.224 9.63 6.776M22.37 6.776C24.341 9.224 24.341 13.365 22.37 15.812M16 10.353L16 32M9.934 32L22.066 32"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}

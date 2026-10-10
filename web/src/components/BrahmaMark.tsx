type BrahmaMarkProps = {
  className?: string;
};

export default function BrahmaMark({
  className = "",
}: BrahmaMarkProps) {
  return (
    <div
      className={`brandMark ${className}`.trim()}
      aria-hidden="true"
    >
      <svg
        className="brandMarkGlyph"
        viewBox="0 0 32 32"
        focusable="false"
      >
        <path
          className="brandMarkPetal brandMarkPetalCenter"
          d="M16 5.25c3.95 3.83 5.02 7.86 0 13.28-5.02-5.42-3.95-9.45 0-13.28Z"
        />
        <path
          className="brandMarkPetal brandMarkPetalSide"
          d="M6.35 11.08c5.52.05 9.04 2.15 9.48 7.66-5.72.74-9.12-2.1-9.48-7.66Z"
        />
        <path
          className="brandMarkPetal brandMarkPetalSide"
          d="M25.65 11.08c-5.52.05-9.04 2.15-9.48 7.66 5.72.74 9.12-2.1 9.48-7.66Z"
        />
        <circle className="brandMarkCore" cx="16" cy="18.3" r="2.15" />
        <path
          className="brandMarkBase"
          d="M8.25 22.2c2.2 2.35 4.75 3.52 7.75 3.52s5.55-1.17 7.75-3.52"
        />
      </svg>
    </div>
  );
}

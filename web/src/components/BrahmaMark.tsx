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
      {/* Gold B logo, same mark as the app icon and email header. */}
      <img
        className="brandMarkImg"
        src="/icons/icon-192.png?v=3"
        alt=""
        width={36}
        height={36}
      />
    </div>
  );
}

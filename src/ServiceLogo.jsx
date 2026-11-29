/** Presentation asset prepared from the user-supplied Partner360 logo. */
export default function ServiceLogo({ className = "" }) {
  return (
    <img
      className={`service-logo ${className}`}
      src="/brand/partner360-logo.png"
      alt="파트너360"
      width="2092"
      height="751"
      draggable="false"
      decoding="async"
    />
  );
}

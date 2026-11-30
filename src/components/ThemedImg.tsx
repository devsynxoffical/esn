/** Shows `src` in the dark theme and `src` with "-light" before the extension in the light theme. */
export default function ThemedImg({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  const light = src.replace(/(\.\w+)$/, "-light$1");
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className={`theme-dark-only ${className}`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={light} alt={alt} loading="lazy" className={`theme-light-only ${className}`} />
    </>
  );
}

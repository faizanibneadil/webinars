import React from 'react'

type Source = { src: string; width: number; height: number }

/**
 * A pre-generated screenshot (AVIF with a WebP fallback, files in public/landing), with a
 * separate phone-sized capture below 760 px. Lazy, with fixed dimensions (no layout shift).
 */
export const Shot = ({
  desktop,
  phone,
  alt,
  className,
}: {
  /** path without extension, e.g. /landing/room-desktop */
  desktop: Source
  phone?: Source
  alt: string
  className?: string
}) => (
  <picture className={className}>
    {phone ? (
      <>
        <source
          media="(width < 760px)"
          type="image/avif"
          srcSet={`${phone.src}.avif`}
          width={phone.width}
          height={phone.height}
        />
        <source
          media="(width < 760px)"
          type="image/webp"
          srcSet={`${phone.src}.webp`}
          width={phone.width}
          height={phone.height}
        />
      </>
    ) : null}
    <source type="image/avif" srcSet={`${desktop.src}.avif`} />
    <img
      src={`${desktop.src}.webp`}
      width={desktop.width}
      height={desktop.height}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  </picture>
)

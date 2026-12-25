'use client';

// A picture that is on the phone alone: a photo that no post has yet.

import { useLayoutEffect, useRef } from 'react';

export function Picture({ picture, alt, className }: { picture: Blob; alt: string; className?: string }) {
  const image = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const address = URL.createObjectURL(picture);
    image.current!.src = address;
    return () => URL.revokeObjectURL(address);
  }, [picture]);
  // eslint-disable-next-line @next/next/no-img-element -- its address is made here, and is this tab's alone
  return <img ref={image} alt={alt} draggable={false} className={className} />;
}

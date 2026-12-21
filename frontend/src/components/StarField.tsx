import { useMemo } from 'react';

interface Star {
  id: number;
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
}

/** Pixel-art starfield — tiny square, theme-aware stars (see `.star` in index.css). */
/** `still` — no twinkle (the cabinet: reading pages, weak school laptops). */
const StarField = ({ count = 50, still = false }: { count?: number; still?: boolean }) => {
  const stars = useMemo<Star[]>(() => {
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      size: Math.random() < 0.18 ? 3 : 2,
      delay: `${Math.random() * 3}s`,
      duration: `${Math.random() * 2 + 2}s`,
    }));
  }, [count]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {stars.map((star) => (
        <span
          key={star.id}
          className="star"
          style={{
            left: star.left,
            top: star.top,
            width: `${star.size}px`,
            height: `${star.size}px`,
            ...(still
              ? { animation: "none" }
              : { animationDelay: star.delay, animationDuration: star.duration }),
          }}
        />
      ))}
    </div>
  );
};

export default StarField;

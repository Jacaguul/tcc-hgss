'use client';

import { useEffect, useState } from 'react';

const GOLD_FRAMES = [
  '/sprites/gold/gold-walk-1.png',
  '/sprites/gold/gold-walk-2.png',
  '/sprites/gold/gold-walk-3.png',
];

// Authentic 4-beat HGSS walking cycle: stride A -> neutral -> stride B -> neutral
const WALK_SEQUENCE = [0, 1, 2, 1];

const FOLLOWERS = [
  {
    id: 155,
    name: 'Cyndaquil',
    src: '/sprites/overworld/ow-155.gif',
    emotion: ['/sprites/emotions/heart-1.png', '/sprites/emotions/heart-2.png'],
    delay: '0s',
  },
  {
    id: 158,
    name: 'Totodile',
    src: '/sprites/overworld/ow-158.gif',
    emotion: ['/sprites/emotions/music-1.png', '/sprites/emotions/music-2.png'],
    delay: '0.6s',
  },
  {
    id: 152,
    name: 'Chikorita',
    src: '/sprites/overworld/ow-152.gif',
    emotion: ['/sprites/emotions/smile-1.png', '/sprites/emotions/smile-2.png'],
    delay: '1.2s',
  },
  {
    id: 25,
    name: 'Pikachu',
    src: '/sprites/overworld/ow-025.gif',
    emotion: ['/sprites/emotions/joy-1.png', '/sprites/emotions/joy-2.png'],
    delay: '1.8s',
  },
  {
    id: 175,
    name: 'Togepi',
    src: '/sprites/overworld/ow-175.gif',
    emotion: ['/sprites/emotions/exclaim-1.png', '/sprites/emotions/exclaim-2.png'],
    delay: '2.4s',
  },
  {
    id: 197,
    name: 'Umbreon',
    src: '/sprites/overworld/ow-197.gif',
    emotion: ['/sprites/emotions/ellipsis-1.png', '/sprites/emotions/ellipsis-2.png'],
    delay: '3.0s',
  },
];

export default function HgssGoldParade({ timeOfDay = 'day' }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [emoteFrame, setEmoteFrame] = useState(0);

  useEffect(() => {
    const walkTimer = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % WALK_SEQUENCE.length);
    }, 180);

    const emoteTimer = setInterval(() => {
      setEmoteFrame((prev) => (prev + 1) % 2);
    }, 320);

    return () => {
      clearInterval(walkTimer);
      clearInterval(emoteTimer);
    };
  }, []);

  const activeFrame = WALK_SEQUENCE[stepIdx];
  const isNight = timeOfDay === 'night';

  return (
    <section
      aria-label="Animação do protagonista Gold caminhando com seus Pokémon"
      className="relative z-10 w-full mt-auto pt-1 pb-5 sm:pb-7 overflow-hidden select-none pointer-events-none"
    >
      {/* Walking Track */}
      <div className="relative w-full h-24 sm:h-32 overflow-hidden">
        <div
          className={`hgss-parade-track absolute bottom-2 sm:bottom-3 left-0 flex items-end gap-3.5 sm:gap-8 ${
            isNight ? 'brightness-90' : 'brightness-100'
          }`}
        >
          {/* Official HGSS Overworld Walking Pokémon following behind Gold */}
          {[...FOLLOWERS].reverse().map((poke) => (
            <div
              key={poke.id}
              className="relative flex flex-col items-center justify-end"
            >
              {/* Official 2-frame Animated HGSS Emotion Bubble */}
              {poke.emotion && (
                <div
                  className="hgss-emote-bubble mb-0.5 sm:mb-1 h-6 w-6 sm:h-9 sm:w-9 flex items-center justify-center"
                  style={{ animationDelay: poke.delay }}
                >
                  {poke.emotion.map((src, eIdx) => (
                    <img
                      key={src}
                      src={src}
                      alt={`Reação de ${poke.name}`}
                      className={`h-6 w-6 sm:h-9 sm:w-9 object-contain drop-shadow-[0_2px_0_rgba(12,14,26,0.4)] ${
                        emoteFrame === eIdx ? 'block' : 'hidden'
                      }`}
                      style={{ imageRendering: 'pixelated' }}
                    />
                  ))}
                </div>
              )}

              <div className="relative flex items-end justify-center">
                <img
                  src={poke.src}
                  alt={poke.name}
                  className="h-11 sm:h-[4.5rem] w-auto max-w-none drop-shadow-[0_3px_0_rgba(12,14,26,0.45)]"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>
              {/* Ground Shadow */}
              <div className="w-9 sm:w-12 h-1.5 bg-[#0a0c18]/40 -mt-1" />
            </div>
          ))}

          {/* Protagonist Gold (3-frame cropped sprite walk animation) leading the parade */}
          <div className="relative flex flex-col items-center justify-end ml-2 sm:ml-3">
            <div className="relative h-13 sm:h-20 flex items-end justify-center">
              {GOLD_FRAMES.map((src, idx) => (
                <img
                  key={src}
                  src={src}
                  alt="Protagonista Gold caminhando"
                  className={`h-13 sm:h-20 w-auto max-w-none drop-shadow-[0_3px_0_rgba(12,14,26,0.5)] ${
                    activeFrame === idx ? 'block' : 'hidden'
                  }`}
                  style={{ imageRendering: 'pixelated' }}
                />
              ))}
            </div>
            {/* Ground Shadow */}
            <div className="w-9 sm:w-12 h-1.5 sm:h-2 bg-[#0a0c18]/45 -mt-1" />
          </div>
        </div>
      </div>
    </section>
  );
}

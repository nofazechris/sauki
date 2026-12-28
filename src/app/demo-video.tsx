"use client";

import Image from "next/image";
import { useState } from "react";
import poster from "./demo-video.webp";

const VIDEO_ID = "k0iEq-2167E";
const VIDEO_URL = `https://youtu.be/${VIDEO_ID}`;

/**
 * The demo video. Until someone presses play this is only a picture, so the page stays fast and
 * YouTube sees nothing. Without scripts, the same button is a plain link to the video.
 */
export function DemoVideo() {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-black md:rounded-[2rem]">
      {playing ? (
        <iframe
          ref={(frame) => frame?.focus()}
          src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&playsinline=1&rel=0`}
          title="Sauki demo video"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          // YouTube refuses to play an embed that doesn't say which site it is on.
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <a
          href={VIDEO_URL}
          onClick={(e) => {
            // Leave "open in a new tab" clicks alone.
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            setPlaying(true);
          }}
          className="group absolute inset-0 focus-visible:-outline-offset-4"
        >
          <Image
            src={poster}
            alt="NoFazeChris introducing Sauki"
            placeholder="blur"
            fill
            unoptimized // Already one small file; resizing it on request would only add a step.
            className="object-cover transition duration-500 motion-safe:group-hover:scale-[1.02]"
          />
          <span className="absolute bottom-[6%] left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full bg-signal px-5 text-[15px] font-semibold text-white shadow-2xl transition group-hover:bg-ink group-hover:text-paper md:min-h-14 md:px-8 md:text-lg">
            <svg viewBox="0 0 20 20" className="h-4 w-4 md:h-5 md:w-5" fill="currentColor" aria-hidden>
              <path d="M5 2.6v14.8a1 1 0 0 0 1.5.86l12-7.4a1 1 0 0 0 0-1.72l-12-7.4A1 1 0 0 0 5 2.6Z" />
            </svg>
            Play the video <span className="font-normal">2:37</span>
          </span>
        </a>
      )}
    </div>
  );
}

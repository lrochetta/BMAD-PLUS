---
name: pack-animated
description: >
  Animated website creator: turns an MP4 video into a scroll-driven, Apple-style web page,
  with FFmpeg frame extraction and a canvas animation. Use when the user asks for an animated
  website, a scroll animation, a video-to-website page, an Apple-style product page or a frame
  animation, including "site animé" and "animation au scroll".
---

# Animated website pack

Read [animated-website-agent.md](animated-website-agent.md) and follow its steps: analyse the
video with FFprobe, extract the frames with FFmpeg, then build the scroll-driven page from the
templates in [templates/](templates/).

- Check that FFmpeg and FFprobe are installed, with the `libwebp` encoder, before starting.
- Ask for the source MP4 when the request does not name one.
- Respect `prefers-reduced-motion`: the page must stay readable without the animation.
- Write the animation in plain JavaScript (canvas, requestAnimationFrame, IntersectionObserver), with no third-party animation library. If the user asks for GSAP, it may be added to the generated site only (GSAP Standard License); never build a visual, no-code animation editor on top of it.

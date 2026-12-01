import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import path from "node:path";
import { config } from "../config.js";
import type { VideoProps } from "../types.js";

/** Rend la composition Remotion en MP4. Le dossier du run sert de publicDir (images, voix, musique). */
export async function renderVideo(props: VideoProps, dir: string, outFile: string) {
  const serveUrl = await bundle({
    entryPoint: path.resolve("remotion/index.ts"),
    publicDir: dir,
  });
  const inputProps = props as unknown as Record<string, unknown>;
  const composition = await selectComposition({
    serveUrl,
    id: "StoryVideo",
    inputProps,
    browserExecutable: config.browserExecutable,
  });
  let last = -1;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    crf: 20,
    outputLocation: outFile,
    browserExecutable: config.browserExecutable,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== last) {
        last = pct;
        process.stdout.write(`  rendu ${pct}%\r`);
      }
    },
  });
  process.stdout.write("\n");
}

"use client";

import { createBrowserClient } from "@supabase/ssr";
import { attachExerciseVideo } from "@/lib/actions";
import { MAX_VIDEO_MB, videoContentType, videoFileError } from "@/lib/validation";

export { videoFileError };

export async function storeExerciseVideo(exerciseId: string, file: File) {
  const problem = videoFileError(file);
  if (problem) return { error: problem };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { error: "Video storage is not configured yet." };

  const contentType = videoContentType(file);
  if (!contentType) return { error: "Upload an MP4, WebM, or QuickTime video." };

  const supabase = createBrowserClient(url, anonKey);
  const path = `${exerciseId}/${crypto.randomUUID()}`;
  const { error } = await supabase.storage.from("exercise-videos").upload(path, file, {
    contentType,
    upsert: false,
  });
  if (error) {
    if (/maximum allowed size|exceeded the maximum|payload too large|entity too large/i.test(error.message)) {
      return {
        error: `This video is over ${MAX_VIDEO_MB} MB. Use a shorter clip, then try again.`,
      };
    }
    return { error: "The video could not be uploaded. Stay on this page and try again." };
  }

  const attached = await attachExerciseVideo(exerciseId, path);
  if (attached.error) {
    await supabase.storage.from("exercise-videos").remove([path]);
    return attached;
  }
  return { ok: true as const };
}

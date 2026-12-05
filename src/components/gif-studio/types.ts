export type GifStudioTabId =
  | 'maker'
  | 'video-to-anim'
  | 'splitter'
  | 'optimizer'
  | 'sprites'
  | 'recorder'
  | 'repair';

export interface SequenceFrame {
  id: string;
  file: File;
  previewUrl: string;
  durationMs: number;
}

export interface GifStudioHandoff {
  sendFramesToMaker: (frames: Array<{ file: File; durationMs?: number }>) => void;
  sendFileToOptimizer: (file: File) => void;
  sendFileToSplitter: (file: File) => void;
  sendFileToVideoToAnim: (file: File) => void;
  sendFileToStudio?: (file: File) => void;
}

export type FfmpegRecoveryActionId =
  | 'switch-cpu-x264'
  | 'choose-output-folder'
  | 'retry';

export interface FfmpegErrorMapping {
  code:
    | 'gpu-encoder'
    | 'permission'
    | 'file-locked'
    | 'unsupported-codec'
    | 'invalid-args'
    | 'missing-path'
    | 'unknown';
  title: string;
  explanation: string;
  recovery?: {
    id: FfmpegRecoveryActionId;
    label: string;
  };
  rawLog: string;
}

const GPU_ENCODERS = new Set(['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_videotoolbox']);

/** Maps raw FFmpeg stderr messages to plain-English explanations and 1-click recovery actions. */
export function mapFfmpegError(rawError: string, currentEncoder = 'libx264'): FfmpegErrorMapping {
  const rawLog = rawError.trim();
  const lower = rawLog.toLowerCase();
  const usingGpu = GPU_ENCODERS.has(currentEncoder);

  if (
    /no capable devices|cannot load libcuda|driver version|openencodesession|nvenc.*(?:fail|error|not available)|qsv.*(?:fail|error|not available)|amf.*(?:fail|error|not available)|videotoolbox.*(?:fail|error|not available)|error while opening encoder.*(?:nvenc|qsv|amf|videotoolbox)|unsupported device|hardware.*(?:unavailable|init)/i.test(
      rawLog
    )
  ) {
    return {
      code: 'gpu-encoder',
      title: 'GPU encoder unavailable',
      explanation: `${currentEncoder} could not initialize on this system or driver version. Switching to CPU x264 produces the same MP4 output reliably.`,
      recovery: {
        id: 'switch-cpu-x264',
        label: 'Switch to CPU x264 & Retry',
      },
      rawLog,
    };
  }

  if (/permission denied|eacces|eperm|read-only file system|access is denied/i.test(rawLog)) {
    return {
      code: 'permission',
      title: 'Output folder is not writable',
      explanation: 'Stator does not have permission to save files in the selected output folder. Pick a writable folder such as Downloads or a project directory.',
      recovery: {
        id: 'choose-output-folder',
        label: 'Choose Output Folder',
      },
      rawLog,
    };
  }

  if (
    /being used by another process|ebusy|sharing violation|resource busy|text file busy|could not open.*locked/i.test(
      rawLog
    )
  ) {
    return {
      code: 'file-locked',
      title: 'File is currently in use',
      explanation: 'Another app has the input or output file open. Close the player or editor using it and retry.',
      recovery: {
        id: 'retry',
        label: 'Retry Export',
      },
      rawLog,
    };
  }

  if (
    /unknown encoder|unsupported pixel format|invalid pixel format|error selecting an encoder|codec not currently supported|decoder.*not found|encoder.*not found/i.test(
      rawLog
    )
  ) {
    return {
      code: 'unsupported-codec',
      title: 'Unsupported codec or pixel format',
      explanation: usingGpu
        ? `${currentEncoder} rejected this file's codec or pixel format. Switching to CPU x264 handles wider input formats.`
        : 'This FFmpeg build does not support the requested codec or pixel format for this output container.',
      recovery: usingGpu
        ? { id: 'switch-cpu-x264', label: 'Switch to CPU x264 & Retry' }
        : undefined,
      rawLog,
    };
  }

  if (
    /invalid argument|unrecognized option|option not found|unable to find a suitable output format|error parsing/i.test(
      rawLog
    )
  ) {
    return {
      code: 'invalid-args',
      title: 'Invalid export settings',
      explanation: 'One of the selected FFmpeg options is incompatible with this input or output format. Reset to a built-in preset or inspect the raw log below.',
      rawLog,
    };
  }

  if (lower.includes('no such file or directory') || lower.includes('does not exist')) {
    return {
      code: 'missing-path',
      title: 'Input or output folder missing',
      explanation: 'The source file was moved or the destination folder could not be created. Choose a valid output folder and try again.',
      recovery: {
        id: 'choose-output-folder',
        label: 'Choose Output Folder',
      },
      rawLog,
    };
  }

  return {
    code: 'unknown',
    title: 'Export failed',
    explanation: usingGpu
      ? 'FFmpeg stopped unexpectedly. Inspect the raw log below or retry with CPU x264.'
      : 'FFmpeg stopped unexpectedly. Expand the raw log below to inspect the exact cause.',
    recovery: usingGpu
      ? { id: 'switch-cpu-x264', label: 'Switch to CPU x264 & Retry' }
      : { id: 'retry', label: 'Retry Export' },
    rawLog,
  };
}

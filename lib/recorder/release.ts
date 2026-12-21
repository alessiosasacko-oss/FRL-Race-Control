/** Current FRL Recorder release – the recorder shows a hint when it is older. */
export const LATEST_RECORDER_VERSION = "0.1.0";

const RELEASES = "https://github.com/alessiosasacko-oss/FRL-Race-Control/releases";

/** Download per system (GitHub release assets of the tag recorder-v<version>). */
export const RECORDER_DOWNLOADS = [
  { id: "windows", label: "Windows", file: "frl-recorder-windows-x64.exe", note: "Windows 10/11, 64 Bit" },
  { id: "mac-arm", label: "Mac (Apple-Chip)", file: "frl-recorder-macos-arm64", note: "M1 und neuer" },
  { id: "mac-intel", label: "Mac (Intel)", file: "frl-recorder-macos-x64", note: "ältere Macs" },
  { id: "linux", label: "Linux", file: "frl-recorder-linux-x64", note: "64 Bit" },
  { id: "pi", label: "Raspberry Pi", file: "frl-recorder-linux-arm64", note: "Pi 4/5 mit 64-Bit-System" },
] as const;

export function recorderDownloadUrl(file: string): string {
  return `${RELEASES}/download/recorder-v${LATEST_RECORDER_VERSION}/${file}`;
}

export const RECORDER_RELEASES_URL = RELEASES;

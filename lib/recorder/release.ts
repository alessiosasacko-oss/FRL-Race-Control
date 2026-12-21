/** Current FRL Recorder release – the recorder shows a hint when it is older. */
export const LATEST_RECORDER_VERSION = "0.2.0";

const RELEASES = "https://github.com/alessiosasacko-oss/FRL-Race-Control/releases";

/** Download per system (GitHub release assets of the tag recorder-v<version>). */
export const RECORDER_DOWNLOADS = [
  { id: "windows", label: "Windows", file: "FRL-Recorder-Setup.exe", note: "Installer · Windows 10/11" },
  { id: "mac", label: "Mac", file: "FRL-Recorder-macOS.dmg", note: "App · Apple-Chip und Intel" },
  { id: "linux", label: "Linux", file: "frl-recorder-linux-x64", note: "Kommandozeile · 64 Bit" },
  { id: "pi", label: "Raspberry Pi", file: "frl-recorder-linux-arm64", note: "Kommandozeile · 64-Bit-System" },
] as const;

export function recorderDownloadUrl(file: string): string {
  return `${RELEASES}/download/recorder-v${LATEST_RECORDER_VERSION}/${file}`;
}

export const RECORDER_RELEASES_URL = RELEASES;

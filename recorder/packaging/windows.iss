; FRL Recorder – Windows installer (Inno Setup). Built by .github/workflows/recorder.yml.
#define AppVersion GetEnv("RECORDER_VERSION")

[Setup]
AppId={{6F3B2C1A-8E4D-4B7A-9C2E-1D5F7A9B3C40}
AppName=FRL Recorder
AppVersion={#AppVersion}
AppVerName=FRL Recorder {#AppVersion}
AppPublisher=FRL Race Control
AppPublisherURL=https://frl-race-control.vercel.app/recorder
DefaultDirName={localappdata}\Programs\FRL Recorder
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=FRL-Recorder-Setup
SetupIconFile=frl.ico
UninstallDisplayIcon={app}\FRL Recorder.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "german"; MessagesFile: "compiler:Languages\German.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\build\FRL Recorder.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\FRL Recorder"; Filename: "{app}\FRL Recorder.exe"
Name: "{autodesktop}\FRL Recorder"; Filename: "{app}\FRL Recorder.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\FRL Recorder.exe"; Description: "{cm:LaunchProgram,FRL Recorder}"; Flags: nowait postinstall skipifsilent
